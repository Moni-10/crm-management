// Prints a standalone HTML document through a hidden iframe (no pop-up window, so nothing to block).
// In the print dialog the person can also choose "Save as PDF".
export function printHtml(html) {
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    Object.assign(frame.style, { position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: '0' });
    document.body.appendChild(frame);

    const cleanup = () => setTimeout(() => frame.remove(), 1000);
    frame.onload = () => {
        frame.contentWindow.focus();
        frame.contentWindow.print();
        cleanup();
    };
    frame.srcdoc = html;
}

export const escapeHtml = (text) =>
    String(text ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[c]));

// A simple printable table report: title, optional subtitle, then headers + rows (arrays of cell text).
// landscape: true suits tables with many columns.
export function printTableReport({ title, subtitle = '', headers, rows, landscape = false }) {
    const head = headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('');
    const body = rows.map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`).join('');
    printHtml(`<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${escapeHtml(title)}</title>
<style>
@page { size: A4${landscape ? ' landscape' : ''}; margin: ${landscape ? 10 : 16}mm; }
body { font-family: Arial, Helvetica, sans-serif; color: #111; font-size: ${landscape ? 9 : 10.5}pt; }
tr { page-break-inside: avoid; }
h1 { font-size: 18pt; margin: 0 0 2px; }
p { margin: 0 0 14px; color: #555; }
table { width: 100%; border-collapse: collapse; }
th, td { padding: 6px 8px; text-align: left; border-bottom: 1px solid #ddd; vertical-align: top; }
th { background: #f2f2f2; font-size: 9.5pt; }
.head { border-bottom: 3px solid #d6232a; margin-bottom: 12px; }
</style></head><body>
<div class="head"><h1>${escapeHtml(title)}</h1></div>
<p>${escapeHtml(subtitle)} Generated ${escapeHtml(new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' }))}</p>
<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>
</body></html>`);
}

/**
 * One record as a PDF page: company heading, then a # | Field | Value table and any photos.
 * Opens the print window; choose "Save as PDF" there. The file is named after `title`.
 *   rows    - [{ label, value }] (text)
 *   images  - [{ label, list: [dataUrl, …] }] shown under the table (PDF files in the list are skipped)
 *   company - { name, address, phones, email, logo }
 */
export function printRecordPdf({ title, rows, images = [], company = {} }) {
    const body = rows.map((r, i) => `<tr><td class="n">${i + 1}</td><th>${escapeHtml(r.label)}</th><td>${escapeHtml(r.value ?? '') || '<span class="m">—</span>'}</td></tr>`).join('');
    const pictures = images
        .map((g) => ({ ...g, list: (g.list || []).filter((src) => /^data:image\//.test(src) || /\.(png|jpe?g|webp|gif)(\?|$)/i.test(src)) }))
        .filter((g) => g.list.length)
        .map((g) => `<h2>${escapeHtml(g.label)}</h2><div class="pics">${g.list.map((src) => `<img src="${escapeHtml(src)}" alt="">`).join('')}</div>`)
        .join('');
    const contact = [company.address, company.phones, company.email].filter(Boolean).map(escapeHtml).join(' · ');
    printHtml(`<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${escapeHtml(title)}</title>
<style>
@page { size: A4; margin: 14mm; }
body { font-family: Arial, Helvetica, sans-serif; color: #111; font-size: 10.5pt; }
.head { display: flex; align-items: center; gap: 12px; border-bottom: 3px solid #d6232a; padding-bottom: 8px; margin-bottom: 12px; }
.head img { height: 42px; }
.head .co { font-size: 15pt; font-weight: bold; }
.head .ct { color: #555; font-size: 9pt; }
h1 { font-size: 16pt; margin: 0 0 2px; }
p.meta { margin: 0 0 12px; color: #666; font-size: 9pt; }
table { width: 100%; border-collapse: collapse; }
th, td { padding: 6px 8px; text-align: left; vertical-align: top; border: 1px solid #ccc; }
th { width: 32%; background: #f2f4f8; font-weight: bold; }
td.n { width: 26px; text-align: center; color: #888; background: #fafafa; }
tr { page-break-inside: avoid; }
.m { color: #999; }
h2 { font-size: 12pt; margin: 16px 0 6px; }
.pics { display: flex; flex-wrap: wrap; gap: 8px; }
.pics img { max-width: 48%; max-height: 260px; border: 1px solid #ccc; object-fit: contain; page-break-inside: avoid; }
</style></head><body>
<div class="head">${company.logo ? `<img src="${escapeHtml(company.logo)}" alt="">` : ''}<div><div class="co">${escapeHtml(company.name || '')}</div><div class="ct">${contact}</div></div></div>
<h1>${escapeHtml(title)}</h1>
<p class="meta">Generated ${escapeHtml(new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' }))}</p>
<table><tbody>${body}</tbody></table>
${pictures}
</body></html>`);
}
