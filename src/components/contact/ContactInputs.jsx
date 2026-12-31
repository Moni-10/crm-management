import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, ContactRound, Download, FileText, ImagePlus, Loader2, Plus, Upload, X } from 'lucide-react';
import { cardsApi } from '../../api';
import { joinList, splitList, whatsappUrl } from '../../utils/helpers';
import { readCardFree } from '../../utils/cardReader';
import { parseVcf } from '../../utils/spreadsheet';
import { readPdf, shrinkImage } from '../../utils/cardFiles';

// Shared by every "add" form that takes a person's contact details (clients, parties, calls,
// visits, enquiries): several numbers / emails per field, and filling the form from a visiting card.

export const isEmail = (v) => /^\S+@\S+\.\S+$/.test(String(v || '').trim());
export const looksLikePhone = (v) => String(v || '').split(/[,;/]/).every((p) => {
    const digits = p.replace(/\D/g, '').length;
    return /^[+\d][\d\s()-]{6,}$/.test(p.trim()) && digits >= 7 && digits <= 15;
});
// A date typed or pasted in many ways (2026-12-16, 16-12-2026, 16/12/26, 16 Dec 2026) -> 2026-12-16.
// Text that is not a date is kept as it is.
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
export function toIsoDate(value) {
    const text = String(value ?? '').trim();
    let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(text);
    if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
    m = /^(\d{1,2})[-/.\s]+(\d{1,2}|[a-z]{3,9})[-/.,\s]+(\d{4}|\d{2})$/i.exec(text);
    if (!m) return text;
    const month = /^\d/.test(m[2]) ? Number(m[2]) : MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) + 1;
    if (!month) return text;
    const year = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${year}-${String(month).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
}

// A field's values as an array: forms keep an array while editing, records hold "a, b" text.
export const toList = (value) => (Array.isArray(value) ? value : splitList(value));
// The values of `list` plus `extra`, without blanks or repeats.
export const mergeList = (list, extra) => splitList(joinList([...toList(list), ...toList(extra)]));
export const hasValue = (list) => toList(list).some((v) => String(v).trim());

// For Excel uploads in any layout: a column with an unknown heading whose cells look like
// numbers goes to `phoneKey`, like emails to `emailKey`.
export const contactColumnGuesser = (phoneKey, emailKey) => (values) => {
    if (values.length === 0) return null;
    const share = (test) => values.filter(test).length / values.length;
    if (emailKey && share((v) => isEmail(v.split(/[,;]/)[0])) >= 0.6) return emailKey;
    if (phoneKey && share(looksLikePhone) >= 0.6) return phoneKey;
    return null;
};

/**
 * One field with several values (numbers or emails): an input per value. The "+" to add another
 * sits in the same row as the last input; each extra value has an "x" to remove it.
 *   values   - array of strings (or "a, b" text);  onChange(newArray)
 *   extra    - optional element shown next to the "+" (e.g. "Same as mobile")
 */
export function MultiInput({ id, type = 'text', values, onChange, addLabel, placeholder, extra, maxLength }) {
    const given = toList(values);
    const list = given.length ? given : [''];
    const setAt = (i, value) => onChange(list.map((v, j) => (j === i ? value : v)));
    const last = list.length - 1;
    return (
        <div className="multi-input" style={{ display: 'grid', gap: 6 }}>
            {list.map((value, i) => (
                <div key={i} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <input id={i === 0 ? id : undefined} className="input" type={type} value={value} maxLength={maxLength} placeholder={i === 0 ? placeholder : ''}
                        aria-label={i === 0 ? undefined : `${addLabel} ${i + 1}`} onChange={(e) => setAt(i, e.target.value)} />
                    {list.length > 1 && (
                        <button type="button" className="icon-btn" onClick={() => onChange(list.filter((_, j) => j !== i))} title="Remove" aria-label={`Remove ${addLabel} ${i + 1}`}><X size={16} /></button>
                    )}
                    {i === last && (
                        <>
                            {extra}
                            <button type="button" className="icon-btn" onClick={() => onChange([...list, ''])} title={`Add ${addLabel}`} aria-label={`Add ${addLabel}`}><Plus size={16} /></button>
                        </>
                    )}
                </div>
            ))}
        </div>
    );
}

