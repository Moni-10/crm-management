import { DEFAULT_COMPANY } from '../../config/company';
import { detailedRows, DETAILED_STYLES, PAGINATE } from './detailedSheet';
import { FREE_STYLES, freeRows, freeTable, isFree } from './freeSheet';
import { EDIT_STYLES, editable as editableText, readOnly } from './sheetEditing';
import { escapeHtml, multiline, quotationTotals, splitAmount } from './sheetText';
import { watermarkCss } from './watermark';

export { quotationTotals };

// Builds the A4 quotation sheet as a standalone HTML document.
//
// The sheet has two layers:
//   .lh  - the pre-printed letterhead (company header, boxes, table frame, footer)
//   .dt  - the data we fill in (customer, ref/date, items, totals)
// On screen both are visible so the preview looks like the real paper. When printing on
// pre-printed paper the .lh layer is hidden (body.data-only), so only the data is printed
// and lands in the blank spaces of the paper already in the printer.
//
// All positions are millimetres from the top-left corner of the A4 page, measured from the
// MMW quotation paper. The data layer can be nudged with the calibration offsets.

// Where the data goes on each company's paper (mm). Measured from the printed paper, so change
// them only against a real print. Companies without their own entry use the MMW paper.
//   customer - the customer's details, inside their box; ref / date - on the "Our Ref ... Dated ..." line
//   table    - left edge, first item line, bottom of the TOTAL row, and the widths of the
//              No. | Particulars | Rs. | P. columns; gap - extra space before the particulars
//   middle - the middle of the printed table, where the watermark goes
//   flowBottom - where the detailed format must stop (above the printed NOTE)
// The same paper comes out up to 2 mm to the side or lower from one print to the next, so the
// texts stay well clear of the lines (see .c-part).
const MMW_LAYOUT = {
    customer: { left: 19, top: 58.5, width: 77, height: 31 },
    ref: { left: 124, top: 68.3 },
    date: { left: 172, top: 68.3 },
    table: { left: 14, top: 117, bottom: 244, columns: [13, 130, 30, 7], flowBottom: 247 },
    middle: { x: 104, y: 182 }
};
const AZAD_DOWN = 10;
// On the paper of Mohindra Mechanical Works the "Our Ref" lines are lower than on the general MMW paper.
const WORKS_REF = 81.3; // top of the "Our Ref" line; "Your Ref" is 6.8 mm below it
const LAYOUTS = {
    // Mohindra Mechanical Works (company id 1): measured from a photo of a real print. The printer puts the
    // text up to 4 mm to the right on the paper, so everything stands where it is right with and without that.
    1: {
        customer: { left: 16, top: 60, width: 78, height: 30 },
        ref: { left: 122, top: 80.6 },
        date: { left: 171.5, top: 80.6 },
        table: { left: 12, top: 117, bottom: 244, columns: [12, 132, 31, 7], gap: 2.5, flowBottom: 247 },
        middle: { x: 104, y: 182 }
    },
    // Roto 'N' Print Pack Industries (company id 3), between two measured prints
    3: {
        customer: { left: 19, top: 64, width: 78, height: 28 },
        ref: { left: 121, top: 77.8 },
        date: { left: 177, top: 77.8 },
        table: { left: 12.5, top: 118, bottom: 244, columns: [17, 131, 31, 7], flowBottom: 235 },
        middle: { x: 105.5, y: 176.5 }
    },
    // Azad Paper Industries (company id 4): the MMW table, AZAD_DOWN lower. Measured from a photo.
    4: {
        customer: { left: 19, top: 58.5 + AZAD_DOWN, width: 77, height: 31 },
        ref: { left: 120, top: 68 + AZAD_DOWN },
        date: { left: 170, top: 68 + AZAD_DOWN },
        table: { ...MMW_LAYOUT.table, top: 117 + AZAD_DOWN, bottom: 244 + AZAD_DOWN, flowBottom: 247 + AZAD_DOWN },
        middle: { x: 104, y: 182 + AZAD_DOWN }
    }
};

