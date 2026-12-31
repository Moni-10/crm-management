import { detailedRows } from './detailedSheet';
import { cleanRows, rowsToText, totalOf } from './richText';

// The free format of a quotation: details = { free: true, label, libraryId?, body }.
// `body` holds the table rows exactly as they are printed: <tr><td>No.</td><td>Particulars</td><td>Amount</td></tr>,
// or <tr class="wide"><td colspan="3"> for a text over the whole width. The whole table is edited like a Word page.

export const isFree = (quotation) => Boolean(quotation?.details?.free);

export const FREE_STYLES = `
.dt .flow table.ft { width: 100%; border-collapse: collapse; table-layout: fixed; }
.dt .ft td { padding: 0 1mm; vertical-align: top; white-space: pre-wrap; overflow-wrap: anywhere; tab-size: 12.7mm; }
.dt .ft > tbody > tr > td:nth-child(1) { text-align: center; }
.dt .ft > tbody > tr > td:nth-child(2) { padding: 0 1.5mm 0 calc(3mm + var(--gap)); }
.dt .ft > tbody > tr > td:nth-child(3) { text-align: right; padding-right: 1.5mm; }
.dt .ft > tbody > tr > td.whole { padding-right: 7.8mm; }
.dt .ft > tbody > tr.wide > td { text-align: left; padding: 0 2mm 0 calc(3mm + var(--gap)); }
.dt .ft > tbody > tr.gap > td { line-height: 0.75; }
.dt .ft table.spec { width: 100%; border-collapse: collapse; table-layout: fixed; margin-top: -0.2mm; }
.dt .ft table.spec td { border: 0.2mm solid #555; padding: 0.3mm 1.2mm; text-align: left; }
.dt .ft img { max-width: 100%; vertical-align: middle; }
.flow[data-rich] { outline: none; }
@media screen {
    .flow[data-rich] { cursor: text; background: rgba(255, 236, 130, 0.13); }
    .flow[data-rich]:focus { background: rgba(255, 228, 90, 0.2); box-shadow: 0 0 0 2px #f0b429; }
    .flow[data-rich] ::selection { background: #1a73e8; color: #fff; }
}
`;

// The table that PAGINATE fills, one on each sheet.
export const freeTable = (columns) => {
    const widths = [columns[0], columns[1], columns[2] + columns[3]];
    return `<table class="ft"><colgroup>${widths.map((w) => `<col style="width:${w}mm">`).join('')}</colgroup><tbody class="ftb"></tbody></table>`;
};
// An amount without paise ("7,50,000", "USD 950") stands left of the line of the P. column, like on the paper.
// The class is only for showing: cleanRows() takes it off again before the text is saved.
export function freeRows(quotation) {
    const body = new DOMParser().parseFromString(`<table><tbody>${cleanRows(quotation.details.body)}</tbody></table>`, 'text/html').querySelector('tbody');
    for (const row of body.children) {
        const amount = row.children.length === 3 ? row.children[2] : null;
        const lines = amount ? amount.innerHTML.split('<br>').map((line) => line.replace(/<[^>]+>/g, '').trim()) : [];
        if (lines.some(Boolean) && lines.every((line) => line.length <= 13 && !/\.\s*\d\d$/.test(line))) amount.className = 'whole';
    }
    return body.innerHTML;
}

// One line for the list and the reports; the price is the total written on the sheet.
const itemFor = (name, amount) => ({ machineName: name, machineModel: '', specifications: '', quantity: 1, unitPrice: amount, amount });

// The quotation with new rows on its sheet.
export function withBody(quotation, body) {
    const amount = totalOf(rowsToText(body));
    const name = quotation.machineDetails?.[0]?.machineName || quotation.details.label || 'Machine';
    return { ...quotation, details: { ...quotation.details, body }, machineDetails: [itemFor(name, amount)], discount: 0, gstTax: 0, totalAmount: amount };
}

// Puts a format of the library on a quotation. The customer, number and date stay.
export function applyLibrary(quotation, entry) {
    return withBody({
        ...quotation,
        details: { free: true, label: entry.title, libraryId: entry.id },
        machineDetails: [itemFor(entry.title, 0)]
    }, cleanRows(entry.body));
}

// Turns any other quotation into the free format: the same texts and prices, but all of it can be changed like in Word.
export function toFree(quotation) {
    const page = new DOMParser().parseFromString(detailedRows({ ...quotation, details: quotation.details || { heading: '', sections: [], optional: [] } }), 'text/html');
    const gap = '<tr class="gap"><td><br></td><td><br></td><td><br></td></tr>';
    const rows = [...page.body.children].map((row, index) => {
        if (!row.classList.contains('row')) return gap;
        const [no, part, rupees, paise] = [...row.children];
        part.querySelectorAll('.pair').forEach((pair) => pair.replaceWith(...[...pair.children].flatMap((cell) => [...cell.childNodes])));
        part.querySelectorAll('.b').forEach((el) => { el.style.fontWeight = '700'; });
        part.querySelectorAll('.u').forEach((el) => { el.style.textDecoration = 'underline'; });
        const right = part.querySelector('.r');
        const style = `${row.classList.contains('b') ? 'font-weight:700;' : ''}${right ? 'text-align:right;' : ''}`;
        const money = rupees.textContent && `${rupees.innerHTML}.${paise.textContent || '00'}`;
        const spaced = index > 0 && /(^| )gap/.test(row.className) ? gap : '';
        return `${spaced}<tr><td>${no.innerHTML || '<br>'}</td><td style="${style}">${(right || part).innerHTML || '<br>'}</td><td style="${row.classList.contains('b') ? 'font-weight:700;' : ''}">${money || '<br>'}</td></tr>`;
    });
    const label = quotation.machineDetails?.[0]?.machineName || 'Own format';
    const next = withBody({ ...quotation, details: { free: true, label } }, cleanRows(rows.join('')));
    return next.totalAmount ? next : { ...next, totalAmount: quotation.totalAmount };
}