// Several numbers / emails saved in one field: one link each, one per line.
export function ContactLinks({ value, kind = 'tel' }) {
    const list = splitList(value);
    if (list.length === 0) return '—';
    return list.map((v) => (
        <div key={v}>
            {kind === 'web' ? <a href={/^https?:\/\//i.test(v) ? v : `https://${v}`} target="_blank" rel="noreferrer">{v}</a>
                : kind === 'wa' ? <a href={whatsappUrl(v)} target="_blank" rel="noreferrer">{v}</a>
                : kind === 'mail' ? <a href={`mailto:${v}`}>{v}</a>
                    : <a href={`tel:${v}`}>{v}</a>}
        </div>
    ));
}

// True when the browser can show this image file (HEIC opens only in some browsers).
function canOpenImage(file) {
    return new Promise((resolve) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => { URL.revokeObjectURL(url); resolve(true); };
        img.onerror = () => { URL.revokeObjectURL(url); resolve(false); };
        img.src = url;
    });
}

// Visiting card: read with AI when the server has a key (and the user may scan cards), else the free reader.
async function readCard(image, large) {
    try {
        return await cardsApi.scan({ front: image });
    } catch (err) {
        if (err.status !== 503 && err.status !== 403) throw err;
        return readCardFree(large || image);
    }
}

const VCF_LABELS = ['Name', 'Company', 'Mobile', 'Email', 'Address', 'City', 'State', 'Notes'];

const SIDES = [{ key: 'front', label: 'Front' }, { key: 'back', label: 'Back' }];
const EMPTY_SIDE = { image: '', reading: false, error: '', details: [] };

// Reads one side of a card: a photo (any format the browser opens), a PDF scan or a phone contact (.vcf).
// -> { image, details, info } where info = { name, company, phones, emails, address, city, state, website }
async function readSide(file) {
    // A contact saved from a phone needs no reading: take its details as they are.
    if (/\.(vcf|vcard)$/i.test(file.name) || /vcard/i.test(file.type)) {
        const [, row] = parseVcf(await file.text());
        if (!row) throw new Error('No contact found in this file');
        const [name, company, phones, emails, address, city, state] = row;
        return {
            image: '',
            details: row.map((value, i) => ({ label: VCF_LABELS[i], value })).filter((d) => d.value),
            info: { name, company, phones: splitList(phones), emails: splitList(emails), websites: [], address, city, state }
        };
    }
    const pdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
    if (!pdf && !(await canOpenImage(file))) {
        throw new Error(/\.(heic|heif)$/i.test(file.name)
            ? 'This browser cannot open iPhone HEIC photos. On the phone, share the photo as JPG (or take a screenshot of it) and upload that'
            : 'This file is not a photo, PDF or contact (.vcf) that can be read');
    }
    const [image, large] = pdf ? await readPdf(file).then((d) => [d, d]) : await Promise.all([shrinkImage(file), shrinkImage(file, 3000, 0.92)]);
    const result = await readCard(image, large);
    const details = result.details || [];
    if (details.length === 0 && !result.name && !result.company) throw new Error('No text was found: try a clearer, straight photo');
    const of = (kind) => details.filter((d) => d.kind === kind).map((d) => d.value.trim()).filter(Boolean);
    return {
        image,
        details: [
            ...(result.name ? [{ label: 'Name', value: result.name }] : []),
            ...(result.company ? [{ label: 'Company', value: result.company }] : []),
            ...details
        ],
        info: {
            name: result.name || '',
            company: result.company || '',
            phones: of('phone'),
            emails: of('email').filter(isEmail),
            address: of('address').join(', '),
            city: '',
            state: '',
            websites: of('website')
        }
    };
}

