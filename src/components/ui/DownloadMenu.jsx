import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Download, FileSpreadsheet, FileText, FileType, Image as ImageIcon, Loader2 } from 'lucide-react';

const KINDS = [
    ['jpg', 'JPG picture (WhatsApp)', ImageIcon, '#0284c7'],
    ['png', 'PNG picture (sharpest)', ImageIcon, '#7c3aed'],
    ['pdf', 'PDF (.pdf)', FileType, '#c81e1e'],
    ['word', 'Word (.doc)', FileText, '#2b579a'],
    ['excel', 'Excel (.xlsx)', FileSpreadsheet, '#1d6f42']
];

/** "Download" button with a choice of file formats.
 *   onPick(kind);  only - the kinds to offer, in this order (all when left out);  up - the menu opens upwards */
export default function DownloadMenu({ onPick, busy, disabled, only, up }) {
    const kinds = only ? only.map((kind) => KINDS.find(([k]) => k === kind)) : KINDS;
    const [open, setOpen] = useState(false);
    const box = useRef(null);
    useEffect(() => {
        if (!open) return undefined;
        const outside = (event) => { if (!box.current?.contains(event.target)) setOpen(false); };
        const escape = (event) => { if (event.key === 'Escape') setOpen(false); };
        const close = () => setOpen(false); // a click on the sheet itself, which is a frame of its own
        document.addEventListener('mousedown', outside);
        document.addEventListener('keydown', escape);
        window.addEventListener('blur', close);
        return () => {
            document.removeEventListener('mousedown', outside);
            document.removeEventListener('keydown', escape);
            window.removeEventListener('blur', close);
        };
    }, [open]);
    return (
        <div className="menu-wrap" ref={box}>
            <button type="button" className="btn" onClick={() => setOpen((o) => !o)} disabled={disabled} aria-haspopup="menu" aria-expanded={open}>
                {busy ? <Loader2 className="spin" /> : <Download />} Download <ChevronDown style={{ width: 14, height: 14 }} />
            </button>
            {open && (
                <div className={`menu ${up ? 'up' : ''}`} role="menu">
                    {kinds.map(([kind, label, Icon, color]) => (
                        <button key={kind} type="button" className="menu-item" role="menuitem" onClick={() => { setOpen(false); onPick(kind); }}><Icon style={{ color }} /> {label}</button>
                    ))}
                </div>
            )}
        </div>
    );
}
