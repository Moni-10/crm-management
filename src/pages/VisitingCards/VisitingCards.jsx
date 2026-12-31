import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useLinkedSearch } from '../../hooks/useLinkedSearch';
import { activeSalespersons } from '../../utils/salespersons';
import { User, Briefcase, Building2, ChevronDown, CircleCheck, ChevronRight, Contact, Eye, FilePen, Globe, ImagePlus, Mail, MapPin, Phone, Loader2, MessageCircle, Pencil, Plus, Printer, RotateCw, Search, Share2, Trash2, X } from 'lucide-react';
import { cardsApi, salespersonsApi } from '../../api';
import { optional } from '../../api/client';
import BulkUploadModal from '../../components/bulk/BulkUploadModal';
import DownloadMenu from '../../components/bulk/DownloadMenu';
import ExportButton from '../../components/bulk/ExportButton';
import ImportButtons from '../../components/bulk/ImportButtons';
import RecordShareMenu from '../../components/record/RecordShareMenu';
import RecordView from '../../components/record/RecordView';
import { FindReplaceButton } from '../../components/filters/FindReplace';
import { EmptyState, ErrorState, Loading, Modal, PageHeader, useConfirm } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useLoad } from '../../hooks/useLoad';
import { formatDate, showToast, todayIso, whatsappUrl } from '../../utils/helpers';
import { printTableReport } from '../../utils/printHtml';
import { csvBlob } from '../../utils/spreadsheet';
import { canBulkUpload, canCreate, canDelete, canEdit } from '../../utils/roleCheck';
import { warmUpReader } from '../../utils/cardReader';
import { isPdf, scanCard } from '../../utils/cardFiles';
import AddressInput from './AddressInput';
import { addressDetail, addressParts } from './address';
import { FilesInput, SavedFiles, saveFiles } from './CardFiles';
import CardForm, { SalespersonSelect } from './CardForm';
import { CARD_COLUMNS, CARD_HEADERS, CARD_READ_OPTIONS, REPLACE_COLUMNS, cardDetails, cardTitle, cardToRow, matchesCard, rowCells, rowToCard, saveReplaced, sourceOf } from './cardTable';
import PhotoSlot, { PdfPreview } from './PhotoSlot';
import StraightCard from './StraightCard';
import CardPhotoModal from './CardPhotoModal';


const KIND_ICONS = { phone: Phone, email: Mail, website: Globe, address: MapPin, name: User, company: Building2, designation: Briefcase, text: ChevronRight };

