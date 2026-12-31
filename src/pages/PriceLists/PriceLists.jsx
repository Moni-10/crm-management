import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { BookmarkPlus, ChevronDown, ChevronLeft, ChevronRight, CopyPlus, FileSpreadsheet, LayoutList, Loader2, Pencil, Plus, Printer, Save, Search, SlidersHorizontal, Trash2, X } from 'lucide-react';
import { companyApi, priceListsApi } from '../../api';
import ImportButtons from '../../components/bulk/ImportButtons';
import { EmptyState, ErrorState, Loading, PageHeader, SearchSelect, useConfirm } from '../../components/ui';
import { buildPriceHtml, companyOnSheet, DEFAULT_VIEW, loadView, saveView, withLetterhead } from '../../components/quotation/priceSheet';
import { attachRich } from '../../components/quotation/richEditing';
import { cleanHtml, htmlToText } from '../../components/quotation/richText';
import PriceDownload from './PriceDownload';
import SharedLines, { findShared } from './SharedLines';
import RichToolbar from '../../components/quotation/RichToolbar';
import { CATEGORIES, categoryOf, OTHER } from '../../config/quotationCategories';
import { companyHead, letterheadHtml, priceListFromWord, priceListsFromExcel, STANDARD_HEAD } from '../../utils/priceExcel';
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
function PriceSheet({ list, editable, sheet, view, onDirty }) {
    const frame = useRef(null);
    const box = useRef(null);
    const history = useRef([]);
    const caret = useRef(null);
    const [draft, setDraft] = useState({ body: list.body, version: 0 });
    const [scale, setScale] = useState(1);
    const [height, setHeight] = useState(PAGE_H);
    const html = useMemo(() => `${buildPriceHtml({ title: list.title, body: draft.body }, { editable, view })}<!-- ${draft.version} -->`, [list.title, draft, editable, view]);

    useEffect(() => {
        const element = box.current;
        const observer = new ResizeObserver(() => setScale(Math.min(1, (element.clientWidth - 34) / PAGE_W)));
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
            keep: () => { if (editor?.changed()) setDraft((d) => ({ ...d, body: editor.html() })); } // before the view changes
        };
        if (editor && caret.current !== null) editor.focusAt(caret.current);
        caret.current = null;
    };
    return (
        <div className="sheet-box" ref={box}>
            <div style={{ width: PAGE_W * scale, height: height * scale }}>
                <iframe ref={frame} title={list.title} srcDoc={html} onLoad={onLoad}
                    style={{ width: PAGE_W, height, border: 0, transform: `scale(${scale})`, transformOrigin: 'top left', background: '#fff', boxShadow: '0 2px 12px rgba(0,0,0,0.25)' }} />
            </div>
        </div>
    );
}

const NARROW = '(max-width: 1240px)'; // the list stands above the sheet; keep in sync with .price-page in pages.css
const isNarrow = () => window.matchMedia(NARROW).matches;
const MOVE = 'move:'; // in the category list: the choices that move the open price list

