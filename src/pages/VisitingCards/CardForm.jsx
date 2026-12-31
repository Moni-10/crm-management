import { useRef, useState } from 'react';
import { Loader2, Plus, X } from 'lucide-react';
import { cardsApi } from '../../api';
import { ComboInput, Field } from '../../components/ui';
import { scanCard } from '../../utils/cardFiles';
import { showToast } from '../../utils/helpers';
import AddressInput from './AddressInput';
import { EMPTY_ADDRESS, addressDetail, addressText, splitAddress } from './address';
import { FilesInput, saveFiles } from './CardFiles';
import { numbersIn } from './cardTable';
import PhotoSlot from './PhotoSlot';

const EMPTY_FORM = { frontImage: '', backImage: '', company: '', nickname: '', phones: [''], addresses: [EMPTY_ADDRESS], salesperson: '', notes: '', extra: [], files: [] };
const SIDES = [{ key: 'frontImage', label: 'Front' }, { key: 'backImage', label: 'Back' }];

const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
const addNew = (list, values) => {
    const merged = list.filter((v) => v.trim());
    for (const value of values) if (value && !merged.some((v) => same(v, value))) merged.push(value);
    return merged.length ? merged : [''];
};

const addAddress = (list, text) => {
    const filled = list.filter(addressText);
    const found = splitAddress(text);
    if (addressText(found) && !filled.some((a) => same(addressText(a), addressText(found)))) filled.push(found);
    return filled.length ? filled : [EMPTY_ADDRESS];
};

// Fills what is still empty from a card that was read, and adds its numbers; what was typed stays.
function fillFromCard(form, { name = '', company = '', details = [] }) {
    const of = (kind) => details.filter((d) => d.kind === kind).map((d) => d.value.trim()).filter(Boolean);
    const found = [
        ...(name && company ? [{ label: 'Contact person', value: name, kind: 'name' }] : []),
        ...of('email').map((value) => ({ label: 'Email', value, kind: 'email' })),
        ...of('website').map((value) => ({ label: 'Website', value, kind: 'website' }))
    ].filter((d) => !form.extra.some((e) => same(e.value, d.value)));
    return {
        ...form,
        company: form.company.trim() ? form.company : company || name,
        phones: addNew(form.phones, of('phone').flatMap(numbersIn)),
        addresses: addAddress(form.addresses, of('address').join(', ')),
        extra: [...form.extra, ...found]
    };
}

// Several values of one kind, with "+ Add More" in the row of the last one.
// renderInput({ id, value, onChange, name, buttons }) draws one of them.
function ManyField({ id, label, empty, values, onChange, renderInput }) {
    return (
        <Field label={label} htmlFor={id} className="span-2">
            <div className="card-edit-rows">
                {values.map((value, i) => {
                    const name = i === 0 ? label : `${label} ${i + 1}`;
                    const buttons = (
                        <>
                            {values.length > 1 && <button type="button" className="icon-btn danger" onClick={() => onChange(values.filter((_, j) => j !== i))} title="Remove" aria-label={`Remove ${name}`}><X /></button>}
                            {i === values.length - 1 && <button type="button" className="btn card-add-more" onClick={() => onChange([...values, empty])} aria-label={`Add more: ${label}`}><Plus /> Add More</button>}
                        </>
                    );
                    return <div key={i}>{renderInput({ id: i === 0 ? id : undefined, value, name, buttons, onChange: (next) => onChange(values.map((v, j) => (j === i ? next : v))) })}</div>;
                })}
            </div>
        </Field>
    );
}

// Choose a salesperson from the list, or type any other name.
export function SalespersonSelect({ id, value, onChange, salespersons }) {
    return (
        <ComboInput id={id} value={value} onChange={onChange} options={salespersons.map((sp) => sp.fullName)} maxLength={150} placeholder="Choose from the list or type a name" />
    );
}

