// Free visiting-card reader: OCR runs in the browser (Tesseract), then the text is sorted into details.
// No API key and no cost. Less accurate than an AI reader: the details can be corrected before saving.

let workerPromise = null;
async function getWorker() {
    if (!workerPromise) {
        workerPromise = import('tesseract.js').then(async ({ createWorker }) => {
            const worker = await createWorker('eng');
            await worker.setParameters({ tessedit_pageseg_mode: '11' }); // sparse text: cards have scattered lines
            return worker;
        });
        workerPromise.catch(() => { workerPromise = null; });
    }
    return workerPromise;
}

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

function loadImage(src) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('This file could not be read as an image'));
        img.src = src;
    });
}

// The photo turned by `degrees` (white fills the corners; cropToText then trims them away).
async function rotateImage(src, degrees) {
    if (!degrees) return src;
    const img = await loadImage(src);
    const rad = (degrees * Math.PI) / 180;
    const cos = Math.abs(Math.cos(rad)); const sin = Math.abs(Math.sin(rad));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * cos + img.height * sin);
    canvas.height = Math.round(img.width * sin + img.height * cos);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(rad);
    ctx.drawImage(img, -img.width / 2, -img.height / 2);
    return canvas.toDataURL('image/jpeg', 0.95);
}

// Where the text is in a photo: a card on a desk or notebook is often a small part of the photo, and the
// empty surroundings stop the OCR from finding it. Text has strokes in every direction, unlike ruled
// lines or edges, so we look for patches with both upright and flat strokes and keep the biggest cluster.
// Returns a data URL of just that part (with a margin), or the photo itself when nothing clear is found.
export async function cropToText(src) {
    const img = await loadImage(src);
    const small = 480 / Math.max(img.width, img.height);
    const w = Math.max(1, Math.round(img.width * small)); const h = Math.max(1, Math.round(img.height * small));
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);
    const px = ctx.getImageData(0, 0, w, h).data;
    const grey = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) grey[i] = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2];

    const CELL = 8;
    const cols = Math.floor(w / CELL); const rows = Math.floor(h / CELL);
    const textLike = new Uint8Array(cols * rows);
    for (let cy = 0; cy < rows; cy++) {
        for (let cx = 0; cx < cols; cx++) {
            let flat = 0; let upright = 0;
            for (let y = cy * CELL + 1; y < (cy + 1) * CELL - 1; y++) {
                for (let x = cx * CELL + 1; x < (cx + 1) * CELL - 1; x++) {
                    const i = y * w + x;
                    if (Math.abs(grey[i + 1] - grey[i - 1]) > 40) upright++;
                    if (Math.abs(grey[i + w] - grey[i - w]) > 40) flat++;
                }
            }
            if (Math.min(flat, upright) >= 4) textLike[cy * cols + cx] = 1;
        }
    }

    // Join neighbouring text patches (gaps between words and lines) and keep the biggest cluster.
    const seen = new Uint8Array(cols * rows);
    const clusters = [];
    for (let start = 0; start < textLike.length; start++) {
        if (!textLike[start] || seen[start]) continue;
        const box = { x0: cols, y0: rows, x1: 0, y1: 0, count: 0 };
        const stack = [start]; seen[start] = 1;
        while (stack.length) {
            const k = stack.pop();
            const x = k % cols; const y = (k - x) / cols;
            box.count++;
            box.x0 = Math.min(box.x0, x); box.x1 = Math.max(box.x1, x);
            box.y0 = Math.min(box.y0, y); box.y1 = Math.max(box.y1, y);
            for (let dy = -2; dy <= 2; dy++) {
                for (let dx = -3; dx <= 3; dx++) {
                    const nx = x + dx; const ny = y + dy;
                    if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
                    const n = ny * cols + nx;
                    if (textLike[n] && !seen[n]) { seen[n] = 1; stack.push(n); }
                }
            }
        }
        clusters.push(box);
    }
    // The card: every sizeable cluster together (its text lines and graphics sit close to each other).
    const biggest = Math.max(0, ...clusters.map((c) => c.count));
    if (biggest < 6) return src;
    const best = clusters.filter((c) => c.count >= biggest * 0.15).reduce((a, c) => ({
        x0: Math.min(a.x0, c.x0), y0: Math.min(a.y0, c.y0), x1: Math.max(a.x1, c.x1), y1: Math.max(a.y1, c.y1),
    }), { x0: cols, y0: rows, x1: 0, y1: 0 });

    const pad = 3;
    const x0 = Math.max(0, best.x0 - pad) * CELL / small; const y0 = Math.max(0, best.y0 - pad) * CELL / small;
    const x1 = Math.min(cols, best.x1 + 1 + pad) * CELL / small; const y1 = Math.min(rows, best.y1 + 1 + pad) * CELL / small;
    // Already most of the photo: nothing to gain.
    if ((x1 - x0) * (y1 - y0) > 0.8 * img.width * img.height) return src;
    const out = document.createElement('canvas');
    out.width = Math.round(x1 - x0); out.height = Math.round(y1 - y0);
    out.getContext('2d').drawImage(img, x0, y0, x1 - x0, y1 - y0, 0, 0, out.width, out.height);
    return out.toDataURL('image/png');
}

