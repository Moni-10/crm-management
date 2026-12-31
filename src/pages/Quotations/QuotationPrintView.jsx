import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, BookmarkPlus, CopyPlus, FileDown, Info, LayoutList, List, Pencil, Printer, Save, SlidersHorizontal, X } from 'lucide-react';
import {
    buildSheetHtml,
    DEFAULT_CALIBRATION,
    loadCalibration,
    quotationTotals,
    saveCalibration
} from '../../components/quotation/quotationSheet';
import { attachEditing } from '../../components/quotation/sheetEditing';
import { attachRich } from '../../components/quotation/richEditing';
import { isFree, toFree, withBody } from '../../components/quotation/freeSheet';
import { rowsToText } from '../../components/quotation/richText';
import RichToolbar from '../../components/quotation/RichToolbar';
import SheetZoom from '../../components/quotation/SheetZoom';
import { Modal, PageHeader, useConfirm } from '../../components/ui';
import { addFormatTexts, companyChange, QUOTATION_FORMATS } from '../../config/quotationFormats';
import FormatSelect from './FormatSelect';
import { useCompany } from '../../context/CompanyContext';

const PAGE_W = 794; // A4 width in CSS pixels
const PAGE_H = 1123;
const HINT_CLOSED = 'quotationHintClosed'; // the blue information line stays closed until the browser is closed
const PAGE_GAP = 16; // between sheets on screen, see .sheet + .sheet in detailedSheet.js

function Slider({ label, value, min, max, step, unit, onChange }) {
    return (
        <label className="cal-field">
            <span>{label}: <strong>{value}{unit}</strong></span>
            <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(parseFloat(e.target.value))} />
        </label>
    );
}

/**
 * Print screen for one quotation.
 * Shows the A4 sheet like the pre-printed paper. "Print on pre-printed paper" prints ONLY the
 * entered data; "Download PDF" prints the full sheet including the letterhead.
 * The texts can be changed on the sheet itself when onSave or onChange is given.
 *   data         - the quotation to start from
 *   companies    - our own companies; the sheet uses the letterhead of data.companyId
 *   onSave       - async (quotation) => saved?; for a saved quotation, called by the Save button
 *   onCompanyChange - async (companyId) => saved?; a company chosen here is saved straight away
 *   onChange     - (quotation) => void; for an open form, called after every change instead of the above
 *   onLibrary    - (quotation) => void; opens all formats
 *   onDuplicate  - (quotation) => void; makes a copy of a saved quotation
 *   onSaveFormat - (quotation) => void; keeps this sheet as a format
 *   title        - heading of the page, when it is not a quotation
 *   leaveRef     - ref that gets: async () => may the sheet close? (asks when something is unsaved)
 *   autoDownload - open the print dialog with the letterhead straight away (used by Share > Download PDF)
 */
