import { ZoomIn, ZoomOut } from 'lucide-react';

/** Phone and tablet: shows the sheet in a size that can be read (move it sideways with a finger), or the whole width again. */
export default function SheetZoom({ big, onChange }) {
    return (
        <button type="button" className="btn btn-sm sheet-zoom" onClick={() => onChange(!big)} aria-pressed={big}>
            {big ? <><ZoomOut /> Fit to screen</> : <><ZoomIn /> Zoom in to read</>}
        </button>
    );
}