// OCR reads best from large, grey, high-contrast text. Returns that image, plus an inverted copy so that
// light text on a dark strip (a white website on a green band) is read too.
// `degrees` turns the photo first, to straighten a card photographed at an angle.
export async function prepare(src, { longSide, degrees = 0, inverted = true } = {}) {
    const img = await loadImage(src);
    // Small photos are enlarged; large ones are kept large (up to 3200px), since small print needs the pixels.
    const side = longSide || Math.min(3200, Math.max(2200, img.width, img.height));
    const scale = side / Math.max(img.width, img.height);
    const w = img.width * scale; const h = img.height * scale;
    const rad = (degrees * Math.PI) / 180;
    const cos = Math.abs(Math.cos(rad)); const sin = Math.abs(Math.sin(rad));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w * cos + h * sin);
    canvas.height = Math.round(w * sin + h * cos);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(rad);
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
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

    const draw = (invert) => {
        for (let i = 0, j = 0; i < px.length; i += 4, j++) {
            let v = ((grey[j] - lo) * 255) / range;
            if (invert) v = 255 - v;
            px[i] = px[i + 1] = px[i + 2] = v;
        }
        ctx.putImageData(frame, 0, 0);
        return canvas.toDataURL('image/png');
    };
    return inverted ? [draw(false), draw(true)] : [draw(false)];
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
                const words = line.words.filter((w) => w.confidence >= (shapedLine && w.text.length > 3 ? 10 : 30) && /[A-Za-z0-9]/.test(w.text));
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

// How much clearly-read text a reading has: letters in words Tesseract is sure of.
function clarity(data) {
    let score = 0;
    for (const word of data.words || (data.blocks || []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.flatMap((l) => l.words)))) {
        if (word.confidence >= 70) score += (word.text.match(/[A-Za-z0-9@]/g) || []).length;
    }
    return score;
}

// A card photographed at an angle: try the photo turned a few ways (quick, small reads) and keep the
// angle that gives the most clearly-read text.
async function bestAngle(worker, image) {
    const read = async (degrees) => {
        const [copy] = await prepare(await cropToText(await rotateImage(image, degrees)), { inverted: false });
        const { data } = await worker.recognize(copy, {}, { blocks: true, text: true });
        return clarity(data);
    };
    const straight = await read(0);
    let best = { degrees: 0, score: straight };
    for (const degrees of [-7, 7, -14, 14, -21, 21]) {
        const score = await read(degrees);
        if (score > best.score) best = { degrees, score };
    }
    // Fine-tune around the best angle.
    for (const degrees of [best.degrees - 3.5, best.degrees + 3.5]) {
        const score = await read(degrees);
        if (score > best.score) best = { degrees, score };
    }
    // Only turn when it clearly helps.
    return best.score > straight * 1.2 + 5 ? best.degrees : 0;
}

async function ocr(dataUrl) {
    const page = dataUrl.startsWith('data:application/pdf') ? await pdfToImage(dataUrl) : dataUrl;
    const worker = await getWorker();
    const degrees = await bestAngle(worker, page);
    const image = await cropToText(await rotateImage(page, degrees));
    const lines = [];
    for (const copy of await prepare(image)) {
        const { data } = await worker.recognize(copy, {}, { blocks: true, text: true });
        for (const line of goodLines(data)) {
            const twin = lines.find((l) => Math.abs(l.y - line.y) < 60 && sameText(l.text, line.text));
            if (!twin) lines.push(line);
            else if (better(line, twin)) Object.assign(twin, line);
        }
    }
    // Top to bottom, as printed.
    lines.sort((a, b) => (Math.abs(a.y - b.y) < Math.min(a.h, b.h) * 0.6 ? a.x - b.x : a.y - b.y));
    // Pieces of one printed line read separately ("EVERG" + "REEN"): join them back.
    for (let i = 0; i < lines.length - 1; i++) {
        const a = lines[i]; const b = lines[i + 1];
        const sameRow = Math.abs(a.y - b.y) < Math.min(a.h, b.h) * 0.6;
        const gap = b.x - a.x1;
        if (!sameRow || gap > Math.max(a.h, b.h) * 2) continue;
        // No space when the gap is no wider than the spacing between letters ("SUSTAINA" + "BLE").
        const letterWidth = (a.x1 - a.x) / Math.max(1, a.text.length);
        a.text = gap < Math.max(letterWidth * 1.3, Math.min(a.h, b.h) * 0.25) ? a.text + b.text : `${a.text} ${b.text}`;
        a.x1 = b.x1;
        lines.splice(i + 1, 1);
        i--;
    }
    return lines.map((l) => (l.text.includes('(') ? l.text : l.text.replace(/(\w)\)\s*(?=[A-Za-z])/g, '$1/')).replace(/\bwww\s*[.,]?\s*(?=[a-z0-9-]+\.[a-z])/i, 'www.')).join('\n');
}

