import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { adminApi } from '../../api';
import { ErrorState, Field, Loading, Modal, useConfirm } from '../../components/ui';
import { showToast } from '../../utils/helpers';

const COLUMNS = [
    { key: 'view', label: 'See' },
    { key: 'add', label: 'Add' },
    { key: 'edit', label: 'Edit' },
    { key: 'delete', label: 'Delete' },
    { key: 'upload', label: 'Upload Excel' }
];

function NewRoleModal({ roles, onClose, onCreate }) {
    const [name, setName] = useState('');
    const [copyFrom, setCopyFrom] = useState('member');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);

    const submit = async (event) => {
        event.preventDefault();
        setError('');
        setBusy(true);
        try {
            await onCreate({ name, permissions: roles.find((r) => r.id === copyFrom)?.permissions || {} });
        } catch (err) {
            setError(err.message);
            setBusy(false);
        }
    };

    return (
        <Modal
            as="form"
            size="sm"
            title="New role"
            onClose={onClose}
            onSubmit={submit}
            footer={(
                <>
                    <button type="button" className="btn" onClick={onClose}>Cancel</button>
                    <button type="submit" className="btn btn-primary" disabled={busy || !name.trim()}>{busy ? 'Creating...' : 'Create role'}</button>
                </>
            )}
        >
            {error && <div className="alert error" role="alert" style={{ marginBottom: 14 }}><span>{error}</span></div>}
            <div className="form-grid" style={{ gap: 14 }}>
                <Field label="Role name" required htmlFor="role-new-name" className="span-2">
                    <input id="role-new-name" className="input" maxLength={60} placeholder="e.g. Sales Manager" value={name} onChange={(e) => setName(e.target.value)} />
                </Field>
                <Field label="Start with" htmlFor="role-copy" hint="You can change every tick afterwards." className="span-2">
                    <select id="role-copy" className="select" value={copyFrom} onChange={(e) => setCopyFrom(e.target.value)}>
                        {roles.filter((r) => r.permissions).map((r) => <option key={r.id} value={r.id}>Same as {r.name}</option>)}
                        <option value="">Nothing ticked</option>
                    </select>
                </Field>
            </div>
        </Modal>
    );
}