// The party's details typed by hand; a card photo is optional and fills the empty fields.
export default function CardForm({ onSaved, salespersons }) {
    const [form, setForm] = useState(EMPTY_FORM);
    const [reading, setReading] = useState({});
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);
    const scanIds = useRef({ frontImage: 0, backImage: 0 }); // a newer photo or Clear drops an older result

    const put = (key) => (value) => { if (key === 'company') setError(''); setForm((f) => ({ ...f, [key]: value })); };
    const set = (key) => (e) => put(key)(e.target.value);
    const setExtra = (i, key) => (e) => setForm((f) => ({ ...f, extra: f.extra.map((d, j) => (j === i ? { ...d, [key]: e.target.value } : d)) }));

    const reset = () => {
        for (const { key } of SIDES) scanIds.current[key] += 1;
        setReading({});
        setForm(EMPTY_FORM);
        setError('');
    };

    const setPhoto = (key) => async (value, sharp) => {
        const id = ++scanIds.current[key];
        put(key)(value);
        setReading((r) => ({ ...r, [key]: Boolean(value) }));
        if (!value) return;
        try {
            const result = await scanCard(value, sharp);
            if (id !== scanIds.current[key]) return;
            setForm((f) => fillFromCard(f, result));
            setError('');
            showToast('Card read: check the filled details');
        } catch (err) {
            if (id === scanIds.current[key]) showToast(`The photo is added, but could not be read: ${err.message}`, 'error');
        } finally {
            if (id === scanIds.current[key]) setReading((r) => ({ ...r, [key]: false }));
        }
    };

    const save = async (event) => {
        event.preventDefault();
        if (!form.company.trim()) { setError('Enter the party / company name'); return; }
        setSaving(true);
        try {
            const card = await cardsApi.create({
                source: 'form',
                frontImage: form.frontImage,
                backImage: form.backImage,
                name: '',
                company: form.company.trim(),
                nickname: form.nickname.trim(),
                salesperson: form.salesperson.trim(),
                notes: form.notes.trim(),
                details: [
                    ...form.phones.map((value) => ({ label: 'Contact number', value, kind: 'phone' })),
                    ...form.addresses.map((a) => addressDetail(a)),
                    ...form.extra.map((d) => ({ ...d, label: d.label.trim() || 'Detail' }))
                ].map((d) => ({ ...d, value: d.value.trim() })).filter((d) => d.value)
            });
            const failed = await saveFiles(card.id, form.files);
            if (failed.length) showToast(`Details saved, but not these files: ${failed.join(', ')}. Add them again with Edit.`, 'error');
            else showToast('Details saved');
            reset();
            onSaved();
        } catch (err) {
            showToast(err.message, 'error');
        } finally {
            setSaving(false);
        }
    };

    const isReading = Object.values(reading).some(Boolean);
    return (
        <form className="card card-scan-panel" onSubmit={save}>
            <fieldset disabled={saving} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
                <h3 className="card-form-title">Visiting Card (optional)</h3>
                <div className="card-photos compact">
                    {SIDES.map(({ key, label }) => <PhotoSlot key={key} label={label} value={form[key]} onChange={setPhoto(key)} disabled={saving} />)}
                </div>
                {isReading && <p className="card-scan-status"><Loader2 className="spin" /> Reading the card... (a few seconds)</p>}

                <div className="form-grid" style={{ marginTop: 18 }}>
                    <Field label="Party / Company Name" required htmlFor="card-company" error={error}><input id="card-company" className="input" maxLength={200} value={form.company} onChange={set('company')} /></Field>
                    <Field label="Nick Name" htmlFor="card-nickname"><input id="card-nickname" className="input" maxLength={150} placeholder="Short or other name" value={form.nickname} onChange={set('nickname')} /></Field>
                    <ManyField id="card-phone" label="Contact Number" empty="" values={form.phones} onChange={put('phones')}
                        renderInput={({ id, value, name, buttons, onChange }) => (
                            <div className="card-many-row">
                                <input id={id} className="input" type="tel" value={value} aria-label={name} placeholder={id ? '' : name} onChange={(e) => onChange(e.target.value)} />
                                {buttons}
                            </div>
                        )} />
                    <ManyField id="card-address" label="Address" empty={EMPTY_ADDRESS} values={form.addresses} onChange={put('addresses')}
                        renderInput={({ id, value, name, buttons, onChange }) => <AddressInput id={id} label={name} value={value} onChange={onChange} side={buttons} />} />
                    <Field label="Visited By / Sales Person Name" htmlFor="card-salesperson" className="span-2">
                        <SalespersonSelect id="card-salesperson" value={form.salesperson} onChange={put('salesperson')} salespersons={salespersons} />
                    </Field>
                    <FilesInput added={form.files} onAdded={put('files')} disabled={saving} />
                    <Field label="Remarks" htmlFor="card-remarks" className="span-2">
                        <textarea id="card-remarks" className="textarea" rows={3} value={form.notes} onChange={set('notes')} />
                    </Field>
                    <div className="card-edit-rows span-2">
                        {form.extra.map((d, i) => (
                            <div className="card-edit-row" key={i}>
                                <input className="input card-edit-label" placeholder="Label" value={d.label} onChange={setExtra(i, 'label')} aria-label="Label" />
                                <input className="input" placeholder="Detail" value={d.value} onChange={setExtra(i, 'value')} aria-label={d.label || 'Detail'} />
                                <button type="button" className="icon-btn danger" onClick={() => setForm((f) => ({ ...f, extra: f.extra.filter((_, j) => j !== i) }))} title="Remove" aria-label={`Remove ${d.label || 'detail'}`}><X /></button>
                            </div>
                        ))}
                        <button type="button" className="btn btn-sm" onClick={() => setForm((f) => ({ ...f, extra: [...f.extra, { label: '', value: '', kind: 'text' }] }))}><Plus /> Add other detail (email, GSTIN...)</button>
                    </div>
                </div>
                <div className="card-editor-footer" style={{ marginTop: 16 }}>
                    <button type="button" className="btn" onClick={reset}>Clear</button>
                    <button type="submit" className="btn btn-primary">{saving ? 'Saving...' : 'Save details'}</button>
                </div>
            </fieldset>
        </form>
    );
}
