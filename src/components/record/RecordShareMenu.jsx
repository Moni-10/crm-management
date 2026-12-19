import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Copy, Mail, MessageCircle, Send, Share2 } from 'lucide-react';
import { mailtoUrl, showToast, splitList, whatsappUrl } from '../../utils/helpers';
import { recordText } from './RecordView';

/**
 * "Send" button for one row: WhatsApp or email the record's details, copy them, or open the device's share.
 *   title - heading of the message;  rows - [{ label, value }] as for RecordView
 *   phone - number(s) to WhatsApp (comma separated: the first is used);  email - address(es) to mail
 * The menu is fixed-positioned so a scrolling table does not clip it.
 */
export default function RecordShareMenu({ title, rows, phone, email }) {
    const [open, setOpen] = useState(false);
    const [pos, setPos] = useState(null);
    const buttonRef = useRef(null);
    const menuRef = useRef(null);
    const number = splitList(phone)[0];
    const mail = splitList(email)[0];

    useLayoutEffect(() => {
        if (!open || !buttonRef.current) return;
        const r = buttonRef.current.getBoundingClientRect();
        const menuHeight = menuRef.current?.offsetHeight || 200;
        const below = r.bottom + 6 + menuHeight < window.innerHeight;
        setPos({ right: Math.max(8, window.innerWidth - r.right), ...(below ? { top: r.bottom + 6 } : { bottom: window.innerHeight - r.top + 6 }) });
    }, [open]);

    useEffect(() => {
        if (!open) return undefined;
        const close = (e) => { if (!menuRef.current?.contains(e.target) && !buttonRef.current?.contains(e.target)) setOpen(false); };
        const onKey = (e) => e.key === 'Escape' && setOpen(false);
        const onMove = (e) => { if (!menuRef.current?.contains(e.target)) setOpen(false); };
        document.addEventListener('pointerdown', close);
        document.addEventListener('keydown', onKey);
        window.addEventListener('resize', onMove);
        window.addEventListener('scroll', onMove, true);
        return () => {
            document.removeEventListener('pointerdown', close);
            document.removeEventListener('keydown', onKey);
            window.removeEventListener('resize', onMove);
            window.removeEventListener('scroll', onMove, true);
        };
    }, [open]);

    const message = () => recordText(title, rows);
    const copy = async () => {
        setOpen(false);
        try {
            await navigator.clipboard.writeText(message().replace(/\*/g, ''));
            showToast('Details copied');
        } catch {
            showToast('Could not copy', 'error');
        }
    };
    const shareNative = async () => {
        setOpen(false);
        try {
            await navigator.share({ title, text: message().replace(/\*/g, '') });
        } catch (err) {
            if (err.name !== 'AbortError') showToast('Could not share', 'error');
        }
    };

    return (
        <>
            <button ref={buttonRef} type="button" className="icon-btn share" onClick={() => setOpen((v) => !v)}
                aria-haspopup="menu" aria-expanded={open} title="Share / send details" aria-label={`Share ${title}`}>
                <Send size={18} />
            </button>
            {open && (
                <div ref={menuRef} className="menu" role="menu" style={{ position: 'fixed', left: 'auto', ...(pos || { visibility: 'hidden' }) }}>
                    {number ? (
                        <a className="menu-item" role="menuitem" href={whatsappUrl(number, message())} target="_blank" rel="noreferrer" onClick={() => setOpen(false)}>
                            <MessageCircle style={{ color: '#25a244' }} /> WhatsApp to {number}
                        </a>
                    ) : (
                        <a className="menu-item" role="menuitem" href={`https://wa.me/?text=${encodeURIComponent(message())}`} target="_blank" rel="noreferrer" onClick={() => setOpen(false)}>
                            <MessageCircle style={{ color: '#25a244' }} /> WhatsApp (choose a chat)
                        </a>
                    )}
                    <a className="menu-item" role="menuitem" href={mailtoUrl(mail || '', title, message())} onClick={() => setOpen(false)}>
                        <Mail /> {mail ? `Email to ${mail}` : 'Email'}
                    </a>
                    <button type="button" className="menu-item" role="menuitem" onClick={copy}><Copy /> Copy details</button>
                    {typeof navigator !== 'undefined' && navigator.share && (
                        <button type="button" className="menu-item" role="menuitem" onClick={shareNative}><Share2 /> More apps…</button>
                    )}
                </div>
            )}
        </>
    );
}
