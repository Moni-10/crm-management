import { escapeHtml, multiline, quotationTotals, splitAmount } from './sheetText';

// The detailed quotation format: heading, specifications, features, prices, bank details and terms.
// The content is a list of small rows. PAGINATE (below) fills a sheet with them and carries on
// with another sheet of the same paper when it is full.
//
// `ed(key, html, options)` marks a text as editable on the sheet (see sheetEditing.js).

const ONES = ['', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE', 'TEN', 'ELEVEN', 'TWELVE', 'THIRTEEN', 'FOURTEEN', 'FIFTEEN', 'SIXTEEN', 'SEVENTEEN', 'EIGHTEEN', 'NINETEEN'];
const TENS = ['', '', 'TWENTY', 'THIRTY', 'FORTY', 'FIFTY', 'SIXTY', 'SEVENTY', 'EIGHTY', 'NINETY'];

function numberWords(n) {
    if (n < 20) return ONES[n];
    if (n < 100) return [TENS[Math.floor(n / 10)], ONES[n % 10]].filter(Boolean).join(' ');
    const [size, name] = [[1e7, 'CRORE'], [1e5, 'LAC'], [1e3, 'THOUSAND'], [100, 'HUNDRED']].find(([s]) => n >= s);
    return [numberWords(Math.floor(n / size)), name, numberWords(n % size)].filter(Boolean).join(' ');
}

// 1450000 -> "FOURTEEN LAC FIFTY THOUSAND ONLY"
export function amountInWords(amount) {
    const total = Math.round((Number(amount) || 0) * 100);
    const paise = total % 100;
    return [numberWords(Math.floor(total / 100)), paise > 0 && `AND ${numberWords(paise)} PAISE`, 'ONLY'].filter(Boolean).join(' ');
}

const plain = (key, html) => html;

// One row of the table. amountKey makes the amount editable.
function flowRow(html, { no = '', amount = 0, amountKey, cls = '', ed = plain } = {}) {
    const { rupees, paise } = splitAmount(amount);
    const has = Number(amount) > 0;
    const money = has ? rupees : '';
    return `<div class="row ${cls}"><div class="c-no">${no}</div><div class="c-part">${html}</div><div class="c-rs">${amountKey ? ed(amountKey, money, { hint: 'Price' }) : money}</div><div class="c-p">${has ? paise : ''}</div></div>`;
}

// Text as one row per line. "LABEL : value" lines get their values lined up; "1. ..." lines hang.
function textRows(key, text, ed) {
    const lines = String(text || '').trim().split(/\r?\n/);
    const pairs = lines.map((line) => /^([^:]{1,32}?)\s*:-?\s*(\S.*)$/.exec(line.trim()));
    const aligned = pairs.every(Boolean);
    const width = aligned ? Math.max(...pairs.map((p) => p[1].length)) * 0.72 + 1 : 0;
    return lines.map((line, index) => {
        const options = { line: index, multi: true };
        const pair = (first, second, size) => flowRow(ed(key, `<span style="width:${size}em">${escapeHtml(first)} </span><span>${escapeHtml(second)}</span>`, { ...options, cls: 'pair' }));
        if (aligned) return pair(pairs[index][1], `: ${pairs[index][2]}`, width.toFixed(1));
        const numbered = /^\s*(\w{1,2}[.)])\s+(.*)$/.exec(line);
        if (numbered) return pair(numbered[1], numbered[2], 1.7);
        return flowRow(ed(key, escapeHtml(line.trim()) || '&nbsp;', options));
    });
}

