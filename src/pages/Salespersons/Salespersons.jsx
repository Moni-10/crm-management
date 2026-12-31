import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Briefcase, ImagePlus, Mail, MessageCircle, Pencil, Phone, PhoneCall, Plus, Printer, Search, Share2, Trash2, Users } from 'lucide-react';
import { partiesApi, salespersonsApi } from '../../api';
import { activeSalespersons } from '../../utils/salespersons';
import BulkUploadModal from '../../components/bulk/BulkUploadModal';
import ImportButtons from '../../components/bulk/ImportButtons';
import ExportButton from '../../components/bulk/ExportButton';
import DownloadMenu from '../../components/bulk/DownloadMenu';
import { FindReplaceButton } from '../../components/filters/FindReplace';
import { printTableReport } from '../../utils/printHtml';
import { csvBlob } from '../../utils/spreadsheet';
import { Avatar, EmptyState, ErrorState, Field, Loading, Modal, PageHeader, useConfirm } from '../../components/ui';
import { SALESPERSON_COLUMNS } from '../../config/columns';
import { useLoad } from '../../hooks/useLoad';
import { optional } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { logoFileToDataUrl } from '../../utils/image';
import { joinList, showToast, splitList, todayIso } from '../../utils/helpers';
import { ContactLinks, MultiInput, VisitingCardUpload, hasValue, isEmail, mergeList, toList } from '../../components/contact/ContactInputs';
import { canBulkUpload, canCreate, canDelete, canEdit, canView } from '../../utils/roleCheck';

const EMPTY = { fullName: '', nickname: '', mobile: '', whatsapp: '', email: '', department: '', employeeId: '', photo: '', notes: '', teamLead: '', sortOrder: '', hidden: 0 };