// version 2: the text became Calibri 11 pt; a text size saved before that is not used any more
// tilt: for a printer that pulls the paper in at a slant: how much higher (mm) the right edge of the text is printed
// onePage: the detailed format is made to fit on one sheet of paper (see PAGINATE)
export const DEFAULT_CALIBRATION = { offsetX: 0, offsetY: 0, tilt: 0, fontSize: 11, onePage: true, version: 2 };

const CALIBRATION_KEY = 'quotationPrintCalibration';

export function loadCalibration() {
    try {
        const saved = JSON.parse(localStorage.getItem(CALIBRATION_KEY));
        const next = { ...DEFAULT_CALIBRATION, ...saved };
        return saved?.version === 2 ? next : { ...next, fontSize: DEFAULT_CALIBRATION.fontSize };
    } catch {
        return { ...DEFAULT_CALIBRATION };
    }
}

export function saveCalibration(calibration) {
    try {
        localStorage.setItem(CALIBRATION_KEY, JSON.stringify(calibration));
    } catch {
        // storage unavailable (private mode): calibration just won't persist
    }
}

const formatDate = (value) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value || '');
    return match ? `${match[3]}-${match[2]}-${match[1]}` : escapeHtml(value || '');
};

// Rough line count, used to shrink the text when a quotation has many items.
const estimateLines = (items, data) => {
    const wrap = (text, perLine) => Math.max(1, Math.ceil(String(text || '').length / perLine));
    let lines = 0;
    for (const item of items) {
        lines += 2; // name/model line + qty line
        if (item.specifications) lines += wrap(item.specifications, 62);
        lines += 0.6; // gap
    }
    for (const text of [data.paymentTerms, data.deliveryTerms, data.notes]) {
        if (text) lines += wrap(text, 62) + 0.3;
    }
    return lines;
};

const ITEM_AREA_LINES = 22;

function itemRows(items, ed) {
    return items.map((item, index) => {
        const { rupees, paise } = splitAmount(item.amount);
        const qty = Number(item.quantity) || 0;
        const rate = Number(item.unitPrice) || 0;
        const key = `machineDetails.${index}`;
        const title = [
            item.machineName && ed(`${key}.machineName`, escapeHtml(item.machineName)),
            item.machineModel && `Model: ${ed(`${key}.machineModel`, escapeHtml(item.machineModel))}`
        ].filter(Boolean).join(' - ');
        return `
        <div class="row item">
            <div class="c-no">${index + 1}</div>
            <div class="c-part">
                <div class="b">${title}</div>
                ${item.specifications ? `<div>${ed(`${key}.specifications`, multiline(item.specifications), { multi: true })}</div>` : ''}
                <div>Qty: ${ed(`${key}.quantity`, qty)} Nos. @ Rs. ${ed(`${key}.unitPrice`, rate.toLocaleString('en-IN'))}/- each</div>
            </div>
            <div class="c-rs">${ed(`${key}.amount`, rupees)}</div>
            <div class="c-p">${paise}</div>
        </div>`;
    }).join('');
}

function termsRows(data, ed) {
    const lines = [
        data.paymentTerms && `<div><span class="b">Payment:</span> ${ed('paymentTerms', multiline(data.paymentTerms), { multi: true })}</div>`,
        data.deliveryTerms && `<div><span class="b">Delivery:</span> ${ed('deliveryTerms', multiline(data.deliveryTerms), { multi: true })}</div>`,
        data.notes && `<div><span class="b">Note:</span> ${ed('notes', multiline(data.notes), { multi: true })}</div>`
    ].filter(Boolean);
    if (lines.length === 0) return '';
    return `<div class="row terms"><div class="c-no"></div><div class="c-part">${lines.join('')}</div><div></div><div></div></div>`;
}

const totalsRowCount = (t) => 1 + (t.discount > 0 || t.gstPercent > 0 ? 1 : 0) + (t.discount > 0 ? 1 : 0) + (t.gstPercent > 0 ? 1 : 0);

function totalsRows(data) {
    const t = quotationTotals(data);
    const line = (label, amount, cls = '') => {
        const { rupees, paise } = splitAmount(amount);
        return `<div class="row ${cls}"><div></div><div class="c-part r">${label}</div><div class="c-rs">${rupees}</div><div class="c-p">${paise}</div></div>`;
    };
    const rows = [];
    if (t.discount > 0 || t.gstPercent > 0) rows.push(line('Sub Total', t.subtotal));
    if (t.discount > 0) rows.push(line('Less: Discount', t.discount));
    if (t.gstPercent > 0) rows.push(line(`GST @ ${t.gstPercent}%`, t.gst));
    rows.push(line('TOTAL', t.grand, 'total'));
    return rows.join('');
}

