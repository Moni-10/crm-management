import { FileText, Upload } from 'lucide-react';

/** The "Import Excel" and "Import Word" buttons of a page. onPick('excel' | 'word') opens the import. */
export default function ImportButtons({ onPick, disabled = false }) {
    return (
        <>
            <button type="button" className="btn" onClick={() => onPick('excel')} disabled={disabled}><Upload /> Import Excel</button>
            <button type="button" className="btn" onClick={() => onPick('word')} disabled={disabled}><FileText /> Import Word</button>
        </>
    );
}
