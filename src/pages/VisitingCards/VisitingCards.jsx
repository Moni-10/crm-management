import { useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { User, Briefcase, Building2, ChevronRight, Contact, Globe, FileText, Mail, MapPin, Phone, ImagePlus, Loader2, MessageCircle, Pencil, Plus, RotateCw, Search, Trash2, X } from 'lucide-react';
import { cardsApi } from '../../api';
import { EmptyState, ErrorState, Loading, Modal, PageHeader, useConfirm } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useLoad } from '../../hooks/useLoad';
import { formatDate, showToast, whatsappUrl } from '../../utils/helpers';
import { canCreate, canDelete, canEdit } from '../../utils/roleCheck';
import { readCardFree } from '../../utils/cardReader';


const KIND_ICONS = { phone: Phone, email: Mail, website: Globe, address: MapPin, name: User, company: Building2, designation: Briefcase, text: ChevronRight };

const toLink = (url) => (/^https?:\/\//i.test(url) ? url : `https://${url}`);
const detailsOf = (card) => (Array.isArray(card?.details) ? card.details : []);

// Phone photos are several MB; shrink to a JPEG that is still sharp enough to read (and cheap to send and store).
export function shrinkImage(file, maxSide = 1400, quality = 0.85) {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
            const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
            const canvas = document.createElement('canvas');
            canvas.width = Math.round(img.width * scale);
            canvas.height = Math.round(img.height * scale);
            canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
            URL.revokeObjectURL(url);
            resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('This file is not an image')); };
        img.src = url;
    });
}

const MAX_PDF_BYTES = 5 * 1024 * 1024;
const isPdf = (value) => String(value || '').startsWith('data:application/pdf');

// PDFs are kept as they are (no shrinking), up to 5 MB.
export function readPdf(file) {
    return new Promise((resolve, reject) => {
        if (file.size > MAX_PDF_BYTES) { reject(new Error('The PDF is too large: keep it under 5 MB')); return; }
        const reader = new FileReader();
        reader.onload = () => {
            const url = String(reader.result || '').replace(/^data:[^;]*;/, 'data:application/pdf;');
            resolve(url);
        };
        reader.onerror = () => reject(new Error('Could not read this PDF'));
        reader.readAsDataURL(file);
    });
}

// Browsers block opening data: links directly, so open the file through a blob link.
export function openFile(dataUrl) {
    const [head, body] = dataUrl.split(',');
    const type = /^data:([^;]+)/.exec(head)?.[1] || 'application/octet-stream';
    const bytes = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type }));
    window.open(url, '_blank', 'noopener');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function PdfPreview({ value, label }) {
    return (
        <button type="button" className="card-pdf-preview" onClick={() => openFile(value)} title="Open PDF">
            <FileText /><strong>{label ? `${label} (PDF)` : 'PDF'}</strong><small>Click to open</small>
        </button>
    );
}

function PhotoSlot({ label, value, onChange, disabled }) {
    const input = useRef(null);
    const pick = async (event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        try {
            const pdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
            if (pdf) { const doc = await readPdf(file); onChange(doc, doc); return; }
            // A small copy is saved; a large one is read, since small print needs every pixel.
            const [stored, sharp] = await Promise.all([shrinkImage(file), shrinkImage(file, 3000, 0.92)]);
            onChange(stored, sharp);
        } catch (err) {
            showToast(err.message, 'error');
        }
    };
    return (
        <div className={`card-photo${value ? ' has-photo' : ''}`}>
            <span className="card-photo-label">{label}</span>
            {value ? (
                <>
                    {isPdf(value) ? <PdfPreview value={value} label={label} /> : <img src={value} alt={`${label} of the card`} />}
                    {!disabled && <button type="button" className="icon-btn card-photo-remove" onClick={() => onChange('')} title="Remove file" aria-label={`Remove ${label} file`}><X /></button>}
                </>
            ) : (
                <button type="button" className="card-photo-empty" onClick={() => input.current?.click()} disabled={disabled}>
                    <ImagePlus /><strong>Upload {label.toLowerCase()}</strong><small>Photo, scan or PDF (JPG, PNG, PDF)</small>
                </button>
            )}
            <input ref={input} type="file" accept="image/*,application/pdf,.pdf" hidden onChange={pick} />
        </div>
    );
}

