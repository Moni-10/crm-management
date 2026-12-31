import { useCallback, useEffect, useMemo, useState } from 'react';
import { ContactLinks } from '../../components/contact/ContactInputs';
import RecordView from '../../components/record/RecordView';
import RecordShareMenu from '../../components/record/RecordShareMenu';
import { useFitToScreen } from '../../hooks/useFitToScreen';
import DownloadMenu from '../../components/bulk/DownloadMenu';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowDown, ArrowUp, Building2, Eye, FileSpreadsheet, Pencil, Plus, Printer, Search, Share2, Trash2 } from 'lucide-react';
import { callsApi, importedDataApi, partiesApi, salespersonsApi } from '../../api';
import BulkUploadModal from '../../components/bulk/BulkUploadModal';
import ImportButtons from '../../components/bulk/ImportButtons';
import ExportButton from '../../components/bulk/ExportButton';
import { Badge, EmptyState, ErrorState, Loading, PageHeader, useConfirm } from '../../components/ui';
import { distinctValues, filterRows } from '../../components/filters/columnFilters';
import { FilterChips, FilterHead } from '../../components/filters/FilterHead';
import { FindReplaceButton } from '../../components/filters/FindReplace';
import { valueReplacer } from '../../components/filters/valueReplacer';
import { useColumnFilters } from '../../components/filters/useColumnFilters';
import { PARTY_COLUMNS } from '../../config/columns';
import { useLoad } from '../../hooks/useLoad';
import { optional } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { showToast, splitList, todayIso } from '../../utils/helpers';
import { printTableReport } from '../../utils/printHtml';
import { csvBlob } from '../../utils/spreadsheet';
import { canBulkUpload, canCreate, canDelete, canEdit, canView } from '../../utils/roleCheck';
import { cellValue, columnLabel, visibleColumns } from '../ImportedData/columns';
import PartyForm, { PARTY_READ_OPTIONS, preparePartyRows } from './PartyForm';
import ClientForm from '../Salespersons/ClientForm';

// Columns used by Download CSV, Print and Share.
const LIST_COLUMNS = [
    ['S.No', (p) => p.sno],
    ['Type', (p) => p.source],
    ['Client Name', (p) => p.partyName],
    ['Company', (p) => p.companyName],
    ['Mobile', (p) => p.primaryMobile],
    ['Email', (p) => p.email],
    ['Salesperson', (p) => p.salespersonName],
    ['City', (p) => p.city],
    ['State', (p) => p.state],
    ['Status', (p) => p.partyStatus],
    ['Machines', (p) => p.machines.map((m) => m.name).join(', ')]
];
const EXCEL_PREVIEW = 50; // Excel-data rows shown under the parties while searching

const SORTS = {
    createdAt: (p) => p.createdAt || '',
    partyName: (p) => (p.partyName || '').toLowerCase(),
    companyName: (p) => p.companyName.toLowerCase(),
    salespersonName: (p) => (p.salespersonName || '').toLowerCase(),
    city: (p) => (p.city || '').toLowerCase(),
    partyStatus: (p) => p.partyStatus,
    machineCount: (p) => p.machineCount,
    source: (p) => p.source
};

// Table columns, each with an Excel-style filter (keys are fields of the rows below).
const TABLE_COLUMNS = [
    { key: 'sno', label: 'S.No', minWidth: 80, sortable: false },
    { key: 'partyName', label: 'Client Name', minWidth: 160 },
    { key: 'companyName', label: 'Company', minWidth: 180 },
    { key: 'primaryMobile', label: 'Mobile', minWidth: 130, sortable: false },
    { key: 'email', label: 'Email', minWidth: 190, sortable: false },
    { key: 'salespersonName', label: 'Salesperson', minWidth: 140 },
    { key: 'city', label: 'City', minWidth: 120 },
    { key: 'partyStatus', label: 'Status', minWidth: 120 },
    { key: 'machineCount', label: 'Machines', minWidth: 110 },
    { key: 'source', label: 'Type', minWidth: 150 }
];
const SALESPERSON_CLIENT = 'Salesperson client';

