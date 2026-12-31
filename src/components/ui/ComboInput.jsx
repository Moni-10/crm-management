import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';

const MAX_H = 240;

/**
 * Text box with its own suggestion list, opened right under the box and scrollable
 * (the browser's datalist pops up beside the field instead). Typing anything is still allowed:
 * text that is not in the list gets its own "Add" row, which only confirms it.
 *   value, onChange(text), options: ['Pooja', …]
 */
export default function ComboInput({ id, value, onChange, options, placeholder = 'Choose or type', maxLength, className = 'input' }) {
    const listId = useId();
    const inputRef = useRef(null);
    const listRef = useRef(null);
    const [open, setOpen] = useState(false);
    const [typed, setTyped] = useState(false);
    const [active, setActive] = useState(-1);
    const [pos, setPos] = useState(null);

    // While typing, show what matches; just opened, show everything.
    const items = useMemo(() => {
        const q = String(value || '').trim().toLowerCase();
        const all = [...new Set(options.filter(Boolean))];
        if (!typed || !q) return all;
        const matches = all.filter((o) => o.toLowerCase().includes(q));
        const starts = (o) => o.toLowerCase().startsWith(q);
        return [...matches.filter(starts), ...matches.filter((o) => !starts(o))];
    }, [options, value, typed]);

    const text = String(value || '').trim();
    const custom = typed && text && !options.some((o) => o && o.toLowerCase() === text.toLowerCase()) ? text : '';

    const place = () => {
        const r = inputRef.current?.getBoundingClientRect();
        if (!r) return;
        const below = window.innerHeight - r.bottom - 8;
        const up = below < 160 && r.top > below;
        setPos({ left: r.left, width: r.width, ...(up ? { bottom: window.innerHeight - r.top + 4, maxHeight: Math.min(MAX_H, r.top - 8) } : { top: r.bottom + 4, maxHeight: Math.min(MAX_H, below) }) });
    };

    useLayoutEffect(() => { if (open) place(); }, [open]);
    useEffect(() => {
        if (!open) return undefined;
        const close = (e) => { if (!inputRef.current?.parentElement.contains(e.target) && !listRef.current?.contains(e.target)) setOpen(false); };
        const move = () => place();
        document.addEventListener('mousedown', close);
        window.addEventListener('resize', move);
        window.addEventListener('scroll', move, true);
        return () => { document.removeEventListener('mousedown', close); window.removeEventListener('resize', move); window.removeEventListener('scroll', move, true); };
    }, [open]);

    const choose = (option) => { onChange(option); setOpen(false); setTyped(false); setActive(-1); };
    const onKeyDown = (e) => {
        if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive((a) => Math.min(items.length - 1, a + 1)); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
        else if (e.key === 'Enter' && open && active >= 0 && items[active]) { e.preventDefault(); choose(items[active]); }
        else if (e.key === 'Enter' && open && custom) { e.preventDefault(); choose(custom); }
        else if (e.key === 'Escape' || e.key === 'Tab') setOpen(false);
    };
    useEffect(() => { listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' }); }, [active]);

    // Just opened: bring the current choice into view.
    const shown = open && Boolean(pos);
    useEffect(() => { if (shown) listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [shown]);

    return (
        <div style={{ position: 'relative' }}>
            <input
                ref={inputRef} id={id} className={className} maxLength={maxLength} value={value} placeholder={placeholder} autoComplete="off"
                role="combobox" aria-expanded={open} aria-controls={listId} aria-autocomplete="list" style={{ paddingRight: 34 }}
                onChange={(e) => { onChange(e.target.value); setTyped(true); setOpen(true); setActive(-1); }}
                onFocus={() => { setTyped(false); setOpen(true); }}
                onClick={() => setOpen(true)}
                onKeyDown={onKeyDown}
            />
            <button type="button" tabIndex={-1} aria-label="Show choices" onMouseDown={(e) => { e.preventDefault(); setTyped(false); setOpen((o) => !o); inputRef.current?.focus(); }}
                style={{ position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)', display: 'grid', placeItems: 'center', width: 26, height: 26, border: 0, background: 'transparent', color: 'var(--text-3)', cursor: 'pointer' }}>
                <ChevronDown size={16} />
            </button>
            {open && pos && (items.length > 0 || custom) && (
                <ul ref={listRef} id={listId} role="listbox" className="combo-list" style={{ position: 'fixed', zIndex: 2000, left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom, maxHeight: pos.maxHeight }}>
                    {items.map((option, i) => (
                        <li key={option} role="option" aria-selected={option === value} data-active={i === active}
                            className={`combo-item ${i === active ? 'active' : ''} ${option === value ? 'selected' : ''}`}
                            onMouseDown={(e) => { e.preventDefault(); choose(option); }} onMouseEnter={() => setActive(i)}>
                            {option}
                        </li>
                    ))}
                    {custom && (
                        <li role="option" aria-selected="false" className="combo-item" style={{ fontWeight: 600 }} onMouseDown={(e) => { e.preventDefault(); choose(custom); }} onMouseEnter={() => setActive(-1)}>
                            + Add "{custom}"
                        </li>
                    )}
                </ul>
            )}
        </div>
    );
}
