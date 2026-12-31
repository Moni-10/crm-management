import { rowText } from './wordFile';
import { child, children, descendants, textOf, xmlTree } from './xmlTree';

// Turns a price Excel into the page of a price list: letterhead lines, title, tables and text lines, with the
// bold, sizes, colours, borders and joined cells of the Excel. The library is passed in, so that the page
// loads it only when a file is chosen.

const escape = (text) => text.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const INDEXED = ['000000', 'FFFFFF', 'FF0000', '00FF00', '0000FF', 'FFFF00', 'FF00FF', '00FFFF'];
const NO_BORDER = [0, 0, 0, 0]; // top, right, bottom, left
const MAX_COLUMNS = 60;

const columnOf = (ref) => [...ref.replace(/\d/g, '')].reduce((n, letter) => n * 26 + letter.charCodeAt(0) - 64, 0) - 1;

function colorOf(element, theme) {
    const a = element?.a;
    if (!a) return '';
    let hex = '';
    if (a.rgb) hex = a.rgb.slice(-6);
    else if (a.theme !== undefined) hex = theme[[1, 0, 3, 2, 4, 5, 6, 7, 8, 9][Number(a.theme)] ?? 0] || '';
    else if (a.indexed !== undefined && Number(a.indexed) < 16) hex = INDEXED[Number(a.indexed) % 8];
    const tint = Number(a.tint || 0);
    if (hex && tint) {
        hex = [0, 2, 4].map((i) => {
            const value = parseInt(hex.slice(i, i + 2), 16);
            return Math.round(tint < 0 ? value * (1 + tint) : value + (255 - value) * tint).toString(16).padStart(2, '0');
        }).join('');
    }
    return hex.toUpperCase();
}
const isBlack = (hex) => !hex || /^(0[0D]){3}$/.test(hex);

// ä at the end of the company name is the ™ sign of the Symbol font.
const fixSymbol = (text, font) => (/symbol/i.test(font?.name || '') ? text.replace(/ä/g, '™') : text.replace(/ä\s*$/, '™'));

// The letterhead: whom to call at the top right, the company name, then the logo beside the address lines.
export function letterheadHtml(lines, contact = 'AZADVINDER SINGH<br>CALL US:- 9999778804') {
    let people = '';
    let name = 'Mohindra Mechanical Works™';
    const top = [];
    const rest = [];
    for (const line of lines) {
        const call = /^(GST NO\s*:?-?\s*\w{15})?\s*(azadvinder singh|call us)\s*:?-?\s*(\d*)$/i.exec(line);
        if (call) {
            if (call[1]) top.push(call[1]);
            if (/call/i.test(call[2]) || call[3]) people = `AZADVINDER SINGH<br>CALL US:- ${call[3]}`;
        } else if (/^mohindra mechanical works/i.test(line)) name = line;
        else if (/^GST NO/i.test(line)) top.push(line);
        else rest.push(line);
    }
    const lineHtml = (line) => `<p>${escape(line).replace(/^(Unit-\d\s*:)/i, '<span style="color:#e00000;">$1</span>')}</p>`;
    return `<div class="ph-contact">${people || contact}</div>${top.map((t) => `<p class="ph-gst">${escape(t)}</p>`).join('')}<p class="ph-name">${escape(name)}</p>
<div class="ph"><img class="ph-logo" src="/quotation-images/mmw-logo.png" alt=""><div class="ph-lines">${rest.map((line) => (/ISO 9001/i.test(line) ? `<p class="ph-iso">${escape(line)}</p>` : lineHtml(line))).join('')}</div></div>`;
}

