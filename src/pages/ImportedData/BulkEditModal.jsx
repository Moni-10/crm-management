import { useState } from 'react';
import { X } from 'lucide-react';
import { importedDataApi } from '../../api';
import { columnLabel } from './columns';

const fmt = (n) => Number(n || 0).toLocaleString('en-IN');
const labelStyle = { display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6, color: 'var(--text-1)' };
const checkStyle = { display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 };

/**
 * Excel-style Find & Replace over the imported rows (Ctrl+H).
 *   selectedIds - ticked rows; when there are any, the user can limit the change to them
 *   total       - rows matching the current search + filters
 *   baseQuery   - { q, sheetName, filters } of the table, used for "all matching rows"
 */
export default function BulkEditModal({ columns, selectedIds, total, baseQuery, onClose, onDone }) {
    const [scope, setScope] = useState(selectedIds.length > 0 ? 'selected' : 'all');
    const [column, setColumn] = useState('*');
    const [find, setFind] = useState('');
    const [value, setValue] = useState('');
    const [matchCase, setMatchCase] = useState(false);
    const [wholeCell, setWholeCell] = useState(false);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState(null); // { type, text }

    const body = () => ({
        ...(scope === 'selected' ? { ids: selectedIds } : baseQuery),
        column, mode: 'replace', find, value, matchCase, wholeCell
    });

    const run = async (dryRun) => {
        if (!find) return setMessage({ type: 'error', text: 'Type the text to find.' });
        setMessage(null);
        setBusy(true);
        try {
            const preview = await importedDataApi.bulkUpdate({ ...body(), dryRun: true });
            if (preview.changed === 0) {
                setMessage({ type: 'error', text: `"${find}" was not found.` });
                return;
            }
            if (dryRun) {
                setMessage({ type: 'success', text: `Found in ${fmt(preview.changed)} cells (${fmt(preview.rows)} rows).` });
                return;
            }
            if (!window.confirm(`Replace "${find}" with "${value || '(nothing)'}" in ${fmt(preview.changed)} cells? This cannot be undone.`)) return;
            const result = await importedDataApi.bulkUpdate(body());
            onDone(`Made ${fmt(result.changed)} replacements in ${fmt(result.rows)} rows.`);
        } catch (err) {
            setMessage({ type: 'error', text: err.message });
        } finally {
            setBusy(false);
        }
    };

    return (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}
            onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}>
            <div role="dialog" aria-modal="true" aria-labelledby="bulk-title" style={{ background: 'var(--surface)', borderRadius: 10, padding: 24, maxWidth: 480, width: '90%', maxHeight: '85vh', overflow: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,0.3)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                    <h2 id="bulk-title" style={{ margin: 0, fontSize: 20 }}>Find &amp; Replace</h2>
                    <button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><X size={20} /></button>
                </div>

                <form onSubmit={(e) => { e.preventDefault(); run(false); }} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <div>
                        <label htmlFor="bulk-find" style={labelStyle}>Find what</label>
                        <input id="bulk-find" className="input" value={find} onChange={(e) => setFind(e.target.value)} autoFocus />
                    </div>
                    <div>
                        <label htmlFor="bulk-value" style={labelStyle}>Replace with</label>
                        <input id="bulk-value" className="input" value={value} onChange={(e) => setValue(e.target.value)} placeholder="Leave empty to remove the text" />
                    </div>

                    <div>
                        <label htmlFor="bulk-column" style={labelStyle}>Within</label>
                        <select id="bulk-column" className="input" value={column} onChange={(e) => setColumn(e.target.value)}>
                            <option value="*">All columns</option>
                            {columns.map((c) => <option key={c} value={c}>{columnLabel(c)}</option>)}
                        </select>
                    </div>

                    <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>
                        <label style={checkStyle}><input type="checkbox" checked={matchCase} onChange={(e) => setMatchCase(e.target.checked)} /> Match case</label>
                        <label style={checkStyle}><input type="checkbox" checked={wholeCell} onChange={(e) => setWholeCell(e.target.checked)} /> Match entire cell contents</label>
                    </div>

                    <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
                        <legend style={labelStyle}>Rows</legend>
                        {selectedIds.length > 0 && (
                            <label style={{ ...checkStyle, marginBottom: 6 }}>
                                <input type="radio" name="scope" checked={scope === 'selected'} onChange={() => setScope('selected')} />
                                Only ticked rows ({fmt(selectedIds.length)})
                            </label>
                        )}
                        <label style={checkStyle}>
                            <input type="radio" name="scope" checked={scope === 'all'} onChange={() => setScope('all')} />
                            All rows of the current search and filters ({fmt(total)})
                        </label>
                    </fieldset>

                    {message && <div className={`alert ${message.type}`} role="status">{message.text}</div>}

                    <div style={{ display: 'flex', gap: 10 }}>
                        <button type="submit" className="btn btn-primary" disabled={busy} style={{ flex: 1 }}>
                            {busy ? 'Working…' : 'Replace All'}
                        </button>
                        <button type="button" className="btn" onClick={() => run(true)} disabled={busy} style={{ flex: 1 }}>Find</button>
                        <button type="button" className="btn" onClick={onClose} style={{ flex: 1 }}>Close</button>
                    </div>
                </form>
            </div>
        </div>
    );
}
