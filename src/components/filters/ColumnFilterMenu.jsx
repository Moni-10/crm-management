import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { FILTER_OPS, needsNoValue } from './columnFilters';

const MENU_WIDTH = 300;

/**
 * Popover for one column: a condition (op + value) and a checkbox list of the
 * column's unique values, like Excel's filter dropdown.
 *   loadValues - async (column, search) => { values: [{ value, count }], truncated }; must be memoised
 *   replaceValues - optional; when given, the ticked values can be changed to a new value in one go:
 *                   async (values, newValue, { dryRun }) => { changed }
 *   onReplaced - called after the values were changed
 */
export function ColumnFilterMenu({ column, title, anchorRect, filter, loadValues, onApply, onClose, replaceValues, onReplaced }) {
    const menuRef = useRef(null);
    const [op, setOp] = useState(filter?.op || 'contains');
    const [value, setValue] = useState(filter?.value || '');
    const [listSearch, setListSearch] = useState('');
    const [list, setList] = useState({ values: [], truncated: false });
    const [listLoading, setListLoading] = useState(true);
    // allExcept: everything is ticked apart from `values` (the list may be too long to load in full).
    const [ticks, setTicks] = useState(filter?.values?.length
        ? { allExcept: false, values: new Set(filter.values) }
        : { allExcept: true, values: new Set(filter?.excluded) });
    const [pos, setPos] = useState({ top: anchorRect.bottom + 4, left: anchorRect.left });
    const [newValue, setNewValue] = useState('');
    const [renaming, setRenaming] = useState(false);
    const [renameMsg, setRenameMsg] = useState('');

    // Keep the menu on screen.
    useLayoutEffect(() => {
        const h = menuRef.current?.offsetHeight || 420;
        let left = Math.min(anchorRect.left, window.innerWidth - MENU_WIDTH - 8);
        left = Math.max(8, left);
        let top = anchorRect.bottom + 4;
        if (top + h > window.innerHeight - 8) top = Math.max(8, anchorRect.top - h - 4);
        setPos({ top, left });
    }, [anchorRect, list]);

    // Unique values for this column (other columns' filters applied, own ignored).
    useEffect(() => {
        let cancelled = false;
        setListLoading(true);
        const t = setTimeout(async () => {
            try {
                const data = await loadValues(column, listSearch.trim());
                if (!cancelled) setList(data);
            } catch {
                if (!cancelled) setList({ values: [], truncated: false });
            } finally {
                if (!cancelled) setListLoading(false);
            }
        }, 250);
        return () => { cancelled = true; clearTimeout(t); };
    }, [column, listSearch, loadValues]);

    // Close on outside click, Escape or resize. Not on scroll: scrolling the value list to its end
    // used to scroll the page too and close the menu.
    useEffect(() => {
        const onDown = (e) => { if (!menuRef.current?.contains(e.target)) onClose(); };
        const onKey = (e) => { if (e.key === 'Escape') onClose(); };
        document.addEventListener('mousedown', onDown);
        document.addEventListener('keydown', onKey);
        window.addEventListener('resize', onClose);
        return () => {
            document.removeEventListener('mousedown', onDown);
            document.removeEventListener('keydown', onKey);
            window.removeEventListener('resize', onClose);
        };
    }, [onClose]);

    const visible = list.values.map((v) => v.value);
    const isChecked = (v) => ticks.values.has(v) !== ticks.allExcept;
    const allVisibleChecked = visible.length > 0 && visible.every(isChecked);

    const setChecked = (values, checked) => {
        const next = new Set(ticks.values);
        values.forEach((v) => { if (checked !== ticks.allExcept) next.add(v); else next.delete(v); });
        setTicks({ ...ticks, values: next });
    };
    const toggle = (v) => setChecked([v], !isChecked(v));
    const toggleAll = () => {
        if (listSearch.trim()) setChecked(visible, !allVisibleChecked);
        else setTicks({ allExcept: !allVisibleChecked, values: new Set() });
    };

    const apply = () => {
        const search = listSearch.trim();
        const condition = { op, value: needsNoValue(op) ? '' : value };
        if (!search) {
            onApply({ ...condition, [ticks.allExcept ? 'excluded' : 'values']: [...ticks.values] });
        } else if (allVisibleChecked && !needsNoValue(op) && !value.trim()) {
            // Every match is ticked: the same as "contains", and it also covers matches beyond the listed ones.
            onApply({ op: 'contains', value: search });
        } else {
            // Like Excel: searching the list keeps only the ticked matches.
            onApply({ ...condition, values: visible.filter(isChecked) });
        }
    };

    const nothingTicked = listSearch.trim() ? !visible.some(isChecked) : !ticks.allExcept && ticks.values.size === 0;

    // Values picked for "Change ticked values to": null while everything is ticked (Select all).
    const picked = listSearch.trim() ? visible.filter(isChecked) : ticks.allExcept ? null : [...ticks.values];

    const renameTicked = async () => {
        if (!picked || picked.length === 0) {
            setRenameMsg('First untick (Select all), then tick the values to change.');
            return;
        }
        setRenaming(true);
        setRenameMsg('');
        try {
            const { changed } = await replaceValues(picked, newValue, { dryRun: true });
            if (changed === 0) {
                setRenameMsg('Nothing to change.');
                return;
            }
            const names = picked.slice(0, 3).map((v) => (v === '' ? '(Blanks)' : `"${v}"`)).join(', ') + (picked.length > 3 ? ` and ${picked.length - 3} more` : '');
            if (!window.confirm(`Change ${names} to "${newValue || '(blank)'}" in ${changed.toLocaleString('en-IN')} cells? This cannot be undone.`)) return;
            await replaceValues(picked, newValue, { dryRun: false });
            onReplaced?.();
        } catch (error) {
            setRenameMsg(error.message);
        } finally {
            setRenaming(false);
        }
    };

    return (
        <div
            ref={menuRef}
            role="dialog"
            aria-label={`Filter ${title.trim()}`}
            style={{
                position: 'fixed', top: pos.top, left: pos.left, width: MENU_WIDTH, zIndex: 1100,
                maxHeight: 'calc(100vh - 16px)', overflowY: 'auto', overscrollBehavior: 'contain',
                background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10,
                boxShadow: '0 12px 40px rgba(0,0,0,0.18)', padding: 12, display: 'flex', flexDirection: 'column', gap: 10,
                fontSize: 13, textAlign: 'left', fontWeight: 400, textTransform: 'none', letterSpacing: 0
            }}
        >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <strong style={{ fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={title}>
                    Filter: {title.trim()}
                </strong>
                <button type="button" className="icon-btn sm" onClick={onClose} aria-label="Close filter"><X size={14} /></button>
            </div>

            {/* Condition */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span style={{ fontSize: 12, color: 'var(--text-2)', fontWeight: 600 }}>Condition</span>
                <select className="input" value={op} onChange={(e) => setOp(e.target.value)} aria-label="Condition">
                    {FILTER_OPS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
                {!needsNoValue(op) && (
                    <input
                        className="input"
                        value={value}
                        onChange={(e) => setValue(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter' && !nothingTicked) apply(); }}
                        placeholder="Value…"
                        aria-label="Condition value"
                        autoFocus
                    />
                )}
            </div>

            {/* Value list */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span style={{ fontSize: 12, color: 'var(--text-2)', fontWeight: 600 }}>Values</span>
                <div style={{ position: 'relative' }}>
                    <Search size={14} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-3)' }} />
                    <input
                        type="search"
                        className="input"
                        value={listSearch}
                        onChange={(e) => setListSearch(e.target.value)}
                        placeholder="Search values"
                        aria-label="Search values"
                        style={{ paddingLeft: 30 }}
                    />
                </div>
                <div style={{ border: '1px solid var(--border)', borderRadius: 8, maxHeight: 200, overflowY: 'auto', overscrollBehavior: 'contain', padding: '4px 0' }}>
                    {listLoading && list.values.length === 0 ? (
                        <div style={{ padding: '8px 10px', color: 'var(--text-3)' }}>Loading…</div>
                    ) : list.values.length === 0 ? (
                        <div style={{ padding: '8px 10px', color: 'var(--text-3)' }}>No values</div>
                    ) : (
                        <>
                            <label style={rowStyle}>
                                <input type="checkbox" checked={allVisibleChecked} onChange={toggleAll} />
                                <span style={{ fontWeight: 600 }}>{listSearch.trim() ? '(Select all search results)' : '(Select all)'}</span>
                            </label>
                            {list.values.map(({ value: v, count }) => (
                                <label key={v} style={rowStyle} title={v}>
                                    <input type="checkbox" checked={isChecked(v)} onChange={() => toggle(v)} />
                                    <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontStyle: v === '' ? 'italic' : 'normal' }}>
                                        {v === '' ? '(Blanks)' : v}
                                    </span>
                                    <span style={{ color: 'var(--text-3)', fontSize: 11, fontVariantNumeric: 'tabular-nums' }}>{count}</span>
                                </label>
                            ))}
                        </>
                    )}
                </div>
                {list.truncated && (
                    <span style={{ fontSize: 11, color: 'var(--text-3)' }}>Showing first 500 values. Search to narrow the list.</span>
                )}
            </div>

            {replaceValues && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, paddingTop: 8, borderTop: '1px solid var(--border)' }}>
                    <span style={{ fontSize: 12, color: 'var(--text-2)', fontWeight: 600 }}>
                        Change ticked values to{picked?.length ? ` (${picked.length} ticked)` : ''}
                    </span>
                    <div style={{ display: 'flex', gap: 6 }}>
                        <input
                            className="input"
                            value={newValue}
                            onChange={(e) => { setNewValue(e.target.value); setRenameMsg(''); }}
                            onKeyDown={(e) => { if (e.key === 'Enter') renameTicked(); }}
                            placeholder="New value"
                            aria-label="New value for the ticked values"
                            style={{ flex: 1, minWidth: 0 }}
                        />
                        <button type="button" className="btn" onClick={renameTicked} disabled={renaming}>{renaming ? 'Saving…' : 'Change'}</button>
                    </div>
                    {renameMsg && <span role="status" style={{ fontSize: 12, color: 'var(--danger, #c0392b)' }}>{renameMsg}</span>}
                </div>
            )}

            <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn" style={{ flex: 1 }} onClick={() => onApply(null)}>Clear</button>
                <button type="button" className="btn btn-primary" style={{ flex: 1 }} onClick={apply} disabled={nothingTicked}>Apply</button>
            </div>
        </div>
    );
}

const rowStyle = { display: 'flex', alignItems: 'center', gap: 8, padding: '4px 10px', cursor: 'pointer', fontSize: 13 };
