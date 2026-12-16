// For the filter menu's "Change ticked values to": every row whose cell is one of the ticked values
// (with the other columns' filters applied, like the value list) gets the new value.
//   rowsFor(column) - the rows the menu's value list was built from
const foldCell = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().toLowerCase();

export function valueReplacer({ rowsFor, columns, canEdit = () => true, save, onDone }) {
    const byKey = new Map(columns.map((c) => [c.key, c]));
    return {
        canReplace: (column) => byKey.has(column),
        async run(column, values, value, { dryRun = false } = {}) {
            const { when } = byKey.get(column);
            const wanted = new Set(values.map(foldCell));
            const targets = rowsFor(column).filter((row) =>
                canEdit(row) && (!when || when(row)) && wanted.has(foldCell(row[column])) && String(row[column] ?? '') !== value);
            if (dryRun) return { changed: targets.length };
            const failed = [];
            for (const row of targets) {
                try {
                    await save(row, { [column]: value });
                } catch (error) {
                    failed.push(error.message);
                }
            }
            onDone?.();
            if (failed.length) throw new Error(`${targets.length - failed.length} changed, ${failed.length} could not be saved: ${failed[0]}`);
            return { changed: targets.length };
        }
    };
}