// One role at a time: a row per section, a tick for each thing the role may do there.
export default function RolesTab() {
    const confirm = useConfirm();
    const [roles, setRoles] = useState(null);
    const [sections, setSections] = useState([]);
    const [loadError, setLoadError] = useState('');
    const [selectedId, setSelectedId] = useState('member');
    const [draft, setDraft] = useState(null); // { name, permissions } once something is changed
    const [creating, setCreating] = useState(false);
    const [busy, setBusy] = useState(false);

    const load = () => {
        setLoadError('');
        adminApi.listRoles()
            .then((r) => { setRoles(r.roles); setSections(r.sections); })
            .catch((err) => setLoadError(err.message));
    };
    useEffect(load, []);

    if (loadError) return <ErrorState message={loadError} onRetry={load} />;
    if (!roles) return <Loading label="Loading roles..." />;

    const role = roles.find((r) => r.id === selectedId) || roles[0];
    const locked = role.id === 'admin';
    const { name, permissions } = draft || role;

    const choose = async (id) => {
        if (id === role.id) return;
        if (draft && !(await confirm({ title: 'Leave without saving?', message: `Your changes to ${role.name} are not saved.`, confirmLabel: 'Leave', danger: true }))) return;
        setDraft(null);
        setSelectedId(id);
    };

    const change = (section, action, value) => {
        const next = { ...permissions[section], [action]: value };
        if (action === 'view' && !value) COLUMNS.forEach(({ key }) => { next[key] = false; }); // hidden means no access at all
        if (action !== 'view' && value) next.view = true;
        setDraft({ name, permissions: { ...permissions, [section]: next } });
    };

    const save = async () => {
        setBusy(true);
        try {
            const result = await adminApi.updateRole(role.id, { name, permissions });
            setRoles(result.roles);
            setDraft(null);
            showToast('Role saved');
        } catch (err) {
            showToast(err.message, 'error');
        } finally {
            setBusy(false);
        }
    };

    const create = async (data) => {
        const result = await adminApi.createRole(data);
        setRoles(result.roles);
        setDraft(null);
        setSelectedId(result.id);
        setCreating(false);
        showToast('Role created. Tick what it can do, then save');
    };

    const remove = async () => {
        if (!(await confirm({ title: `Delete ${role.name}?`, message: 'The role is removed. No records are deleted.', confirmLabel: 'Delete role', danger: true }))) return;
        try {
            const result = await adminApi.deleteRole(role.id);
            setRoles(result.roles);
            setDraft(null);
            setSelectedId('member');
            showToast('Role deleted');
        } catch (err) {
            showToast(err.message, 'error');
        }
    };

    const cell = (section, { key, label }) => {
        if (!section.actions.includes(key)) return <span className="muted" aria-hidden="true">–</span>;
        const value = locked ? (key === 'edit' ? 'all' : true) : permissions[section.key][key];
        const ariaLabel = `${label}: ${section.label}`;
        if (key === 'edit') {
            return (
                <select className="select role-edit" aria-label={ariaLabel} disabled={locked} value={value || ''} onChange={(e) => change(section.key, 'edit', e.target.value || false)}>
                    <option value="">No</option>
                    <option value="own">Only their own</option>
                    <option value="all">Everyone&apos;s</option>
                </select>
            );
        }
        return <input type="checkbox" className="role-check" aria-label={ariaLabel} disabled={locked} checked={value} onChange={(e) => change(section.key, key, e.target.checked)} />;
    };

    return (
        <div className="card settings-card">
            <div className="settings-card-head">
                <h3>Roles</h3>
                <p>Pick a role, tick what it can do, and save. Then give the role to people in the Users tab.</p>
            </div>
            <div className="settings-card-body">
                <div className="role-picker" role="group" aria-label="Roles">
                    {roles.map((r) => (
                        <button key={r.id} type="button" className={`btn btn-sm ${r.id === role.id ? 'btn-primary' : ''}`} aria-pressed={r.id === role.id} onClick={() => choose(r.id)}>
                            {r.name} ({r.userCount})
                        </button>
                    ))}
                    <button type="button" className="btn btn-sm btn-ghost" onClick={() => setCreating(true)}><Plus /> New role</button>
                </div>

                {locked ? (
                    <p className="muted" style={{ marginBottom: 12 }}>Admin can always do everything, including users and roles. It cannot be changed, so you can&apos;t lock yourself out.</p>
                ) : (
                    <Field label="Role name" htmlFor="role-name" className="role-name">
                        <input id="role-name" className="input" maxLength={60} value={name} onChange={(e) => setDraft({ name: e.target.value, permissions })} />
                    </Field>
                )}

                <div className="table-wrap">
                    <table className="table role-table">
                        <thead>
                            <tr><th>Section</th>{COLUMNS.map((c) => <th key={c.key}>{c.label}</th>)}</tr>
                        </thead>
                        <tbody>
                            {sections.map((section) => (
                                <tr key={section.key}>
                                    <td><div className="cell-main">{section.label}</div>{section.hint && <div className="cell-sub">{section.hint}</div>}</td>
                                    {COLUMNS.map((c) => <td key={c.key}>{cell(section, c)}</td>)}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
            {!locked && (
                <div className="settings-card-foot">
                    {!role.builtIn && <button type="button" className="btn btn-ghost" style={{ marginRight: 'auto' }} onClick={remove}><Trash2 /> Delete role</button>}
                    {draft && <button type="button" className="btn" onClick={() => setDraft(null)}>Undo changes</button>}
                    <button type="button" className="btn btn-primary" disabled={!draft || busy || !name.trim()} onClick={save}>{busy ? 'Saving...' : 'Save role'}</button>
                </div>
            )}
            {creating && <NewRoleModal roles={roles} onClose={() => setCreating(false)} onCreate={create} />}
        </div>
    );
}