// The letterhead of one of our companies. The first one has its own lines, like on the price Excels.
export function companyHead(company) {
    if (!company || company.id === 1) return letterheadHtml(STANDARD_HEAD);
    const joined = (text, sign) => String(text || '').split('\n').map((t) => t.trim().replace(/,$/, '')).filter(Boolean).join(sign);
    const logo = /^data:image\/(png|jpeg|webp|gif);/.test(company.logo || '') ? `<img class="ph-logo" src="${company.logo}" alt="">` : `<p class="ph-short">${escape(company.shortName || '')}</p>`;
    const lines = [joined(company.tagline, ' '), joined(company.address, ', '), joined(company.phones, ', '), [company.email && `E-MAIL : ${company.email}`, company.website && `WEB SITE : ${company.website}`].filter(Boolean).join(',  ')].filter(Boolean);
    return `<div class="ph-contact">AZADVINDER SINGH<br>CALL US:- 9999778804</div>${company.gstin ? `<p class="ph-gst">GST NO :- ${escape(company.gstin)}</p>` : ''}<p class="ph-name">${escape(company.name)}</p><div class="ph">${logo}<div class="ph-lines">${lines.map((line) => `<p>${escape(line)}</p>`).join('')}</div></div>`;
}

// A price list written in Word: { text, tables } of readWord() -> { title, body }. Tables stay tables.
export function priceListFromWord({ text, tables }) {
    const found = [];
    for (const rows of [...tables].sort((a, b) => b.length - a.length)) {
        const block = rows.map(rowText).join('\n');
        if (!block.trim() || rows.every((r) => r.length < 2)) continue;
        const free = (at, end) => !found.some((f) => at < f.end && end > f.at);
        let at = text.indexOf(block);
        while (at >= 0 && !free(at, at + block.length)) at = text.indexOf(block, at + 1);
        if (at >= 0) {
            found.push({ at, end: at + block.length, rows });
            continue;
        }
        // Files saved as a web page have other spaces between the cells.
        const cells = rows.flat().map((cell) => cell.trim()).filter(Boolean).map((cell) => cell.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'));
        const match = new RegExp(cells.join('\\s*')).exec(text);
        if (match && free(match.index, match.index + match[0].length)) found.push({ at: match.index, end: match.index + match[0].length, rows });
    }
    found.sort((a, b) => a.at - b.at);
    const lines = (part) => part.split('\n').map((line) => line.trim()).filter(Boolean);
    let first = lines(text.slice(0, found[0]?.at ?? text.length));
    const headEnd = first.slice(0, 14).findIndex((line) => /WEB ?SITE/i.test(line));
    const head = headEnd >= 0 ? first.slice(0, headEnd + 1) : STANDARD_HEAD;
    first = first.slice(headEnd + 1);
    const title = first.shift() || '';
    const paragraphs = (list) => list.map((line) => `<p>${escape(line)}</p>`).join('');
    let body = letterheadHtml(head) + (title ? `<h1>${escape(title)}</h1>` : '') + paragraphs(first);
    found.forEach((f, i) => {
        const columns = Math.max(...f.rows.map((r) => r.length));
        body += `<table><tbody>${f.rows.map((r) => `<tr>${Array.from({ length: columns }, (_, c) => `<td>${escape(r[c] || '').replace(/\n/g, '<br>') || '<br>'}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
        body += paragraphs(lines(text.slice(f.end, found[i + 1]?.at ?? text.length)));
    });
    return { title, body };
}

export const STANDARD_HEAD = [
    'GST NO :- 07AFOPB9017R1ZU', 'Mohindra Mechanical Works™', 'Office Cum Works :',
    'Unit-1 : RZ-73 Nursingh Garden, Khyala Village, New Delhi-110018',
    'Unit-2 : B-143, Sector-1, DSIDC, Bawana Indl. Area, New Delhi-110039',
    'Unit-3 : Plot No- 414 HSIDC Phase-1 Distt Sonipat Haryana-131001',
    'Mobile - +91-9312944733, +91-9999778804 MR. AZAD VINDER SINGH',
    'E-MAIL : info@mmwmachine.com,  WEB SITE : www.mmwmachine.com'
];

/**
 * All filled sheets of a workbook.
 *   XLSX - the loaded 'xlsx' library;  bytes - Uint8Array of an .xlsx file
 * -> [{ sheet, title, body }]
 */
export function priceListsFromExcel(XLSX, bytes) {
    const box = XLSX.CFB.read(bytes, { type: 'array' });
    const xml = (path) => {
        const entry = XLSX.CFB.find(box, path);
        return entry ? xmlTree(new TextDecoder().decode(Uint8Array.from(entry.content))) : null;
    };
    const workbookXml = xml('/xl/workbook.xml');
    if (!workbookXml) throw new Error('Save the file as .xlsx in Excel and choose it again');
    const workbook = XLSX.read(bytes, { type: 'array' });

    const style = child(xml('/xl/styles.xml'), 'styleSheet');
    const scheme = descendants(xml('/xl/theme/theme1.xml'), 'a:clrScheme')[0];
    const theme = scheme ? scheme.c.filter((x) => x.n).map((x) => { const c = x.c.find((y) => y.n); return c.a.lastClr || c.a.val; }) : [];
    const fontOf = (e) => ({
        bold: Boolean(child(e, 'b')) && child(e, 'b').a.val !== '0', italic: Boolean(child(e, 'i')), underline: Boolean(child(e, 'u')),
        size: Number(child(e, 'sz')?.a.val || 11), color: colorOf(child(e, 'color'), theme), name: child(e, 'name')?.a.val || child(e, 'rFont')?.a.val
    });
    const fonts = children(child(style, 'fonts'), 'font').map(fontOf);
    const fills = children(child(style, 'fills'), 'fill').map((e) => {
        const pattern = child(e, 'patternFill');
        return pattern?.a.patternType === 'solid' ? colorOf(child(pattern, 'fgColor'), theme) : '';
    });
    const borders = children(child(style, 'borders'), 'border').map((e) => ['top', 'right', 'bottom', 'left'].map((side) => {
        const kind = child(e, side)?.a.style;
        return kind ? (/medium|thick|double/.test(kind) ? 2 : 1) : 0;
    }));
    const formats = children(child(style, 'cellXfs'), 'xf');
    const strings = children(child(xml('/xl/sharedStrings.xml'), 'sst'), 'si');
    const targets = Object.fromEntries(descendants(xml('/xl/_rels/workbook.xml.rels'), 'Relationship').map((r) => [r.a.Id, r.a.Target]));

    return descendants(workbookXml, 'sheet').flatMap((entry) => {
        const sheet = workbook.Sheets[entry.a.name];
        const sheetXml = child(xml(`/xl/${targets[entry.a['r:id']].replace(/^\/?(xl\/)?/, '')}`), 'worksheet');
        if (!sheetXml || !sheet?.['!ref']) return [];

        const readCell = (c) => {
            const format = formats[Number(c.a.s || 0)] || { a: {}, c: [] };
            const font = fonts[Number(format.a.fontId || 0)] || fontOf(null);
            const value = sheet[c.a.r];
            let text = value ? String(value.w ?? value.v ?? '') : '';
            let runs = null;
            if (c.a.t === 's' && child(c, 'v')) {
                const string = strings[Number(textOf(child(c, 'v')))];
                text = textOf(string);
                const parts = children(string, 'r');
                if (parts.length) runs = parts.map((r) => ({ text: textOf(child(r, 't') || { c: [] }), font: child(r, 'rPr') ? fontOf(child(r, 'rPr')) : font }));
            }
            return {
                column: columnOf(c.a.r), text, runs, font, border: borders[Number(format.a.borderId || 0)] || NO_BORDER,
                fill: fills[Number(format.a.fillId || 0)] || '', align: child(format, 'alignment')?.a.horizontal, number: value?.t === 'n'
            };
        };
        const rows = children(child(sheetXml, 'sheetData'), 'row').map((r) => ({ index: Number(r.a.r) - 1, cells: children(r, 'c').map(readCell) }));
        const filled = rows.filter((r) => r.cells.some((c) => c.text.trim()));
        if (!filled.length) return [];

        const merges = new Map();
        const covered = new Set();
        for (const m of sheet['!merges'] || []) {
            merges.set(`${m.s.r},${m.s.c}`, m);
            for (let r = m.s.r; r <= m.e.r; r++) for (let c = m.s.c; c <= m.e.c; c++) if (r !== m.s.r || c !== m.s.c) covered.add(`${r},${c}`);
        }
        const widths = {};
        for (const c of children(child(sheetXml, 'cols'), 'col')) {
            for (let i = Number(c.a.min); i <= Math.min(Number(c.a.max), MAX_COLUMNS); i++) widths[i - 1] = Number(c.a.width);
        }
        const widthOf = (c) => widths[c] ?? 9;

        // The letterhead ends with the line of the web site.
        const headEnd = filled.findIndex((r) => r.cells.some((c) => /WEB ?SITE/i.test(c.text)));
        const head = headEnd >= 0 && headEnd < 14 ? filled.slice(0, headEnd + 1) : [];
        const bodyRows = rows.filter((r) => r.index > (head.at(-1)?.index ?? -1) && r.index <= filled.at(-1).index);
        const headLines = head.flatMap((r) => r.cells.map((c) => fixSymbol(c.text.trim(), c.font).replace(/\s*™$/, '™')).filter(Boolean));

        const sizes = bodyRows.flatMap((r) => r.cells.filter((c) => c.text.trim()).map((c) => c.font.size)).sort((a, b) => a - b);
        const base = sizes[Math.floor(sizes.length / 2)] || 11;
        const css = (font) => {
            const size = font.size / base;
            return [
                `font-weight:${font.bold ? 700 : 400};`, font.italic && 'font-style:italic;', font.underline && 'text-decoration:underline;',
                !isBlack(font.color) && `color:#${font.color};`, Math.abs(size - 1) > 0.03 && `font-size:${Math.min(2, Math.max(0.7, size)).toFixed(2)}em;`
            ].filter(Boolean).join('');
        };
        const lines = (text) => escape(text).replace(/\r?\n/g, '<br>');
        const inner = (cell) => (cell.runs?.some((r) => css(r.font) !== css(cell.runs[0].font))
            ? cell.runs.map((r) => `<span style="${css(r.font)}">${lines(fixSymbol(r.text, r.font))}</span>`).join('')
            : lines(fixSymbol(cell.text, cell.font)));

        const inMerge = (r) => [...merges.values()].some((m) => m.s.r < r.index && m.e.r >= r.index);
        const inTable = (r) => r.cells.filter((c) => c.border.filter(Boolean).length >= 2).length >= 2 || inMerge(r);
        const lastColumn = (r, c) => merges.get(`${r.index},${c.column}`)?.e.c ?? c.column;
        const tableCells = bodyRows.filter(inTable).flatMap((r) => r.cells.filter((c) => c.text.trim() || c.border.some(Boolean)).map((c) => [c.column, lastColumn(r, c)]));
        const from = Math.min(...tableCells.map(([a]) => a), Infinity);
        const to = Math.max(...tableCells.map(([, b]) => b), 0);
        const at = (r, column) => r?.cells.find((c) => c.column === column);

        const tableHtml = (tableRows) => {
            let total = 0;
            for (let c = from; c <= to; c++) total += widthOf(c);
            let html = '<table><colgroup>';
            for (let c = from; c <= to; c++) html += `<col style="width:${(widthOf(c) / total * 100).toFixed(1)}%">`;
            html += '</colgroup><tbody>';
            tableRows.forEach((row, rowNo) => {
                html += '<tr>';
                for (let c = from; c <= to; c++) {
                    if (covered.has(`${row.index},${c}`)) continue;
                    const cell = at(row, c) || { text: '', font: { bold: true, size: base }, border: NO_BORDER };
                    const merge = merges.get(`${row.index},${c}`);
                    let colspan = merge ? Math.min(merge.e.c, to) - c + 1 : 1;
                    const rowspan = merge ? tableRows.filter((r) => r.index >= merge.s.r && r.index <= merge.e.r).length : 1;
                    let border = [...cell.border];
                    if (merge) {
                        const edge = (r, column) => at(rows.find((x) => x.index === r), column)?.border || NO_BORDER;
                        border = [cell.border[0], edge(merge.s.r, merge.e.c)[1], edge(merge.e.r, c)[2], cell.border[3]];
                    } else if (c === from && cell.text.trim() && !row.cells.some((x) => x.column > from && x.column <= to && (x.text.trim() || x.border[3]))) {
                        colspan = to - from + 1; // a note over the whole width
                        border[1] = at(row, to)?.border[1] || border[1];
                    }
                    // Excel keeps a line between two cells in either of them.
                    border = [
                        border[0] || at(tableRows[rowNo - 1], c)?.border[2] || 0,
                        border[1] || at(row, c + colspan)?.border[3] || 0,
                        border[2] || at(tableRows[rowNo + rowspan], c)?.border[0] || 0,
                        border[3] || (c > from && at(row, c - 1)?.border[1]) || 0
                    ];
                    const align = ['center', 'right', 'left'].includes(cell.align) ? cell.align : cell.number ? 'right' : 'left';
                    const style = [
                        cell.text.trim() && css(cell.font), cell.fill && cell.fill !== 'FFFFFF' && `background-color:#${cell.fill};`,
                        align !== 'center' && `text-align:${align};`, !border.every((b) => b === 1) && `border-width:${border.map((b) => (b ? `${b}px` : '0')).join(' ')};`
                    ].filter(Boolean).join('');
                    html += `<td${colspan > 1 ? ` colspan="${colspan}"` : ''}${rowspan > 1 ? ` rowspan="${rowspan}"` : ''}${style ? ` style="${style}"` : ''}>${cell.text.trim() ? inner(cell).replace(/^ +| +$/g, '') : '<br>'}</td>`;
                    c += colspan - 1;
                }
                html += '</tr>';
            });
            return `${html}</tbody></table>`;
        };

        const parts = [];
        let title = '';
        let table = [];
        let gap = false;
        const flush = () => {
            while (table.length && !table.at(-1).cells.some((c) => c.text.trim())) table.pop();
            if (table.length) parts.push(tableHtml(table));
            table = [];
        };
        for (const row of bodyRows) {
            const shown = row.cells.filter((c) => c.text.trim());
            if (inTable(row)) {
                if (shown.length || table.length) table.push(row);
                continue;
            }
            flush();
            if (!shown.length) {
                gap = true;
                continue;
            }
            const space = gap && parts.length ? 'margin-top:0.7em;' : '';
            const text = shown[0].text.trim();
            if (shown.length === 1 && !title && !parts.some((p) => p.startsWith('<table')) && !/^(gst|note|mob)/i.test(text)) {
                title = text;
                parts.push(`<h1>${inner(shown[0]).trim()}</h1>`);
            } else if (shown.length === 1) {
                parts.push(`<p style="${css(shown[0].font)}${shown[0].align === 'center' ? 'text-align:center;' : ''}${space}">${inner(shown[0]).trimEnd()}</p>`);
            } else {
                parts.push(`<p style="${space}">${shown.map((c) => `<span style="${css(c.font)}">${inner(c)}</span>`).join('\t')}</p>`);
            }
            gap = false;
        }
        flush();
        return [{ sheet: entry.a.name, title, body: `${headLines.length ? letterheadHtml(headLines) : ''}\n${parts.join('\n')}` }];
    });
}
