import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Copy, FilePlus2, Pencil, Search, Trash2 } from 'lucide-react';
import { quotationLibraryApi } from '../../api';
import { EmptyState, ErrorState, Loading, Modal, useConfirm } from '../../components/ui';
import { buildSheetHtml, DEFAULT_CALIBRATION } from '../../components/quotation/quotationSheet';
import { applyLibrary } from '../../components/quotation/freeSheet';
import { cleanRows, copyRich, rowsToText } from '../../components/quotation/richText';
import { CATEGORIES } from '../../config/quotationCategories';
import { useCompany } from '../../context/CompanyContext';
import { useAuth } from '../../context/AuthContext';
import { formatDate, showToast } from '../../utils/helpers';
import { canCreate, canDelete, canEdit } from '../../utils/roleCheck';

const PAGE_W = 794;
const PAGE_H = 1123;
const PAGE_GAP = 16;

// The customer lines of a format as the fields of a quotation: first line = company, the rest = address.
export const customerOf = (entry) => {
    const [first = '', ...rest] = String(entry.customer || '').split('\n').map((line) => line.trim()).filter(Boolean);
    return { companyName: first.replace(/^\W*M\s*\/\s*S[\s.,-]*/i, ''), address: rest.join('\n') };
};
// A format shown as a quotation to its own customer.
export const sampleOf = (entry) => applyLibrary({ ...customerOf(entry), quotationNumber: '', quotationDate: '', partyName: '', mobile: '', companyId: 1, machineDetails: [] }, entry);

const priceOf = (entry) => (entry.amount ? `${entry.currency === 'USD' ? 'USD' : '₹'} ${Number(entry.amount).toLocaleString(entry.currency === 'USD' ? 'en-US' : 'en-IN')}` : '');

function Preview({ entry, company }) {
    const box = useRef(null);
    const [scale, setScale] = useState(0.6);
    const [pages, setPages] = useState(1);
    const html = useMemo(() => buildSheetHtml(sampleOf(entry), DEFAULT_CALIBRATION, { company }), [entry, company]);
    useEffect(() => {
        const element = box.current;
        const observer = new ResizeObserver(() => setScale(Math.min(1, element.clientWidth / PAGE_W)));
        observer.observe(element);
        return () => observer.disconnect();
    }, []);
    const height = PAGE_H * pages + PAGE_GAP * (pages - 1);
    return (
        <div ref={box} className="library-sheet">
            <div style={{ height: height * scale }}>
                <iframe title="Format" srcDoc={html} onLoad={(e) => setPages(e.target.contentDocument.querySelectorAll('.sheet').length || 1)}
                    style={{ width: PAGE_W, height, border: 0, transform: `scale(${scale})`, transformOrigin: 'top left', background: '#fff' }} />
            </div>
        </div>
    );
}

/**
 * All complete quotation formats, by category, with a search over the full text and a preview.
 *   current - number of the open quotation, or '' ; onUse(entry) puts the format on it
 *   onNew(entry) - start a new quotation with this format
 *   onEdit(entry) - open the format itself for editing
 */
