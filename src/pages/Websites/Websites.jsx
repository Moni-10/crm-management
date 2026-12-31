import { useMemo, useState } from 'react';
import RecordView from '../../components/record/RecordView';
import RecordShareMenu from '../../components/record/RecordShareMenu';
import { useSearchParams } from 'react-router-dom';
import { useLinkedSearch } from '../../hooks/useLinkedSearch';
import { AppWindow, Eye, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { websitesApi } from '../../api';
import { EmptyState, ErrorState, Field, Loading, Modal, PageHeader, useConfirm } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useLoad } from '../../hooks/useLoad';
import { formatDate, showToast } from '../../utils/helpers';
import { canCreate, canDelete, canEdit } from '../../utils/roleCheck';

const EMPTY = { name: '', url: '', renewalDate: '', notes: '' };

// Every detail of a website, for the View sheet and the Share message.
const websiteDetails = (w) => [
    { label: 'Name', value: w.name },
    { label: 'Link', value: w.url, kind: 'web' },
    { label: 'Renewal date', value: w.renewalDate ? formatDate(w.renewalDate) : '' },
    { label: 'Notes', value: w.notes }
];

// People type "example.com"; a link needs the https:// in front.
const toLink = (url) => (/^https?:\/\//i.test(url) ? url : `https://${url}`);

function WebsiteForm({ website, onClose, onSaved }) {
    const editing = Boolean(website);
    const [form, setForm] = useState(() => ({ ...EMPTY, ...website }));
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const set = (key) => (event) => setForm((f) => ({ ...f, [key]: event.target.value }));

    const submit = async (event) => {
        event.preventDefault();
        const name = form.name.trim();
        if (!name) return setError('Enter the website name');
        setError('');
        setBusy(true);
        try {
            const data = { ...form, name, url: form.url.trim() };
            const record = editing ? await websitesApi.update(data) : await websitesApi.create(data);
            showToast(editing ? 'Website updated' : 'Website added');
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
            size="sm"
            title={editing ? 'Edit website' : 'Add website'}
            onClose={onClose}
            onSubmit={submit}
            footer={(
                <>
                    <button type="button" className="btn" onClick={onClose}>Cancel</button>
                    <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving...' : editing ? 'Save changes' : 'Add website'}</button>
                </>
            )}
        >
            <div className="form-grid">
                <Field label="Name" required error={error} htmlFor="ws-name" className="span-2"><input id="ws-name" className="input" maxLength={200} value={form.name} onChange={set('name')} /></Field>
                <Field label="Website link" htmlFor="ws-url" className="span-2"><input id="ws-url" className="input" inputMode="url" maxLength={500} placeholder="e.g. www.example.com" value={form.url} onChange={set('url')} /></Field>
                <Field label="Renewal date" hint="When the domain or hosting is due" htmlFor="ws-renewal" className="span-2"><input id="ws-renewal" className="input" type="date" value={form.renewalDate} onChange={set('renewalDate')} /></Field>
                <Field label="Notes" htmlFor="ws-notes" className="span-2"><textarea id="ws-notes" className="textarea" rows={3} value={form.notes} onChange={set('notes')} /></Field>
            </div>
        </Modal>
    );
}

export default function Websites() {
    const confirm = useConfirm();
    const { user } = useAuth();
    const [searchParams] = useSearchParams();
    const { data: websites, loading, error, reload } = useLoad(() => websitesApi.list());
    const [query, setQuery] = useState(() => searchParams.get('q') || '');
    useLinkedSearch(setQuery);
    const [editing, setEditing] = useState(null); // a website, or 'new'
    const [viewing, setViewing] = useState(null); // website whose details are open (read-only)

    const visible = useMemo(() => {
        const words = query.toLowerCase().split(/\s+/).filter(Boolean);
        return (websites || []).filter((w) => {
            const haystack = [w.name, w.url, w.notes].join(' ').toLowerCase();
            return words.every((word) => haystack.includes(word));
        });
    }, [websites, query]);

    const remove = async (website) => {
        if (!(await confirm({ title: `Delete ${website.name}?`, message: 'It is removed from this list. The website itself is not affected.', confirmLabel: 'Delete', danger: true }))) return;
        try {
            await websitesApi.remove(website.id);
            showToast('Website deleted');
            reload({ silent: true });
        } catch (err) {
            showToast(err.message, 'error');
        }
    };

    if (error) return <ErrorState message={error} onRetry={reload} />;
    if (loading && !websites) return <Loading label="Loading websites..." />;

    const addButton = canCreate(user, 'websites') && <button type="button" className="btn btn-primary" onClick={() => setEditing('new')}><Plus /> Add website</button>;

    return (
        <div>
            <PageHeader title="Websites" subtitle={`${websites.length} website${websites.length === 1 ? '' : 's'}`}>{addButton}</PageHeader>

            {websites.length > 0 && (
                <div className="toolbar">
                    <div className="search-field grow">
                        <Search aria-hidden="true" />
                        <input className="input" placeholder="Search by name, link or notes" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search websites" />
                    </div>
                </div>
            )}

            <div className="card">
                {visible.length === 0 ? (
                    <EmptyState icon={AppWindow} title={websites.length ? 'No websites match' : 'No websites yet'} action={!websites.length && addButton}>
                        {websites.length ? 'Try a different search.' : 'Keep a list of your websites here.'}
                    </EmptyState>
                ) : (
                    <div className="table-wrap">
                        <table className="table stack">
                            <thead><tr><th>Name</th><th>Link</th><th>Renewal date</th><th>Notes</th><th className="actions">Actions</th></tr></thead>
                            <tbody>
                                {visible.map((w) => (
                                    <tr key={w.id}>
                                        <td data-label="Name" className="cell-main">{w.name}</td>
                                        <td data-label="Link" style={{ overflowWrap: 'anywhere' }}>{w.url ? <a href={toLink(w.url)} target="_blank" rel="noreferrer">{w.url}</a> : '-'}</td>
                                        <td data-label="Renewal date" style={{ whiteSpace: 'nowrap' }}>{formatDate(w.renewalDate) || '-'}</td>
                                        <td data-label="Notes" style={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{w.notes || '-'}</td>
                                        <td className="actions">
                                            <div className="row-actions">
                                                <button type="button" className="icon-btn" onClick={() => setViewing(w)} title="View details" aria-label={`View ${w.name}`}><Eye /></button>
                                                <RecordShareMenu title={w.name} rows={websiteDetails(w)} />
                                                {canEdit(user, 'websites', w) && <button type="button" className="icon-btn" onClick={() => setEditing(w)} title="Edit" aria-label={`Edit ${w.name}`}><Pencil /></button>}
                                                {canDelete(user, 'websites') && <button type="button" className="icon-btn danger" onClick={() => remove(w)} title="Delete" aria-label={`Delete ${w.name}`}><Trash2 /></button>}
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {viewing && (
                <RecordView
                    title={viewing.name}
                    rows={websiteDetails(viewing)}
                    onClose={() => setViewing(null)}
                    onEdit={canEdit(user, 'websites', viewing) ? () => { setEditing(viewing); setViewing(null); } : null}
                    onDelete={canDelete(user, 'websites') ? () => { const v = viewing; setViewing(null); remove(v); } : null}
                />
            )}
            {editing && (
                <WebsiteForm
                    website={editing === 'new' ? null : editing}
                    onClose={() => setEditing(null)}
                    onSaved={(record) => { if (record) setEditing(record); reload({ silent: true }); }}
                />
            )}
        </div>
    );
}