function SalespersonForm({ person, salespersons = [], onClose, onSaved }) {
    const editing = Boolean(person);
    const [form, setForm] = useState(() => {
        const start = { ...EMPTY, ...(person || {}) };
        return { ...start, teamLead: start.teamLead || '', sortOrder: start.sortOrder ?? '' };
    });
    // Who this person can work under: anyone else who is not already in a team themselves.
    const leads = activeSalespersons(salespersons, form.teamLead).filter((s) => s.id !== person?.id && !s.teamLead);
    const [errors, setErrors] = useState({});
    const [busy, setBusy] = useState(false);
    const set = (key) => (event) => setForm((f) => ({ ...f, [key]: Array.isArray(event) ? event : event.target.value }));
    // Fills the empty fields from a visiting card and adds its numbers and emails.
    const fromCard = (c) => {
        setForm((f) => ({
            ...f,
            fullName: f.fullName || c.name,
            mobile: mergeList(f.mobile, c.phones),
            email: mergeList(f.email, c.emails)
        }));
        showToast('Card read: check the filled details');
    };

    // Photo: uploaded files are shrunk to a small JPEG; a pasted URL is used as is.
    const choosePhoto = async (event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        try {
            const photo = await logoFileToDataUrl(file, { maxSide: 256, format: 'image/jpeg' });
            setForm((f) => ({ ...f, photo }));
        } catch (err) {
            showToast(err.message, 'error');
        }
    };

    const submit = async (event) => {
        event.preventDefault();
        const next = {};
        if (!form.fullName.trim()) next.fullName = 'Enter the full name';
        if (!hasValue(form.mobile)) next.mobile = 'Enter a mobile number';
        const badEmail = toList(form.email).find((v) => v.trim() && !isEmail(v));
        if (badEmail) next.email = `Not a valid email: ${badEmail}`;
        setErrors(next);
        if (Object.keys(next).length) return;

        setBusy(true);
        try {
            const payload = { fullName: form.fullName, nickname: form.nickname, mobile: joinList(toList(form.mobile)), whatsapp: joinList(toList(form.whatsapp)), email: joinList(toList(form.email)), department: form.department, photo: form.photo, notes: form.notes, teamLead: form.teamLead || null, sortOrder: form.sortOrder === '' ? null : form.sortOrder, hidden: form.hidden ? 1 : 0 };
            const record = editing ? await salespersonsApi.update({ ...payload, id: person.id }) : await salespersonsApi.create(payload);
            showToast(editing ? 'Salesperson updated' : 'Salesperson added');
            // The form stays open on the saved record, so the next save updates it.
            if (record?.id) setForm((f) => ({ ...f, id: record.id }));
            onSaved(record);
        } catch (error) {
            showToast(error.message || 'Could not save', 'error');
        } finally {
            setBusy(false);
        }
    };

    return (
        <Modal
            as="form"
            title={editing ? 'Edit salesperson' : 'Add salesperson'}
            onClose={onClose}
            onSubmit={submit}
            footer={(
                <>
                    <button type="button" className="btn" onClick={onClose}>Cancel</button>
                    <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving...' : editing ? 'Save changes' : 'Add salesperson'}</button>
                </>
            )}
        >
            {!editing && <VisitingCardUpload onRead={fromCard} />}
            <div className="form-grid">
                <Field label="Full name" required error={errors.fullName} htmlFor="sp-name" className="span-2">
                    <input id="sp-name" className="input" value={form.fullName} onChange={set('fullName')} />
                </Field>
                <Field label="Nickname / short name" htmlFor="sp-nick"><input id="sp-nick" className="input" value={form.nickname} onChange={set('nickname')} /></Field>
                <Field label="Mobile numbers" required error={errors.mobile} htmlFor="sp-mobile"><MultiInput id="sp-mobile" type="tel" values={form.mobile} onChange={set('mobile')} addLabel="number" /></Field>
                <Field label="WhatsApp numbers" htmlFor="sp-wa"><MultiInput id="sp-wa" type="tel" values={form.whatsapp} onChange={set('whatsapp')} addLabel="number" /></Field>
                <Field label="Emails" error={errors.email} htmlFor="sp-email"><MultiInput id="sp-email" type="email" values={form.email} onChange={set('email')} addLabel="email" /></Field>
                <Field label="Department" htmlFor="sp-dept"><input id="sp-dept" className="input" value={form.department} onChange={set('department')} /></Field>
                <Field label="Works under (team lead)" htmlFor="sp-lead" hint="Leave empty if they lead their own work.">
                    <select id="sp-lead" className="select" value={form.teamLead} onChange={set('teamLead')}>
                        <option value="">No one</option>
                        {leads.map((s) => <option key={s.id} value={s.id}>{s.fullName}</option>)}
                    </select>
                </Field>
                <Field label="Position in list" htmlFor="sp-order" hint="1 shows first. Empty: after the numbered ones.">
                    <input id="sp-order" className="input" type="number" min="1" value={form.sortOrder} onChange={set('sortOrder')} />
                </Field>
                <label className="span-2" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 }}>
                    <input type="checkbox" checked={!form.hidden} onChange={(e) => setForm((f) => ({ ...f, hidden: e.target.checked ? 0 : 1 }))} />
                    Works as a salesperson now (shown on this page and in the lists to choose from)
                </label>
                <Field label="Employee ID" htmlFor="sp-emp" hint={form.employeeId ? 'Fixed; it cannot be changed.' : 'Given automatically when saved.'}><input id="sp-emp" className="input" value={form.employeeId || 'Auto'} readOnly disabled /></Field>
                <div className="field span-2">
                    <span className="field-label">Photo</span>
                    <div className="photo-field">
                        <Avatar name={form.fullName || '?'} size="lg" src={form.photo} />
                        <div className="photo-field-controls">
                            <div className="page-actions">
                                <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
                                    <ImagePlus /> {form.photo ? 'Change photo' : 'Upload photo'}
                                    <input type="file" accept="image/png,image/jpeg,image/webp" onChange={choosePhoto} className="sr-only" />
                                </label>
                                {form.photo && <button type="button" className="btn btn-sm btn-ghost" onClick={() => setForm((f) => ({ ...f, photo: '' }))}><Trash2 /> Remove</button>}
                            </div>
                            <input
                                className="input"
                                type="url"
                                placeholder="Or paste an image link"
                                aria-label="Photo link"
                                value={form.photo.startsWith('data:') ? '' : form.photo}
                                onChange={set('photo')}
                            />
                        </div>
                    </div>
                </div>
                <Field label="Notes" htmlFor="sp-notes" className="span-2"><textarea id="sp-notes" className="textarea" value={form.notes} onChange={set('notes')} /></Field>
            </div>
        </Modal>
    );
}