const toLink = (url) => (/^https?:\/\//i.test(url) ? url : `https://${url}`);
const detailsOf = (card) => (Array.isArray(card?.details) ? card.details : []);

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

// Phones, emails, websites and addresses become links.
function DetailValue({ d }) {
    if (d.kind === 'phone') return <PhoneLine text={d.value} />;
    if (d.kind === 'email') return <a href={`mailto:${d.value}`}>{d.value}</a>;
    if (d.kind === 'website') return <a href={toLink(d.value)} target="_blank" rel="noreferrer">{d.value}</a>;
    if (d.kind === 'address') return <a href={`https://www.google.com/maps/search/${encodeURIComponent(d.value)}`} target="_blank" rel="noreferrer">{d.value}</a>;
    return <span>{d.value}</span>;
}

// Lines read from a photo, one below the other in the order they are printed. `box` comes from utils/cardReader.js.
// Two lists printed side by side (products) are read one after the other, not line by line across.
function inOrder(details) {
    const onRight = (d) => d.box.x >= 0.4 && d.box.x < 0.65;
    const inList = (d) => !isMain(d) && d.kind === 'text' && (onRight(d) || (d.box.x < 0.35 && d.box.x + d.box.w < 0.62));
    const out = [];
    for (let i = 0; i < details.length;) {
        let end = i;
        while (end < details.length && inList(details[end])) end++;
        const list = details.slice(i, end);
        const right = list.filter(onRight);
        if (right.length >= 3 && list.length - right.length >= 3) { out.push(...list.filter((d) => !onRight(d)), ...right); i = end; } else { out.push(details[i]); i++; }
    }
    return out;
}

// The words to notice first are bold: name, company, numbers and headings in large print.
const isMain = (d) => ['name', 'company', 'phone'].includes(d.kind) || (d.kind === 'text' && d.box?.size >= 1.35);

// Another photo: where the card was in the old one no longer applies.
const withoutView = (details, side) => details.map((d) => (d.box?.view && (d.side === 'back') === (side === 'back') ? { ...d, box: { ...d.box, view: undefined } } : d));
const viewOf = (details) => details.find((d) => d.box?.view)?.box.view;

// What was read from the photos (front, then back), then the typed details: one list with one left edge.
function CardDetails({ details }) {
    const printed = details.filter((d) => d.box);
    return <DetailList details={[...inOrder(printed.filter((d) => d.side !== 'back')), ...inOrder(printed.filter((d) => d.side === 'back')), ...details.filter((d) => !d.box)]} />;
}

// Whatever the card shows, as label: value rows.
function DetailList({ details }) {
    if (details.length === 0) return null;
    return (
        <ul className="visiting-card-lines">
            {details.map((d, i) => {
                const Icon = KIND_ICONS[d.kind];
                return (
                    <li key={`${i}-${d.label}`}>
                        {Icon ? <Icon className={`visiting-card-icon-${d.kind}`} /> : <ChevronRight />}
                        <div>{d.label && <small>{d.label}</small>}<div className={`visiting-card-value${isMain(d) ? ' strong' : ''}`}><DetailValue d={d} /></div></div>
                    </li>
                );
            })}
        </ul>
    );
}

// Upload panel: each side is read as soon as its photo is added, and its details appear under that photo.
const SIDES = [{ key: 'front', image: 'frontImage', label: 'Front' }, { key: 'back', image: 'backImage', label: 'Back' }];
const EMPTY_SIDE = { scanning: false, error: '', name: '', company: '', details: [], unclear: false };

function SideResult({ side, label, photo, onRetry }) {
    if (!photo) return null;
    if (side.scanning) return <p className="card-scan-status"><Loader2 className="spin" /> Reading the {label.toLowerCase()}... (a few seconds)</p>;
    if (side.error) {
        return (
            <p className="card-editor-error" role="alert">
                {side.error}{' '}
                <button type="button" className="btn btn-sm" onClick={onRetry}><RotateCw /> Try again</button>
            </p>
        );
    }
    if (side.details.length === 0) return <p className="card-scan-tip">No text was found on the {label.toLowerCase()}.</p>;
    return null;
}

// Once a side is read, its photo and details are in the list below; only this short note stays in its place.
const isRead = (side) => side.details.length > 0 && !side.scanning && !side.error;
function SideDone({ side, label, saving, onRetake }) {
    return (
        <div className="card-side-done" role="status">
            <p>{saving ? <Loader2 className="spin" /> : <CircleCheck />} <b>{saving ? `Saving the ${label.toLowerCase()}...` : `${label} saved`}</b></p>
            {side.unclear
                ? <p className="card-editor-error" role="alert">This photo is blurred, so some words may be wrong or missing. Take it again: close to the card, in good light, with the text sharp.</p>
                : <small>The card and its details are in the list below.</small>}
            <button type="button" className="btn btn-sm" onClick={onRetake} disabled={saving}><RotateCw /> Change photo</button>
        </div>
    );
}

const cardPayload = (images, { front, back }, notes) => ({
    source: 'photo',
    ...images,
    name: front.name || back.name,
    company: front.company || back.company,
    details: [...front.details.map((d) => ({ ...d, side: 'front' })), ...back.details.map((d) => ({ ...d, side: 'back' }))],
    notes: notes.trim()
});
const NO_IMAGES = { frontImage: '', backImage: '' };
const NO_SIDES = { front: EMPTY_SIDE, back: EMPTY_SIDE };

// The card is saved by itself as soon as a side is read; the other side and the notes are added to the same card.
function CardScanner({ onSaved, onDelete }) {
    const [images, setImages] = useState(NO_IMAGES);
    const [sides, setSides] = useState(NO_SIDES);
    const [notes, setNotes] = useState('');
    const [status, setStatus] = useState({ state: '', error: '' }); // '' | saving | saved | error
    const scanIds = useRef({ front: 0, back: 0 }); // a newer upload replaces the result of an older one
    const sharp = useRef({}); // large copies of the photos, for the free reader only
    const current = useRef({ id: null, sent: {} }); // the stored card: its id and what was last saved
    const queue = useRef(Promise.resolve()); // saves run one after the other, so two sides never make two cards
    const scanning = sides.front.scanning || sides.back.scanning;
    const read = SIDES.some(({ key }) => sides[key].details.length);
    const hasPhoto = Boolean(images.frontImage || images.backImage);

    const setSide = (key, patch) => setSides((all) => ({ ...all, [key]: { ...all[key], ...patch } }));

    // `complete`: both sides are read, so after saving the panel is ready for the next card.
    const save = (payload, complete = false) => {
        const card = current.current;
        const show = (next) => { if (card === current.current) setStatus(next); };
        queue.current = queue.current.then(async () => {
            // Only what changed is sent, so an edit made in the list below is not undone.
            const changed = Object.fromEntries(Object.entries(payload).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(card.sent[key])));
            if (Object.keys(changed).length === 0) return;
            show({ state: 'saving', error: '' });
            try {
                if (card.id) await cardsApi.update({ id: card.id, ...changed });
                else card.id = (await cardsApi.create(payload)).id;
                card.sent = payload;
                show({ state: 'saved', error: '' });
                onSaved();
                if (complete && card === current.current) {
                    startNext();
                    showToast('Card saved');
                    setTimeout(() => document.querySelector('.visiting-card-list')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 400);
                }
            } catch (err) {
                if (err.status === 404) { card.id = null; card.sent = {}; } // deleted meanwhile: saving again adds it anew
                show({ state: 'error', error: err.message });
            }
        });
        return queue.current;
    };

    useEffect(() => {
        // Not while notes are being written, nor when a photo should be taken again.
        const complete = !notes.trim() && SIDES.every(({ key }) => isRead(sides[key]) && !sides[key].unclear);
        if (read && !scanning) save(cardPayload(images, sides, notes), complete);
        // Notes are saved when the box is left, not on every key.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [images, sides]);

    const startNext = () => {
        scanIds.current = { front: scanIds.current.front + 1, back: scanIds.current.back + 1 };
        current.current = { id: null, sent: {} };
        sharp.current = {};
        setImages(NO_IMAGES);
        setSides(NO_SIDES);
        setNotes('');
        setStatus({ state: '', error: '' });
    };

    const scan = async (key, image) => {
        const id = ++scanIds.current[key];
        if (!image) return setSide(key, EMPTY_SIDE);
        setSide(key, { ...EMPTY_SIDE, scanning: true });
        try {
            const result = await scanCard(image, sharp.current[image]);
            if (id === scanIds.current[key]) setSide(key, { scanning: false, error: '', name: result.name || '', company: result.company || '', details: result.details || [], unclear: Boolean(result.unclear) });
        } catch (err) {
            if (id === scanIds.current[key]) setSide(key, { ...EMPTY_SIDE, error: err.message });
        }
    };

    const setPhoto = ({ key, image }) => (value, large) => {
        // Both photos removed: the saved card stays as it is and the next photo starts a new one.
        if (!value && !SIDES.some((side) => side.key !== key && images[side.image])) { startNext(); return; }
        if (value && large) sharp.current = { ...sharp.current, [value]: large };
        setImages((all) => ({ ...all, [image]: value }));
        scan(key, value);
    };

    // Another photo for a side of the same card.
    const retake = ({ key, image }) => {
        scanIds.current[key]++;
        setImages((all) => ({ ...all, [image]: '' }));
        setSide(key, EMPTY_SIDE);
    };

    const remove = async () => {
        if (await onDelete({ id: current.current.id, name: sides.front.name || sides.back.name, company: sides.front.company || sides.back.company })) startNext();
    };

    const saveNow = () => save(cardPayload(images, sides, notes));
    const saved = status.state === 'saved';
    return (
        <section className="card card-scan-panel">
            <div className="card-photos">
                {SIDES.map((side) => (
                    <div className="card-side" key={side.key}>
                        {isRead(sides[side.key]) && status.state !== 'error'
                            ? <SideDone side={sides[side.key]} label={side.label} saving={status.state !== 'saved'} onRetake={() => retake(side)} />
                            : <PhotoSlot label={side.label} value={images[side.image]} onChange={setPhoto(side)} disabled={sides[side.key].scanning} />}
                        <SideResult side={sides[side.key]} label={side.label} photo={images[side.image]} onRetry={() => scan(side.key, images[side.image])} />
                    </div>
                ))}
            </div>

            {!hasPhoto && <p className="card-scan-tip">The card is saved by itself and shown in the list below with its details. Tip: take the photo straight from above and close up, so the card fills the photo.</p>}

            {hasPhoto && !scanning && (
                <div className="card-scan-result">
                    {status.state === 'saving' && <p className="card-scan-status" style={{ margin: 0 }} role="status"><Loader2 className="spin" /> Saving...</p>}
                    {saved && <div className="alert success" role="status"><span><b>Saved.</b> The card is in the list below; use Edit there to correct a detail. Add the other side above, or start the next card.</span></div>}
                    {status.state === 'error' && <div className="alert error" role="alert"><span>Not saved: {status.error}</span></div>}
                    {!read && !status.state && <p className="card-scan-tip" style={{ margin: 0 }}>Nothing was read, so the card is not saved yet. You can still save the photo and add the details with Edit.</p>}
                    <textarea className="textarea" rows={2} placeholder="Your notes (optional): where you met, what they need..." value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => { if (current.current.id) saveNow(); }} aria-label="Your notes" />
                    <div className="card-editor-footer">
                        {saved && onDelete && <button type="button" className="btn" onClick={remove}><Trash2 /> Delete</button>}
                        {!saved && status.state !== 'saving' && <button type="button" className="btn" onClick={startNext}>Discard</button>}
                        {!saved && status.state !== 'saving' && <button type="button" className="btn btn-primary" onClick={saveNow}>Save card</button>}
                        {saved && <button type="button" className="btn btn-primary" onClick={startNext}><Plus /> Add next card</button>}
                    </div>
                </div>
            )}
        </section>
    );
}

// For correcting a saved card: each detail is an editable label/value row.
function EditCardModal({ card, onClose, onSaved, salespersons }) {
    const [form, setForm] = useState(() => ({ ...card, details: detailsOf(card).map((d) => ({ ...d })) }));
    const [saving, setSaving] = useState(false);
    const [savedFiles, setSavedFiles] = useState(card.files || []);
    const [added, setAdded] = useState([]);
    const addRow = (label, kind) => () => setForm((f) => ({ ...f, details: [...f.details, { label, value: '', kind }] }));
    const setRow = (i, key) => (e) => setForm((f) => ({ ...f, details: f.details.map((d, j) => (j === i ? { ...d, [key]: e.target.value } : d)) }));

    const save = async (event) => {
        event.preventDefault();
        setSaving(true);
        try {
            const details = form.details.map((d) => (d.kind === 'address' ? { ...d, ...addressDetail(addressParts(d), d.label) } : d)).filter((d) => d.value.trim()).map((d) => ({ ...d, label: d.label.trim() || 'Detail', value: d.value.trim() }));
            await cardsApi.update({ ...form, name: form.name.trim(), company: form.company.trim(), nickname: form.nickname.trim(), salesperson: form.salesperson.trim(), notes: form.notes.trim(), details });
            for (const f of card.files || []) if (!savedFiles.includes(f)) await cardsApi.removeFile(card.id, f.id);
            const failed = await saveFiles(card.id, added);
            if (failed.length) showToast(`Card updated, but not these files: ${failed.join(', ')}`, 'error');
            else showToast('Card updated');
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
                <div className="card-photos compact">
                    {SIDES.map((side) => <PhotoSlot key={side.key} label={side.label} value={form[side.image]} onChange={(value) => setForm((f) => ({ ...f, [side.image]: value, details: withoutView(f.details, side.key) }))} disabled={saving} />)}
                </div>
                <div className="card-edit-row"><span>Name</span><input className="input" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} aria-label="Name" /></div>
                <div className="card-edit-row"><span>Company</span><input className="input" value={form.company} onChange={(e) => setForm((f) => ({ ...f, company: e.target.value }))} aria-label="Company" /></div>
                <div className="card-edit-row"><span>Nick Name</span><input className="input" maxLength={150} value={form.nickname} onChange={(e) => setForm((f) => ({ ...f, nickname: e.target.value }))} aria-label="Nick Name" /></div>
                <div className="card-edit-row"><span>Sales Person</span><div className="card-edit-wide"><SalespersonSelect value={form.salesperson} onChange={(v) => setForm((f) => ({ ...f, salesperson: v }))} salespersons={salespersons} /></div></div>
                {form.details.map((d, i) => (
                    <div className="card-edit-row" key={i}>
                        <input className="input card-edit-label" value={d.label} onChange={setRow(i, 'label')} aria-label="Label" />
                        {d.kind === 'address'
                            ? <AddressInput label={d.label || 'Address'} value={addressParts(d)} onChange={(parts) => setForm((f) => ({ ...f, details: f.details.map((x, j) => (j === i ? { ...x, ...parts } : x)) }))} />
                            : <input className="input" value={d.value} onChange={setRow(i, 'value')} aria-label={d.label || 'Value'} />}
                        <button type="button" className="icon-btn danger" onClick={() => setForm((f) => ({ ...f, details: f.details.filter((_, j) => j !== i) }))} title="Remove" aria-label={`Remove ${d.label}`}><X /></button>
                    </div>
                ))}
                <div className="card-edit-add">
                    <button type="button" className="btn btn-sm" onClick={addRow('Contact number', 'phone')}><Plus /> Add number</button>
                    <button type="button" className="btn btn-sm" onClick={addRow('Address', 'address')}><Plus /> Add address</button>
                    <button type="button" className="btn btn-sm" onClick={addRow('', 'text')}><Plus /> Add detail</button>
                </div>
                <textarea className="textarea" rows={2} placeholder="Remarks" value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} aria-label="Remarks" />
                <div className="form-grid">
                    <FilesInput added={added} onAdded={setAdded} saved={savedFiles} onRemoveSaved={(file) => setSavedFiles((all) => all.filter((f) => f !== file))} disabled={saving} />
                </div>
            </div>
        </Modal>
    );
}