// ---------- Sorting the text into details ----------

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const WEBSITE = /\b(?:https?:\/\/)?(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|in|co\.in|net|org|ae|tech|biz|info|co|io|us|uk|shop|store|online)(?:\/[^\s,]*)?\b/gi;
const PHONE = /(?:\+?\d[\d\s().-]{7,}\d)/g;
const GSTIN = /\b\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]\b/i;
const PINCODE = /\b\d{3}\s?\d{3}\b/;

const COMPANY_WORDS = /\b(pvt|private|ltd|limited|llp|inc|corp|corporation|company|co\.|industries|industry|enterprises?|engineering|engineers|works|traders|trading|exports?|imports?|solutions|technologies|technology|tech|systems|group|associates|agency|agencies|manufacturers?|machines?|machinery|udyog|international|global|services|packaging|plastics?|steels?|foods?|pharma|labs?|studio|consultants?)\b/i;
const DESIGNATION_WORDS = /\b(director|manager|proprietor|prop\.?|owner|ceo|cto|cfo|coo|md|founder|co-founder|partner|chairman|president|head|executive|engineer|officer|consultant|sales|marketing|accountant|supervisor|incharge|in-charge|representative|advisor|architect|designer|developer|doctor|dr\.)\b/i;
const ADDRESS_WORDS = /\b(road|rd\.?|street|st\.|marg|nagar|sector|plot|block|floor|near|opp\.?|opposite|area|phase|industrial|estate|colony|lane|vihar|enclave|market|building|bldg|tower|complex|house|chowk|bazar|bazaar|city|district|dist\.?|state|india|delhi|mumbai|pune|gujarat|haryana|punjab|uttar|pradesh|maharashtra|rajasthan|kolkata|chennai|bangalore|bengaluru|hyderabad|ahmedabad|noida|gurgaon|gurugram|faridabad|ghaziabad|ludhiana|uae|dubai|p\.?o\.?|po box)\b/i;
// A label in front of a phone number. Single letters (M, T, P, O) only when a separator or number follows, so "Plot" stays.
const PHONE_LABEL = /^(?:(?:mob(?:ile)?|ph(?:one)?|tel(?:ephone)?|cell|off(?:ice)?|fax|whatsapp|contact|call)\b|[mtpo](?=\s*[.:-]|\s+[+\d]))\s*[.:-]*\s*/i;

const digitsOf = (s) => s.replace(/\D/g, '');

function cleanLine(line) {
    return line
        .replace(/[|¦©®™•●▪■□◆◇►▶~_=<>{}[\]]/g, ' ')
        .replace(/\s{2,}/g, ' ')
        .replace(/^[\s,.;:'"`-]+|[\s,;:'"`-]+$/g, '')
        .replace(/^(?:[^\s\d]\s+|[a-z][A-Z]\s+|[^\w\s]\w?\s+)+(?=\S{2,})/, '') // stray letters read from icons: "A Plot No. 15", "fA Plot"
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
        if (ADDRESS_WORDS.test(line) || (PINCODE.test(line) && /[A-Za-z]{3}/.test(line))) address.push(line);
        else others.push(line);
    }

    let company = '';
    let name = '';
    let designation = '';
    const rest = [];
    for (const line of others) {
        if (!company && COMPANY_WORDS.test(line) && !DESIGNATION_WORDS.test(line)) company = line;
        else if (!designation && DESIGNATION_WORDS.test(line) && line.split(' ').length <= 6) designation = line;
        else rest.push(line);
    }

    // Name: a short line of 2-4 words with only letters, preferring the one just before the designation.
    const isNameLike = (l) => /^(?:(?:mr|mrs|ms|dr|er)\.?\s+)?[A-Za-z][A-Za-z.']*(?:\s+[A-Za-z][A-Za-z.']*){1,3}$/i.test(l) && !COMPANY_WORDS.test(l) && !ADDRESS_WORDS.test(l);
    const designationAt = others.indexOf(designation);
    const beforeDesignation = designationAt > 0 ? others[designationAt - 1] : '';
    name = (beforeDesignation && isNameLike(beforeDesignation) && beforeDesignation !== company) ? beforeDesignation : rest.find(isNameLike) || '';

    // A company with no company word: the first line in capitals that is not the name.
    if (!company) company = rest.find((l) => l !== name && l.length > 3 && l === l.toUpperCase() && /[A-Z]{3}/.test(l)) || '';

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
        company,
        details: ordered,
    };
}