// A printed phone line ("Mob: 99920 36325, 99586 12853"): each number gets a call link and a WhatsApp link.
function PhoneLine({ text }) {
    const parts = text.split(/(\+?\d[\d\s().-]{7,}\d)/);
    return (
        <span>
            {parts.map((part, i) => {
                const digits = part.replace(/\D/g, '');
                if (i % 2 === 0 || digits.length < 8) return part;
                return (
                    <span key={i} className="visiting-card-phone">
                        <a href={`tel:${part.replace(/[^\d+]/g, '')}`}>{part}</a>
                        <a href={whatsappUrl(part)} target="_blank" rel="noreferrer" className="visiting-card-wa" title="WhatsApp" aria-label={`WhatsApp ${part}`}><MessageCircle /> WhatsApp</a>
                    </span>
                );
            })}
        </span>
    );
}

// Whatever the card shows, as label: value rows. Phones, emails, websites and addresses become links.
function DetailList({ details }) {
    if (details.length === 0) return null;
    return (
        <ul className="visiting-card-lines">
            {details.map((d, i) => {
                const Icon = KIND_ICONS[d.kind];
                let value = <span>{d.value}</span>;
                if (d.kind === 'phone') value = <PhoneLine text={d.value} />;
                if (d.kind === 'email') value = <a href={`mailto:${d.value}`}>{d.value}</a>;
                if (d.kind === 'website') value = <a href={toLink(d.value)} target="_blank" rel="noreferrer">{d.value}</a>;
                if (d.kind === 'address') value = <a href={`https://www.google.com/maps/search/${encodeURIComponent(d.value)}`} target="_blank" rel="noreferrer">{d.value}</a>;
                return (
                    <li key={`${i}-${d.label}`}>
                        {Icon ? <Icon className={`visiting-card-icon-${d.kind}`} /> : <ChevronRight />}
                        <div>{d.label && <small>{d.label}</small>}<div className="visiting-card-value">{value}</div></div>
                    </li>
                );
            })}
        </ul>
    );
}

// Upload panel: each side is read as soon as its photo is added, and its details appear under that photo.
const SIDES = [{ key: 'front', image: 'frontImage', label: 'Front' }, { key: 'back', image: 'backImage', label: 'Back' }];
const EMPTY_SIDE = { scanning: false, error: '', name: '', company: '', details: [] };

function SideResult({ side, label, hasPhoto, onRetry }) {
    if (!hasPhoto) return null;
    if (side.scanning) return <p className="card-scan-status"><Loader2 className="spin" /> Reading the {label.toLowerCase()}... (the first time can take up to a minute)</p>;
    if (side.error) {
        return (
            <p className="card-editor-error" role="alert">
                {side.error}{' '}
                <button type="button" className="btn btn-sm" onClick={onRetry}><RotateCw /> Try again</button>
            </p>
        );
    }
    if (side.details.length === 0) return <p className="card-scan-tip">No text was found on the {label.toLowerCase()}.</p>;
    return <div className="card-side-details"><DetailList details={side.details} /></div>;
}

