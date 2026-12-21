import { useCallback, useEffect, useMemo, useState } from 'react';
import { useFitToScreen } from '../../hooks/useFitToScreen';
import DownloadMenu from '../../components/bulk/DownloadMenu';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ChevronLeft, ChevronRight, Cog, Eye, FileDown, FileText, Mail, MessageCircle, Pencil, Phone, PhoneCall, Plus, Printer, Search, Share2, Trash2 } from 'lucide-react';
import { callsApi, quotationsApi, salespersonsApi } from '../../api';
import { quotationText } from '../Quotations/ShareMenu';
import { Avatar, Badge, EmptyState, ErrorState, Loading, useConfirm } from '../../components/ui';
import { optional } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useLoad } from '../../hooks/useLoad';
import { formatCompactCurrency, formatCurrency, formatDate, mailtoUrl, showToast, splitList, todayIso, whatsappUrl } from '../../utils/helpers';
import { canBulkUpload, canCreate, canDelete, canEdit, canView } from '../../utils/roleCheck';
import { ContactLinks, ImageThumbs, VisitList, contactColumnGuesser, sortVisits } from '../../components/contact/ContactInputs';
import BulkUploadModal from '../../components/bulk/BulkUploadModal';
import ImportButtons from '../../components/bulk/ImportButtons';
import ExportButton from '../../components/bulk/ExportButton';
import { distinctValues, filterRows } from '../../components/filters/columnFilters';
import { FilterChips, FilterHead } from '../../components/filters/FilterHead';
import { FindReplaceButton } from '../../components/filters/FindReplace';
import { valueReplacer } from '../../components/filters/valueReplacer';
import { useColumnFilters } from '../../components/filters/useColumnFilters';
import { printTableReport } from '../../utils/printHtml';
import { csvBlob } from '../../utils/spreadsheet';
import ClientForm from './ClientForm';
import ClientShareMenu from './ClientShareMenu';
import ClientView from './ClientView';

// One salesperson's work in one place: every client they called (with the machine the client wants,
// machine number and contact details) and every quotation they made. Calls are matched on "Handled By"
// (full name or nickname); quotations on the salesperson name saved with the quotation.

const PAGE_SIZE = 50;
const ALL_CLIENTS = 5000; // a salesperson's clients are loaded at once, so search and filters see all of them
const lower = (v) => String(v || '').trim().toLowerCase();
const fileCount = (list) => (Array.isArray(list) && list.length ? `${list.length} file${list.length === 1 ? '' : 's'}` : '');

// Client table columns. Each has an Excel-style filter working on the text in `key` (see toRow below).
const CLIENT_COLUMNS = [
    { key: 'partyName', label: 'Client (Party)', minWidth: 190 },
    { key: 'machineInterest', label: 'Machines Wanted', minWidth: 170 },
    { key: 'visitedBy', label: 'Visited By', minWidth: 140 },
    { key: 'machineNumber', label: 'Machine Number', minWidth: 150 },
    { key: 'sirFiles', label: 'By Sir Price Details', minWidth: 190 },
    { key: 'priceFiles', label: 'Price Images', minWidth: 160 },
    { key: 'requirement', label: 'Requirement', minWidth: 150 },
    { key: 'contactPerson', label: 'Client Name', minWidth: 140 },
    { key: 'mobileNumber', label: 'Mobile', minWidth: 140 },
    { key: 'whatsappNumber', label: 'WhatsApp', minWidth: 140 },
    { key: 'email', label: 'Email', minWidth: 170 },
    { key: 'website', label: 'Website', minWidth: 150 },
    { key: 'place', label: 'Address', minWidth: 170 },
    { key: 'callDateText', label: 'Call Date', minWidth: 130 },
    { key: 'visitsText', label: 'Party Visits', minWidth: 150 },
    { key: 'notes', label: 'Notes', minWidth: 170 }
];
const clientLabel = (key) => CLIENT_COLUMNS.find((c) => c.key === key)?.label || key;
// Columns Find & Replace may change: the stored text ones (not counts, files or joined address/dates).
const REPLACE_COLUMNS = CLIENT_COLUMNS.filter((c) => !['sirFiles', 'priceFiles', 'place', 'callDateText', 'visitsText'].includes(c.key));

