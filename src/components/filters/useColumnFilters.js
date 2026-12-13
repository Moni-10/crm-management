import { useCallback, useState } from 'react';
import { isFilterActive, needsNoValue } from './columnFilters';

// State of a table's column filters. `onChange` runs after every change (e.g. go back to page 1).
export function useColumnFilters(onChange) {
    const [filters, setFilters] = useState({});

    // Replaces a column's filter; null removes it.
    const setFilter = (column, filter) => {
        setFilters((prev) => {
            const next = { ...prev };
            if (isFilterActive(filter)) next[column] = filter;
            else delete next[column];
            return next;
        });
        onChange?.();
    };

    // Search box under a heading: edits the condition's value, keeps its operator and ticked values.
    const setQuickValue = (column, value) => {
        setFilters((prev) => {
            const current = prev[column] || {};
            const op = !current.op || needsNoValue(current.op) ? 'contains' : current.op;
            const next = { ...prev, [column]: { ...current, op, value } };
            if (value === '' && !isFilterActive(next[column])) delete next[column];
            return next;
        });
        onChange?.();
    };

    const clear = useCallback(() => setFilters({}), []);
    const activeCount = Object.values(filters).filter(isFilterActive).length;

    return { filters, setFilter, setQuickValue, clear, activeCount };
}
