// Excel AutoFilter style column filters: { "<column>": { op, value, values: [], excluded: [] } }
//   op + value - a condition, e.g. contains "delhi"
//   values     - ticked cell values to keep ('' = blanks)
//   excluded   - unticked cell values to hide (everything else stays)
// Old/New Party Data runs the same rules on the server (server/lib/imported-data.js).

export const FILTER_OPS = [
    { value: 'contains', label: 'Contains' },
    { value: 'notContains', label: 'Does not contain' },
    { value: 'equals', label: 'Equals' },
    { value: 'notEquals', label: 'Does not equal' },
    { value: 'startsWith', label: 'Begins with' },
    { value: 'endsWith', label: 'Ends with' },
    { value: 'gt', label: 'Greater than' },
    { value: 'gte', label: 'Greater than or equal' },
    { value: 'lt', label: 'Less than' },
    { value: 'lte', label: 'Less than or equal' },
    { value: 'blank', label: 'Is blank' },
    { value: 'notBlank', label: 'Is not blank' }
];

export const needsNoValue = (op) => op === 'blank' || op === 'notBlank';
export const opLabel = (op) => FILTER_OPS.find((o) => o.value === op)?.label || op;

// True when a column filter actually restricts rows.
export const isFilterActive = (f) =>
    !!f && (f.values?.length > 0 || f.excluded?.length > 0 || needsNoValue(f.op) || String(f.value ?? '').trim() !== '');

export const describeFilter = (f) => {
    const parts = [];
    if (f.values?.length) parts.push(f.values.length === 1 ? `= ${f.values[0] === '' ? '(Blanks)' : f.values[0]}` : `${f.values.length} values`);
    if (f.excluded?.length) parts.push(`${f.excluded.length} hidden`);
    if (needsNoValue(f.op)) parts.push(opLabel(f.op).toLowerCase());
    else if (String(f.value ?? '').trim()) parts.push(`${opLabel(f.op || 'contains').toLowerCase()} "${f.value}"`);
    return parts.join(' & ');
};

// ---- For lists that are fully loaded in the browser -------------------------

const clean = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
const fold = (v) => clean(v).toLowerCase();
const isNumber = (v) => /^-?\d+(\.\d+)?$/.test(v);

const CONDITIONS = {
    contains: (cell, v) => cell.includes(v),
    notContains: (cell, v) => !cell.includes(v),
    equals: (cell, v) => cell === v,
    notEquals: (cell, v) => cell !== v,
    startsWith: (cell, v) => cell.startsWith(v),
    endsWith: (cell, v) => cell.endsWith(v),
    gt: (cell, v) => isNumber(cell) && Number(cell) > Number(v),
    gte: (cell, v) => isNumber(cell) && Number(cell) >= Number(v),
    lt: (cell, v) => isNumber(cell) && Number(cell) < Number(v),
    lte: (cell, v) => isNumber(cell) && Number(cell) <= Number(v)
};

// Rows that pass every filter. `skipColumn` ignores that column's own filter.
export function filterRows(rows, filters, skipColumn) {
    const tests = Object.entries(filters)
        .filter(([column, f]) => column !== skipColumn && isFilterActive(f))
        .map(([column, f]) => {
            const keep = f.values?.length ? new Set(f.values.map(fold)) : null;
            const hide = new Set((f.excluded || []).map(fold));
            const value = fold(f.value);
            return (row) => {
                const cell = fold(row[column]);
                if (keep && !keep.has(cell)) return false;
                if (hide.has(cell)) return false;
                if (f.op === 'blank') return cell === '';
                if (f.op === 'notBlank') return cell !== '';
                return value === '' || (CONDITIONS[f.op] || CONDITIONS.contains)(cell, value);
            };
        });
    return tests.length === 0 ? rows : rows.filter((row) => tests.every((test) => test(row)));
}

// Unique values of a column for the filter menu -> { values: [{ value, count }], truncated }
export function distinctValues(rows, column, search = '', limit = 500) {
    const wanted = fold(search);
    const counts = new Map();
    for (const row of rows) {
        const value = clean(row[column]);
        const key = value.toLowerCase();
        if (wanted && !key.includes(wanted)) continue;
        if (counts.has(key)) counts.get(key).count += 1;
        else counts.set(key, { value, count: 1 });
    }
    const values = [...counts.values()].sort((a, b) => a.value.localeCompare(b.value, undefined, { numeric: true }));
    return { values: values.slice(0, limit), truncated: values.length > limit };
}
