import { useMemo, useState } from 'react';
import { Modal } from '../../components/ui';
import { formatCurrency } from '../../utils/helpers';
import { quotationsFromText } from '../../utils/quotationText';
import { rowsToRecords } from '../../utils/spreadsheet';
import { WORD_ACCEPT, readWord, wordRows } from '../../utils/wordFile';

const SHOWN = 100; // rows on the screen at once; the search finds the others

/**
 * "Import Word" for quotations. Reads quotations written in Word (one or many per file) and shows them
 * to be checked; the ticked ones are saved. A Word file holding a table of quotations works as well.
 *   columns   - the columns such a table may have
 *   onLetters - async (quotations) => { created, failed, errors }; quotations as read from the text
 *   onRows    - async (records) => the same, for the rows of a table
 */
export default function WordQuotations({ columns, onLetters, onRows, onClose, onDone }) {
    const [found, setFound] = useState([]); // { id, file, tick, quotation | record }
    const [problems, setProblems] = useState([]);
    const [query, setQuery] = useState('');
    const [busy, setBusy] = useState('');
    const [result, setResult] = useState(null);

    const handleFiles = async (event) => {
        const files = [...(event.target.files || [])];
        if (!files.length) return;
        setBusy('Reading...');
        setResult(null);
        const list = [];
        const failed = [];
        for (const file of files) {
            try {
                const content = await readWord(file);
                const quotations = quotationsFromText(content.text);
                if (quotations.length) list.push(...quotations.map((quotation) => ({ file: file.name, quotation })));
                else {
                    let table = { records: [], missingRequired: ['Company'] };
                    try { table = rowsToRecords(wordRows(content), columns); } catch { /* no table either: named below */ }
                    const isList = table.records.some((r) => r.machineName || r.unitPrice || r.quotationNumber); // not a list of parties
                    if (table.missingRequired.length || !isList) failed.push(`${file.name}: no "QUOTATION FOR ..." heading and no table with Company and Machine columns found`);
                    else list.push(...table.records.map((record) => ({ file: file.name, record })));
                }
            } catch (err) {
                failed.push(`${file.name}: ${err.message}`);
            }
        }
        setFound(list.map((entry, id) => ({ ...entry, id, tick: list.length === 1 })));
        setProblems(failed);
        setBusy('');
    };

    const patch = (id, change) => setFound((all) => all.map((e) => (e.id === id ? { ...e, ...change } : e)));
    const setCustomer = (entry, companyName) => patch(entry.id, { quotation: { ...entry.quotation, companyName } });
    const setPrice = (entry, text) => {
        const unitPrice = Number(text.replace(/[^\d.]/g, '')) || 0;
        const [first, ...others] = entry.quotation.machineDetails;
        patch(entry.id, { quotation: { ...entry.quotation, machineDetails: [{ ...first, unitPrice, amount: unitPrice }, ...others] } });
    };

    const matching = useMemo(() => {
        const words = query.toLowerCase().split(/\s+/).filter(Boolean);
        if (!words.length) return found;
        return found.filter(({ file, quotation: q, record: r }) => {
            const text = (q ? [file, q.companyName, q.mobile, q.address, q.heading] : [file, ...Object.values(r)]).join(' ').toLowerCase();
            return words.every((w) => text.includes(w));
        });
    }, [found, query]);
    const shown = matching.slice(0, SHOWN);
    const ticked = found.filter((e) => e.tick);
    const nameless = ticked.filter((e) => e.quotation && !e.quotation.companyName.trim()).length;
    const allTicked = shown.length > 0 && shown.every((e) => e.tick);
    const tickAll = () => {
        const ids = new Set(shown.map((e) => e.id));
        setFound((all) => all.map((e) => (ids.has(e.id) ? { ...e, tick: !allTicked } : e)));
    };

    const save = async () => {
        setBusy('Saving...');
        const total = { created: 0, failed: 0, errors: [] };
        const add = (r) => { total.created += r.created; total.failed += r.failed; total.errors.push(...r.errors.map((e) => e.message)); };
        try {
            const letters = ticked.filter((e) => e.quotation).map((e) => e.quotation);
            const rows = ticked.filter((e) => e.record).map((e) => e.record);
            if (letters.length) add(await onLetters(letters));
            if (rows.length) add(await onRows(rows));
        } catch (err) {
            total.errors.push(err.message || 'Could not save');
        }
        setResult(total);
        setBusy('');
    };

    const close = () => {
        onClose();
        if (result?.created) onDone();
    };

    return (
        <Modal
            size="lg"
            title="Import quotations from Word"
            onClose={close}
            footer={(
                <>
                    <button type="button" className="btn" onClick={close}>{result ? 'Close' : 'Cancel'}</button>
                    {!result && (
                        <button type="button" className="btn btn-primary" onClick={save} disabled={!ticked.length || nameless > 0 || Boolean(busy)}>
                            {busy || `Save ${ticked.length || ''} quotation${ticked.length === 1 ? '' : 's'}`}
                        </button>
                    )}
                </>
            )}
        >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <p>Choose your quotation files (.docx or .doc). The customer, machine, features, price and terms are read from the file.</p>
                {!result && <input type="file" multiple accept={WORD_ACCEPT} onChange={handleFiles} disabled={Boolean(busy)} aria-label="Choose one or more Word files" />}
                {busy && <p role="status">{busy}</p>}
                {problems.length > 0 && <div className="alert warning" role="status"><span>{problems.join('; ')}</span></div>}

                {found.length > 0 && !result && (
                    <>
                        <p><strong>{found.length.toLocaleString('en-IN')}</strong> quotation(s) found. Tick the ones to save, and check the customer and price. They are saved as Draft.</p>
                        {found.length > 5 && <input className="input" placeholder="Search by customer, mobile or machine" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search the quotations found" />}
                        <div className="table-wrap card">
                            <table className="table word-quotes">
                                <thead>
                                    <tr><th><input type="checkbox" checked={allTicked} onChange={tickAll} aria-label="Tick all shown" /></th><th>Customer</th><th>Machine</th><th>Price (Rs.)</th></tr>
                                </thead>
                                <tbody>
                                    {shown.map((e) => {
                                        const q = e.quotation;
                                        const label = q ? q.companyName || q.machineDetails[0].machineName : e.record.companyName;
                                        const others = q ? q.amounts.filter((a) => !q.machineDetails.some((m) => m.amount === a)) : [];
                                        return (
                                            <tr key={e.id}>
                                                <td><input type="checkbox" checked={e.tick} onChange={() => patch(e.id, { tick: !e.tick })} aria-label={`Tick ${label}`} /></td>
                                                <td>
                                                    {q ? <input className="input" value={q.companyName} placeholder="Customer name" onChange={(ev) => setCustomer(e, ev.target.value)} aria-label="Customer name" /> : e.record.companyName}
                                                    <div className="cell-sub">{q ? [q.mobile, q.address.split('\n')[0]].filter(Boolean).join(' · ') : e.record.mobile}</div>
                                                </td>
                                                <td>
                                                    {q ? q.machineDetails.map((m) => m.machineName).join(', ') : e.record.machineName}
                                                    <div className="cell-sub">{e.file}</div>
                                                </td>
                                                <td>
                                                    {q ? (
                                                        <>
                                                            {q.machineDetails.length === 1
                                                                ? <input className="input" inputMode="decimal" value={q.machineDetails[0].amount ? q.machineDetails[0].amount.toLocaleString('en-IN') : ''} placeholder="No price found" onChange={(ev) => setPrice(e, ev.target.value)} aria-label="Price" />
                                                                : q.machineDetails.map((m, i) => <div key={i}>{formatCurrency(m.amount)}</div>)}
                                                            <div className="cell-sub">
                                                                {q.gstTax > 0 && `+ GST ${q.gstTax}% `}
                                                                {q.foreign && 'The price in the file is in USD. '}
                                                                {others.length > 0 && `Also in the file: ${others.slice(0, 6).map((a) => a.toLocaleString('en-IN')).join(', ')}`}
                                                            </div>
                                                        </>
                                                    ) : e.record.unitPrice}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                        {matching.length > SHOWN && <p className="muted">Showing the first {SHOWN} of {matching.length.toLocaleString('en-IN')}. Search to find the others.</p>}
                        {nameless > 0 && <div className="alert warning" role="status"><span>{nameless} ticked quotation(s) have no customer name. Fill it in to save.</span></div>}
                    </>
                )}

                {result && (
                    <div className={`alert ${result.created ? 'success' : 'error'}`} role="status">
                        <span><strong>{result.created} saved</strong> as Draft{result.failed ? `, ${result.failed} failed` : ''}. {result.errors.slice(0, 10).join('; ')}</span>
                    </div>
                )}
            </div>
        </Modal>
    );
}
