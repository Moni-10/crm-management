import { useEffect, useState } from 'react';
import { Replace, X } from 'lucide-react';

// Excel-style Find & Replace for tables whose rows are loaded in the browser.
// (Old/New Party Data has its own, run on the server: src/pages/ImportedData/BulkEditModal.jsx.)
//
//   rows     - the rows shown now (after search + column filters); only these are changed
//   columns  - [{ key, label, when? }] columns that can be changed (stored text, not calculated values);
//              when(row) limits a column to some rows
//   canEdit  - (row) => boolean, rows the user may not edit are left alone
//   save     - async (row, patch) => void; patch is { [column key]: new text }
//   onDone   - called after saving (reload the list)
// Renders a "Find & Replace" button; Ctrl+H opens it too.

const fmt = (n) => Number(n || 0).toLocaleString('en-IN');
const labelStyle = { display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 };
const checkStyle = { display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 };
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function changer({ find, value, matchCase, wholeCell }) {
    if (wholeCell) {
        const wanted = matchCase ? find : find.toLowerCase();
        return (old) => ((matchCase ? old.trim() : old.trim().toLowerCase()) === wanted ? value : old);
    }
    const pattern = new RegExp(escapeRegExp(find), matchCase ? 'g' : 'gi');
    return (old) => old.replace(pattern, () => value);
}

// -> [{ row, patch, cells }]
function planChanges(rows, columns, canEdit, options) {
    const change = changer(options);
    const picked = options.column === '*' ? columns : columns.filter((c) => c.key === options.column);
    const plan = [];
    for (const row of rows) {
        if (!canEdit(row)) continue;
        const patch = {};
        for (const { key, when } of picked) {
            if (when && !when(row)) continue;
            const old = row[key] == null ? '' : String(row[key]);
            const next = change(old);
            if (next !== old) patch[key] = next;
        }
        const cells = Object.keys(patch).length;
        if (cells > 0) plan.push({ row, patch, cells });
    }
    return plan;
}

function FindReplaceDialog({ rows, columns, canEdit, save, onDone, onClose }) {
    const [find, setFind] = useState('');
    const [value, setValue] = useState('');
    const [column, setColumn] = useState('*');
    const [matchCase, setMatchCase] = useState(false);
    const [wholeCell, setWholeCell] = useState(false);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState(null);

    const plan = () => planChanges(rows, columns, canEdit, { find, value, column, matchCase, wholeCell });

    const count = () => {
        if (!find) return setMessage({ type: 'error', text: 'Type the text to find.' });
        const found = plan();
        const cells = found.reduce((n, p) => n + p.cells, 0);
        setMessage(cells
            ? { type: 'success', text: `Found in ${fmt(cells)} cells (${fmt(found.length)} rows).` }
            : { type: 'error', text: `"${find}" was not found in the rows shown.` });
    };

    const replaceAll = async () => {
        if (!find) return setMessage({ type: 'error', text: 'Type the text to find.' });
        const found = plan();
        const cells = found.reduce((n, p) => n + p.cells, 0);
        if (cells === 0) return setMessage({ type: 'error', text: `"${find}" was not found in the rows shown.` });
        if (!window.confirm(`Replace "${find}" with "${value || '(nothing)'}" in ${fmt(cells)} cells (${fmt(found.length)} rows)? This cannot be undone.`)) return;

        setBusy(true);
        const failed = [];
        for (const [i, { row, patch }] of found.entries()) {
            setMessage({ type: 'success', text: `Saving ${fmt(i + 1)} of ${fmt(found.length)} rows…` });
            try {
                await save(row, patch);
            } catch (err) {
                failed.push(err.message);
            }
        }
        setBusy(false);
        onDone?.();
        if (failed.length === 0) {
            setMessage({ type: 'success', text: `All done. Made ${fmt(cells)} replacements in ${fmt(found.length)} rows.` });
        } else {
            setMessage({ type: 'error', text: `${fmt(found.length - failed.length)} rows saved, ${fmt(failed.length)} could not be saved: ${[...new Set(failed)].slice(0, 3).join('; ')}` });
        }
    };

    return (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}
            onKeyDown={(e) => { if (e.key === 'Escape' && !busy) onClose(); }}>
            <div role="dialog" aria-modal="true" aria-labelledby="fr-title" style={{ background: 'var(--surface)', borderRadius: 10, padding: 24, maxWidth: 480, width: '90%', maxHeight: '85vh', overflow: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,0.3)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                    <h2 id="fr-title" style={{ margin: 0, fontSize: 20 }}>Find &amp; Replace</h2>
                    <button type="button" className="icon-btn" onClick={() => onClose()} disabled={busy} aria-label="Close"><X size={20} /></button>
                </div>
                <form onSubmit={(e) => { e.preventDefault(); replaceAll(); }} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <div>
                        <label htmlFor="fr-find" style={labelStyle}>Find what</label>
                        <input id="fr-find" className="input" value={find} onChange={(e) => setFind(e.target.value)} autoFocus />
                    </div>
                    <div>
                        <label htmlFor="fr-value" style={labelStyle}>Replace with</label>
                        <input id="fr-value" className="input" value={value} onChange={(e) => setValue(e.target.value)} placeholder="Leave empty to remove the text" />
                    </div>
                    <div>
                        <label htmlFor="fr-column" style={labelStyle}>Within</label>
                        <select id="fr-column" className="input" value={column} onChange={(e) => setColumn(e.target.value)}>
                            <option value="*">All columns</option>
                            {columns.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                        </select>
                    </div>
                    <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>
                        <label style={checkStyle}><input type="checkbox" checked={matchCase} onChange={(e) => setMatchCase(e.target.checked)} /> Match case</label>
                        <label style={checkStyle}><input type="checkbox" checked={wholeCell} onChange={(e) => setWholeCell(e.target.checked)} /> Match entire cell contents</label>
                    </div>
                    <p className="muted" style={{ fontSize: 13, margin: 0 }}>
                        Works on the {fmt(rows.length)} rows shown now. Use the search and column filters to narrow them first.
                    </p>
                    {message && <div className={`alert ${message.type}`} role="status">{message.text}</div>}
                    <div style={{ display: 'flex', gap: 10 }}>
                        <button type="submit" className="btn btn-primary" disabled={busy} style={{ flex: 1 }}>{busy ? 'Saving…' : 'Replace All'}</button>
                        <button type="button" className="btn" onClick={count} disabled={busy} style={{ flex: 1 }}>Find</button>
                        <button type="button" className="btn" onClick={() => onClose()} disabled={busy} style={{ flex: 1 }}>Close</button>
                    </div>
                </form>
            </div>
        </div>
    );
}

export function FindReplaceButton({ rows, columns, canEdit = () => true, save, onDone }) {
    const [open, setOpen] = useState(false);

    // Ctrl+H opens it, as in Excel.
    useEffect(() => {
        const onKey = (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'h') {
                e.preventDefault();
                setOpen(true);
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, []);

    return (
        <>
            <button type="button" className="btn" onClick={() => setOpen(true)} disabled={rows.length === 0} title="Find and replace text in the rows shown (Ctrl+H)">
                <Replace /> Find &amp; Replace
            </button>
            {open && (
                <FindReplaceDialog
                    rows={rows}
                    columns={columns}
                    canEdit={canEdit}
                    save={save}
                    onDone={onDone}
                    onClose={() => setOpen(false)}
                />
            )}
        </>
    );
}