export default function Salespersons() {
    const confirm = useConfirm();
    const { user } = useAuth();
    const { data, loading, error, reload } = useLoad(async () => {
        const [salespersons, parties] = await Promise.all([salespersonsApi.list(), optional(partiesApi.list())]);
        return { salespersons, parties };
    });
    const [query, setQuery] = useState('');
    const [formPerson, setFormPerson] = useState(false); // false = closed, true = add, object = edit
    const [showBulk, setShowBulk] = useState(null); // 'excel' or 'word' while the import is open
    const [showHidden, setShowHidden] = useState(false); // also show the salespersons whose card is hidden

    const partyCounts = useMemo(() => {
        const counts = new Map();
        for (const p of data?.parties || []) counts.set(p.assignedSalesperson, (counts.get(p.assignedSalesperson) || 0) + 1);
        return counts;
    }, [data]);

    const byId = useMemo(() => new Map((data?.salespersons || []).map((s) => [s.id, s])), [data]);
    const visible = useMemo(() => {
        const words = query.toLowerCase().split(/\s+/).filter(Boolean);
        return (data?.salespersons || []).filter((s) => {
            if (s.hidden && !showHidden) return false;
            const haystack = [s.fullName, s.nickname, s.mobile, s.email, s.department, s.employeeId].join(' ').toLowerCase();
            return words.every((w) => haystack.includes(w));
        });
    }, [data, query, showHidden]);

    // Cards: one per person who is not in someone's team; team members show inside their lead's card.
    // A card also shows when the search finds one of its team members.
    const cards = useMemo(() => {
        const shown = new Set(visible.map((s) => s.id));
        const inTeam = (s) => Boolean(s.teamLead && byId.get(s.teamLead));
        return (data?.salespersons || []).filter((s) => !inTeam(s) && (showHidden || !s.hidden)
            && (shown.has(s.id) || (data?.salespersons || []).some((m) => m.teamLead === s.id && shown.has(m.id))));
    }, [data, visible, byId, showHidden]);
    const hiddenCount = (data?.salespersons || []).filter((s) => s.hidden && !(s.teamLead && byId.get(s.teamLead))).length;
    const teamOf = (s) => (data?.salespersons || []).filter((m) => m.teamLead === s.id && (showHidden || !m.hidden));
    const active = activeSalespersons(data?.salespersons);

    const remove = async (person) => {
        const count = partyCounts.get(person.id) || 0;
        const ok = await confirm({
            title: `Delete ${person.fullName}?`,
            message: count ? `${count} part${count > 1 ? 'ies are' : 'y is'} assigned to them and will become unassigned.` : 'This cannot be undone.',
            confirmLabel: 'Delete salesperson',
            danger: true
        });
        if (!ok) return;
        try {
            await salespersonsApi.remove(person.id);
            showToast('Salesperson deleted');
            reload({ silent: true });
        } catch (err) {
            showToast(err.message, 'error');
        }
    };

    // Download, print and share work on the salespersons shown, so the search applies.
    const outColumns = SALESPERSON_COLUMNS.filter((c) => c.key !== 'fullName');
    const headers = ['S.No', 'Full Name', ...outColumns.map((c) => c.label), 'Parties'];
    const toRows = () => visible.map((s, i) => [i + 1, s.fullName, ...outColumns.map((c) => s[c.key] ?? ''), partyCounts.get(s.id) || 0]);
    const csvName = `salespersons-${todayIso()}.csv`;
    const nothingShown = visible.length === 0;

    const print = () => printTableReport({
        title: 'Salespersons',
        subtitle: `${visible.length} salesperson${visible.length === 1 ? '' : 's'}.`,
        headers,
        rows: toRows(),
        landscape: true
    });

    // Opens the device's share window with the list as a file; copies the list where that is not supported.
    const share = async () => {
        const file = new File([csvBlob(headers, toRows())], csvName, { type: 'text/csv' });
        try {
            if (navigator.canShare?.({ files: [file] })) {
                await navigator.share({ title: 'Salespersons', files: [file] });
            } else {
                await navigator.clipboard.writeText([headers, ...toRows()].map((row) => row.join('\t')).join('\n'));
                showToast(`Copied ${visible.length} salespersons. Paste them in Excel, WhatsApp or email.`);
            }
        } catch (err) {
            if (err.name !== 'AbortError') showToast('Could not share. Use Download instead.', 'error');
        }
    };

    if (error) return <ErrorState message={error} onRetry={reload} />;
    const salespersons = data?.salespersons;

    return (
        <div>
            <PageHeader title="Salespersons" subtitle={salespersons ? `${active.length} on the team` : ''}>
                {canBulkUpload(user, 'salespersons') && <ImportButtons onPick={setShowBulk} />}
                {canCreate(user, 'salespersons') && <button type="button" className="btn btn-primary" onClick={() => setFormPerson(true)}><Plus /> Add salesperson</button>}
                <DownloadMenu base={csvName.replace(/\.csv$/, '')} title="Salespersons" headers={headers} getRows={toRows} disabled={nothingShown} />
                <FindReplaceButton rows={visible} columns={SALESPERSON_COLUMNS.map(({ key, label }) => ({ key, label }))} canEdit={(s) => canEdit(user, 'salespersons', s)} save={(s, patch) => salespersonsApi.update({ id: s.id, ...patch })} onDone={reload} />
                <ExportButton filename="salespersons" count={visible.length} getSheets={() => [{ name: 'Salespersons', columns: SALESPERSON_COLUMNS, records: visible }]} />
                <button type="button" className="btn" onClick={print} disabled={nothingShown}><Printer /> Print</button>
                <button type="button" className="btn" onClick={share} disabled={nothingShown}><Share2 /> Share</button>
            </PageHeader>

            <section className="sales-team-roster">
                <div className="sales-roster-head"><Users /><div><h2>Sales Department</h2><p>{active.length} team members</p></div></div>
                <div className="sales-name-list">
                    {active.map((s) => {
                        const lead = s.teamLead && byId.get(s.teamLead);
                        return <span key={s.id} className={lead ? 'in-team' : ''} title={lead ? `In ${lead.fullName}'s team` : undefined}>{lead && '↳ '}{s.nickname && s.nickname.length < s.fullName.length ? s.nickname : s.fullName}</span>;
                    })}
                </div>
            </section>

            {salespersons && salespersons.length > 0 && (
                <div className="toolbar">
                    <div className="search-field grow">
                        <Search aria-hidden="true" />
                        <input className="input" placeholder="Search by name, mobile or department" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search salespersons" />
                    </div>
                    {hiddenCount > 0 && (
                        <button type="button" className="btn" onClick={() => setShowHidden((v) => !v)}>
                            {showHidden ? 'Show selected only' : `Show all (${hiddenCount} hidden)`}
                        </button>
                    )}
                </div>
            )}

            {loading && !salespersons ? <Loading label="Loading salespersons..." /> : cards.length === 0 ? (
                <div className="card">
                    <EmptyState
                        icon={Users}
                        title={query ? 'No one matches' : 'No salespersons yet'}
                        action={!query && canCreate(user, 'salespersons') && <button type="button" className="btn btn-primary" onClick={() => setFormPerson(true)}><Plus /> Add a salesperson</button>}
                    >
                        {query ? 'Try a different search.' : 'Add your team so parties can be assigned to them.'}
                    </EmptyState>
                </div>
            ) : (
                <div className="card-grid">
                    {cards.map((s) => {
                        const count = partyCounts.get(s.id) || 0;
                        return (
                            <article key={s.id} className="card person-card" style={s.hidden ? { opacity: 0.7, borderStyle: 'dashed' } : undefined} title={s.hidden ? 'Not a salesperson now (Edit to bring them back)' : undefined}>
                                <div className="person-top">
                                    <Avatar name={s.fullName} size="lg" src={s.photo} />
                                    <div style={{ minWidth: 0 }}>
                                        <h3 className="truncate"><Link to={`/salespersons/${s.id}`} className="sp-name-link">{s.fullName}</Link></h3>
                                        <div className="sub">{s.nickname ? `“${s.nickname}”` : 'No nickname'}</div>
                                    </div>
                                </div>
                                <div className="person-facts">
                                    <div><Phone aria-hidden="true" /><span><ContactLinks value={s.mobile} /></span></div>
                                    {s.whatsapp && <div><MessageCircle aria-hidden="true" /><span><ContactLinks value={s.whatsapp} kind="wa" /></span></div>}
                                    {s.email && <div><Mail aria-hidden="true" /><span className="truncate">{splitList(s.email).join(', ')}</span></div>}
                                    {teamOf(s).length > 0 && (
                                        <div><Users aria-hidden="true" /><span>Team: {teamOf(s).map((m, i) => (
                                            <span key={m.id}>{i > 0 && ', '}<Link to={`/salespersons/${m.id}`} className="sp-name-link"><b>{m.fullName}</b></Link></span>
                                        ))}</span></div>
                                    )}
                                    {(s.department || s.employeeId) && <div><Briefcase aria-hidden="true" /><span>{[s.department, s.employeeId && `ID: ${s.employeeId}`].filter(Boolean).join(' · ')}</span></div>}
                                </div>
                                <Link to={`/salespersons/${s.id}`} className="btn btn-sm sp-open"><PhoneCall /> Clients, machines &amp; quotations</Link>
                                <div className="person-foot">
                                    {canView(user, 'parties') && <Link to={`/parties?salesperson=${s.id}`} className="cell-main">{count} part{count === 1 ? 'y' : 'ies'}</Link>}
                                    {(canEdit(user, 'salespersons', s) || canDelete(user, 'salespersons')) && (
                                        <div className="row-actions">
                                            {canEdit(user, 'salespersons', s) && <button type="button" className="icon-btn" onClick={() => setFormPerson(s)} aria-label={`Edit ${s.fullName}`}><Pencil /></button>}
                                            {canDelete(user, 'salespersons') && <button type="button" className="icon-btn danger" onClick={() => remove(s)} aria-label={`Delete ${s.fullName}`}><Trash2 /></button>}
                                        </div>
                                    )}
                                </div>
                            </article>
                        );
                    })}
                </div>
            )}

            {formPerson && (
                <SalespersonForm
                    person={formPerson === true ? null : formPerson}
                    salespersons={salespersons || []}
                    onClose={() => setFormPerson(false)}
                    onSaved={(record) => { if (record) setFormPerson(record); reload({ silent: true }); }}
                />
            )}
            {showBulk && (
                <BulkUploadModal
                    kind={showBulk}
                    title="Bulk upload salespersons"
                    columns={SALESPERSON_COLUMNS}
                    onUpload={salespersonsApi.bulkCreate}
                    onDone={() => reload({ silent: true })}
                    onClose={() => setShowBulk(null)}
                />
            )}
        </div>
    );
}