// What a printed line is, so it can become a link: phone, email, website, address or plain text.
const ONE_EMAIL = new RegExp(EMAIL.source, 'i');
const ONE_WEBSITE = new RegExp(WEBSITE.source, 'i');
// A website or email read in pieces: "www. evergreensus tainablesolution.com" -> one address.
function joinAddressPieces(line) {
    if (!/(@|www|\.(com|in|net|org|co)\b)/i.test(line) || /\s{0,1}[A-Za-z]+\s[A-Za-z]+\s[A-Za-z]+\s[A-Za-z]+/.test(line.replace(/\S*[@.]\S*/g, ''))) return line;
    return line.replace(/\s+/g, '');
}

function kindOf(line) {
    if (ONE_EMAIL.test(line)) return 'email';
    if ((line.match(PHONE) || []).some((p) => digitsOf(p).length >= 10 && digitsOf(p).length <= 15) && digitsOf(line).length >= line.replace(/\s/g, '').length * 0.5) return 'phone';
    if (ONE_WEBSITE.test(line) && line.split(/\s+/).length <= 3) return 'website';
    if (ADDRESS_WORDS.test(line) || (PINCODE.test(line) && /[A-Za-z]{3}/.test(line))) return 'address';
    return 'text';
}

// OCR often mixes case in a line printed in capitals ("UDAY GoyaL"): a mostly-capital line is all capitals.
function fixCase(line) {
    const upper = (line.match(/[A-Z]/g) || []).length;
    const lower = (line.match(/[a-z]/g) || []).length;
    return upper > lower && !ONE_EMAIL.test(line) && !ONE_WEBSITE.test(line) ? line.toUpperCase() : line;
}

// The card as it is printed: every line, in order, unchanged (only OCR noise removed).
// Name and company are still guessed, only to title the saved card and for search.
export function cardLines(text) {
    const lines = text.split(/\r?\n/).map(cleanLine).filter((l) => l && !isNoise(l));
    const guess = parseCardText(text);
    const same = (a, b) => Boolean(a && b) && a.toLowerCase() === b.toLowerCase();
    const designation = guess.details.find((d) => d.label === 'Designation')?.value;
    const details = lines.map(joinAddressPieces).map((value) => {
        let kind = kindOf(value);
        // Plain text that is the person, company or role gets a matching icon.
        if (kind === 'text') {
            if (same(value, guess.name)) kind = 'name';
            else if (same(value, guess.company)) kind = 'company';
            else if (same(value, designation)) kind = 'designation';
        }
        return { label: '', value: fixCase(value), kind };
    });
    // A brand word in capitals just above the company line ("EVERGREEN" / "SUSTAINABLE SOLUTIONS") is part of the name.
    let company = guess.company;
    const at = details.findIndex((d) => d.kind === 'company');
    const above = at > 0 ? details[at - 1] : null;
    if (above && above.kind === 'text' && above.value === above.value.toUpperCase() && /[A-Z]{3}/.test(above.value) && above.value.split(/\s+/).length <= 3) {
        above.kind = 'company';
        company = `${above.value} ${details[at].value}`;
    }
    return { name: guess.name, company, details: completeWebsites(details) };
}

// A website whose start was not read ("tainablesolution.com", white text on a dark band) usually
// spells the company name printed on the card ("EVERGREEN SUSTAINABLE SOLUTIONS"): restore the start.
function completeWebsites(details) {
    const texts = details.filter((d) => d.kind !== 'website' && d.kind !== 'email').map((d) => d.value.toLowerCase().replace(/[^a-z0-9]/g, ''));
    return details.map((d) => {
        if (d.kind !== 'website') return d;
        const m = /^(?:https?:\/\/)?(?:www\.)?([a-z0-9-]+)(\..+)$/i.exec(d.value);
        if (!m || m[1].length < 6) return d;
        const piece = m[1].toLowerCase();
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

// Reads the front (and back) of a card for free. Returns { name, company, details }.
export async function readCardFree(front, back) {
    const texts = [];
    for (const side of [front, back].filter(Boolean)) texts.push(await ocr(side));
    const text = texts.join('\n');
    if (!text.trim()) throw new Error('No text was found on this card: try a clearer, straight photo');
    return cardLines(text);
}

