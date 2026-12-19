import { useLayoutEffect, useRef } from 'react';

const FOOTER = '.app-contact-footer';

/**
 * Makes a scrolling box end just above the bottom of the screen (and the contact footer), so its
 * sideways scrollbar is always visible without scrolling the page, like a spreadsheet.
 *   const ref = useFitToScreen();  <div ref={ref} className="table-wrap">…
 * The height follows where the box starts on the page; it is never less than `min` pixels.
 */
export function useFitToScreen({ min = 260, gap = 12 } = {}) {
    const ref = useRef(null);

    useLayoutEffect(() => {
        const fit = () => {
            const el = ref.current;
            if (!el) return;
            if (window.matchMedia('(max-width: 700px)').matches) { el.style.maxHeight = ''; return; } // phones: stacked cards
            const top = el.getBoundingClientRect().top + window.scrollY; // where the box starts on the page
            const footer = document.querySelector(FOOTER)?.offsetHeight || 0;
            el.style.maxHeight = `${Math.max(min, window.innerHeight - top - footer - gap)}px`;
        };
        fit();
        // Filters, chips and notices above the table move it: fit again when the page changes size.
        const observer = new ResizeObserver(fit);
        observer.observe(document.body);
        window.addEventListener('resize', fit);
        return () => { observer.disconnect(); window.removeEventListener('resize', fit); };
    });

    return ref;
}
