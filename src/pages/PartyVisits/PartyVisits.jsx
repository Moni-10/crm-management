import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import RecordShareMenu from '../../components/record/RecordShareMenu';
import { useFitToScreen } from '../../hooks/useFitToScreen';
import DownloadMenu from '../../components/bulk/DownloadMenu';
import { useSearchParams } from 'react-router-dom';
import { ArrowDown, ArrowUp, Camera, Mail, MessageCircle, Phone, ChevronLeft, ChevronRight, Eye, ImagePlus, LocateFixed, MapPin, Pencil, Plus, Printer, Search, Share2, Trash2 } from 'lucide-react';
import { visitsApi } from '../../api';
import { useSalesPeople } from '../../hooks/useSalesPeople';
import BulkUploadModal from '../../components/bulk/BulkUploadModal';
import ImportButtons from '../../components/bulk/ImportButtons';
import ExportButton from '../../components/bulk/ExportButton';
import { distinctValues, filterRows } from '../../components/filters/columnFilters';
import { FilterChips, FilterHead } from '../../components/filters/FilterHead';
import { FindReplaceButton } from '../../components/filters/FindReplace';
import { valueReplacer } from '../../components/filters/valueReplacer';
import { useColumnFilters } from '../../components/filters/useColumnFilters';
import { ComboInput, EmptyState, ErrorState, Field, Loading, Modal, PageHeader, useConfirm } from '../../components/ui';
import { VISIT_COLUMNS } from '../../config/columns';
import { useAuth } from '../../context/AuthContext';
import { useLoad } from '../../hooks/useLoad';
import { digitsOnly, formatDate, joinList, showToast, splitList, todayIso } from '../../utils/helpers';
import { ContactLinks, MultiInput, VisitingCardUpload, isEmail, mergeList, toList } from '../../components/contact/ContactInputs';
import { logoFileToDataUrl } from '../../utils/image';
import { mapsLink } from '../../utils/maps';
import { printTableReport } from '../../utils/printHtml';
import { csvBlob } from '../../utils/spreadsheet';
import { canBulkUpload, canCreate, canDelete, canEdit } from '../../utils/roleCheck';

// 14:05 -> 2:05 pm
const formatTime = (value) => {
    const [hours, minutes] = String(value || '').split(':').map(Number);
    if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return '';
    return `${hours % 12 || 12}:${String(minutes).padStart(2, '0')} ${hours < 12 ? 'am' : 'pm'}`;
};

