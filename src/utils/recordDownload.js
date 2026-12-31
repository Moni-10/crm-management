import { pageCanvas } from '../components/quotation/priceSheet';
import { blobOf, fileName, pdfOf, saveBlob, wordArchive } from './priceDownload';
import { escapeHtml } from './printHtml';

// Downloads one record (its details and price pictures) as a PDF, PNG, JPG or Word file.

const WIDTH = 794; // A4 at 96 dpi
const PAGE = WIDTH * 297 / 210;

const STYLES = `
body { margin: 0; }
.page { box-sizing: border-box; width: ${WIDTH}px; padding: 40px 44px; background: #fff; color: #111; font: 14px/1.4 Arial, Helvetica, sans-serif; }
.page table { width: 100%; border-collapse: collapse; }
.page .head { border-bottom: 3px solid #d6232a; margin-bottom: 14px; }
.page .head td { padding: 0 12px 10px 0; vertical-align: middle; }
.page .co { font-size: 21px; font-weight: bold; }
.page .ct, .page .meta { color: #555; font-size: 12px; }
.page h1 { font-size: 21px; margin: 0 0 2px; }
.page .meta { margin: 0 0 14px; }
.page .rows td { padding: 7px 10px; border: 1px solid #ccc; vertical-align: top; white-space: pre-wrap; overflow-wrap: anywhere; }
.page .rows td.n { width: 26px; text-align: center; color: #777; background: #fafafa; }
.page .rows td.f { width: 30%; font-weight: bold; background: #f2f4f8; }
.page .rows td.gap { border: none; padding: 0; }
.page h2 { font-size: 16px; margin: 20px 0 8px; }
.page .pic { margin: 0 0 12px; }
.page .pic img { display: block; border: 1px solid #ccc; }`;

// Any picture as a JPEG or PNG no larger than it is shown (Word does not know SVG or WebP).
async function readPicture(src, { maxWidth, maxHeight, png = false }) {
    const image = new Image();
    image.src = src;
    await image.decode();
    const natural = { width: image.naturalWidth || maxWidth, height: image.naturalHeight || maxHeight };
    const fit = Math.min(1, maxWidth / natural.width, maxHeight / natural.height);
    const width = Math.max(1, Math.round(natural.width * fit));
    const height = Math.max(1, Math.round(natural.height * fit));
    const sharp = Math.max(1, Math.min(2, natural.width / width));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * sharp);
    canvas.height = Math.round(height * sharp);
    const context = canvas.getContext('2d');
    if (!png) { context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height); }
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return { width, height, kind: png ? 'png' : 'jpeg', url: canvas.toDataURL(png ? 'image/png' : 'image/jpeg', 0.9) };
}

async function readPictures(images) {
    const groups = [];
    for (const { label, list } of images) {
        const pictures = [];
        let others = 0;
        for (const src of list || []) {
            const picture = /^data:image\//.test(src) ? await readPicture(src, { maxWidth: WIDTH - 90, maxHeight: 900 }).catch(() => null) : null;
            if (picture) pictures.push(picture); else others += 1;
        }
        if (pictures.length || others) groups.push({ label, pictures, others });
    }
    return groups;
}

const buildPage = ({ title, rows, company = {} }, logo, groups) => {
    const contact = [company.address, company.phones, company.email].filter(Boolean).map(escapeHtml).join(' · ');
    const img = (p) => `<img src="${p.src || p.url}" width="${p.width}" height="${p.height}" alt="">`;
    return `<table class="head"><tr>${logo ? `<td width="${logo.width + 12}">${img(logo)}</td>` : ''}<td><div class="co">${escapeHtml(company.name || '')}</div><div class="ct">${contact}</div></td></tr></table>
<h1>${escapeHtml(title)}</h1>
<p class="meta">${escapeHtml(new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' }))}</p>
<table class="rows">${rows.map((r, i) => `<tr><td class="n">${i + 1}</td><td class="f">${escapeHtml(r.label)}</td><td>${escapeHtml(r.value ?? '') || '—'}</td></tr>`).join('')}</table>
${groups.map((g) => `<h2>${escapeHtml(g.label)}</h2>${g.pictures.map((p) => `<div class="pic">${img(p)}</div>`).join('')}${g.others ? `<p class="meta">${g.others} more file(s) (PDF, Excel, Word...) are saved in the CRM.</p>` : ''}`).join('')}`;
};

