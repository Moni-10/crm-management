import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import DownloadMenu from '../../components/bulk/DownloadMenu';
import ImportButtons from '../../components/bulk/ImportButtons';
import { readSpreadsheet, rowsToObjects } from '../../utils/spreadsheet';
import { WORD_ACCEPT, isWordFile } from '../../utils/wordFile';
import { ChevronLeft, ChevronRight, Eye, Pencil, Plus, Printer, Replace, Search, Share2, Trash2, X } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { useFitToScreen } from '../../hooks/useFitToScreen';
import { useLinkedSearch } from '../../hooks/useLinkedSearch';
import { useAuth } from '../../context/AuthContext';
import { isAdmin } from '../../utils/roleCheck';
import { printTableReport } from '../../utils/printHtml';
import { isFilterActive } from '../../components/filters/columnFilters';
import { FilterChips, FilterHead } from '../../components/filters/FilterHead';
import { useColumnFilters } from '../../components/filters/useColumnFilters';
import ExportButton from '../../components/bulk/ExportButton';
import RecordView from '../../components/record/RecordView';
import RecordShareMenu from '../../components/record/RecordShareMenu';
import { ContactLinks } from '../../components/contact/ContactInputs';
import { PageHeader, useConfirm } from '../../components/ui';
import { showToast, todayIso } from '../../utils/helpers';
import { csvBlob } from '../../utils/spreadsheet';
import { cellValue, columnLabel, FORM_COLUMNS, LIST_COLUMNS, PARTY_COLUMNS, visibleColumns } from './columns';
import { FILES, detailsOf, nameOf, recordOf, rowOf, textOf } from './partyRow';
import ClientForm from '../Salespersons/ClientForm';
import { salespersonsApi } from '../../api';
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
        <div className="search-field grow">
            <Search aria-hidden="true" />
            <input
                ref={inputRef}
                type="search"
                className="input"
                placeholder="Search by name, mobile, city, machine or salesperson"
                value={searchText}
                onChange={(e) => onSearchChange(e.target.value)}
                aria-label="Search data"
                autoComplete="off"
            />
        </div>
    );
});

const PRINT_CHUNK = 5000; // rows per request while loading everything for print and export
const EXPORT_MAX = 60000; // more rows than this make the browser hang
const TOP_SALESPERSONS = 8;
const MIN_WIDTHS = { 'Client Name': 160, Company: 180, 'CONTACT ': 130, 'EMAIL ID ': 190, COMING: 140, LOCATION: 120, machine: 170, date: 120 };
const PAGE_SIZES = [20, 50, 100];
const IMPORT_CHUNK = 2000;

// One cell, shown as on All Parties: the names open the details, an email starts a mail.
function Cell({ item, field, onOpen }) {
    const text = textOf(item.data, field).trim();
    if (!text) return <span className="muted">-</span>;
    if (field === 'Company' || field === 'Client Name') {
        return <button type="button" className="cell-link" onClick={(e) => { e.stopPropagation(); onOpen(); }}>{text}</button>;
    }
    if (field === 'EMAIL ID ') return <span onClick={(e) => e.stopPropagation()}><ContactLinks value={text} kind="mail" /></span>;
    return text;
}

