// Free visiting-card reader: OCR runs in the browser (Tesseract), then the text is sorted into details.
// No API key and no cost. Less accurate than an AI reader: the details can be corrected before saving.

import { cardCorners } from './cardEdges.js';
import { WHOLE_PHOTO, applyView, cardViews, loadImage } from './cardStraighten.js';

// Several OCR workers share the reads (both sides of a card, several angles), so they run at the same time.
const isPhone = () => window.matchMedia?.('(pointer: coarse)').matches; // less memory
const workerCount = () => Math.max(1, Math.min(isPhone() ? 2 : 4, Math.floor((navigator.hardwareConcurrency || 2) / 2)));

let readerPromise = null;
async function getReader() {
    if (!readerPromise) {
        readerPromise = import('tesseract.js').then(async ({ createScheduler, createWorker }) => {
            const scheduler = createScheduler();
            const addWorker = async () => {
                const worker = await createWorker('eng');
                await worker.setParameters({ tessedit_pageseg_mode: '11' }); // sparse text: cards have scattered lines
                scheduler.addWorker(worker);
            };
            // The first one also stores the language file; the others join as they get ready.
            await addWorker();
            for (let i = 1; i < workerCount(); i++) addWorker().catch(() => { /* fewer workers: only slower */ });
            return scheduler;
        });
        readerPromise.catch(() => { readerPromise = null; });
    }
    return readerPromise;
}

// Gets the reader ready before the first photo is chosen.
export const warmUpReader = () => getReader().catch(() => { /* reading reports it */ });

const recognize = async (image) => (await (await getReader()).addJob('recognize', image, {}, { blocks: true, text: true })).data;

// PDF -> first page drawn as an image, so the OCR can read it.
async function pdfToImage(dataUrl) {
    const pdfjs = await import('pdfjs-dist');
    const { default: workerUrl } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
    const bytes = Uint8Array.from(atob(dataUrl.split(',')[1]), (c) => c.charCodeAt(0));
    const pdf = await pdfjs.getDocument({ data: bytes }).promise;
    const page = await pdf.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(4, 2000 / Math.max(base.width, base.height)) });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport }).promise;
    pdf.destroy();
    return canvas.toDataURL('image/png');
}

// OCR reads best from large, grey, high-contrast text. Returns the canvas as such an image, plus a copy where the
// text is dark on white everywhere, whatever is behind it (a white website on a green band, print on a shaded card).
function prepare(canvas, { both = true } = {}) {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const px = frame.data;

    // Grey, then stretch the darkest 1% to black and the lightest 1% to white.
    const grey = new Uint8ClampedArray(px.length / 4);
    const hist = new Uint32Array(256);
    for (let i = 0, j = 0; i < px.length; i += 4, j++) {
        grey[j] = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
        hist[grey[j]]++;
    }
    const cut = grey.length * 0.01;
    let lo = 0; let below = hist[0];
    while (lo < 254 && below < cut) below += hist[++lo];
    let hi = 255; let above = hist[255];
    while (hi > lo + 1 && above < cut) above += hist[--hi];
    const range = Math.max(1, hi - lo);

    const draw = (value) => {
        for (let i = 0, j = 0; i < px.length; i += 4, j++) px[i] = px[i + 1] = px[i + 2] = value(j);
        ctx.putImageData(frame, 0, 0);
        return canvas.toDataURL('image/png');
    };
    const plain = draw((j) => ((grey[j] - lo) * 255) / range);
    if (!both) return [plain];

    // The background of each small block is the middle brightness of the blocks around it; ink is what differs from it.
    const BLOCK = 32;
    const { width: w, height: h } = canvas;
    const cols = Math.ceil(w / BLOCK); const rows = Math.ceil(h / BLOCK);
    const back = new Uint8Array(cols * rows);
    for (let by = 0; by < rows; by++) {
        for (let bx = 0; bx < cols; bx++) {
            const near = [];
            for (let y = Math.max(0, (by - 1) * BLOCK); y < Math.min(h, (by + 2) * BLOCK); y += 4) {
                for (let x = Math.max(0, (bx - 1) * BLOCK); x < Math.min(w, (bx + 2) * BLOCK); x += 4) near.push(grey[y * w + x]);
            }
            near.sort((a, b) => a - b);
            back[by * cols + bx] = near[near.length >> 1];
        }
    }
    const gain = Math.max(1, (255 / range) * 1.4);
    const level = new Uint8ClampedArray(grey.length);
    for (let y = 0, j = 0; y < h; y++) {
        const row = Math.floor(y / BLOCK) * cols;
        for (let x = 0; x < w; x++, j++) level[j] = 255 - Math.abs(grey[j] - back[row + Math.floor(x / BLOCK)]) * gain;
    }
    // Long strokes are edges of a band or of the card, not letters. The OCR takes them for the frame of a picture
    // and skips the text inside, so they are wiped.
    const wipe = new Uint8Array(level.length);
    const mark = (from, step, count, long) => {
        let run = 0;
        for (let k = 0; k <= count; k++) {
            if (k < count && level[from + k * step] < 170) { run++; continue; }
            if (run > long) for (let n = k - run; n < k; n++) wipe[from + n * step] = 1;
            run = 0;
        }
    };
    for (let y = 0; y < h; y++) mark(y * w, 1, w, w * 0.1);
    for (let x = 0; x < w; x++) mark(x, w, h, h * 0.18);
    return [plain, draw((j) => (wipe[j] ? 255 : level[j]))];
}

const lettersOf = (s) => s.toLowerCase().replace(/[^a-z0-9@.]/g, '');

