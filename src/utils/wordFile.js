// Reads a Word file (.docx, the old .doc, or a page saved as .doc) in the browser:
//   { text, tables } - the whole text with a line per paragraph, and every table as rows of cell texts.

export const WORD_ACCEPT = '.docx,.docm,.dotx,.dotm,.doc,.dot';
export const isWordFile = (file) => /\.(docx|docm|dotx|dotm|doc|dot)$/i.test(file.name);

const NUMBER_ONLY = /^\(?\w{1,2}[.)]*\)?$/;

// A table row inside the running text: short cells stay on one line, long ones become paragraphs.
export function rowText(cells) {
    const filled = cells.map((c) => c.trim()).filter(Boolean);
    if (filled.length > 1 && filled.every((c) => !c.includes('\n') && c.length < 80)) {
        const rest = NUMBER_ONLY.test(filled[0]) ? filled.slice(1) : filled;
        return rest.join(rest.length === 2 && !rest[0].endsWith(':') ? ' : ' : '   ');
    }
    return cells.join('\n\n');
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decodeXml = (s) => s.replace(/&(#x?[\da-f]+|\w+);/gi, (all, e) => {
    if (e[0] !== '#') return ENTITIES[e] ?? all;
    return String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
});

// Text that is not shown: the older copy of a text box, and deleted text of tracked changes.
const HIDDEN = new Set(['mc:Fallback', 'w:del', 'w:moveFrom', 'w:pPr']);

// word/document.xml -> { text, tables }
export function parseDocumentXml(xml) {
    const tables = [];
    const body = { out: [] };
    const places = [body]; // where finished paragraphs go: the page, a cell or a text box
    const paragraphs = []; // texts of the paragraphs that are open
    const open = []; // tables that are open: { rows, row, cell }
    let hidden = 0;
    let inText = false;
    const add = (s) => { if (paragraphs.length) paragraphs[paragraphs.length - 1] += s; };

    for (const [, close, name, attrs, single, chars] of xml.matchAll(/<(\/?)([\w:]+)([^>]*?)(\/?)>|([^<]+)/g)) {
        if (chars !== undefined) {
            if (inText && !hidden) add(decodeXml(chars));
            continue;
        }
        if (HIDDEN.has(name)) {
            if (!single) hidden += close ? -1 : 1;
            continue;
        }
        if (hidden) continue;
        const table = open[open.length - 1];
        const place = places[places.length - 1];
        if (name === 'w:t') inText = !close && !single;
        else if (name === 'w:tab') add('\t');
        else if (name === 'w:br' || name === 'w:cr') add('\n');
        else if (name === 'w:noBreakHyphen') add('-');
        else if (name === 'w:p') {
            if (single) place.out.push('');
            else if (close) place.out.push(paragraphs.pop() ?? '');
            else paragraphs.push('');
        } else if (name === 'w:txbxContent' && !single) {
            // The text box is written just before the paragraph it hangs on.
            if (close) places[places.length - 2].out.push(...places.pop().out);
            else places.push({ out: [] });
        } else if (name === 'w:tbl' && !single) {
            if (close) {
                open.pop();
                tables.push(table.rows);
                place.out.push(...table.rows.map(rowText));
            } else open.push({ rows: [], row: null, span: 1 });
        } else if (name === 'w:tr' && table && !single) {
            if (close) table.rows.push(table.row);
            else table.row = [];
        } else if (name === 'w:gridSpan' && table) {
            table.span = Number(/w:val="(\d+)"/.exec(attrs)?.[1]) || 1;
        } else if (name === 'w:tc' && table && !single) {
            if (close) {
                table.row.push(places.pop().out.join('\n').trim());
                for (; table.span > 1; table.span -= 1) table.row.push('');
            } else {
                table.span = 1;
                places.push({ out: [] });
            }
        }
    }
    return { text: body.out.join('\n'), tables };
}

// ---------- old .doc (Word 97-2003) ----------

// The paragraph properties we need: is it in a table, is it the end of a table row.
function rowFlags(view, pos, end) {
    const flags = {};
    while (pos + 2 < end) {
        const sprm = view.getUint16(pos, true);
        pos += 2;
        if (sprm === 0x2416) flags.inTable = view.getUint8(pos) === 1;
        if (sprm === 0x2417) flags.rowEnd = view.getUint8(pos) === 1;
        const kind = sprm >> 13;
        if (sprm === 0xd608) pos += view.getUint16(pos, true) + 1;
        else if (kind === 6) pos += view.getUint8(pos) + 1;
        else pos += [1, 1, 2, 4, 2, 2, 0, 3][kind];
    }
    return flags;
}

const viewOf = (content) => {
    const bytes = new Uint8Array(content);
    return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
};

export function parseOldDoc(find) {
    const main = find('WordDocument');
    if (!main) throw new Error('This is not a Word file');
    const doc = viewOf(main);
    const flags = doc.getUint16(0x0a, true);
    if (flags & 0x0100) throw new Error('This Word file has a password. Remove the password and try again');
    const table = viewOf(find(flags & 0x0200 ? '1Table' : '0Table'));

    // Paragraphs by their place in the file.
    const marks = [];
    const plc = doc.getUint32(0x102, true);
    const pages = (doc.getUint32(0x106, true) - 4) / 8;
    for (let i = 0; i < pages; i++) {
        const page = (table.getUint32(plc + 4 * (pages + 1) + 4 * i, true) & 0x3fffff) * 512;
        const count = doc.getUint8(page + 511);
        for (let k = 0; k < count; k++) {
            const offset = doc.getUint8(page + 4 * (count + 1) + 13 * k) * 2;
            let at = page + offset;
            let size = 0;
            if (offset) {
                size = doc.getUint8(at) * 2 - 1;
                at += 1;
                if (size < 0) { size = doc.getUint8(at) * 2; at += 1; }
            }
            marks.push({ from: doc.getUint32(page + 4 * k, true), to: doc.getUint32(page + 4 * (k + 1), true), ...(size > 2 ? rowFlags(doc, at + 2, at + size) : {}) });
        }
    }
    marks.sort((a, b) => a.from - b.from);
    const markAt = (place) => {
        let low = 0; let high = marks.length - 1;
        while (low < high) {
            const mid = (low + high + 1) >> 1;
            if (marks[mid].from <= place) low = mid; else high = mid - 1;
        }
        return marks[low] || {};
    };

    // The text is stored in pieces, each in one- or two-byte characters.
    let pos = doc.getUint32(0x1a2, true);
    while (table.getUint8(pos) === 1) pos += 3 + table.getUint16(pos + 1, true);
    const pieces = (table.getUint32(pos + 1, true) - 4) / 12;
    pos += 5;
    const latin = new TextDecoder('windows-1252');
    const wide = new TextDecoder('utf-16le');
    const chars = []; // [character, place in the file]
    for (let i = 0; i < pieces; i++) {
        const length = table.getUint32(pos + 4 * (i + 1), true) - table.getUint32(pos + 4 * i, true);
        const raw = table.getUint32(pos + 4 * (pieces + 1) + 8 * i + 2, true);
        const single = Boolean(raw & 0x40000000);
        const start = single ? (raw & 0x3fffffff) / 2 : raw & 0x3fffffff;
        const step = single ? 1 : 2;
        const text = (single ? latin : wide).decode(new Uint8Array(doc.buffer, doc.byteOffset + start, length * step));
        for (let c = 0; c < text.length; c++) chars.push([text[c], start + c * step]);
    }

    // Main text first; text boxes come later in the file and are added at the end.
    const lengths = [0x4c, 0x50, 0x54, 0x58, 0x5c, 0x60, 0x64].map((at) => doc.getUint32(at, true));
    const boxStart = lengths.slice(0, 6).reduce((a, b) => a + b, 0);
    const out = [];
    const tables = [];
    let rows = null;
    let row = [];
    let cell = [];
    let line = '';
    let field = 0; // inside the code of a field such as { PAGE }, which is not text
    const endTable = () => {
        if (rows?.length) { tables.push(rows); out.push(...rows.map(rowText)); }
        rows = null;
    };
    const endLine = () => { const done = line; line = ''; return done; };
    for (const [ch, place] of [...chars.slice(0, lengths[0]), ...chars.slice(boxStart, boxStart + lengths[6])]) {
        const code = ch.charCodeAt(0);
        if (code === 0x13) field += 1;
        else if (code === 0x14 || code === 0x15) field = Math.max(0, field - (code === 0x14 || field ? 1 : 0));
        else if (field) continue;
        else if (code === 7) {
            rows ||= [];
            if (markAt(place).rowEnd) {
                rows.push(row);
                row = [];
                cell = [];
                endLine();
            } else {
                row.push([...cell, endLine()].join('\n').trim());
                cell = [];
            }
        } else if (code === 13 || code === 12) {
            if (markAt(place).inTable) cell.push(endLine());
            else { endTable(); out.push(endLine()); }
        } else if (code === 11) line += '\n';
        else if (code === 30) line += '-';
        else if (code === 9 || code >= 32) line += ch;
    }
    endTable();
    if (line) out.push(line);
    return { text: out.join('\n'), tables };
}

// ---------- a web page saved as .doc (also what "Download > Word" here makes) ----------

function parseHtml(html) {
    const page = new DOMParser().parseFromString(html.replace(/<br\s*\/?>/gi, '\n'), 'text/html');
    page.querySelectorAll('style, script, title').forEach((e) => e.remove());
    const tables = [...page.querySelectorAll('table')].map((t) => [...t.rows].map((r) => [...r.cells].flatMap((c) => [c.textContent.trim(), ...Array(c.colSpan - 1).fill('')])));
    page.querySelectorAll('p, div, h1, h2, h3, h4, li, tr').forEach((e) => e.append('\n'));
    page.querySelectorAll('td, th').forEach((e) => e.append('\t'));
    return { text: page.body.textContent, tables };
}

export async function readWord(file) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const starts = (...codes) => codes.every((c, i) => bytes[i] === c);
    const zip = starts(0x50, 0x4b);
    if (!zip && !starts(0xd0, 0xcf)) {
        const text = new TextDecoder().decode(bytes);
        if (/<html|<table|<body/i.test(text.slice(0, 5000))) return parseHtml(text);
        throw new Error('This file could not be read. Open it in Word, save it as .docx and try again');
    }
    const xlsx = await import('xlsx');
    const CFB = xlsx.CFB || xlsx.default.CFB;
    try {
        const box = CFB.read(bytes, { type: 'array' });
        const find = (name) => CFB.find(box, name)?.content;
        if (!zip) {
            if (find('EncryptedPackage')) throw new Error('This Word file has a password. Remove the password and try again');
            return parseOldDoc(find);
        }
        const xml = find('/word/document.xml');
        if (!xml) throw new Error('This is not a Word file');
        return parseDocumentXml(new TextDecoder().decode(new Uint8Array(xml)));
    } catch (err) {
        if (/^This /.test(err.message)) throw err;
        throw new Error('This file could not be read. Open it in Word, save it as .docx and try again');
    }
}

// The rows of the list in a Word file. A list split over several tables (one per page) is put together;
// a repeated heading row is left out. Lines typed with tabs count as a table too.
export function wordRows({ text, tables }) {
    const clean = tables.map((t) => t.filter((r) => r.some(Boolean))).filter((t) => t.length);
    const widthOf = (t) => Math.max(...t.map((r) => r.length));
    const main = clean.filter((t) => widthOf(t) > 1).sort((a, b) => b.length - a.length)[0];
    if (!main) {
        const rows = text.split('\n').filter((l) => l.trim()).map((l) => l.split(/\t+/).map((c) => c.trim())).filter((r) => r.length > 1);
        if (rows.length > 1) return rows;
        throw new Error('no table found in this Word file. The list must be in a table with headings');
    }
    const same = clean.filter((t) => widthOf(t) === widthOf(main));
    const [head] = same[0];
    return [head, ...same.flatMap((t, i) => t.filter((r, k) => !(k === 0 && (i === 0 || r.join('|').toLowerCase() === head.join('|').toLowerCase()))))];
}