function CardScanner({ onSaved }) {
    const [images, setImages] = useState({ frontImage: '', backImage: '' });
    const [sides, setSides] = useState({ front: EMPTY_SIDE, back: EMPTY_SIDE });
    const [notes, setNotes] = useState('');
    const [saving, setSaving] = useState(false);
    const scanIds = useRef({ front: 0, back: 0 }); // a newer upload replaces the result of an older one
    const sharp = useRef({}); // large copies of the photos, for the free reader only
    const scanning = sides.front.scanning || sides.back.scanning;
    const read = SIDES.some(({ key }) => sides[key].details.length);

    const setSide = (key, patch) => setSides((all) => ({ ...all, [key]: { ...all[key], ...patch } }));

    const scan = async (key, image) => {
        const id = ++scanIds.current[key];
        if (!image) return setSide(key, EMPTY_SIDE);
        setSide(key, { ...EMPTY_SIDE, scanning: true });
        try {
            // AI reading when the server has a key; otherwise the free reader in the browser.
            let result;
            try {
                result = await cardsApi.scan({ front: image });
            } catch (err) {
                if (err.status !== 503) throw err;
                result = await readCardFree(sharp.current[image] || image);
            }
            if (id === scanIds.current[key]) setSide(key, { scanning: false, error: '', name: result.name || '', company: result.company || '', details: result.details || [] });
        } catch (err) {
            if (id === scanIds.current[key]) setSide(key, { ...EMPTY_SIDE, error: err.message });
        }
    };

    const setPhoto = ({ key, image }) => (value, large) => {
        if (value && large) sharp.current = { ...sharp.current, [value]: large };
        setImages((all) => ({ ...all, [image]: value }));
        scan(key, value);
    };

    const reset = () => {
        scanIds.current = { front: scanIds.current.front + 1, back: scanIds.current.back + 1 };
        setImages({ frontImage: '', backImage: '' });
        setSides({ front: EMPTY_SIDE, back: EMPTY_SIDE });
        setNotes('');
    };

    const save = async () => {
        setSaving(true);
        try {
            const { front, back } = sides;
            await cardsApi.create({
                ...images,
                name: front.name || back.name,
                company: front.company || back.company,
                details: [...front.details.map((d) => ({ ...d, side: 'front' })), ...back.details.map((d) => ({ ...d, side: 'back' }))],
                notes: notes.trim(),
            });
            showToast('Card saved');
            reset();
            onSaved();
        } catch (err) {
            showToast(err.message, 'error');
        } finally {
            setSaving(false);
        }
    };

    return (
        <section className="card card-scan-panel">
            <h2>Upload a visiting card</h2>
            <div className="card-photos">
                {SIDES.map((side) => (
                    <div className="card-side" key={side.key}>
                        <PhotoSlot label={side.label} value={images[side.image]} onChange={setPhoto(side)} disabled={sides[side.key].scanning || saving} />
                        <SideResult side={sides[side.key]} label={side.label} hasPhoto={Boolean(images[side.image])} onRetry={() => scan(side.key, images[side.image])} />
                    </div>
                ))}
            </div>

            {!images.frontImage && !images.backImage && <p className="card-scan-tip">Tip: take the photo straight from above and close up, so the card fills the photo. Tilted or far-away cards are read with mistakes.</p>}

            {read && !scanning && (
                <div className="card-scan-result">
                    <textarea className="textarea" rows={2} placeholder="Your notes (optional): where you met, what they need..." value={notes} onChange={(e) => setNotes(e.target.value)} aria-label="Your notes" />
                    <div className="card-editor-footer">
                        <button type="button" className="btn" onClick={reset} disabled={saving}>Discard</button>
                        <button type="button" className="btn btn-primary" onClick={save} disabled={saving}>{saving ? 'Saving...' : 'Save card'}</button>
                    </div>
                </div>
            )}
        </section>
    );
}

// For correcting a saved card: each detail is an editable label/value row.
function EditCardModal({ card, onClose, onSaved }) {
    const [form, setForm] = useState(() => ({ ...card, details: detailsOf(card).map((d) => ({ ...d })) }));
    const [saving, setSaving] = useState(false);
    const setRow = (i, key) => (e) => setForm((f) => ({ ...f, details: f.details.map((d, j) => (j === i ? { ...d, [key]: e.target.value } : d)) }));

    const save = async (event) => {
        event.preventDefault();
        setSaving(true);
        try {
            const details = form.details.filter((d) => d.value.trim()).map((d) => ({ ...d, label: d.label.trim() || 'Detail', value: d.value.trim() }));
            await cardsApi.update({ ...form, name: form.name.trim(), company: form.company.trim(), notes: form.notes.trim(), details });
            showToast('Card updated');
            onSaved();
        } catch (err) {
            showToast(err.message, 'error');
            setSaving(false);
        }
    };

    return (
        <Modal
            as="form"
            title="Edit visiting card"
            onClose={onClose}
            onSubmit={save}
            footer={<><button type="button" className="btn" onClick={onClose}>Cancel</button><button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving...' : 'Save changes'}</button></>}
        >
            <div className="card-edit-rows">
                <div className="card-edit-row"><span>Name</span><input className="input" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} aria-label="Name" /></div>
                <div className="card-edit-row"><span>Company</span><input className="input" value={form.company} onChange={(e) => setForm((f) => ({ ...f, company: e.target.value }))} aria-label="Company" /></div>
                {form.details.map((d, i) => (
                    <div className="card-edit-row" key={i}>
                        <input className="input card-edit-label" value={d.label} onChange={setRow(i, 'label')} aria-label="Label" />
                        <input className="input" value={d.value} onChange={setRow(i, 'value')} aria-label={d.label || 'Value'} />
                        <button type="button" className="icon-btn danger" onClick={() => setForm((f) => ({ ...f, details: f.details.filter((_, j) => j !== i) }))} title="Remove" aria-label={`Remove ${d.label}`}><X /></button>
                    </div>
                ))}
                <button type="button" className="btn btn-sm" onClick={() => setForm((f) => ({ ...f, details: [...f.details, { label: '', value: '', kind: 'text' }] }))}><Plus /> Add detail</button>
                <textarea className="textarea" rows={2} placeholder="Your notes" value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} aria-label="Your notes" />
            </div>
        </Modal>
    );
}