export default function FormatLibrary({ current, onUse, onNew, onEdit, onClose }) {
    const { user } = useAuth();
    const { company } = useCompany();
    const confirm = useConfirm();
    const [query, setQuery] = useState('');
    const search = useDeferredValue(query.trim());
    const [category, setCategory] = useState('');
    const [folds, setFolds] = useState({}); // { category: true = opened, false = folded in }; all start folded in
    const [list, setList] = useState(null);
    const [error, setError] = useState('');
    const [round, setRound] = useState(0);
    const [chosenId, setChosenId] = useState('');
    const [entry, setEntry] = useState(null); // the chosen format with its text

    useEffect(() => {
        let active = true;
        const timer = setTimeout(async () => {
            try {
                const found = await quotationLibraryApi.list(search);
                if (active) { setList(found); setError(''); }
            } catch (err) {
                if (active) setError(err.message);
            }
        }, search ? 250 : 0);
        return () => { active = false; clearTimeout(timer); };
    }, [search, round]);

    const shown = useMemo(() => (list || []).filter((f) => !category || f.category === category), [list, category]);
    const openId = shown.some((f) => f.id === chosenId) ? chosenId : shown[0]?.id;
    useEffect(() => {
        if (!openId) return undefined;
        let active = true;
        quotationLibraryApi.get(openId).then((found) => active && setEntry(found)).catch((err) => active && showToast(err.message, 'error'));
        return () => { active = false; };
    }, [openId]);
    const open = entry?.id === openId ? entry : null;

    const copyText = async () => {
        const body = cleanRows(open.body);
        const customer = open.customer ? `${open.customer}\n\n` : '';
        await copyRich(`${customer.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n/g, '<br>')}<table>${body}</table>`, customer + rowsToText(body));
        showToast('The complete quotation is copied. Paste it anywhere.');
    };
    const remove = async () => {
        if (!(await confirm({ title: `Delete the format "${open.title}"?`, message: 'It is removed from the formats. Quotations made with it stay.', confirmLabel: 'Delete format', danger: true }))) return;
        try {
            await quotationLibraryApi.remove(open.id);
            setRound((n) => n + 1);
        } catch (err) {
            showToast(err.message, 'error');
        }
    };

    const unfolded = (name) => folds[name] ?? Boolean(query.trim() || category); // what was searched for is shown at once
    const counts = {};
    (list || []).forEach((f) => { counts[f.category] = (counts[f.category] || 0) + 1; });
    const groups = CATEGORIES.map((name) => [name, shown.filter((f) => f.category === name)]).filter(([, formats]) => formats.length);

    return (
        <Modal size="full" title="All quotation formats" onClose={onClose}>
            {error ? <ErrorState message={error} onRetry={() => setRound((n) => n + 1)} /> : !list ? <Loading label="Loading formats..." /> : (
                <div className="library">
                    <div className="library-side">
                        <div className="search-field">
                            <Search aria-hidden="true" />
                            <input className="input" placeholder="Search machine, customer, price or any word" value={query} onChange={(e) => { setQuery(e.target.value); setFolds({}); }} aria-label="Search formats" />
                        </div>
                        <select className="select" value={category} onChange={(e) => { setCategory(e.target.value); setFolds({}); }} aria-label="Category">
                            <option value="">All categories ({list.length})</option>
                            {CATEGORIES.filter((name) => counts[name]).map((name) => <option key={name} value={name}>{name} ({counts[name]})</option>)}
                        </select>
                        <div className="library-list">
                            {groups.length === 0 && <EmptyState icon={Search} title="No format found">Try another word or category.</EmptyState>}
                            {groups.map(([name, formats]) => (
                                <section key={name}>
                                    <h3><button type="button" className={formats.some((f) => f.id === openId) ? 'has-open' : ''} onClick={() => setFolds((f) => ({ ...f, [name]: !unfolded(name) }))} aria-expanded={unfolded(name)}><ChevronDown className={unfolded(name) ? '' : 'folded'} /> {name} <span>{formats.length}</span></button></h3>
                                    {unfolded(name) && formats.map((f) => (
                                        <button key={f.id} type="button" className={f.id === openId ? 'active' : ''} aria-pressed={f.id === openId} onClick={() => setChosenId(f.id)}>
                                            <strong>{f.title}</strong>
                                            <span>{[customerOf(f).companyName, priceOf(f)].filter(Boolean).join(' · ')}</span>
                                        </button>
                                    ))}
                                </section>
                            ))}
                        </div>
                    </div>
                    <div className="library-main">
                        {open && (
                            <>
                                <div className="library-actions">
                                    {current && <button type="button" className="btn btn-primary" onClick={() => onUse(open)}><Copy /> Use on {current}</button>}
                                    {canCreate(user, 'quotations') && <button type="button" className={current ? 'btn' : 'btn btn-primary'} onClick={() => onNew(open)}><FilePlus2 /> New quotation</button>}
                                    <button type="button" className="btn" onClick={copyText}><Copy /> Copy all text</button>
                                    {canEdit(user, 'quotations', open) && <button type="button" className="btn" onClick={() => onEdit(open)}><Pencil /> Edit format</button>}
                                    {canDelete(user, 'quotations') && <button type="button" className="icon-btn danger" onClick={remove} aria-label="Delete format" title="Delete format"><Trash2 /></button>}
                                    <span className="muted">{[open.source, open.updatedAt !== open.createdAt && `changed ${formatDate(open.updatedAt.slice(0, 10))}`].filter(Boolean).join(' · ')}</span>
                                </div>
                                <Preview entry={open} company={company} />
                            </>
                        )}
                        {!open && openId && <Loading label="Opening..." />}
                    </div>
                </div>
            )}
        </Modal>
    );
}