// Download CSV / Export / Print / Share columns.
const OUT_COLUMNS = [
    { key: 'partyName', label: 'Client (Party)' }, { key: 'contactPerson', label: 'Client Name' },
    { key: 'mobileNumber', label: 'Mobile' }, { key: 'whatsappNumber', label: 'WhatsApp' }, { key: 'email', label: 'Email' },
    { key: 'website', label: 'Website' }, { key: 'machineInterest', label: 'Machines Wanted' }, { key: 'visitedBy', label: 'Visited By' },
    { key: 'machineNumber', label: 'Machine Number' }, { key: 'requirement', label: 'Requirement' }, { key: 'place', label: 'Address' },
    { key: 'callDateText', label: 'Call Date' }, { key: 'visitDatesText', label: 'Party Visit Dates' }, { key: 'visitCount', label: 'Visits', type: 'number' },
    { key: 'sirFiles', label: 'By Sir Price Details' }, { key: 'priceFiles', label: 'Price Images' }, { key: 'notes', label: 'Notes' }
];

// Import Excel: the columns a client sheet may have (any layout; numbers / emails are found by what they hold).
const IMPORT_COLUMNS = [
    { key: 'partyName', label: 'Client (Party)', required: true, aliases: ['Party Name', 'Party', 'Company', 'Company Name', 'Client', 'Firm'], example: 'Sharma Packaging' },
    { key: 'contactPerson', label: 'Client Name', aliases: ['Contact Person', 'Contact', 'Person', 'Name'], example: 'Rakesh Sharma' },
    { key: 'mobileNumber', label: 'Mobile', aliases: ['Mobile Number', 'Phone', 'Number', 'Contact No', 'Mobile No'], example: '9810045612' },
    { key: 'whatsappNumber', label: 'WhatsApp', aliases: ['WhatsApp Number', 'Whatsapp No'], example: '9810045612' },
    { key: 'email', label: 'Email', aliases: ['Email ID', 'Mail', 'E-mail'], example: 'rakesh@example.com' },
    { key: 'website', label: 'Website', aliases: ['Web', 'Site', 'URL'], example: 'www.example.com' },
    { key: 'machineInterest', label: 'Machines Wanted', aliases: ['Machine', 'Machines', 'Machine Interest', 'Product'], example: 'Rotogravure Printing Machine' },
    { key: 'visitedBy', label: 'Visited By', aliases: ['Visit By'], example: 'Azadvinder Singh' },
    { key: 'machineNumber', label: 'Machine Number', aliases: ['Machine No', 'Model'], example: '' },
    { key: 'requirement', label: 'Requirement', aliases: ['Client Requirement'], example: '' },
    { key: 'city', label: 'City', example: 'Ghaziabad' },
    { key: 'state', label: 'State', example: 'Uttar Pradesh' },
    { key: 'address', label: 'Address', example: '' },
    { key: 'callDate', label: 'Call Date', aliases: ['Date'], example: todayIso() },
    { key: 'visitDate', label: 'Party Visit Dates', aliases: ['Visit Date', 'Visit Dates', 'Party Visit Date'], example: todayIso() },
    { key: 'notes', label: 'Notes', aliases: ['Remarks', 'Remark', 'Comments'], example: '' }
];
const IMPORT_READ_OPTIONS = { guess: contactColumnGuesser('mobileNumber', 'email'), fillRequired: true, otherKey: 'notes' };

// 16/12/2026, 16-12-2026 or an Excel day number -> 2026-12-16 (anything else is left as typed).
const toIso = (value) => {
    const v = String(value ?? '').trim();
    if (!v) return '';
    if (/^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10);
    const dmy = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(v);
    if (dmy) { const y = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3]; return `${y}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`; }
    if (/^\d{5}$/.test(v)) return new Date(Date.UTC(1899, 11, 30) + Number(v) * 86400000).toISOString().slice(0, 10);
    return v;
};

