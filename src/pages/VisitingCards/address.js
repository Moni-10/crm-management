// An address of a visiting card: a detail { label, kind: 'address', line, city, state, pincode, country, value }.
// `value` is the whole address as one text (shown, searched, opened in maps); the parts are what the forms edit.
// Addresses saved without parts keep their whole text in `line`.
export const EMPTY_ADDRESS = { line: '', city: '', state: '', pincode: '', country: 'India' };

export const STATES = [
    'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka',
    'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu',
    'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal', 'Andaman and Nicobar Islands', 'Chandigarh',
    'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Jammu and Kashmir', 'Ladakh', 'Lakshadweep', 'Puducherry'
];

export const addressParts = (d) => ({ line: d.line ?? d.value ?? '', city: d.city || '', state: d.state || '', pincode: d.pincode || '', country: d.country || (d.value ? '' : 'India') });

// India is the usual country, so it is left out of the text.
export const addressText = ({ line, city, state, pincode, country = '' }) =>
    [line.trim().replace(/[\s,]+$/, ''), city.trim(), [state.trim(), pincode.trim()].filter(Boolean).join(' - '), /^india$/i.test(country.trim()) ? '' : country.trim()].filter(Boolean).join(', ');

export const addressDetail = (parts, label = 'Address') => {
    const clean = Object.fromEntries(Object.entries(parts).map(([key, value]) => [key, value.trim()]));
    return { label, kind: 'address', ...clean, value: addressText(clean) };
};

// Takes the pin code, state and city off the end of a printed address: "Plot 5, Ludhiana, Punjab - 141003".
export function splitAddress(text) {
    const parts = { ...EMPTY_ADDRESS, line: String(text || '').trim() };
    const trim = () => { parts.line = parts.line.replace(/[\s,.\-–:()]+$/, ''); };
    trim();
    for (let again = true; again;) {
        again = false;
        const pin = !parts.pincode && /(?:\bpin(?:\s*code)?\s*[:.-]*\s*)?\b(\d{3}\s?\d{3})$/i.exec(parts.line);
        const state = !parts.state && STATES.find((s) => new RegExp(`(^|[\\s,.-])${s}$`, 'i').test(parts.line));
        if (pin) {
            parts.pincode = pin[1].replace(/\s/g, '');
            parts.line = parts.line.slice(0, pin.index);
        } else if (state) {
            parts.state = state;
            parts.line = parts.line.slice(0, -state.length);
            if (state === 'Delhi' && /(^|[\s,])new\s*$/i.test(parts.line)) {
                parts.city = 'New Delhi';
                parts.line = parts.line.replace(/new\s*$/i, '');
            }
        } else if (/[\s,]india$/i.test(parts.line)) {
            parts.line = parts.line.slice(0, -5);
        } else break;
        trim();
        again = true;
    }
    if (!parts.pincode && !parts.state) return { ...EMPTY_ADDRESS, line: String(text || '').trim() };
    const comma = parts.line.lastIndexOf(',');
    const last = parts.line.slice(comma + 1).trim();
    if (!parts.city && comma > 0 && /^[A-Za-z]+( [A-Za-z]+)?$/.test(last)) {
        parts.city = last;
        parts.line = parts.line.slice(0, comma);
        trim();
    }
    return parts;
}