// The same text read twice (normal and inverted copy): keep the better reading. Compared by letter
// pairs, so two different lines that share a word (an email and a website) are not taken as one.
function sameText(a, b) {
    const x = lettersOf(a); const y = lettersOf(b);
    if (!x || !y) return false;
    if ((x.includes(y) || y.includes(x)) && Math.min(x.length, y.length) / Math.max(x.length, y.length) > 0.5) return true;
    const pairs = (t) => { const m = new Map(); for (let i = 0; i < t.length - 1; i++) m.set(t.slice(i, i + 2), (m.get(t.slice(i, i + 2)) || 0) + 1); return m; };
    const px = pairs(x); const py = pairs(y);
    let shared = 0;
    for (const [k, n] of px) shared += Math.min(n, py.get(k) || 0);
    return (2 * shared) / (x.length + y.length - 2 || 1) > 0.8;
}

// Of two readings of one line: the one with more of the text, else the surer one.
function better(a, b) {
    const la = lettersOf(a.text).length; const lb = lettersOf(b.text).length;
    if (Math.abs(la - lb) >= 3) return la > lb;
    return a.confidence > b.confidence;
}

// One readable line: only words Tesseract is fairly sure of, and the line overall readable.
export function goodLines(data) {
    const out = [];
    for (const block of data.blocks || []) {
        for (const para of block.paragraphs || []) {
            for (const line of para.lines || []) {
                // Icons and smudges come out as low-confidence one-letter "words": drop those, keep the rest.
                // In an email or website line every piece matters ("www.evergreensus" + "tainablesolution.com").
                const whole = line.words.map((w) => w.text).join(' ');
                const shapedLine = /@[a-z0-9-]+\.|www|\.(com|in|net|org)\b/i.test(whole);
                const words = line.words.filter((w) => w.confidence >= (shapedLine && w.text.length > 3 ? 10 : 30) && /[A-Za-z0-9]|^[&-]$/.test(w.text));
                const text = words.map((w) => w.text).join(' ').trim();
                const confidence = words.reduce((sum, w) => sum + w.confidence, 0) / (words.length || 1);
                // Short scraps ("seas", "TT") are usually smudges: they must be read with more certainty.
                const letters = (text.match(/[A-Za-z0-9]/g) || []).length;
                // An email, website or phone number is recognisable by its shape, so a less certain reading is kept.
                const shaped = /@[a-z0-9-]+\.|www|\.(com|in|net|org)\b|\d{10}/i.test(text);
                if (!text || confidence < (shaped ? 30 : letters <= 5 ? 80 : 55)) continue;
                out.push({ text, confidence, y: line.bbox.y0, x: line.bbox.x0, x1: line.bbox.x1, h: Math.max(1, line.bbox.y1 - line.bbox.y0) });
            }
        }
    }
    return out;
}

// How much clearly-read text a reading has: letters in words Tesseract is sure of, and their share of all letters.
// Whole lines count fully, single short words (the keys of a keyboard) only a little.
function clarity(data) {
    let score = 0;
    let all = 0;
    const count = (text) => (text.match(/[A-Za-z0-9@]/g) || []).length;
    for (const line of (data.blocks || []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines))) {
        const weight = line.words.reduce((sum, w) => sum + count(w.text), 0) >= 8 ? 1 : 0.25;
        for (const word of line.words) {
            all += count(word.text) * weight;
            if (word.confidence >= 70) score += count(word.text) * weight;
        }
    }
    return { score, share: score / (all || 1) };
}

// The same photo turned a quarter or half turn.
function quarterTurn(img, deg) {
    const canvas = document.createElement('canvas');
    canvas.width = deg % 180 ? img.height : img.width; canvas.height = deg % 180 ? img.width : img.height;
    const ctx = canvas.getContext('2d');
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((deg * Math.PI) / 180);
    ctx.drawImage(img, -img.width / 2, -img.height / 2);
    return canvas;
}

// Where the card is in the photo (see cardStraighten.js): quick small readings of the likely places, all at the
// same time, and the one with the most clearly-read text wins.
const LOOK_SIDE = 1400;
async function findCard(img) {
    const look = async (view) => {
        const read = clarity(await recognize(prepare(applyView(img, view, LOOK_SIDE))[1]));
        return { view, ...read };
    };
    const pick = (reads) => reads.reduce((best, next) => (next.score > best.score ? next : best));
    const turned = (deg) => cardViews(deg ? quarterTurn(img, deg) : img).map((view) => ({ ...view, deg: view.deg + deg }));
    const views = turned(0);
    const poor = (read) => read.score < 40 || read.share < 0.5;
    let best = pick(await Promise.all((views.length ? views : [WHOLE_PHOTO]).map(look)));
    // Hardly anything readable: the photo may lie on its side or upside down.
    if (poor(best)) best = pick([best, ...await Promise.all([...[90, -90, 180].flatMap((deg) => turned(deg).slice(0, 1)), WHOLE_PHOTO].map(look))]);
    return { view: best.view, clear: best.share >= 0.45 };
}

// Text around the card (keyboard keys, a poster behind it) is not part of it. The card is where most of the
// text has the same background, light or dark; a line on the other background counts only within that area
// (a white website on a dark band).
async function onCard(lines, copy) {
    if (lines.length < 2) return lines;
    const img = await loadImage(copy);
    const canvas = document.createElement('canvas');
    canvas.width = img.width; canvas.height = img.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    const letters = (l) => lettersOf(l.text).length;
    const seen = lines.map((line) => {
        const w = Math.max(1, Math.round(line.x1 - line.x)); const h = Math.max(1, Math.round(line.h));
        const px = ctx.getImageData(Math.round(line.x), Math.round(line.y), w, h).data;
        let light = 0;
        for (let i = 0; i < px.length; i += 4) if (px[i] > 110) light++;
        return { line, light: light > (w * h) / 2 };
    });
    const total = seen.reduce((sum, l) => sum + letters(l.line), 0);
    const lightCard = seen.filter((l) => l.light).reduce((sum, l) => sum + letters(l.line), 0) >= total / 2;
    const main = seen.filter((l) => l.light === lightCard).map((l) => l.line);
    const usual = main.map((l) => l.h).sort((a, b) => a - b)[Math.floor(main.length / 2)];
    const top = Math.min(...main.map((l) => l.y)) - usual * 2.5; const bottom = Math.max(...main.map((l) => l.y + l.h)) + usual * 2.5;
    // Keys have a word or two; a coloured band of the card has a whole line (an address, a website).
    return seen.filter((l) => l.light === lightCard || letters(l.line) >= 10 || (l.line.y >= top && l.line.y + l.line.h <= bottom)).map((l) => l.line);
}

