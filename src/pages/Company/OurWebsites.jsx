import { useState } from 'react';
import { ExternalLink, Globe2, Pencil, Plus, Trash2 } from 'lucide-react';
import { ourWebsitesApi } from '../../api';
import { EmptyState, ErrorState, Field, Loading, Modal, PageHeader, useConfirm } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useLoad } from '../../hooks/useLoad';
import { showToast } from '../../utils/helpers';
import { isAdmin } from '../../utils/roleCheck';

const hostOf = (url) => {
    try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; }
};

function WebsiteForm({ site, onClose, onSaved }) {
    const editing = Boolean(site);
    const [form, setForm] = useState(() => ({ name: site?.name || '', url: site?.url || '' }));
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

    const submit = async (event) => {
        event.preventDefault();
        if (!form.url.trim()) return setError('Enter the website link');
        setBusy(true);
        setError('');
        try {
            const record = editing ? await ourWebsitesApi.update({ id: site.id, ...form }) : await ourWebsitesApi.create(form);
            showToast(editing ? 'Website updated' : 'Website added');
            // The form stays open on the saved record, so the next save updates it.
            if (record?.id) setForm((f) => ({ ...f, id: record.id }));
            onSaved(record);
        } catch (err) {
            setError(err.message);
            setBusy(false);
        }
    };

    return (
        <Modal
            as="form"
            size="sm"
            title={editing ? 'Edit website' : 'Add website'}
            onClose={onClose}
            onSubmit={submit}
            footer={<><button type="button" className="btn" onClick={onClose}>Cancel</button><button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving...' : editing ? 'Save changes' : 'Add website'}</button></>}
        >
            <div className="form-grid">
                <Field label="Website link" required error={error} htmlFor="ow-url" className="span-2"><input id="ow-url" className="input" inputMode="url" maxLength={500} placeholder="e.g. www.example.com" value={form.url} onChange={set('url')} autoFocus /></Field>
                <Field label="Name" hint="Leave empty to use the website address" htmlFor="ow-name" className="span-2"><input id="ow-name" className="input" maxLength={200} placeholder="e.g. Mohindra Roto" value={form.name} onChange={set('name')} /></Field>
            </div>
        </Modal>
    );
}

export default function OurWebsites() {
    const confirm = useConfirm();
    const { user } = useAuth();
    const admin = isAdmin(user);
    const { data: sites, loading, error, reload } = useLoad(() => ourWebsitesApi.list());
    const [editing, setEditing] = useState(null); // a site, or 'new'

    const remove = async (site) => {
        if (!(await confirm({ title: `Remove ${site.name}?`, message: 'It is removed from this list. The website itself is not affected.', confirmLabel: 'Remove', danger: true }))) return;
        try {
            await ourWebsitesApi.remove(site.id);
            showToast('Website removed');
            reload({ silent: true });
        } catch (err) {
            showToast(err.message, 'error');
        }
    };

    if (error) return <ErrorState message={error} onRetry={reload} />;
    if (loading && !sites) return <Loading label="Loading websites..." />;

    const addButton = admin && <button type="button" className="btn btn-primary" onClick={() => setEditing('new')}><Plus /> Add website</button>;

    return <div className="company-profile-page">
        <PageHeader title="Our Websites" subtitle={`${sites.length} live website${sites.length === 1 ? '' : 's'}`}>{addButton}</PageHeader>
        {sites.length === 0 ? (
            <div className="card"><EmptyState icon={Globe2} title="No websites yet" action={addButton}>Add the company websites here.</EmptyState></div>
        ) : (
            <div className="our-websites-grid">
                {sites.map((site) => (
                    <div key={site.id} className="company-profile-card our-website-card">
                        <a className="our-website-link" href={site.url} target="_blank" rel="noopener noreferrer">
                            <Globe2 className="our-website-icon" />
                            <div className="our-website-text">
                                <strong>{site.name}</strong>
                                <span>{hostOf(site.url)}</span>
                            </div>
                            <span className="our-website-live">Live</span>
                            <ExternalLink className="our-website-open" />
                        </a>
                        {admin && (
                            <div className="our-website-actions">
                                <button type="button" className="icon-btn" onClick={() => setEditing(site)} title="Edit" aria-label={`Edit ${site.name}`}><Pencil /></button>
                                <button type="button" className="icon-btn danger" onClick={() => remove(site)} title="Remove" aria-label={`Remove ${site.name}`}><Trash2 /></button>
                            </div>
                        )}
                    </div>
                ))}
            </div>
        )}
        {editing && <WebsiteForm site={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={(record) => { if (record) setEditing(record); reload({ silent: true }); }} />}
    </div>;
}
