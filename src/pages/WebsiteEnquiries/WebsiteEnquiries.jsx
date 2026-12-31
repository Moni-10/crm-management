import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import RecordView from '../../components/record/RecordView';
import RecordShareMenu from '../../components/record/RecordShareMenu';
import { useFitToScreen } from '../../hooks/useFitToScreen';
import DownloadMenu from '../../components/bulk/DownloadMenu';
import { useSearchParams } from 'react-router-dom';
import { useLinkedSearch } from '../../hooks/useLinkedSearch';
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
import { ComboInput, EmptyState, ErrorState, Field, Loading, PageHeader, useConfirm } from '../../components/ui';
import { ENQUIRY_COLUMNS } from '../../config/columns';
import { optional } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useLoad } from '../../hooks/useLoad';
import { formatDate, joinList, showToast, splitList, todayIso } from '../../utils/helpers';
import { ContactLinks, hasValue } from '../../components/contact/ContactInputs';
import ClientForm from '../Salespersons/ClientForm';
import { splitDate, toSheet } from '../ImportedData/partyRow';
import { printTableReport } from '../../utils/printHtml';
import { csvBlob } from '../../utils/spreadsheet';
import { canBulkUpload, canCreate, canDelete, canEdit } from '../../utils/roleCheck';

// Suggestions only: any other response can be typed in.
const RESPONSES = ['Interested', 'Not Interested', 'Call Back', 'No Answer', 'Quotation Sent', 'Final Order'];

const TABLE_COLUMNS = [
    { key: 'sno', label: 'S.No', minWidth: 95 },
    { key: 'response', label: 'Response', minWidth: 120 },
    { key: 'date', label: 'Date', minWidth: 125 },
    { key: 'name', label: 'Name', minWidth: 95 },
    { key: 'company', label: 'Company', minWidth: 150 },
    { key: 'machine', label: 'Machines', minWidth: 140 },
    { key: 'location', label: 'Location', minWidth: 115 },
    { key: 'contactNo', label: 'Contact No', minWidth: 135 },
    { key: 'email', label: 'Email', minWidth: 170 },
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
    { label: 'Noted', value: e.noted },
    // From the full form; older entries do not have them.
    ...[
        { label: 'Company', value: e.company },
        { label: 'Nick name', value: e.nickname },
        { label: 'WhatsApp', value: e.whatsapp, kind: 'wa' },
        { label: 'Email', value: e.email, kind: 'mail' },
        { label: 'Website', value: e.website, kind: 'web' },
        { label: 'Address', value: e.address },
        { label: 'State', value: e.state },
        { label: 'Visited by', value: e.visitedBy },
        { label: 'Party visits', value: splitList(e.visits).map(formatDate).join(', ') },
        { label: 'Notes', value: e.notes },
        { label: 'Files', value: e.filesCount || '' }
    ].filter((row) => row.value)
];
const EXPORT_COLUMNS = [{ key: 'sno', label: 'S.No', type: 'number' }, ...ENQUIRY_COLUMNS];

// The form is the same as on Old and New Party Data: its field -> the enquiry's field.
const FORM_FIELDS = {
    partyName: 'company', contactPerson: 'name', nickname: 'nickname', mobileNumber: 'contactNo', whatsappNumber: 'whatsapp',
    email: 'email', website: 'website', address: 'address', city: 'location', state: 'state', machineInterest: 'machine',
    visitedBy: 'visitedBy', visitDate: 'visits', handledBy: 'salesperson', notes: 'notes', response: 'response', noted: 'noted'
};

const toRecord = (e, files = {}) => {
    const { note, date } = splitDate(e.date || '');
    return {
        id: e.id, enquiry: e, sirImages: files.sirImages || [], priceImages: files.priceImages || [], callTime: '', callDate: date,
        hints: { callDate: note && `Written before: ${note}` },
        ...Object.fromEntries(Object.entries(FORM_FIELDS).map(([field, key]) => [field, e[key] ?? '']))
    };
};