// A list of offices: what each is on the left ("Branch Office" / "New Delhi"), its address on the right.
// -> one line per office with `label`, or null when the block is something else.
const PLACE = /\b(?:office|unit|address|works|factory|godown|showroom|warehouse|plant|branch)\b/i;
function officeList(left, right) {
    const labels = left.filter((l) => PLACE.test(l.text));
    if (labels.length < 2 || right.length < labels.length || left.some((l) => /@|www\.|\d{5}/i.test(l.text)) || right.some((l) => /@|www\./i.test(l.text))) return null;
    const groups = labels.map((l) => ({ from: l.y - l.h * 0.6, left: [], right: [] }));
    const of = (l) => [...groups].reverse().find((g) => l.y >= g.from);
    for (const l of left) of(l)?.left.push(l);
    for (const l of right) of(l)?.right.push(l);
    if (groups.some((g) => g.right.length === 0) || !of(left[0]) || !right.every(of)) return null;
    return groups.map((g) => ({
        ...g.right[0], label: g.left.map((l) => cleanLine(l.text)).join(' '), text: g.right.map((l) => cleanLine(l.text)).join(', '),
        x: Math.min(...g.right.map((l) => l.x)), x1: Math.max(...g.right.map((l) => l.x1))
    }));
}

// Reading order of a card with columns: a block of lines on the left is read to its end before the block on the
// right. Names with their numbers beside them stay together. `lines` come from intoRows.
function inBlocks(lines) {
    const rows = [];
    for (const line of lines) (rows[line.row] ??= []).push(line);
    const used = rows.filter(Boolean);
    const usual = lines.map((l) => l.h).sort((a, b) => a - b)[lines.length >> 1] || 1;
    // The widest empty column between two sides, for rows i..j.
    const split = (block) => {
        const all = block.flat();
        const ends = [...new Set(all.map((l) => l.x1))];
        let best = null;
        for (const end of ends) {
            const left = all.filter((l) => l.x1 <= end); const right = all.filter((l) => l.x1 > end);
            const gap = Math.min(...right.map((l) => l.x)) - end;
            if (left.length < 2 || right.length < 2 || gap < usual * 0.8 || (best && gap <= best.gap)) continue;
            best = { left, right, gap };
        }
        if (!best) return null;
        const paired = block.filter((row) => row.length > 1).length === block.length;
        const numbers = best.right.filter((l) => (l.text.match(/\d/g) || []).length >= 8).length;
        return paired && numbers >= best.right.length * 0.7 ? null : best;
    };
    for (let size = used.length; size >= 2; size--) {
        for (let i = 0; i + size <= used.length; i++) {
            const block = used.slice(i, i + size);
            // A block starts and ends with the columns side by side, or it would take in a heading above them.
            const found = split(block);
            if (!found) continue;
            const top = (side) => Math.min(...side.map((l) => l.y)); const bottom = (side) => Math.max(...side.map((l) => l.y + l.h));
            if (Math.min(bottom(found.left), bottom(found.right)) - Math.max(top(found.left), top(found.right)) < usual) continue;
            return [...inBlocks(used.slice(0, i).flat()), ...(officeList(found.left, found.right) || [...inBlocks(found.left), ...inBlocks(found.right)]), ...inBlocks(used.slice(i + size).flat())];
        }
    }
    return lines;
}

// Two readings of the same place: they cover each other for the most part.
const samePlace = (a, b) => {
    const across = Math.min(a.x1, b.x1) - Math.max(a.x, b.x); const down = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    return across > Math.min(a.x1 - a.x, b.x1 - b.x) * 0.6 && down > Math.min(a.h, b.h) * 0.35;
};

// Lines side by side form one row. Each line gets `row`; the result is in reading order.
function intoRows(lines) {
    const rows = [];
    const middle = (l) => l.y + l.h / 2;
    for (const line of [...lines].sort((a, b) => middle(a) - middle(b))) {
        const row = rows[rows.length - 1];
        const at = row && row.reduce((sum, l) => sum + middle(l), 0) / row.length;
        const free = row && !row.some((l) => Math.min(l.x1, line.x1) - Math.max(l.x, line.x) > Math.min(l.x1 - l.x, line.x1 - line.x) * 0.3);
        if (row && free && Math.abs(middle(line) - at) < Math.min(line.h, Math.max(...row.map((l) => l.h))) * 0.55) row.push(line);
        else rows.push([line]);
    }
    return rows.flatMap((row, i) => row.sort((a, b) => a.x - b.x).map((line) => ({ ...line, row: i })));
}

// "info(@)classic.in", "INFO(WCLASSIC.IN": an @ in capitals is read with brackets around it.
const fixAt = (text) => text.replace(/([\w.%+-]{2,})\s?(?:\([@aW©]\)?|@\)|[©®])\s?@?W?(?=[A-Za-z0-9-]{3,}\.(?:com|in|net|org|co)\b)/gi, '$1@');

// A GST number has digits and letters in fixed places (07AAACC1130G1ZD): a letter O read for a zero, or the other
// way round, is put right. Only after the word GST, so other text is never touched.
const fixGst = (text) => text.replace(/(GST\w*(?:\s*(?:no|in))?\W*)([A-Z0-9]{15})\b/i, (_, label, code) => {
    const digit = { O: '0', Q: '0', D: '0', I: '1', L: '1', Z: '2', S: '5', B: '8', G: '6' }; const letter = { 0: 'O', 1: 'I', 2: 'Z', 5: 'S', 8: 'B', 6: 'G' };
    return label + [...code.toUpperCase()].map((ch, i) => (i < 2 || (i > 6 && i < 11) ? digit[ch] || ch : i < 7 || i === 11 || i === 13 ? letter[ch] || ch : ch)).join('');
});

