import { useCallback, useState } from 'react';
import { createPortal } from 'react-dom';
import { Filter, FilterX, X } from 'lucide-react';
import { ColumnFilterMenu } from './ColumnFilterMenu';
import { describeFilter, isFilterActive, needsNoValue, opLabel } from './columnFilters';

/**
 * Table head with Excel-style filters: headings with a filter button, and a search box under each.
 *   columns    - [{ key, label, heading?, minWidth? }]; `heading` replaces the label text (e.g. a sort button)
 *   filter     - the object returned by useColumnFilters()
 *   loadValues - async (column, search) => { values: [{ value, count }], truncated }; must be memoised
 *   before / after - extra <th> cells around the columns
 *   replacer   - optional { canReplace(column), run(column, values, newValue, { dryRun }) } to change
 *                ticked values from the filter menu (see valueReplacer.js)
 */
export function FilterHead({ columns, filter, loadValues, before = [], after = [], replacer }) {
    const [open, setOpen] = useState(null); // { column, rect }
    const close = useCallback(() => setOpen(null), []);
    const openColumn = open && columns.find((c) => c.key === open.column);

    return (
        <thead className="filter-head">
            <tr>
                {before}
                {columns.map(({ key, label, heading, minWidth = 120 }) => {
                    const active = isFilterActive(filter.filters[key]);
                    return (
                        <th key={key} style={{ minWidth }}>
                            <div className="filter-heading">
                                {heading || <span>{label}</span>}
                                <button
                                    type="button"
                                    className={`icon-btn sm ${active ? 'filter-on' : ''}`}
                                    title={active ? `Filtered: ${describeFilter(filter.filters[key])}` : `Filter ${label.trim()}`}
                                    aria-label={`Filter ${label.trim()}`}
                                    aria-pressed={active}
                                    onClick={(e) => {
                                        const rect = e.currentTarget.getBoundingClientRect();
                                        setOpen((cur) => (cur?.column === key ? null : { column: key, rect }));
                                    }}
                                >
                                    <Filter size={13} />
                                </button>
                            </div>
                        </th>
                    );
                })}
                {after}
            </tr>
            {columns.length > 0 && (
                <tr className="filter-search-row">
                    {before.map((cell) => <th key={cell.key} />)}
                    {columns.map(({ key, label }) => {
                        const f = filter.filters[key];
                        const noValue = needsNoValue(f?.op);
                        return (
                            <th key={key}>
                                <input
                                    type="search"
                                    className="input"
                                    value={noValue ? '' : f?.value || ''}
                                    disabled={noValue}
                                    onChange={(e) => filter.setQuickValue(key, e.target.value)}
                                    placeholder={noValue ? opLabel(f.op) : f?.op && f.op !== 'contains' ? `${opLabel(f.op)}…` : 'Search…'}
                                    aria-label={`Search in ${label.trim()}`}
                                    autoComplete="off"
                                />
                            </th>
                        );
                    })}
                    {after.map((cell) => <th key={cell.key} className={cell.props?.className} />)}
                </tr>
            )}
            {openColumn && createPortal(
                <ColumnFilterMenu
                    key={openColumn.key}
                    column={openColumn.key}
                    title={openColumn.label}
                    anchorRect={open.rect}
                    filter={filter.filters[openColumn.key]}
                    loadValues={loadValues}
                    onApply={(f) => { filter.setFilter(openColumn.key, f); close(); }}
                    onClose={close}
                    replaceValues={replacer?.canReplace(openColumn.key) ? (values, value, options) => replacer.run(openColumn.key, values, value, options) : undefined}
                    onReplaced={close}
                />,
                document.body
            )}
        </thead>
    );
}

// The active filters as removable chips, with "Clear all". Shows nothing when nothing is filtered.
export function FilterChips({ filter, labelOf, searchText = '', onClearSearch }) {
    const search = searchText.trim();
    if (filter.activeCount === 0 && !search) return null;
    return (
        <div className="filter-chips">
            <span className="filter-chips-label"><Filter size={14} /> Filters:</span>
            {search && (
                <span className="filter-chip">
                    All columns: “{search}”
                    <button type="button" className="icon-btn sm" onClick={onClearSearch} aria-label="Remove search"><X size={12} /></button>
                </span>
            )}
            {Object.entries(filter.filters).filter(([, f]) => isFilterActive(f)).map(([column, f]) => (
                <span key={column} className="filter-chip" title={`${labelOf(column).trim()} ${describeFilter(f)}`}>
                    <b>{labelOf(column).trim()}</b> {describeFilter(f)}
                    <button type="button" className="icon-btn sm" onClick={() => filter.setFilter(column, null)} aria-label={`Remove ${labelOf(column).trim()} filter`}><X size={12} /></button>
                </span>
            ))}
            <button type="button" className="btn btn-sm" onClick={() => { filter.clear(); onClearSearch(); }}>
                <FilterX size={14} /> Clear all
            </button>
        </div>
    );
}
