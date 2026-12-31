import { escapeHtml } from './sheetText';

// The watermark of price lists and quotations: the company name, pale, in a circle in the
// middle of every A4 page (or of the table on it), behind the text.

const PAGE_MIDDLE = { x: 105, y: 148.5 }; // mm

/** -> an A4 picture (SVG) with only the watermark on it */
export function watermarkSvg(companyName, { x, y } = PAGE_MIDDLE) {
    const name = String(companyName || '').replace(/[\u2122\u00ae\u200b]/g, '').replace(/\s+/g, ' ').trim() || 'Mohindra Mechanical Works';
    // Up to three lines of about the same length, as large as the circle allows.
    const words = name.split(' ');
    const lines = [];
    const longest = Math.max(name.length / 3, ...words.map((word) => word.length));
    for (const word of words) {
        if (lines.length && `${lines.at(-1)} ${word}`.length <= longest) lines[lines.length - 1] += ` ${word}`;
        else lines.push(word);
    }
    const radius = 34; // mm
    const size = Math.min(...lines.map((line, i) => {
        // Half the line's width and its distance from the middle, both for text of size 1.
        const across = line.length * 0.55 / 2;
        const away = (Math.abs(i - (lines.length - 1) / 2) + 0.4) * 1.08;
        return (radius - 3.5) / Math.hypot(across, away);
    }));
    const ring = (r, width) => `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="#0b3a75" stroke-width="${width}"/>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="794" height="1123" viewBox="0 0 210 297"><g opacity="0.12">${ring(radius, 1)}${ring(radius - 1.9, 0.35)}<g text-anchor="middle" font-family="Calibri, Carlito, Arial, sans-serif" font-weight="700" font-size="${size.toFixed(1)}" fill="#0b3a75">${lines.map((line, i) => `<text x="${x}" y="${(y + (i - (lines.length - 1) / 2) * size * 1.08 + size * 0.32).toFixed(1)}">${escapeHtml(line)}</text>`).join('')}</g></g></svg>`;
}

/** The same as the background of the pages. selector = the element that is one or more A4 pages */
export const watermarkCss = (selector, companyName, middle) => `${selector} { background-image: url("data:image/svg+xml,${encodeURIComponent(watermarkSvg(companyName, middle))}"); background-size: 210mm 297mm; background-repeat: repeat-y; }`;
