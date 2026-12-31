import { escapeHtml } from './sheetText';
import { cleanHtml } from './richText';
import { watermarkCss } from './watermark';

// A price list as one upright A4 page: company heading, title, price table and the lines below it.
// The text shrinks until everything fits on the page, however wide the Excel was.

const RING = '#d7191c'; // the circle around the logo

const STYLES = `
@page { size: A4 portrait; margin: 0; }
* { box-sizing: border-box; margin: 0; padding: 0; }
html { background: #fff; }
.page { --ps: 11pt; --name: 34pt; --title: 20pt; }
body { color: #000; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.page { position: relative; width: 210mm; min-height: 296.5mm; padding: 8mm 8mm 7mm; background: #fff; font-family: Calibri, Carlito, Arial, sans-serif; font-size: var(--ps); line-height: 1.22; font-weight: 700; outline: none; }
.page p, .page div { white-space: pre-wrap; tab-size: 8mm; overflow-wrap: anywhere; }
.page .ph-contact { font-family: Bahnschrift, 'DIN Alternate', 'Arial Narrow', Arial, sans-serif; font-size: 19pt; line-height: 1.12; letter-spacing: 0.2mm; text-align: center; width: fit-content; margin-left: auto; }
.page .ph-name { margin: 0.5mm 0 1mm; font-size: var(--name); line-height: 1.1; text-align: center; white-space: nowrap; }
.page .ph-gst { font-size: 11.5pt; text-align: center; }
.page .ph { display: flex; gap: 5mm; align-items: center; margin-bottom: 3mm; }
.page .ph-logo { position: relative; left: var(--right, 0); flex: none; width: 37mm; height: 37mm; padding: var(--logo, 4mm); border: 0.7mm solid ${RING}; border-radius: 50%; background: #fff; object-fit: contain; overflow: visible; }
.page .ph-lines { flex: 1; font-size: 11.5pt; line-height: 1.3; text-align: center; }
.page .ph-short { flex: none; min-width: 37mm; font-size: 30pt; line-height: 1.2; text-align: center; color: #d7191c; }
.page .ph-iso { font-size: 10pt; text-decoration: underline; }
.page h1 { margin: 2mm 0 2mm; font-size: var(--title); line-height: 1.12; text-align: center; }
.page table { width: 100%; margin: 0 0 2mm; border-collapse: collapse; table-layout: fixed; }
.page td { padding: 0.32em 0.25em; border: 0 solid #000; border-width: 1px; vertical-align: middle; text-align: center; white-space: pre-wrap; overflow-wrap: break-word; }
.page.measure { min-height: 0; }
.page.measure:not(.sized) h1 { white-space: nowrap; }
.page.measure td { padding-left: 0.55em; padding-right: 0; overflow-wrap: normal; }
.page.measure td * { overflow-wrap: normal; }
.page img:not(.ph-logo) { max-width: 60mm; max-height: 60mm; margin: 2mm 3mm 0 0; }
.page tr:last-child td:is([style*="border-width:1px 1px 0 1px"], [style*="border-width:0 1px 0 1px"], [style*="border-width:1px 1px 0px;"], [style*="border-width:0px 1px;"]) { border-bottom-width: 1px !important; }
.page tr { break-inside: avoid; }
.page tr[data-empty] td { padding-top: 0; padding-bottom: 0; line-height: 0.45; }
@media screen {
    .page[data-rich] { cursor: text; }
    .page ::selection { background: #1a73e8; color: #fff; }
    .page[data-rich]:focus td { outline: 1px dotted #bbb; }
}
`;