// The location can be an address, coordinates or a pasted maps link.
const locationLink = (location) => mapsLink(/^https?:\/\//i.test(location) ? { mapsUrl: location } : { fullAddress: location });

const emptyForm = () => ({ name: '', salesperson: '', date: todayIso(), time: '', mobile: '', whatsapp: '', email: '', location: '', photo: '' });

// The chosen salesperson's details, under the field.
function SalesPersonCard({ person }) {
    if (!person) return null;
    const role = [person.designation || person.department, person.empId && `ID: ${person.empId}`].filter(Boolean).join(' · ');
    return (
        <div className="sales-person-card">
            <div className="sales-person-name">{person.name}{person.nickname && person.nickname !== person.name && <span className="muted"> “{person.nickname}”</span>}</div>
            {role && <div className="muted">{role}</div>}
            <div className="sales-person-contacts">
                {person.phone && <span><Phone size={14} /> <ContactLinks value={person.phone} /></span>}
                {person.whatsapp && person.whatsapp !== person.phone && <span><MessageCircle size={14} /> <ContactLinks value={person.whatsapp} kind="wa" /></span>}
                {person.email && <span><Mail size={14} /> <ContactLinks value={person.email} kind="mail" /></span>}
            </div>
        </div>
    );
}

function VisitForm({ visit, onClose, onSaved }) {
    const salesPeople = useSalesPeople(); // Salespersons + Company Team's Sales department
    const editing = Boolean(visit);
    const [form, setForm] = useState(() => ({ ...emptyForm(), ...visit }));
    const [errors, setErrors] = useState({});
    const [busy, setBusy] = useState(false);
    const [locating, setLocating] = useState(false);
    const set = (key) => (event) => setForm((f) => ({ ...f, [key]: Array.isArray(event) ? event : event.target.value }));
    // Fills the empty fields from a visiting card and adds its numbers and emails.
    const fromCard = (c) => {
        setForm((f) => ({
            ...f,
            name: f.name || c.company || c.name,
            mobile: mergeList(f.mobile, c.phones),
            email: mergeList(f.email, c.emails),
            location: f.location || [c.address, c.city, c.state].filter(Boolean).join(', ')
        }));
        setErrors({});
        showToast('Card read: check the filled details');
    };

    // Phone photos are large, so they are shrunk before saving.
    const choosePhoto = async (event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        try {
            const photo = await logoFileToDataUrl(file, { maxSide: 800, format: 'image/jpeg' });
            setForm((f) => ({ ...f, photo }));
        } catch (err) {
            showToast(err.message, 'error');
        }
    };

    const useMyLocation = () => {
        if (!navigator.geolocation) return showToast('This browser cannot share your location', 'error');
        setLocating(true);
        navigator.geolocation.getCurrentPosition(
            ({ coords }) => {
                setForm((f) => ({ ...f, location: `${coords.latitude.toFixed(6)}, ${coords.longitude.toFixed(6)}` }));
                setLocating(false);
            },
            () => {
                setLocating(false);
                showToast('Could not read your location. Check the browser permission', 'error');
            },
            { enableHighAccuracy: true, timeout: 10000 }
        );
    };

    const submit = async (event) => {
        event.preventDefault();
        const next = {};
        if (!form.name.trim()) next.name = 'Enter the name';
        if (!form.date) next.date = 'Choose the visit date';
        const mobiles = toList(form.mobile).filter((v) => v.trim());
        const whatsapps = toList(form.whatsapp).filter((v) => v.trim());
        if (mobiles.length === 0 || mobiles.some((v) => digitsOnly(v).length < 10)) next.mobile = 'Enter a valid number';
        if (whatsapps.some((v) => digitsOnly(v).length < 10)) next.whatsapp = 'Enter a valid WhatsApp number';
        const badEmail = toList(form.email).find((v) => v.trim() && !isEmail(v));
        if (badEmail) next.email = `Not a valid email: ${badEmail}`;
        setErrors(next);
        if (Object.keys(next).length) return;

        setBusy(true);
        try {
            // Several numbers / emails are saved comma separated.
            const payload = { ...form, mobile: joinList(toList(form.mobile)), whatsapp: joinList(toList(form.whatsapp)), email: joinList(toList(form.email)) };
            const record = editing ? await visitsApi.update(payload) : await visitsApi.create(payload);
            showToast(editing ? 'Visit updated' : 'Visit added');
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
            title={editing ? 'Edit party visit' : 'Add party visit'}
            onClose={onClose}
            onSubmit={submit}
            footer={(
                <>
                    <button type="button" className="btn" onClick={onClose}>Cancel</button>
                    <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving...' : editing ? 'Save changes' : 'Add visit'}</button>
                </>
            )}
        >
            {!editing && <VisitingCardUpload onRead={fromCard} />}
            <div className="form-grid">
                <div className="field span-2">
                    <span className="field-label">Photo</span>
                    <div className="photo-field">
                        <div className="visit-photo-preview">
                            {form.photo ? <img src={form.photo} alt="Visit" /> : <Camera aria-hidden="true" />}
                        </div>
                        <div className="page-actions">
                            <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
                                <ImagePlus /> {form.photo ? 'Change photo' : 'Upload photo'}
                                <input type="file" accept="image/png,image/jpeg,image/webp" onChange={choosePhoto} className="sr-only" />
                            </label>
                            {form.photo && <button type="button" className="btn btn-sm btn-ghost" onClick={() => setForm((f) => ({ ...f, photo: '' }))}><Trash2 /> Remove</button>}
                        </div>
                    </div>
                </div>
                <Field label="Name" required error={errors.name} htmlFor="pv-name" className="span-2"><input id="pv-name" className="input" maxLength={200} value={form.name} onChange={set('name')} /></Field>
                <Field label="Assigned salesperson" htmlFor="pv-salesperson" className="span-2">
                    <ComboInput id="pv-salesperson" maxLength={150} options={salesPeople.map((p) => p.name)} value={form.salesperson || ''} onChange={(v) => setForm((f) => ({ ...f, salesperson: v }))} placeholder="Choose or type a salesperson" />
                    <SalesPersonCard person={salesPeople.find((p) => p.name.trim().toLowerCase() === String(form.salesperson || '').trim().toLowerCase())} />
                </Field>
                <Field label="Date" required error={errors.date} htmlFor="pv-date"><input id="pv-date" className="input" type="date" value={form.date} onChange={set('date')} /></Field>
                <Field label="Numbers" required error={errors.mobile} htmlFor="pv-mobile"><MultiInput id="pv-mobile" type="tel" maxLength={20} values={form.mobile} onChange={set('mobile')} addLabel="number" /></Field>
                <Field label="WhatsApp numbers" error={errors.whatsapp} htmlFor="pv-whatsapp"><MultiInput id="pv-whatsapp" type="tel" maxLength={20} values={form.whatsapp} onChange={set('whatsapp')} addLabel="number" /></Field>
                <Field label="Emails" error={errors.email} htmlFor="pv-email" className="span-2"><MultiInput id="pv-email" type="email" maxLength={150} values={form.email} onChange={set('email')} addLabel="email" /></Field>
                <Field label="Location" htmlFor="pv-location" className="span-2">
                    <input id="pv-location" className="input" maxLength={500} value={form.location} onChange={set('location')} placeholder="Address or Google Maps link" />
                    <div>
                        <button type="button" className="btn btn-sm" onClick={useMyLocation} disabled={locating}><LocateFixed /> {locating ? 'Finding location...' : 'Use my current location'}</button>
                    </div>
                </Field>
            </div>
        </Modal>
    );
}

// Every visit to one party, whatever the year, with all details and photos.
function PartyHistory({ visit, visits, onPhoto, onClose }) {
    return (
        <Modal title={`${visit.name} · ${visits.length} ${visits.length === 1 ? 'visit' : 'visits'}`} size="lg" onClose={onClose}>
            <div className="visit-history">
                {visits.map((v) => (
                    <div key={v.id} className="visit-history-item">
                        {v.photo && <img src={v.photo} alt={`Visit on ${v.dateText}`} onClick={() => onPhoto(v)} />}
                        <dl>
                            <dt>S.No</dt><dd>{v.sno}</dd>
                            <dt>Name</dt><dd>{v.name}</dd>
                            <dt>Date</dt><dd><b>{formatDate(v.date)}</b></dd>
                            <dt>Number</dt><dd><ContactLinks value={v.mobile} /></dd>
                            <dt>WhatsApp</dt><dd><ContactLinks value={v.whatsapp} kind="wa" /></dd>
                            <dt>Email</dt><dd><ContactLinks value={v.email} kind="mail" /></dd>
                            <dt>Location</dt><dd>{v.location ? <a href={locationLink(v.location)} target="_blank" rel="noreferrer">{v.location}</a> : '-'}</dd>
                        </dl>
                    </div>
                ))}
            </div>
        </Modal>
    );
}

const TABLE_COLUMNS = [
    { key: 'sno', label: 'S.No', minWidth: 85 },
    { key: 'dateText', label: 'Date', minWidth: 125 },
    { key: 'name', label: 'Name', minWidth: 130 },
    { key: 'salesperson', label: 'Salesperson', minWidth: 140 },
    { key: 'mobile', label: 'Number', minWidth: 130 },
    { key: 'whatsapp', label: 'WhatsApp', minWidth: 130 },
    { key: 'email', label: 'Email', minWidth: 140 },
    { key: 'location', label: 'Location', minWidth: 140 }
];
const labelOf = (key) => TABLE_COLUMNS.find((c) => c.key === key)?.label || key;
// Columns Find & Replace may change (the date is picked with a calendar, so it is left out).
const REPLACE_COLUMNS = TABLE_COLUMNS.filter((c) => !['sno', 'dateText'].includes(c.key));

const EXPORT_COLUMNS = [{ key: 'sno', label: 'S.No', type: 'number' }, ...VISIT_COLUMNS];
const PAGE_SIZES = [50, 100, 250, 500];

const lastDigits = (number) => digitsOnly(number).slice(-10);
const sameName = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

// A year such as 2024 is looked up in the date, not inside phone numbers that happen to contain it.
const matches = (visit, word) => {
    const text = [visit.name, visit.salesperson, visit.email, visit.location, visit.dateText, visit.date, formatDate(visit.date)].join(' ').toLowerCase();
    if (/^(19|20)\d\d$/.test(word)) return text.includes(word);
    return `${text} ${visit.mobile} ${visit.whatsapp}`.includes(word);
};

export default function PartyVisits() {
    const tableBoxRef = useFitToScreen(); // the table ends just above the screen bottom, so its scrollbar shows
    const confirm = useConfirm();
    const { user } = useAuth();
    const [searchParams] = useSearchParams();
    // dateText / timeText are what the table shows, filters and exports: 14-12-2026, 2:05 pm
    const { data: visits, loading, error, reload } = useLoad(async () => (await visitsApi.list()).map((v) => ({
        ...v, dateText: v.date.split('-').reverse().join('-'), timeText: formatTime(v.time)
    })));
    const [query, setQuery] = useState(() => searchParams.get('q') || '');
    const [year, setYear] = useState('');
    const columnFilter = useColumnFilters();
    const [oldestFirst, setOldestFirst] = useState(false);
    const [editing, setEditing] = useState(null); // a visit, or 'new'
    const [history, setHistory] = useState(null); // visit whose party's history is open
    const [photo, setPhoto] = useState(null); // visit whose photo is open
    const [showBulk, setShowBulk] = useState(null); // 'excel' or 'word' while the import is open
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(PAGE_SIZES[0]);
    const listRef = useRef(null);

    // A link from the header search can arrive while this page is already open.
    const linkedQuery = searchParams.get('q');
    useEffect(() => { if (linkedQuery) setQuery(linkedQuery); }, [linkedQuery]);

    const years = useMemo(() => [...new Set((visits || []).map((v) => v.date.slice(0, 4)))].sort().reverse(), [visits]);
    // Rows matching the search box and year, before the column filters.
    const searched = useMemo(() => {
        const words = query.toLowerCase().split(/\s+/).filter(Boolean);
        return (visits || []).filter((v) => (!year || v.date.startsWith(year)) && words.every((word) => matches(v, word)));
    }, [visits, query, year]);
    const { filters } = columnFilter;
    const visible = useMemo(() => {
        const rows = filterRows(searched, filters);
        return oldestFirst ? [...rows].reverse() : rows; // the server sends the latest visit first
    }, [searched, filters, oldestFirst]);
    const loadValues = useCallback(async (column, search) => distinctValues(filterRows(searched, filters, column), column, search), [searched, filters]);

    const historyVisits = useMemo(() => (history
        ? visits.filter((v) => sameName(v.name, history.name) || (lastDigits(splitList(history.mobile)[0]) && lastDigits(splitList(v.mobile)[0]) === lastDigits(splitList(history.mobile)[0])))
        : []), [visits, history]);

    // Only the table is paged: download, export, print and share use every visible row.
    const pageCount = Math.max(1, Math.ceil(visible.length / pageSize));
    const currentPage = Math.min(page, pageCount);
    const firstRow = (currentPage - 1) * pageSize;
    const pageRows = visible.slice(firstRow, firstRow + pageSize);
    useEffect(() => { setPage(1); }, [query, year, filters, oldestFirst, pageSize]);
    const goTo = (next) => {
        setPage(next);
        listRef.current?.scrollIntoView({ block: 'start' });
    };

    const tableColumns = TABLE_COLUMNS.map((c) => (c.key !== 'dateText' ? c : {
        ...c,
        heading: <button type="button" className="sort" onClick={() => setOldestFirst((v) => !v)} title={oldestFirst ? 'Oldest first' : 'Latest first'}>{c.label} {oldestFirst ? <ArrowUp /> : <ArrowDown />}</button>
    }));

    const remove = async (visit) => {
        const ok = await confirm({
            title: 'Delete this visit?',
            message: `The visit to ${visit.name} on ${formatDate(visit.date)} is removed. This cannot be undone.`,
            confirmLabel: 'Delete visit',
            danger: true
        });
        if (!ok) return;
        try {
            await visitsApi.remove(visit.id);
            showToast('Visit deleted');
            reload({ silent: true });
        } catch (err) {
            showToast(err.message, 'error');
        }
    };

    const headers = EXPORT_COLUMNS.map((c) => c.label);
    const toRows = () => visible.map((v) => EXPORT_COLUMNS.map((c) => v[c.exportKey || c.key]));
    const csvName = `party-visits-${todayIso()}.csv`;

    const print = () => printTableReport({
        title: 'Party Visit Details',
        subtitle: `${visible.length.toLocaleString('en-IN')} visits.`,
        headers,
        rows: toRows(),
        landscape: true
    });

    // Opens the device's share window with the list as a file; copies the list where that is not supported.
    const share = async () => {
        const file = new File([csvBlob(headers, toRows())], csvName, { type: 'text/csv' });
        try {
            if (navigator.canShare?.({ files: [file] })) {
                await navigator.share({ title: 'Party Visit Details', files: [file] });
            } else {
                await navigator.clipboard.writeText([headers, ...toRows()].map((row) => row.join('\t')).join('\n'));
                showToast(`Copied ${visible.length} visits. Paste them in Excel, WhatsApp or email.`);
            }
        } catch (err) {
            if (err.name !== 'AbortError') showToast('Could not share. Use Download instead.', 'error');
        }
    };

    if (error) return <ErrorState message={error} onRetry={reload} />;

    const filtering = Boolean(query.trim() || year || columnFilter.activeCount);
    const clearAll = () => { setQuery(''); setYear(''); columnFilter.clear(); };
    const addButton = canCreate(user, 'visits') && <button type="button" className="btn btn-primary" onClick={() => setEditing('new')}><Plus /> Add New</button>;
    const nothingShown = visible.length === 0;

    return (
        <div>
            <PageHeader title="Party Visit Details" subtitle={visits ? `${visible.length.toLocaleString('en-IN')} ${filtering ? 'matching' : 'total'} visits` : ''}>
                {canBulkUpload(user, 'visits') && <ImportButtons onPick={setShowBulk} />}
                {addButton}
                <DownloadMenu base={csvName.replace(/\.csv$/, '')} title="Party Visits" headers={headers} getRows={toRows} disabled={nothingShown} />
                <FindReplaceButton rows={visible} columns={REPLACE_COLUMNS} canEdit={(v) => canEdit(user, 'visits', v)} save={(v, patch) => visitsApi.update({ id: v.id, ...patch })} onDone={reload} />
                <ExportButton filename="party-visits" count={visible.length} getSheets={() => [{ name: 'Party Visits', columns: EXPORT_COLUMNS, records: visible }]} />
                <button type="button" className="btn" onClick={print} disabled={nothingShown}><Printer /> Print</button>
                <button type="button" className="btn" onClick={share} disabled={nothingShown}><Share2 /> Share</button>
            </PageHeader>

            <div className="toolbar">
                <div className="search-field grow">
                    <Search aria-hidden="true" />
                    <input className="input" placeholder="Search by party name, number, email, location, date or year" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search visits" />
                </div>
                <select className="select" style={{ width: 'auto' }} value={year} onChange={(e) => setYear(e.target.value)} aria-label="Filter by year">
                    <option value="">All years</option>
                    {years.map((y) => <option key={y}>{y}</option>)}
                </select>
            </div>

            <FilterChips filter={columnFilter} labelOf={labelOf} searchText={query} onClearSearch={() => setQuery('')} />

            {loading && !visits ? <Loading label="Loading visits..." /> : visits.length === 0 ? (
                <div className="card">
                    <EmptyState icon={MapPin} title="No party visits yet" action={addButton}>Add the visits made to parties here.</EmptyState>
                </div>
            ) : (
                <>
                <div className="card paged-list" ref={listRef}>
                    <div ref={tableBoxRef} className="table-wrap">
                        <table className="table stack compact">
                            <FilterHead
                                columns={tableColumns}
                                replacer={valueReplacer({ rowsFor: (column) => filterRows(searched, filters, column), columns: REPLACE_COLUMNS, canEdit: (v) => canEdit(user, 'visits', v), save: (v, patch) => visitsApi.update({ id: v.id, ...patch }), onDone: reload })}
                                filter={columnFilter}
                                loadValues={loadValues}
                                after={[<th key="photo">Photo</th>, <th key="actions" className="actions">Actions</th>]}
                            />
                            <tbody>
                                {nothingShown && (
                                    <tr>
                                        <td colSpan={TABLE_COLUMNS.length + 2} style={{ textAlign: 'center', padding: '40px 12px', color: 'var(--text-2)' }}>
                                            No visits match. <button type="button" className="btn btn-sm" onClick={clearAll} style={{ marginLeft: 8 }}>Clear filters</button>
                                        </td>
                                    </tr>
                                )}
                                {pageRows.map((v) => (
                                    <tr key={v.id}>
                                        <td data-label="S.No">{v.sno}</td>
                                        <td data-label="Date" style={{ whiteSpace: 'nowrap' }}>{v.dateText}</td>
                                        <td data-label="Name">{v.name}</td>
                                        <td data-label="Salesperson">{v.salesperson || <span className="muted">-</span>}</td>
                                        <td data-label="Number"><ContactLinks value={v.mobile} /></td>
                                        <td data-label="WhatsApp"><ContactLinks value={v.whatsapp} kind="wa" /></td>
                                        <td data-label="Email" style={{ overflowWrap: 'anywhere' }}><ContactLinks value={v.email} kind="mail" /></td>
                                        <td data-label="Location" style={{ overflowWrap: 'anywhere' }}>{v.location ? <a href={locationLink(v.location)} target="_blank" rel="noreferrer">{v.location}</a> : '-'}</td>
                                        <td data-label="Photo">
                                            {v.photo ? (
                                                <button type="button" className="visit-thumb" onClick={() => setPhoto(v)} aria-label={`View photo of ${v.name}`}>
                                                    <img src={v.photo} alt="" />
                                                </button>
                                            ) : '-'}
                                        </td>
                                        <td className="actions">
                                            <div className="row-actions">
                                                <button type="button" className="icon-btn" onClick={() => setHistory(v)} title="View details and all visits of this party" aria-label={`All visits of ${v.name}`}><Eye /></button>
                                                <RecordShareMenu title={`Party visit: ${v.name}`} rows={[
                                                    { label: 'Name', value: v.name }, { label: 'Salesperson', value: v.salesperson }, { label: 'Date', value: v.dateText },
                                                    { label: 'Number', value: v.mobile }, { label: 'WhatsApp', value: v.whatsapp }, { label: 'Email', value: v.email }, { label: 'Location', value: v.location }
                                                ]} phone={v.whatsapp || v.mobile} email={v.email} />
                                                {canEdit(user, 'visits', v) && <button type="button" className="icon-btn" onClick={() => setEditing(v)} title="Edit" aria-label={`Edit visit ${v.sno}`}><Pencil /></button>}
                                                {canDelete(user, 'visits') && <button type="button" className="icon-btn danger" onClick={() => remove(v)} title="Delete" aria-label={`Delete visit ${v.sno}`}><Trash2 /></button>}
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
                {!nothingShown && (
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

            {editing && (
                <VisitForm
                    visit={editing === 'new' ? null : editing}
                    onClose={() => setEditing(null)}
                    onSaved={(record) => { if (record) setEditing(record); reload({ silent: true }); }}
                />
            )}
            {showBulk && (
                <BulkUploadModal
                    kind={showBulk}
                    title="Import party visits"
                    columns={VISIT_COLUMNS}
                    hint="Write dates as 14-12-2026 (day first). S.No is given automatically. Photos are added later with Edit."
                    onUpload={visitsApi.bulkCreate}
                    onDone={() => reload({ silent: true })}
                    onClose={() => setShowBulk(null)}
                />
            )}
            {history && <PartyHistory visit={history} visits={historyVisits} onPhoto={(v) => { setHistory(null); setPhoto(v); }} onClose={() => setHistory(null)} />}
            {photo && (
                <Modal title={`${photo.name} · ${formatDate(photo.date)}`} size="lg" onClose={() => setPhoto(null)}>
                    <img className="visit-photo-full" src={photo.photo} alt={`Visit to ${photo.name}`} />
                </Modal>
            )}
        </div>
    );
}
