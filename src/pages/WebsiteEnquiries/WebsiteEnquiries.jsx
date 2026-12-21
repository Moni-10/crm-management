import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import RecordView from '../../components/record/RecordView';
import RecordShareMenu from '../../components/record/RecordShareMenu';
import { useFitToScreen } from '../../hooks/useFitToScreen';
import DownloadMenu from '../../components/bulk/DownloadMenu';
import { useSearchParams } from 'react-router-dom';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Eye, Globe, Pencil, Plus, Printer, Search, Share2, Trash2 } from 'lucide-react';
import { enquiriesApi, salespersonsApi } from '../../api';
import BulkUploadModal from '../../components/bulk/BulkUploadModal';
import ImportButtons from '../../components/bulk/ImportButtons';
import ExportButton from '../../components/bulk/ExportButton';
import { distinctValues, filterRows } from '../../components/filters/columnFilters';
import { FilterChips, FilterHead } from '../../components/filters/FilterHead';
import { FindReplaceButton } from '../../components/filters/FindReplace';
import { valueReplacer } from '../../components/filters/valueReplacer';
import { useColumnFilters } from '../../components/filters/useColumnFilters';
import { ComboInput, EmptyState, ErrorState, Field, Loading, Modal, PageHeader, useConfirm } from '../../components/ui';
import { ENQUIRY_COLUMNS } from '../../config/columns';
import { optional } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useLoad } from '../../hooks/useLoad';
import { joinList, showToast, todayIso } from '../../utils/helpers';
import { MultiInput, VisitingCardUpload, hasValue, mergeList, toList } from '../../components/contact/ContactInputs';
import { printTableReport } from '../../utils/printHtml';
import { csvBlob } from '../../utils/spreadsheet';
import { canBulkUpload, canCreate, canDelete, canEdit } from '../../utils/roleCheck';

// Suggestions only: any other response can be typed in.
const RESPONSES = ['Interested', 'Not Interested', 'Call Back', 'No Answer', 'Quotation Sent', 'Final Order'];

// Same style as the team's Excel sheet: 13-12-2026
const flipDate = (date) => date.split('-').reverse().join('-'); // 13-12-2026 <-> 2026-12-13
const today = () => flipDate(todayIso());

