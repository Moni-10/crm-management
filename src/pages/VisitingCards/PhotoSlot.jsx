import { useCallback, useRef, useState } from 'react';
import { Camera, ClipboardPaste, FileText, ImagePlus, MoreHorizontal, X } from 'lucide-react';
import { isPdf, openFile, readPdf, shrinkImage } from '../../utils/cardFiles';
import { showToast } from '../../utils/helpers';
import CameraModal from './CameraModal';

export function PdfPreview({ value, label, onOpen }) {
    return (
        <button type="button" className="card-pdf-preview" onClick={onOpen || (() => openFile(value))} title="Open PDF">
            <FileText /><strong>{label ? `${label} (PDF)` : 'PDF'}</strong><small>Click to open</small>
        </button>
    );
}

// One side of a card: upload, camera, or (More Options) a PDF / a copied picture.
// onChange(stored, sharp): a small copy to save and a large one to read; onChange('') when removed.
export default function PhotoSlot({ label, value, onChange, disabled }) {
    const picture = useRef(null);
    const camera = useRef(null);
    const pdf = useRef(null);
    const [more, setMore] = useState(false);
    const [cameraOpen, setCameraOpen] = useState(false);
    const closeCamera = useCallback(() => setCameraOpen(false), []);

    const add = async (file) => {
        if (!file) return;
        try {
            if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name || '')) {
                const doc = await readPdf(file);
                onChange(doc, doc);
            } else {
                // Small print needs every pixel when it is read.
                const [stored, sharp] = await Promise.all([shrinkImage(file), shrinkImage(file, 3000, 0.92)]);
                onChange(stored, sharp);
            }
            setMore(false);
        } catch (err) {
            showToast(err.message, 'error');
        }
    };
    const pick = (event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        add(file);
    };

    // Phones open their own camera app; computers show the live picture here.
    const openCamera = () => {
        const phone = window.matchMedia('(pointer: coarse)').matches;
        if (!phone && navigator.mediaDevices?.getUserMedia) setCameraOpen(true);
        else if (phone) camera.current?.click();
        else showToast('The browser allows the camera only on localhost or an https address. Use Upload Picture.', 'error');
    };

    const paste = async () => {
        try {
            for (const item of await navigator.clipboard.read()) {
                const type = item.types.find((t) => t.startsWith('image/'));
                if (type) { await add(await item.getType(type)); return; }
            }
            showToast('Copy a picture first, then press Paste', 'error');
        } catch {
            showToast('The browser did not allow pasting. Use Upload Picture.', 'error');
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
                <div className="card-photo-choices">
                    <button type="button" className="btn btn-sm" onClick={() => picture.current?.click()} disabled={disabled}><ImagePlus /> Upload Picture</button>
                    <button type="button" className="btn btn-sm" onClick={openCamera} disabled={disabled}><Camera /> Click Photo</button>
                    {more && (
                        <>
                            <button type="button" className="btn btn-sm" onClick={() => pdf.current?.click()} disabled={disabled}><FileText /> Upload PDF</button>
                            <button type="button" className="btn btn-sm" onClick={paste} disabled={disabled}><ClipboardPaste /> Paste picture</button>
                        </>
                    )}
                    <button type="button" className="btn btn-sm" onClick={() => setMore((m) => !m)} aria-expanded={more} disabled={disabled}><MoreHorizontal /> More Options</button>
                </div>
            )}
            <input ref={picture} type="file" accept="image/*" hidden onChange={pick} />
            <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={pick} />
            <input ref={pdf} type="file" accept="application/pdf,.pdf" hidden onChange={pick} />
            {cameraOpen && <CameraModal onPhoto={add} onClose={closeCamera} />}
        </div>
    );
}