// A side of a saved card: cut out of its photo and straightened when it is known where the card is in it.
function CardPhoto({ image, label, view, onOpen }) {
    if (isPdf(image)) return <div className="visiting-card-photo"><PdfPreview value={image} onOpen={onOpen} /></div>;
    return <button type="button" className="straight-card" onClick={onOpen} title="View card"><StraightCard image={image} view={view} label={label} /></button>;
}

// Reads the photos of a saved card again. What was typed by hand (no `box`) stays, and so does a side that cannot be read.
async function readAgain(card) {
    const old = detailsOf(card);
    const ofSide = (key) => old.filter((d) => d.box && (d.side === 'back') === (key === 'back'));
    const read = await Promise.all(SIDES.map(async ({ key, image }) => {
        if (!card[image]) return { details: ofSide(key) };
        const result = await scanCard(card[image]).catch(() => null);
        return result?.details?.length ? { ...result, done: true, details: result.details.map((d) => ({ ...d, side: key })) } : { details: ofSide(key) };
    }));
    if (!read.some((side) => side.done)) throw new Error('The photos could not be read. Try a clearer photo with Edit.');
    const [front, back] = read;
    await cardsApi.update({
        id: card.id,
        name: front.name || back.name || card.name,
        company: front.company || back.company || card.company,
        details: [...front.details, ...back.details, ...old.filter((d) => !d.box)]
    });
    return read.some((side) => side.unclear);
}