/**
 * "Visiting card" for the top of a form: the front and the back are uploaded separately and each is read
 * on its own. Every side read calls onRead({ name, company, phones, emails, websites, address, city, state });
 * the form fills its empty fields and adds the numbers / emails. Shows each side and the details read from it.
 */
export function VisitingCardUpload({ onRead, title = 'Visiting card' }) {
    const [sides, setSides] = useState({ front: EMPTY_SIDE, back: EMPTY_SIDE });
    const inputs = { front: useRef(null), back: useRef(null) };
    const setSide = (key, patch) => setSides((all) => ({ ...all, [key]: { ...all[key], ...patch } }));
    const reading = sides.front.reading || sides.back.reading;

    const upload = (key) => async (event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        setSide(key, { ...EMPTY_SIDE, reading: true });
        try {
            const { image, details, info } = await readSide(file);
            onRead(info);
            setSide(key, { image, details, reading: false, error: '' });
        } catch (err) {
            setSide(key, { ...EMPTY_SIDE, error: err.message || 'Could not read the card' });
        }
    };

    return (
        <>
            {title && <h4 className="client-form-section">{title}</h4>}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12, marginBottom: 8 }}>
                {SIDES.map(({ key, label }) => {
                    const side = sides[key];
                    return (
                        <div key={key} style={{ border: '1px dashed var(--border)', borderRadius: 10, padding: 12, display: 'grid', gap: 8, alignContent: 'start' }}>
                            <input ref={inputs[key]} type="file" accept="image/*,.heic,.heif,.pdf,application/pdf,.vcf,.vcard,text/vcard" hidden onChange={upload(key)} />
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                <button type="button" className="btn btn-sm" onClick={() => inputs[key].current?.click()} disabled={side.reading}>
                                    {side.reading ? <Loader2 className="spin" /> : <Upload />} {side.image || side.details.length ? `Change ${label.toLowerCase()}` : `Upload ${label.toLowerCase()}`}
                                </button>
                                <strong style={{ fontSize: 13 }}>{label} side</strong>
                                {(side.image || side.details.length > 0) && !side.reading && (
                                    <button type="button" className="icon-btn sm" onClick={() => setSide(key, EMPTY_SIDE)} title={`Remove ${label.toLowerCase()}`} aria-label={`Remove ${label.toLowerCase()} of the card`}><X size={14} /></button>
                                )}
                            </div>
                            {side.reading && <span className="muted" style={{ fontSize: 13 }}>Reading the {label.toLowerCase()}... (the first time can take up to a minute)</span>}
                            {side.error && <span role="alert" style={{ color: 'var(--danger, #c0392b)', fontSize: 13 }}>{side.error}</span>}
                            {side.image && !side.image.startsWith('data:application/pdf') && (
                                <img src={side.image} alt={`${label} of the visiting card`} style={{ maxWidth: '100%', maxHeight: 140, objectFit: 'contain', borderRadius: 6 }} />
                            )}
                            {!side.reading && side.details.length > 0 && (
                                <div>
                                    <strong style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4, fontSize: 13 }}><ContactRound size={15} /> Details on the {label.toLowerCase()}</strong>
                                    <dl style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '2px 12px', margin: 0, fontSize: 13 }}>
                                        {side.details.map((d, i) => (
                                            <div key={i} style={{ display: 'contents' }}>
                                                <dt className="muted">{d.label || d.kind || ''}</dt>
                                                <dd style={{ margin: 0, wordBreak: 'break-word' }}>{d.value}</dd>
                                            </div>
                                        ))}
                                    </dl>
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>
            {!reading && <p className="muted" style={{ fontSize: 13, margin: '0 0 8px' }}>Photo (JPG, PNG, WebP, HEIC…), PDF scan or phone contact (.vcf). The details of both sides are filled in below for you to check.</p>}
        </>
    );
}

