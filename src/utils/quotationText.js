// Turns the text of a quotation written in Word ("QUOTATION FOR ... MACHINE", features, price, terms)
// into quotations. One file can hold several, for different customers.

// 9,25,000.00 / 14, 50,000 / RS. 490000
const AMOUNT = String.raw`(?:(?:RS\.?|INR|₹)\s*:?\s*-?\s*)?(\d{1,3}(?:\s*,\s*\d{2,3})+(?:\.\d{1,2})?)|(?:RS\.?|INR|₹)\s*:?\s*-?\s*(\d{4,}(?:\.\d{1,2})?)`;
const ENDS_WITH_AMOUNT = new RegExp(`^(.*?)[\\s:;,-]*(?:${AMOUNT})\\s*(?:/-|/|ONLY)?\\s*$`, 'i');
const HEADING = /^[\s\d.)]*(QUOTATION|PROFORMA(?: INVOICE)?)\s+(FOR|OF)\b/i;
const NOISE = /^(\(?\w?\d{0,2}[.)]+\)?|-\s*\d+\s*-|[-=_.\s]+|cont.{0,12}page.*|terms\s*(&|and)\s*conditions?\s*:?-?)$/i;

const FIELDS = [
    [/^(TERMS?\s+OF\s+PAYMENTS?|PAYMENTS?(\s+TERMS?)?)$/i, 'paymentTerms'],
    [/^DELIVERY(\s+(TIME|PERIOD|TERMS?))?$/i, 'deliveryTerms'],
    [/^INSTALLATION\b/i, 'installationTerms'],
    [/^(WARR[AE]NTY|GUARANTEE)\b/i, 'warranty'],
    [/^(NOTE|OTHER CHARGES)\b/i, 'notes']
];
const IS_SPEC = /WIDTH|SPEED|ROLLER|LENG|SIZE|REPEAT|DIAMETER|HEIGHT|CHAMBER|GSM|THICKNESS/i;
const IS_SECTION = /UNIT|FEATURE|CONSUMPTION|DRIVE|LAMINATION|STATION|PANEL|ATTACHMENT|SYSTEM|DETAILS/i;

const CUSTOMER = /^\W*M\s*\/\s*(S\b)?[.,:\s]*/i; // M/S, M/s.

const tidy = (line) => line.replace(/[\t\u00a0 ]+/g, ' ').trim();
const phoneIn = (line) => line.match(/(?:\+?91[-\s]*)?[6-9]\d{4}[-\s]?\d{5}(?!\d)/g) || [];

// The customer's block: the lines from "M/S ..." on, or the last few short lines before the heading.
// Looks no further back than `min` (the heading before). Returns `end` when there is none.
function customerStart(lines, end, min = 0) {
    const limit = Math.max(min, end - 45);
    for (let i = end - 1; i >= limit; i--) if (CUSTOMER.test(lines[i])) return i;
    for (let i = end - 1; i >= limit; i--) if (/^\W*(MR|MRS|MS|SHRI)\b\.?\s/i.test(lines[i])) return i;
    let last = end - 1;
    while (last >= min && (!tidy(lines[last]) || NOISE.test(tidy(lines[last])))) last -= 1;
    let first = last;
    while (first > min && tidy(lines[first - 1]) && last - first < 6) first -= 1;
    const block = lines.slice(first, last + 1).map(tidy);
    // A heading over several lines ("... WITH UNWINDING UNIT") is not a customer.
    const isAddress = last >= min && !block.some((l) => /\b(WITH|MACHINE|MOTOR|UNIT|PANEL|SIZE|RANGE OF)\b/i.test(l)) && block.every((l) => l.length < 70 && (!l.includes(':') || phoneIn(l).length || /GST/i.test(l)));
    return isAddress ? first : end;
}

function readCustomer(lines) {
    const kept = lines.map(tidy).filter((l) => l && !NOISE.test(l) && !ENDS_WITH_AMOUNT.test(l)).slice(0, 9);
    if (!kept.length) return { companyName: '', partyName: '', mobile: '', address: '' };
    const [name, ...rest] = kept;
    const phones = rest.flatMap(phoneIn);
    return {
        companyName: name.replace(CUSTOMER, ''),
        partyName: /^\W*(MR|MRS|MS|SHRI)\b/i.test(name) ? name : '',
        mobile: [...new Set(phones.map((p) => p.replace(/\D/g, '').slice(-10)))].join(', '),
        // A line that only holds the phone number is not part of the address.
        address: rest.filter((l) => !(phoneIn(l).length && l.replace(/[\d+\-\s,/.():]/g, '').length < 9)).join('\n')
    };
}