const STYLES = `
@page { size: A4; margin: 0; }
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { background: #e9ecf1; }
body { font-family: Arial, Helvetica, sans-serif; color: #000; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.sheet { position: relative; width: 210mm; height: 297mm; overflow: hidden; background: #fff; }
.abs { position: absolute; }
.b { font-weight: 700; }
.r { text-align: right; }

/* ---------- pre-printed letterhead ---------- */
.lh { color: #111; font-size: 8pt; line-height: 1.35; }
.lh .red { color: #d6232a; }
.lh .serif { font-family: 'Times New Roman', Times, serif; }
.lh .title { left: 0; right: 0; top: 30mm; text-align: center; font-size: 25pt; font-weight: 700; letter-spacing: 0.3mm; }
.lh .dots { flex: 1; border-bottom: 1px dotted #000; margin: 0 1mm 1mm; }
.lh .refline { left: 109mm; width: 90mm; display: flex; align-items: flex-end; font-weight: 700; }
.lh .frame { left: 14mm; top: 106mm; width: 180mm; height: 152mm; border: 0.35mm solid #000; }
.lh .vline { top: 106mm; height: 152mm; border-left: 0.35mm solid #000; }
.lh .hline { left: 14mm; top: 115mm; width: 180mm; border-top: 0.35mm solid #000; }

/* ---------- data we print ---------- */
.dt { font-family: Calibri, Carlito, Arial, sans-serif; font-size: var(--fs); line-height: 1.2; transform: translate(var(--ox), var(--oy)); transform-origin: 105mm 148.5mm; }
.dt .row { display: grid; grid-template-columns: var(--cols); }
.dt .c-no { text-align: center; }
.dt .c-part { padding: 0 4mm 0 calc(9mm + var(--gap)); }
.dt .c-rs { text-align: right; padding-right: 3mm; }
/* The paise stand on the same line as the rupees, and are small enough to stay between the two lines of their
   column when the paper goes in up to 2 mm to the side. */
.dt .c-rs, .dt .c-p { align-self: first baseline; }
.dt .c-p { text-align: center; font-size: calc(var(--fs) - 2.5pt); }
.dt .item, .dt .terms { margin-bottom: 1.6mm; }
.dt .terms { font-size: calc(var(--fs) - 1pt); }
.dt .total { font-weight: 700; font-size: calc(var(--fs) + 1pt); }

@media screen {
    .dt { color: #0a2a8a; }
    body { padding: 0; }
    body.preview-print .lh { display: none; }
    body.preview-print .dt { transform: translate(var(--ox), var(--oy)) rotate(var(--tilt)); }
}
@media print {
    html, body { background: #fff; }
    body.data-only .lh { display: none; }
    body.data-only .dt { transform: translate(var(--ox), var(--oy)) rotate(var(--tilt)); }
    .dt { color: #000; }
}
`;

// Letterhead pieces built from the saved company details (Settings > Company).
const idLines = (c) => [c.gstin && `GSTIN: ${escapeHtml(c.gstin)}`, c.iec && `IEC.NO.: ${escapeHtml(c.iec)}`].filter(Boolean).join('<br>');
const titleSize = (name) => (name.length > 26 ? Math.max(14, (25 * 26) / name.length).toFixed(1) : 25);
const taglineHtml = (tagline) => {
    const [first = '', ...rest] = String(tagline || '').split(/\r?\n/).filter(Boolean);
    return [first && `<i>${escapeHtml(first)}</i>`, ...rest.map(escapeHtml)].filter(Boolean).join('<br>');
};
const officeBlock = (c) => [
    'Office Cum Works :',
    ...String(c.address || '').split(/\r?\n/).filter(Boolean).map(escapeHtml),
    c.email && `Email : ${escapeHtml(c.email)}`,
    c.website && `Website : ${escapeHtml(c.website)}`
].filter(Boolean).join('<br>');
// The logo is placed exactly as uploaded (only limited in size to fit the slot); otherwise the short name.
const brandSlot = (c) => c.logo
    ? `<img src="${c.logo}" alt="" style="display:block; margin:0 auto 1mm; max-height:11mm; max-width:50mm; width:auto; height:auto">`
    : `<div class="red b serif" style="font-size:17pt; line-height:1; letter-spacing:-0.2mm">${escapeHtml(c.shortName)}</div>`;