// Every detail of a row, for the View sheet and the Share message.
const partyDetails = (p) => [
    { label: 'Client Name', value: p.partyName },
    { label: 'Company', value: p.companyName },
    { label: 'Nick name', value: p.partyNickname },
    { label: 'Mobile', value: p.primaryMobile, kind: 'tel' },
    { label: 'Alternative mobile', value: p.alternativeMobile, kind: 'tel' },
    { label: 'WhatsApp', value: p.whatsappNumber, kind: 'wa' },
    { label: 'Email', value: p.email, kind: 'mail' },
    { label: 'Salesperson', value: p.salespersonName },
    { label: 'Address', value: p.fullAddress || p.address },
    { label: 'City', value: p.city },
    { label: 'State', value: p.state },
    { label: 'Status', value: p.partyStatus },
    { label: 'Machines', value: (p.machines || []).map((m) => m.name).filter(Boolean).join(', ') },
    { label: 'Type', value: p.source },
    { label: 'Remarks', value: p.remarks }
];
const lower = (v) => String(v || '').trim().toLowerCase();

// A salesperson's client (saved from the salesperson's page) shown as a row of this list.
const clientToRow = (c, person) => {
    const machines = splitList(c.machineInterest).map((name) => ({ name }));
    return {
        id: `client-${c.id}`, clientId: c.id, call: c, salespersonId: person.id, kind: 'client', source: SALESPERSON_CLIENT, createdAt: c.createdAt,
        companyName: c.partyName || '', partyName: c.contactPerson || '', partyNickname: c.nickname || '',
        primaryMobile: splitList(c.mobileNumber)[0] || '', alternativeMobile: splitList(c.mobileNumber).slice(1).join(', '),
        whatsappNumber: c.whatsappNumber || '', email: c.email || '', city: c.city || '', state: c.state || '', address: c.address || '',
        salespersonName: person.fullName, partyStatus: SALESPERSON_CLIENT, remarks: c.notes || '',
        machines, machineCount: machines.length
    };
};
const labelOf = (key) => TABLE_COLUMNS.find((c) => c.key === key)?.label || key;

// Columns Find & Replace may change. A salesperson client is saved as a call, so its fields are renamed.
const REPLACE_COLUMNS = [
    { key: 'partyName', label: 'Client Name' },
    { key: 'companyName', label: 'Company' },
    { key: 'primaryMobile', label: 'Mobile' },
    { key: 'email', label: 'Email' },
    { key: 'city', label: 'City' },
    { key: 'partyStatus', label: 'Status', when: (p) => p.kind === 'party' }
];
async function saveReplaced(p, patch) {
    if (p.kind === 'party') return partiesApi.update({ id: p.id, ...patch });
    const body = { id: p.clientId };
    if ('companyName' in patch) body.partyName = patch.companyName;
    if ('partyName' in patch) body.contactPerson = patch.partyName;
    if ('city' in patch) body.city = patch.city;
    if ('email' in patch) body.email = patch.email;
    if ('primaryMobile' in patch) body.mobileNumber = [patch.primaryMobile, ...splitList(p.call.mobileNumber).slice(1)].filter(Boolean).join(', ');
    return callsApi.update(body);
}

