import { useEffect, useState } from 'react';
import { CalendarPlus, Pencil, Save, Trash2 } from 'lucide-react';
import { callsApi } from '../../api';
import { activeSalespersons } from '../../utils/salespersons';
import { MultiInput, PriceImagesUpload, VisitDatesInput, VisitList, VisitingCardUpload, hasValue, isEmail, mergeList, sortVisits } from '../../components/contact/ContactInputs';
import { Field, Modal, SearchSelect } from '../../components/ui';
import { digitsOnly, formatDate, joinList, showToast, splitList, todayIso } from '../../utils/helpers';

// Add / edit one client a salesperson spoke to. Saved as a call in Calling Data with
// "Handled By" set to this salesperson, so it shows on their page and in Calling Data.

const EMPTY = {
    partyName: '', nickname: '', contactPerson: '', mobileNumber: '', whatsappNumber: '', email: '', website: '',
    address: '', city: '', state: '', machineInterest: '', visitedBy: '', machineNumber: '', requirement: '',
    priceImages: [], sirImages: [], callDate: '', visitDate: '', callTime: '', duration: '', callType: 'Sales', notes: '', status: 'completed'
};

const LIST_KEYS = ['mobileNumber', 'whatsappNumber', 'email', 'website', 'machineInterest', 'visitDate'];



// The form's values for a record. Numbers, emails, … are saved comma separated; the form edits them one by one.
const toForm = (record) => {
    const start = { ...EMPTY, callDate: todayIso(), callTime: new Date().toTimeString().slice(0, 5), ...(record || {}) };
    for (const key of LIST_KEYS) start[key] = splitList(start[key]);
    return start;
};

/**
 * Add / view / edit one client.
 *   Add: Save stores the client and the form stays open showing it, with Edit and Delete.
 *   Edit: Cancel puts back the saved values; Save changes stores them.
 *   onSaved({ keepOpen })  - after every save or Excel upload (refresh the list)
 *   onDelete(client)       - optional; asks for confirmation itself, resolves true when deleted
 *   salesperson            - the salesperson the client is saved under; leave it out and pass
 *   store                  - { create(payload), update(payload), hint, note } saves somewhere else than Calling Data
 *                            (Old and New Party Data, Website Enquiry); both resolve to the saved record. Optional:
 *                            start (values of a new record), title and editTitle, check(form) -> { field: error }
 *                            instead of the required fields, extra(form, change) = more fields in the Call section
 *   salespersons           - [{ fullName }] to show an "Assigned salesperson" choice instead (Parties page)
 */