// Largest text with which no word is cut off and the page is not longer than one sheet, but at least 6 pt.
// The company name and the titles take one line. The sizes are set on the page itself, not in its text,
// so they are never saved.
const FIT = `
(function () {
    var page = document.querySelector('.page');
    var onePage = !document.body.hasAttribute('data-large');
    var largest = 13 * (Number(document.body.getAttribute('data-size')) || 100) / 100;
    function fitPage() {
    page.querySelectorAll('tr[data-empty]').forEach(function (r) { r.removeAttribute('data-empty'); });
    var full = 296.5 / 25.4 * 96 + 1;
    if (!onePage) full = 1e6;
    var some = Array.prototype.some;
    function set(name, size) { page.style.setProperty(name, size + 'pt'); }
    function tooWide(selector) {
        return some.call(page.querySelectorAll(selector), function (e) { return e.scrollWidth > e.clientWidth; });
    }
    // Prices stay on one line as long as the text does not get too small for that.
    var prices = Array.prototype.filter.call(page.querySelectorAll('td'), function (e) { return /^[\\d\\s.,/-]*\\d[\\d\\s.,/-]*$/.test(e.textContent) && !e.querySelector('p, div, br'); });
    function wrapPrices(value) { prices.forEach(function (e) { e.style.whiteSpace = value; }); }
    page.classList.add('measure');
    for (var name = 38; name > 16; name -= 0.5) { set('--name', name); if (!tooWide('.ph-name')) break; }
    for (var title = 23; title > 14; title -= 0.5) { set('--title', title); if (!tooWide('h1')) break; }
    page.classList.add('sized');
    function fit(least) {
        for (var size = largest; size >= Math.min(least, largest); size -= 0.25) {
            set('--ps', size);
            if (page.offsetHeight <= full && !tooWide('td')) return true;
        }
        return false;
    }
    wrapPrices('nowrap');
    var done = fit(10);
    if (!done) {
        // The empty lines of the Excel take less room, so that the text can stay larger. Not saved.
        page.querySelectorAll('tr').forEach(function (r) { if (!r.textContent.trim() && !r.querySelector('img, [rowspan]')) r.setAttribute('data-empty', ''); });
        done = fit(8.5);
    }
    wrapPrices('');
    // Too much for one page even with small text: readable text on two pages is better.
    if (!done && !fit(6)) {
        full = 1e6;
        fit(6);
    }
    page.classList.remove('measure', 'sized');
    }
    // The whole logo inside its circle, whatever its shape.
    function fitLogo() {
        var logo = page.querySelector('img.ph-logo');
        if (!logo || !logo.naturalWidth) return;
        var share = logo.naturalWidth / Math.sqrt(Math.pow(logo.naturalWidth, 2) + Math.pow(logo.naturalHeight, 2)) * 0.98;
        page.style.setProperty('--logo', (35.6 * (1 - share) / 2).toFixed(2) + 'mm');
        // A little to the right, but never onto a long address line.
        page.style.setProperty('--right', '0px');
        var range = document.createRange();
        var free = 34 + 10;
        var lines = page.querySelector('.ph-lines');
        if (lines) {
            // Only the letters count, not the empty space beside a line.
            var walker = document.createTreeWalker(lines, NodeFilter.SHOW_TEXT);
            while (walker.nextNode()) {
                if (!walker.currentNode.textContent.trim()) continue;
                range.selectNodeContents(walker.currentNode);
                Array.prototype.forEach.call(range.getClientRects(), function (r) { if (r.width > 1) free = Math.min(free, r.left - logo.getBoundingClientRect().right); });
            }
        }
        page.style.setProperty('--right', Math.max(0, free - 10) + 'px');
    }
    fitLogo();
    page.addEventListener('load', fitLogo, true);
    fitPage();
    window.fitPage = fitPage; // called again after editing
})();`;

// The whole logo stays inside its circle: how much of the circle's inner width a logo of this shape may take.
const logoShare = (width, height) => width / Math.hypot(width, height);

/** The logo in its circle as a picture, for files that cannot draw a circle. -> canvas */
export function roundLogo(image) {
    const size = 480;
    const ring = size * 0.7 / 37;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const context = canvas.getContext('2d');
    context.beginPath();
    context.arc(size / 2, size / 2, (size - ring) / 2, 0, Math.PI * 2);
    context.fillStyle = '#fff';
    context.fill();
    const width = (size - 2 * ring) * logoShare(image.naturalWidth, image.naturalHeight) * 0.98;
    const height = width * image.naturalHeight / image.naturalWidth;
    context.drawImage(image, (size - width) / 2, (size - height) / 2, width, height);
    context.lineWidth = ring;
    context.strokeStyle = RING;
    context.stroke();
    return canvas;
}