export default function Parties() {
    const tableBoxRef = useFitToScreen(); // the table ends just above the screen bottom, so its scrollbar shows
    const navigate = useNavigate();
    const confirm = useConfirm();
    const { user } = useAuth();
    const [searchParams, setSearchParams] = useSearchParams();

    const { data, loading, error, reload } = useLoad(async () => {
        const [parties, salespersons, calls] = await Promise.all([
            partiesApi.list(), optional(salespersonsApi.list()), optional(callsApi.query({ page: 1, pageSize: 5000 }), { items: [] })
        ]);
        return { parties, salespersons, calls: calls.items || [] };
    });

    const [query, setQuery] = useState('');
    const columnFilter = useColumnFilters();
    const { filters } = columnFilter;
    const [sort, setSort] = useState({ key: 'createdAt', dir: 'desc' }); // what was added last stands first
    // false = closed, true = add, object = edit
    const [formParty, setFormParty] = useState(false);
    const [viewing, setViewing] = useState(null); // row whose details are open (read-only)
    const [showBulk, setShowBulk] = useState(null); // 'excel' or 'word' while the import is open
    // Add New / a salesperson client's edit: the same form as on a salesperson's page. null = closed, {} = add.
    const [formClient, setFormClient] = useState(searchParams.get('add') === '1' && canCreate(user, 'calls') ? {} : null);

    const salespersons = data?.salespersons || [];
    // Parties, then every salesperson's clients (matched on "Handled By": full name or nickname).
    const parties = useMemo(() => {
        if (!data) return undefined;
        const own = data.parties.map((p) => ({ ...p, machineCount: p.machines.length, source: 'Party', kind: 'party' }));
        const byName = new Map();
        for (const sp of data.salespersons || []) [sp.fullName, sp.nickname].filter(Boolean).forEach((n) => byName.set(lower(n), sp));
        const clients = (data.calls || []).map((c) => byName.get(lower(c.handledBy)) && clientToRow(c, byName.get(lower(c.handledBy)))).filter(Boolean);
        return [...own, ...clients];
    }, [data]);
    const partyCount = parties ? parties.filter((p) => p.kind === 'party').length : 0;
    const clientCount = parties ? parties.length - partyCount : 0;
    // Each salesperson with how many parties + clients they have, for the quick buttons.
    const perSalesperson = useMemo(() => {
        const counts = new Map();
        for (const p of parties || []) if (p.salespersonName) counts.set(p.salespersonName, (counts.get(p.salespersonName) || 0) + 1);
        return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    }, [parties]);

    // A link such as /parties?salesperson=<id> (from Salespersons) opens with that salesperson's filter ticked.
    const linkedSalesperson = searchParams.get('salesperson');
    const { setFilter } = columnFilter;
    useEffect(() => {
        const person = linkedSalesperson && data?.salespersons?.find((s) => s.id === linkedSalesperson);
        if (person) setFilter('salespersonName', { values: [person.fullName] });
    }, [linkedSalesperson, data]); // eslint-disable-line react-hooks/exhaustive-deps

    // Sorted and numbered first, so a party keeps its S.No while searching and the S.No column can be filtered.
    const numbered = useMemo(() => {
        const getter = SORTS[sort.key];
        return [...(parties || [])].sort((a, b) => {
            const x = getter(a); const y = getter(b);
            const result = typeof x === 'number' ? x - y : String(x).localeCompare(String(y));
            return (sort.dir === 'asc' ? result : -result) || a.companyName.localeCompare(b.companyName);
        }).map((p, i) => ({ ...p, sno: i + 1 }));
    }, [parties, sort]);

    // Rows matching the search box, before the column filters.
    const searched = useMemo(() => {
        const words = query.toLowerCase().split(/\s+/).filter(Boolean);
        if (words.length === 0) return numbered;
        return numbered.filter((p) => {
            const haystack = [p.companyName, p.partyName, p.partyNickname, p.primaryMobile, p.alternativeMobile, p.email, p.city, p.state, p.salespersonName,
                ...p.machines.map((m) => m.name)].join(' ').toLowerCase();
            return words.every((w) => haystack.includes(w));
        });
    }, [numbered, query]);
    // Unique values for a column's filter menu (other columns' filters applied).
    const loadValues = useCallback(async (column, search) => distinctValues(filterRows(searched, filters, column), column, search), [searched, filters]);

    const visible = useMemo(() => filterRows(searched, filters), [searched, filters]);

    // While searching, also look in the imported Excel data (e.g. a salesperson name such as "neha" finds her clients).
    const showExcel = canView(user, 'importedData');
    const [excel, setExcel] = useState({ q: '', items: [], total: 0, columns: [], loading: false, error: '' });
    useEffect(() => {
        const q = query.trim();
        if (!showExcel || !q) { setExcel({ q: '', items: [], total: 0, columns: [], loading: false, error: '' }); return undefined; }
        let stale = false;
        setExcel((e) => ({ ...e, loading: true, error: '' }));
        const timer = setTimeout(async () => {
            try {
                const result = await importedDataApi.query({ q, page: 1, pageSize: EXCEL_PREVIEW });
                if (!stale) setExcel({ q, items: result.items, total: result.total, columns: result.columns, loading: false, error: '' });
            } catch (err) {
                if (!stale) setExcel({ q, items: [], total: 0, columns: [], loading: false, error: err.message || 'Could not search Excel data' });
            }
        }, 400);
        return () => { stale = true; clearTimeout(timer); };
    }, [query, showExcel]);
    const excelColumns = visibleColumns(excel.columns, excel.items, () => false);

    // Download, print and share use the parties currently shown, so search and filters apply.
    const headers = LIST_COLUMNS.map(([label]) => label);
    const toRows = () => visible.map((p) => LIST_COLUMNS.map(([, get]) => get(p) ?? ''));
    const csvName = `parties-${todayIso()}.csv`;
    const nothingShown = visible.length === 0;
    const print = () => printTableReport({ title: 'Parties', subtitle: `${visible.length.toLocaleString('en-IN')} parties.`, headers, rows: toRows(), landscape: true });
    const share = async () => {
        const file = new File([csvBlob(headers, toRows())], csvName, { type: 'text/csv' });
        try {
            if (navigator.canShare?.({ files: [file] })) {
                await navigator.share({ title: 'Parties', files: [file] });
            } else {
                await navigator.clipboard.writeText([headers, ...toRows()].map((row) => row.join('\t')).join('\n'));
                showToast(`Copied ${visible.length} parties. Paste them in Excel, WhatsApp or email.`);
            }
        } catch (err) {
            if (err.name !== 'AbortError') showToast('Could not share. Use Download instead.', 'error');
        }
    };

    const toggleSort = (key) => setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }));
    const closeForm = () => {
        setFormParty(false);
        if (searchParams.get('add')) setSearchParams({}, { replace: true });
    };
    const hasFilters = Boolean(query.trim() || columnFilter.activeCount);
    const clearAll = () => { setQuery(''); columnFilter.clear(); };
    const tableColumns = TABLE_COLUMNS.map((c) => (c.sortable === false ? c : {
        ...c,
        heading: (
            <button type="button" className="sort" onClick={() => toggleSort(c.key)} aria-label={`Sort by ${c.label}`}>
                {c.label}
                {sort.key === c.key && (sort.dir === 'asc' ? <ArrowUp /> : <ArrowDown />)}
            </button>
        )
    }));

    const remove = async (party) => {
        const ok = await confirm({
            title: `Delete ${party.companyName}?`,
            message: 'The party and its machines are removed. Quotations already made for it are kept.',
            confirmLabel: 'Delete party',
            danger: true
        });
        if (!ok) return;
        try {
            await partiesApi.remove(party.id);
            showToast('Party deleted');
            reload({ silent: true });
        } catch (err) {
            showToast(err.message, 'error');
        }
    };

    const removeClient = async (c) => {
        const ok = await confirm({ title: `Delete ${c.partyName}?`, message: `This client of ${c.handledBy} is removed. This cannot be undone.`, confirmLabel: 'Delete', danger: true });
        if (!ok) return false;
        try {
            await callsApi.remove(c.id);
            showToast('Deleted');
            reload({ silent: true });
            return true;
        } catch (err) {
            showToast(err.message, 'error');
            return false;
        }
    };
    const closeClientForm = () => {
        setFormClient(null);
        if (searchParams.get('add')) setSearchParams({}, { replace: true });
    };

    const canEditRow = (p) => (p.kind === 'party' ? canEdit(user, 'parties', p) : canEdit(user, 'calls', p.call));
    const replacer = valueReplacer({ rowsFor: (column) => filterRows(searched, filters, column), columns: REPLACE_COLUMNS, canEdit: canEditRow, save: saveReplaced, onDone: reload });

    if (error) return <ErrorState message={error} onRetry={reload} />;

    return (
        <div>
            <PageHeader title="All Parties" subtitle={parties ? `${partyCount} parties + ${clientCount} salesperson clients` : ''}>
                {canCreate(user, 'parties') && canBulkUpload(user, 'parties') && <ImportButtons onPick={setShowBulk} />}
                {canCreate(user, 'calls') && <button type="button" className="btn btn-primary" onClick={() => setFormClient({})}><Plus /> Add New</button>}
                <FindReplaceButton rows={visible} columns={REPLACE_COLUMNS} canEdit={canEditRow} save={saveReplaced} onDone={reload} />
                <DownloadMenu base={csvName.replace(/\.csv$/, '')} title="Parties" headers={headers} getRows={toRows} disabled={nothingShown} />
                <ExportButton
                    filename="parties"
                    count={visible.length}
                    getSheets={() => [{ name: 'Parties', columns: PARTY_COLUMNS, records: visible }]}
                />
                <button type="button" className="btn" onClick={print} disabled={nothingShown}><Printer /> Print</button>
                <button type="button" className="btn" onClick={share} disabled={nothingShown}><Share2 /> Share</button>
            </PageHeader>

            <div className="toolbar">
                <div className="search-field grow">
                    <Search aria-hidden="true" />
                    <input className="input" placeholder="Search by name, mobile, city, machine or salesperson" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search parties" />
                </div>
                {hasFilters && (
                    <button type="button" className="btn btn-ghost btn-sm" onClick={clearAll}>Clear filters</button>
                )}
            </div>

            {perSalesperson.length > 0 && (
                <div className="sp-quick" role="group" aria-label="Show one salesperson's parties and clients">
                    <span className="muted">Salesperson:</span>
                    {perSalesperson.map(([name, count]) => {
                        const on = filters.salespersonName?.values?.length === 1 && filters.salespersonName.values[0] === name;
                        return (
                            <button key={name} type="button" className={`sp-quick-btn ${on ? 'on' : ''}`} aria-pressed={on}
                                onClick={() => setFilter('salespersonName', on ? null : { values: [name] })}>
                                {name} <b>{count}</b>
                            </button>
                        );
                    })}
                </div>
            )}

            <FilterChips filter={columnFilter} labelOf={labelOf} searchText={query} onClearSearch={() => setQuery('')} />

            <div className="card">
                {loading && !parties ? <Loading label="Loading parties..." /> : parties.length === 0 ? (
                    <EmptyState
                        icon={Building2}
                        title="No parties yet"
                        action={canCreate(user, 'calls') && <button type="button" className="btn btn-primary" onClick={() => setFormClient({})}><Plus /> Add your first party</button>}
                    >
                        Parties are your customers, prospects and dealers.
                    </EmptyState>
                ) : (
                    <div ref={tableBoxRef} className="table-wrap">
                        <table className="table stack party-cards">
                            <FilterHead
                                columns={tableColumns}
                                replacer={replacer}
                                filter={columnFilter}
                                loadValues={loadValues}
                                after={[<th key="actions" className="actions"><span className="sr-only">Actions</span></th>]}
                            />
                            <tbody>
                                {visible.length === 0 && (
                                    <tr>
                                        <td colSpan={TABLE_COLUMNS.length + 1} style={{ textAlign: 'center', padding: '32px 12px' }} className="muted">
                                            No parties match. <button type="button" className="btn btn-ghost btn-sm" onClick={clearAll}>Clear filters</button>
                                        </td>
                                    </tr>
                                )}
                                {visible.map((p) => {
                                    const href = p.kind === 'client' ? `/salespersons/${p.salespersonId}` : `/parties/${p.id}`;
                                    return (
                                    <tr key={p.id} className="link-row" onClick={() => navigate(href)}>
                                        <td data-label="S.No" className="muted">{p.sno}</td>
                                        <td data-label="Client Name" data-empty={!p.partyName || undefined}>{p.partyName || <span className="muted">-</span>}</td>
                                        <td data-label="Company">
                                            <div style={{ textAlign: 'left' }}>
                                                <Link to={href} className="cell-main" onClick={(e) => e.stopPropagation()}>{p.companyName}</Link>
                                            </div>
                                        </td>
                                        <td data-label="Mobile" data-empty={!p.primaryMobile || undefined}>{p.primaryMobile ? <span onClick={(e) => e.stopPropagation()}><ContactLinks value={p.primaryMobile} /></span> : null}</td>
                                        <td data-label="Email" data-empty={!p.email || undefined} style={{ overflowWrap: 'anywhere' }}>{p.email ? <ContactLinks value={p.email} kind="mail" /> : <span className="muted">-</span>}</td>
                                        <td data-label="Salesperson">{p.salespersonName || <span className="muted">Unassigned</span>}</td>
                                        <td data-label="City" data-empty={!p.city || undefined}>{p.city || '-'}</td>
                                        <td data-label="Status"><Badge>{p.partyStatus}</Badge></td>
                                        <td data-label="Machines" data-empty={!p.machines.length || undefined} className="num" title={p.machines.map((m) => m.name).join(', ')}>{p.machines.length}</td>
                                        <td data-label="Type">{p.kind === 'client' ? <Badge tone="info" plain>{SALESPERSON_CLIENT}</Badge> : <span className="muted">Party</span>}</td>
                                        <td className="actions" onClick={(e) => e.stopPropagation()}>
                                            {p.kind === 'client' ? (
                                                <div className="row-actions">
                                                    <button type="button" className="icon-btn" onClick={() => setViewing(p)} title="View details" aria-label={`View ${p.companyName}`}><Eye /></button>
                                                    <RecordShareMenu title={p.companyName} rows={partyDetails(p)} phone={p.whatsappNumber || p.primaryMobile} email={p.email} />
                                                    {canEdit(user, 'calls', p.call) && <button type="button" className="icon-btn" onClick={() => setFormClient(p.call)} title="Edit" aria-label={`Edit ${p.companyName}`}><Pencil /></button>}
                                                    {canDelete(user, 'calls') && <button type="button" className="icon-btn danger" onClick={() => removeClient(p.call)} aria-label={`Delete ${p.companyName}`}><Trash2 /></button>}
                                                </div>
                                            ) : (
                                                <div className="row-actions">
                                                    <button type="button" className="icon-btn" onClick={() => setViewing(p)} title="View details" aria-label={`View ${p.companyName}`}><Eye /></button>
                                                    <RecordShareMenu title={p.companyName} rows={partyDetails(p)} phone={p.whatsappNumber || p.primaryMobile} email={p.email} />
                                                    {canEdit(user, 'parties', p) && <button type="button" className="icon-btn" onClick={() => setFormParty(p)} aria-label={`Edit ${p.companyName}`}><Pencil /></button>}
                                                    {canDelete(user, 'parties') && <button type="button" className="icon-btn danger" onClick={() => remove(p)} aria-label={`Delete ${p.companyName}`}><Trash2 /></button>}
                                                </div>
                                            )}
                                        </td>
                                    </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {showExcel && query.trim() && (
                <div className="card" style={{ marginTop: 16 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '12px 16px', flexWrap: 'wrap' }}>
                        <strong style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <FileSpreadsheet size={18} aria-hidden="true" />
                            Excel data {excel.loading ? '(searching...)' : `: ${excel.total.toLocaleString('en-IN')} matching clients`}
                        </strong>
                        {excel.total > excel.items.length && (
                            <Link to={`/imported-data?q=${encodeURIComponent(query.trim())}`} className="btn btn-sm">
                                Showing {excel.items.length}. See all {excel.total.toLocaleString('en-IN')} in Excel Data
                            </Link>
                        )}
                    </div>
                    {excel.error ? <p className="muted" style={{ padding: '0 16px 16px' }}>{excel.error}</p>
                        : excel.items.length === 0 ? (!excel.loading && <p className="muted" style={{ padding: '0 16px 16px' }}>No clients in the Excel data match this search.</p>)
                        : (
                            <div className="table-wrap">
                                <table className="table">
                                    <thead>
                                        <tr>
                                            <th>File</th>
                                            {excelColumns.map((c) => <th key={c}>{columnLabel(c)}</th>)}
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {excel.items.map((item) => (
                                            <tr key={item.id}>
                                                <td className="muted">{String(item.sheet_name || '').replace(/_part\d+_.*/, '').replace(/_/g, ' ')}</td>
                                                {excelColumns.map((c) => <td key={c}>{String(cellValue(item.data, c) ?? '')}</td>)}
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                </div>
            )}

            {viewing && (
                <RecordView
                    title={viewing.companyName}
                    rows={partyDetails(viewing)}
                    files={viewing.kind === 'client' ? viewing.call : undefined}
                    onClose={() => setViewing(null)}
                    onEdit={(viewing.kind === 'client' ? canEdit(user, 'calls', viewing.call) : canEdit(user, 'parties', viewing))
                        ? () => { const v = viewing; setViewing(null); if (v.kind === 'client') setFormClient(v.call); else setFormParty(v); } : null}
                    onDelete={(viewing.kind === 'client' ? canDelete(user, 'calls') : canDelete(user, 'parties'))
                        ? async () => { const v = viewing; setViewing(null); if (v.kind === 'client') await removeClient(v.call); else await remove(v); } : null}
                />
            )}
            {formParty && (
                <PartyForm
                    party={formParty === true ? null : formParty}
                    salespersons={salespersons}
                    onClose={closeForm}
                    onSaved={() => reload({ silent: true })}
                />
            )}
            {formClient && (
                <ClientForm
                    client={formClient.id ? formClient : null}
                    salespersons={salespersons}
                    onClose={closeClientForm}
                    onSaved={() => reload({ silent: true })}
                    onDelete={canDelete(user, 'calls') ? async (c) => { if (await removeClient(c)) closeClientForm(); } : null}
                />
            )}
            {showBulk && (
                <BulkUploadModal
                    kind={showBulk}
                    title="Bulk upload parties"
                    columns={PARTY_COLUMNS}
                    hint="Any layout: columns are matched by their headings or by what they hold (numbers, emails); anything else goes into Remarks. Salesperson can be a name, nickname, mobile or employee ID of an existing salesperson."
                    readOptions={PARTY_READ_OPTIONS}
                    onUpload={(records) => partiesApi.bulkCreate(preparePartyRows(records))}
                    onDone={() => reload({ silent: true })}
                    onClose={() => setShowBulk(null)}
                />
            )}
        </div>
    );
}