export function detailedRows(data, ed = plain) {
    const { heading = '', sections = [], optional = [] } = data.details;
    const items = data.machineDetails || [];
    const t = quotationTotals(data);
    const rows = [];
    const title = (html) => flowRow(`<span class="b u">${html}:</span>`, { cls: 'gap keep' });
    if (heading.trim()) rows.push(flowRow(`<span class="b">${ed('details.heading', multiline(heading.trim()), { multi: true })}</span>`, { cls: 'first' }));

    sections.forEach((section, index) => {
        const name = String(section.title || '').trim();
        const text = String(section.text || '').trim();
        if (!name && !text) return;
        rows.push(name ? title(ed(`details.sections.${index}.title`, escapeHtml(name.replace(/\s*:-?$/, '')))) : '<div class="space"></div>');
        if (text) rows.push(...textRows(`details.sections.${index}.text`, text, ed));
    });

    const right = (label, amount, options = {}) => flowRow(`<div class="r">${label}</div>`, { ...options, amount, ed, cls: `b ${options.cls || ''}` });
    // One plain machine: the heading already names it, so only its price is printed.
    const single = Boolean(heading.trim()) && items.length === 1 && !items[0].specifications && (Number(items[0].quantity) || 1) === 1;
    if (single) {
        rows.push(right('EX-FACTORY PRICE : RS.', items[0].amount, { amountKey: 'machineDetails.0.amount', cls: 'gap' }));
    } else {
        items.forEach((item, index) => {
            const key = `machineDetails.${index}`;
            const qty = Number(item.quantity) || 0;
            const name = [
                item.machineName && ed(`${key}.machineName`, escapeHtml(item.machineName)),
                item.machineModel && `Model: ${ed(`${key}.machineModel`, escapeHtml(item.machineModel))}`
            ].filter(Boolean).join(' - ');
            rows.push(flowRow(`<span class="b">${name}</span>`, { amount: item.amount, amountKey: `${key}.amount`, ed, cls: index === 0 ? 'gap b' : 'gap-s b' }));
            if (String(item.specifications || '').trim()) {
                rows.push(...String(item.specifications).trim().split(/\r?\n/).map((line, i) => flowRow(ed(`${key}.specifications`, escapeHtml(line) || '&nbsp;', { line: i, multi: true }))));
            }
            if (qty > 1) rows.push(flowRow(`Qty: ${ed(`${key}.quantity`, qty)} Nos. @ Rs. ${ed(`${key}.unitPrice`, (Number(item.unitPrice) || 0).toLocaleString('en-IN'))}/- each`));
        });
        if (items.length > 1 && (t.discount > 0 || t.gstPercent > 0)) rows.push(right('SUB TOTAL', t.subtotal, { cls: 'gap keep' }));
    }
    if (t.discount > 0) rows.push(right('LESS: DISCOUNT', t.discount, { cls: 'keep' }));
    if (t.gstPercent > 0) rows.push(right(`GST @ ${t.gstPercent}%`, t.gst, { cls: 'keep' }));
    if (!single || t.discount > 0 || t.gstPercent > 0) rows.push(right('TOTAL', t.grand, { cls: 'keep' }));
    if (t.grand > 0) rows.push(flowRow(`(RS. ${amountInWords(t.grand)})`));

    const extras = optional.map((o, index) => ({ ...o, index })).filter((o) => String(o.name || '').trim());
    if (extras.length) {
        rows.push(title('OPTIONAL'), ...extras.map((o) => flowRow(ed(`details.optional.${o.index}.name`, escapeHtml(o.name)), { amount: o.amount, amountKey: `details.optional.${o.index}.amount`, ed })));
    }

    if (String(data.bankDetails || '').trim()) rows.push(title('BANK DETAILS'), ...textRows('bankDetails', data.bankDetails, ed));
    [['TERMS OF PAYMENTS', 'paymentTerms'], ['DELIVERY', 'deliveryTerms'], ['INSTALLATION', 'installationTerms'], ['WARRANTY', 'warranty'], ['NOTE', 'notes']]
        .filter(([, key]) => String(data[key] || '').trim())
        .forEach(([label, key], index) => rows.push(flowRow(`<span class="b">${label}:</span> ${ed(key, multiline(data[key].trim()), { multi: true })}`, { cls: index === 0 ? 'gap' : 'gap-s' })));
    return rows.join('');
}