// Each side of a saved card: its photo and what was read from it. Typed details belong to the front.
const sidesOf = (card) => SIDES.map(({ key, image, label }) => {
    const details = detailsOf(card).filter((d) => (d.side === 'back') === (key === 'back'));
    return { key, label, photo: card[image], details, view: viewOf(details) };
}).filter((side) => side.photo || side.details.length);

function SavedCard({ card, onPhoto, onView, onRead, onEdit, onDelete, canEditCard, canDeleteCard }) {
    const [reading, setReading] = useState(false);
    const read = async () => {
        setReading(true);
        await onRead();
        setReading(false);
    };
    const details = cardDetails(card);
    const sides = sidesOf(card);
    return (
        <article className="visiting-card visiting-card-wide">
            <div className="visiting-card-body">
                <header>
                    <div>
                        <h3>{card.name || card.company || 'Visiting card'}</h3>
                        {card.name && card.company && <p>{card.company}</p>}
                        {card.nickname && <p>Nick name: {card.nickname}</p>}
                        {card.salesperson && <p>Visited by: {card.salesperson}</p>}
                    </div>
                    <div className="row-actions">
                        {canEditCard && sourceOf(card) === 'photo' && (card.frontImage || card.backImage) && <button type="button" className="btn btn-sm" onClick={read} disabled={reading} title="Read the details from the photo again">{reading ? <Loader2 className="spin" /> : <RotateCw />} {reading ? 'Reading...' : 'Read again'}</button>}
                        <button type="button" className="icon-btn" onClick={onView} title="View details" aria-label="View card"><Eye /></button>
                        <RecordShareMenu title={cardTitle(card)} rows={details} phone={details.find((d) => d.kind === 'tel').value} email={details.find((d) => d.kind === 'mail').value} />
                        {canEditCard && <button type="button" className="icon-btn" onClick={onEdit} title="Edit" aria-label="Edit card"><Pencil /></button>}
                        {canDeleteCard && <button type="button" className="icon-btn danger" onClick={onDelete} title="Delete" aria-label="Delete card"><Trash2 /></button>}
                    </div>
                </header>
                <div className="visiting-card-row">
                    {sides.map((side) => (
                        <div key={side.key} className="visiting-card-side">
                            {side.photo && <CardPhoto image={side.photo} label={side.label} view={side.view} onOpen={() => onPhoto(side.key)} />}
                            <CardDetails details={side.details} />
                        </div>
                    ))}
                </div>
                <SavedFiles cardId={card.id} files={card.files} />
                {card.notes && <p className="visiting-card-notes">{card.notes}</p>}
                <small className="muted">Added {formatDate(card.createdAt)}</small>
            </div>
        </article>
    );
}