// Roto 'N' Print Pack Industries: their "Proforma invoice" paper.
const rotoLetterhead = (c) => {
    const [first = '', ...rest] = String(c.tagline || '').split(/\r?\n/).filter(Boolean);
    const brand = c.logo
        ? `<img src="${c.logo}" alt="" style="display:block; max-height:14mm; max-width:26mm">`
        : `<div class="b" style="width:26mm; height:14mm; border-radius:50%; background:#d6232a; color:#fff; font-size:13pt; line-height:14mm; text-align:center">${escapeHtml(c.shortName)}</div>`;
    return `
<div class="lh">
    <div class="abs b" style="left:14mm; top:13mm; font-size:8.5pt">${idLines(c)}</div>
    <div class="abs b" style="left:60mm; width:90mm; top:11.5mm; text-align:center; font-size:16pt; text-decoration:underline">QUOTATION</div>
    <div class="abs b" style="right:12mm; top:12mm; text-align:right; font-size:8.5pt; line-height:1.4">${multiline(c.phones)}</div>
    <div class="abs" style="left:12mm; top:22.5mm">${brand}</div>
    <div class="abs red serif b" style="left:41mm; top:24.5mm; font-size:20pt; line-height:1.2; white-space:nowrap">${escapeHtml(c.name.toUpperCase())}</div>
    <div class="abs serif b" style="left:14mm; right:14mm; top:34.5mm; text-align:center; font-size:12pt"><i>${escapeHtml(first)}</i></div>
    <div class="abs red serif b" style="left:14mm; right:14mm; top:41mm; text-align:center; font-size:12pt">${rest.map(escapeHtml).join('<br>')}</div>
    <div class="abs" style="left:12mm; width:185mm; top:48.3mm; border-top:0.35mm solid #000"></div>
    <div class="abs b" style="left:12mm; right:12mm; top:50.5mm; text-align:center; font-size:10.5pt">${escapeHtml(String(c.address || '').replace(/\s*\r?\n\s*/g, ' '))}</div>

    <div class="abs" style="left:13.5mm; top:61mm; width:87.5mm; height:32mm; border:0.35mm solid #000"></div>
    <div class="abs b" style="left:104mm; top:59.5mm; font-size:10pt">${c.email ? `E-mail : ${escapeHtml(c.email)}` : ''}</div>
    <div class="abs b" style="left:104mm; top:66.8mm; font-size:10pt">${c.website ? `Website : ${escapeHtml(c.website)}` : ''}</div>
    <div class="abs refline" style="left:104mm; width:94mm; top:78.4mm; font-size:9.5pt"><span>Our Ref</span><span class="dots" style="flex:0 0 43mm"></span><span>Dated</span><span class="dots"></span></div>
    <div class="abs refline" style="left:104mm; width:94mm; top:88mm; font-size:9.5pt"><span>Your Ref</span><span class="dots" style="flex:0 0 41.5mm"></span><span>Dated</span><span class="dots"></span></div>

    <div class="abs b" style="left:13mm; top:94mm; width:186mm; font-size:8.8pt; line-height:1.3">Dear Sir/s,<div style="text-indent:16mm">In compliance with your above referred enquiry, we have pleasure in quoting the following prices which we trust will enable you to favour us with your valued order:</div></div>

    <div class="abs" style="left:12.5mm; top:106.3mm; width:186mm; height:140.4mm; border:0.35mm solid #000"></div>
    <div class="abs" style="left:12.5mm; top:114.6mm; width:186mm; border-top:0.35mm solid #000"></div>
    <div class="abs" style="left:29.5mm; top:106.3mm; height:140.4mm; border-left:0.35mm solid #000"></div>
    <div class="abs" style="left:160.5mm; top:106.3mm; height:140.4mm; border-left:0.35mm solid #000"></div>
    <div class="abs" style="left:191.5mm; top:114.6mm; height:132.1mm; border-left:0.35mm solid #000"></div>
    <div class="abs b" style="left:12.5mm; width:17mm; top:108.2mm; text-align:center; font-size:9pt">ITEM</div>
    <div class="abs b" style="left:29.5mm; width:131mm; top:108.2mm; text-align:center; font-size:9pt; letter-spacing:1.2mm">PARTICULARS</div>
    <div class="abs b" style="left:160.5mm; width:38mm; top:106.8mm; text-align:center; font-size:8.5pt; letter-spacing:0.4mm">AMOUNT</div>
    <div class="abs b" style="left:165mm; top:110.4mm; font-size:8.5pt">Rs.</div>
    <div class="abs b" style="left:193.5mm; top:110.4mm; font-size:8.5pt">P.</div>

    <div class="abs b" style="left:38mm; width:105mm; top:237.2mm; font-size:8.5pt; line-height:1.35"><i>NOTE :</i> GST, Loading, Insurance, Packing Transportation<br><span style="margin-left:12.5mm">Installation Charges will be extra.</span></div>
    <div class="abs b" style="left:12.5mm; top:247.5mm; font-size:8.5pt">For Terms &amp; General Conditions of Sales please see overleaf.</div>
    <div class="abs red b serif" style="right:11.5mm; top:248mm; font-size:9pt">For ${escapeHtml(c.name.toUpperCase())}</div>
    <div class="abs" style="right:32mm; top:256.5mm; font-size:9.5pt"><i>Manager/Prop.</i></div>
</div>`;
};