export default function QuotationPrintView({ data: initial, companies = [], onSave, onCompanyChange, onChange, onLibrary, onDuplicate, onSaveFormat, title, onClose, leaveRef, autoDownload = false }) {
    const confirm = useConfirm();
    const editable = Boolean(onSave || onChange);
    // version makes the sheet load again after every change, also when the change was not valid
    const [{ data, version }, setDraft] = useState({ data: initial, version: 0 });
    const latest = useRef(initial);
    const collect = useRef(null); // reads what was typed on the sheet; null while the sheet is loading
    const rich = useRef(null); // the Word-like editor of a free sheet, see richEditing.js
    const history = useRef([]); // earlier versions of a free sheet, for undo
    const caret = useRef(null); // where the cursor goes after the sheet is drawn again
    const pendingPrint = useRef(autoDownload ? { withLetterhead: true } : null); // print as soon as the sheet has loaded
    const [dirty, setDirty] = useState(false);
    const [busy, setBusy] = useState(false);
    const { company: mainCompany } = useCompany();
    const companyId = data.companyId || 1;
    const company = companies.find((c) => c.id === companyId) || mainCompany;
    const frameRef = useRef(null);
    const boxRef = useRef(null);
    const headRef = useRef(null);
    const toolsRef = useRef(null); // the row with the editing buttons
    const showTools = useRef(false); // Edit was pressed: bring that row and the sheet into view
    const [calibration, setCalibration] = useState(loadCalibration);
    const [askPaper, setAskPaper] = useState(false); // the "which paper is in the printer?" dialog
    const [showAdjust, setShowAdjust] = useState(false);
    const [showHint, setShowHint] = useState(() => { try { return !sessionStorage.getItem(HINT_CLOSED); } catch { return true; } });
    const [view, setView] = useState('sheet'); // 'sheet' = like the paper, 'print' = only what will print
    const [fit, setFit] = useState(1);
    const [big, setBig] = useState(false);
    const scale = big ? Math.max(fit, 0.95) : fit;
    const [pages, setPages] = useState(1); // a detailed quotation can need several sheets
    const height = PAGE_H * pages + PAGE_GAP * (pages - 1);

    const html = useMemo(
        () => `${buildSheetHtml(data, calibration, { printOnlyPreview: view === 'print', company, editable })}<!-- ${version} -->`,
        [data, version, calibration, view, company, editable]
    );

    // Fit the A4 sheet to the available width.
    useEffect(() => {
        const box = boxRef.current;
        if (!box) return undefined;
        const update = () => setFit(Math.min(1, (box.clientWidth - 34) / PAGE_W));
        update();
        const observer = new ResizeObserver(update);
        observer.observe(box);
        return () => observer.disconnect();
    }, []);

    // The heading with its buttons stays at the top; the editing buttons stay right under it, however many lines it takes.
    useEffect(() => {
        const head = headRef.current;
        const update = () => toolsRef.current?.style.setProperty('--head-h', `${head.offsetHeight}px`);
        const observer = new ResizeObserver(update);
        observer.observe(head);
        return () => observer.disconnect();
    }, []);

    const change = (next) => {
        latest.current = next;
        collect.current = null;
        rich.current = null;
        setDraft((d) => ({ data: next, version: d.version + 1 }));
        if (onChange) onChange(next);
    };

    // Takes over what was typed on the sheet (totals are worked out again). -> the current quotation
    const commit = () => {
        const next = collect.current ? collect.current(latest.current) : latest.current;
        if (next !== latest.current) {
            change(next);
            if (!onChange) setDirty(true);
        }
        return latest.current;
    };

    const printNow = (withLetterhead) => {
        const frame = frameRef.current;
        if (!frame?.contentWindow) return;
        frame.contentDocument.body.classList.toggle('data-only', !withLetterhead);
        frame.contentWindow.focus();
        frame.contentWindow.print();
    };
    const print = (withLetterhead) => {
        commit();
        if (editable && !collect.current) pendingPrint.current = { withLetterhead };
        else printNow(withLetterhead);
    };

    // Draws a free sheet again while it is being edited: the text goes on on the next page, or undo.
    const drawAgain = (body, position) => {
        const fields = collect.current ? collect.current(latest.current) : latest.current;
        caret.current = position;
        change(withBody(fields, body));
        if (!onChange) setDirty(true);
    };

    const onSheetLoad = () => {
        const doc = frameRef.current?.contentDocument;
        if (!doc) return;
        setPages(doc.querySelectorAll('.sheet').length || 1);
        if (editable) {
            const fields = attachEditing(doc, commit);
            const free = isFree(latest.current) ? attachRich(doc, { rows: true, history: history.current, onDraw: drawAgain }) : null;
            rich.current = free;
            collect.current = (current) => {
                const next = fields(current);
                return free?.changed() ? withBody(next, free.html()) : next;
            };
            if (free && caret.current !== null) {
                frameRef.current.contentWindow.focus();
                free.focusAt(caret.current);
            }
            caret.current = null;
            if (showTools.current) toolsRef.current?.scrollIntoView({ block: 'start' });
            showTools.current = false;
        }
        const pending = pendingPrint.current;
        pendingPrint.current = null;
        if (pending) printNow(pending.withLetterhead);
    };

    const wholeSheet = () => {
        const current = commit();
        const rows = isFree(current) ? current.details.body : toFree(current).details.body;
        const head = [current.companyName && `M/s. ${current.companyName}`, current.partyName, current.address, current.mobile, [current.quotationNumber, current.quotationDate?.split('-').reverse().join('-')].filter(Boolean).join('   ')].filter(Boolean).join('\n');
        return { html: `${head.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n/g, '<br>')}<br><br><table>${rows}</table>`, text: `${head}\n\n${rowsToText(rows)}` };
    };

    // The one Edit button: the whole table can be edited like a Word page, with the same texts and prices.
    // Only opening it is not a change yet, so nothing has to be saved until something is typed.
    const startEditing = () => {
        const current = commit();
        if (isFree(current)) {
            toolsRef.current?.scrollIntoView({ block: 'start' });
            frameRef.current?.contentWindow?.focus();
            rich.current?.focusAt(0);
            return;
        }
        caret.current = 0;
        showTools.current = true;
        change(toFree(current));
    };

    const save = async () => {
        const current = commit();
        setBusy(true);
        const saved = await onSave(current);
        setDirty(!saved);
        setBusy(false);
    };

    const chooseCompany = async (id) => {
        commit();
        if (onCompanyChange && !(await onCompanyChange(id))) return false;
        change({ ...latest.current, ...companyChange(latest.current, id) });
        return true;
    };

    // Every company's paper has its boxes in other places, so the sheet must belong to the paper
    // that is in the printer: another paper makes the quotation one of that company.
    const printOnPaper = async (id) => {
        setAskPaper(false);
        if (id === companyId) print(false);
        else if (await chooseCompany(id)) pendingPrint.current = { withLetterhead: false };
    };

    // The machines and prices stay; the heading, specifications and features come from the format. Saved straight away.
    const chooseFormat = async (id) => {
        const current = commit();
        if (current.details && !(await confirm({ title: 'Change the format?', message: `The heading, specifications and features on the sheet are ${id ? 'replaced' : 'removed'}. Machines and prices stay.`, confirmLabel: 'Change format' }))) return;
        const format = QUOTATION_FORMATS.find((f) => f.id === id);
        const next = format ? addFormatTexts(current, format) : { ...current, details: null };
        change({ ...next, totalAmount: quotationTotals(next).grand });
        if (onSave) await save();
    };

    const mayLeave = async () => {
        const before = latest.current;
        const unsaved = !onChange && (commit() !== before || dirty);
        if (unsaved && !(await confirm({ title: 'Leave without saving?', message: 'The changes you made on the sheet are not saved.', confirmLabel: 'Leave', danger: true }))) return false;
        return true;
    };
    const back = async () => { if (await mayLeave()) onClose(); };
    useEffect(() => { if (leaveRef) leaveRef.current = mayLeave; });

    const closeHint = () => {
        setShowHint(false);
        try { sessionStorage.setItem(HINT_CLOSED, '1'); } catch { /* shown again next time */ }
    };

    const updateCalibration = (patch) => {
        const next = { ...calibration, ...patch };
        setCalibration(next);
        saveCalibration(next);
    };

    const chooseOnePage = (onePage) => {
        commit();
        updateCalibration({ onePage });
    };

    const resetCalibration = () => {
        setCalibration({ ...DEFAULT_CALIBRATION });
        saveCalibration(DEFAULT_CALIBRATION);
    };

    return (
        <div>
            <div className="print-head" ref={headRef}>
            <PageHeader title={title || `Quotation ${data.quotationNumber}`} subtitle={data.companyName}>
                <button type="button" className="btn" onClick={back}>{onChange ? <><ArrowLeft /> Back</> : <><List /> All quotations</>}</button>
                {onDuplicate && <button type="button" className="btn" onClick={async () => { if (await mayLeave()) onDuplicate(latest.current); }} title="Make a copy of this quotation with a new number"><CopyPlus /> Duplicate</button>}
                {onSave && <button type="button" className={dirty ? 'btn btn-primary' : 'btn'} onClick={save} disabled={busy}><Save /> {busy ? 'Saving...' : 'Save'}</button>}
                <button type="button" className="btn" onClick={() => print(true)} title="Prints the full sheet including the letterhead">
                    <FileDown /> Download PDF
                </button>
                <button type="button" className="btn btn-primary" onClick={() => (companies.length > 1 ? setAskPaper(true) : print(false))}>
                    <Printer /> Print on pre-printed paper
                </button>
            </PageHeader>
            </div>

            {askPaper && (
                <Modal size="sm" title="Which paper is in the printer?" onClose={() => setAskPaper(false)}>
                    <p className="muted">Look at the company name on the paper and choose the same one. It prints straight away.</p>
                    <div className="paper-choice">
                        {companies.map((c) => (
                            <button key={c.id} type="button" className={c.id === companyId ? 'btn btn-primary' : 'btn'} onClick={() => printOnPaper(c.id)}>
                                <Printer /> {c.name}
                            </button>
                        ))}
                    </div>
                </Modal>
            )}

            {showHint && <div className="print-hint">
                <Info aria-hidden="true" />
                <span>
                    Put the pre-printed paper of <strong>{company.name}</strong> in the printer. Only the <strong>blue text</strong> is printed;
                    the rest of the sheet (shown here for reference) is already on the paper.
                    {editable && <> <strong>To change anything, press Edit and click on the text. Then Save or Print.</strong></>}
                    {pages > 1 && <> This quotation prints on <strong>{pages} sheets</strong>{calibration.onePage ? ': it is too long for one sheet' : ''}.</>}
                </span>
                <button type="button" className="icon-btn sm panel-close" onClick={closeHint} aria-label="Close this information" title="Close"><X /></button>
            </div>}

            <div className="print-toolbar">
                <select className="select issuer-select" value={companyId} disabled={!editable} onChange={(e) => chooseCompany(Number(e.target.value))} aria-label="Quotation from (our company)" title="Quotation from (our company)">
                    {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                {onLibrary && <button type="button" className="btn btn-primary" onClick={() => onLibrary(commit(), change, setDirty)}><LayoutList /> All formats</button>}
                {editable && !title && <FormatSelect quotation={data} onChange={chooseFormat} />}
                <div className="segmented" role="group" aria-label="Preview mode">
                    <button type="button" className={view === 'sheet' ? 'active' : ''} onClick={() => setView('sheet')}>Full sheet</button>
                    <button type="button" className={view === 'print' ? 'active' : ''} onClick={() => setView('print')}>Print only</button>
                </div>
                {data.details && (
                    <div className="segmented" role="group" aria-label="Number of sheets">
                        <button type="button" className={calibration.onePage ? 'active' : ''} onClick={() => chooseOnePage(true)} title="Smaller text, so that everything fits on one sheet">1 page</button>
                        <button type="button" className={calibration.onePage ? '' : 'active'} onClick={() => chooseOnePage(false)} title="Large text; a long quotation takes more sheets">Large text</button>
                    </div>
                )}
                <button type="button" className="btn btn-sm" onClick={() => setShowAdjust((v) => !v)} aria-expanded={showAdjust}>
                    <SlidersHorizontal /> Adjust position
                </button>
            </div>

            {showAdjust && (
                <div className="cal-panel">
                    <button type="button" className="icon-btn sm panel-close" onClick={() => setShowAdjust(false)} aria-label="Close adjust position" title="Close"><X /></button>
                    <p className="muted" style={{ fontSize: 14, marginBottom: 12 }}>
                        Print a test on plain paper held against the pre-printed one, then nudge the text until it
                        lines up. Saved on this computer. If the print slants down to the right, raise the right side
                        by as many mm as it is too low; if it slants up, choose a minus value.
                    </p>
                    <div className="cal-panel-grid">
                        <Slider label="Move right" value={calibration.offsetX} min={-20} max={20} step={0.5} unit=" mm" onChange={(v) => updateCalibration({ offsetX: v })} />
                        <Slider label="Move down" value={calibration.offsetY} min={-20} max={20} step={0.5} unit=" mm" onChange={(v) => updateCalibration({ offsetY: v })} />
                        <Slider label="Raise right side (slanting print)" value={calibration.tilt} min={-10} max={10} step={0.5} unit=" mm" onChange={(v) => { updateCalibration({ tilt: v }); setView('print'); }} />
                        <Slider label="Text size" value={calibration.fontSize} min={7} max={14} step={0.5} unit=" pt" onChange={(v) => updateCalibration({ fontSize: v })} />
                    </div>
                    <button type="button" className="btn btn-sm" onClick={resetCalibration}>Reset</button>
                </div>
            )}

            <div className="rich-row" ref={toolsRef}>
                {editable && <button type="button" className="btn btn-sm btn-primary" onClick={startEditing} title="Change everything on the sheet: text, prices, rows, cut, copy and paste"><Pencil /> Edit</button>}
                <RichToolbar editor={rich} getAll={wholeSheet} canEdit={editable && isFree(data)} />
                {onSaveFormat && <button type="button" className="btn btn-sm" onClick={() => onSaveFormat(commit())} title="Keep this sheet in All formats, to use it again"><BookmarkPlus /> Save as format</button>}
            </div>

            {fit < 0.9 && <SheetZoom big={big} onChange={setBig} />}
            <div className={`sheet-box ${big ? 'is-big' : ''}`} ref={boxRef}>
                <div style={{ flex: 'none', height: height * scale, width: PAGE_W * scale }}>
                    <iframe
                        ref={frameRef}
                        title="Quotation sheet"
                        srcDoc={html}
                        onLoad={onSheetLoad}
                        style={{
                            width: PAGE_W,
                            height,
                            border: 'none',
                            transform: `scale(${scale})`,
                            transformOrigin: 'top left',
                            boxShadow: '0 2px 12px rgba(0,0,0,0.25)',
                            background: '#fff'
                        }}
                    />
                </div>
            </div>
        </div>
    );
}
