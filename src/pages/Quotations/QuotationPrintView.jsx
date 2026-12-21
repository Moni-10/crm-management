import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, FileDown, Info, Pencil, Printer, Save, SlidersHorizontal } from 'lucide-react';
import {
    buildSheetHtml,
    DEFAULT_CALIBRATION,
    loadCalibration,
    quotationTotals,
    saveCalibration
} from '../../components/quotation/quotationSheet';
import { attachEditing } from '../../components/quotation/sheetEditing';
import { Modal, PageHeader, useConfirm } from '../../components/ui';
import { addFormatTexts, companyChange, FORMAT_GROUPS, QUOTATION_FORMATS, suggestFormats } from '../../config/quotationFormats';
import { useCompany } from '../../context/CompanyContext';

const PAGE_W = 794; // A4 width in CSS pixels
const PAGE_H = 1123;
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
 *   onEdit       - (quotation) => void; opens the full form
 *   onChange     - (quotation) => void; for an open form, called after every change instead of the above
 *   autoDownload - open the print dialog with the letterhead straight away (used by Share > Download PDF)
 */
export default function QuotationPrintView({ data: initial, companies = [], onSave, onCompanyChange, onEdit, onChange, onClose, autoDownload = false }) {
    const confirm = useConfirm();
    const editable = Boolean(onSave || onChange);
    // version makes the sheet load again after every change, also when the change was not valid
    const [{ data, version }, setDraft] = useState({ data: initial, version: 0 });
    const latest = useRef(initial);
    const collect = useRef(null); // reads what was typed on the sheet; null while the sheet is loading
    const pendingPrint = useRef(autoDownload ? { withLetterhead: true } : null); // print as soon as the sheet has loaded
    const [dirty, setDirty] = useState(false);
    const [busy, setBusy] = useState(false);
    const { company: mainCompany } = useCompany();
    const companyId = data.companyId || 1;
    const company = companies.find((c) => c.id === companyId) || mainCompany;
    const frameRef = useRef(null);
    const boxRef = useRef(null);
    const [calibration, setCalibration] = useState(loadCalibration);
    const [askPaper, setAskPaper] = useState(false); // the "which paper is in the printer?" dialog
    const [showAdjust, setShowAdjust] = useState(false);
    const [view, setView] = useState('sheet'); // 'sheet' = like the paper, 'print' = only what will print
    const [scale, setScale] = useState(1);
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
        const update = () => setScale(Math.min(1, (box.clientWidth - 34) / PAGE_W));
        update();
        const observer = new ResizeObserver(update);
        observer.observe(box);
        return () => observer.disconnect();
    }, []);

    const change = (next) => {
        latest.current = next;
        collect.current = null;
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

    const onSheetLoad = () => {
        const doc = frameRef.current?.contentDocument;
        if (!doc) return;
        setPages(doc.querySelectorAll('.sheet').length || 1);
        if (editable) collect.current = attachEditing(doc, commit);
        const pending = pendingPrint.current;
        pendingPrint.current = null;
        if (pending) printNow(pending.withLetterhead);
    };

    // Puts the cursor in the first text of the sheet (the customer's name).
    const startEditing = () => {
        const field = frameRef.current?.contentDocument?.querySelector('[data-k]');
        if (!field) return;
        frameRef.current.contentWindow.focus();
        field.focus();
        field.scrollIntoView({ block: 'center' });
    };

    const save = async () => {
        const current = commit();
        setBusy(true);
        if (await onSave(current)) setDirty(false);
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

    // The machines and prices stay; the heading, specifications and features of the format are added.
    const chooseFormat = async (id) => {
        const current = commit();
        if (current.details && !(await confirm({ title: 'Change the format?', message: 'The heading, specifications and features on the sheet are replaced. Machines and prices stay.', confirmLabel: 'Change format' }))) return;
        const next = addFormatTexts(current, QUOTATION_FORMATS.find((f) => f.id === id));
        change({ ...next, totalAmount: quotationTotals(next).grand });
        if (!onChange) setDirty(true);
    };
    const suggested = useMemo(() => suggestFormats(data), [data]);

    const back = async () => {
        const before = latest.current;
        const unsaved = !onChange && (commit() !== before || dirty);
        if (unsaved && !(await confirm({ title: 'Leave without saving?', message: 'The changes you made on the sheet are not saved.', confirmLabel: 'Leave', danger: true }))) return;
        onClose();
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
            <div className="print-head">
            <PageHeader title={`Quotation ${data.quotationNumber}`} subtitle={data.companyName}>
                <button type="button" className="btn" onClick={back}><ArrowLeft /> Back</button>
                {editable && <button type="button" className="btn" onClick={startEditing} title="Change the text on the sheet"><Pencil /> Edit</button>}
                {onEdit && <button type="button" className="btn" onClick={() => onEdit(commit())} title="Open the full form: format, machines, GST, bank details"><SlidersHorizontal /> Full form</button>}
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

            <div className="print-hint">
                <Info aria-hidden="true" />
                <span>
                    Put the pre-printed paper of <strong>{company.name}</strong> in the printer. Only the <strong>blue text</strong> is printed;
                    the rest of the sheet (shown here for reference) is already on the paper.
                    {editable && <> <strong>Click any yellow text on the sheet to change it, then Save or Print.</strong></>}
                    {pages > 1 && <> This quotation prints on <strong>{pages} sheets</strong>{calibration.onePage ? ': it is too long for one sheet' : ''}.</>}
                </span>
            </div>

            {editable && !data.details && (
                <div className="print-hint format-hint">
                    <Info aria-hidden="true" />
                    <span>This quotation has only the machine and price. For the full quotation (heading, working width, special features), <strong>choose the quotation format below</strong>. Your machines and prices stay.</span>
                </div>
            )}

            <div className="print-toolbar">
                <select className="select issuer-select" value={companyId} disabled={!editable} onChange={(e) => chooseCompany(Number(e.target.value))} aria-label="Quotation from (our company)" title="Quotation from (our company)">
                    {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                {editable && (
                    <select className={data.details ? 'select format-select' : 'select format-select needed'} value="" onChange={(e) => chooseFormat(e.target.value)} aria-label="Quotation format">
                        <option value="" disabled>{data.details ? 'Change format...' : 'Choose the quotation format...'}</option>
                        {suggested.length > 0 && <optgroup label="Suggested for this machine">{suggested.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}</optgroup>}
                        {FORMAT_GROUPS.map(({ group, formats }) => (
                            <optgroup key={group} label={group}>{formats.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}</optgroup>
                        ))}
                    </select>
                )}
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
                    <p className="muted" style={{ fontSize: 14, marginBottom: 12 }}>
                        Print a test on plain paper held against the pre-printed one, then nudge the text until it
                        lines up. Saved on this computer.
                    </p>
                    <div className="cal-panel-grid">
                        <Slider label="Move right" value={calibration.offsetX} min={-20} max={20} step={0.5} unit=" mm" onChange={(v) => updateCalibration({ offsetX: v })} />
                        <Slider label="Move down" value={calibration.offsetY} min={-20} max={20} step={0.5} unit=" mm" onChange={(v) => updateCalibration({ offsetY: v })} />
                        <Slider label="Text size" value={calibration.fontSize} min={7} max={14} step={0.5} unit=" pt" onChange={(v) => updateCalibration({ fontSize: v })} />
                    </div>
                    <button type="button" className="btn btn-sm" onClick={resetCalibration}>Reset</button>
                </div>
            )}

            <div className="sheet-box" ref={boxRef}>
                <div style={{ height: height * scale, width: PAGE_W * scale }}>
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