const mmwLetterhead = (company) => `
<div class="lh">
    <div class="abs b" style="left:11mm; top:15mm; font-size:7.5pt; line-height:1.5">${idLines(company)}</div>
    <div class="abs" style="left:80mm; width:52mm; top:12mm; text-align:center">
        ${brandSlot(company)}
        <div class="b" style="font-size:12pt; text-decoration:underline; letter-spacing:0.15mm">QUOTATION</div>
    </div>
    <div class="abs b" style="right:8mm; top:12mm; text-align:right; font-size:7.5pt; line-height:1.5">${multiline(company.phones)}</div>

    <div class="abs title red serif" style="font-size:${titleSize(company.name)}pt">${escapeHtml(company.name.toUpperCase())}</div>

    <div class="abs red b" style="left:11mm; bottom:243.6mm; font-size:7.5pt; line-height:1.4">${taglineHtml(company.tagline)}</div>
    <div class="abs b" style="left:${company.id === 1 ? 111 : 113}mm; bottom:${company.id === 1 ? 221.3 : 230.5}mm; font-size:${company.id === 1 ? 8 : 6.8}pt; line-height:1.3">${officeBlock(company)}</div>

    ${mmwForm(company)}
</div>`;

// Azad Paper Industries: their "Proforma invoice" paper.
const azadLetterhead = (c) => {
    const [first = '', ...rest] = String(c.tagline || '').split(/\r?\n/).filter(Boolean);
    const brand = c.logo
        ? `<img src="${c.logo}" alt="" style="display:block; max-height:18mm; max-width:24mm">`
        : `<div class="b" style="width:18mm; height:18mm; border-radius:50%; border:1mm double #111; font-size:15pt; line-height:15.5mm; text-align:center">${escapeHtml(c.shortName)}</div>`;
    return `
<div class="lh">
    <div class="abs b" style="left:10mm; top:20mm; font-size:9pt; line-height:1.4">${idLines(c)}</div>
    <div class="abs b" style="left:60mm; width:90mm; top:19mm; text-align:center; font-size:13pt; text-decoration:underline">PROFORMA INVOICE</div>
    <div class="abs b" style="right:16mm; top:14mm; text-align:right; font-size:8.5pt; line-height:1.35">${multiline(c.phones)}</div>
    <div class="abs" style="left:13mm; top:33mm">${brand}</div>
    <div class="abs red b" style="left:0; right:0; top:26.5mm; text-align:center; font-family:'Monotype Corsiva','Lucida Calligraphy',cursive; font-size:34pt; line-height:1.2; white-space:nowrap"><i>${escapeHtml(c.name)}</i></div>
    <div class="abs b" style="left:0; right:0; top:43.5mm; text-align:center; font-size:10.5pt">${escapeHtml(first)}</div>
    <div class="abs red b" style="left:0; right:0; top:50mm; text-align:center; font-size:11pt">${rest.map(escapeHtml).join('<br>')}</div>
    <div class="abs" style="left:12mm; width:184mm; top:57mm; border-top:0.35mm solid #000"></div>
    <div class="abs b" style="left:0; right:0; top:58.5mm; text-align:center; font-size:9.5pt">${escapeHtml(String(c.address || '').replace(/\s*\r?\n\s*/g, ' '))}</div>
    <div class="abs b" style="left:103mm; top:65.5mm; font-size:8.5pt; line-height:1.4">${[c.email && `E-mail : ${escapeHtml(c.email)}`, c.website && `Website : ${escapeHtml(c.website)}`].filter(Boolean).join('<br>')}</div>
    <div class="abs" style="left:0; top:${AZAD_DOWN}mm; width:210mm; height:270mm">${mmwForm(c)}</div>
</div>`;
};