// -> { view, lines }: where the card is in the photo, and its printed lines from top to bottom
// [{ text, x, x1, y, h, row }] in pixels of the straightened card.
async function ocr(dataUrl) {
    const pdf = dataUrl.startsWith('data:application/pdf');
    const img = await loadImage(pdf ? await pdfToImage(dataUrl) : dataUrl);
    const { view, clear } = await findCard(img);
    // Large, since small print needs the pixels.
    const flat = applyView(img, view, 2400);
    const size = { w: flat.width, h: flat.height };
    const copies = prepare(flat);
    // Small or pale print missed at one size is often read at another.
    const smaller = applyView(img, view, 1500);
    const ratio = size.w / smaller.width;
    let lines = [];
    const reads = await Promise.all([...copies, prepare(smaller)[1]].map(recognize));
    for (const [n, data] of reads.entries()) {
        for (const read of goodLines(data)) {
            const line = n < copies.length ? read : { ...read, x: read.x * ratio, x1: read.x1 * ratio, y: read.y * ratio, h: read.h * ratio };
            const twins = lines.filter((l) => samePlace(l, line) || (Math.abs(l.y - line.y) < 60 && sameText(l.text, line.text)));
            // One reading may have the whole line and the other its pieces.
            if (twins.length === 0 || twins.every((twin) => better(line, twin))) lines = [...lines.filter((l) => !twins.includes(l)), line];
        }
    }
    lines = intoRows(await onCard(lines, copies[0]));
    // Pieces of one printed line read separately ("EVERG" + "REEN"): join them back.
    for (let i = 0; i < lines.length - 1; i++) {
        const a = lines[i]; const b = lines[i + 1];
        const gap = b.x - a.x1;
        if (a.row !== b.row || gap > Math.max(a.h, b.h) * 1.5) continue;
        // No space when the gap is no wider than the spacing between letters ("SUSTAINA" + "BLE").
        const letterWidth = (a.x1 - a.x) / Math.max(1, a.text.length);
        a.text = gap < Math.min(letterWidth * 0.35, Math.min(a.h, b.h) * 0.2) ? a.text + b.text : `${a.text} ${b.text}`;
        a.x1 = b.x1;
        lines.splice(i + 1, 1);
        i--;
    }
    lines = lines.map((l) => ({ ...l, text: fixGst(fixAt(l.text.includes('(') ? l.text : l.text.replace(/(\w)\)\s*(?=[A-Za-z])/g, '$1/')).replace(/\bwww\s*[.,]?\s*(?=[a-z0-9-]+\.[a-z])/i, 'www.')) }));
    // The corners of the card itself, to show just the card.
    const sure = lines.filter((l) => l.confidence >= 70 && lettersOf(l.text).length >= 4);
    const corners = !pdf && sure.length > 0 ? cardCorners(img, view, {
        x0: Math.min(...sure.map((l) => l.x)) / size.w, x1: Math.max(...sure.map((l) => l.x1)) / size.w,
        y0: Math.min(...sure.map((l) => l.y)) / size.h, y1: Math.max(...sure.map((l) => l.y + l.h)) / size.h
    }) : null;
    return { view: pdf ? null : corners ? { ...view, corners } : view, clear, lines: inBlocks(lines) };
}

// ---------- Sorting the text into details ----------

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const WEBSITE = /\b(?:https?:\/\/)?(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|in|co\.in|net|org|ae|tech|biz|info|co|io|us|uk|shop|store|online|it|cn|de|eu)(?:\/[^\s,]*)?\b/gi;
const PHONE = /(?:\+?\d[\d\s().-]{7,}\d)/g;
const GSTIN = /\b\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]\b/i;
const PINCODE = /\b\d{3}\s?\d{3}\b/;

const COMPANY_WORDS = /\b(pvt|private|ltd|limited|llp|inc|corp|corporation|company|co\.|industries|industry|enterprises?|engineering|engineers|works|traders|trading|exports?|imports?|solutions|technologies|technology|tech|systems?|group|associates|agency|agencies|manufacturers?|machines?|machinery|udyog|international|global|services|elevators?|lifts?|constructions?|builders|hospital|hotel|motors|electricals?|textiles?|interiors|packaging|plastics?|steels?|foods?|pharma|labs?|studio|consultants?)\b/i;
const DESIGNATION_WORDS = /\b(director|manager|proprietor|prop\.?|owner|ceo|cto|cfo|coo|md|founder|co-founder|partner|chairman|president|head|executive|engineer|officer|consultant|sales|marketing|accountant|supervisor|incharge|in-charge|representative|advisor|architect|designer|developer|doctor|dr\.)\b/i;
const ADDRESS_WORDS = /\b(road|rd\.?|street|st\.|marg|nagar|sector|plot|block|floor|near|opp\.?|opposite|area|phase|industrial|estate|colony|lane|vihar|enclave|market|building|bldg|tower|complex|house|chowk|bazar|bazaar|city|district|dist\.?|state|india|delhi|mumbai|pune|gujarat|haryana|punjab|uttar|pradesh|maharashtra|rajasthan|kolkata|chennai|bangalore|bengaluru|hyderabad|ahmedabad|noida|gurgaon|gurugram|faridabad|ghaziabad|ludhiana|uae|dubai|p\.?o\.?|po box)\b/i;
// A label in front of a phone number. Single letters (M, T, P, O) only when a separator or number follows, so "Plot" stays.
const PHONE_LABEL = /^(?:(?:mob(?:ile)?|ph(?:one)?|tel(?:ephone)?|cell|off(?:ice)?|fax|whatsapp|contact|call)\b|[mtpo](?=\s*[.:-]|\s+[+\d]))\s*[.:-]*\s*/i;

const digitsOf = (s) => s.replace(/\D/g, '');