function SavedCard({ card, onEdit, onDelete, canEditCard, canDeleteCard }) {
    return (
        <article className="visiting-card">
            {card.frontImage && (isPdf(card.frontImage)
                ? <div className="visiting-card-thumb"><PdfPreview value={card.frontImage} /></div>
                : <button type="button" className="visiting-card-thumb" onClick={() => openFile(card.frontImage)} title="Open photo"><img src={card.frontImage} alt={`Card of ${card.name || card.company}`} loading="lazy" /></button>)}
            <div className="visiting-card-body">
                <header>
                    <div>
                        <h3>{card.name || card.company || 'Visiting card'}</h3>
                        {card.name && card.company && <p>{card.company}</p>}
                    </div>
                    <div className="row-actions">
                        {canEditCard && <button type="button" className="icon-btn" onClick={onEdit} title="Edit" aria-label="Edit card"><Pencil /></button>}
                        {canDeleteCard && <button type="button" className="icon-btn danger" onClick={onDelete} title="Delete" aria-label="Delete card"><Trash2 /></button>}
                    </div>
                </header>
                <DetailList details={detailsOf(card)} />
                {card.notes && <p className="visiting-card-notes">{card.notes}</p>}
                <small className="muted">Added {formatDate(card.createdAt)}</small>
            </div>
        </article>
    );
}

export default function VisitingCards() {
    const confirm = useConfirm();
    const { user } = useAuth();
    const [searchParams] = useSearchParams();
    const { data: cards, loading, error, reload } = useLoad(() => cardsApi.list());
    const [query, setQuery] = useState(() => searchParams.get('q') || '');
    const [editing, setEditing] = useState(null);

    const visible = useMemo(() => {
        const words = query.toLowerCase().split(/\s+/).filter(Boolean);
        return (cards || []).filter((c) => {
            const haystack = [c.name, c.company, c.notes, ...detailsOf(c).map((d) => d.value)].join(' ').toLowerCase();
            return words.every((word) => haystack.includes(word));
        });
    }, [cards, query]);

    const remove = async (card) => {
        if (!(await confirm({ title: `Delete ${card.name || card.company || 'this card'}?`, message: 'The card and its photos are removed.', confirmLabel: 'Delete', danger: true }))) return;
        try {
            await cardsApi.remove(card.id);
            showToast('Card deleted');
            reload({ silent: true });
        } catch (err) {
            showToast(err.message, 'error');
        }
    };

    if (error) return <ErrorState message={error} onRetry={reload} />;
    if (loading && !cards) return <Loading label="Loading visiting cards..." />;

    return (
        <div>
            <PageHeader title="Visiting Cards" subtitle={`${cards.length} saved card${cards.length === 1 ? '' : 's'}`} />

            {canCreate(user, 'cards') && <CardScanner onSaved={() => reload({ silent: true })} />}

            {cards.length > 0 && (
                <div className="toolbar">
                    <div className="search-field grow">
                        <Search aria-hidden="true" />
                        <input className="input" placeholder="Search by name, company, phone, email or city" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search visiting cards" />
                    </div>
                </div>
            )}

            {visible.length === 0 ? (
                <div className="card">
                    <EmptyState icon={Contact} title={cards.length ? 'No cards match' : 'No visiting cards yet'}>
                        {cards.length ? 'Try a different search.' : 'Upload a card above and its details appear by themselves.'}
                    </EmptyState>
                </div>
            ) : (
                <div className="visiting-card-grid">
                    {visible.map((card) => (
                        <SavedCard
                            key={card.id}
                            card={card}
                            canEditCard={canEdit(user, 'cards', card)}
                            canDeleteCard={canDelete(user, 'cards')}
                            onEdit={() => setEditing(card)}
                            onDelete={() => remove(card)}
                        />
                    ))}
                </div>
            )}

            {editing && <EditCardModal card={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload({ silent: true }); }} />}
        </div>
    );
}
