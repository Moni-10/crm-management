// Ready-made texts for the detailed quotation format (Quotations > Edit > Quotation format).
// Choosing one only fills in the form; everything can be changed there. Prices are left empty on purpose.
//   heading  - "QUOTATION FOR ..." line at the top
//   sections - [{ title, text }]; lines like "WORKING WIDTH : 70”" are printed with the values lined up
//   optional - [{ name, amount }] extras printed after the price, not added to the total
//   items    - price lines (Machines table); specifications = one line per included part

import { FORMAT_GROUPS } from './quotationFormatList';

export { FORMAT_GROUPS };
export const QUOTATION_FORMATS = FORMAT_GROUPS.flatMap((g) => g.formats);

// The ready-made format a quotation uses: its id, 'own' for a text of your own, '' for the short format,
// 'free' for one of the library or a sheet edited freely (see freeSheet.js).
export function formatOf({ details }) {
    if (!details) return '';
    if (details.free) return 'free';
    if (QUOTATION_FORMATS.some((f) => f.id === details.format)) return details.format;
    return QUOTATION_FORMATS.find((f) => f.details.heading && f.details.heading === details.heading)?.id || 'own';
}

export const EMPTY_DETAILS = { heading: '', sections: [{ title: '', text: '' }], optional: [] };

// Bank details belong to one company, so they are only filled in on that company's quotations.
// Azad Paper Industries (4) is missing: its papers show two different account numbers.
const bank = (name, account, gst) => `ACCOUNT NAME : ${name}\nACCOUNT NUMBER : ${account}\nIFSC CODE : ICIC0006293\nBANK & BRANCH : ICICI BANK, RAJOURI GARDEN, NEW DELHI-110027\nGST NO : ${gst}`;
const BANK_DETAILS = {
    1: bank('MOHINDRA MECHANICAL WORKS', '629305041439', '07AFOPB9017R1ZU'),
    2: bank('MOHINDRA ENGINEERING COMPANY', '629305041440', '06AFOPB9017R1ZW'),
    3: bank('ROTO N PRINT PACK INDUSTRIES', '629305041442', '07CQCPS1320M1ZS')
};

// Fields to change when a quotation moves to another of our companies: the standard bank details
// follow the company; bank details typed by hand are left alone.
export function companyChange(quotation, companyId) {
    const current = String(quotation.bankDetails || '').trim();
    const isStandard = Object.values(BANK_DETAILS).includes(current);
    if (current ? !isStandard : !quotation.details) return { companyId };
    return { companyId, bankDetails: BANK_DETAILS[companyId] || '' };
}

// The form values after choosing a ready-made format.
export function applyFormat(quotation, format) {
    const next = {
        ...quotation,
        details: { ...structuredClone(format.details), format: format.id },
        machineDetails: structuredClone(format.items),
        discount: 0,
        gstTax: format.gstTax || 0,
        paymentTerms: format.paymentTerms || '',
        deliveryTerms: format.deliveryTerms || '',
        installationTerms: format.installationTerms || '',
        warranty: format.warranty || '',
        notes: format.notes || ''
    };
    return { ...next, ...companyChange(next, quotation.companyId || 1) };
}

// For a quotation that already has its machines and prices: adds the texts of a format around them.
// Terms that are filled in stay as they are.
export function addFormatTexts(quotation, format) {
    if (!(quotation.machineDetails || []).some((m) => Number(m.amount) > 0)) return applyFormat(quotation, format);
    const filled = applyFormat(quotation, format);
    const next = { ...quotation, details: filled.details };
    for (const key of ['paymentTerms', 'deliveryTerms', 'installationTerms', 'warranty', 'notes']) {
        if (!String(next[key] || '').trim()) next[key] = filled[key];
    }
    return { ...next, ...companyChange(next, quotation.companyId || 1) };
}

const NUMBERS = { 1: 'SINGLE', 2: 'TWO', 3: 'THREE', 4: 'FOUR', 5: 'FIVE', 6: 'SIX', 7: 'SEVEN', 8: 'EIGHT' };
const COMMON = new Set(['MACHINE', 'WITH', 'AND', 'FOR', 'THE', 'MODEL']);
const wordsOf = (text) => new Set(String(text).toUpperCase()
    .replace(/\b([1-8])[\s-]*COLOU?R/g, (_, n) => `${NUMBERS[n]} COLOUR`)
    .replace(/\bFLEXO\b/g, 'FLEXOGRAPHIC').replace(/SLITTER/g, 'SLITTING').replace(/REWINDER/g, 'REWINDING')
    .split(/[^A-Z0-9]+/).filter((word) => word.length > 2 && !COMMON.has(word)));

// The formats whose name looks most like the first machine of the quotation (at most 4).
export function suggestFormats(quotation) {
    const machine = quotation.machineDetails?.[0];
    if (!machine) return [];
    const name = wordsOf(machine.machineName);
    const all = wordsOf(`${machine.machineName} ${machine.specifications || ''}`);
    const wantsParts = /\b(spares?|parts?|cylinders?|rollers?|plates?|gears?)\b/i.test(machine.machineName);
    return QUOTATION_FORMATS
        .filter((format) => wantsParts || !format.id.startsWith('spares-'))
        .map((format) => {
            const label = [...wordsOf(format.label)];
            const inName = label.filter((word) => name.has(word)).length;
            return { format, score: inName && inName * 2 + label.filter((word) => all.has(word)).length * 2 - label.length * 0.3 };
        })
        .filter((entry) => entry.score > 2)
        .sort((a, b) => b.score - a.score)
        .slice(0, 4)
        .map((entry) => entry.format);
}