function cleanLine(line) {
    return line
        .replace(/[|¦©®™•●▪■□◆◇►▶~=<>{}[\]]/g, ' ')
        .replace(/_(?!\w)|(?<!\w)_/g, ' ') // "naval_design@x.it" keeps its underscore
        .replace(/\s{2,}/g, ' ')
        .replace(/(\bP(?:vt|VT)\b\.?\s*)L[il1]d\b/g, '$1Ltd') // "Pvt. Lid"
        .replace(/^[\s,.;:'"`-]+|[\s,;:'"`-]+$/g, '')
        .replace(/^(?:[^\s\d]\s+|[a-z][A-Z]\s+|[^\w\s]\w?\s+)+(?=\S{2,})/, '') // stray letters read from icons: "A Plot No. 15", "fA Plot"
        .replace(/^[^@]*$/, (text) => (/www\./i.test(text) ? text : text.replace(/,(?=[A-Za-z])/g, ', ').replace(/(\d)(?=[A-Z][a-z]{3})/g, '$1 '))) // "Sector 1Industrial", "24,Phase"
        .trim();
}

// A line is worth keeping if it has enough real letters or digits (OCR adds noise from logos).
function isNoise(line) {
    const useful = (line.match(/[A-Za-z0-9]/g) || []).length;
    return useful < 3 || useful / line.length < 0.5 || !/[A-Za-z]{3}|\d{3}/.test(line);
}

function phoneLabel(line, number) {
    if (/fax/i.test(line)) return 'Fax';
    if (/whatsapp/i.test(line)) return 'WhatsApp';
    if (/\b(tel|off|office|o)\b/i.test(line) || /^0\d/.test(digitsOf(number))) return 'Phone (office)';
    if (/\b(mob|mobile|cell|m)\b/i.test(line)) return 'Mobile';
    return 'Phone';
}

function titleCase(s) {
    return s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

// "Country Manager - India" is a role, not an address.
const isRole = (line) => DESIGNATION_WORDS.test(line) && !/\d/.test(line) && line.split(/\s+/).length <= 6;

export function parseCardText(text) {
    const lines = text.split(/\r?\n/).map(cleanLine).filter((l) => l && !isNoise(l));
    const details = [];
    const seen = new Set();
    const add = (label, value, kind) => {
        const key = `${kind}:${value.toLowerCase()}`;
        if (!value || seen.has(key)) return;
        seen.add(key);
        details.push({ label, value, kind });
    };

    const leftover = [];
    for (const line of lines) {
        let rest = line;

        for (const email of rest.match(EMAIL) || []) { add('Email', email.toLowerCase(), 'email'); rest = rest.replace(email, ' '); }

        const gst = GSTIN.exec(rest);
        if (gst) { add('GSTIN', gst[0].toUpperCase(), 'text'); rest = rest.replace(gst[0], ' '); }

        for (const site of rest.match(WEBSITE) || []) {
            if (/^\d/.test(site)) continue;
            add('Website', site.replace(/[.,]$/, '').toLowerCase(), 'website');
            rest = rest.replace(site, ' ');
        }

        // Phone numbers: 10+ digits (or 8-9 with a phone label), but not a pincode inside an address.
        const looksLikeAddress = ADDRESS_WORDS.test(rest);
        for (const raw of rest.match(PHONE) || []) {
            const digits = digitsOf(raw);
            const labelled = PHONE_LABEL.test(line);
            if (digits.length > 15 || digits.length < 8 || (digits.length < 10 && !labelled) || (looksLikeAddress && digits.length < 10)) continue;
            add(phoneLabel(line, raw), raw.trim().replace(/[.\s-]+$/, ''), 'phone');
            rest = rest.replace(raw, ' ');
        }

        rest = cleanLine(rest.replace(PHONE_LABEL, '').replace(/\b(e-?mail|email id|web(?:site)?|gstin?|gst no\.?)\s*[:.-]?\s*/gi, ' '));
        if (rest && !isNoise(rest)) leftover.push(rest);
    }

    // Address: lines with address words or a pincode, joined together.
    const address = [];
    const others = [];
    for (const line of leftover) {
        if (!isRole(line) && (ADDRESS_WORDS.test(line) || (PINCODE.test(line) && /[A-Za-z]{3}/.test(line)))) address.push(line);
        else others.push(line);
    }

    let company = '';
    let name = '';
    let designation = '';
    const rest = [];
    // "... Private Limited" is surely the company, also at the start of an address; otherwise the first line with a company word.
    company = others.find((l) => /\b(pvt|private|ltd|limited|llp|inc)\b/i.test(l))
        || address.map((l) => /^(?:add(?:ress)?\W+)?([A-Za-z][\w&.' ()-]*?\b(?:pvt|private)\b\.?\s*(?:ltd|limited)\b)/i.exec(l)?.[1]).find(Boolean) || '';
    const legal = company;
    for (const line of others) {
        if (line === company) continue;
        if (/^manufactur\w*\s+(?:&\s+\w+\s+)?of\b/i.test(line)) { rest.push(line); continue; } // what they make, not who they are
        if (!company && COMPANY_WORDS.test(line) && !DESIGNATION_WORDS.test(line)) company = line;
        else if (!designation && DESIGNATION_WORDS.test(line) && line.split(' ').length <= 6) designation = line;
        else rest.push(line);
    }

    // Name: a short line of 2-4 words with only letters, preferring the one just before the designation.
    const isNameLike = (l) => !/[a-z]\.[a-z]{2}/.test(l) && !/\b(?:incl|etc|mfg|rubber|rollers?|products?|quality|since|india)\b/i.test(l) && /^(?:(?:mr|mrs|ms|dr|er)\.?\s+)?[A-Za-z][A-Za-z.']*(?:\s+[A-Za-z][A-Za-z.']*){1,3}$/i.test(l) && !COMPANY_WORDS.test(l) && !ADDRESS_WORDS.test(l);
    // The line that starts with the name in the email or website ("AMV Design Shanghai", @amvdesign.it) is the company.
    const domains = details.filter((d) => ['email', 'website'].includes(d.kind)).map((d) => d.value.replace(/^.*@|^(?:https?:\/\/)?(?:www\.)?/i, '').split('.')[0].replace(/-/g, '')).filter((n) => n.length >= 6 && !FREE_MAIL.test(n));
    if (!company) company = rest.find((l) => l.split(/\s+/).length <= 5 && domains.some((n) => l.toLowerCase().replace(/[^a-z0-9]/g, '').startsWith(n))) || '';
    const designationAt = others.indexOf(designation);
    const beforeDesignation = designationAt > 0 ? others[designationAt - 1] : '';
    name = (beforeDesignation && isNameLike(beforeDesignation) && beforeDesignation !== company) ? beforeDesignation : rest.find((l) => l !== company && isNameLike(l)) || '';

    // A company with no company word: the first line in capitals that is not the name.
    if (!company) company = rest.find((l) => l !== name && l.length > 3 && l === l.toUpperCase() && /[A-Z]{3}/.test(l) && !/^\d/.test(l)) || '';

    const remaining = rest.filter((l) => l !== name && l !== company);

    const ordered = [];
    if (designation) ordered.push({ label: 'Designation', value: designation, kind: 'text' });
    ordered.push(...details.filter((d) => d.kind === 'phone'));
    ordered.push(...details.filter((d) => d.kind === 'email'));
    ordered.push(...details.filter((d) => d.kind === 'website'));
    if (address.length) ordered.push({ label: 'Address', value: address.join(', '), kind: 'address' });
    ordered.push(...details.filter((d) => d.kind === 'text'));
    for (const line of remaining) ordered.push({ label: 'Other', value: line, kind: 'text' });

    return {
        name: name && (name.match(/[A-Z]/g) || []).length > (name.match(/[a-z]/g) || []).length ? titleCase(name) : name,
        company: legal ? company.replace(/^m\s?\/\s?s\.?\s+/i, '') : company,
        details: ordered,
    };
}

// What a printed line is, so it can become a link: phone, email, website, address or plain text.
const ONE_EMAIL = new RegExp(EMAIL.source, 'i');
const ONE_WEBSITE = new RegExp(WEBSITE.source, 'i');
// A website or email read in pieces: "www. evergreensus tainablesolution.com" -> one address.
function joinAddressPieces(printed) {
    const line = printed.replace(/^\W*(?:e\s?-?\s?mail|web\s?site|web)(?:\s*[i1l]\W{0,2}d)?\s*[:.-]*\s+(?=\S)/i, ''); // "E-mail I'd : "
    if (/@\S+\.[a-z]{2,}\s+\S*(www|\.[a-z]{2,})/i.test(line) || (/@/.test(line) && /web\s?site|www/i.test(line))) return line; // an email and a website side by side
    // A whole email after other words ("35010 ITALY - info@x.it"): nothing to join.
    if (/(?:^|\s)[\w.+-]+@[\w-]+\.[a-z.]{2,}(?:\s|$)/i.test(line) && /[\dA-Z-]\S*\s+\S+@/.test(line)) return line;
    if (!/(@|www|\.(com|in|net|org|co)\b)/i.test(line) || /\s{0,1}[A-Za-z]+\s[A-Za-z]+\s[A-Za-z]+\s[A-Za-z]+/.test(line.replace(/\S*[@.]\S*/g, ''))) return line;
    return line.replace(/\s+/g, '');
}

// Tax and company numbers look like phone numbers.
const TAX_NUMBER = /\b(?:vat|pan|cin|tan|iec|fssai|p\.?\s?iva|p\.\s?i\.|c\.\s?f\.)/i;
function kindOf(line) {
    if (ONE_EMAIL.test(line)) return 'email';
    if (TAX_NUMBER.test(line)) return 'text';
    if ((line.match(PHONE) || []).some((p) => digitsOf(p).length >= 10 && digitsOf(p).length <= 15) && digitsOf(line).length >= line.replace(/\s/g, '').length * 0.5) return 'phone';
    if (ONE_WEBSITE.test(line) && line.split(/\s+/).length <= 3) return 'website';
    if (!isRole(line) && (ADDRESS_WORDS.test(line) || (PINCODE.test(line) && /[A-Za-z]{3}/.test(line)))) return 'address';
    return 'text';
}

// OCR often mixes case in a line printed in capitals ("UDAY GoyaL"): a mostly-capital line is all capitals.
function fixCase(line) {
    const upper = (line.match(/[A-Z]/g) || []).length;
    const lower = (line.match(/[a-z]/g) || []).length;
    return upper > lower && !ONE_EMAIL.test(line) && !ONE_WEBSITE.test(line) ? line.toUpperCase() : line;
}

// A line that holds different things side by side ("Ramesh Singh  98765 43210", "info@x.com  www.x.com") is
// split into them -> [{ value, from, to }], from / to as a share of the line. A label ("Mob:") stays with its number.
const LABEL_ONLY = /^(?:mob(?:ile)?|ph(?:one)?|tel(?:ephone)?|cell|off(?:ice)?|fax|whatsapp|contact|call|e-?mail|web(?:site)?|[a-z])?(?:\s*(?:no|id))?[\s.:,/&|-]*$/i;
export function splitLine(line) {
    const whole = [{ value: line, from: 0, to: 1 }];
    const found = [...line.matchAll(EMAIL), ...line.matchAll(WEBSITE)].map((m) => ({ at: m.index, end: m.index + m[0].length }))
        .filter((a, i, all) => !all.some((b, j) => j !== i && b.at <= a.at && b.end >= a.end && (b.end - b.at > a.end - a.at || j < i)));
    if (!ADDRESS_WORDS.test(line) && !TAX_NUMBER.test(line)) {
        for (const m of line.matchAll(PHONE)) {
            const digits = digitsOf(m[0]).length;
            if (digits >= 10 && !found.some((x) => m.index < x.end && m.index + m[0].length > x.at)) found.push({ at: m.index, end: m.index + m[0].length, phone: true });
        }
    }
    if (found.length === 0) return whole;
    found.sort((a, b) => a.at - b.at);
    const pieces = [];
    let from = 0;
    for (const item of found) {
        const before = line.slice(from, item.at);
        const last = pieces[pieces.length - 1];
        if (LABEL_ONLY.test(before.trim())) {
            if (item.phone && last?.phone) last.end = item.end; // "98765 43210, 98111 22334"
            else pieces.push({ at: item.phone && before.trim().length > 1 ? from : item.at, end: item.end, phone: item.phone });
        } else {
            pieces.push({ at: from, end: item.at }, { ...item });
        }
        from = item.end;
    }
    if (!LABEL_ONLY.test(line.slice(from).trim())) pieces.push({ at: from, end: line.length });
    const parts = pieces.map((p) => ({ value: cleanLine(line.slice(p.at, p.end)), from: p.at / line.length, to: p.end / line.length })).filter((p) => p.value);
    return parts.length > 1 ? parts : whole;
}

// Where a line is on the card: row (lines side by side share one), left edge x and width w as a share of the
// printed width, and size compared with the usual line of this card (1 = about the same).
const round = (n) => Math.round(n * 100) / 100;
const boxOf = (line, { x0, x1, h }) => {
    const width = Math.max(1, x1 - x0);
    return { row: line.row, x: round((line.x - x0) / width), w: round((line.x1 - line.x) / width), size: line.h / h >= 1.35 ? round(Math.min(1.6, line.h / h)) : 1 };
};

// A company name printed over two or three lines ("Global" / "Techno System") is one name: the website or email
// spells it out, or the lines are in the same large print right below each other.
const FREE_MAIL = /^(?:gmail|yahoo|hotmail|outlook|rediff|rediffmail|live|icloud|aol|ymail|protonmail)$/i;
function joinCompany(lines) {
    const plain = (text) => text.toLowerCase().replace(/[^a-z0-9]/g, '');
    const names = lines.flatMap((l) => [...l.text.matchAll(/(?:@|www\.)\s?([a-z0-9-]{5,})\./gi)].map((m) => plain(m[1]))).filter((n) => !FREE_MAIL.test(n));
    const usual = lines.map((l) => l.h).sort((a, b) => a - b)[lines.length >> 1] || 1;
    const below = (a, b) => b.y > a.y && b.y - (a.y + a.h) < Math.max(a.h, b.h) * 1.2 && Math.min(a.x1, b.x1) - Math.max(a.x, b.x) > Math.min(a.x1 - a.x, b.x1 - b.x) * 0.5;
    const plainText = (l) => !/[@\d]|www\.|,/i.test(l.text);
    for (let n = Math.min(3, lines.length); n >= 2; n--) {
        for (let i = 0; i + n <= lines.length; i++) {
            const run = lines.slice(i, i + n);
            if (!run.every(plainText) || !run.every((l, k) => k === 0 || below(run[k - 1], l))) continue;
            const joined = plain(run.map((l) => l.text).join(''));
            const spelled = names.some((name) => name === joined || (name.startsWith(joined) && joined.length >= name.length * 0.75));
            const heights = run.map((l) => l.h);
            const large = Math.min(...heights) > usual * 1.35 && Math.max(...heights) < Math.min(...heights) * 1.25 && run.some((l) => COMPANY_WORDS.test(l.text)) && !run.some((l) => /\b(pvt|private|ltd|limited)\b/i.test(l.text) && l !== run[n - 1]);
            if (!spelled && !large) continue;
            // Only as many lines as the name needs.
            if (spelled && n > 2 && names.some((name) => name === plain(run.slice(0, n - 1).map((l) => l.text).join('')))) continue;
            const one = { ...run[0], text: run.map((l) => l.text).join(' '), x: Math.min(...run.map((l) => l.x)), x1: Math.max(...run.map((l) => l.x1)), company: true };
            return [...lines.slice(0, i), one, ...lines.slice(i + n)];
        }
    }
    return lines;
}

// A line that ends in a comma goes on in the line right below it ("60 Ft Road, Jankipuram," / "Lucknow - 226021").
function joinWrapped(lines) {
    const out = [];
    for (const line of lines) {
        const last = out[out.length - 1];
        const goesOn = last && !last.label && !line.label && /,\s*$/.test(last.text) && !/@|www\.|\d{10}/i.test(last.text + line.text)
            && line.y > last.low && line.y - (last.low + last.h) < last.h * 1.2 && Math.max(line.h, last.h) < Math.min(line.h, last.h) * 1.6
            && Math.min(last.x1, line.x1) - Math.max(last.x, line.x) > Math.min(last.x1 - last.x, line.x1 - line.x) * 0.4;
        if (goesOn) out[out.length - 1] = { ...last, text: `${last.text.trim()} ${line.text}`, x: Math.min(last.x, line.x), x1: Math.max(last.x1, line.x1), low: line.y };
        else out.push({ ...line, low: line.y });
    }
    return out;
}

// The card as it is printed: every line, in order, unchanged (only OCR noise removed).
// Name and company are still guessed, only to title the saved card and for search.
// Each detail keeps where it was printed (box, see boxOf), so the page can show it in the card's own layout.
export function cardLines(printed) {
    const lines = joinCompany(joinWrapped(printed).map((l) => ({ ...l, text: cleanLine(l.text) })).filter((l) => l.text && !isNoise(l.text)));
    const area = {
        x0: Math.min(...lines.map((l) => l.x)), x1: Math.max(...lines.map((l) => l.x1)),
        h: lines.map((l) => l.h).sort((a, b) => a - b)[Math.floor(lines.length / 2)] || 1
    };
    const guess = parseCardText(lines.map((l) => l.text).join('\n'));
    const joined = lines.find((l) => l.company);
    if (joined && !/\b(?:pvt|private|ltd|limited|llp)\b/i.test(guess.company)) guess.company = joined.text;
    if (joined && guess.name.toLowerCase() === joined.text.toLowerCase()) guess.name = '';
    const same = (a, b) => Boolean(a && b) && a.toLowerCase() === b.toLowerCase();
    const designation = guess.details.find((d) => d.label === 'Designation')?.value;
    const details = lines.flatMap((line) => {
        if (line.label) return [{ value: line.text, line }];
        const at = (share) => line.x + (line.x1 - line.x) * share;
        return splitLine(joinAddressPieces(line.text)).map((part) => ({ value: part.value, line: { ...line, x: at(part.from), x1: at(part.to) } }));
    }).map(({ value: printedValue, line }) => {
        let value = printedValue;
        if (line.label) return { label: line.label, value, kind: 'address', box: boxOf(line, area) };
        let kind = kindOf(value);
        // Plain text that is the person, company or role gets a matching icon.
        if (kind === 'text') {
            if (same(value, guess.name)) kind = 'name';
            else if (same(value.replace(/^m\s?\/\s?s\.?\s+/i, ''), guess.company)) kind = 'company';
            else if (same(value, designation)) kind = 'designation';
        }
        if (kind === 'phone') value = value.replace(/^[MTP]\s*[:.]+\s*/i, ''); // "M: +91 ...": the icon says it
        return { label: '', value: ['email', 'website'].includes(kind) ? value.toLowerCase() : fixCase(value), kind, box: boxOf(line, area) };
    });
    // A brand word in capitals just above the company line ("EVERGREEN" / "SUSTAINABLE SOLUTIONS") is part of the name.
    let company = guess.company;
    const at = details.findIndex((d) => d.kind === 'company');
    const above = at > 0 ? details[at - 1] : null;
    if (above && above.kind === 'text' && !above.value.includes(',') && !/\b(pvt|private|ltd|limited|llp)\b/i.test(company) && above.value === above.value.toUpperCase() && /[A-Z]{3}/.test(above.value) && above.value.split(/\s+/).length <= 3) {
        above.kind = 'company';
        company = `${above.value} ${details[at].value}`;
    }
    // A name printed again in the logo is shown once.
    const once = details.filter((d, i) => !['text', 'company', 'name'].includes(d.kind) || !details.slice(0, i).some((e) => same(e.value, d.value)));
    return completeCompany({ name: guess.name, company, details: completeWebsites(once) });
}

// A company whose first letters are a logo ("PACK INDIA" beside a coloured N) is often spelled out in the website
// ("northpackindia.com"): "NORTH PACK INDIA".
function completeCompany(card) {
    const site = card.details.map((d) => /^(?:https?:\/\/)?www\.([a-z0-9]+)\./i.exec(d.kind === 'website' ? d.value : '')?.[1].toLowerCase()).find(Boolean);
    if (!site) return card;
    const plain = (text) => text.toLowerCase().replace(/[^a-z0-9]/g, '');
    const at = card.details.findIndex((d) => ['text', 'address', 'company', 'name'].includes(d.kind) && plain(d.value).length >= 6 && site.endsWith(plain(d.value)) && site.length - plain(d.value).length >= 2 && site.length - plain(d.value).length <= 12);
    if (at < 0) return card;
    const found = card.details[at];
    const start = site.slice(0, site.length - plain(found.value).length);
    const value = `${found.value === found.value.toUpperCase() ? start.toUpperCase() : start[0].toUpperCase() + start.slice(1)} ${found.value}`;
    // What was read of the logo itself ("orth") is now part of it.
    const details = card.details.map((d, i) => (i === at ? { ...d, value, kind: 'company' } : d)).filter((d) => !(d.kind === 'text' && plain(d.value).length >= 3 && start.endsWith(plain(d.value))));
    return { ...card, company: card.company && card.company !== found.value ? card.company : value, details };
}

// A website whose start was not read ("tainablesolution.com", white text on a dark band) usually
// spells the company name printed on the card ("EVERGREEN SUSTAINABLE SOLUTIONS"): restore the start.
function completeWebsites(details) {
    const texts = details.filter((d) => ['company', 'text', 'name'].includes(d.kind) && !/\d/.test(d.value)).map((d) => d.value.toLowerCase().replace(/[^a-z0-9]/g, ''));
    const domains = details.filter((d) => d.kind === 'email').map((d) => d.value.split('@')[1]?.split('.')[0]);
    return details.map((d) => {
        if (d.kind !== 'website') return d;
        const m = /^(?:https?:\/\/)?(?:www\.)?([a-z0-9-]+)(\..+)$/i.exec(d.value);
        if (!m || m[1].length < 6 || /^(?:https?:|www\.)/i.test(d.value)) return d; // with "www." its start was read
        const piece = m[1].toLowerCase();
        if (domains.includes(piece) || texts.some((t) => t.startsWith(piece))) return d; // nothing is missing
        for (let i = 0; i < texts.length; i++) {
            for (let n = 1; n <= 3 && i + n <= texts.length; n++) {
                const joined = texts.slice(i, i + n).join('');
                const at = joined.indexOf(piece);
                if (at > 0) return { ...d, value: `www.${joined.slice(0, at)}${piece}${m[2]}` };
                if (at === 0) break;
            }
        }
        return d;
    });
}

// Reads the front (and back) of a card for free. Returns { name, company, details, unclear }.
// The first detail of a photo also keeps where the card is in it (box.view), to show the card itself straightened.
export async function readCardFree(front, back) {
    const sides = await Promise.all([front, back].filter(Boolean).map(ocr));
    const lines = sides.flatMap((side, i) => side.lines.map((l) => ({ ...l, row: l.row + i * 1000 })));
    if (lines.length === 0) throw new Error('No text was found on this card: try a clearer, straight photo');
    const card = cardLines(lines);
    card.unclear = sides.some((side) => !side.clear); // blurred: the page suggests a new photo
    const [first, ...rest] = card.details;
    if (!back && first?.box && sides[0].view) card.details = [{ ...first, box: { ...first.box, view: sides[0].view } }, ...rest];
    return card;
}