// Older entries can hold text such as "website 11-12", which a calendar field cannot show.
const isCalendarDate = (text) => {
    if (!/^\d{2}-\d{2}-\d{4}$/.test(text)) return false;
    const date = new Date(`${flipDate(text)}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === flipDate(text);
};

const TABLE_COLUMNS = [
    { key: 'sno', label: 'S.No', minWidth: 95 },
    { key: 'response', label: 'Response', minWidth: 120 },
    { key: 'date', label: 'Date', minWidth: 125 },
    { key: 'name', label: 'Name', minWidth: 95 },
    { key: 'machine', label: 'Machines', minWidth: 140 },
    { key: 'location', label: 'Location', minWidth: 115 },
    { key: 'contactNo', label: 'Contact No', minWidth: 135 },
    { key: 'salesperson', label: 'Sales Person', minWidth: 145 },
    { key: 'noted', label: 'Noted', minWidth: 115 }
];
const labelOf = (key) => TABLE_COLUMNS.find((c) => c.key === key)?.label || key;
const REPLACE_COLUMNS = TABLE_COLUMNS.filter((c) => c.key !== 'sno'); // columns Find & Replace may change

// Every detail of an enquiry, for the View sheet and the Share message.
const enquiryDetails = (e) => [
    { label: 'S.No', value: e.sno },
    { label: 'Response', value: e.response },
    { label: 'Date', value: e.date },
    { label: 'Name', value: e.name },
    { label: 'Machines', value: e.machine },
    { label: 'Location', value: e.location },
    { label: 'Contact No', value: e.contactNo, kind: 'tel' },
    { label: 'Sales Person', value: e.salesperson },
    { label: 'Noted', value: e.noted }
];
const EXPORT_COLUMNS = [{ key: 'sno', label: 'S.No', type: 'number' }, ...ENQUIRY_COLUMNS];

const emptyForm = () => ({ date: today(), name: '', contactNo: '', location: '', machine: '', response: '', salesperson: '', noted: today() });

function EnquiryForm({ enquiry, nextSno, salespersonNames, onClose, onSaved }) {
    const editing = Boolean(enquiry);
    const [form, setForm] = useState(() => ({ ...emptyForm(), ...enquiry }));
    const [textDate] = useState(() => Boolean(form.date) && !isCalendarDate(form.date));
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const set = (key) => (event) => setForm((f) => ({ ...f, [key]: Array.isArray(event) ? event : event.target.value }));
    // Fills the empty fields from a visiting card and adds its numbers.
    const fromCard = (c) => {
        setForm((f) => ({
            ...f,
            name: f.name || [c.name, c.company].filter(Boolean).join(', '),
            contactNo: mergeList(f.contactNo, c.phones),
            location: f.location || [c.address, c.city, c.state].filter(Boolean).join(', '),
            noted: [f.noted, ...c.emails.map((e) => `Email: ${e}`)].filter(Boolean).join('\n')
        }));
        setError('');
        showToast('Card read: check the filled details');
    };

    const submit = async (event) => {
        event.preventDefault();
        if (!hasValue(form.contactNo) && ![form.name, form.machine].some((v) => v.trim())) return setError('Enter a contact number, name or machine');
        const payload = { ...form, contactNo: joinList(toList(form.contactNo)) }; // several numbers are saved comma separated
        setError('');
        setBusy(true);
        try {
            const record = editing ? await enquiriesApi.update(payload) : await enquiriesApi.create(payload);
            showToast(editing ? 'Enquiry updated' : 'Enquiry added');
            // The form stays open on the saved record, so the next save updates it.
            if (record?.id) setForm((f) => ({ ...f, id: record.id }));
            onSaved(record);
        } catch (err) {
            showToast(err.message || 'Could not save', 'error');
        } finally {
            setBusy(false);
        }
    };

    return (
        <Modal
            as="form"
            title={editing ? 'Edit website enquiry' : 'Add website enquiry'}
            onClose={onClose}
            onSubmit={submit}
            footer={(
                <>
                    <button type="button" className="btn" onClick={onClose}>Cancel</button>
                    <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving...' : editing ? 'Save changes' : 'Add enquiry'}</button>
                </>
            )}
        >
            {!editing && <VisitingCardUpload onRead={fromCard} />}
            <div className="form-grid">
                <Field label="S.No" hint={editing ? '' : 'Given automatically'} htmlFor="we-sno"><input id="we-sno" className="input" value={editing ? enquiry.sno : nextSno} readOnly /></Field>
                <Field label="Response" htmlFor="we-response"><ComboInput id="we-response" maxLength={150} options={RESPONSES} value={form.response} onChange={(v) => setForm((f) => ({ ...f, response: v }))} /></Field>
                <Field label="Date" htmlFor="we-date">
                    {textDate
                        ? <input id="we-date" className="input" maxLength={100} autoComplete="off" value={form.date} onChange={set('date')} />
                        : <input id="we-date" className="input" type="date" value={form.date && flipDate(form.date)} onChange={(e) => setForm((f) => ({ ...f, date: flipDate(e.target.value) }))} />}
                </Field>
                <Field label="Name" htmlFor="we-name"><input id="we-name" className="input" maxLength={200} value={form.name} onChange={set('name')} /></Field>
                <Field label="Machines" htmlFor="we-machine"><input id="we-machine" className="input" maxLength={255} value={form.machine} onChange={set('machine')} placeholder="e.g. Slitting Machine" /></Field>
                <Field label="Location" htmlFor="we-location"><input id="we-location" className="input" maxLength={255} value={form.location} onChange={set('location')} /></Field>
                <Field label="Contact No" error={error} htmlFor="we-contact"><MultiInput id="we-contact" type="tel" maxLength={30} values={form.contactNo} onChange={set('contactNo')} addLabel="number" /></Field>
                <Field label="Sales Person" htmlFor="we-sales"><ComboInput id="we-sales" maxLength={150} options={salespersonNames} value={form.salesperson} onChange={(v) => setForm((f) => ({ ...f, salesperson: v }))} /></Field>
                <Field label="Noted" className="span-2" htmlFor="we-noted"><textarea id="we-noted" className="textarea" rows={3} value={form.noted} onChange={set('noted')} /></Field>
            </div>
        </Modal>
    );
}

const PAGE_SIZES = [50, 100, 250, 500];

const unique = (values) => [...new Set(values.filter(Boolean))];

export default function WebsiteEnquiries() {
    const tableBoxRef = useFitToScreen(); // the table ends just above the screen bottom, so its scrollbar shows
    const confirm = useConfirm();
    const { user } = useAuth();
    const [searchParams] = useSearchParams();
    const { data, loading, error, reload } = useLoad(async () => {
        const [enquiries, salespersons] = await Promise.all([enquiriesApi.list(), optional(salespersonsApi.list())]);
        return { enquiries, salespersons: salespersons.map((s) => s.fullName) };
    });
    const [query, setQuery] = useState(() => searchParams.get('q') || '');
    const columnFilter = useColumnFilters();
    const [newestFirst, setNewestFirst] = useState(false);
    const [editing, setEditing] = useState(null); // an enquiry, or 'new'
    const [viewing, setViewing] = useState(null); // enquiry whose details are open (read-only)
    const [showBulk, setShowBulk] = useState(null); // 'excel' or 'word' while the import is open

    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(PAGE_SIZES[0]);
    const listRef = useRef(null);

    const enquiries = data?.enquiries;
    const responses = useMemo(() => unique((enquiries || []).map((e) => e.response.toLowerCase())).sort(), [enquiries]);
    const nextSno = useMemo(() => (enquiries || []).reduce((max, e) => Math.max(max, Number(e.sno) || 0), 0) + 1, [enquiries]);
    const salespersonNames = useMemo(() => unique([...(enquiries || []).map((e) => e.salesperson), ...(data?.salespersons || [])]), [enquiries, data]);
    // Rows matching the search box, before the column filters.
    const searched = useMemo(() => {
        const words = query.toLowerCase().split(/\s+/).filter(Boolean);
        return (enquiries || []).filter((e) => {
            const haystack = [e.response, e.date, e.name, e.machine, e.location, e.contactNo, e.salesperson, e.noted].join(' ').toLowerCase();
            return words.every((w) => haystack.includes(w));
        });
    }, [enquiries, query]);
    const { filters } = columnFilter;
    const visible = useMemo(() => {
        const matches = filterRows(searched, filters);
        return newestFirst ? [...matches].reverse() : matches;
    }, [searched, filters, newestFirst]);
    // Only the table is paged: download, export, print and share use every visible row.
    const pageCount = Math.max(1, Math.ceil(visible.length / pageSize));
    const currentPage = Math.min(page, pageCount);
    const firstRow = (currentPage - 1) * pageSize;
    const pageRows = visible.slice(firstRow, firstRow + pageSize);
    useEffect(() => { setPage(1); }, [query, filters, newestFirst, pageSize]);
    const goTo = (next) => {
        setPage(next);
        listRef.current?.scrollIntoView({ block: 'start' });
    };
    // Unique values for a column's filter menu (other columns' filters applied).
    const loadValues = useCallback(async (column, search) => distinctValues(filterRows(searched, filters, column), column, search), [searched, filters]);

    const tableColumns = TABLE_COLUMNS.map((c) => (c.key !== 'sno' ? c : {
        ...c,
        heading: <button type="button" className="sort" onClick={() => setNewestFirst((v) => !v)} title={newestFirst ? 'Newest first' : 'Oldest first'}>{c.label} {newestFirst ? <ArrowDown /> : <ArrowUp />}</button>
    }));

    const remove = async (enquiry) => {
        const ok = await confirm({
            title: 'Delete this enquiry?',
            message: `The enquiry from ${enquiry.name || enquiry.contactNo || `S.No ${enquiry.sno}`} is removed. This cannot be undone.`,
            confirmLabel: 'Delete enquiry',
            danger: true
        });
        if (!ok) return;
        try {
            await enquiriesApi.remove(enquiry.id);
            showToast('Enquiry deleted');
            reload({ silent: true });
        } catch (err) {
            showToast(err.message, 'error');
        }
    };

    // Download, print and share work on the rows currently shown, so filters apply.
    const headers = EXPORT_COLUMNS.map((c) => c.label);
    const toRows = () => visible.map((e) => EXPORT_COLUMNS.map((c) => e[c.key]));
    const csvName = `website-enquiries-${todayIso()}.csv`;

    const print = () => printTableReport({
        title: 'Website Enquiry',
        subtitle: `${visible.length.toLocaleString('en-IN')} enquiries.`,
        headers,
        rows: toRows(),
        landscape: true
    });

    // Opens the device's share window with the list as a file; copies the list where that is not supported.
    const share = async () => {
        const file = new File([csvBlob(headers, toRows())], csvName, { type: 'text/csv' });
        try {
            if (navigator.canShare?.({ files: [file] })) {
                await navigator.share({ title: 'Website Enquiry', files: [file] });
            } else {
                await navigator.clipboard.writeText([headers, ...toRows()].map((row) => row.join('\t')).join('\n'));
                showToast(`Copied ${visible.length} enquiries. Paste them in Excel, WhatsApp or email.`);
            }
        } catch (err) {
            if (err.name !== 'AbortError') showToast('Could not share. Use Download instead.', 'error');
        }
    };

    if (error) return <ErrorState message={error} onRetry={reload} />;

    const filtering = Boolean(query.trim() || columnFilter.activeCount);
    const clearAll = () => { setQuery(''); columnFilter.clear(); };
    const addButton = canCreate(user, 'enquiries') && <button type="button" className="btn btn-primary" onClick={() => setEditing('new')}><Plus /> Add New</button>;
    const nothingShown = visible.length === 0;

    return (
        <div>
            <PageHeader title="Website Enquiry" subtitle={enquiries ? `${visible.length.toLocaleString('en-IN')} ${filtering ? 'matching' : 'total'} enquiries` : ''}>
                {canBulkUpload(user, 'enquiries') && <ImportButtons onPick={setShowBulk} />}
                {addButton}
                <DownloadMenu base={csvName.replace(/\.csv$/, '')} title="Website Enquiries" headers={headers} getRows={toRows} disabled={nothingShown} />
                <FindReplaceButton rows={visible} columns={REPLACE_COLUMNS} canEdit={(e) => canEdit(user, 'enquiries', e)} save={(e, patch) => enquiriesApi.update({ id: e.id, ...patch })} onDone={reload} />
                <ExportButton filename="website-enquiries" count={visible.length} getSheets={() => [{ name: 'Website Enquiry', columns: EXPORT_COLUMNS, records: visible }]} />
                <button type="button" className="btn" onClick={print} disabled={nothingShown}><Printer /> Print</button>
                <button type="button" className="btn" onClick={share} disabled={nothingShown}><Share2 /> Share</button>
            </PageHeader>

            <div className="toolbar">
                <div className="search-field grow">
                    <Search aria-hidden="true" />
                    <input className="input" placeholder="Search by name, number, machine, location or sales person" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search enquiries" />
                </div>
                <select className="select" style={{ width: 'auto' }} value={filters.response?.values?.length === 1 ? filters.response.values[0].toLowerCase() : ''}
                    onChange={(e) => columnFilter.setFilter('response', e.target.value ? { values: [e.target.value] } : null)} aria-label="Filter by response">
                    <option value="">All responses</option>
                    {responses.map((r) => <option key={r}>{r}</option>)}
                </select>
            </div>

            <FilterChips filter={columnFilter} labelOf={labelOf} searchText={query} onClearSearch={() => setQuery('')} />

            {loading && !enquiries ? <Loading label="Loading enquiries..." /> : enquiries.length === 0 ? (
                <div className="card">
                    <EmptyState icon={Globe} title="No website enquiries yet" action={addButton}>
                        Add the enquiries you receive from the website here.
                    </EmptyState>
                </div>
            ) : (
                <>
                <div className="card paged-list" ref={listRef}>
                    <div ref={tableBoxRef} className="table-wrap">
                        <table className="table stack compact">
                            <FilterHead
                                columns={tableColumns}
                                replacer={valueReplacer({ rowsFor: (column) => filterRows(searched, filters, column), columns: REPLACE_COLUMNS, canEdit: (e) => canEdit(user, 'enquiries', e), save: (e, patch) => enquiriesApi.update({ id: e.id, ...patch }), onDone: reload })}
                                filter={columnFilter}
                                loadValues={loadValues}
                                after={[<th key="actions" className="actions">Actions</th>]}
                            />
                            <tbody>
                                {visible.length === 0 && (
                                    <tr>
                                        <td colSpan={TABLE_COLUMNS.length + 1} style={{ textAlign: 'center', padding: '40px 12px', color: 'var(--text-2)' }}>
                                            No enquiries match. <button type="button" className="btn btn-sm" onClick={clearAll} style={{ marginLeft: 8 }}>Clear filters</button>
                                        </td>
                                    </tr>
                                )}
                                {pageRows.map((e) => (
                                    <tr key={e.id}>
                                        <td data-label="S.No">{e.sno}</td>
                                        <td data-label="Response">{e.response || '-'}</td>
                                        <td data-label="Date" style={{ whiteSpace: 'nowrap' }}>{e.date || '-'}</td>
                                        <td data-label="Name">{e.name || '-'}</td>
                                        <td data-label="Machines">{e.machine || '-'}</td>
                                        <td data-label="Location">{e.location || '-'}</td>
                                        <td data-label="Contact No">{e.contactNo || '-'}</td>
                                        <td data-label="Sales Person">{e.salesperson || '-'}</td>
                                        <td data-label="Noted" style={{ whiteSpace: 'pre-line', overflowWrap: 'break-word' }}>{e.noted || '-'}</td>
                                        <td className="actions">
                                            <div className="row-actions">
                                                <button type="button" className="icon-btn" onClick={() => setViewing(e)} title="View details" aria-label={`View enquiry ${e.sno}`}><Eye /></button>
                                                <RecordShareMenu title={`Website enquiry ${e.sno ? `#${e.sno}` : ''} ${e.name || ''}`.trim()} rows={enquiryDetails(e)} phone={e.contactNo} />
                                                {canEdit(user, 'enquiries', e) && <button type="button" className="icon-btn" onClick={() => setEditing(e)} title="Edit" aria-label={`Edit enquiry ${e.sno}`}><Pencil /></button>}
                                                {canDelete(user, 'enquiries') && <button type="button" className="icon-btn danger" onClick={() => remove(e)} title="Delete" aria-label={`Delete enquiry ${e.sno}`}><Trash2 /></button>}
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
                {visible.length > 0 && (
                    <div className="sheet-pager">
                        <span>Showing <b>{firstRow + 1}–{firstRow + pageRows.length}</b> of <b>{visible.length.toLocaleString('en-IN')}</b></span>
                        <label className="sheet-pager-size">
                            Rows per page
                            <select className="input" value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))}>
                                {PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
                            </select>
                        </label>
                        <div className="sheet-pager-nav">
                            <button type="button" className="btn" onClick={() => goTo(currentPage - 1)} disabled={currentPage <= 1} aria-label="Previous page"><ChevronLeft size={16} /></button>
                            <span>Page {currentPage} of {pageCount}</span>
                            <button type="button" className="btn" onClick={() => goTo(currentPage + 1)} disabled={currentPage >= pageCount} aria-label="Next page"><ChevronRight size={16} /></button>
                        </div>
                    </div>
                )}
                </>
            )}

            {viewing && (
                <RecordView
                    title={`Website enquiry ${viewing.sno ? `#${viewing.sno}` : ''} ${viewing.name || ''}`.trim()}
                    rows={enquiryDetails(viewing)}
                    onClose={() => setViewing(null)}
                    onEdit={canEdit(user, 'enquiries', viewing) ? () => { setEditing(viewing); setViewing(null); } : null}
                    onDelete={canDelete(user, 'enquiries') ? () => { const v = viewing; setViewing(null); remove(v); } : null}
                />
            )}
            {editing && (
                <EnquiryForm
                    enquiry={editing === 'new' ? null : editing}
                    nextSno={nextSno}
                    salespersonNames={salespersonNames}
                    onClose={() => setEditing(null)}
                    onSaved={(record) => { if (record) setEditing(record); reload({ silent: true }); }}
                />
            )}
            {showBulk && (
                <BulkUploadModal
                    kind={showBulk}
                    title="Import website enquiries"
                    columns={ENQUIRY_COLUMNS}
                    hint="S.No is given automatically: new rows continue after the last number."
                    onUpload={enquiriesApi.bulkCreate}
                    onDone={() => reload({ silent: true })}
                    onClose={() => setShowBulk(null)}
                />
            )}
        </div>
    );
}
