// Free visiting-card reader: OCR runs in the browser (Tesseract), then the text is sorted into details.
// No API key and no cost. Less accurate than an AI reader: the details can be corrected before saving.

let workerPromise = null;
async function getWorker() {
    if (!workerPromise) {
        workerPromise = import('tesseract.js').then(({ createWorker }) => createWorker('eng'));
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

async function ocr(dataUrl) {
    const image = dataUrl.startsWith('data:application/pdf') ? await pdfToImage(dataUrl) : dataUrl;
    const worker = await getWorker();
    const { data } = await worker.recognize(image);
    return data.text || '';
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
        .replace(/^(?:[^\s\d]\s+)+(?=\S{2,})/, '') // stray letters read from icons: "A Plot No. 15"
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
    return {
        name: guess.name,
        company: guess.company,
        details: lines.map((value) => ({ label: '', value: fixCase(value), kind: kindOf(value) })),
    };
}

// Reads the front (and back) of a card for free. Returns { name, company, details }.
export async function readCardFree(front, back) {
    const texts = [];
    for (const side of [front, back].filter(Boolean)) texts.push(await ocr(side));
    const text = texts.join('\n');
    if (!text.trim()) throw new Error('No text was found on this card: try a clearer, straight photo');
    return cardLines(text);
}