const isPdfData = (src) => String(src || '').startsWith('data:application/pdf');
// Pictures the browser can show; anything else (PDF, TIFF, Excel…) gets a file icon and opens on click.
const isShownImage = (src) => /^data:image\/(png|jpe?g|gif|webp|bmp|svg\+xml|avif)[;,]/i.test(String(src || ''));
const MAX_FILE_BYTES = 8 * 1024 * 1024;

// Any other file, kept exactly as it is.
// The file name rides along inside the data URL ("data:type;name=price.xlsx;base64,…") so it can be shown.
const withName = (dataUrl, name) => String(dataUrl).replace(/^data:([^;,]*)/, (m, type) => `data:${type || 'application/octet-stream'};name=${encodeURIComponent(name)}`);
const fileNameOf = (src) => { const m = /^data:[^,]*;name=([^;,]+)/.exec(String(src || '')); return m ? decodeURIComponent(m[1]) : ''; };
const extOf = (src) => { const name = fileNameOf(src); if (name.includes('.')) return name.split('.').pop().toUpperCase().slice(0, 5); return isPdfData(src) ? 'PDF' : 'FILE'; };

function readRawFile(file) {
    return new Promise((resolve, reject) => {
        if (file.size > MAX_FILE_BYTES) { reject(new Error('too large')); return; }
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('unreadable'));
        reader.readAsDataURL(file);
    });
}

// Small pictures of saved images / PDFs; a click opens the full one in a new tab.
// data URL -> blob link (browsers will not show a data: PDF in a frame).
const toBlobUrl = (dataUrl) => {
    const [head, body = ''] = String(dataUrl).split(',');
    const type = /^data:([^;,]+)/.exec(head)?.[1] || 'application/octet-stream';
    const bytes = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
    return URL.createObjectURL(new Blob([bytes], { type }));
};