export default function PriceLists() {
    const { user } = useAuth();
    const confirm = useConfirm();
    const [query, setQuery] = useState('');
    const search = useDeferredValue(query.trim());
    const [lists, setLists] = useState(null);
    const [all, setAll] = useState([]); // without the search, for the counts
    const [error, setError] = useState('');
    const [round, setRound] = useState(0);
    const [folds, setFolds] = useState({}); // { category: true = opened, false = folded in }; all start folded in
    const [priceSet, setPriceSet] = useState('');
    const [open, setOpen] = useState(null); // the price list on the page
    const [title, setTitle] = useState('');
    const [category, setCategory] = useState('');
    const [dirty, setDirty] = useState(false);
    const [busy, setBusy] = useState('');
    const sheet = useRef(null);
    const fileInput = useRef(null);
    const wordInput = useRef(null);
    const [companies, setCompanies] = useState([]);
    const [companyId, setCompanyId] = useState('');
    const [view, setView] = useState(loadView);
    const [showList, setShowList] = useState(() => !isNarrow()); // on a phone, tablet or small window the sheet comes first
    const [showAdjust, setShowAdjust] = useState(false);
    const savedBody = useRef(''); // the open price list as it was last saved
    const [shared, setShared] = useState(null); // changed lines that other price lists have too
    const closeShared = useCallback(() => setShared(null), []);

    useEffect(() => { companyApi.list().then(setCompanies).catch(() => { /* the letterhead cannot be changed then */ }); }, []);
    useEffect(() => { if (open) setCompanyId(companyOnSheet(open.body, companies)); }, [open?.id, companies]); // eslint-disable-line react-hooks/exhaustive-deps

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

    // Choosing a category opens its first price list and shows only that category in the list.
    const openCategory = async (name) => {
        const first = all.find((l) => l.category === name);
        if (!first || !(await openList(first.id))) return;
        setQuery('');
        setPriceSet('');
        setFolds(Object.fromEntries(CATEGORIES.map((c) => [c, c === name])));
        setShowList(true);
        if (isNarrow()) setTimeout(() => document.querySelector('.price-page .library-list')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 50);
    };

    // The page starts with the price list that was open last.
    useEffect(() => {
        if (open || !all.length) return;
        let last = null;
        try { last = sessionStorage.getItem(LAST_OPEN); } catch { /* none */ }
        openList(all.find((l) => l.id === last)?.id || all[0].id, false);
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
        setFolds((f) => ({ ...f, [created.category]: true }));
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
        const saved = await priceListsApi.update({ id: open.id, title: title.trim() || open.title, category, body, listDate: todayIso() });
        setOpen((o) => ({ ...o, title: saved.title, category: saved.category, listDate: saved.listDate }));
        setDirty(false);
        setRound((n) => n + 1);
        showToast('Price list saved');
        const changes = changedLines(savedBody.current, body);
        savedBody.current = body;
        const others = all.filter((l) => l.id !== open.id && canEdit(user, 'quotations', l));
        const groups = changes.length ? await findShared(changes, others) : [];
        if (groups.length) setShared(groups);
    });
    // Files the open price list under another category at once. Text not yet saved on the page stays as it is.
    const moveTo = (name) => attempt('move', async () => {
        await priceListsApi.update({ id: open.id, category: name });
        setOpen((o) => ({ ...o, category: name }));
        setCategory(name);
        setFolds((f) => ({ ...f, [name]: true }));
        setRound((n) => n + 1);
        showToast(`Moved to ${name}`);
    })();
    const duplicate = attempt('copy', () => create({ title: `${title} - copy`, category, priceSet: open.priceSet, source: open.source, body: sheet.current.body() }, 'Copied. Change what you need and press Save.'));
    const addNew = attempt('new', async () => {
        if (await mayLeave()) await create({ title: 'New price list', category: OTHER, body: blankBody() }, 'New price list. Click on the page to fill it in.');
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
    const changeView = (patch) => {
        sheet.current?.keep();
        const next = { ...view, ...patch };
        setView(next);
        saveView(next);
    };
    const chooseCompany = (id) => {
        sheet.current.draw(withLetterhead(sheet.current.body(), companyHead(companies.find((c) => c.id === id))));
    };
    // Prints the sheet as it is on the screen, with the logo and company.
    const print = () => {
        const { frame } = sheet.current;
        frame.contentWindow.focus();
        frame.contentWindow.print();
    };
    const startEditing = () => {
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
                            title: label, category: categoryOf(label) || categoryOf(name) || OTHER, source: file.name.slice(0, 250), listDate: todayIso(), position: 0,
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
                setFolds((f) => ({ ...f, [last.category]: true }));
                show(last);
                showToast(`${count} price list${count === 1 ? '' : 's'} added`);
            }
            if (failed.length) showToast(`Not added: ${failed.join('; ')}`, 'error');
        })();
    };

    if (error && !lists) return <ErrorState message={error} onRetry={() => setRound((n) => n + 1)} />;
    if (!lists) return <Loading label="Loading price lists..." />;

    const sets = [...new Set(all.map((l) => l.priceSet).filter(Boolean))];
    const shown = lists.filter((l) => !priceSet || l.priceSet === priceSet);
    const groups = CATEGORIES.map((name) => [name, shown.filter((l) => l.category === name)]).filter(([, group]) => group.length);
    const unfolded = (name) => folds[name] ?? Boolean(query.trim() || priceSet); // what was searched for is shown at once
    const spinner = (name, Icon) => (busy === name ? <Loader2 className="spin" /> : <Icon />);

    const openIndex = all.findIndex((l) => l.id === open?.id);
    const mayCreate = canCreate(user, 'quotations');

    return (
        <>
            <div className="quote-nav price-nav">
                <button type="button" className="icon-btn" onClick={() => openList(all[openIndex - 1].id)} disabled={openIndex <= 0} aria-label="Previous price list" title="Previous price list"><ChevronLeft /></button>
                <SearchSelect className="quote-pick" value={open?.id || ''} onChange={(id) => id && id !== open?.id && openList(id)} aria-label="Choose a price list" searchPlaceholder="Search by machine..."
                    options={all.map((l) => ({ value: l.id, label: l.title, sub: [l.category, l.priceSet].filter(Boolean).join(' · ') }))} />
                <button type="button" className="icon-btn" onClick={() => openList(all[openIndex + 1].id)} disabled={openIndex < 0 || openIndex >= all.length - 1} aria-label="Next price list" title="Next price list"><ChevronRight /></button>
                <span className="muted">{openIndex + 1} of {all.length}</span>
                {mayCreate && (
                    <span className="quote-nav-actions">
                        <input ref={fileInput} type="file" accept=".xlsx,.xlsm" multiple hidden onChange={(e) => importFiles([...e.target.files])} />
                        <input ref={wordInput} type="file" accept={WORD_ACCEPT} multiple hidden onChange={(e) => importFiles([...e.target.files])} />
                        <ImportButtons onPick={(kind) => (kind === 'word' ? wordInput : fileInput).current.click()} disabled={Boolean(busy)} />
                        <button type="button" className="btn btn-primary" onClick={addNew} disabled={Boolean(busy)}><Plus /> Add New</button>
                    </span>
                )}
            </div>
            <PageHeader title="Price Excel" subtitle={open ? title : `${all.length} price lists, A4 portrait`}>
                {open && <>
                    {mayEdit && <button type="button" className="btn" onClick={startEditing} title="Change the text on the sheet"><Pencil /> Edit</button>}
                    {mayCreate && <button type="button" className="btn" onClick={duplicate} disabled={Boolean(busy)} title="Make a copy and open it">{spinner('copy', CopyPlus)} Duplicate</button>}
                    {mayEdit && <button type="button" className={dirty ? 'btn btn-primary' : 'btn'} onClick={save} disabled={Boolean(busy)}>{spinner('save', Save)} Save</button>}
                    <PriceDownload onPick={download} busy={busy === 'download'} disabled={Boolean(busy)} />
                    <button type="button" className="btn btn-primary" onClick={print} title="Prints exactly this sheet, with the logo and company"><Printer /> Print</button>
                    {canDelete(user, 'quotations') && <button type="button" className="icon-btn danger" onClick={remove} disabled={Boolean(busy)} aria-label="Delete price list" title="Delete price list"><Trash2 /></button>}
                </>}
            </PageHeader>

            {shared && <SharedLines groups={shared} onClose={closeShared} onChanged={() => setRound((n) => n + 1)} />}

            <div className="print-toolbar">
                {open && companies.length > 0 && (
                    <select className="select issuer-select" value={companyId} disabled={!mayEdit} onChange={(e) => chooseCompany(Number(e.target.value))} aria-label="Letterhead (our company)" title="Letterhead (our company)">
                        {!companyId && <option value="">Own letterhead</option>}
                        {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                )}
                <button type="button" className={showList ? 'btn' : 'btn btn-primary'} onClick={() => setShowList((s) => !s)} aria-expanded={showList}><LayoutList /> {showList ? 'Hide formats' : 'All formats'}</button>
                {open && <>
                    <div className="segmented" role="group" aria-label="Number of pages">
                        <button type="button" className={view.onePage ? 'active' : ''} onClick={() => changeView({ onePage: true })} title="Smaller text, so that everything fits on one page">1 page</button>
                        <button type="button" className={view.onePage ? '' : 'active'} onClick={() => changeView({ onePage: false })} title="Large text; a long price list takes more pages">Large text</button>
                    </div>
                    <button type="button" className="btn btn-sm" onClick={() => setShowAdjust((s) => !s)} aria-expanded={showAdjust}><SlidersHorizontal /> Adjust position</button>
                </>}
            </div>

            {open && showAdjust && (
                <div className="cal-panel">
                    <button type="button" className="icon-btn sm panel-close" onClick={() => setShowAdjust(false)} aria-label="Close adjust position" title="Close"><X /></button>
                    <p className="muted" style={{ fontSize: 14, marginBottom: 12 }}>Moves the price list on the paper. Saved on this computer.</p>
                    <div className="cal-panel-grid">
                        {[['offsetX', 'Move right', -20, 20, 0.5, ' mm'], ['offsetY', 'Move down', -20, 20, 0.5, ' mm'], ['size', 'Text size', 60, 100, 5, '%']].map(([key, label, min, max, step, unit]) => (
                            <label key={key} className="cal-field">
                                <span>{label}: <strong>{view[key]}{unit}</strong></span>
                                <input type="range" min={min} max={max} step={step} value={view[key]} onChange={(e) => changeView({ [key]: Number(e.target.value) })} />
                            </label>
                        ))}
                    </div>
                    <button type="button" className="btn btn-sm" onClick={() => changeView({ offsetX: DEFAULT_VIEW.offsetX, offsetY: DEFAULT_VIEW.offsetY, size: DEFAULT_VIEW.size })}>Reset</button>
                </div>
            )}

            <div className={showList ? 'price-page' : 'price-page wide'}>
                {showList && <aside className="library-side">
                    <div className="search-field">
                        <Search aria-hidden="true" />
                        <input className="input" placeholder="Search machine, size or price" value={query} onChange={(e) => { setQuery(e.target.value); setFolds({}); }} aria-label="Search price lists" />
                    </div>
                    {sets.length > 1 && (
                        <select className="select" value={priceSet} onChange={(e) => { setPriceSet(e.target.value); setFolds({}); }} aria-label="Price set">
                            <option value="">All price sets ({all.length})</option>
                            {sets.map((s) => <option key={s} value={s}>{s} ({all.filter((l) => l.priceSet === s).length})</option>)}
                        </select>
                    )}
                    <div className="library-list">
                        {groups.length === 0 && <EmptyState icon={FileSpreadsheet} title={query || priceSet ? 'No price list found' : 'No price lists yet'}>{query || priceSet ? 'Try another word.' : 'Import your price Excel files or add a new one.'}</EmptyState>}
                        {groups.map(([name, group]) => (
                            <section key={name}>
                                <h3><button type="button" className={group.some((l) => l.id === open?.id) ? 'has-open' : ''} onClick={() => setFolds((f) => ({ ...f, [name]: !unfolded(name) }))} aria-expanded={unfolded(name)}><ChevronDown className={unfolded(name) ? '' : 'folded'} /> {name} <span>{group.length}</span></button></h3>
                                {unfolded(name) && group.map((l) => (
                                    <button key={l.id} type="button" className={l.id === open?.id ? 'active' : ''} aria-pressed={l.id === open?.id} onClick={() => l.id !== open?.id && openList(l.id)}>
                                        <strong>{l.title}</strong>
                                        <span>{[l.priceSet, l.listDate?.split('-').reverse().join('-')].filter(Boolean).join(' · ')}</span>
                                    </button>
                                ))}
                            </section>
                        ))}
                    </div>
                </aside>}

                <div className="price-main">
                    {!open ? <div className="card"><EmptyState icon={FileSpreadsheet} title="No price list open">Choose one on the left, import an Excel file or add a new one.</EmptyState></div> : (
                        <>
                            <div className="price-head">
                                <input className="input price-title" value={title} readOnly={!mayEdit} onChange={(e) => { setTitle(e.target.value); setDirty(true); }} aria-label="Name of the price list" />
                                {/* One list for both: open a category, or put this price list under another one. */}
                                <select className="select" value={category} disabled={Boolean(busy)} aria-label="Category" title="Open a category, or move this price list to another one"
                                    onChange={({ target: { value } }) => (value.startsWith(MOVE) ? moveTo(value.slice(MOVE.length)) : openCategory(value))}>
                                    <optgroup label="Open a category">
                                        {CATEGORIES.map((name) => [name, all.filter((l) => l.category === name).length]).filter(([name, count]) => count || name === category)
                                            .map(([name, count]) => <option key={name} value={name}>{name} ({count})</option>)}
                                    </optgroup>
                                    {mayEdit && (
                                        <optgroup label="Move this price list to">
                                            {CATEGORIES.filter((name) => name !== category).map((name) => <option key={name} value={`${MOVE}${name}`}>{name}</option>)}
                                        </optgroup>
                                    )}
                                </select>
                                {mayCreate && <button type="button" className="btn" onClick={saveAsFormat} disabled={Boolean(busy)} title="Keep this sheet in the list as well, to use it again"><BookmarkPlus /> Save as format</button>}
                            </div>
                            <div className="rich-row">
                                <RichToolbar columns canEdit={mayEdit} editor={{ get current() { return sheet.current?.editor.current || null; } }} onChanged={() => sheet.current?.changed()}
                                    getAll={() => { const body = sheet.current.body(); return { html: body, text: htmlToText(body) }; }} />
                                {mayEdit && (
                                    <button type="button" className={`btn btn-sm rich-save ${dirty ? 'btn-primary' : ''}`} onClick={save} disabled={Boolean(busy) || !dirty} title={dirty ? 'Save the changes (Ctrl+S)' : 'Everything is saved'}>
                                        {spinner('save', Save)} {dirty ? 'Save' : 'Saved'}
                                    </button>
                                )}
                            </div>
                            <PriceSheet key={open.id} list={open} editable={mayEdit} sheet={sheet} view={view} onDirty={(body) => { setDirty(true); if (body) setCompanyId(companyOnSheet(body, companies)); }} />
                        </>
                    )}
                </div>
            </div>
        </>
    );
}
