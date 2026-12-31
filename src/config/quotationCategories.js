// The categories of the quotation formats and price lists. The first word of a title that belongs to one decides.
const CATEGORY_WORDS = [
    ['Rotogravure and foil printing', /ROTO ?GRA|(?<!REVERSE )GRAVURE|PRINTING|FOIL PRINT|STAMPING/],
    ['Flexographic printing', /FLEX/],
    ['Coating', /COAT|CALEND|METALI[SZ]|\bWAX|BANANA|SILICON|HOT ?MELT/],
    ['Lamination', /LAMINAT|LAMIANT/],
    ['Slitting, rewinding and cutting', /SLIT|SLIIT|REWIND|CUTTING|CUTTER|INSPECTION|DOCT|CORE|SHEETER|UNWIND|SLICER/],
    ['Paper bag, eyelet and creasing', /PAPER BAG|\bBAGS?\b|EYE ?LET|CREAS|HANDLE|GUS+ET|GUZ+ET|SATCHEL/],
    ['Napkin, toilet roll and embossing', /NAPKIN|NEPKIN|TOILET|TOILATE|EMBOS|TISSUE|KITCHEN ROLL/],
    ['Spare parts', /SPARE|\bPARTS?\b|\bGEARS?\b|\bPLATES? SIZE|BEARING|CYLINDER|MOULD|RUBBER ROLLER|STEREO/]
];
export const OTHER = 'Other';
export const CATEGORIES = [...CATEGORY_WORDS.map(([name]) => name), OTHER];

// 'PAPER BAG MAKING MACHINE WITH TWO COLOUR PRINTING' -> 'Paper bag, eyelet and creasing'; '' when no word is known
export function categoryOf(text) {
    const upper = String(text || '').toUpperCase();
    let best = null;
    for (const [name, words] of CATEGORY_WORDS) {
        const match = words.exec(upper);
        if (match && (!best || match.index < best.at)) best = { name, at: match.index };
    }
    return best?.name || '';
}