// Nothing is cut in two at the end of a PDF page: what does not fit starts on the next one.
function breakPages(page) {
    for (const part of page.querySelectorAll('.rows tr, h2, .pic')) {
        const top = part.getBoundingClientRect().top - page.getBoundingClientRect().top;
        // A heading goes along with the picture below it.
        const last = part.nodeName === 'H2' && part.nextElementSibling ? part.nextElementSibling : part;
        const bottom = last.getBoundingClientRect().bottom - page.getBoundingClientRect().top;
        const end = (Math.floor(top / PAGE) + 1) * PAGE;
        if (bottom <= end - 30 || bottom - top > PAGE - 80) continue;
        const space = Math.ceil(end - top + 40);
        const gap = page.ownerDocument.createElement(part.nodeName === 'TR' ? 'tr' : 'div');
        if (part.nodeName === 'TR') gap.innerHTML = `<td colspan="3" class="gap" style="height:${space}px"></td>`;
        else gap.style.height = `${space}px`;
        part.before(gap);
    }
}

async function showPage(html) {
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    Object.assign(frame.style, { position: 'fixed', left: '-10000px', top: '0', width: `${WIDTH}px`, height: '1200px', border: '0' });
    await new Promise((resolve) => {
        frame.onload = resolve;
        frame.srcdoc = `<!DOCTYPE html><html><head><meta charset="UTF-8"><style>${STYLES}</style></head><body><div class="page">${html}</div></body></html>`;
        document.body.appendChild(frame);
    });
    return frame;
}

function wordOf(record, logo, groups) {
    const images = [];
    const packed = (picture) => {
        const name = `picture${images.length}.${picture.kind}`;
        images.push({ name, kind: picture.kind, data: picture.url.split(',')[1].replace(/.{76}/g, '$&\r\n') });
        return { ...picture, src: name };
    };
    const body = buildPage(record, logo && packed(logo), groups.map((g) => ({ ...g, pictures: g.pictures.map(packed) })));
    return wordArchive(`<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>${escapeHtml(record.title)}</title>
<style>@page Section1 { size: 595.3pt 841.9pt; margin: 30pt 33pt; } div.Section1 { page: Section1; }
${STYLES.replace(/^\.page \{.*$/m, 'body { font-family: Arial, sans-serif; font-size: 10.5pt; }').replace(/\.page /g, '')}</style>
</head><body><div class="Section1">${body}</div></body></html>`, images);
}

export async function downloadRecord(kind, record) {
    const name = fileName(record.title || 'Details');
    const logo = record.company?.logo ? await readPicture(record.company.logo, { maxWidth: 150, maxHeight: 56, png: true }).catch(() => null) : null;
    const groups = await readPictures(record.images || []);
    if (kind === 'word') { saveBlob(wordOf(record, logo, groups), `${name}.doc`); return; }
    const frame = await showPage(buildPage(record, logo, groups));
    try {
        if (kind === 'pdf') breakPages(frame.contentDocument.querySelector('.page'));
        const canvas = await pageCanvas(frame);
        if (kind === 'pdf') saveBlob(await pdfOf(canvas), `${name}.pdf`);
        if (kind === 'png') saveBlob(await blobOf(canvas, 'image/png'), `${name}.png`);
        if (kind === 'jpg') saveBlob(await blobOf(canvas, 'image/jpeg', 0.92), `${name}.jpg`);
    } finally {
        frame.remove();
    }
}