function readBody(lines) {
    const q = { paymentTerms: [], deliveryTerms: [], installationTerms: [], warranty: [], notes: [], bankDetails: [] };
    const sections = [];
    const prices = { discount: [], factory: [], total: [], named: [], loose: [] };
    let gstTax = 0;
    let target = null; // the list of lines that the next line goes to
    let inTerms = false;
    const section = (title) => {
        const next = { title, lines: [] };
        sections.push(next);
        target = next.lines;
        inTerms = false;
    };

    // Terms that follow on the same line start a new one.
    const all = lines.flatMap((l) => l.replace(/([.,)])\s*(TERMS?\s+OF\s+PAYMENTS?|DELIVERY|INSTALLATION|BANK DETAILS)(\s*:)/g, '$1\n$2$3').split('\n'));
    for (const raw of all) {
        const line = tidy(raw).replace(/\s*:\s*-+\s*/g, ' : ').replace(/\s*:$/, ':').trim();
        if (!line || NOISE.test(line)) continue;

        const priced = ENDS_WITH_AMOUNT.exec(line);
        if (priced) {
            const amount = Number((priced[2] || priced[3]).replace(/[^\d.]/g, ''));
            const label = priced[1].replace(/[\s:;,-]+$/, '').trim();
            const kind = /DISCOUNT/i.test(label) ? 'discount'
                : /GST|TAX/i.test(label) ? 'gst'
                    : /TOTAL/i.test(label) ? 'total'
                        : /EX\W*FACTORY|^\W*PRICE|\bPRICE$/i.test(label) ? 'factory'
                            : !label ? 'loose' : 'named';
            if (amount >= 1000 && kind !== 'named' && label.length < 90) {
                if (kind === 'gst') gstTax = Number(/(\d{1,2}(?:\.\d+)?)\s*%/.exec(label)?.[1]) || gstTax;
                else prices[kind].push(amount);
                // "ROLLER 40 INCH  DISCOUNTED PRICE 9,00,000": what comes before the price is kept.
                const before = label.replace(/(EX\W*FACTORY|DISCOUNTED|SUB|GRAND)?\s*(PRICE|TOTAL)\W*$/i, '').trim();
                if (before && !/GST|TAX/i.test(before)) (target || (section(''), target)).push(before);
                continue;
            }
            if (amount >= 1000 && label.length < 70 && target !== q.paymentTerms && target !== q.bankDetails && !/BALANCE|ADVANCE/i.test(label)) {
                prices.named.push({ name: label, amount });
                continue;
            }
        }
        if (/^(DISCOUNTED PRICE|EX\W*FACTORY PRICE|SUB TOTAL|TOTAL|PRICES?)\s*:?$/i.test(line)) continue; // its amount stands elsewhere
        const gst = /^GST\s*@?\s*(\d{1,2})\s*%\s*:?$/i.exec(line);
        if (gst) { gstTax = Number(gst[1]); continue; }

        if (/^BANK DETAILS?\b/i.test(line)) { target = q.bankDetails; inTerms = true; continue; }
        const labelled = /^([A-Za-z][A-Za-z0-9 .,&/()+@'-]{1,48}?)\s*:\s*(.*)$/.exec(line);
        const field = labelled && FIELDS.find(([pattern]) => pattern.test(labelled[1].trim()));
        if (field) {
            target = q[field[1]];
            inTerms = true;
            if (labelled[2]) target.push(labelled[2]);
            continue;
        }
        if (target === q.bankDetails) { target.push(line); continue; }
        if (labelled && labelled[1] === labelled[1].toUpperCase()) {
            const [, label, value] = labelled;
            const spec = value && value.length <= 45 && (IS_SPEC.test(label) || !IS_SECTION.test(label));
            if (!spec) {
                section(label);
                if (value) target.push(value);
                continue;
            }
            if (!target || inTerms) section('');
            target.push(`${label} : ${value}`);
            continue;
        }
        if (/^(SPECIAL|EXTRA|STANDARD|MAIN)\s+FEATURES?$|^TECHNICAL SPECIFICATIONS?$/i.test(line)) { section(line); continue; }
        if (!target) section('');
        target.push(line);
    }

    const text = Object.fromEntries(Object.entries(q).map(([key, value]) => [key, value.join('\n')]));
    return { ...text, gstTax, prices, sections: sections.filter((s) => s.title || s.lines.length).map((s) => ({ title: s.title, text: s.lines.join('\n') })) };
}

// The price among amounts that stand in their own column, without a name:
// the only one, the one that comes back with 18% GST, or the last one when it is the sum of the others.
function looseTotal(list) {
    const unique = [...new Set(list)];
    if (unique.length < 2) return unique[0] || 0;
    const beforeGst = unique.find((a) => unique.some((b) => Math.abs(a * 1.18 - b) < 1));
    if (beforeGst) return beforeGst;
    const last = list[list.length - 1];
    return Math.abs(list.slice(0, -1).reduce((a, b) => a + b, 0) - last) < 1 ? last : 0;
}

/**
 * -> [{ heading, companyName, partyName, mobile, address, machineDetails, details, gstTax, paymentTerms, ...,
 *       foreign, amounts }]; foreign = the prices are in dollars; amounts = every price in the text, to check the chosen one against.
 * An empty list when the text is not a quotation.
 */
export function quotationsFromText(text) {
    const lines = text.split(/\r?\n/);
    // A second heading without a customer of its own, before any terms, is one more machine of the same quotation.
    const starts = [];
    lines.forEach((line, i) => {
        if (!HEADING.test(line)) return;
        const previous = starts[starts.length - 1];
        const more = previous !== undefined && customerStart(lines, i, previous + 1) === i && !lines.slice(previous, i).some((l) => /TERMS?\s+OF\s+PAYMENT/i.test(l));
        if (!more) starts.push(i);
    });
    let from = 0;
    const parts = starts.map((start, i) => {
        const next = starts[i + 1] ?? lines.length;
        const customer = lines.slice(Math.max(from, customerStart(lines, start, from)), start);
        const end = i + 1 < starts.length ? Math.max(start + 1, customerStart(lines, next, start + 1)) : next;
        from = end;
        return { customer, body: lines.slice(start, end) };
    });

    return parts.map(({ customer, body }) => {
        // The heading runs on until an empty line or the first "LABEL:".
        const heading = [];
        let at = 0;
        while (at < body.length && tidy(body[at]) && !(at > 0 && /^[^:]{2,40}:/.test(tidy(body[at]))) && heading.join(' ').length < 400) heading.push(tidy(body[at++]));
        const full = heading.join(' ').replace(/^[\s\d.)]+/, '');
        const priced = ENDS_WITH_AMOUNT.exec(full); // "QUOTATION FOR CREASING MACHINE RS. 35,000.00"
        const title = priced ? priced[1].trim() : full;
        const { prices, sections, ...rest } = readBody(body.slice(at));
        const { discount, factory, total, named, loose } = prices;
        const name = title.replace(HEADING, '').trim();
        const short = name.split(/\s+WITH\b/i)[0].trim();
        const machineName = (short.length > 8 ? short : name).slice(0, 200) || 'Machine';
        const item = (n, amount, specifications = '') => ({ machineName: n.slice(0, 200), machineModel: '', specifications, quantity: 1, unitPrice: amount, amount });

        const inHeading = priced ? Number((priced[2] || priced[3]).replace(/[^\d.]/g, '')) : 0;
        const whole = body.join('\n');
        const foreign = /\bUSD\b|US\s*\$/i.test(whole) && !/\bRS\b/i.test(whole); // prices here are in rupees
        const price = discount[0] || factory[0] || inHeading;
        let machineDetails;
        if (foreign) machineDetails = [item(machineName, 0, named.map((n) => `${n.name} : ${n.amount.toLocaleString('en-US')}`).join('\n'))];
        else if (!price && named.length) machineDetails = named.map((n) => item(n.name, n.amount));
        else machineDetails = [item(machineName, price || looseTotal([...loose, ...total]), named.map((n) => `${n.name} : ${n.amount.toLocaleString('en-IN')}`).join('\n'))];
        return {
            heading: title,
            ...readCustomer(customer),
            ...rest,
            machineDetails,
            foreign,
            details: { heading: title, sections: sections.length ? sections : [{ title: '', text: '' }], optional: [] },
            amounts: [...new Set([...(inHeading ? [inHeading] : []), ...discount, ...factory, ...named.map((n) => n.amount), ...loose, ...total])]
        };
    });
}
