import { memo, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Printer, Search, Share2, Trash2, Upload, X, Edit2, Plus } from 'lucide-react';
import { importedDataApi } from '../../api';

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

const PAGE_SIZES = [25, 50, 100];
const IMPORT_CHUNK = 1000;

const formatDate = (value) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value || '');
    return m ? `${m[3]}-${m[2]}-${m[1]}` : value || '—';
};

export default function ImportedData() {
    const [result, setResult] = useState({ items: [], total: 0, sheets: [] });
    const [loading, setLoading] = useState(true);
    const [notice, setNotice] = useState(null);
    const [searchText, setSearchText] = useState('');
    const [filterSheet, setFilterSheet] = useState('');
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(PAGE_SIZES[0]);
    const [showImport, setShowImport] = useState(false);
    const [showAddModal, setShowAddModal] = useState(false);
    const [editingId, setEditingId] = useState(null);
    const [formData, setFormData] = useState({});
    const [formFields, setFormFields] = useState([]);
    const debounceRef = useRef(null);

    const pageCount = Math.max(1, Math.ceil(result.total / pageSize));

    // Debounce search - only call load after user stops typing
    useEffect(() => {
        if (debounceRef.current) clearTimeout(debounceRef.current);

        const timer = setTimeout(async () => {
            setLoading(true);
            try {
                const data = await importedDataApi.query({
                    q: searchText.trim(),
                    sheetName: filterSheet,
                    page,
                    pageSize
                });
                setResult(data);
            } catch (error) {
                setNotice({ type: 'error', text: `Could not load data: ${error.message}` });
            } finally {
                setLoading(false);
            }
        }, 400);

        debounceRef.current = timer;
        return () => clearTimeout(timer);
    }, [searchText, filterSheet, page, pageSize]);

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
                    const workbook = read(await file.arrayBuffer(), { type: 'array' });

                    for (const sheetName of workbook.SheetNames) {
                        const worksheet = workbook.Sheets[sheetName];
                        const records = utils.sheet_to_json(worksheet, { defval: '' });

                        if (records.length === 0) continue;

                        const uniqueSheetName = `${file.name.replace(/\.xlsx?$/i, '')}_${sheetName}`;

                        for (let offset = 0; offset < records.length; offset += IMPORT_CHUNK) {
                            try {
                                const result = await importedDataApi.import(uniqueSheetName, records.slice(offset, offset + IMPORT_CHUNK));
                                totalCreated += result.created;
                            } catch (err) {
                                errors.push(`File "${file.name}", Sheet "${sheetName}": ${err.message}`);
                            }
                        }
                    }
                    filesProcessed++;
                } catch (err) {
                    errors.push(`File "${file.name}": ${err.message}`);
                }
            }

            setShowImport(false);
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

    const handleExportCSV = () => {
        if (result.items.length === 0) {
            setNotice({ type: 'error', text: 'No data to export' });
            return;
        }

        const headers = ['#', 'Sheet', 'Data (JSON)'];
        const rows = result.items.map((item, i) => [
            ((page - 1) * pageSize) + i + 1,
            item.sheet_name,
            JSON.stringify(item.data)
        ]);

        const csv = [headers, ...rows].map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
        const blob = new Blob([csv], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `imported-data-${new Date().toISOString().split('T')[0]}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    };

    const handlePrint = () => {
        if (result.items.length === 0) {
            setNotice({ type: 'error', text: 'No data to print' });
            return;
        }

        const printWindow = window.open('', '', 'height=600,width=800');
        const html = `
            <html><head><title>Imported Data</title>
            <style>
                body { font-family: Arial; }
                table { border-collapse: collapse; width: 100%; }
                th, td { border: 1px solid #ddd; padding: 8px; text-align: left; }
                th { background: #f2f2f2; }
            </style></head><body>
            <h2>Previous Data Report</h2>
            <table>
                <tr><th>#</th><th>Sheet</th><th>Data</th><th>Date</th></tr>
                ${result.items.map((item, i) => `
                    <tr>
                        <td>${((page - 1) * pageSize) + i + 1}</td>
                        <td>${item.sheet_name}</td>
                        <td>${JSON.stringify(item.data).substring(0, 50)}...</td>
                        <td>${item.created_at.split(' ')[0]}</td>
                    </tr>
                `).join('')}
            </table>
            </body></html>
        `;
        printWindow.document.write(html);
        printWindow.document.close();
        printWindow.print();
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
        setShowAddModal(true);
    };

    const openEditModal = (item) => {
        setFormFields(Object.keys(item.data));
        setFormData({ ...item.data });
        setEditingId(item.id);
        setShowAddModal(true);
    };

    const handleSaveData = async () => {
        if (!filterSheet) {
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
                await importedDataApi.import(filterSheet, [formData]);
                setNotice({ type: 'success', text: 'New row added successfully' });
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

    if (loading) {
        return <div style={{ padding: 20 }}><div className="skeleton" style={{ height: 300 }} /></div>;
    }

    const fmt = (n) => Number(n || 0).toLocaleString('en-IN');

    return (
        <div>
            <div style={{ marginBottom: 24 }}>
                <h1 style={{ fontSize: 28, marginBottom: 4 }}>Previous Data</h1>
                <p style={{ color: 'var(--text-2)', margin: 0 }}>
                    Import Excel data • {fmt(result.total)} total records from {result.sheets.length} sheet{result.sheets.length !== 1 ? 's' : ''}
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
                <button className="btn" onClick={() => setShowImport(!showImport)} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Upload size={18} /> Import Excel
                </button>
                <button className="btn" onClick={openAddModal} disabled={result.sheets.length === 0} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Plus size={18} /> Add New
                </button>
                <button className="btn" onClick={handleExportCSV} disabled={result.items.length === 0} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Download size={18} /> Download CSV
                </button>
                <button className="btn" onClick={handlePrint} disabled={result.items.length === 0} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Printer size={18} /> Print
                </button>
                <button className="btn" onClick={handleShare} disabled={result.items.length === 0} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Share2 size={18} /> Share
                </button>
            </div>

            {showImport && (
                <div style={{ padding: 20, background: 'var(--primary-soft)', border: '1px solid var(--primary)', borderRadius: 10, marginBottom: 20 }}>
                    <h3 style={{ marginTop: 0 }}>📊 Import Excel Data</h3>
                    <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--text-2)' }}>
                        Upload multiple Excel or CSV files at once. Data will be stored as-is without any formatting requirements. Each file's sheets will be imported separately.
                    </p>
                    <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                        <input type="file" accept=".xlsx,.xls,.csv" onChange={handleImportExcel} multiple />
                        <button className="btn" onClick={() => setShowImport(false)}>Close</button>
                    </div>
                </div>
            )}

            <div style={{ padding: 16, background: 'var(--surface-2)', borderRadius: 10, marginBottom: 20, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
                <SearchInput searchText={searchText} onSearchChange={setSearchText} />
                <select className="input" value={filterSheet} onChange={(e) => { setFilterSheet(e.target.value); setSearchText(''); setPage(1); }} aria-label="Filter by sheet">
                    <option value="">All Sheets ({result.sheets.length})</option>
                    {result.sheets.map((sheet) => <option key={sheet} value={sheet}>{sheet}</option>)}
                </select>
            </div>

            {/* Data Table */}
            <div className="table-wrap">
                <table className="table">
                    <thead>
                        <tr>
                            <th style={{ width: '50px' }}>#</th>
                            {result.items.length > 0 && Object.keys(result.items[0].data).map((field) => (
                                <th key={field} style={{ minWidth: '120px' }}>{field}</th>
                            ))}
                            <th style={{ width: '80px', textAlign: 'center' }}>Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        {result.items.length === 0 ? (
                            <tr>
                                <td colSpan="10" style={{ textAlign: 'center', padding: '40px 12px', color: 'var(--text-2)' }}>
                                    No data found. Import Excel to get started.
                                </td>
                            </tr>
                        ) : (
                            result.items.map((item, index) => (
                                <tr key={item.id}>
                                    <td style={{ width: '50px', fontVariantNumeric: 'tabular-nums', fontSize: 13 }}>
                                        {((page - 1) * pageSize) + index + 1}
                                    </td>
                                    {Object.keys(result.items[0].data).map((field) => (
                                        <td key={`${item.id}-${field}`} style={{ fontSize: 13, color: 'var(--text-2)', maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                            {String(item.data[field] || '—')}
                                        </td>
                                    ))}
                                    <td style={{ textAlign: 'center', display: 'flex', gap: 4, justifyContent: 'center' }}>
                                        <button type="button" className="icon-btn sm" onClick={() => openEditModal(item)} title="Edit">
                                            <Edit2 size={16} />
                                        </button>
                                        <button type="button" className="icon-btn sm danger" onClick={() => handleDeleteRow(item.id)} title="Delete">
                                            <Trash2 size={16} />
                                        </button>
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
            {result.sheets.length > 0 && (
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

                        {filterSheet && (
                            <div style={{ marginBottom: 16, padding: 12, background: 'var(--primary-soft)', borderRadius: 8, fontSize: 13 }}>
                                <strong>Sheet:</strong> {filterSheet}
                            </div>
                        )}

                        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 20 }}>
                            {formFields.map((field) => (
                                <div key={field}>
                                    <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6, color: 'var(--text-1)' }}>
                                        {field}
                                    </label>
                                    <input
                                        type="text"
                                        className="input"
                                        value={formData[field] || ''}
                                        onChange={(e) => setFormData({ ...formData, [field]: e.target.value })}
                                        placeholder={`Enter ${field}`}
                                    />
                                </div>
                            ))}
                        </div>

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