// Runs inside the sheet: moves the rows from the template into .flow, sheet by sheet.
// With data-one-page on the body the text and gaps shrink (down to MIN_ONE_PAGE) until everything fits
// on one sheet. Otherwise, or when even that does not fit, the text keeps its size and takes more sheets;
// slightly smaller text (at most 1pt) is used when that saves a whole sheet of paper.
const MIN_ONE_PAGE = 7;
export const PAGINATE = `
(function () {
    var rows = Array.prototype.slice.call(document.getElementById('rows').content.children);
    var first = document.querySelector('.sheet');
    var blank = first.cloneNode(true);
    // The free format has its rows in a table (.ftb), the detailed format directly in .flow.
    function into(flow) { return flow.querySelector('.ftb') || flow; }
    var size = parseFloat(blank.querySelector('.dt').style.getPropertyValue('--fs'));

    function newSheet(fontSize) {
        var sheet = blank.cloneNode(true);
        sheet.querySelector('.flow').style.setProperty('--fs', fontSize + 'pt');
        return sheet;
    }
    // A paragraph that does not fit is split: the lines that fit stay at the bottom of this sheet and the
    // rest goes on the next one, so no empty space is left. Both pieces are the same row, clipped
    // (the second one shifted up), so an editable text stays whole in each piece.
    function split(row, flow) {
        var part = row.querySelector('.c-part');
        if (!part) return null;
        var lh = parseFloat(getComputedStyle(part).lineHeight) || parseFloat(getComputedStyle(part).fontSize) * 1.2;
        var shown = parseFloat(row.getAttribute('data-shown') || '0'); // height already printed on earlier sheets
        var box = part.getBoundingClientRect();
        var total = Math.round((box.height - shown) / lh);
        var fit = Math.floor((flow.getBoundingClientRect().bottom - (box.top + shown) + 0.5) / lh);
        if (total < 2 || fit < 1 || fit >= total) return null;
        var rest = row.cloneNode(true);
        row.style.height = fit * lh + 'px';
        row.style.overflow = 'hidden';
        rest.className = 'row';
        rest.style.marginTop = '0';
        rest.style.height = (total - fit) * lh + 'px';
        rest.style.overflow = 'hidden';
        rest.setAttribute('data-shown', shown + fit * lh);
        rest.querySelector('.c-part').style.marginTop = -(shown + fit * lh) + 'px';
        ['.c-no', '.c-rs', '.c-p'].forEach(function (s) { var c = rest.querySelector(s); if (c) c.innerHTML = ''; });
        return rest;
    }
    // A row of the free format that is taller than a sheet gets smaller text, so that nothing is cut off.
    function shrink(flow, fontSize) {
        for (var small = fontSize; small > 5 && flow.scrollHeight > flow.clientHeight + 1; small -= 0.25) flow.style.setProperty('--fs', small + 'pt');
    }
    function layout(fontSize) {
        document.querySelectorAll('.sheet').forEach(function (s, i) { if (i) s.remove(); });
        var sheet = newSheet(fontSize);
        document.querySelector('.sheet').replaceWith(sheet);
        var flow = sheet.querySelector('.flow');
        var count = 1;
        var queue = rows.map(function (r) { return r.cloneNode(true); });
        while (queue.length) {
            var row = queue.shift();
            into(flow).appendChild(row);
            if (flow.scrollHeight <= flow.clientHeight + 1) continue;
            var rest = split(row, flow);
            if (rest) {
                sheet.querySelector('.contd').textContent = 'Contd. on next page';
                var cont = newSheet(fontSize);
                sheet.after(cont);
                sheet = cont;
                count += 1;
                flow = sheet.querySelector('.flow');
                queue.unshift(rest);
                continue;
            }
            if (into(flow).children.length === 1) { // alone on the sheet and cannot be split
                if (into(flow) !== flow) shrink(flow, fontSize);
                continue;
            }
            // Full: carry on on a new sheet, together with titles that would be left alone at the bottom.
            var move = [row];
            var before = row.previousElementSibling;
            while (before && before !== into(flow).firstElementChild && before.classList.contains('keep')) {
                move.unshift(before);
                before = before.previousElementSibling;
            }
            sheet.querySelector('.contd').textContent = 'Contd. on next page';
            var next = newSheet(fontSize);
            sheet.after(next);
            sheet = next;
            count += 1;
            flow = sheet.querySelector('.flow');
            move.forEach(function (r) { into(flow).appendChild(r); });
            if (into(flow) !== flow && move.length === 1) shrink(flow, fontSize);
        }
        return count;
    }

    function run() {
    var normal = layout(size);
    if (normal === 1) return;
    document.body.classList.remove('tight');
    if (document.body.hasAttribute('data-one-page')) {
        document.body.classList.add('tight');
        for (var small = size; small >= ${MIN_ONE_PAGE}; small -= 0.25) {
            if (layout(small) === 1) return;
        }
        document.body.classList.remove('tight');
    }
    if (layout(size - 0.5) < normal || layout(size - 1) < normal) return;
    layout(size);
    }
    run();
    // The height of a picture is known only after it is loaded: then the sheets are filled again.
    var pictures = document.querySelectorAll('.ftb img');
    if (pictures.length) window.addEventListener('load', function () {
        var shape = {};
        pictures.forEach(function (p) { if (p.naturalWidth) shape[p.getAttribute('src')] = p.naturalWidth + ' / ' + p.naturalHeight; });
        rows.forEach(function (r) { r.querySelectorAll('img').forEach(function (p) { p.style.aspectRatio = shape[p.getAttribute('src')] || ''; }); });
        document.body.classList.remove('tight');
        run();
    });
})();`;

export const DETAILED_STYLES = `
.sheet + .sheet { break-before: page; }
.dt .flow { overflow: hidden; font-size: var(--fs); }
.dt .flow .c-part { overflow-wrap: anywhere; text-align: justify; }
.dt .flow .space { height: 3mm; }
.dt .flow .gap { margin-top: 3.4mm; }
.dt .flow .gap-s { margin-top: 1.2mm; }
.dt .flow > :first-child { margin-top: 0; }
.dt .flow > .first:first-child { margin-top: 4mm; }
.tight .dt .flow { line-height: 1.14; }
.tight .dt .flow .gap { margin-top: 0.5em; }
.tight .dt .flow .gap-s { margin-top: 0.2em; }
.tight .dt .flow .space { height: 0.5em; }
.tight .dt .flow > .first:first-child { margin-top: 1.5mm; }
.dt .pair { display: flex; }
.dt .pair > :first-child { flex: none; }
.dt .u { text-decoration: underline; }
.dt .contd { text-align: right; font-size: calc(var(--fs) - 1.5pt); font-style: italic; }
@media screen { .sheet + .sheet { margin-top: 16px; } }
@media print { .dt .contd { display: none; } }
`;
