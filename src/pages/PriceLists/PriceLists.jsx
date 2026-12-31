import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { BookmarkPlus, ChevronDown, ChevronLeft, ChevronRight, CopyPlus, FileSpreadsheet, Loader2, Pencil, Plus, Printer, Save, Search, Trash2 } from 'lucide-react';
import { priceListsApi } from '../../api';
import ImportButtons from '../../components/bulk/ImportButtons';
import { EmptyState, ErrorState, Loading, SearchSelect, useConfirm } from '../../components/ui';
import { buildPriceHtml } from '../../components/quotation/priceSheet';
import { attachRich } from '../../components/quotation/richEditing';
import { cleanHtml, htmlToText } from '../../components/quotation/richText';
import DownloadMenu from '../../components/ui/DownloadMenu';
import SharedLines, { changeGroups, findShared } from './SharedLines';
import RichToolbar from '../../components/quotation/RichToolbar';
import SheetZoom from '../../components/quotation/SheetZoom';
import { CATEGORIES, categoryOf, OTHER } from '../../config/quotationCategories';
import { letterheadHtml, priceListFromWord, priceListsFromExcel, STANDARD_HEAD } from '../../utils/priceExcel';
import { changedLines } from '../../utils/priceLines';
import { readWord, WORD_ACCEPT } from '../../utils/wordFile';
import { useAuth } from '../../context/AuthContext';
import { showToast, todayIso } from '../../utils/helpers';
import { canCreate, canDelete, canEdit } from '../../utils/roleCheck';

const PAGE_W = 794; // A4 upright in CSS pixels
const PAGE_H = 1123;
const LAST_OPEN = 'lastPriceList';

const blankBody = () => {
    const row = (first, count = 5) => `<tr><td>${first}</td>${'<td><br></td>'.repeat(count)}</tr>`;
    return `${letterheadHtml(STANDARD_HEAD)}<h1>MACHINE NAME</h1><table><tbody>${['MACHINE SIZE', 'MACHINE PRICE', 'LENGTH X WIDTH X HEIGHT', 'OPTIONAL ATTACHMENT'].map((t) => row(t)).join('')}</tbody></table><p>OPTIONAL:-</p><p><br></p><p>STANDARD ACCESSORIES SUPPLIED WITH THE MACHINE</p>`;
};

// One price list on its page. Everything on it can be changed; the parent asks for the text with `collect`.
function PriceSheet({ list, editable, sheet, onDirty }) {
    const frame = useRef(null);
    const box = useRef(null);
    const history = useRef([]);
    const caret = useRef(null);
    const [draft, setDraft] = useState({ body: list.body, version: 0 });
    const [fit, setFit] = useState(1);
    const [big, setBig] = useState(false);
    const scale = big ? Math.max(fit, 0.95) : fit;
    const [height, setHeight] = useState(PAGE_H);
    const html = useMemo(() => `${buildPriceHtml({ title: list.title, body: draft.body }, { editable })}<!-- ${draft.version} -->`, [list.title, draft, editable]);

    useEffect(() => {
        const element = box.current;
        const observer = new ResizeObserver(() => setFit(Math.min(1, (element.clientWidth - 34) / PAGE_W)));
        observer.observe(element);
        return () => observer.disconnect();
    }, []);

    const drawAgain = (body, position) => {
        caret.current = position;
        setDraft((d) => ({ body, version: d.version + 1 }));
        onDirty(body);
    };
    const measure = () => {
        const page = frame.current?.contentDocument?.querySelector('.page');
        if (page) setHeight(Math.max(PAGE_H, Math.ceil(page.scrollHeight)));
    };
    const onLoad = () => {
        const doc = frame.current.contentDocument;
        measure();
        const editor = editable ? attachRich(doc, { history: history.current, onDraw: drawAgain }) : null;
        doc.addEventListener('input', () => { onDirty(); measure(); });
        // Leaving the page fits the text again. The cursor and what is selected stay as they are.
        doc.addEventListener('focusout', () => setTimeout(() => {
            if (doc.defaultView && !doc.hasFocus() && editor?.changed()) { doc.defaultView.fitPage(); measure(); }
        }, 0));
        sheet.current = {
            frame: frame.current, editor: { current: editor }, changed: () => { onDirty(); measure(); },
            body: () => (editor ? editor.html() : cleanHtml(draft.body)),
            draw: (body) => { editor?.remember(); drawAgain(body, null); },
        };
        if (editor && caret.current !== null) editor.focusAt(caret.current);
        caret.current = null;
    };
    return (
        <>
        {fit < 0.9 && <SheetZoom big={big} onChange={setBig} />}
        <div className={`sheet-box ${big ? 'is-big' : ''}`} ref={box}>
            <div style={{ flex: 'none', width: PAGE_W * scale, height: height * scale }}>
                <iframe ref={frame} title={list.title} srcDoc={html} onLoad={onLoad}
                    style={{ width: PAGE_W, height, border: 0, transform: `scale(${scale})`, transformOrigin: 'top left', background: '#fff', boxShadow: '0 2px 12px rgba(0,0,0,0.25)' }} />
            </div>
        </div>
        </>
    );
}