// The picture's own name, or `base` with the right ending (camera pictures are saved without a name).
const ENDINGS = { jpeg: 'jpg', 'svg+xml': 'svg', plain: 'txt' };
function downloadFile(src, base) {
    const type = /^data:[^/;,]+\/([^;,]+)/.exec(String(src))?.[1] || '';
    const a = document.createElement('a');
    a.href = toBlobUrl(src);
    a.download = fileNameOf(src) || `${base.replace(/[\\/:*?"<>|]+/g, ' ').trim()}.${ENDINGS[type] || (/^[a-z0-9]{2,5}$/.test(type) ? type : 'bin')}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

// Big view of one file: pictures and PDFs shown, other files offered to open / download. ✕, Esc or a click outside closes.
function FileViewer({ list, index, onIndex, onClose }) {
    const src = list[index];
    const image = isShownImage(src) && !isPdfData(src);
    const pdf = isPdfData(src);
    const [pdfUrl, setPdfUrl] = useState('');
    useEffect(() => {
        if (!pdf) return undefined;
        const url = toBlobUrl(src);
        setPdfUrl(url);
        return () => URL.revokeObjectURL(url);
    }, [src, pdf]);
    useEffect(() => {
        const key = (e) => {
            if (e.key === 'Escape') onClose();
            else if (e.key === 'ArrowRight' && list.length > 1) onIndex((index + 1) % list.length);
            else if (e.key === 'ArrowLeft' && list.length > 1) onIndex((index - 1 + list.length) % list.length);
        };
        window.addEventListener('keydown', key);
        return () => window.removeEventListener('keydown', key);
    }, [index, list.length, onClose, onIndex]);
    const download = () => downloadFile(src, `file-${index + 1}`);
    const navBtn = { position: 'absolute', top: '50%', transform: 'translateY(-50%)', width: 44, height: 44, borderRadius: '50%', border: 0, background: 'rgba(255,255,255,.92)', color: '#0f172a', display: 'grid', placeItems: 'center', cursor: 'pointer', boxShadow: '0 2px 8px rgba(0,0,0,.3)' };
    return createPortal(
        <div role="dialog" aria-modal="true" aria-label="File preview" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }} onClick={(e) => e.stopPropagation()}
            style={{ position: 'fixed', inset: 0, zIndex: 3000, background: 'rgba(7, 22, 43, .82)', display: 'grid', placeItems: 'center', padding: '56px 64px 24px' }}>
            <div style={{ position: 'absolute', top: 12, left: 16, right: 16, display: 'flex', alignItems: 'center', gap: 10, color: '#fff' }}>
                <strong style={{ fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{fileNameOf(src) || (image ? 'Image' : 'File')}</strong>
                {list.length > 1 && <span style={{ fontSize: 13, opacity: .8 }}>{index + 1} / {list.length}</span>}
                <span style={{ flex: 1 }} />
                <button type="button" className="btn btn-sm" onClick={download}><Download size={14} /> Download</button>
                <button type="button" onClick={onClose} title="Close (Esc)" aria-label="Close"
                    style={{ width: 38, height: 38, borderRadius: '50%', border: 0, background: '#fff', color: '#0f172a', display: 'grid', placeItems: 'center', cursor: 'pointer' }}><X size={20} /></button>
            </div>
            {image && <img src={src} alt={fileNameOf(src) || 'Image'} style={{ maxWidth: '100%', maxHeight: 'calc(100vh - 100px)', objectFit: 'contain', borderRadius: 10, background: '#fff', boxShadow: '0 10px 40px rgba(0,0,0,.4)' }} />}
            {pdf && pdfUrl && <iframe title="PDF" src={pdfUrl} style={{ width: 'min(1000px, 100%)', height: 'calc(100vh - 100px)', border: 0, borderRadius: 10, background: '#fff' }} />}
            {!image && !pdf && (
                <div style={{ background: 'var(--surface)', color: 'var(--text)', borderRadius: 14, padding: '32px 40px', display: 'grid', placeItems: 'center', gap: 12, textAlign: 'center' }}>
                    <FileText size={56} />
                    <strong>{fileNameOf(src) || 'File'} ({extOf(src)})</strong>
                    <span className="muted" style={{ fontSize: 13 }}>This file type cannot be shown here.</span>
                    <button type="button" className="btn btn-primary" onClick={download}><Download size={16} /> Download to open</button>
                </div>
            )}
            {list.length > 1 && <>
                <button type="button" aria-label="Previous" onClick={() => onIndex((index - 1 + list.length) % list.length)} style={{ ...navBtn, left: 12 }}><ChevronLeft size={24} /></button>
                <button type="button" aria-label="Next" onClick={() => onIndex((index + 1) % list.length)} style={{ ...navBtn, right: 12 }}><ChevronRight size={24} /></button>
            </>}
        </div>,
        document.body
    );
}

// only = show just this one of the list (the big view still goes through all of them).
export function ImageThumbs({ images, size = 64, onRemove, max, only }) {
    const [viewing, setViewing] = useState(null);
    const list = Array.isArray(images) ? images : [];
    if (list.length === 0) return null;
    const shown = max ? list.slice(0, max) : list;
    return (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            {shown.map((src, i) => (only !== undefined && i !== only ? null : (
                <div key={i} style={{ position: 'relative' }}>
                    <button type="button" onClick={(e) => { e.stopPropagation(); setViewing(i); }} title={fileNameOf(src) ? `View ${fileNameOf(src)}` : 'View'} aria-label={`View file ${i + 1}`}
                        style={{ width: size, height: size, padding: 0, border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden', background: 'var(--surface-2)', cursor: 'zoom-in', display: 'grid', placeItems: 'center' }}>
                        {isPdfData(src) || !isShownImage(src) ? <span style={{ display: 'grid', placeItems: 'center', gap: 2, color: 'var(--text-2)' }}><FileText size={size / 2.8} />{size >= 48 && <b style={{ fontSize: 10 }}>{extOf(src)}</b>}</span> : <img src={src} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                    </button>
                    {onRemove && (
                        <button type="button" className="icon-btn sm" onClick={() => onRemove(i)} title="Remove" aria-label={`Remove image ${i + 1}`}
                            style={{ position: 'absolute', top: -8, right: -8, background: 'var(--surface)', borderRadius: '50%', boxShadow: '0 1px 3px rgba(0,0,0,.2)' }}><X size={12} /></button>
                    )}
                </div>
            )))}
            {max && list.length > max && <button type="button" className="btn btn-sm" onClick={(e) => { e.stopPropagation(); setViewing(max); }}>+{list.length - max}</button>}
            {viewing !== null && list[viewing] && <FileViewer list={list} index={viewing} onIndex={setViewing} onClose={() => setViewing(null)} />}
        </div>
    );
}

/**
 * The saved price files of a record: "By Sir Price Details" and "Price Images", each picture with its own
 * Download button and one button for all of a group.
 *   files - { sirImages, priceImages };  name - used for pictures saved without a file name
 */
export function PriceFiles({ files, name = 'Price', loading = false, error = '' }) {
    const groups = [['By Sir Price Details', files?.sirImages], ['Price Images', files?.priceImages]].map(([label, list]) => ({ label, list: Array.isArray(list) ? list : [] }));
    const base = (label, i) => `${name} - ${label} ${i + 1}`;
    // One after the other: browsers drop downloads started at the same moment.
    const downloadAll = ({ label, list }) => list.forEach((src, i) => setTimeout(() => downloadFile(src, base(label, i)), i * 350));
    return (
        <section className="price-files" aria-label="Price images">
            {error && <p className="alert error" role="alert"><span>{error}</span></p>}
            {groups.map((group) => (
                <div className="price-files-group" key={group.label}>
                    <div className="price-files-head">
                        <strong>{group.label}{group.list.length > 0 && ` (${group.list.length})`}</strong>
                        {group.list.length > 1 && <button type="button" className="btn btn-sm" onClick={() => downloadAll(group)}><Download /> Download all</button>}
                    </div>
                    {group.list.length === 0 ? <span className="muted">{loading ? 'Loading...' : 'No image added'}</span> : (
                        <div className="price-files-list">
                            {group.list.map((src, i) => (
                                <div className="price-file" key={i}>
                                    <ImageThumbs images={group.list} only={i} size={96} />
                                    <button type="button" className="btn btn-sm" onClick={() => downloadFile(src, base(group.label, i))} title={fileNameOf(src) || undefined} aria-label={`Download ${group.label} ${i + 1}`}><Download /> Download</button>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            ))}
        </section>
    );
}

/**
 * "Upload image (Price)": pictures (any image type) or PDFs kept with the record and shown as they are;
 * nothing is read from them. values: [data URL, …]; onChange(newList).
 */
export function PriceImagesUpload({ values, onChange, label = 'Upload image (Price)', hint = 'Photo of the price, price list or quotation. Any file type; it is only shown, not read.' }) {
    const input = useRef(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const list = Array.isArray(values) ? values : [];

    const pick = async (event) => {
        const files = [...(event.target.files || [])];
        event.target.value = '';
        if (files.length === 0) return;
        setBusy(true);
        setError('');
        const added = [];
        const failed = [];
        for (const file of files) {
            try {
                const pdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
                if (pdf) added.push(withName(await readPdf(file), file.name));
                else if (await canOpenImage(file)) added.push(await shrinkImage(file, 1600, 0.85));
                else added.push(withName(await readRawFile(file), file.name));
            } catch {
                failed.push(file.name);
            }
        }
        if (added.length) onChange([...list, ...added]);
        if (failed.length) setError(`Could not add (over 8 MB or unreadable): ${failed.join(', ')}`);
        setBusy(false);
    };

    return (
        <div style={{ display: 'grid', gap: 8 }}>
            <input ref={input} type="file" multiple hidden onChange={pick} />
            <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                <button type="button" className="btn" onClick={() => input.current?.click()} disabled={busy}>
                    {busy ? <Loader2 className="spin" /> : <ImagePlus />} {label}
                </button>
                <span className="muted" style={{ fontSize: 13 }}>{list.length ? `${list.length} file(s) saved.` : hint}</span>
            </div>
            {error && <span role="alert" style={{ color: 'var(--danger, #c0392b)', fontSize: 13 }}>{error}</span>}
            <ImageThumbs images={list} size={84} onRemove={(i) => onChange(list.filter((_, j) => j !== i))} />
        </div>
    );
}

// 1 -> 1st, 2 -> 2nd, 3 -> 3rd, 11 -> 11th
export const ordinal = (n) => {
    const tens = n % 100;
    if (tens >= 11 && tens <= 13) return `${n}th`;
    return `${n}${['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
};
// Visit dates, oldest first, without blanks or repeats.
export const sortVisits = (value) => [...new Set(toList(value).map((d) => d.trim()).filter(Boolean))].sort();

/**
 * Every day a party came: one row per visit, numbered "1st visit", "2nd visit", … in date order.
 * values: ['YYYY-MM-DD', …]; onChange(newList). "+ Add visit" adds today's date.
 */
export function VisitDatesInput({ id, values, onChange, today }) {
    const list = toList(values);
    const filled = list.filter((d) => d.trim());
    // Number each row by its place in date order (a row without a date comes last).
    const order = [...filled].sort();
    const numberOf = (d, i) => (d ? order.indexOf(d) + 1 : filled.length + 1 + list.slice(0, i).filter((x) => !x).length);
    const rows = list.length ? list : [''];
    const setAt = (i, value) => onChange(rows.map((v, j) => (j === i ? value : v)));
    // The new row starts on today's date (empty when today is already there).
    const add = () => onChange([...rows, filled.includes(today) ? '' : today]);
    return (
        <div style={{ display: 'grid', gap: 6 }}>
            {rows.map((value, i) => (
                <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <span className="badge plain success" style={{ minWidth: 74, justifyContent: 'center', whiteSpace: 'nowrap' }}>{ordinal(numberOf(value, i))} visit</span>
                    <input id={i === 0 ? id : undefined} className="input" type="date" value={value} max={today} aria-label={`${ordinal(numberOf(value, i))} visit date`} onChange={(e) => setAt(i, e.target.value)} />
                    {rows.length > 1 && (
                        <button type="button" className="icon-btn" onClick={() => onChange(rows.filter((_, j) => j !== i))} title="Remove this visit" aria-label={`Remove ${ordinal(numberOf(value, i))} visit`}><X size={16} /></button>
                    )}
                    {i === rows.length - 1 && (
                        <button type="button" className="btn btn-sm" style={{ whiteSpace: 'nowrap' }} onClick={add} title={filled.length ? `Came ${filled.length} time${filled.length === 1 ? '' : 's'}` : 'Not visited yet'}><Plus size={14} /> Add visit</button>
                    )}
                </div>
            ))}
        </div>
    );
}

// A party's visits, for lists: "3 visits" and each one with its number and date.
export function VisitList({ value, formatDate }) {
    const visits = sortVisits(value);
    if (visits.length === 0) return '—';
    return (
        <div style={{ display: 'grid', gap: 2 }} title={`Came ${visits.length} time(s)`}>
            <strong style={{ fontSize: 12 }}>{visits.length} visit{visits.length === 1 ? '' : 's'}</strong>
            {visits.map((d, i) => (
                <span key={d} style={{ fontSize: 12, whiteSpace: 'nowrap' }}><span className="muted">{ordinal(i + 1)}:</span> {formatDate ? formatDate(d) : d}</span>
            ))}
        </div>
    );
}