/** The company name at the top of the sheet, '' without a letterhead. It is also the watermark. */
export const nameOnSheet = (body) => new DOMParser().parseFromString(body, 'text/html').querySelector('.ph-name')?.textContent || '';

// How the sheet is shown and printed, kept on this computer.
//   onePage - text small enough for one page
//   offsetX, offsetY - mm;  size - largest text size in percent
export const DEFAULT_VIEW = { onePage: true, offsetX: 0, offsetY: 0, size: 100 };
const VIEW_KEY = 'priceListView';
export function loadView() {
    try {
        return { ...DEFAULT_VIEW, ...JSON.parse(localStorage.getItem(VIEW_KEY)) };
    } catch {
        return { ...DEFAULT_VIEW };
    }
}
export function saveView(view) {
    try { localStorage.setItem(VIEW_KEY, JSON.stringify(view)); } catch { /* only for this visit then */ }
}

// The same price list with the letterhead of another of our companies. The name to call at the top right stays.
export function withLetterhead(body, headHtml) {
    const page = new DOMParser().parseFromString(cleanHtml(body), 'text/html').body;
    const head = new DOMParser().parseFromString(headHtml, 'text/html').body;
    const contact = page.querySelector('.ph-contact');
    if (contact) head.querySelector('.ph-contact')?.replaceWith(contact);
    page.querySelectorAll('.ph, .ph-gst, .ph-name').forEach((e) => e.remove());
    return cleanHtml(head.innerHTML + page.innerHTML);
}
export const companyOnSheet = (body, companies) => {
    const plain = (text) => String(text || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const name = plain(new DOMParser().parseFromString(body, 'text/html').querySelector('.ph-name')?.textContent);
    return companies.find((c) => name && name.startsWith(plain(c.name)))?.id || '';
};

export const buildPriceHtml = (list, { editable = false, view = DEFAULT_VIEW } = {}) => `<!DOCTYPE html>
<html><head><meta charset="UTF-8"><title>${escapeHtml(list.title || 'Price list')}</title><style>${STYLES}${watermarkCss('.page', nameOnSheet(list.body))}</style></head>
<body${view.onePage ? '' : ' data-large'} data-size="${Number(view.size) || 100}"><div class="page" style="left:${Number(view.offsetX) || 0}mm;top:${Number(view.offsetY) || 0}mm"${editable ? ' data-rich contenteditable="true" spellcheck="false"' : ''}>${cleanHtml(list.body)}</div><script>${FIT}</script></body></html>`;

/** The page as a picture. frame = the iframe that shows it. -> canvas */
export async function pageCanvas(frame) {
    const doc = frame.contentDocument;
    const page = doc.querySelector('.page').cloneNode(true);
    page.style.left = page.style.top = '0';
    page.removeAttribute('contenteditable');
    for (const image of page.querySelectorAll('img')) {
        const blob = await (await fetch(image.src)).blob();
        image.src = await new Promise((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.readAsDataURL(blob);
        });
    }
    const { offsetWidth: width, offsetHeight: height } = doc.querySelector('.page');
    const markup = `<div xmlns="http://www.w3.org/1999/xhtml"><style>${[...doc.querySelectorAll('style')].map((s) => s.textContent).join('\n').replace(/@media screen \{[\s\S]*?\n\}/, '')}</style>${new XMLSerializer().serializeToString(page)}</div>`;
    const picture = new Image();
    picture.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><foreignObject width="100%" height="100%">${markup}</foreignObject></svg>`)}`;
    await picture.decode();
    const canvas = document.createElement('canvas');
    canvas.width = width * 2.5;
    canvas.height = height * 2.5;
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(picture, 0, 0, canvas.width, canvas.height);
    return canvas;
}
