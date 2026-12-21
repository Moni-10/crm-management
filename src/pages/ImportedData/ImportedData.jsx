import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFitToScreen } from '../../hooks/useFitToScreen';
import DownloadMenu from '../../components/bulk/DownloadMenu';
import ImportButtons from '../../components/bulk/ImportButtons';
import { readSpreadsheet, rowsToObjects } from '../../utils/spreadsheet';
import { WORD_ACCEPT, isWordFile } from '../../utils/wordFile';
import { CalendarDays, ChevronLeft, ChevronRight, Printer, Search, Share2, Trash2, X, Edit2, Plus } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { importedDataApi } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { isAdmin } from '../../utils/roleCheck';
import { printTableReport } from '../../utils/printHtml';
import { isFilterActive } from '../../components/filters/columnFilters';
import { FilterChips, FilterHead } from '../../components/filters/FilterHead';
import { useColumnFilters } from '../../components/filters/useColumnFilters';
import { cellValue, columnLabel, visibleColumns } from './columns';
import BulkEditModal from './BulkEditModal';

// Only the parts of the filters the server needs, so unchanged/empty filters don't refetch.
const serializeFilters = (filters) => {
    const active = Object.fromEntries(Object.entries(filters).filter(([, f]) => isFilterActive(f)));
    return Object.keys(active).length ? JSON.stringify(active) : '';
};

// Memoized search input - prevents re-mount on parent updates
const SearchInput = memo(({ searchText, onSearchChange }) => {
    const inputRef = useRef(null);

    return (
        <div style={{ position: 'relative' }}>
            <Search size={16} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-3)' }} />
            <input
                ref={inputRef}
                type="search"
                className="input"
                placeholder="Search in all data..."
                value={searchText}
                onChange={(e) => onSearchChange(e.target.value)}
                aria-label="Search data"
                style={{ paddingLeft: 38 }}
                autoComplete="off"
            />
        </div>
    );
});

// The date column also holds notes ("visited 22-6-26"), so it stays a text box with a calendar button.
// A picked date replaces the date at the end of the text, or is added after the text.
function DateTextInput({ value, onChange, placeholder }) {
    const pickerRef = useRef(null);
    const pick = (e) => {
        if (!e.target.value) return;
        const date = e.target.value.split('-').reverse().join('-');
        const note = String(value).replace(/\d{1,2}[-/.]\d{1,2}([-/.]\d{2,4})?\s*$/, '').trim();
        onChange(note ? `${note} ${date}` : date);
        e.target.value = '';
    };
    return (
        <div style={{ position: 'relative', display: 'flex', gap: 8 }}>
            <input type="text" className="input" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
            <button type="button" className="btn" onClick={() => pickerRef.current.showPicker()} title="Choose a date" aria-label="Choose a date" style={{ flexShrink: 0 }}>
                <CalendarDays size={18} />
            </button>
            <input ref={pickerRef} type="date" onChange={pick} tabIndex={-1} aria-hidden="true" style={{ position: 'absolute', right: 0, bottom: 0, width: 40, height: 1, opacity: 0, pointerEvents: 'none' }} />
        </div>
    );
}

const PRINT_CHUNK = 5000; // rows per request while loading everything for print
const PAGE_SIZES = [25, 50, 100];
const IMPORT_CHUNK = 2000;

const formatDate = (value) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value || '');
    return m ? `${m[3]}-${m[2]}-${m[1]}` : value || '—';
};