const LIST_TITLES = { photo: 'Uploaded cards', form: 'Form entries', '': 'All cards' };

export default function VisitingCards() {
    const confirm = useConfirm();
    const { user } = useAuth();
    const [searchParams] = useSearchParams();
    const { data: cards, loading, error, reload } = useLoad(() => cardsApi.list());
    const { data: people } = useLoad(() => optional(salespersonsApi.list()));
    const salespersons = activeSalespersons(people);
    const [query, setQuery] = useState(() => searchParams.get('q') || '');
    const [addMode, setAddMode] = useState(''); // open panel: 'photo' = upload a card, 'form' = type the details, '' = none
    const [linked, setLinked] = useState(0); // goes up when a search arrives from the header
    useLinkedSearch((text) => { setQuery(text); setAddMode(''); setLinked((n) => n + 1); });
    useEffect(() => {
        if (linked && !loading) document.querySelector('.card-list-title')?.scrollIntoView({ block: 'start' });
    }, [linked, loading]);
    const [editing, setEditing] = useState(null);
    const [photo, setPhoto] = useState(null); // { card, side } whose photo is open
    const closePhoto = useCallback(() => setPhoto(null), []);
    const [viewing, setViewing] = useState(null); // card whose details are open (read-only)
    const [importing, setImporting] = useState(null); // 'excel' or 'word' while the import is open

    // The open tab shows and searches only its own cards; with both tabs closed it is every card.
    const inTab = useMemo(() => (cards || []).filter((c) => !addMode || sourceOf(c) === addMode), [cards, addMode]);
    const visible = useMemo(() => (query.trim() ? inTab.filter((c) => matchesCard(c, query)) : inTab), [inTab, query]);
    const openTab = (mode) => { setAddMode(mode); setQuery(''); }; // a search left from the other tab would hide cards
    const elsewhere = addMode && query.trim() && visible.length === 0 ? (cards || []).filter((c) => matchesCard(c, query)).length : 0;

    // The toolbar works on the cards shown, so the search applies.
    const rows = useMemo(() => visible.map(cardToRow), [visible]);
    const cells = () => rows.map(rowCells);
    const fileBase = `visiting-cards-${todayIso()}`;
    const refresh = () => reload({ silent: true });
    const addNew = () => {
        if (addMode !== 'form') openTab('form');
        requestAnimationFrame(() => {
            const field = document.getElementById('card-company');
            field?.focus({ preventScroll: true });
            field?.closest('form').scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
    };
    const print = () => printTableReport({ title: 'Visiting Cards', subtitle: `${rows.length.toLocaleString('en-IN')} cards.`, headers: CARD_HEADERS, rows: cells(), landscape: true });
    const share = async () => {
        const file = new File([csvBlob(CARD_HEADERS, cells())], `${fileBase}.csv`, { type: 'text/csv' });
        try {
            if (navigator.canShare?.({ files: [file] })) {
                await navigator.share({ title: 'Visiting Cards', files: [file] });
            } else {
                await navigator.clipboard.writeText([CARD_HEADERS, ...cells()].map((row) => row.join('\t')).join('\n'));
                showToast(`Copied ${rows.length} cards. Paste them in Excel, WhatsApp or email.`);
            }
        } catch (err) {
            if (err.name !== 'AbortError') showToast('Could not share. Use Download instead.', 'error');
        }
    };

    const reread = async (card) => {
        if (!(await confirm({ title: 'Read this card again?', message: 'The details read from the photo are replaced, also those you corrected with Edit. Remarks, files and details you added stay.', confirmLabel: 'Read again' }))) return;
        try {
            const unclear = await readAgain(card);
            showToast(unclear ? 'Card read again, but the photo is blurred: check the details' : 'Card read again');
            await reload({ silent: true });
        } catch (err) {
            showToast(err.message, 'error');
        }
    };

    const remove = async (card) => {
        if (!(await confirm({ title: `Delete ${card.name || card.company || 'this card'}?`, message: 'The card and its photos are removed.', confirmLabel: 'Delete', danger: true }))) return false;
        try {
            await cardsApi.remove(card.id);
            showToast('Card deleted');
            reload({ silent: true });
            return true;
        } catch (err) {
            showToast(err.message, 'error');
            return false;
        }
    };

    if (error) return <ErrorState message={error} onRetry={reload} />;
    if (loading && !cards) return <Loading label="Loading visiting cards..." />;

    return (
        <div>
            <PageHeader title="Visiting Cards" subtitle={addMode ? `${inTab.length} ${addMode === 'form' ? (inTab.length === 1 ? 'form entry' : 'form entries') : `uploaded card${inTab.length === 1 ? '' : 's'}`}` : `${cards.length} saved card${cards.length === 1 ? '' : 's'}`}>
                {canCreate(user, 'cards') && canBulkUpload(user, 'cards') && <ImportButtons onPick={setImporting} />}
                {canCreate(user, 'cards') && <button type="button" className="btn btn-primary" onClick={addNew}><Plus /> Add New</button>}
                <DownloadMenu base={fileBase} title="Visiting Cards" headers={CARD_HEADERS} getRows={cells} disabled={rows.length === 0} />
                <FindReplaceButton rows={rows} columns={REPLACE_COLUMNS} canEdit={(row) => canEdit(user, 'cards', row.card)} save={saveReplaced} onDone={refresh} />
                <ExportButton filename="visiting-cards" count={rows.length} getSheets={() => [{ name: 'Visiting Cards', columns: CARD_COLUMNS, records: rows }]} />
                <button type="button" className="btn" onClick={print} disabled={rows.length === 0}><Printer /> Print</button>
                <button type="button" className="btn" onClick={share} disabled={rows.length === 0}><Share2 /> Share</button>
            </PageHeader>

            {canCreate(user, 'cards') && (
                <>
                    <div className="card-add-buttons">
                        {[['photo', 'Upload Card', ImagePlus], ['form', 'No Card? Fill Form', FilePen]].map(([mode, label, Icon]) => (
                            <button key={mode} type="button" className={addMode === mode ? 'active' : ''} aria-expanded={addMode === mode} aria-controls={`card-add-${mode}`} onClick={() => { warmUpReader(); openTab(addMode === mode ? '' : mode); }}>
                                <Icon /> {label} <ChevronDown className="chevron" />
                            </button>
                        ))}
                    </div>
                    {addMode && <button type="button" className="btn btn-sm card-add-close" onClick={() => openTab('')}><X /> Close</button>}
                    {/* Both stay mounted, so switching keeps what was uploaded or typed. */}
                    <div id="card-add-photo" hidden={addMode !== 'photo'}>
                        <CardScanner onSaved={() => reload({ silent: true })} onDelete={canDelete(user, 'cards') ? remove : null} />
                    </div>
                    <div id="card-add-form" hidden={addMode !== 'form'}>
                        <CardForm salespersons={salespersons} onSaved={() => { openTab(''); reload({ silent: true }); }} />
                    </div>
                </>
            )}

            {cards.length > 0 && (
                <div className="toolbar">
                    <div className="search-field grow">
                        <Search aria-hidden="true" />
                        <input className="input" placeholder="Search by name, company, phone, email or city" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search visiting cards" />
                    </div>
                </div>
            )}

            {cards.length > 0 && <h2 className="card-list-title">{LIST_TITLES[addMode]}{query.trim() ? ': search results' : ''} <span>{visible.length}</span></h2>}
            {visible.length === 0 ? (
                <div className="card">
                    <EmptyState icon={Contact} title={query.trim() && inTab.length ? 'No cards match' : addMode === 'form' ? 'No form entries yet' : addMode === 'photo' ? 'No uploaded cards yet' : 'No visiting cards yet'}>
                        {elsewhere ? <>Found in the other tab. <button type="button" className="btn btn-sm" onClick={() => setAddMode(addMode === 'form' ? 'photo' : 'form')}>Show {elsewhere}</button></> : query.trim() && inTab.length ? 'Try a different search.' : addMode === 'form' ? 'Fill in the form above and its details appear here.' : 'Upload a card above and its details appear by themselves, or fill in the form.'}
                    </EmptyState>
                </div>
            ) : (
                <div className="visiting-card-list">
                    {visible.map((card) => (
                        <SavedCard
                            key={card.id}
                            card={card}
                            canEditCard={canEdit(user, 'cards', card)}
                            canDeleteCard={canDelete(user, 'cards')}
                            onPhoto={(side) => setPhoto({ card, side })}
                            onView={() => setViewing(card)}
                            onRead={() => reread(card)}
                            onEdit={() => setEditing(card)}
                            onDelete={() => remove(card)}
                        />
                    ))}
                </div>
            )}

            {importing && (
                <BulkUploadModal
                    kind={importing}
                    title="Bulk upload visiting cards"
                    columns={CARD_COLUMNS}
                    hint="Separate several numbers with a comma and several addresses with a semicolon (;). Columns that are not known go into Remarks."
                    readOptions={CARD_READ_OPTIONS}
                    onUpload={(records) => cardsApi.bulkCreate(records.map(rowToCard))}
                    onDone={() => { refresh(); setAddMode((mode) => (mode === 'photo' ? '' : mode)); }} // imported cards are not in the upload tab
                    onClose={() => setImporting(null)}
                />
            )}
            {viewing && (
                <RecordView
                    title={cardTitle(viewing)}
                    rows={[
                        ...cardDetails(viewing),
                        { label: 'Files', value: viewing.files?.length ? <SavedFiles cardId={viewing.id} files={viewing.files} /> : '' },
                        { label: 'Card Photos', value: SIDES.some((side) => viewing[side.image]) ? (
                            <div className="card-files">
                                {SIDES.filter((side) => viewing[side.image]).map((side) => <button key={side.key} type="button" className="card-file" onClick={() => { setPhoto({ card: viewing, side: side.key }); setViewing(null); }}><ImagePlus /><span>{side.label}</span></button>)}
                            </div>
                        ) : '' }
                    ]}
                    onClose={() => setViewing(null)}
                    onEdit={canEdit(user, 'cards', viewing) ? () => { setEditing(viewing); setViewing(null); } : null}
                    onDelete={canDelete(user, 'cards') ? () => { const card = viewing; setViewing(null); remove(card); } : null}
                />
            )}
            {photo && <CardPhotoModal title={cardTitle(photo.card)} sides={sidesOf(photo.card).filter((side) => side.photo)} start={photo.side} onClose={closePhoto} />}
            {editing && <EditCardModal card={editing} salespersons={salespersons} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload({ silent: true }); }} />}
        </div>
    );
}