const refAt = (company, line) => (company.id === 1 ? `left:107mm; top:${WORKS_REF + line * 6.8}mm` : `top:${line ? 83 : 68.5}mm`);

// The form on the MMW paper: customer box, "Our Ref" lines, table and signature.
const mmwForm = (company) => `
    <div class="abs" style="left:12.5mm; top:55.5mm; width:85.5mm; height:35mm; border:0.35mm solid #000"></div>

    <div class="abs refline" style="${refAt(company, 0)}"><span>Our Ref</span><span class="dots"></span><span>Dated</span><span class="dots"></span></div>
    <div class="abs refline" style="${refAt(company, 1)}"><span>Your Ref</span><span class="dots"></span><span>Dated</span><span class="dots"></span></div>

    <div class="abs" style="left:10mm; top:92mm; width:190mm; font-size:7.5pt; line-height:1.2"><b>Dear Sir/s,</b><div style="text-indent:15mm">In compliance with your above referred enquiry, we have pleasure in quoting the following prices which we trust will enable you to favour us with your valued order:</div></div>

    <div class="abs frame"></div>
    <div class="abs hline"></div>
    <div class="abs vline" style="left:27mm"></div>
    <div class="abs vline" style="left:157mm"></div>
    <div class="abs vline" style="left:187mm"></div>
    <div class="abs b" style="left:14mm; width:13mm; top:109.5mm; text-align:center; font-size:8pt">No.</div>
    <div class="abs b" style="left:27mm; width:130mm; top:109.5mm; text-align:center; font-size:8pt; letter-spacing:0.9mm">PARTICULARS</div>
    <div class="abs b" style="left:157mm; width:37mm; top:107mm; text-align:center; font-size:7.5pt">AMOUNT</div>
    <div class="abs b" style="left:158mm; top:111.3mm; font-size:7.5pt">Rs.</div>
    <div class="abs b" style="left:188mm; top:111.3mm; font-size:7.5pt">P.</div>

    <div class="abs" style="left:30mm; width:118mm; top:249mm; font-size:8.5pt; line-height:1.35"><b>NOTE :</b> GST, Loading, Insurance, Packing, Transportation,<br><span style="margin-left:12mm">Installation Charges will be extra.</span></div>

    <div class="abs" style="left:11mm; top:260.5mm; font-size:7.5pt">For Terms &amp; General Conditions of Sales please see overleaf.</div>
    <div class="abs red b serif" style="left:136mm; top:260mm; font-size:10pt"><i>for</i> ${escapeHtml(company.name.toUpperCase())}</div>
    <div class="abs b" style="left:174mm; top:275mm; font-size:8.5pt"><i>Manager / Prop.</i></div>`;

const LETTERHEADS = { 3: rotoLetterhead, 4: azadLetterhead };
const letterhead = (company) => (LETTERHEADS[company.id] || mmwLetterhead)(company);

/**
 * Full HTML document for one quotation.
 *   data        - quotation object (same shape the form/API uses)
 *   calibration - { offsetX, offsetY, tilt, fontSize, onePage } nudges the data layer for your printer
 *   editable - the texts can be changed on the sheet (see sheetEditing.js)
 *   printOnlyPreview - on screen, hide the letterhead too (shows exactly what will print)
 */