export default function ImportedData() {
    const tableBoxRef = useFitToScreen(); // the table ends just above the screen bottom, so its scrollbar shows
    const { user } = useAuth();
    const [result, setResult] = useState({ items: [], total: 0, sheets: [], sheetCounts: {}, columns: [] });
    const [loading, setLoading] = useState(true);
    const [notice, setNotice] = useState(null);
    const [searchParams] = useSearchParams();
    const [searchText, setSearchText] = useState(() => searchParams.get('q') || '');
    const [filterSheet, setFilterSheet] = useState('');
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(PAGE_SIZES[0]);
    const [showImport, setShowImport] = useState(null); // 'excel' or 'word' while the import is open
    const [showAddModal, setShowAddModal] = useState(false);
    const [editingId, setEditingId] = useState(null);
    const [formData, setFormData] = useState({});
    const [formFields, setFormFields] = useState([]);
    const [formSheet, setFormSheet] = useState(''); // file a new row is added to
    const [formError, setFormError] = useState('');
    const columnFilter = useColumnFilters(() => setPage(1));
    const [reloadKey, setReloadKey] = useState(0);
    const [loadedOnce, setLoadedOnce] = useState(false);
    // Ticked row ids for Bulk Edit, kept with the search they were ticked in.
    const [selection, setSelection] = useState({ key: '', ids: new Set() });
    const [showBulk, setShowBulk] = useState(false);
    // Excel-style selected cells: "rowId\u0001column" -> { id, column }, kept with the search they were picked in.
    const [cellSel, setCellSel] = useState({ key: '', cells: new Map(), anchor: null });
    const [cellValueInput, setCellValueInput] = useState('');
    const [savingCells, setSavingCells] = useState(false);
    const cellInputRef = useRef(null);

    const pageCount = Math.max(1, Math.ceil(result.total / pageSize));
    const filtersParam = serializeFilters(columnFilter.filters);
    const isSearching = columnFilter.activeCount > 0 || searchText.trim() !== '';
    const columns = visibleColumns(result.columns, result.items, (c) => isFilterActive(columnFilter.filters[c]));
    // How many files the matches come from.
    const matchedSheets = filterSheet ? 1 : result.sheets.filter((s) => result.sheetCounts[s] > 0).length;
    // Base query shared by the table, print and the value lists.
    const baseQuery = useMemo(
        () => ({ q: searchText.trim(), sheetName: filterSheet, filters: filtersParam }),
        [searchText, filterSheet, filtersParam]
    );

    // A new search or filter shows other rows: its ticks start empty.
    const selectionKey = JSON.stringify(baseQuery);
    const selected = selection.key === selectionKey ? selection.ids : new Set();
    const setSelected = (update) => setSelection((prev) => ({
        key: selectionKey,
        ids: update(prev.key === selectionKey ? prev.ids : new Set())
    }));

    const pageIds = result.items.map((i) => i.id);
    const allOnPageTicked = pageIds.length > 0 && pageIds.every((id) => selected.has(id));
    const toggleRow = (id) => setSelected((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id); else next.add(id);
        return next;
    });
    const togglePage = () => setSelected((prev) => {
        const next = new Set(prev);
        pageIds.forEach((id) => (allOnPageTicked ? next.delete(id) : next.add(id)));
        return next;
    });

    const pickedCells = cellSel.key === selectionKey ? cellSel.cells : new Map();
    const clearCells = () => { setCellSel({ key: '', cells: new Map(), anchor: null }); setCellValueInput(''); };

    // Click = one cell, Ctrl+click = add/remove a cell, Shift+click = the block from the last clicked cell.
    const clickCell = (e, rowIndex, colIndex) => {
        if (!isAdmin(user)) return;
        const cellKey = (r, c) => `${result.items[r].id}\u0001${columns[c]}`;
        const entry = (r, c) => [cellKey(r, c), { id: result.items[r].id, column: columns[c] }];
        const current = pickedCells;
        const anchor = cellSel.key === selectionKey ? cellSel.anchor : null;
        let cells;
        if (e.shiftKey && anchor) {
            cells = new Map();
            for (let r = Math.min(anchor.r, rowIndex); r <= Math.max(anchor.r, rowIndex); r += 1) {
                for (let c = Math.min(anchor.c, colIndex); c <= Math.max(anchor.c, colIndex); c += 1) cells.set(...entry(r, c));
            }
            setCellSel({ key: selectionKey, cells, anchor });
            requestAnimationFrame(() => cellInputRef.current?.focus());
            return;
        }
        if (e.ctrlKey || e.metaKey) {
            cells = new Map(current);
            const k = cellKey(rowIndex, colIndex);
            if (cells.has(k)) cells.delete(k); else cells.set(...entry(rowIndex, colIndex));
        } else {
            cells = new Map([entry(rowIndex, colIndex)]);
            setCellValueInput(String(cellValue(result.items[rowIndex].data, columns[colIndex]) ?? ''));
        }
        setCellSel({ key: selectionKey, cells, anchor: { r: rowIndex, c: colIndex } });
        // Like Excel: after picking cells you can type straight away.
        requestAnimationFrame(() => cellInputRef.current?.select());
    };

    const fillCells = async () => {
        if (pickedCells.size === 0) return;
        setSavingCells(true);
        try {
            const res = await importedDataApi.bulkUpdate({ cells: [...pickedCells.values()], mode: 'set', value: cellValueInput });
            setNotice({ type: 'success', text: `Changed ${res.changed.toLocaleString('en-IN')} cells.` });
            clearCells();
            load();
        } catch (error) {
            setNotice({ type: 'error', text: `Could not change the cells: ${error.message}` });
        } finally {
            setSavingCells(false);
        }
    };

    // Filter menu "Change ticked values to": every row whose cell is a ticked value (other filters
    // and the search applied, as in the value list) gets the new value.
    const valueReplacerForServer = isAdmin(user) ? {
        canReplace: () => true,
        run: async (column, values, value, { dryRun = false } = {}) => {
            const others = Object.fromEntries(Object.entries(columnFilter.filters).filter(([c, f]) => c !== column && isFilterActive(f)));
            const res = await importedDataApi.bulkUpdate({
                q: searchText.trim(), sheetName: filterSheet, filters: { ...others, [column]: { values } },
                column, mode: 'set', value, dryRun
            });
            if (!dryRun) {
                setNotice({ type: 'success', text: `Changed ${res.changed.toLocaleString('en-IN')} cells.` });
                load();
            }
            return res;
        }
    } : undefined;

    // Ctrl+H opens Find & Replace, as in Excel.
    useEffect(() => {
        if (!isAdmin(user)) return undefined;
        const onKey = (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'h') {
                e.preventDefault();
                setShowBulk(true);
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [user]);

    // Unique values for a column's filter menu (other columns' filters applied).
    const loadValues = useCallback((column, search) => importedDataApi.distinct({ ...baseQuery, column, search }), [baseQuery]);

    const load = useCallback(() => setReloadKey((k) => k + 1), []);

    // Debounce search/filters - only query after the user stops typing
    useEffect(() => {
        let cancelled = false;
        const timer = setTimeout(async () => {
            setLoading(true);
            try {
                const data = await importedDataApi.query({ ...baseQuery, page, pageSize });
                if (cancelled) return; // a newer search is already on its way
                setResult(data);
            } catch (error) {
                if (!cancelled) setNotice({ type: 'error', text: `Could not load data: ${error.message}` });
            } finally {
                if (!cancelled) {
                    setLoadedOnce(true);
                    setLoading(false);
                }
            }
        }, 400);

        return () => { cancelled = true; clearTimeout(timer); };
    }, [baseQuery, page, pageSize, reloadKey]);

    const clearAllFilters = () => {
        columnFilter.clear();
        setSearchText('');
        setPage(1);
    };

    const handleImportExcel = async (e) => {
        const input = e.target;
        const files = input.files;
        if (!files || files.length === 0) return;

        setNotice(null);
        try {
            const { read, utils } = await import('xlsx');

            let totalCreated = 0;
            const errors = [];
            let filesProcessed = 0;

            for (let fileIdx = 0; fileIdx < files.length; fileIdx++) {
                const file = files[fileIdx];
                try {
                    const sheets = []; // [name, rows]; a Word file has one: its table
                    if (isWordFile(file)) sheets.push(['Word', rowsToObjects(await readSpreadsheet(file))]);
                    else {
                        const workbook = read(await file.arrayBuffer(), { type: 'array' });
                        sheets.push(...workbook.SheetNames.map((name) => [name, utils.sheet_to_json(workbook.Sheets[name], { defval: '' })]));
                    }

                    for (const [sheetName, records] of sheets) {

                        if (records.length === 0) continue;

                        const uniqueSheetName = `${file.name.replace(/\.(xlsx?|docx?)$/i, '')}_${sheetName}`;

                        for (let offset = 0; offset < records.length; offset += IMPORT_CHUNK) {
                            setNotice({ type: 'success', text: `Importing file ${fileIdx + 1} of ${files.length}: ${file.name} (${offset.toLocaleString('en-IN')} of ${records.length.toLocaleString('en-IN')} rows). Keep this page open.` });
                            try {
                                const result = await importedDataApi.import(uniqueSheetName, records.slice(offset, offset + IMPORT_CHUNK), { offset });
                                totalCreated += result.created;
                            } catch (err) {
                                errors.push(`File "${file.name}", Sheet "${sheetName}" stopped at row ${offset + 1}: ${err.message}. Import this file again.`);
                                break;
                            }
                        }
                    }
                    filesProcessed++;
                } catch (err) {
                    errors.push(`File "${file.name}": ${err.message}`);
                }
            }

            setShowImport(null);
            setNotice({
                type: errors.length && totalCreated === 0 ? 'error' : 'success',
                text: `Imported ${totalCreated} rows from ${filesProcessed} file(s)${errors.length ? `, ${errors.length} error(s)` : ''}.`,
                details: errors.slice(0, 10)
            });
            setFilterSheet('');
            setPage(1);
            await load();
        } catch (error) {
            setNotice({ type: 'error', text: `Import failed: ${error.message}` });
        } finally {
            input.value = '';
        }
    };

    const handleDeleteSheet = async (sheetName) => {
        if (!window.confirm(`Delete all data from "${sheetName}"?`)) return;

        try {
            const result = await importedDataApi.deleteSheet(sheetName);
            setNotice({ type: 'success', text: `Deleted ${result.deleted} rows.` });
            setFilterSheet('');
            setPage(1);
            await load();
        } catch (error) {
            setNotice({ type: 'error', text: `Could not delete: ${error.message}` });
        }
    };

    // Download (Excel / Word / CSV): the rows on this page, with the same columns as the table.
    const downloadHeaders = ['#', 'File', ...columns.map(columnLabel)];
    const downloadRows = () => result.items.map((item, i) => [
        ((page - 1) * pageSize) + i + 1,
        String(item.sheet_name || ''),
        ...columns.map((c) => cellValue(item.data, c) ?? '')
    ]);

    // Prints every matching row (all pages, every column), however many paper pages it takes.
    const handlePrint = async () => {
        if (result.total === 0) {
            setNotice({ type: 'error', text: 'No data to print' });
            return;
        }
        try {
            const rows = [];
            let total = 0;
            for (let p = 1; ; p += 1) {
                setNotice({ type: 'success', text: `Loading data for print… ${rows.length.toLocaleString('en-IN')}${total ? ` of ${total.toLocaleString('en-IN')}` : ''} rows` });
                const chunk = await importedDataApi.query({ ...baseQuery, page: p, pageSize: PRINT_CHUNK });
                rows.push(...chunk.items);
                total = chunk.total;
                if (rows.length >= total || chunk.items.length === 0) break;
            }
            const cols = visibleColumns(result.columns, rows, (c) => isFilterActive(columnFilter.filters[c]));
            const showSheet = !filterSheet;
            printTableReport({
                title: filterSheet ? `Previous Data: ${filterSheet}` : 'Previous Data',
                subtitle: `${rows.length.toLocaleString('en-IN')} rows.`,
                headers: ['#', ...(showSheet ? ['File'] : []), ...cols.map(columnLabel)],
                rows: rows.map((item, i) => [i + 1, ...(showSheet ? [item.sheet_name || ''] : []), ...cols.map((c) => cellValue(item.data, c) ?? '')]),
                landscape: true
            });
            setNotice(null);
        } catch (error) {
            setNotice({ type: 'error', text: `Could not load data: ${error.message}` });
        }
    };

    const handleShare = () => {
        if (result.items.length === 0) {
            setNotice({ type: 'error', text: 'No data to share' });
            return;
        }

        const shareText = `I have imported ${result.total} records from ${result.sheets.length} sheet(s) in the Previous Data section. `;
        const shareData = {
            title: 'Previous Data - CRM Import',
            text: shareText,
            url: window.location.href
        };

        if (navigator.share) {
            navigator.share(shareData).catch(() => {});
        } else {
            // Fallback: copy to clipboard
            const text = `${shareData.title}\n${shareData.text}\n${shareData.url}`;
            navigator.clipboard.writeText(text);
            setNotice({ type: 'success', text: 'Link copied to clipboard!' });
        }
    };

    const openAddModal = () => {
        const fields = result.items.length > 0 ? Object.keys(result.items[0].data) : [];
        setFormFields(fields);
        setFormData(fields.reduce((acc, f) => ({ ...acc, [f]: '' }), {}));
        setEditingId(null);
        setFormSheet(filterSheet);
        setFormError('');
        setShowAddModal(true);
    };

    const openEditModal = (item) => {
        setFormFields(Object.keys(item.data));
        setFormData({ ...item.data });
        setEditingId(item.id);
        setShowAddModal(true);
    };

    const handleSaveData = async () => {
        if (!editingId) {
            if (!formSheet) return setFormError('Choose the file to add this row to');
            if (!Object.values(formData).some((v) => String(v).trim())) return setFormError('Fill in at least one field');
        } else if (!filterSheet) {
            setNotice({ type: 'error', text: 'Please select a sheet first' });
            return;
        }

        try {
            if (editingId) {
                // Update existing
                const item = result.items.find(i => i.id === editingId);
                if (item) {
                    item.data = formData;
                    setNotice({ type: 'success', text: 'Row updated successfully' });
                }
            } else {
                // Add new
                await importedDataApi.import(formSheet, [formData], { append: true });
                setNotice({ type: 'success', text: `New row added at the end of "${formSheet}"` });
            }
            setShowAddModal(false);
            setFormData({});
            await load();
        } catch (error) {
            setNotice({ type: 'error', text: `Error: ${error.message}` });
        }
    };

    const handleDeleteRow = async (id) => {
        if (!window.confirm('Delete this row?')) return;

        try {
            const item = result.items.find(i => i.id === id);
            if (item) {
                const newItems = result.items.filter(i => i.id !== id);
                setResult({ ...result, items: newItems, total: result.total - 1 });
                setNotice({ type: 'success', text: 'Row deleted successfully' });
            }
        } catch (error) {
            setNotice({ type: 'error', text: `Error: ${error.message}` });
        }
    };

    // Full skeleton only on first load; later loads keep the inputs mounted so typing isn't interrupted.
    if (loading && !loadedOnce) {
        return <div style={{ padding: 20 }}><div className="skeleton" style={{ height: 300 }} /></div>;
    }

    const fmt = (n) => Number(n || 0).toLocaleString('en-IN');

    return (
        <div>
            <div style={{ marginBottom: 24 }}>
                <h1 style={{ fontSize: 28, marginBottom: 4 }}>Previous Data</h1>
                <p style={{ color: 'var(--text-2)', margin: 0 }}>
                    Import Excel data • {fmt(result.total)} {isSearching ? 'matching' : 'total'} records from {isSearching ? `${matchedSheets} of ${result.sheets.length} files` : `${result.sheets.length} files`}
                </p>
            </div>

            {notice && (
                <div className={`alert ${notice.type === 'error' ? 'error' : 'success'}`} style={{ marginBottom: 16 }}>
                    <div style={{ flex: 1 }}>
                        <div>{notice.text}</div>
                        {notice.details?.length > 0 && (
                            <ul style={{ margin: '6px 0 0', paddingLeft: 18, fontSize: 13 }}>
                                {notice.details.map((d) => <li key={d}>{d}</li>)}
                            </ul>
                        )}
                    </div>
                    <button type="button" className="icon-btn sm" onClick={() => setNotice(null)} aria-label="Dismiss"><X size={16} /></button>
                </div>
            )}

            <div style={{ display: 'flex', gap: 8, marginBottom: 20, flexWrap: 'wrap' }}>
                {isAdmin(user) && <ImportButtons onPick={(kind) => setShowImport(showImport === kind ? null : kind)} />}
                {isAdmin(user) && <button className="btn" onClick={openAddModal} disabled={result.sheets.length === 0} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Plus size={18} /> Add New
                </button>}
                {isAdmin(user) && <button className="btn" onClick={() => setShowBulk(true)} disabled={result.total === 0} style={{ display: 'flex', alignItems: 'center', gap: 8 }} title="Find and replace text in many rows at once (Ctrl+H)">
                    <Edit2 size={18} /> Find &amp; Replace{selected.size > 0 ? ` (${fmt(selected.size)} rows ticked)` : ''}
                </button>}
                <DownloadMenu base={`previous-data-${new Date().toISOString().slice(0, 10)}`} title={filterSheet ? `Previous Data: ${filterSheet}` : 'Previous Data'} headers={downloadHeaders} getRows={downloadRows} disabled={result.items.length === 0} />
                <button className="btn" onClick={handlePrint} disabled={result.items.length === 0} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Printer size={18} /> Print
                </button>
                <button className="btn" onClick={handleShare} disabled={result.items.length === 0} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Share2 size={18} /> Share
                </button>
            </div>

            {showImport && (
                <div style={{ padding: 20, background: 'var(--primary-soft)', border: '1px solid var(--primary)', borderRadius: 10, marginBottom: 20 }}>
                    <h3 style={{ marginTop: 0 }}>📊 Import {showImport === 'word' ? 'Word' : 'Excel'} Data</h3>
                    <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--text-2)' }}>
                        {showImport === 'word' ? 'Upload one or more Word files (.docx or .doc) with the list in a table; its first row must be the headings.' : 'Upload multiple Excel or CSV files at once.'} Data will be stored as-is without any formatting requirements. Each file's sheets will be imported separately.
                    </p>
                    <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                        <input type="file" accept={showImport === 'word' ? WORD_ACCEPT : '.xlsx,.xls,.csv'} onChange={handleImportExcel} multiple />
                        <button className="btn" onClick={() => setShowImport(null)}>Close</button>
                    </div>
                </div>
            )}

            <div style={{ padding: 16, background: 'var(--surface-2)', borderRadius: 10, marginBottom: 20, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
                <SearchInput searchText={searchText} onSearchChange={(text) => { setSearchText(text); setPage(1); }} />
                <select className="input" value={filterSheet} onChange={(e) => { setFilterSheet(e.target.value); setPage(1); }} aria-label="Filter by file">
                    <option value="">All files ({result.sheets.length})</option>
                    {result.sheets.map((sheet) => <option key={sheet} value={sheet}>{sheet} ({fmt(result.sheetCounts[sheet])})</option>)}
                </select>
            </div>

            {isAdmin(user) && pickedCells.size > 0 && (
                <form className="cell-fill-bar" onSubmit={(e) => { e.preventDefault(); fillCells(); }}
                    style={{ position: 'sticky', top: 0, zIndex: 5, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', padding: '10px 14px', marginBottom: 12, background: 'var(--primary-soft)', border: '1px solid var(--primary)', borderRadius: 10 }}>
                    <strong style={{ fontSize: 14 }}>{pickedCells.size} {pickedCells.size === 1 ? 'cell' : 'cells'} selected</strong>
                    <input
                        ref={cellInputRef}
                        className="input"
                        value={cellValueInput}
                        onChange={(e) => setCellValueInput(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Escape') clearCells(); }}
                        placeholder="New value for all selected cells"
                        aria-label="New value for the selected cells"
                        style={{ flex: '1 1 240px' }}
                    />
                    <button type="submit" className="btn btn-primary" disabled={savingCells}>{savingCells ? 'Saving…' : 'Change all'}</button>
                    <button type="button" className="btn" onClick={clearCells}>Cancel</button>
                    <span style={{ fontSize: 12, color: 'var(--text-2)', flexBasis: '100%' }}>Ctrl+click adds a cell, Shift+click selects a block. Press Enter to save, Esc to cancel.</span>
                </form>
            )}

            <FilterChips filter={columnFilter} labelOf={columnLabel} searchText={searchText} onClearSearch={() => { setSearchText(''); setPage(1); }} />

            {/* Data Table */}
            <div ref={tableBoxRef} className="table-wrap" style={{ opacity: loading ? 0.6 : 1, transition: 'opacity .15s' }}>
                <table className="table">
                    <FilterHead
                        columns={columns.map((key) => ({ key, label: columnLabel(key) }))}
                        filter={columnFilter}
                        loadValues={loadValues}
                        replacer={valueReplacerForServer}
                        before={[
                            ...(isAdmin(user) ? [<th key="tick" style={{ width: 36 }}><input type="checkbox" checked={allOnPageTicked} onChange={togglePage} aria-label="Select all rows on this page" /></th>] : []),
                            <th key="no" style={{ width: 50 }}>#</th>
                        ]}
                        after={[<th key="file" style={{ minWidth: 150 }}>File</th>, <th key="actions" style={{ width: 80, textAlign: 'center' }}>Actions</th>]}
                    />
                    <tbody>
                        {result.items.length === 0 ? (
                            <tr>
                                <td colSpan={columns.length + (isAdmin(user) ? 4 : 3)} style={{ textAlign: 'center', padding: '40px 12px', color: 'var(--text-2)' }}>
                                    {isSearching
                                        ? <>No rows match these filters. <button type="button" className="btn" onClick={clearAllFilters} style={{ marginLeft: 8 }}>Clear filters</button></>
                                        : 'No data found. Import Excel to get started.'}
                                </td>
                            </tr>
                        ) : (
                            result.items.map((item, index) => (
                                <tr key={item.id} style={selected.has(item.id) ? { background: 'var(--primary-soft)' } : undefined}>
                                    {isAdmin(user) && <td style={{ width: 36 }}><input type="checkbox" checked={selected.has(item.id)} onChange={() => toggleRow(item.id)} aria-label={`Select row ${((page - 1) * pageSize) + index + 1}`} /></td>}
                                    <td style={{ width: '50px', fontVariantNumeric: 'tabular-nums', fontSize: 13 }}>
                                        {((page - 1) * pageSize) + index + 1}
                                    </td>
                                    {columns.map((field, colIndex) => {
                                        const picked = pickedCells.has(`${item.id}\u0001${field}`);
                                        return (
                                        <td
                                            key={`${item.id}-${field}`}
                                            onMouseDown={(e) => { if (e.shiftKey && isAdmin(user)) e.preventDefault(); }}
                                            onClick={(e) => clickCell(e, index, colIndex)}
                                            style={{ fontSize: 13, color: 'var(--text-2)', maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis', cursor: isAdmin(user) ? 'cell' : undefined, ...(picked ? { background: 'var(--primary-soft)', boxShadow: 'inset 0 0 0 2px var(--primary)', color: 'var(--text-1)' } : {}) }}
                                        >
                                            {String(cellValue(item.data, field) || '—')}
                                        </td>
                                        );
                                    })}
                                    <td style={{ fontSize: 12, color: 'var(--text-3)', maxWidth: '200px', overflowWrap: 'anywhere' }}>{item.sheet_name}</td>
                                    <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                                        {isAdmin(user) && <button type="button" className="icon-btn sm" onClick={() => openEditModal(item)} title="Edit">
                                            <Edit2 size={16} />
                                        </button>}
                                        {isAdmin(user) && <button type="button" className="icon-btn sm danger" onClick={() => handleDeleteRow(item.id)} title="Delete">
                                            <Trash2 size={16} />
                                        </button>}
                                    </td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>

            {result.total > 0 && (
                <div className="sheet-pager">
                    <span>
                        Showing <b>{((page - 1) * pageSize) + 1}–{Math.min(page * pageSize, result.total)}</b> of <b>{fmt(result.total)}</b>
                    </span>
                    <label className="sheet-pager-size">
                        Rows per page
                        <select className="input" value={pageSize} onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}>
                            {PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
                        </select>
                    </label>
                    <div className="sheet-pager-nav">
                        <button type="button" className="btn" onClick={() => setPage(page - 1)} disabled={page <= 1 || loading} aria-label="Previous page">
                            <ChevronLeft size={16} />
                        </button>
                        <span>Page {page} of {pageCount}</span>
                        <button type="button" className="btn" onClick={() => setPage(page + 1)} disabled={page >= pageCount || loading} aria-label="Next page">
                            <ChevronRight size={16} />
                        </button>
                    </div>
                </div>
            )}

            {/* Delete Sheets */}
            {isAdmin(user) && result.sheets.length > 0 && (
                <div style={{ marginTop: 24, padding: 16, background: 'var(--surface-2)', borderRadius: 10 }}>
                    <h3 style={{ marginTop: 0, fontSize: 14 }}>📋 Data Sheets</h3>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 12 }}>
                        {result.sheets.map((sheet) => (
                            <div key={sheet} style={{ padding: 12, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                                <span style={{ fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }} title={sheet}>{sheet}</span>
                                <button type="button" className="icon-btn sm danger" onClick={() => handleDeleteSheet(sheet)} title="Delete" aria-label={`Delete ${sheet}`} style={{ flexShrink: 0 }}>
                                    <Trash2 size={16} />
                                </button>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {showBulk && (
                <BulkEditModal
                    columns={result.columns}
                    selectedIds={[...selected]}
                    total={result.total}
                    baseQuery={baseQuery}
                    onClose={() => setShowBulk(false)}
                    onDone={(text) => {
                        setShowBulk(false);
                        setSelected(() => new Set());
                        setNotice({ type: 'success', text });
                        load();
                    }}
                />
            )}

            {/* Add/Edit Modal */}
            {showAddModal && (
                <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
                    <div style={{ background: 'var(--surface)', borderRadius: 10, padding: 24, maxWidth: 500, width: '90%', maxHeight: '80vh', overflow: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,0.3)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
                            <h2 style={{ margin: 0, fontSize: 20 }}>{editingId ? '✏️ Edit Row' : '➕ Add New Row'}</h2>
                            <button type="button" className="icon-btn" onClick={() => setShowAddModal(false)} aria-label="Close">
                                <X size={20} />
                            </button>
                        </div>

                        {!editingId && (
                            <div style={{ marginBottom: 12 }}>
                                <label htmlFor="row-file" style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6, color: 'var(--text-1)' }}>File *</label>
                                <select id="row-file" className="input" value={formSheet} onChange={(e) => { setFormSheet(e.target.value); setFormError(''); }}>
                                    <option value="">Choose a file</option>
                                    {result.sheets.map((sheet) => <option key={sheet} value={sheet}>{sheet}</option>)}
                                </select>
                            </div>
                        )}
                        {editingId && filterSheet && (
                            <div style={{ marginBottom: 16, padding: 12, background: 'var(--primary-soft)', borderRadius: 8, fontSize: 13 }}>
                                <strong>Sheet:</strong> {filterSheet}
                            </div>
                        )}

                        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 20 }}>
                            {formFields.map((field) => (
                                <div key={field}>
                                    <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6, color: 'var(--text-1)' }}>
                                        {columnLabel(field)}
                                    </label>
                                    {columnLabel(field) === 'Date' ? (
                                        <DateTextInput
                                            value={formData[field] || ''}
                                            onChange={(value) => setFormData((f) => ({ ...f, [field]: value }))}
                                            placeholder={`Enter ${columnLabel(field)}`}
                                        />
                                    ) : (
                                        <input
                                            type="text"
                                            className="input"
                                            value={formData[field] || ''}
                                            onChange={(e) => setFormData({ ...formData, [field]: e.target.value })}
                                            placeholder={`Enter ${columnLabel(field)}`}
                                        />
                                    )}
                                </div>
                            ))}
                        </div>

                        {formError && <div className="alert error" role="alert" style={{ marginBottom: 12 }}>{formError}</div>}
                        <div style={{ display: 'flex', gap: 12 }}>
                            <button className="btn" onClick={handleSaveData} style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                                💾 Save
                            </button>
                            <button className="btn secondary" onClick={() => setShowAddModal(false)} style={{ flex: 1 }}>
                                Cancel
                            </button>
                        </div>
                    </div>
                </div>
            )}

        </div>
    );
}
