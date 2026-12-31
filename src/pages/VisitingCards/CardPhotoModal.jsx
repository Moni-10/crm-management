import { useEffect, useMemo, useState } from 'react';
import { Modal } from '../../components/ui';
import { isPdf } from '../../utils/cardFiles';
import StraightCard from './StraightCard';

function PdfPage({ value, label }) {
    const url = useMemo(() => {
        const bytes = Uint8Array.from(atob(value.split(',')[1]), (c) => c.charCodeAt(0));
        return URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    }, [value]);
    useEffect(() => () => URL.revokeObjectURL(url), [url]);
    return <iframe src={url} title={label} />;
}

// A saved card, large, on the same page. `sides` = [{ key, label, photo, view }], `start` = the side that was clicked.
export default function CardPhotoModal({ title, sides, start, onClose }) {
    const [key, setKey] = useState(start);
    const [whole, setWhole] = useState(false); // the photo as it was taken, instead of the card cut out of it
    const side = sides.find((s) => s.key === key) || sides[0];
    const pdf = isPdf(side.photo);
    return (
        <Modal title={title} size="lg" onClose={onClose}>
            <div className="card-photo-modal">
                <div className="card-photo-modal-tabs">
                    {sides.length > 1 && sides.map((s) => <button key={s.key} type="button" className={`btn btn-sm${s === side ? ' btn-primary' : ''}`} onClick={() => setKey(s.key)} aria-pressed={s === side}>{s.label}</button>)}
                    {!pdf && side.view && <button type="button" className="btn btn-sm" onClick={() => setWhole((w) => !w)} aria-pressed={whole}>{whole ? 'Show card only' : 'Show full photo'}</button>}
                </div>
                {pdf ? <PdfPage key={side.key} value={side.photo} label={side.label} /> : <StraightCard key={side.key} image={side.photo} view={whole ? null : side.view} label={`${side.label} of the card`} size={1400} />}
            </div>
        </Modal>
    );
}