// Only what changed is sent: old text such as "website 11-12" stays as it was written.
const toEnquiry = (form, before) => {
    const enquiry = { filesCount: form.sirImages.length + form.priceImages.length };
    for (const [field, key] of Object.entries(FORM_FIELDS)) {
        const value = String(form[field] ?? '').trim();
        const old = String(before?.[key] ?? '');
        if (value !== old.trim() && value !== joinList(splitList(old))) enquiry[key] = value;
    }
    const { note, date } = splitDate(before?.date || '');
    if (form.callDate !== date) enquiry.date = [note, form.callDate && toSheet(form.callDate)].filter(Boolean).join(' ');
    return enquiry;
};

const saveEnquiry = async (form, before) => {
    const files = { sirImages: form.sirImages, priceImages: form.priceImages };
    const enquiry = toEnquiry(form, before);
    if (before) {
        if (before.filesCount || enquiry.filesCount) await enquiriesApi.saveFiles(before.id, files);
        return toRecord(await enquiriesApi.update({ id: before.id, ...enquiry }), files);
    }
    const created = await enquiriesApi.create(enquiry);
    if (enquiry.filesCount) await enquiriesApi.saveFiles(created.id, files);
    return toRecord(created, files);
};

const store = {
    title: 'Add website enquiry',
    editTitle: 'Edit website enquiry',
    added: 'Enquiry added',
    saved: 'Enquiry updated',
    hint: 'Who handles this enquiry.',
    note: <>Saved in <b>Website Enquiry</b>. S.No is given automatically.</>,
    create: (form) => saveEnquiry(form),
    update: (form) => saveEnquiry(form, form.enquiry),
    check: (form) => (['mobileNumber', 'whatsappNumber', 'email', 'machineInterest'].some((k) => hasValue(form[k])) || form.contactPerson.trim() || form.partyName.trim()
        ? {} : { mobileNumber: 'Enter a contact number, name or machine' }),
    extra: (form, change) => (
        <>
            <Field label="Response" htmlFor="we-response">
                <ComboInput id="we-response" maxLength={150} options={RESPONSES} value={form.response} onChange={(response) => change({ response })} />
            </Field>
            <Field label="Noted" htmlFor="we-noted">
                <textarea id="we-noted" className="textarea" rows={2} value={form.noted} onChange={(e) => change({ noted: e.target.value })} />
            </Field>
        </>
    )
};
const newEnquiry = () => ({ ...store, start: { response: '', noted: toSheet(todayIso()) } });

const PAGE_SIZES = [50, 100, 250, 500];

const unique = (values) => [...new Set(values.filter(Boolean))];

