import { useState } from 'react';
import { Building2, Calculator, CheckCircle2, Crown, Edit2, Factory, Handshake, Mail, MapPin, Phone, Plus, Settings, Trash2, TrendingUp, Users, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

const makeMember = (id, name, designation, department, phone, email) => ({ id, name, designation, department, phone, email, location: 'New Delhi, India' });
const INITIAL = {
    Owners: [{ ...makeMember(1, 'S. Mohinder Singh', 'Founder', 'Owners', '+91 99884 40777', 'mohinder@mohindraroto.com'), photo: '/founder.png' }, { ...makeMember(2, 'Azadvinder Singh', 'Co-Founder', 'Owners', '+91 98100 11001', 'azad@mohindraroto.com'), photo: '/co-founder.png' }],
    Technical: [
        makeMember(101, 'Vedant Tripathi', 'Digital Marketing Expert', 'Technical', '+91 97119 49125', 'vedant.mohindra@gmail.com'),
        makeMember(102, 'Nishu Kashyap', 'Full Stack Developer', 'Technical', '+91 96509 16417', 'nishu.mohindra@gmail.com'),
        makeMember(103, 'Laxmi Singh', 'WordPress Developer', 'Technical', '+91 78270 31907', 'laxmi.mohindra20@gmail.com'),
        makeMember(104, 'Bhupender Singh', 'SEO Intern', 'Technical', '+91 88263 02494', ''),
        makeMember(105, 'Karamjeet Kaur', 'SEO Intern', 'Technical', '+91 84473 03052', ''),
    ],
    Sales: [
        makeMember(201, 'Jaspal', 'Sales Manager', 'Sales', '', ''),
        makeMember(202, 'Pooja', 'Sales Executive', 'Sales', '+91 99117 04878', 'pooja.mohindra15@gmail.com'),
        makeMember(203, 'Aman', 'Sales Executive', 'Sales', '+91 99999 02440', 'amandeep.mohindra@gmail.com'),
        makeMember(204, 'Neha Khan', 'Sales Executive', 'Sales', '+91 98116 12627', 'nehakhan.mohindra@gmail.com'),
        makeMember(205, 'Neha Mishra', 'Sales Executive', 'Sales', '+91 70071 33978', 'nehamishra.mohindra@gmail.com'),
        makeMember(206, 'Muskan', 'Sales Executive - Website Enquiry', 'Sales', '+91 92660 28692', 'muskanmohindra13@gmail.com'),
        makeMember(207, 'Rajwant', 'Sales Executive', 'Sales', '+91 99904 89840', 'rajwantmohindara1612@gmail.com'),
        makeMember(208, 'Renu', 'Sales Executive', 'Sales', '+91 92126 58395', 'renu.mohindra1995@gmail.com'),
        makeMember(209, 'Satish Yadav', 'Sales Executive', 'Sales', '+91 95822 01702', 'satish.mohindra2001@gmail.com'),
        makeMember(210, 'Swati', 'Sales Executive - Foreign Clients', 'Sales', '+91 95828 82655', 'swatimohindra7@gmail.com'),
        makeMember(211, 'Uma', 'Sales Executive', 'Sales', '+91 83770 89044', 'uma.mohindra26@gmail.com'),
        makeMember(212, 'Anuj Chauhan', 'Sales Executive', 'Sales', '+91 88515 36234', ''),
    ],
    Accounts: [
        makeMember(301, 'Mukesh', 'Accountant', 'Accounts', '+91 93193 84830', ''),
    ],
};
const EMPTY = { name: '', designation: '', phone: '', email: '', location: 'New Delhi, India', photo: '' };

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
    const total = Object.values(teams).reduce((sum, list) => sum + list.length, 0);
    const add = (department) => { if (!isAdmin) return; setForm(EMPTY); setDialog({ department, mode: 'add' }); };
    const edit = (person) => { if (!isAdmin) return; setForm({ name: person.name, designation: person.designation, phone: person.phone, email: person.email, location: person.location, photo: person.photo || '' }); setDialog({ department: person.department, mode: 'edit', id: person.id }); };
    const choosePhoto = (event) => {
        const file = event.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (e) => {
            const result = e.target?.result;
            if (result) setForm(current => ({ ...current, photo: result }));
        };
        reader.readAsDataURL(file);
    };
    const remove = (person) => { if (!isAdmin) return; setTeams(current => ({ ...current, [person.department]: current[person.department].filter(item => item.id !== person.id) })); };
    const save = (event) => {
        event.preventDefault();
        setTeams(current => ({ ...current, [dialog.department]: dialog.mode === 'edit' ? current[dialog.department].map(item => item.id === dialog.id ? { ...item, ...form } : item) : [...current[dialog.department], { ...form, id: Date.now(), department: dialog.department }] }));
        setDialog(null);
    };

    return <div className="team-page">
        <section className="team-banner"><div><span>Our people • Our strength • Our success</span><h1>Mohindra Mechanical Works</h1><p>One team building reliable machinery and lasting customer relationships.</p></div></section>
        <section className="team-kpis">
            <div><i><Users /></i><strong>{total}</strong><span>Total Employees</span></div><div><i><Building2 /></i><strong>{teams.Owners.length}</strong><span>Company Owners</span></div><div><i><Settings /></i><strong>{teams.Technical.length}</strong><span>Technical Staff</span></div><div><i><Handshake /></i><strong>{teams.Sales.length}</strong><span>Sales Team</span></div>
        </section>
        <div className="team-board">
            <section className="team-panel owner-panel"><header><div><Crown /><h2>Company Owners</h2></div></header><div className="owner-list">
                {teams.Owners.map(person => <article key={person.id}><img src={person.photo || '/founder.png'} alt={`${person.name} profile`} /><div><h3>{person.name}</h3><b>{person.designation}</b><a href={`mailto:${person.email}`}><Mail />{person.email}</a><a href={`tel:${person.phone}`}><Phone />{person.phone}</a><span><MapPin />{person.location}</span></div><Actions person={person} onEdit={edit} onDelete={remove} isAdmin={isAdmin} /></article>)}
            </div></section>
            {['Technical', 'Sales', 'Accounts'].map(department => <section className="team-panel department-panel" key={department}><header><div>{department === 'Technical' ? <Settings /> : department === 'Accounts' ? <Calculator /> : <TrendingUp />}<h2>{department} Department</h2></div>{isAdmin && <button onClick={() => add(department)}><Plus /> Add</button>}</header><div className="team-card-list">{teams[department].map(person => <article key={person.id} style={{ display: 'flex', gap: '12px', padding: '12px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--surface)', transition: 'all 0.2s', cursor: 'pointer' }} onMouseEnter={(e) => e.currentTarget.style.boxShadow = '0 2px 8px rgba(0,0,0,0.1)'} onMouseLeave={(e) => e.currentTarget.style.boxShadow = 'none'}><div style={{ flexShrink: 0 }}>{person.photo ? <div style={{ width: '60px', height: '60px', borderRadius: '50%', overflow: 'hidden' }}><img src={person.photo} alt={`${person.name} profile`} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /></div> : <div className="team-avatar-placeholder" style={{ width: '60px', height: '60px', fontSize: '24px' }}>{person.name.split(' ').map(part => part[0]).slice(0, 2).join('').toUpperCase()}</div>}</div><div className="team-card-info"><div style={{ marginBottom: '4px' }}><h3 style={{ margin: 0, fontSize: '14px', fontWeight: 700 }}>{person.name}</h3><p style={{ margin: '2px 0 0', fontSize: '12px', color: 'var(--text-1)', fontWeight: 700 }}>{person.designation}</p></div><div style={{ fontSize: '11px', display: 'flex', flexDirection: 'column', gap: '2px', color: 'var(--primary)' }}>{person.phone ? <a href={`tel:${person.phone}`} style={{ display: 'flex', alignItems: 'center', gap: '4px', color: 'var(--primary)', textDecoration: 'none' }}><Phone size={12} />{person.phone}</a> : <span style={{ display: 'flex', alignItems: 'center', gap: '4px', margin: '4px 0', color: 'var(--text-3)' }}><Phone size={12} />Number not added</span>}{person.email && <a href={`mailto:${person.email}`} style={{ display: 'flex', alignItems: 'center', gap: '4px', color: 'var(--primary)', textDecoration: 'none' }}><Mail size={12} />{person.email}</a>}<span style={{ display: 'flex', alignItems: 'center', gap: '4px', color: 'var(--text-2)' }}><MapPin size={12} />{department}</span></div></div><div style={{ display: 'flex', gap: '4px', flexDirection: 'column', justifyContent: 'center' }}><Actions person={person} onEdit={edit} onDelete={remove} isAdmin={isAdmin} /></div></article>)}</div></section>)}
            <section className="team-highlights"><div><Users /><strong>A Strong Team</strong><span>Builds a Stronger Future</span></div><div><h3><Factory /> Company Highlights</h3><p><CheckCircle2 /> Skilled & dedicated team</p><p><CheckCircle2 /> Excellence in manufacturing</p><p><CheckCircle2 /> Innovation & growth</p></div></section>
        </div>
        {dialog && <div className="team-dialog-backdrop" onMouseDown={e => e.target === e.currentTarget && setDialog(null)}><div className="team-dialog"><header><div><span>{dialog.department} department</span><h2>{dialog.mode === 'edit' ? 'Edit member details' : 'Add new member'}</h2></div><button onClick={() => setDialog(null)}><X /></button></header><form onSubmit={save}><div className="team-photo-field"><div className="team-photo-preview">{form.photo ? <img src={form.photo} alt="Preview" /> : <Users />}</div><label>Profile photo<input type="file" accept="image/*" onChange={choosePhoto} /><span>Choose image</span></label></div><div className="team-form-grid"><label>Full name<input required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></label><label>Designation<input required value={form.designation} onChange={e => setForm({ ...form, designation: e.target.value })} /></label><label>Email address<input required type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></label><label>Phone number<input required value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} /></label><label className="wide">Location<input required value={form.location} onChange={e => setForm({ ...form, location: e.target.value })} /></label></div><footer><button type="button" className="btn" onClick={() => setDialog(null)}>Cancel</button><button type="submit" className="btn btn-primary">{dialog.mode === 'edit' ? 'Save changes' : 'Add member'}</button></footer></form></div></div>}
    </div>;
}
