import writeXlsxFile from 'write-excel-file/browser';
import { downloadCsv } from './spreadsheet';

// Downloads one table (headers + rows of cells) as Excel, Word or CSV. `base` is the file name without extension.

const text = (value) => (value === null || value === undefined ? '' : String(value));

function saveBlob(blob, filename) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export async function downloadExcel(base, headers, rows) {
    const data = [
        headers.map((h) => ({ value: text(h), fontWeight: 'bold', backgroundColor: '#E8EEF7' })),
        // Text stays text, so mobile numbers keep their leading zeros; real numbers stay numbers.
        ...rows.map((cells) => cells.map((c) => (typeof c === 'number' ? c : text(c) || null)))
    ];
    const columns = headers.map((h, i) => ({
        width: Math.min(50, Math.max(text(h).length, ...rows.map((r) => text(r[i]).length)) + 2)
    }));
    await writeXlsxFile([{ data, sheet: 'Sheet1', columns, stickyRowsCount: 1 }]).toFile(`${base}.xlsx`);
}

const escapeHtml = (value) => text(value).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

// A Word document (.doc) holding the table; Word opens it directly. Landscape, so wide tables fit.
export function downloadWord(base, title, headers, rows) {
    const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<style>
@page Section1 { size: 841.9pt 595.3pt; mso-page-orientation: landscape; margin: 36pt; }
div.Section1 { page: Section1; }
body { font-family: Calibri, Arial, sans-serif; font-size: 10pt; }
h1 { font-size: 16pt; margin: 0 0 4pt; }
p.meta { color: #555; margin: 0 0 10pt; }
table { border-collapse: collapse; width: 100%; }
th, td { border: 1px solid #999; padding: 4pt 6pt; vertical-align: top; text-align: left; }
th { background: #E8EEF7; font-weight: bold; }
</style></head>
<body><div class="Section1">
<h1>${escapeHtml(title)}</h1>
<p class="meta">${rows.length} row(s) · ${escapeHtml(new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }))}</p>
<table><thead><tr>${headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead>
<tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c).replace(/\n/g, '<br>')}</td>`).join('')}</tr>`).join('\n')}</tbody></table>
</div></body></html>`;
    saveBlob(new Blob(['\uFEFF', html], { type: 'application/msword' }), `${base}.doc`);
}

export function downloadCsvFile(base, headers, rows) {
    downloadCsv(`${base}.csv`, headers, rows);
}