export default function WebsiteEnquiries() {
    const tableBoxRef = useFitToScreen(); // the table ends just above the screen bottom, so its scrollbar shows
    const confirm = useConfirm();
    const { user } = useAuth();
    const [searchParams] = useSearchParams();
    const { data, loading, error, reload } = useLoad(async () => {
        const [enquiries, salespersons] = await Promise.all([enquiriesApi.list(), optional(salespersonsApi.list())]);
        return { enquiries, salespersons: salespersons || [] };
    });
    const [query, setQuery] = useState(() => searchParams.get('q') || '');
    useLinkedSearch(setQuery);
    const columnFilter = useColumnFilters();
    const [newestFirst, setNewestFirst] = useState(true);
    const [editing, setEditing] = useState(null); // the form's record, {} = Add New
    const [viewing, setViewing] = useState(null); // enquiry whose details are open (read-only)
    const [showBulk, setShowBulk] = useState(null); // 'excel' or 'word' while the import is open

    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(PAGE_SIZES[0]);
    const listRef = useRef(null);

    const enquiries = data?.enquiries;
    const responses = useMemo(() => unique((enquiries || []).map((e) => e.response.toLowerCase())).sort(), [enquiries]);
    // Rows matching the search box, before the column filters.
    const searched = useMemo(() => {
        const words = query.toLowerCase().split(/\s+/).filter(Boolean);
        return (enquiries || []).filter((e) => {
            const haystack = [e.response, e.date, e.name, e.company, e.nickname, e.machine, e.location, e.address, e.state, e.contactNo, e.whatsapp, e.email, e.website, e.salesperson, e.noted, e.notes].join(' ').toLowerCase();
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

    const openForm = async (enquiry) => {
        try {
            setEditing(toRecord(enquiry, enquiry.filesCount ? await enquiriesApi.files(enquiry.id) : {}));
        } catch (err) {
            showToast(err.message, 'error');
        }
    };
    const closeForm = useCallback(() => setEditing(null), []);
    const formStore = useMemo(() => (editing?.id ? store : newEnquiry()), [editing?.id]);

    const remove = async (enquiry) => {
        const ok = await confirm({
            title: 'Delete this enquiry?',
            message: `The enquiry from ${enquiry.name || enquiry.contactNo || `S.No ${enquiry.sno}`} is removed. This cannot be undone.`,
            confirmLabel: 'Delete enquiry',
            danger: true
        });
        if (!ok) return false;
        try {
            await enquiriesApi.remove(enquiry.id);
            showToast('Enquiry deleted');
            reload({ silent: true });
            return true;
        } catch (err) {
            showToast(err.message, 'error');
            return false;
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
    const addButton = canCreate(user, 'enquiries') && <button type="button" className="btn btn-primary" onClick={() => setEditing({})}><Plus /> Add New</button>;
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
                                        <td data-label="Response" data-empty={!e.response || undefined}>{e.response || '-'}</td>
                                        <td data-label="Date" data-empty={!e.date || undefined} style={{ whiteSpace: 'nowrap' }}>{e.date || '-'}</td>
                                        <td data-label="Name" data-empty={!e.name || undefined}>{e.name || '-'}</td>
                                        <td data-label="Company" data-empty={!e.company || undefined}>{e.company || '-'}</td>
                                        <td data-label="Machines" data-empty={!e.machine || undefined}>{e.machine || '-'}</td>
                                        <td data-label="Location" data-empty={!e.location || undefined}>{e.location || '-'}</td>
                                        <td data-label="Contact No" data-empty={!e.contactNo || undefined}>{e.contactNo ? <ContactLinks value={e.contactNo} /> : '-'}</td>
                                        <td data-label="Email" data-empty={!e.email || undefined} style={{ overflowWrap: 'anywhere' }}>{e.email ? <ContactLinks value={e.email} kind="mail" /> : '-'}</td>
                                        <td data-label="Sales Person" data-empty={!e.salesperson || undefined}>{e.salesperson || '-'}</td>
                                        <td data-label="Noted" data-empty={!e.noted || undefined} style={{ whiteSpace: 'pre-line', overflowWrap: 'break-word' }}>{e.noted || '-'}</td>
                                        <td className="actions">
                                            <div className="row-actions">
                                                <button type="button" className="icon-btn" onClick={() => setViewing(e)} title="View details" aria-label={`View enquiry ${e.sno}`}><Eye /></button>
                                                <RecordShareMenu title={`Website enquiry ${e.sno ? `#${e.sno}` : ''} ${e.name || ''}`.trim()} rows={enquiryDetails(e)} phone={e.contactNo} />
                                                {canEdit(user, 'enquiries', e) && <button type="button" className="icon-btn" onClick={() => openForm(e)} title="Edit" aria-label={`Edit enquiry ${e.sno}`}><Pencil /></button>}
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
                    files={viewing.filesCount ? () => enquiriesApi.files(viewing.id) : {}}
                    onClose={() => setViewing(null)}
                    onEdit={canEdit(user, 'enquiries', viewing) ? () => { openForm(viewing); setViewing(null); } : null}
                    onDelete={canDelete(user, 'enquiries') ? () => { const v = viewing; setViewing(null); remove(v); } : null}
                />
            )}
            {editing && (
                <ClientForm
                    client={editing.id ? editing : null}
                    salespersons={data?.salespersons || []}
                    store={formStore}
                    onClose={closeForm}
                    onSaved={() => reload({ silent: true })}
                    onDelete={canDelete(user, 'enquiries') ? async (record) => { if (await remove(record.enquiry)) closeForm(); } : null}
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
