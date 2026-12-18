import { useEffect, useMemo, useState } from 'react';
import { Building2, Calculator, CheckCircle2, Crown, Edit2, Factory, Handshake, Mail, MapPin, Phone, Plus, Settings, Trash2, TrendingUp, Users, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { MultiInput, toList } from '../../components/contact/ContactInputs';
import { joinList, showToast, splitList } from '../../utils/helpers';
import { companyApi, salespersonsApi } from '../../api';

// Photos are stored in the database, so they are shrunk to a small JPEG first.
const shrinkPhoto = (dataUrl, size = 300) => new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
        const scale = Math.min(1, size / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
});
import { INITIAL, empNumber, formatEmpId, nameKey, numbersOf } from './teamData';

const EMPTY = { empId: '', name: '', designation: '', phone: '', email: '', location: 'New Delhi, India', photo: '' };

function Actions({ person, onEdit, onDelete, isAdmin }) {
    if (!isAdmin) return null;
    return <div className="team-actions"><button onClick={() => onEdit(person)} title="Edit member"><Edit2 /></button><button className="delete" onClick={() => onDelete(person)} title="Delete member"><Trash2 /></button></div>;
}

export default function CompanyTeam() {
    const { user } = useAuth();
    const isAdmin = user?.role === 'admin';
    const [teams, setTeams] = useState(INITIAL);
    const [dialog, setDialog] = useState(null);
    const [form, setForm] = useState(EMPTY);
    const [salespersons, setSalespersons] = useState([]);
    useEffect(() => { salespersonsApi.list().then((list) => setSalespersons(Array.isArray(list) ? list : [])).catch(() => {}); }, []);
    // The saved team; the built-in list until an admin saves a change.
    useEffect(() => {
        companyApi.getTeam().then(({ team }) => { if (team) setTeams({ ...INITIAL, ...team }); }).catch(() => {});
    }, []);
    // Shows the change at once and saves it; puts the old list back if saving fails.
    const persist = async (next) => {
        const previous = teams;
        setTeams(next);
        try {
            await companyApi.saveTeam(next);
            showToast('Team saved');
            return true;
        } catch (err) {
            setTeams(previous);
            showToast(err.message || 'Could not save the team', 'error');
            return false;
        }
    };
    // The same person in Salespersons (same number, else same name): the employee ID is shared with it.
    const salespersonOf = useMemo(() => {
        const byNumber = new Map();
        const byName = new Map();
        for (const sp of salespersons) {
            numbersOf(sp.mobile).forEach((n) => byNumber.set(n, sp));
            byName.set(nameKey(sp.fullName), sp);
        }
        return (person) => numbersOf(person.phone).map((n) => byNumber.get(n)).find(Boolean) || byName.get(nameKey(person.name)) || null;
    }, [salespersons]);
    // A new member gets the next free number of the department's series (Technical 1xx, Sales 2xx, …).
    const nextEmpId = (department) => {
        const used = new Set([...Object.values(teams).flat().map((m) => empNumber(m.empId)), ...salespersons.map((sp) => empNumber(sp.employeeId))].filter((n) => n != null));
        const own = (teams[department] || []).map((m) => empNumber(m.empId)).filter((n) => n != null);
        let n = own.length ? Math.max(...own) + 1 : 1;
        while (used.has(n)) n += 1;
        return formatEmpId(n);
    };
    const empIdOf = (person) => salespersonOf(person)?.employeeId || person.empId || '';
    const total = Object.values(teams).reduce((sum, list) => sum + list.length, 0);
    const add = (department) => { if (!isAdmin) return; setForm(EMPTY); setDialog({ department, mode: 'add' }); };
    const edit = (person) => { if (!isAdmin) return; setForm({ empId: empIdOf(person), name: person.name, designation: person.designation, phone: person.phone, email: person.email, location: person.location, photo: person.photo || '' }); setDialog({ department: person.department, mode: 'edit', id: person.id }); };
    const choosePhoto = (event) => {
        const file = event.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (e) => {
            const result = e.target?.result;
            if (result) shrinkPhoto(result).then((photo) => setForm(current => ({ ...current, photo })));
        };
        reader.readAsDataURL(file);
    };
    const remove = (person) => { if (!isAdmin) return; persist({ ...teams, [person.department]: teams[person.department].filter(item => item.id !== person.id) }); };
    const save = async (event) => {
        event.preventDefault();
        // Several numbers / emails are kept comma separated.
        const member = { ...form, empId: dialog.mode === 'edit' ? form.empId : nextEmpId(dialog.department), phone: joinList(toList(form.phone)), email: joinList(toList(form.email)) };

        const list = teams[dialog.department];
        const next = { ...teams, [dialog.department]: dialog.mode === 'edit' ? list.map(item => item.id === dialog.id ? { ...item, ...member } : item) : [...list, { ...member, id: Date.now(), department: dialog.department }] };
        if (await persist(next)) setDialog(null);
    };

    return <div className="team-page">
        <section className="team-banner"><div><span>Our people • Our strength • Our success</span><h1>Mohindra Mechanical Works</h1><p>One team building reliable machinery and lasting customer relationships.</p></div></section>
        <section className="team-kpis">
            <div><i><Users /></i><strong>{total}</strong><span>Total Employees</span></div><div><i><Building2 /></i><strong>{teams.Owners.length}</strong><span>Company Owners</span></div><div><i><Settings /></i><strong>{teams.Technical.length}</strong><span>Technical Staff</span></div><div><i><Handshake /></i><strong>{teams.Sales.length}</strong><span>Sales Team</span></div>
        </section>
        <div className="team-board">
            <section className="team-panel owner-panel"><header><div><Crown /><h2>Company Owners</h2></div></header><div className="owner-list">
                {teams.Owners.map(person => <article key={person.id}><img src={person.photo || '/founder.png'} alt={`${person.name} profile`} /><div><h3>{person.name}</h3><b>{person.designation}</b>{empIdOf(person) && <span style={{ fontWeight: 700 }}>ID: {empIdOf(person)}</span>}{splitList(person.email).map(e => <a key={e} href={`mailto:${e}`}><Mail />{e}</a>)}{splitList(person.phone).map(n => <a key={n} href={`tel:${n}`}><Phone />{n}</a>)}<span><MapPin />{person.location}</span></div><Actions person={person} onEdit={edit} onDelete={remove} isAdmin={isAdmin} /></article>)}
            </div></section>
            {['Technical', 'Sales', 'Accounts'].map(department => <section className="team-panel department-panel" key={department}><header><div>{department === 'Technical' ? <Settings /> : department === 'Accounts' ? <Calculator /> : <TrendingUp />}<h2>{department} Department</h2></div>{isAdmin && <button onClick={() => add(department)}><Plus /> Add</button>}</header><div className="team-card-list">{teams[department].map(person => <article key={person.id} style={{ display: 'flex', gap: '12px', padding: '12px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--surface)', transition: 'all 0.2s', cursor: 'pointer' }} onMouseEnter={(e) => e.currentTarget.style.boxShadow = '0 2px 8px rgba(0,0,0,0.1)'} onMouseLeave={(e) => e.currentTarget.style.boxShadow = 'none'}><div style={{ flexShrink: 0 }}>{person.photo ? <div style={{ width: '60px', height: '60px', borderRadius: '50%', overflow: 'hidden' }}><img src={person.photo} alt={`${person.name} profile`} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /></div> : <div className="team-avatar-placeholder" style={{ width: '60px', height: '60px', fontSize: '24px' }}>{person.name.split(' ').map(part => part[0]).slice(0, 2).join('').toUpperCase()}</div>}</div><div className="team-card-info"><div style={{ marginBottom: '4px' }}><h3 style={{ margin: 0, fontSize: '14px', fontWeight: 700 }}>{person.name}</h3><p style={{ margin: '0' }}><span className="team-role-pill">{person.designation}</span></p>{empIdOf(person) && <span style={{ display: 'inline-block', marginTop: '4px', padding: '1px 8px', borderRadius: '999px', background: 'var(--surface-2)', border: '1px solid var(--border)', fontSize: '11px', fontWeight: 700, color: 'var(--text-2)' }}>ID: {empIdOf(person)}</span>}</div><div style={{ fontSize: '11px', display: 'flex', flexDirection: 'column', gap: '2px', color: 'var(--primary)' }}>{person.phone ? splitList(person.phone).map(n => <a key={n} href={`tel:${n}`} style={{ display: 'flex', alignItems: 'center', gap: '4px', color: 'var(--primary)', textDecoration: 'none' }}><Phone size={12} />{n}</a>) : <span style={{ display: 'flex', alignItems: 'center', gap: '4px', margin: '4px 0', color: 'var(--text-3)' }}><Phone size={12} />Number not added</span>}{splitList(person.email).map(e => <a key={e} href={`mailto:${e}`} style={{ display: 'flex', alignItems: 'center', gap: '4px', color: 'var(--primary)', textDecoration: 'none' }}><Mail size={12} />{e}</a>)}<span style={{ display: 'flex', alignItems: 'center', gap: '4px', color: 'var(--text-2)' }}><MapPin size={12} />{department}</span></div></div><div style={{ display: 'flex', gap: '4px', flexDirection: 'column', justifyContent: 'center' }}><Actions person={person} onEdit={edit} onDelete={remove} isAdmin={isAdmin} /></div></article>)}</div></section>)}
            <section className="team-highlights"><div><Users /><strong>A Strong Team</strong><span>Builds a Stronger Future</span></div><div><h3><Factory /> Company Highlights</h3><p><CheckCircle2 /> Skilled & dedicated team</p><p><CheckCircle2 /> Excellence in manufacturing</p><p><CheckCircle2 /> Innovation & growth</p></div></section>
        </div>
        {dialog && <div className="team-dialog-backdrop" onMouseDown={e => e.target === e.currentTarget && setDialog(null)}><div className="team-dialog"><header><div><span>{dialog.department} department</span><h2>{dialog.mode === 'edit' ? 'Edit member details' : 'Add new member'}</h2></div><button onClick={() => setDialog(null)}><X /></button></header><form onSubmit={save}><div className="team-photo-field"><div className="team-photo-preview">{form.photo ? <img src={form.photo} alt="Preview" /> : <Users />}</div><label>Profile photo<input type="file" accept="image/*" onChange={choosePhoto} /><span>Choose image</span></label></div><div className="team-form-grid"><label>Employee ID<input value={dialog.mode === 'edit' ? form.empId : nextEmpId(dialog.department)} readOnly disabled title="Set automatically; it cannot be changed" /></label><label>Full name<input required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></label><label>Designation<input value={form.designation} onChange={e => setForm({ ...form, designation: e.target.value })} /></label><label className="wide">Email addresses<MultiInput type="email" values={form.email} onChange={list => setForm({ ...form, email: list })} addLabel="email" /></label><label className="wide">Phone numbers<MultiInput type="tel" values={form.phone} onChange={list => setForm({ ...form, phone: list })} addLabel="number" /></label><label className="wide">Location<input value={form.location} onChange={e => setForm({ ...form, location: e.target.value })} /></label></div><footer><button type="button" className="btn" onClick={() => setDialog(null)}>Cancel</button><button type="submit" className="btn btn-primary">{dialog.mode === 'edit' ? 'Save changes' : 'Add member'}</button></footer></form></div></div>}
    </div>;
}
