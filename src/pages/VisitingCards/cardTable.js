import { contactColumnGuesser } from '../../components/contact/ContactInputs';
import { cardsApi } from '../../api';
import { addressDetail, addressParts } from './address';
import { joinList, splitList } from '../../utils/helpers';

// Visiting cards as rows of a sheet: import, export, download, print, share and Find & Replace.
export const CARD_COLUMNS = [
    { key: 'company', label: 'Party / Company Name', required: true, example: 'ABC Industries', aliases: ['Company', 'Company Name', 'Party Name', 'Party'] },
    { key: 'name', label: 'Contact Person', example: 'Ramesh Kumar', aliases: ['Name', 'Client Name', 'Person'] },
    { key: 'nickname', label: 'Nick Name', example: 'Ramesh' },
    { key: 'phones', label: 'Contact Number', example: '9876543210, 9876500000', aliases: ['Mobile', 'Phone', 'Contact', 'Contact No', 'Mobile No', 'Mobile Number', 'Phone Number'] },
    { key: 'addresses', label: 'Address', example: 'Plot 5, Industrial Area', aliases: ['Addresses', 'Full Address', 'Customer Address'] },
    { key: 'city', label: 'City', example: 'Ludhiana' },
    { key: 'state', label: 'State', example: 'Punjab' },
    { key: 'pincode', label: 'Pin Code', example: '141003', aliases: ['Pin', 'Postal Code', 'Zip'] },
    { key: 'country', label: 'Country', example: 'India' },
    { key: 'salesperson', label: 'Sales Person Name', example: 'Jaspal', aliases: ['Visited By', 'Salesperson', 'Sales Person', 'Visited By / Sales Person Name'] },
    { key: 'emails', label: 'Email', example: 'ramesh@abc.com', aliases: ['Emails', 'Email ID'] },
    { key: 'websites', label: 'Website', example: 'www.abc.com' },
    { key: 'other', label: 'Other Details', example: '' },
    { key: 'notes', label: 'Remarks', example: '', aliases: ['Notes', 'Remark'] }
];
export const CARD_READ_OPTIONS = { guess: contactColumnGuesser('phones', 'emails'), fillRequired: true, otherKey: 'notes' };
export const CARD_HEADERS = ['S.No', ...CARD_COLUMNS.map((c) => c.label), 'Files'];

const LISTED = ['phone', 'address', 'email', 'website'];
const detailsOf = (card) => (Array.isArray(card.details) ? card.details : []);
const of = (card, kind) => detailsOf(card).filter((d) => d.kind === kind).map((d) => d.value);

// Address columns: with several addresses each column holds their parts in the same order, separated by ";".
const ADDRESS_KEYS = { addresses: 'line', city: 'city', state: 'state', pincode: 'pincode', country: 'country' };
const addressColumns = (card) => {
    const all = detailsOf(card).filter((d) => d.kind === 'address').map(addressParts);
    return Object.fromEntries(Object.entries(ADDRESS_KEYS).map(([key, part]) => [key, all.some((a) => a[part]) ? all.map((a) => a[part]).join('; ') : '']));
};

export const cardToRow = (card) => ({
    id: card.id,
    card,
    company: card.company,
    name: card.name,
    nickname: card.nickname,
    phones: joinList(of(card, 'phone')),
    ...addressColumns(card),
    salesperson: card.salesperson,
    emails: joinList(of(card, 'email')),
    websites: joinList(of(card, 'website')),
    other: detailsOf(card).filter((d) => !LISTED.includes(d.kind)).map((d) => (d.label ? `${d.label}: ${d.value}` : d.value)).join('; '),
    notes: card.notes,
    files: (card.files || []).map((f) => f.name).join(', ')
});
export const rowCells = (row, i) => [i + 1, ...CARD_COLUMNS.map((c) => row[c.key] || ''), row.files];

// "Mob: 99920 36325, 99586 12853" -> both numbers
export const numbersIn = (text) => (text.match(/\+?\d[\d\s().-]{6,}\d/g) || []).map((n) => n.trim());