// `priceSet` says which kind a list is: new or old, and with "Dollar" at the end for foreign customers.
const FORMATS = ['New Excel Format', 'Old Excel Format'];
// The dollar lists of 2022-23. Every Indian list has its own dollar copy now, so these are only found by searching.
const isEarlier = (list) => /^earlier/i.test(list?.priceSet || '');
const KINDS = [['Indian Excel Price ₹', false], ['Foreign Excel Price $', true]];
const foldOf = (list, category = list?.category) => `${isForeign(list) ? '$' : '₹'} ${category}`; // a category of the side list
const NEW_TITLE = 'New price list'; // its name is asked for at once
const formatOf = (list) => FORMATS[/^new/i.test(list?.priceSet || '') ? 0 : 1];
const inFormat = (list, format) => !isEarlier(list) && formatOf(list) === format;
const isForeign = (list) => /dollar|usd|\$/i.test(list?.priceSet || '');

export default function PriceLists() {
    const { user } = useAuth();
    const confirm = useConfirm();
    const [query, setQuery] = useState('');
    const search = useDeferredValue(query.trim());
    const [lists, setLists] = useState(null);
    const [all, setAll] = useState([]); // without the search, for the counts
    const [error, setError] = useState('');
    const [round, setRound] = useState(0);
    const [folds, setFolds] = useState({}); // { foldOf(list): true = opened, false = folded in }; all start folded in
    const [priceSet, setPriceSet] = useState(FORMATS[0]);
    const [open, setOpen] = useState(null); // the price list on the page
    const [title, setTitle] = useState('');
    const [renaming, setRenaming] = useState(false);
    const [tools, setTools] = useState(false); // phone: the editing tools show after Edit
    const [category, setCategory] = useState('');
    const [dirty, setDirty] = useState(false);
    const [busy, setBusy] = useState('');
    const sheet = useRef(null);
    const fileInput = useRef(null);
    const wordInput = useRef(null);
    const savedBody = useRef(''); // the open price list as it was last saved
    const [shared, setShared] = useState(null); // changed lines that other price lists have too
    const closeShared = useCallback(() => setShared(null), []);


    useEffect(() => {
        let active = true;
        const timer = setTimeout(async () => {
            try {
                const found = await priceListsApi.list(search);
                if (!active) return;
                setLists(found);
                if (!search) setAll(found);
                setError('');
            } catch (err) {
                if (active) setError(err.message);
            }
        }, search ? 250 : 0);
        return () => { active = false; clearTimeout(timer); };
    }, [search, round]);

    const show = (list) => {
        setOpen(list);
        savedBody.current = list.body;
        setTitle(list.title);
        setRenaming(list.title === NEW_TITLE);
        setTools(false);
        setCategory(list.category);
        setDirty(false);
        try { sessionStorage.setItem(LAST_OPEN, list.id); } catch { /* starts with the first one then */ }
    };
    const mayLeave = async () => !dirty || confirm({ title: 'Leave without saving?', message: `The changes in "${title}" are not saved.`, confirmLabel: 'Leave', danger: true });
    const openList = async (id, ask = true) => {
        if (ask && !(await mayLeave())) return;
        try {
            const list = await priceListsApi.get(id);
            show(list);
            return list;
        } catch (err) {
            showToast(err.message, 'error');
        }
    };

    // The page starts with the price list that was open last.
    useEffect(() => {
        if (open || !all.length) return;
        let last = null;
        try { last = sessionStorage.getItem(LAST_OPEN); } catch { /* none */ }
        openList((all.find((l) => l.id === last) || all.find((l) => formatOf(l) === FORMATS[0] && !isForeign(l)) || all[0]).id, false);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [all, open]);

    useEffect(() => {
        if (!dirty) return undefined;
        const warn = (event) => event.preventDefault();
        window.addEventListener('beforeunload', warn);
        return () => window.removeEventListener('beforeunload', warn);
    }, [dirty]);

    const mayEdit = open && canEdit(user, 'quotations', open);

    const create = async (list, message) => {
        const created = await priceListsApi.create({ listDate: todayIso(), position: 0, ...list });
        showToast(message);
        setQuery('');
        setRound((n) => n + 1);
        setPriceSet(formatOf(created));
        setFolds((f) => ({ ...f, [foldOf(created)]: true }));
        show(created);
    };
    const attempt = (name, work) => async () => {
        setBusy(name);
        try {
            await work();
        } catch (err) {
            showToast(err.message || 'That did not work', 'error');
        } finally {
            setBusy('');
        }
    };

    const save = attempt('save', async () => {
        const body = sheet.current.body();
        const name = title.trim() || open.title;
        // A list without a category goes to the one that fits its name.
        const saved = await priceListsApi.update({ id: open.id, title: name, category: category === OTHER ? categoryOf(name) || OTHER : category, body, listDate: todayIso() });
        setOpen((o) => ({ ...o, title: saved.title, category: saved.category, listDate: saved.listDate }));
        setCategory(saved.category);
        setDirty(false);
        setRound((n) => n + 1);
        showToast('Price list saved');
        const changes = changedLines(savedBody.current, body);
        savedBody.current = body;
        const others = isEarlier(open) ? [] : all.filter((l) => l.id !== open.id && !isEarlier(l) && canEdit(user, 'quotations', l));
        const groups = changes.length && others.length ? await findShared(changes, others) : [];
        if (!groups.length) return;
        // Lists that had the same old price follow at once; the window shows them, with Undo.
        const same = groups.filter((g) => g.same);
        const { before, error: problem } = await changeGroups(same);
        if (before.length) setRound((n) => n + 1);
        setShared({ groups, changed: { groups: problem ? [] : same, before, error: problem } });
    });
    const duplicate = attempt('copy', () => create({ title: `${title} - copy`, category, priceSet: open.priceSet, source: open.source, body: sheet.current.body() }, 'Copied. Change what you need and press Save.'));
    // While a foreign price list is open, new and imported ones are foreign too.
    const newSet = { priceSet: `${FORMATS[0]}${isForeign(open) ? ' - Dollar' : ''}` };
    const addNew = attempt('new', async () => {
        if (await mayLeave()) await create({ title: NEW_TITLE, category: OTHER, body: blankBody(), ...newSet }, `New ${isForeign(open) ? 'foreign (dollar) ' : ''}price list. Click on the page to fill it in.`);
    });
    const remove = attempt('delete', async () => {
        if (!(await confirm({ title: `Delete "${open.title}"?`, message: 'This price list is removed permanently.', confirmLabel: 'Delete price list', danger: true }))) return;
        await priceListsApi.remove(open.id);
        setOpen(null);
        setDirty(false);
        const left = await priceListsApi.list();
        setAll(left);
        setLists(left);
        setQuery('');
    });
    // Prints the sheet as it is on the screen, with the logo and company.
    const print = () => {
        const { frame } = sheet.current;
        frame.contentWindow.focus();
        frame.contentWindow.print();
    };
    const startEditing = () => {
        setTools(true);
        const { frame, editor } = sheet.current;
        const field = frame.contentDocument.querySelector('h1, td') || frame.contentDocument.querySelector('.page');
        editor.current.focusAt(0);
        const all = frame.contentDocument.createRange();
        all.selectNodeContents(field);
        frame.contentDocument.getSelection().removeAllRanges();
        frame.contentDocument.getSelection().addRange(all);
        field.scrollIntoView({ block: 'center' });
    };
    // Ctrl+S saves, like in Excel.
    const saveRef = useRef(null);
    useEffect(() => { saveRef.current = mayEdit && open && dirty && !busy ? save : null; });
    useEffect(() => {
        const onKey = (e) => {
            if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 's') return;
            e.preventDefault();
            saveRef.current?.();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, []);
    const saveAsFormat = attempt('format', async () => {
        await priceListsApi.create({ title: `${title} - format`, category, priceSet: open.priceSet, source: `Saved from ${title}`.slice(0, 250), listDate: todayIso(), position: 0, body: sheet.current.body() });
        setRound((n) => n + 1);
        showToast(`Saved in the list: ${title} - format`);
    });
    const download = (kind) => attempt('download', async () => {
        const { downloadPrice } = await import('../../utils/priceDownload');
        await downloadPrice(kind, sheet.current.frame, title);
        showToast('Downloaded');
    })();
    const importFiles = async (files) => {
        fileInput.current.value = '';
        wordInput.current.value = '';
        if (!files.length || !(await mayLeave())) return;
        await attempt('import', async () => {
            const XLSX = await import('xlsx');
            const word = /\.do[ct][xm]?$/i;
            const failed = [];
            let last = null;
            let count = 0;
            for (const file of files) {
                try {
                    const found = word.test(file.name) ? [priceListFromWord(await readWord(file))] : priceListsFromExcel(XLSX, new Uint8Array(await file.arrayBuffer()));
                    if (!found.length) throw new Error('no text in this file');
                    const name = file.name.replace(/\.\w+$/, '');
                    for (const page of found) {
                        const label = (page.title || name).slice(0, 250);
                        last = await priceListsApi.create({
                            title: label, category: categoryOf(label) || categoryOf(name) || OTHER, source: file.name.slice(0, 250), listDate: todayIso(), position: 0, ...newSet,
                            body: page.body.includes('ph-name') ? page.body : letterheadHtml(STANDARD_HEAD) + page.body
                        });
                        count += 1;
                    }
                } catch (err) {
                    failed.push(`${file.name}: ${err.message}`);
                }
            }
            if (last) {
                setQuery('');
                setRound((n) => n + 1);
                setPriceSet(formatOf(last));
                setFolds((f) => ({ ...f, [foldOf(last)]: true }));
                show(last);
                showToast(`${count} price list${count === 1 ? '' : 's'} added`);
            }
            if (failed.length) showToast(`Not added: ${failed.join('; ')}`, 'error');
        })();
    };

    if (error && !lists) return <ErrorState message={error} onRetry={() => setRound((n) => n + 1)} />;
    if (!lists) return <Loading label="Loading price lists..." />;

    const foreign = isForeign(open);
    const shown = lists.filter((l) => query.trim() || inFormat(l, priceSet)); // a search looks in both formats
    // The side list: Indian and foreign lists apart, each by category.
    const parts = KINDS.map(([kind, abroad]) => {
        const own = shown.filter((l) => isForeign(l) === abroad);
        return [kind, own.length, CATEGORIES.map((name) => [name, own.filter((l) => l.category === name), foldOf(own[0], name)]).filter(([, group]) => group.length)];
    }).filter(([, count]) => count);
    const unfolded = (name) => folds[name] ?? Boolean(query.trim()); // what was searched for is shown at once
    const spinner = (name, Icon) => (busy === name ? <Loader2 className="spin" /> : <Icon />);

    const openIndex = all.findIndex((l) => l.id === open?.id);
    const mayCreate = canCreate(user, 'quotations');

    return (
        <>
            <div className="price-bar">
                <h1>Price Excel</h1>
                <div className="search-field">
                    <Search aria-hidden="true" />
                    <input className="input" placeholder="Search machine, size or price" value={query} onChange={(e) => { setQuery(e.target.value); setFolds({}); }} aria-label="Search price lists" />
                </div>
                <div className="page-actions price-actions">
                    {mayCreate && (
                        <>
                            <input ref={fileInput} type="file" accept=".xlsx,.xlsm" multiple hidden onChange={(e) => importFiles([...e.target.files])} />
                            <input ref={wordInput} type="file" accept={WORD_ACCEPT} multiple hidden onChange={(e) => importFiles([...e.target.files])} />
                            <ImportButtons onPick={(kind) => (kind === 'word' ? wordInput : fileInput).current.click()} disabled={Boolean(busy)} />
                            <button type="button" className="btn btn-primary" onClick={addNew} disabled={Boolean(busy)}><Plus /> Add New</button>
                        </>
                    )}
                    {open && <>
                        {mayEdit && <button type="button" className="btn" onClick={startEditing} title="Change the text on the sheet"><Pencil /> Edit</button>}
                        {mayCreate && <button type="button" className="btn" onClick={duplicate} disabled={Boolean(busy)} title="Make a copy and open it">{spinner('copy', CopyPlus)} Duplicate</button>}
                        {mayEdit && <button type="button" className={dirty ? 'btn btn-primary' : 'btn'} onClick={save} disabled={Boolean(busy)}>{spinner('save', Save)} Save</button>}
                        <DownloadMenu onPick={download} busy={busy === 'download'} disabled={Boolean(busy)} />
                        <button type="button" className="btn btn-primary" onClick={print} title="Prints exactly this sheet, with the logo and company"><Printer /> Print</button>
                        {canDelete(user, 'quotations') && <button type="button" className="icon-btn danger" onClick={remove} disabled={Boolean(busy)} aria-label="Delete price list" title="Delete price list"><Trash2 /></button>}
                    </>}
                </div>
            </div>

            {shared && <SharedLines {...shared} onClose={closeShared} onChanged={() => setRound((n) => n + 1)} />}

            <div className="price-page">
                <aside className={`library-side ${query.trim() ? 'is-searching' : ''}`}>
                    <div className="quote-nav price-nav">
                        <button type="button" className="icon-btn" onClick={() => openList(all[openIndex - 1].id)} disabled={openIndex <= 0} aria-label="Previous price list" title="Previous price list"><ChevronLeft /></button>
                        <SearchSelect className="quote-pick" value={open?.id || ''} onChange={(id) => id && id !== open?.id && openList(id)} aria-label="Choose a price list" searchPlaceholder="Search by machine..."
                            options={all.map((l) => ({ value: l.id, label: l.title, sub: [l.category, l.priceSet].filter(Boolean).join(' · ') }))} />
                        <button type="button" className="icon-btn" onClick={() => openList(all[openIndex + 1].id)} disabled={openIndex < 0 || openIndex >= all.length - 1} aria-label="Next price list" title="Next price list"><ChevronRight /></button>
                        <span className="muted">{openIndex + 1} of {all.length}</span>
                    </div>
                    <div className="library-list">
                        {parts.length === 0 && <EmptyState icon={FileSpreadsheet} title={query ? 'No price list found' : 'No price lists yet'}>{query ? 'Try another word.' : 'Import your price Excel files or add a new one.'}</EmptyState>}
                        {parts.map(([kind, count, groups]) => (
                            <div key={kind} className="library-part">
                                <h2>{kind} <span>{count}</span></h2>
                                {groups.map(([name, group, key]) => (
                                    <section key={key}>
                                        <h3><button type="button" className={group.some((l) => l.id === open?.id) ? 'has-open' : ''} onClick={() => setFolds((f) => ({ ...f, [key]: !unfolded(key) }))} aria-expanded={unfolded(key)}><ChevronDown className={unfolded(key) ? '' : 'folded'} /> {name} <span>{group.length}</span></button></h3>
                                        {unfolded(key) && group.map((l) => (
                                            <button key={l.id} type="button" className={l.id === open?.id ? 'active' : ''} aria-pressed={l.id === open?.id} onClick={() => { if (l.id !== open?.id) openList(l.id); if (window.matchMedia('(max-width: 1240px)').matches) setQuery(''); /* the results lie over the sheet there */ }}>
                                                <strong>{l.title}</strong>
                                                <span>{[l.priceSet, l.listDate?.split('-').reverse().join('-')].filter(Boolean).join(' · ')}</span>
                                            </button>
                                        ))}
                                    </section>
                                ))}
                            </div>
                        ))}
                    </div>
                </aside>

                <div className="price-main">
                    {!open ? <div className="card"><EmptyState icon={FileSpreadsheet} title="No price list open">Choose one on the left, import an Excel file or add a new one.</EmptyState></div> : (
                        <>
                            <div className="price-head">
                                {renaming && mayEdit && <input className="input price-title" autoFocus value={title} onKeyDown={(e) => { if (e.key === 'Enter') setRenaming(false); }} onChange={(e) => { setTitle(e.target.value); setDirty(true); }} aria-label="Name of the price list" />}
                                <select className="select price-pick" value={priceSet} onChange={(e) => { setPriceSet(e.target.value); setFolds({}); }} aria-label="New or old Excel format" title="New or old price Excel">
                                    {FORMATS.map((f) => <option key={f} value={f}>{f} ({all.filter((l) => inFormat(l, f) && isForeign(l) === foreign).length})</option>)}
                                </select>
                                {/* These two and the list at the side show the format chosen. Their names stay, so that it is clear which is which; the one of the open list is marked. */}
                                {KINDS.map(([name, abroad]) => {
                                    const group = CATEGORIES.flatMap((c) => all.filter((l) => l.category === c && isForeign(l) === abroad && inFormat(l, priceSet)));
                                    return (
                                        <SearchSelect key={name} className={`price-pick ${foreign === abroad ? 'is-open' : ''}`} value="" placeholder={`${name} (${group.length})`} aria-label={name}
                                            onChange={(id) => id && id !== open.id && openList(id)} searchPlaceholder="Search by machine..." listWidth={320}
                                            options={group.map((l) => ({ value: l.id, group: `${l.category} (${group.filter((x) => x.category === l.category).length})`, label: l.title, sub: l.listDate?.split('-').reverse().join('-') }))} />
                                    );
                                })}
                                {mayEdit && <button type="button" className="btn" onClick={() => setRenaming((r) => !r)} aria-expanded={renaming} title="Change the name of this price list"><Pencil /> Rename</button>}
                                {mayCreate && <button type="button" className="btn" onClick={saveAsFormat} disabled={Boolean(busy)} title="Keep this sheet in the list as well, to use it again"><BookmarkPlus /> Save as format</button>}
                            </div>
                            <div className={`rich-row ${tools || dirty ? '' : 'is-closed'}`}>
                                <RichToolbar columns canEdit={mayEdit} editor={{ get current() { return sheet.current?.editor.current || null; } }} onChanged={() => sheet.current?.changed()}
                                    getAll={() => { const body = sheet.current.body(); return { html: body, text: htmlToText(body) }; }} />
                                {mayEdit && (
                                    <button type="button" className={`btn btn-sm rich-save ${dirty ? 'btn-primary' : ''}`} onClick={save} disabled={Boolean(busy) || !dirty} title={dirty ? 'Save the changes (Ctrl+S)' : 'Everything is saved'}>
                                        {spinner('save', Save)} {dirty ? 'Save' : 'Saved'}
                                    </button>
                                )}
                            </div>
                            <PriceSheet key={open.id} list={open} editable={mayEdit} sheet={sheet} onDirty={() => setDirty(true)} />
                        </>
                    )}
                </div>
            </div>
        </>
    );
}
