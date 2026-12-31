import writeXlsxFile from 'write-excel-file/browser';
import { nameOnSheet, pageCanvas, roundLogo } from '../components/quotation/priceSheet';
import { watermarkSvg } from '../components/quotation/watermark';

// Downloads the open price list as a picture, PDF, Word or Excel file.
//   frame - the iframe that shows the sheet;  name - file name without extension

export function saveBlob(blob, filename) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}
export const blobOf = (canvas, type, quality) => new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The picture could not be made'))), type, quality));
export const fileName = (title) => title.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'price-list';
const escape = (text) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** The company name in its circle as a see-through A4 picture. -> Blob */
async function watermarkOf(page) {
    const svg = watermarkSvg(nameOnSheet(page.innerHTML));
    const picture = new Image();
    picture.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
    await picture.decode();
    const canvas = document.createElement('canvas');
    canvas.width = 1191;
    canvas.height = 1684;
    canvas.getContext('2d').drawImage(picture, 0, 0, canvas.width, canvas.height);
    return blobOf(canvas, 'image/png');
}

// ---------- PDF: every A4 page is one sharp picture of the sheet ----------

export async function pdfOf(canvas) {
    const pageHeight = Math.round(canvas.width * 297 / 210);
    const count = Math.max(1, Math.ceil((canvas.height - canvas.width * 0.01) / pageHeight));
    const pages = [];
    for (let i = 0; i < count; i++) {
        const page = document.createElement('canvas');
        page.width = canvas.width;
        page.height = pageHeight;
        const context = page.getContext('2d');
        context.fillStyle = '#fff';
        context.fillRect(0, 0, page.width, page.height);
        context.drawImage(canvas, 0, -i * pageHeight);
        pages.push({ width: page.width, height: page.height, bytes: new Uint8Array(await (await blobOf(page, 'image/jpeg', 0.93)).arrayBuffer()) });
    }
    const encoder = new TextEncoder();
    const parts = [];
    const places = [];
    let length = 0;
    const add = (part) => {
        const bytes = typeof part === 'string' ? encoder.encode(part) : part;
        parts.push(bytes);
        length += bytes.length;
    };
    const object = (number, ...content) => {
        places[number] = length;
        add(`${number} 0 obj\n`);
        content.forEach(add);
        add('\nendobj\n');
    };
    add('%PDF-1.4\n');
    object(1, '<< /Type /Catalog /Pages 2 0 R >>');
    object(2, `<< /Type /Pages /Count ${count} /Kids [${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] >>`);
    pages.forEach((page, i) => {
        const id = 3 + i * 3;
        const draw = 'q 595.28 0 0 841.89 0 0 cm /P Do Q';
        object(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /P ${id + 1} 0 R >> >> /Contents ${id + 2} 0 R >>`);
        object(id + 1, `<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.bytes.length} >>\nstream\n`, page.bytes, '\nendstream');
        object(id + 2, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
    });
    const table = length;
    add(`xref\n0 ${places.length}\n0000000000 65535 f \n${places.slice(1).map((place) => `${String(place).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${places.length} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF`);
    return new Blob(parts, { type: 'application/pdf' });
}

// ---------- Word: a web archive, which Word opens as a normal document with the logo in it ----------

const points = (element) => (parseFloat(getComputedStyle(element).fontSize) * 0.75).toFixed(1);

async function wordOf(page, title) {
    const copy = page.cloneNode(true);
    const originals = [...page.querySelectorAll('*')];
    // Word knows no CSS variables or "em" of this page: every text gets its size in points.
    [...copy.querySelectorAll('*')].forEach((element, i) => {
        const original = originals[i];
        if (/^(TR|TBODY|COLGROUP|COL|TABLE|BR|IMG)$/.test(element.nodeName)) return;
        element.style.fontSize = `${points(original)}pt`;
        const style = getComputedStyle(original);
        if (/^(P|DIV|H1)$/.test(element.nodeName)) {
            element.style.margin = `${(parseFloat(style.marginTop) * 0.75).toFixed(1)}pt 0 0`;
            element.style.textAlign = style.textAlign;
        }
        if (element.nodeName === 'TD') {
            element.style.border = '';
            ['Top', 'Right', 'Bottom', 'Left'].forEach((side) => { element.style[`border${side}`] = parseFloat(style[`border${side}Width`]) ? '1px solid #000' : 'none'; });
            element.style.textAlign = style.textAlign;
            element.style.padding = '2pt';
        }
    });
    const contact = copy.querySelector('.ph-contact');
    if (contact) { contact.style.margin = '0'; contact.style.textAlign = 'right'; }
    const images = [];
    const addImage = async (blob) => {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        let binary = '';
        for (const byte of bytes) binary += String.fromCharCode(byte);
        const kind = bytes[0] === 0x89 ? 'png' : bytes[0] === 0xff ? 'jpeg' : bytes[0] === 0x47 ? 'gif' : 'webp';
        images.push({ name: `picture${images.length}.${kind}`, kind, data: btoa(binary).replace(/.{76}/g, '$&\r\n') });
        return images.at(-1).name;
    };
    for (const image of copy.querySelectorAll('img')) {
        const original = page.querySelectorAll('img')[images.length];
        const round = original.matches('.ph-logo') && original.naturalWidth;
        image.setAttribute('src', await addImage(round ? await blobOf(roundLogo(original), 'image/png') : await (await fetch(original.src)).blob()));
        image.setAttribute('width', Math.round(original.offsetWidth));
        image.setAttribute('height', Math.round(original.offsetHeight));
        image.removeAttribute('style');
    }
    // The logo beside the address: a table without lines.
    const head = copy.querySelector('.ph');
    if (head) {
        const roundHead = Boolean(head.querySelector('.ph-logo')); // the logo stands a little to the right
        const table = copy.ownerDocument.createElement('table');
        table.setAttribute('width', '100%');
        table.innerHTML = `<tr>${[...head.children].map((part, i) => `<td style="border:none;text-align:center;vertical-align:middle;${i ? '' : 'width:${roundHead ? 138 : 112}pt;padding-left:${roundHead ? 26 : 0}pt;'}">${part.outerHTML}</td>`).join('')}</tr>`;
        head.replaceWith(table);
    }
    copy.querySelectorAll('table').forEach((table) => { table.style.width = '100%'; table.style.borderCollapse = 'collapse'; });
    const watermark = await watermarkOf(page);
    // Behind the text, in the middle of the paper.
    const behind = watermark ? `<!--[if gte vml 1]><v:shape id="Watermark" style="position:absolute;margin-left:0;margin-top:0;width:595pt;height:841pt;z-index:-1;mso-position-horizontal:center;mso-position-horizontal-relative:page;mso-position-vertical:center;mso-position-vertical-relative:page" stroked="f"><v:imagedata src="${await addImage(watermark)}" o:title="Watermark"/></v:shape><![endif]-->` : '';
    if (behind) (copy.querySelector('p, h1') || copy).insertAdjacentHTML('afterbegin', '<i id="behind"></i>');
    const html = `<html xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>${escape(title)}</title>
<style>@page Section1 { size: 595.3pt 841.9pt; margin: 22pt; } div.Section1 { page: Section1; } body { font-family: Calibri, Arial, sans-serif; font-weight: bold; } p, h1 { margin: 0; }</style>
</head><body><div class="Section1">${copy.innerHTML.replace('<i id="behind"></i>', () => behind)}</div></body></html>`;
    return wordArchive(html, images);
}

// The page and its pictures in one file. images: [{ name, kind, data (base64) }], used in the page as src="name"
export function wordArchive(html, images) {
    const line = '----=_PriceList';
    let utf8 = '';
    for (const byte of new TextEncoder().encode(html)) utf8 += String.fromCharCode(byte);
    const parts = [
        `MIME-Version: 1.0\r\nContent-Type: multipart/related; boundary="${line}"; type="text/html"\r\n`,
        `--${line}\r\nContent-Type: text/html; charset="utf-8"\r\nContent-Transfer-Encoding: base64\r\nContent-Location: file:///C:/price/page.htm\r\n\r\n${btoa(utf8).replace(/.{76}/g, '$&\r\n')}\r\n`,
        ...images.map((image) => `--${line}\r\nContent-Type: image/${image.kind}\r\nContent-Transfer-Encoding: base64\r\nContent-Location: file:///C:/price/${image.name}\r\n\r\n${image.data}\r\n`),
        `--${line}--\r\n`
    ];
    return new Blob([parts.join('\r\n')], { type: 'application/msword' });
}

// ---------- Excel: the same lines and tables in cells ----------

const hex = (color) => {
    const [r, g, b, a] = (color.match(/[\d.]+/g) || []).map(Number);
    return a === 0 ? '' : `#${[r, g, b].map((n) => (n || 0).toString(16).padStart(2, '0')).join('')}`;
};
const textOf = (element) => {
    const copy = element.cloneNode(true);
    copy.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
    copy.querySelectorAll('p, div').forEach((block) => { if (block.nextElementSibling) block.append('\n'); });
    return copy.textContent.replace(/[\u200b\u00a0]/g, ' ').replace(/\t/g, '   ').trim();
};

function excelRows(page) {
    const tables = [...page.querySelectorAll('table')];
    const columns = Math.max(1, ...tables.map((table) => Math.max(...[...table.rows].map((row) => [...row.cells].reduce((n, cell) => n + cell.colSpan, 0)))));
    const look = (element, extra) => {
        const text = textOf(element);
        const inner = element.querySelector('span, b') && element.textContent.trim() === element.querySelector('span, b').textContent.trim() ? element.querySelector('span, b') : element;
        const style = getComputedStyle(inner);
        const lines = text.split('\n').length;
        return {
            value: text || undefined, type: text ? String : undefined, fontFamily: 'Calibri', fontSize: Math.round(Number(points(inner))), wrap: true, alignVertical: 'center',
            fontWeight: Number(style.fontWeight) >= 600 ? 'bold' : undefined, textColor: hex(style.color) || '#000000',
            align: { center: 'center', right: 'right' }[getComputedStyle(element).textAlign] || 'left', lines, ...extra
        };
    };
    const rows = [];
    let logoRow = 1; // where the address beside the logo starts
    const line = (element, extra) => {
        if (textOf(element)) rows.push([look(element, { columnSpan: columns, ...extra }), ...Array(columns - 1).fill(null)]);
    };
    const addTable = (table) => {
        const start = rows.length;
        [...table.rows].forEach((_, i) => { rows[start + i] = Array(columns).fill(undefined); });
        [...table.rows].forEach((row, i) => {
            let c = 0;
            for (const cell of row.cells) {
                while (rows[start + i][c] !== undefined) c += 1;
                const style = getComputedStyle(cell);
                const side = (name) => (parseFloat(style[`border${name}Width`]) ? 'thin' : undefined);
                const fill = hex(style.backgroundColor);
                const height = Math.min(cell.rowSpan, table.rows.length - i);
                for (let r = 0; r < height; r++) for (let k = 0; k < cell.colSpan; k++) if (c + k < columns) rows[start + i + r][c + k] = null;
                rows[start + i][c] = look(cell, {
                    columnSpan: cell.colSpan > 1 ? cell.colSpan : undefined, rowSpan: height > 1 ? height : undefined, backgroundColor: fill || undefined,
                    topBorderStyle: side('Top'), rightBorderStyle: side('Right'), bottomBorderStyle: side('Bottom'), leftBorderStyle: side('Left')
                });
                c += cell.colSpan;
            }
        });
        for (let r = start; r < rows.length; r++) rows[r] = rows[r].map((cell) => cell ?? null);
    };
    const walk = (parent) => [...parent.children].forEach((element) => {
        if (element.matches('.ph')) logoRow = rows.length + 1;
        if (element.nodeName === 'TABLE') addTable(element);
        else if (element.matches('.ph, .ph-lines') || element.querySelector('table')) walk(element);
        else if (element.nodeName !== 'IMG') line(element, element.matches('.ph-contact') ? { align: 'right' } : {});
    });
    walk(page);
    return { rows, columns, tables, logoRow };
}

// Prints on as many upright A4 pages as the sheet itself has: Excel makes the text smaller to fit.
const fitToPages = (count, watermark) => ({
    files: {
        // The company name behind the cells is a picture in the page header, the only place Excel prints behind the text.
        write: {
            files: () => (watermark ? {
                'xl/media/watermark.png': watermark,
                'xl/drawings/watermark.vml': '<xml xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel"><o:shapelayout v:ext="edit"><o:idmap v:ext="edit" data="1"/></o:shapelayout><v:shapetype id="_x0000_t75" coordsize="21600,21600" o:spt="75" o:preferrelative="t" path="m@4@5l@4@11@9@11@9@5xe" filled="f" stroked="f"><v:stroke joinstyle="miter"/><v:formulas><v:f eqn="if lineDrawn pixelLineWidth 0"/><v:f eqn="sum @0 1 0"/><v:f eqn="sum 0 0 @1"/><v:f eqn="prod @2 1 2"/><v:f eqn="prod @3 21600 pixelWidth"/><v:f eqn="prod @3 21600 pixelHeight"/><v:f eqn="sum @0 0 1"/><v:f eqn="prod @6 1 2"/><v:f eqn="prod @7 21600 pixelWidth"/><v:f eqn="sum @8 21600 0"/><v:f eqn="prod @7 21600 pixelHeight"/><v:f eqn="sum @10 21600 0"/></v:formulas><v:path o:extrusionok="f" gradientshapeok="t" o:connecttype="rect"/><o:lock v:ext="edit" aspectratio="t"/></v:shapetype><v:shape id="CH" o:spid="_x0000_s1025" type="#_x0000_t75" style="position:absolute;margin-left:0;margin-top:0;width:565pt;height:799pt;z-index:1"><v:imagedata o:relid="rId1" o:title="watermark"/><o:lock v:ext="edit" rotation="t"/></v:shape></xml>',
                'xl/drawings/_rels/watermark.vml.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/watermark.png"/></Relationships>'
            } : {})
        },
        transform: {
            '[Content_Types].xml': {
                transform: (xml) => (watermark ? xml.replace('</Types>', `${/Extension="png"/i.test(xml) ? '' : '<Default Extension="png" ContentType="image/png"/>'}<Default Extension="vml" ContentType="application/vnd.openxmlformats-officedocument.vmlDrawing"/></Types>`) : xml)
            },
            'xl/worksheets/_rels/sheet{id}.xml.rels': {
                insert: () => (watermark ? '<Relationship Id="rId-watermark" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/vmlDrawing" Target="../drawings/watermark.vml"/>' : '')
            },
            'xl/worksheets/sheet{id}.xml': {
                transform: (xml) => xml
                    .replace(/<pageMargins[^>]*\/>|<pageSetup[^>]*\/>|<printOptions[^>]*\/>|<sheetPr[^>]*\/>/g, '')
                    .replace(/(<worksheet[^>]*>)/, '$1<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>')
                    .replace(/(<drawing[^>]*\/>|<\/worksheet>)/, `<printOptions horizontalCentered="1"/><pageMargins left="0.3" right="0.3" top="0.3" bottom="0.3" header="0" footer="0"/><pageSetup paperSize="9" orientation="portrait" fitToWidth="1" fitToHeight="${count}"/>${watermark ? '<headerFooter scaleWithDoc="0" alignWithMargins="0"><oddHeader>&amp;C&amp;G</oddHeader></headerFooter>' : ''}$1`)
                    .replace('</worksheet>', watermark ? '<legacyDrawingHF r:id="rId-watermark"/></worksheet>' : '</worksheet>')
                    // Opened as pages, because the company name shows only there.
                    .replace('<sheetView ', watermark ? '<sheetView view="pageLayout" ' : '<sheetView ')
            }
        }
    }
});

async function excelOf(page) {
    const { rows, columns, tables, logoRow } = excelRows(page);
    // Column widths as on the sheet: 100 characters fit across an upright A4 page.
    const table = tables.find((t) => [...t.rows].some((row) => row.cells.length === columns));
    const cells = table && [...table.rows].find((row) => row.cells.length === columns).cells;
    const widths = Array.from({ length: columns }, (_, i) => ({ width: cells ? Math.max(6, Math.round(cells[i].offsetWidth / table.offsetWidth * 100)) : 100 / columns }));
    for (const row of rows) {
        // The height of every row by its text, because Excel does not work it out for joined cells.
        const height = Math.max(...row.map((cell, i) => {
            if (!cell?.value) return 0;
            const width = widths.slice(i, i + (cell.columnSpan || 1)).reduce((n, w) => n + w.width, 0);
            const lines = cell.value.split('\n').reduce((n, text) => n + Math.max(1, Math.ceil(text.length * cell.fontSize / 10.5 / width)), 0);
            return lines * cell.fontSize * 1.35 / (cell.rowSpan || 1);
        }));
        row.forEach((cell) => { if (cell) { delete cell.lines; cell.height = Math.max(15, Math.round(height + 3)); } });
    }
    const images = [];
    const logo = page.querySelector('img.ph-logo');
    if (logo?.naturalWidth) {
        const round = roundLogo(logo);
        // Shown 100 pixels wide.
        images.push({ content: await blobOf(round, 'image/png'), contentType: 'image/png', width: round.width, height: round.height, dpi: 96 * round.width / 100, anchor: { row: logoRow, column: 1 }, offsetX: 150, offsetY: 6, title: 'Logo' });
    }
    const pages = Math.max(1, Math.ceil(page.offsetHeight / page.offsetWidth * 210 / 297 - 0.02));
    return writeXlsxFile([{ data: rows, sheet: 'Price', columns: widths, showGridLines: false, images }], { features: [fitToPages(pages, await watermarkOf(page))] }).toBlob();
}

export async function downloadPrice(kind, frame, title) {
    const name = fileName(title);
    const page = frame.contentDocument.querySelector('.page');
    if (kind === 'jpg') saveBlob(await blobOf(await pageCanvas(frame), 'image/jpeg', 0.92), `${name}.jpg`);
    if (kind === 'png') saveBlob(await blobOf(await pageCanvas(frame), 'image/png'), `${name}.png`);
    if (kind === 'pdf') saveBlob(await pdfOf(await pageCanvas(frame)), `${name}.pdf`);
    if (kind === 'word') saveBlob(await wordOf(page, title), `${name}.doc`);
    if (kind === 'excel') saveBlob(await excelOf(page), `${name}.xlsx`);
}