// Every detail of a card, for the View window and the Share message.
export const cardDetails = (card) => {
    const each = (label, values, kind) => values.map((value, i) => ({ label: values.length > 1 ? `${label} ${i + 1}` : label, value, kind }));
    return [
        { label: 'Party / Company Name', value: card.company },
        { label: 'Contact Person', value: card.name },
        { label: 'Nick Name', value: card.nickname },
        { label: 'Contact Number', value: joinList(of(card, 'phone').flatMap(numbersIn)), kind: 'tel' },
        ...each('Address', of(card, 'address')),
        { label: 'Email', value: joinList(of(card, 'email')), kind: 'mail' },
        { label: 'Website', value: joinList(of(card, 'website')), kind: 'web' },
        { label: 'Visited By / Sales Person', value: card.salesperson },
        { label: 'Other Details', value: cardToRow(card).other },
        { label: 'Remarks', value: card.notes }
    ];
};
export const cardTitle = (card) => card.company || card.name || 'Visiting card';

// Uploaded as a photo, or typed in the form (also imported)? Cards saved before `source` existed are told apart by
// what only the reading of a photo gives: where each line is printed, and a person's name with a photo.
// Every word typed is somewhere on the card, in any order; spaces and dashes do not matter, so "9810294576"
// finds "+91 98102 94576" and "classicrollers" finds "CLASSIC ROLLERS".
const squeeze = (text) => String(text || '').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');
export function matchesCard(card, query) {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const values = [card.name, card.company, card.nickname, card.salesperson, card.notes, ...detailsOf(card).map((d) => d.value), ...(card.files || []).map((f) => f.name)];
    const text = values.join(' ').toLowerCase();
    const squeezed = values.map(squeeze);
    const has = (word) => text.includes(word) || (squeeze(word).length > 1 && squeezed.some((value) => value.includes(squeeze(word))));
    return words.every(has) || (squeeze(query).length > 1 && squeezed.some((value) => value.includes(squeeze(query))));
}

export const sourceOf = (card) => card.source || ((detailsOf(card).some((d) => d.box) || (card.name && card.frontImage)) ? 'photo' : 'form');

// A row of an uploaded sheet -> a card. Several numbers are separated by commas, several addresses by ";".
export const rowToCard = (r) => {
    const split = (value) => String(value || '').split(';').map((v) => v.trim());
    const [lines, cities, states, pins, countries] = [r.addresses, r.city, r.state, r.pincode, r.country].map(split);
    const addresses = Array.from({ length: Math.max(lines.length, cities.length, states.length, pins.length) },
        (_, i) => addressDetail({ line: lines[i] || '', city: cities[i] || '', state: states[i] || '', pincode: pins[i] || '', country: countries[i] || countries[0] || 'India' })).filter((d) => d.value);
    const list = (values, label, kind) => values.map((v) => v.trim()).filter(Boolean).map((value) => ({ label, value, kind }));
    return {
        source: 'form',
        company: (r.company || r.name || r.nickname || 'Unknown party').slice(0, 200),
        name: r.company ? (r.name || '').slice(0, 150) : '',
        nickname: (r.nickname || '').slice(0, 150),
        salesperson: (r.salesperson || '').slice(0, 150),
        notes: r.notes || '',
        details: [
            ...list(splitList(r.phones), 'Contact number', 'phone'),
            ...addresses,
            ...list(splitList(r.emails), 'Email', 'email'),
            ...list(splitList(r.websites), 'Website', 'website'),
            ...list([r.other || ''], 'Other details', 'text')
        ]
    };
};

// Find & Replace. A number or address can be changed here only when the card has just one of them.
const DETAIL_KINDS = { phones: 'phone', addresses: 'address', city: 'address', state: 'address', pincode: 'address', country: 'address', emails: 'email' };
export const REPLACE_COLUMNS = CARD_COLUMNS
    .filter((c) => !['websites', 'other'].includes(c.key))
    .map(({ key, label }) => ({ key, label, ...(DETAIL_KINDS[key] ? { when: (row) => of(row.card, DETAIL_KINDS[key]).length === 1 } : {}) }));

export async function saveReplaced(row, patch) {
    const body = { id: row.id };
    let details = detailsOf(row.card);
    for (const [key, value] of Object.entries(patch)) {
        const kind = DETAIL_KINDS[key];
        if (kind === 'address') details = details.map((d) => (d.kind === kind ? { ...d, ...addressDetail({ ...addressParts(d), [ADDRESS_KEYS[key]]: value }, d.label) } : d)).filter((d) => d.value);
        else if (kind) details = details.map((d) => (d.kind === kind ? { ...d, value: value.trim() } : d)).filter((d) => d.value);
        else body[key] = value;
    }
    if (details !== row.card.details) body.details = details;
    await cardsApi.update(body);
}