// Adds the text shown / filtered for each column.
const toRow = (c) => {
    const visits = sortVisits(c.visitDate);
    return {
        ...c,
        place: [c.address, c.city, c.state].filter(Boolean).join(', '),
        callDateText: c.callDate ? formatDate(c.callDate) : '',
        visitCount: visits.length,
        visitsText: visits.length ? `${visits.length} visit${visits.length === 1 ? '' : 's'}` : '',
        visitDatesText: visits.map((d) => formatDate(d)).join(', '),
        sirFiles: fileCount(c.sirImages),
        priceFiles: fileCount(c.priceImages)
    };
};

export default function SalespersonDetail() {
    // The sheet ends just above the screen bottom (leaving room for the pager), so its scrollbar shows.
    const sheetRef = useFitToScreen({ gap: 64 });
    const { user } = useAuth();
    const { id } = useParams();
    const { data, loading, error, reload } = useLoad(async () => {
        const [person, quotations] = await Promise.all([salespersonsApi.get(id), optional(quotationsApi.list())]);
        return { person, quotations };
    });

    const [tab, setTab] = useState('clients');
    const [searchText, setSearchText] = useState('');
    const [page, setPage] = useState(1);
    const [calls, setCalls] = useState({ items: [], total: 0 });
    const [showImport, setShowImport] = useState(null); // 'excel' or 'word' while the import is open
    const columnFilter = useColumnFilters(() => setPage(1));
    const { filters } = columnFilter;
    const [callsLoading, setCallsLoading] = useState(true);
    const [callsError, setCallsError] = useState('');
    const [refreshKey, setRefreshKey] = useState(0); // bumped after add / edit / delete to reload the list
    const [formClient, setFormClient] = useState(null); // null = closed, {} = add, call = edit
    const confirm = useConfirm();
    const closeForm = useCallback(() => setFormClient(null), []);
    const [viewClient, setViewClient] = useState(null); // client whose details are open (read-only)
    const closeView = useCallback(() => setViewClient(null), []);

    // All of this salesperson's clients; search, filters and pages work on them in the browser.
    useEffect(() => {
        let cancelled = false;
        setCallsLoading(true);
        optional(callsApi.query({ salesperson: id, page: 1, pageSize: ALL_CLIENTS }), { items: [], total: 0 })
            .then((res) => { if (!cancelled) { setCalls(res); setCallsError(''); } })
            .catch((err) => { if (!cancelled) setCallsError(err.message); })
            .finally(() => { if (!cancelled) setCallsLoading(false); });
        return () => { cancelled = true; };
    }, [id, refreshKey]);

    const person = data?.person;
    const quotations = useMemo(() => {
        if (!person) return [];
        const names = [lower(person.fullName), lower(person.nickname)].filter(Boolean);
        return (data.quotations || [])
            .filter((q) => names.includes(lower(q.salespersonName)))
            .sort((a, b) => String(b.quotationDate).localeCompare(String(a.quotationDate)));
    }, [data, person]);

    const clientRows = useMemo(() => calls.items.map(toRow), [calls.items]);
    const searched = useMemo(() => {
        const words = searchText.toLowerCase().split(/\s+/).filter(Boolean);
        if (words.length === 0) return clientRows;
        return clientRows.filter((c) => {
            const haystack = [c.partyName, c.nickname, c.contactPerson, c.mobileNumber, c.whatsappNumber, c.email, c.website, c.machineInterest,
                c.visitedBy, c.machineNumber, c.requirement, c.place, c.callDateText, c.visitDatesText, c.notes].join(' ').toLowerCase();
            return words.every((w) => haystack.includes(w));
        });
    }, [clientRows, searchText]);
    const loadValues = useCallback(async (column, term) => distinctValues(filterRows(searched, filters, column), column, term), [searched, filters]);
    const visibleClients = useMemo(() => filterRows(searched, filters), [searched, filters]);

    const quoteValue = quotations.reduce((sum, q) => sum + (Number(q.totalAmount) || 0), 0);
    const accepted = quotations.filter((q) => q.status === 'Accepted').length;

    if (error) return <ErrorState message={error} onRetry={reload} />;
    if (loading || !person) return <Loading label="Loading salesperson..." />;

    const shownTotal = visibleClients.length;
    const pageCount = Math.max(1, Math.ceil(shownTotal / PAGE_SIZE));
    const currentPage = Math.min(page, pageCount);
    const firstRow = (currentPage - 1) * PAGE_SIZE;
    const pageRows = visibleClients.slice(firstRow, firstRow + PAGE_SIZE);
    const filtering = Boolean(searchText.trim() || columnFilter.activeCount);
    const clearAll = () => { setSearchText(''); columnFilter.clear(); setPage(1); };

    // Download CSV, Export, Print and Share use the clients shown (search and filters apply).
    const outHeaders = OUT_COLUMNS.map((c) => c.label);
    const outRows = () => visibleClients.map((c) => OUT_COLUMNS.map((col) => c[col.key] ?? ''));
    const fileBase = `${person.fullName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-clients`;
    const csvName = `${fileBase}-${todayIso()}.csv`;
    const noneShown = shownTotal === 0;
    const printClients = () => printTableReport({ title: `${person.fullName}: clients`, subtitle: `${shownTotal.toLocaleString('en-IN')} clients.`, headers: outHeaders, rows: outRows(), landscape: true });
    const shareClients = async () => {
        const file = new File([csvBlob(outHeaders, outRows())], csvName, { type: 'text/csv' });
        try {
            if (navigator.canShare?.({ files: [file] })) {
                await navigator.share({ title: `${person.fullName}: clients`, files: [file] });
            } else {
                await navigator.clipboard.writeText([outHeaders, ...outRows()].map((row) => row.join('\t')).join('\n'));
                showToast(`Copied ${shownTotal} clients. Paste them in Excel, WhatsApp or email.`);
            }
        } catch (err) {
            if (err.name !== 'AbortError') showToast('Could not share. Use Download instead.', 'error');
        }
    };
    const importClients = async (records) => {
        const rows = records.map((r) => ({
            ...r,
            callDate: toIso(r.callDate) || todayIso(),
            visitDate: sortVisits(splitList(r.visitDate).map(toIso).filter(Boolean).join(', ')).join(', '),
            handledBy: person.fullName, callType: 'Sales', status: 'completed'
        }));
        return callsApi.importRows(rows, 1);
    };
    const addClient = () => setFormClient({});
    const removeClient = async (c) => {
        const ok = await confirm({ title: `Delete ${c.partyName}?`, message: 'This client call is removed from Calling Data too. This cannot be undone.', confirmLabel: 'Delete client', danger: true });
        if (!ok) return false;
        try {
            await callsApi.remove(c.id);
            showToast('Client deleted');
            setRefreshKey((k) => k + 1);
            return true;
        } catch (err) {
            showToast(err.message, 'error');
            return false;
        }
    };

    return (
        <div className="sp-detail">
            <Link to="/salespersons" className="sp-back"><ArrowLeft size={16} /> All salespersons</Link>

            <section className="card sp-hero">
                <div className="sp-hero-main">
                    <Avatar name={person.fullName} size="xl" src={person.photo} />
                    <div style={{ minWidth: 0 }}>
                        <h1>{person.fullName}</h1>
                        <div className="sp-hero-sub">
                            {person.nickname && <span>“{person.nickname}”</span>}
                            {[person.department, person.employeeId && `Employee ID: ${person.employeeId}`].filter(Boolean).join(' · ')}
                        </div>
                        <div className="sp-hero-contacts">
                            {splitList(person.mobile).map((n) => <a key={`m${n}`} href={`tel:${n}`}><Phone size={15} /> {n}</a>)}
                            {splitList(person.whatsapp).map((n) => <a key={`w${n}`} href={whatsappUrl(n)} target="_blank" rel="noreferrer"><MessageCircle size={15} /> {n}</a>)}
                            {splitList(person.email).map((e) => <a key={`e${e}`} href={`mailto:${e}`}><Mail size={15} /> {e}</a>)}
                        </div>
                    </div>
                </div>
                {canCreate(user, 'calls') && <button type="button" className="btn btn-primary" onClick={addClient}><Plus /> Add client</button>}
            </section>

            <div className="sp-stats">
                <div className="sp-stat tone-c"><PhoneCall /><div><b>{calls.total.toLocaleString('en-IN')}</b><span>Clients called</span></div></div>
                <div className="sp-stat tone-m"><FileText /><div><b>{quotations.length}</b><span>Quotations</span></div></div>
                <div className="sp-stat tone-y"><Cog /><div><b>{formatCompactCurrency(quoteValue)}</b><span>Quoted value</span></div></div>
                <div className="sp-stat tone-g"><FileText /><div><b>{accepted}</b><span>Accepted</span></div></div>
            </div>

            <div className="sp-tabs" role="tablist">
                <button type="button" role="tab" aria-selected={tab === 'clients'} className={tab === 'clients' ? 'active' : ''} onClick={() => setTab('clients')}>
                    Clients &amp; machines <span>{calls.total.toLocaleString('en-IN')}</span>
                </button>
                <button type="button" role="tab" aria-selected={tab === 'quotations'} className={tab === 'quotations' ? 'active' : ''} onClick={() => setTab('quotations')}>
                    Quotations <span>{quotations.length}</span>
                </button>
            </div>

            {tab === 'clients' ? (
                <>
                    <div className="sp-client-actions">
                        {canCreate(user, 'calls') && canBulkUpload(user, 'calls') && <ImportButtons onPick={setShowImport} />}
                        {canCreate(user, 'calls') && <button type="button" className="btn btn-primary" onClick={addClient}><Plus /> Add New</button>}
                        <DownloadMenu base={csvName.replace(/\.csv$/, '')} title={`${person.fullName} — Clients`} headers={outHeaders} getRows={outRows} disabled={noneShown} />
                        <FindReplaceButton rows={visibleClients} columns={REPLACE_COLUMNS} canEdit={(c) => canEdit(user, 'calls', c)} save={(c, patch) => callsApi.update({ id: c.id, ...patch })} onDone={() => setRefreshKey((k) => k + 1)} />
                        <ExportButton filename={fileBase} count={shownTotal} getSheets={() => [{ name: 'Clients', columns: OUT_COLUMNS, records: visibleClients }]} />
                        <button type="button" className="btn" onClick={printClients} disabled={noneShown}><Printer /> Print</button>
                        <button type="button" className="btn" onClick={shareClients} disabled={noneShown}><Share2 /> Share</button>
                    </div>
                    <div className="toolbar">
                        <div className="search-field grow">
                            <Search aria-hidden="true" />
                            <input
                                className="input"
                                type="search"
                                placeholder="Search client, name, mobile, machine, city, visited by…"
                                value={searchText}
                                onChange={(e) => { setSearchText(e.target.value); setPage(1); }}
                                aria-label="Search this salesperson's clients"
                            />
                        </div>
                        {filtering && <button type="button" className="btn btn-ghost btn-sm" onClick={clearAll}>Clear filters</button>}
                    </div>
                    <FilterChips filter={columnFilter} labelOf={clientLabel} searchText={searchText} onClearSearch={() => setSearchText('')} />
                    {callsError && <ErrorState message={`Could not load clients: ${callsError}`} />}
                    {!callsLoading && calls.total === 0 ? (
                        <div className="card">
                            <EmptyState
                                icon={PhoneCall}
                                title="No clients yet"
                                action={canCreate(user, 'calls') && <button type="button" className="btn btn-primary" onClick={addClient}><Plus /> Add client</button>}
                            >
                                {!canView(user, 'calls') ? 'Your role cannot see these clients.' : `Clients added for ${person.fullName} show here.`}
                            </EmptyState>
                        </div>
                    ) : (
                        <>
                            <div ref={sheetRef} className={`sheet-wrap ${callsLoading ? 'is-loading' : ''}`}>
                                <table className="sheet">
                                    <FilterHead
                                        columns={CLIENT_COLUMNS}
                                        replacer={valueReplacer({ rowsFor: (column) => filterRows(searched, filters, column), columns: REPLACE_COLUMNS, canEdit: (c) => canEdit(user, 'calls', c), save: (c, patch) => callsApi.update({ id: c.id, ...patch }), onDone: () => setRefreshKey((k) => k + 1) })}
                                        filter={columnFilter}
                                        loadValues={loadValues}
                                        before={[<th key="sno" className="sheet-sno">S.No</th>]}
                                        after={[<th key="actions" className="sheet-actions">Actions</th>]}
                                    />
                                    <tbody>
                                        {pageRows.length === 0 && (
                                            <tr>
                                                <td colSpan={CLIENT_COLUMNS.length + 2} style={{ textAlign: 'center', padding: '32px 12px' }} className="muted">
                                                    No client matches. <button type="button" className="btn btn-ghost btn-sm" onClick={clearAll}>Clear filters</button>
                                                </td>
                                            </tr>
                                        )}
                                        {pageRows.map((c, i) => (
                                            <tr key={c.id}>
                                                <td className="sheet-sno">{firstRow + i + 1}</td>
                                                <td className="sheet-strong">{c.partyName}{c.nickname && <div className="cell-sub">{c.nickname}</div>}</td>
                                                <td>{c.machineInterest || '—'}</td>
                                                <td>{c.visitedBy || '—'}</td>
                                                <td className="sheet-num">{c.machineNumber || '—'}</td>
                                                <td>{c.sirFiles ? <ImageThumbs images={c.sirImages} size={60} max={3} /> : '—'}</td>
                                                <td>{c.priceFiles ? <ImageThumbs images={c.priceImages} size={60} max={3} /> : '—'}</td>
                                                <td className="sheet-notes" title={c.requirement}>{c.requirement || '—'}</td>
                                                <td>{c.contactPerson || '—'}</td>
                                                <td className="sheet-num"><ContactLinks value={c.mobileNumber} /></td>
                                                <td className="sheet-num"><ContactLinks value={c.whatsappNumber} kind="wa" /></td>
                                                <td><ContactLinks value={c.email} kind="mail" /></td>
                                                <td><ContactLinks value={c.website} kind="web" /></td>
                                                <td className="sheet-notes" title={c.place}>{c.place || '—'}</td>
                                                <td className="sheet-num">{c.callDateText || '—'}</td>
                                                <td><VisitList value={c.visitDate} formatDate={formatDate} /></td>
                                                <td className="sheet-notes" title={c.notes}>{c.notes || '—'}</td>
                                                <td className="sheet-actions">
                                                    <button type="button" className="icon-btn sm" onClick={() => setViewClient(c)} title="View details" aria-label={`View ${c.partyName}`}><Eye size={16} /></button>
                                                    <ClientShareMenu client={c} salesperson={person} quotations={data.quotations || []} />
                                                    {canEdit(user, 'calls', c) && <button type="button" className="icon-btn sm" onClick={() => setFormClient(c)} title="Edit" aria-label={`Edit ${c.partyName}`}><Pencil size={16} /></button>}
                                                    {canDelete(user, 'calls') && <button type="button" className="icon-btn sm danger" onClick={() => removeClient(c)} title="Delete" aria-label={`Delete ${c.partyName}`}><Trash2 size={16} /></button>}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                            <div className="sheet-pager">
                                <span>{filtering ? 'Matching' : 'Showing'} <b>{shownTotal ? `${firstRow + 1}–${Math.min(firstRow + PAGE_SIZE, shownTotal)}` : 0}</b> of <b>{shownTotal.toLocaleString('en-IN')}</b>{filtering && ` (out of ${calls.total.toLocaleString('en-IN')})`}</span>
                                {shownTotal > PAGE_SIZE && (
                                    <div className="sheet-pager-nav">
                                        <button type="button" className="btn" onClick={() => setPage(currentPage - 1)} disabled={currentPage <= 1} aria-label="Previous page"><ChevronLeft size={16} /></button>
                                        <span>Page {currentPage} of {pageCount}</span>
                                        <button type="button" className="btn" onClick={() => setPage(currentPage + 1)} disabled={currentPage >= pageCount} aria-label="Next page"><ChevronRight size={16} /></button>
                                    </div>
                                )}
                            </div>
                        </>
                    )}
                </>
            ) : quotations.length === 0 ? (
                <div className="card">
                    <EmptyState icon={FileText} title="No quotations yet" action={canCreate(user, 'quotations') && <Link to="/quotations" className="btn btn-primary"><Plus /> Make a quotation</Link>}>
                        Quotations show here when their salesperson is {person.fullName}.
                    </EmptyState>
                </div>
            ) : (
                <div className="sheet-wrap">
                    <table className="sheet">
                        <thead>
                            <tr>
                                <th className="sheet-sno">S.No</th>
                                <th className="sheet-strong">Quotation No.</th>
                                <th>Date</th>
                                <th>Company</th>
                                <th>Contact</th>
                                <th>Mobile</th>
                                <th>Address</th>
                                <th className="sheet-right">Amount</th>
                                <th>Status</th>
                                <th className="sheet-actions">Send</th>
                            </tr>
                        </thead>
                        <tbody>
                            {quotations.map((q, i) => (
                                <tr key={q.id}>
                                    <td className="sheet-sno">{i + 1}</td>
                                    <td className="sheet-strong"><Link to={`/quotations?edit=${q.id}`}>{q.quotationNumber}</Link></td>
                                    <td className="sheet-num">{q.quotationDate ? formatDate(q.quotationDate) : '—'}</td>
                                    <td>{q.companyName || '—'}</td>
                                    <td>{q.partyName || '—'}</td>
                                    <td className="sheet-num"><ContactLinks value={q.mobile} /></td>
                                    <td className="sheet-notes" title={q.address}>{q.address || '—'}</td>
                                    <td className="sheet-num sheet-right">{formatCurrency(q.totalAmount)}</td>
                                    <td><Badge>{q.status || 'Draft'}</Badge></td>
                                    <td className="sheet-actions">
                                        {q.mobile && (
                                            <a className="icon-btn sm share" href={whatsappUrl(splitList(q.mobile)[0], quotationText(q))} target="_blank" rel="noreferrer" title={`Send on WhatsApp to ${q.mobile}`} aria-label={`Send ${q.quotationNumber} on WhatsApp`}>
                                                <MessageCircle size={16} />
                                            </a>
                                        )}
                                        <a className="icon-btn sm" href={mailtoUrl('', `Quotation ${q.quotationNumber} - Mohindra Mechanical Works`, quotationText(q))} title="Send by email" aria-label={`Email ${q.quotationNumber}`}>
                                            <Mail size={16} />
                                        </a>
                                        <Link className="icon-btn sm" to={`/quotations?pdf=${q.id}`} title="Download PDF" aria-label={`PDF of ${q.quotationNumber}`}>
                                            <FileDown size={16} />
                                        </Link>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}

            {showImport && (
                <BulkUploadModal
                    kind={showImport}
                    title={`Bulk upload clients for ${person.fullName}`}
                    columns={IMPORT_COLUMNS}
                    hint={`Every row is saved as ${person.fullName}'s client. Any layout: columns are matched by their headings or by what they hold (numbers, emails); anything else goes into Notes.`}
                    readOptions={IMPORT_READ_OPTIONS}
                    onUpload={importClients}
                    onDone={() => setRefreshKey((k) => k + 1)}
                    onClose={() => setShowImport(null)}
                />
            )}

            {viewClient && (
                <ClientView
                    client={viewClient}
                    onClose={closeView}
                    onEdit={canEdit(user, 'calls', viewClient) ? () => { setViewClient(null); setFormClient(viewClient); } : null}
                    onDelete={canDelete(user, 'calls') ? async () => { if (await removeClient(viewClient)) setViewClient(null); } : null}
                />
            )}
            {formClient && (
                <ClientForm
                    client={formClient.id ? formClient : null}
                    salesperson={person}
                    onClose={closeForm}
                    onSaved={(opts) => { if (!opts?.keepOpen) setFormClient(null); setTab('clients'); setRefreshKey((k) => k + 1); }}
                    onDelete={canDelete(user, 'calls') ? async (c) => { if (await removeClient(c)) setFormClient(null); } : null}
                />
            )}
        </div>
    );
}