export default function ClientForm({ client, salesperson, salespersons, onClose, onSaved, onDelete, store = null }) {
    const [saved, setSaved] = useState(client?.id ? client : null); // the client as stored
    const choosing = !salesperson; // the salesperson is picked in the form
    const [assigned, setAssigned] = useState(client?.handledBy || '');
    const spName = salesperson?.fullName || assigned;
    const [viewing, setViewing] = useState(false); // saved and not being edited: fields locked
    const editing = Boolean(saved?.id);
    const [form, setForm] = useState(() => toForm(client || store?.start));
    const [errors, setErrors] = useState({});
    const [busy, setBusy] = useState(false);

    // Adding a party that is already saved (same number or same name): offer to add this visit to it
    // instead of making a second entry, so a party shows once with all its visits.
    const [existing, setExisting] = useState(null);
    const firstNumber = digitsOnly(splitList(joinList(form.mobileNumber))[0] || splitList(joinList(form.whatsappNumber))[0]).slice(-10);
    const nameKey = String(form.partyName || '').trim().toLowerCase();
    useEffect(() => {
        if (store || editing || (firstNumber.length < 10 && nameKey.length < 3)) { setExisting(null); return undefined; }
        let stale = false;
        const timer = setTimeout(async () => {
            try {
                const searches = [];
                if (firstNumber.length === 10) searches.push(callsApi.query({ q: firstNumber.slice(-4), pageSize: 50 }));
                if (nameKey.length >= 3) searches.push(callsApi.query({ q: nameKey, pageSize: 50 }));
                const found = (await Promise.all(searches)).flatMap((r) => r.items);
                const sameNumber = (c) => firstNumber.length === 10 && [...splitList(c.mobileNumber), ...splitList(c.whatsappNumber)].some((n) => digitsOnly(n).slice(-10) === firstNumber);
                const sameName = (c) => nameKey && String(c.partyName || '').trim().toLowerCase() === nameKey;
                const match = found.find(sameNumber) || found.find(sameName) || null;
                if (!stale) setExisting(match);
            } catch {
                if (!stale) setExisting(null);
            }
        }, 600);
        return () => { stale = true; clearTimeout(timer); };
    }, [store, editing, firstNumber, nameKey]);

    // Opens the saved party with today's visit added (and anything new typed here merged in).
    const addVisitToExisting = () => {
        const today = todayIso();
        const merged = toForm(existing);
        merged.visitDate = sortVisits([...merged.visitDate, ...form.visitDate.filter(Boolean), today]);
        for (const key of ['mobileNumber', 'whatsappNumber', 'email', 'website', 'machineInterest']) merged[key] = mergeList(merged[key], form[key]);
        if (form.notes.trim()) merged.notes = [merged.notes, form.notes.trim()].filter(Boolean).join('\n');
        if (form.visitedBy?.trim()) merged.visitedBy = form.visitedBy.trim();
        setSaved(existing);
        if (choosing && existing.handledBy) setAssigned(existing.handledBy);
        setForm(merged);
        setViewing(false);
        setExisting(null);
        showToast(`Visit ${sortVisits(merged.visitDate).length} added: press Save changes`);
    };
    // Typing in a field clears its error; any contact number / email clears the "add a contact" error.
    const CONTACT_KEYS = ['mobileNumber', 'whatsappNumber', 'email'];
    const set = (key) => (event) => {
        const value = Array.isArray(event) ? event : event.target.value;
        setForm((f) => ({ ...f, [key]: value }));
        setErrors((e) => {
            if (!e[key] && !(CONTACT_KEYS.includes(key) && e.mobileNumber)) return e;
            const next = { ...e };
            delete next[key];
            if (CONTACT_KEYS.includes(key)) delete next.mobileNumber;
            return next;
        });
    };

    // "Same as mobile" for WhatsApp, the most common case.
    const copyMobile = () => setForm((f) => ({ ...f, whatsappNumber: [...f.mobileNumber] }));
    const filled = hasValue;

    // Fills the empty fields from the card and adds its numbers and emails; what was typed stays.
    const fromCard = (c) => {
        setForm((f) => ({
            ...f,
            partyName: f.partyName || c.company || c.name,
            contactPerson: f.contactPerson || c.name,
            mobileNumber: mergeList(f.mobileNumber, c.phones),
            email: mergeList(f.email, c.emails),
            website: mergeList(f.website, c.websites),
            address: f.address || c.address,
            city: f.city || c.city,
            state: f.state || c.state
        }));
        setErrors({});
        showToast('Card read: check the filled details');
    };

    const cancelEdit = () => {
        setForm(toForm(saved));
        setAssigned(saved?.handledBy || '');
        setErrors({});
        setViewing(true);
    };

    const submit = async (event) => {
        event.preventDefault();
        if (viewing) return;
        const next = {};
        const oldRow = store && editing; // rows from Excel often have no company name or salesperson
        if (store?.check) Object.assign(next, store.check(form));
        const strict = !oldRow && !store?.check;
        if (strict && !form.partyName.trim()) next.partyName = 'Enter the company name';
        if (choosing && !assigned && strict) next.assigned = 'Choose the salesperson';
        if (strict && !filled(form.mobileNumber) && !filled(form.whatsappNumber) && !filled(form.email)) {
            next.mobileNumber = 'Add at least a mobile, WhatsApp or email';
        }
        const badEmail = form.email.find((e) => e.trim() && !isEmail(e) && !(oldRow && splitList(saved.email).includes(e)));
        if (badEmail) next.email = `Not a valid email: ${badEmail}`;
        setErrors(next);
        if (Object.keys(next).length) return;

        setBusy(true);
        try {
            // A party opened from another salesperson's list stays theirs.
            const payload = { ...form, handledBy: choosing ? assigned : saved?.handledBy || salesperson.fullName };
            for (const key of LIST_KEYS) payload[key] = joinList(form[key]);
            payload.visitDate = joinList(sortVisits(form.visitDate)); // oldest first: 1st visit, 2nd visit, …
            const { create, update } = store || callsApi;
            const record = editing ? await update({ ...payload, id: saved.id }) : await create(payload);
            showToast(editing ? (store?.saved || 'Client updated') : store ? (store.added || 'Party added') : `Client added for ${payload.handledBy}`);
            setSaved(record);
            setForm(toForm(record));
            setViewing(true);
            onSaved({ keepOpen: true });
        } catch (error) {
            showToast(error.message || 'Could not save', 'error');
        } finally {
            setBusy(false);
        }
    };

    return (
        <>
        <Modal
            as="form"
            size="lg"
            title={viewing ? `Client — ${saved.partyName || saved.contactPerson || saved.mobileNumber}`
                : editing ? <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><Pencil size={18} /> {store?.editTitle || 'Edit client'} — {saved.partyName || saved.contactPerson || saved.mobileNumber}</span>
                    : choosing ? (store?.title || 'Add party') : `Add client for ${spName}`}
            onClose={onClose}
            onSubmit={submit}
            footer={(
                <>
                    {editing && onDelete && (
                        <button key="delete" type="button" className="btn danger" style={{ marginRight: 'auto', color: 'var(--danger, #c0392b)', borderColor: 'currentColor' }} onClick={() => onDelete(saved)} disabled={busy}>
                            <Trash2 /> Delete
                        </button>
                    )}
                    {viewing ? (
                        <>
                            <button key="close" type="button" className="btn" onClick={onClose}>Close</button>
                            <button key="edit" type="button" className="btn btn-primary" onClick={() => setViewing(false)}><Pencil /> Edit</button>
                        </>
                    ) : (
                        <>
                            {/* Editing a saved client: Cancel puts back what is saved. Adding: Cancel closes. */}
                            <button key="cancel" type="button" className="btn" onClick={editing ? cancelEdit : onClose}>Cancel</button>
                            <button key="save" type="submit" className="btn btn-primary" disabled={busy}>
                                <Save /> {busy ? 'Saving...' : editing ? 'Save changes' : 'Save'}
                            </button>
                        </>
                    )}
                </>
            )}
        >
            {viewing && <p className="alert success" style={{ marginBottom: 12 }}><span>Saved. Press <b>Edit</b> to change it, or <b>Delete</b> to remove it.</span></p>}
            <fieldset disabled={viewing} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
            {!viewing && <VisitingCardUpload onRead={fromCard} />}
            {existing && !editing && (
                <div className="alert warning" role="status" style={{ marginBottom: 12, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                    <span style={{ flex: 1, minWidth: 240 }}>
                        <b>This party is already saved:</b> {existing.partyName}{existing.handledBy ? ` (${existing.handledBy})` : ''}.{' '}
                        {sortVisits(existing.visitDate).length
                            ? <>It came {sortVisits(existing.visitDate).length} time(s): {sortVisits(existing.visitDate).map(formatDate).join(', ')}.</>
                            : 'No visit saved yet.'}
                    </span>
                    <button type="button" className="btn btn-sm btn-primary" onClick={addVisitToExisting}><CalendarPlus size={15} /> Add today's visit to this party</button>
                </div>
            )}

            <h4 className="client-form-section">Client</h4>
            <div className="form-grid">
                {choosing && (
                    <Field label="Assigned salesperson" required={!store?.check} error={errors.assigned} htmlFor="cl-assigned" className="span-2" hint={store ? store.hint : "The party is saved as this salesperson's client and shows on their page."}>
                        <SearchSelect
                            id="cl-assigned"
                            value={assigned}
                            onChange={(v) => { setAssigned(v); setErrors((e) => ({ ...e, assigned: undefined })); }}
                            options={[...new Set([...activeSalespersons(salespersons).map((sp) => sp.fullName), assigned].filter(Boolean))].map((name) => ({ value: name, label: name }))}
                            placeholder="Select a salesperson"
                            searchPlaceholder="Search salesperson..."
                            aria-label="Assigned salesperson"
                        />
                    </Field>
                )}
                <Field label="Company name" required={!store?.check} error={errors.partyName} htmlFor="cl-party">
                    <input id="cl-party" className="input" value={form.partyName} onChange={set('partyName')} placeholder="e.g. Shree Packaging" />
                </Field>
                <Field label="Nick name" htmlFor="cl-nick">
                    <input id="cl-nick" className="input" value={form.nickname} onChange={set('nickname')} placeholder="e.g. Guptaji" />
                </Field>
                <Field label="Client name" htmlFor="cl-contact">
                    <input id="cl-contact" className="input" value={form.contactPerson} onChange={set('contactPerson')} />
                </Field>
                <Field label="Mobile numbers" error={errors.mobileNumber} htmlFor="cl-mobile">
                    <MultiInput id="cl-mobile" type="tel" values={form.mobileNumber} onChange={set('mobileNumber')} addLabel="number" />
                </Field>
                <Field label="WhatsApp numbers" htmlFor="cl-wa">
                    <MultiInput id="cl-wa" type="tel" values={form.whatsappNumber} onChange={set('whatsappNumber')} addLabel="number"
                        extra={filled(form.mobileNumber) && joinList(form.whatsappNumber) !== joinList(form.mobileNumber) && (
                            <button type="button" className="btn btn-sm btn-ghost" style={{ whiteSpace: 'nowrap' }} onClick={copyMobile}>Same as mobile</button>
                        )} />
                </Field>
                <Field label="Websites" htmlFor="cl-web">
                    <MultiInput id="cl-web" type="text" values={form.website} onChange={set('website')} addLabel="website" placeholder="e.g. www.shreepack.com" />
                </Field>
                <Field label="Emails" error={errors.email} htmlFor="cl-email" className="span-2">
                    <MultiInput id="cl-email" type="email" values={form.email} onChange={set('email')} addLabel="email" />
                </Field>
                <Field label="Address" htmlFor="cl-address" className="span-2">
                    <textarea id="cl-address" className="textarea" rows={2} value={form.address} onChange={set('address')} placeholder="Shop / plot, area" />
                </Field>
                <Field label="City" htmlFor="cl-city">
                    <input id="cl-city" className="input" value={form.city} onChange={set('city')} />
                </Field>
                <Field label="State" htmlFor="cl-state">
                    <input id="cl-state" className="input" value={form.state} onChange={set('state')} />
                </Field>
            </div>

            <h4 className="client-form-section">Machine required</h4>
            <div className="form-grid">
                <Field label="Machines wanted" htmlFor="cl-machine">
                    <MultiInput id="cl-machine" values={form.machineInterest} onChange={set('machineInterest')} addLabel="machine" placeholder="e.g. Lamination Machine" />
                </Field>
                <Field label="Visited by" htmlFor="cl-visited" hint="Who visited the client.">
                    <input id="cl-visited" className="input" maxLength={150} autoComplete="off" value={form.visitedBy || ''} onChange={set('visitedBy')} placeholder="Type a name" />
                </Field>
            </div>

            <h4 className="client-form-section">Call</h4>
            <div className="form-grid">
                <Field label="Call date" htmlFor="cl-date" hint={saved?.hints?.callDate}>
                    <input id="cl-date" className="input" type="date" value={form.callDate} onChange={set('callDate')} />
                </Field>
                <Field label="Party visits" htmlFor="cl-visit" hint={saved?.hints?.visitDate || 'Party came again? Press Add visit.'}>
                    {viewing ? <VisitList value={form.visitDate} formatDate={formatDate} /> : <VisitDatesInput id="cl-visit" values={form.visitDate} onChange={set('visitDate')} today={todayIso()} />}
                </Field>
                {store?.extra?.(form, (patch) => setForm((f) => ({ ...f, ...patch })))}
                <Field label="Notes" htmlFor="cl-notes" className="span-2">
                    <textarea id="cl-notes" className="textarea" value={form.notes} onChange={set('notes')} placeholder="What did the client ask for? Price, delivery, follow-up date…" />
                </Field>
            </div>
            <div style={{ marginTop: 12, display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', alignItems: 'start' }}>
                <PriceImagesUpload label="Upload image (By Sir Price Details)" hint="Image, PDF, Excel, Word or any other file (8 MB each). It is only shown, not read." values={form.sirImages} onChange={(list) => setForm((f) => ({ ...f, sirImages: list }))} />
                <PriceImagesUpload hint="Image, PDF, Excel, Word or any other file (8 MB each). It is only shown, not read." values={form.priceImages} onChange={(list) => setForm((f) => ({ ...f, priceImages: list }))} />
            </div>
            </fieldset>
            {store ? <p className="client-form-note">{store.note}</p> : spName && <p className="client-form-note">Saved under <b>{spName}</b>.</p>}
        </Modal>
        </>
    );
}