// Old Party Data and New Party Data are this page with their own `api` (see App.jsx).
// `ownFile`: rows from Add New go to this file, also when nothing has been imported yet.
export default function ImportedData({ api, title, fileBase, ownFile = '' }) {
    const tableBoxRef = useFitToScreen(); // the table ends just above the screen bottom, so its scrollbar shows
    const { user } = useAuth();
    const confirm = useConfirm();
    const [viewing, setViewing] = useState(null); // row whose details are open (read-only)
    const [topNames, setTopNames] = useState([]); // [{ value, count }] for the quick buttons
    const [result, setResult] = useState({ items: [], total: 0, sheets: [], sheetCounts: {}, columns: [] });
    const [loading, setLoading] = useState(true);
    const [notice, setNotice] = useState(null);
    const [searchParams] = useSearchParams();
    const [searchText, setSearchText] = useState(() => searchParams.get('q') || '');
    const [filterSheet, setFilterSheet] = useState('');
    const [page, setPage] = useState(1);
    useLinkedSearch((text) => { setSearchText(text); setPage(1); });
    const [pageSize, setPageSize] = useState(PAGE_SIZES[0]);
    const [showImport, setShowImport] = useState(null); // 'excel' or 'word' while the import is open
    const [formItem, setFormItem] = useState(null); // {} = Add New, a record = that row; null = closed
    const closeForm = useCallback(() => setFormItem(null), []);
    const [salespersons, setSalespersons] = useState([]);
    useEffect(() => { salespersonsApi.list().then(setSalespersons).catch(() => { /* the list stays empty */ }); }, []);
    const [sheetSizes, setSheetSizes] = useState({}); // rows in every file, without a search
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
    // The columns of All Parties first, then whatever else the sheets have.
    const allColumns = [...LIST_COLUMNS, ...(result.total || isSearching ? result.columns : FORM_COLUMNS).filter((c) => !LIST_COLUMNS.includes(c))];
    const columns = visibleColumns(allColumns, result.items, (c) => isFilterActive(columnFilter.filters[c]));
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
            const res = await api.bulkUpdate({ cells: [...pickedCells.values()], mode: 'set', value: cellValueInput });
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
            const res = await api.bulkUpdate({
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
    const loadValues = useCallback((column, search) => api.distinct({ ...baseQuery, column, search }), [api, baseQuery]);

    const load = useCallback(() => setReloadKey((k) => k + 1), []);

    // The salespersons with the most rows (of the chosen file).
    useEffect(() => {
        let stale = false;
        api.distinct({ column: 'COMING', sheetName: filterSheet, top: TOP_SALESPERSONS })
            .then((r) => { if (!stale) setTopNames(r.values || []); })
            .catch(() => { /* no quick buttons */ });
        return () => { stale = true; };
    }, [api, filterSheet, reloadKey]);

    // Debounce search/filters - only query after the user stops typing
    useEffect(() => {
        let cancelled = false;
        const timer = setTimeout(async () => {
            setLoading(true);
            try {
                const data = await api.query({ ...baseQuery, page, pageSize });
                if (cancelled) return; // a newer search is already on its way
                setResult(data);
                if (!baseQuery.q && !baseQuery.filters) setSheetSizes(data.sheetCounts);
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
    }, [api, baseQuery, page, pageSize, reloadKey]);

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
                                const result = await api.import(uniqueSheetName, records.slice(offset, offset + IMPORT_CHUNK), { offset });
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
            const result = await api.deleteSheet(sheetName);
            setNotice({ type: 'success', text: `Deleted ${result.deleted} rows.` });
            setFilterSheet('');
            setPage(1);
            await load();
        } catch (error) {
            setNotice({ type: 'error', text: `Could not delete: ${error.message}` });
        }
    };

    // Download (Excel / Word / CSV): the rows on this page, with the same columns as the table.
    const downloadHeaders = [...columns.map(columnLabel), 'File'];
    const downloadRows = () => result.items.map((item) => [...columns.map((c) => cellValue(item.data, c) ?? ''), String(item.sheet_name || '')]);

    // Prints every matching row (all pages, every column), however many paper pages it takes.
    const loadAllRows = async (what) => {
        const rows = [];
        let total = 0;
        for (let p = 1; ; p += 1) {
            setNotice({ type: 'success', text: `Loading data for ${what}… ${rows.length.toLocaleString('en-IN')}${total ? ` of ${total.toLocaleString('en-IN')}` : ''} rows` });
            const chunk = await api.query({ ...baseQuery, page: p, pageSize: PRINT_CHUNK });
            rows.push(...chunk.items);
            total = chunk.total;
            if (rows.length >= total || chunk.items.length === 0) return { rows, cols: visibleColumns(allColumns, rows, (c) => isFilterActive(columnFilter.filters[c])) };
        }
    };
    // Export: every matching row as an Excel file.
    const exportSheets = async () => {
        if (result.total > EXPORT_MAX) {
            throw Object.assign(new Error(`Too many rows for one Excel file. Choose a file or search first (up to ${EXPORT_MAX.toLocaleString('en-IN')} rows).`), { forUser: true });
        }
        try {
            const { rows, cols } = await loadAllRows('Excel');
            return [{
                name: title,
                columns: [...cols.map((c, i) => ({ key: `c${i}`, label: columnLabel(c) })), { key: 'file', label: 'File' }],
                records: rows.map((item) => ({ ...Object.fromEntries(cols.map((c, i) => [`c${i}`, textOf(item.data, c)])), file: item.sheet_name }))
            }];
        } finally {
            setNotice(null);
        }
    };

    const handlePrint = async () => {
        if (result.total === 0) {
            setNotice({ type: 'error', text: 'No data to print' });
            return;
        }
        try {
            const { rows, cols } = await loadAllRows('print');
            const showSheet = !filterSheet;
            printTableReport({
                title: filterSheet ? `${title}: ${filterSheet}` : title,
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

    // The rows on this page as a CSV file; copied where the device cannot share files.
    const handleShare = async () => {
        const file = new File([csvBlob(downloadHeaders, downloadRows())], `${fileBase}-${todayIso()}.csv`, { type: 'text/csv' });
        try {
            if (navigator.canShare?.({ files: [file] })) {
                await navigator.share({ title, files: [file] });
            } else {
                await navigator.clipboard.writeText([downloadHeaders, ...downloadRows()].map((row) => row.join('\t')).join('\n'));
                showToast(`Copied the ${result.items.length} rows of this page. Paste them in Excel, WhatsApp or email.`);
            }
        } catch (err) {
            if (err.name !== 'AbortError') showToast('Could not share. Use Download instead.', 'error');
        }
    };

    const openAddModal = () => setFormItem({});
    const pickSalesperson = (name) => {
        columnFilter.setFilter('COMING', isOnlyName(name) ? null : { values: [name] });
        setPage(1);
    };
    const isOnlyName = (name) => {
        const values = columnFilter.filters.COMING?.values;
        return values?.length === 1 && values[0] === name;
    };
    const openEditModal = async (item) => {
        try {
            const files = cellValue(item.data, FILES) ? await api.rowFiles(item.id) : {};
            setFormItem(recordOf(item, files));
        } catch (error) {
            setNotice({ type: 'error', text: `Error: ${error.message}` });
        }
    };

    // Where the form saves: a row of the chosen file, its pictures beside it.
    const formSheet = formItem?.sheet || filterSheet || ownFile;
    const saveFiles = (id, { sirImages, priceImages }) => api.saveRowFiles(id, { sirImages, priceImages });
    const store = {
        hint: 'Kept with the row in this data.',
        note: <>Saved in <b>{title}</b>, file <b>{formSheet}</b>.</>,
        create: async (form) => {
            const row = { ...Object.fromEntries(PARTY_COLUMNS.map((c) => [c, ''])), 'sno.': String(Number(sheetSizes[formSheet] || 0) + 1) };
            const data = rowOf(form, row);
            const { ids: [id] } = await api.import(formSheet, [data], { append: true });
            if (cellValue(data, FILES)) await saveFiles(id, form);
            return recordOf({ id, data, sheet_name: formSheet }, form);
        },
        update: async (form) => {
            const data = rowOf(form, form.row);
            if (cellValue(form.row, FILES) || cellValue(data, FILES)) await saveFiles(form.id, form);
            await api.updateRow(form.id, data);
            return recordOf({ id: form.id, data, sheet_name: formSheet }, form);
        }
    };

    const handleDeleteRow = async (id) => {
        const ok = await confirm({ title: 'Delete this party?', message: `The row and its pictures are removed from ${title}. This cannot be undone.`, confirmLabel: 'Delete', danger: true });
        if (!ok) return false;

        try {
            await api.deleteRow(id);
            setNotice({ type: 'success', text: 'Row deleted successfully' });
            await load();
            return true;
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
            <PageHeader title={title} subtitle={`${fmt(result.total)} ${isSearching ? 'matching' : 'total'} parties from ${isSearching ? `${matchedSheets} of ${result.sheets.length}` : result.sheets.length} files`}>
                {isAdmin(user) && <ImportButtons onPick={(kind) => setShowImport(showImport === kind ? null : kind)} />}
                {isAdmin(user) && <button type="button" className="btn btn-primary" onClick={openAddModal}><Plus /> Add New</button>}
                {isAdmin(user) && (
                    <button type="button" className="btn" onClick={() => setShowBulk(true)} disabled={result.total === 0} title="Find and replace text in many rows at once (Ctrl+H)">
                        <Replace /> Find &amp; Replace{selected.size > 0 ? ` (${fmt(selected.size)} rows ticked)` : ''}
                    </button>
                )}
                <DownloadMenu base={`${fileBase}-${todayIso()}`} title={filterSheet ? `${title}: ${filterSheet}` : title} headers={downloadHeaders} getRows={downloadRows} disabled={result.items.length === 0} />
                <ExportButton filename={fileBase} count={result.total} getSheets={exportSheets} />
                <button type="button" className="btn" onClick={handlePrint} disabled={result.items.length === 0}><Printer /> Print</button>
                <button type="button" className="btn" onClick={handleShare} disabled={result.items.length === 0}><Share2 /> Share</button>
            </PageHeader>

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

            <div className="toolbar">
                <SearchInput searchText={searchText} onSearchChange={(text) => { setSearchText(text); setPage(1); }} />
                <select className="select" style={{ width: 'auto', maxWidth: 280 }} value={filterSheet} onChange={(e) => { setFilterSheet(e.target.value); setPage(1); }} aria-label="Filter by file">
                    <option value="">All files ({result.sheets.length})</option>
                    {result.sheets.map((sheet) => <option key={sheet} value={sheet}>{sheet} ({fmt(result.sheetCounts[sheet])})</option>)}
                </select>
            </div>

            {topNames.length > 0 && (
                <div className="sp-quick" role="group" aria-label="Show one salesperson's parties">
                    <span className="muted">Salesperson:</span>
                    {topNames.map(({ value, count }) => (
                        <button key={value} type="button" className={`sp-quick-btn ${isOnlyName(value) ? 'on' : ''}`} aria-pressed={isOnlyName(value)} onClick={() => pickSalesperson(value)}>
                            {value} <b>{fmt(count)}</b>
                        </button>
                    ))}
                </div>
            )}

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
            <div className="card">
            <div ref={tableBoxRef} className="table-wrap full-rows" style={{ opacity: loading ? 0.6 : 1, transition: 'opacity .15s' }}>
                <table className="table stack">
                    <FilterHead
                        columns={columns.map((key) => ({ key, label: columnLabel(key), minWidth: MIN_WIDTHS[key] }))}
                        filter={columnFilter}
                        loadValues={loadValues}
                        replacer={valueReplacerForServer}
                        before={[
                            ...(isAdmin(user) ? [<th key="tick" style={{ width: 36 }}><input type="checkbox" checked={allOnPageTicked} onChange={togglePage} aria-label="Select all rows on this page" /></th>] : [])
                        ]}
                        after={[<th key="file" style={{ minWidth: 150 }}>File</th>, <th key="actions" className="actions"><span className="sr-only">Actions</span></th>]}
                    />
                    <tbody>
                        {result.items.length === 0 ? (
                            <tr>
                                <td colSpan={columns.length + (isAdmin(user) ? 3 : 2)} style={{ textAlign: 'center', padding: '40px 12px', color: 'var(--text-2)' }}>
                                    {isSearching
                                        ? <>No rows match these filters. <button type="button" className="btn" onClick={clearAllFilters} style={{ marginLeft: 8 }}>Clear filters</button></>
                                        : 'No data found. Press Add New to fill in the form, or import Excel.'}
                                </td>
                            </tr>
                        ) : (
                            result.items.map((item, index) => (
                                <tr key={item.id} style={selected.has(item.id) ? { background: 'var(--primary-soft)' } : undefined}>
                                    {isAdmin(user) && <td style={{ width: 36 }}><input type="checkbox" checked={selected.has(item.id)} onChange={() => toggleRow(item.id)} aria-label={`Select row ${((page - 1) * pageSize) + index + 1}`} /></td>}
                                    {columns.map((field, colIndex) => {
                                        const picked = pickedCells.has(`${item.id}\u0001${field}`);
                                        return (
                                        <td
                                            key={`${item.id}-${field}`}
                                            data-label={columnLabel(field)}
                                            data-empty={!textOf(item.data, field).trim() || undefined}
                                            onMouseDown={(e) => { if (e.shiftKey && isAdmin(user)) e.preventDefault(); }}
                                            onClick={(e) => clickCell(e, index, colIndex)}
                                            style={{ overflowWrap: 'anywhere', cursor: isAdmin(user) ? 'cell' : undefined, ...(picked ? { background: 'var(--primary-soft)', boxShadow: 'inset 0 0 0 2px var(--primary)' } : {}) }}
                                        >
                                            <Cell item={item} field={field} onOpen={() => setViewing(item)} />
                                        </td>
                                        );
                                    })}
                                    <td data-label="File" className="file-cell" title={item.sheet_name}>{item.sheet_name}</td>
                                    <td className="actions">
                                        <div className="row-actions">
                                            <button type="button" className="icon-btn" onClick={() => setViewing(item)} title="View details" aria-label={`View ${nameOf(item)}`}><Eye /></button>
                                            <RecordShareMenu title={nameOf(item)} rows={detailsOf(item)} phone={textOf(item.data, 'WhatsApp') || textOf(item.data, 'CONTACT ')} email={textOf(item.data, 'EMAIL ID ')} />
                                            {isAdmin(user) && <button type="button" className="icon-btn" onClick={() => openEditModal(item)} title="Edit" aria-label={`Edit ${nameOf(item)}`}><Pencil /></button>}
                                            {isAdmin(user) && <button type="button" className="icon-btn danger" onClick={() => handleDeleteRow(item.id)} title="Delete" aria-label={`Delete ${nameOf(item)}`}><Trash2 /></button>}
                                        </div>
                                    </td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>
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
                    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12 }}>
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
                    api={api}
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

            {viewing && (
                <RecordView
                    title={nameOf(viewing)}
                    rows={detailsOf(viewing)}
                    files={cellValue(viewing.data, FILES) ? () => api.rowFiles(viewing.id) : {}}
                    onClose={() => setViewing(null)}
                    onEdit={isAdmin(user) ? () => { const v = viewing; setViewing(null); openEditModal(v); } : null}
                    onDelete={isAdmin(user) ? () => { const v = viewing; setViewing(null); handleDeleteRow(v.id); } : null}
                />
            )}
            {formItem && (
                <ClientForm
                    client={formItem.id ? formItem : null}
                    salespersons={salespersons}
                    store={store}
                    onClose={closeForm}
                    onSaved={load}
                    onDelete={async (c) => { if (await handleDeleteRow(c.id)) closeForm(); }}
                />
            )}
        </div>
    );
}