export function buildSheetHtml(data, calibration = DEFAULT_CALIBRATION, { printOnlyPreview = false, company = DEFAULT_COMPANY, editable = false } = {}) {
    const ed = editable ? editableText : readOnly;
    const { details } = data;
    const items = data.machineDetails || [];
    const { customer, ref, date, table, middle } = LAYOUTS[company.id] || MMW_LAYOUT;
    const tableWidth = table.columns.reduce((sum, w) => sum + w, 0);
    const totalsTop = table.bottom - totalsRowCount(quotationTotals(data)) * 5.2;
    const fits = ITEM_AREA_LINES / Math.max(estimateLines(items, data), 1);
    const fontSize = Math.max(6.5, Math.min(calibration.fontSize, details ? calibration.fontSize : calibration.fontSize * fits));

    // One text, so that all of it can be selected, copied or removed at once; read back by customerFrom() in sheetEditing.js.
    const customerLines = ed('customer', [
        data.companyName && `<div class="b">M/s. ${escapeHtml(data.companyName)}</div>`,
        data.partyName && `<div>Kind Attn: ${escapeHtml(data.partyName)}</div>`,
        data.address && `<div>${multiline(data.address)}</div>`,
        data.mobile && `<div>Mob: ${escapeHtml(data.mobile)}</div>`
    ].filter(Boolean).join(''), { multi: true, cls: 'box', hint: 'Customer name, address and mobile' });

    return `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<title>Quotation ${escapeHtml(data.quotationNumber || '')}</title>
<style>${STYLES}${watermarkCss('.sheet', company.name, middle)}${details ? DETAILED_STYLES : ''}${isFree(data) ? FREE_STYLES : ''}${editable ? EDIT_STYLES : ''}</style>
</head>
<body class="${printOnlyPreview ? 'preview-print' : ''}"${calibration.onePage ? ' data-one-page' : ''}>
<div class="sheet">
    ${letterhead(company)}
    <div class="dt" style="--fs:${fontSize}pt; --ox:${calibration.offsetX}mm; --oy:${calibration.offsetY}mm; --tilt:${(-Math.atan((calibration.tilt || 0) / 210) * 180 / Math.PI).toFixed(3)}deg; --cols:${table.columns.map((w) => `${w}mm`).join(' ')}; --gap:${table.gap || 0}mm">
        <div class="abs" style="left:${customer.left}mm; top:${customer.top}mm; width:${customer.width}mm; height:${customer.height}mm; overflow:hidden">${customerLines}</div>
        <div class="abs b" style="left:${ref.left}mm; top:${ref.top}mm; width:40mm">${ed('quotationNumber', escapeHtml(data.quotationNumber || ''))}</div>
        <div class="abs b" style="left:${date.left}mm; top:${date.top}mm; width:24mm">${ed('quotationDate', formatDate(data.quotationDate), { hint: 'dd-mm-yyyy' })}</div>

${details ? `
        <div class="abs flow"${isFree(data) && editable ? ' data-rich contenteditable="true" spellcheck="false"' : ''} style="left:${table.left}mm; top:${table.top}mm; width:${tableWidth}mm; height:${table.flowBottom - table.top - 4.5}mm">${isFree(data) ? freeTable(table.columns) : ''}</div>
        <div class="abs contd" style="left:${table.left + table.columns[0]}mm; top:${table.flowBottom - 4}mm; width:${table.columns[1] - 3}mm"></div>` : `        <div class="abs" style="left:${table.left}mm; top:${table.top}mm; width:${tableWidth}mm; height:${totalsTop - table.top - 2}mm; overflow:hidden">
            ${itemRows(items, ed)}
            ${termsRows(data, ed)}
        </div>
        <div class="abs" style="left:${table.left}mm; top:${totalsTop}mm; width:${tableWidth}mm">
            ${totalsRows(data)}
        </div>`}
    </div>
</div>
${details ? `<template id="rows">${isFree(data) ? freeRows(data) : detailedRows(data, ed)}</template><script>${PAGINATE}</script>` : ''}
</body>
</html>`;
}
