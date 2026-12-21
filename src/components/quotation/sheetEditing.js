import { escapeHtml, quotationTotals } from './sheetText';

// Editing a quotation directly on the printed sheet.
// Every editable text carries the field it belongs to: data-k="machineDetails.0.machineName".
//   data-l - the line of a multi-line field that this element shows (without it: the whole field)
//   data-m - the field may have several lines (Enter starts a new one)

export function editable(key, html, { line, multi = false, cls = '', hint = '' } = {}) {
    const tag = cls === 'pair' ? 'div' : 'span';
    return `<${tag} class="ed ${cls}" contenteditable="plaintext-only" spellcheck="false" data-k="${key}"${line === undefined ? '' : ` data-l="${line}"`}${multi ? ' data-m' : ''}${hint ? ` data-hint="${escapeHtml(hint)}"` : ''}>${html}</${tag}>`;
}
// Same signature, for a sheet that cannot be edited.
export const readOnly = (key, html, { cls = '' } = {}) => (cls ? `<div class="${cls}">${html}</div>` : html);

export const EDIT_STYLES = `
@media screen {
    .ed { cursor: text; border-radius: 2px; background: #fff8d6; }
    .ed:hover { background: #ffec99; }
    .ed:focus { background: #fff9db; outline: 2px solid #f0b429; }
    .ed:empty::before { content: attr(data-hint); color: #b0851a; font-weight: 400; font-style: italic; }
}
`;

function nodeText(node) {
    let text = '';
    node.childNodes.forEach((child) => {
        if (child.nodeType === 3) text += child.data;
        else if (child.nodeName === 'BR') text += '\n';
        else text += nodeText(child);
    });
    return text;
}
const readField = (element) => {
    const text = nodeText(element).replace(/\u200b/g, '').replace(/\u00a0/g, ' ');
    return 'm' in element.dataset ? text.split('\n').map((line) => line.trim()).join('\n').trim() : text.replace(/\s+/g, ' ').trim();
};

const NUMERIC = /\.(amount|quantity|unitPrice)$/;
const toNumber = (text) => Number(text.replace(/[^\d.]/g, ''));

// Returns a copy of `target` with the value at "a.0.b" replaced.
function setPath(target, [key, ...rest], value) {
    const copy = Array.isArray(target) ? [...target] : { ...target };
    copy[key] = rest.length ? setPath(copy[key], rest, value) : value;
    return copy;
}
const getPath = (target, path) => path.reduce((value, key) => value?.[key], target);

function applyEdit(data, { key, line, text }) {
    const path = key.split('.');
    if (key === 'quotationDate') {
        const match = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(text);
        if (!match) return data;
        const iso = `${match[3]}-${match[2].padStart(2, '0')}-${match[1].padStart(2, '0')}`;
        const date = new Date(`${iso}T00:00:00Z`);
        return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso) ? { ...data, quotationDate: iso } : data;
    }
    if (key === 'quotationNumber' && !text) return data;
    if (key === 'companyName' && !text) return data;
    if (NUMERIC.test(key)) {
        const value = toNumber(text);
        if (!Number.isFinite(value)) return data;
        const next = setPath(data, path, value);
        if (path[0] !== 'machineDetails') return next;
        const item = next.machineDetails[path[1]];
        const quantity = Number(item.quantity) || 0;
        const patch = path[2] === 'amount' ? { quantity: quantity || 1, unitPrice: value / (quantity || 1) } : { amount: quantity * (Number(item.unitPrice) || 0) };
        return setPath(next, path.slice(0, 2), { ...item, ...patch });
    }
    if (line === undefined) return setPath(data, path, text);
    const lines = String(getPath(data, path) || '').trim().split(/\r?\n/);
    lines.splice(line, 1, ...(text ? [text] : []));
    return setPath(data, path, lines.join('\n'));
}

/**
 * Makes the texts of a loaded sheet editable.
 *   doc     - document of the sheet's iframe
 *   onLeave - called when the person clicks out of the texts (time to read the edits)
 * Returns collect(data): the quotation with everything typed so far, or the same object when nothing changed.
 */
export function attachEditing(doc, onLeave) {
    const fields = [...doc.querySelectorAll('[data-k]')].map((element) => ({ element, before: readField(element) }));
    // Types text at the cursor; new lines become <br>, which is what readField() expects.
    const insert = (text) => {
        const selection = doc.getSelection();
        if (!selection.rangeCount) return;
        const range = selection.getRangeAt(0);
        range.deleteContents();
        text.split(/\r?\n/).forEach((line, index) => {
            for (const node of [index > 0 && doc.createElement('br'), line && doc.createTextNode(line)].filter(Boolean)) {
                range.insertNode(node);
                range.setStartAfter(node);
                range.collapse(true);
            }
        });
        selection.removeAllRanges();
        selection.addRange(range);
    };
    doc.addEventListener('keydown', (event) => {
        const field = event.target.closest?.('[data-k]');
        if (!field || event.key !== 'Enter') return;
        event.preventDefault();
        if (!('m' in field.dataset)) {
            field.blur();
            return;
        }
        insert('\n\u200b'); // the invisible character lets the cursor stand on an empty last line; readField() drops it
    });
    doc.addEventListener('paste', (event) => {
        const field = event.target.closest?.('[data-k]');
        if (!field) return;
        event.preventDefault();
        const text = event.clipboardData.getData('text/plain');
        insert('m' in field.dataset ? text.trim() : text.replace(/\s+/g, ' ').trim());
    });
    doc.addEventListener('focusout', () => setTimeout(() => {
        if (doc.hasFocus() && doc.activeElement?.closest('[data-k]')) return; // went on to another text
        onLeave();
    }, 0));

    return (data) => {
        const edits = fields
            .map(({ element, before }) => ({ key: element.dataset.k, line: element.dataset.l === undefined ? undefined : Number(element.dataset.l), text: readField(element), before }))
            .filter((edit) => edit.text !== edit.before)
            .sort((a, b) => (b.line ?? 0) - (a.line ?? 0)); // last line first, so the line numbers stay right
        if (edits.length === 0) return data;
        const next = edits.reduce(applyEdit, data);
        // A new object even when an edit was not valid (a wrong date): the sheet is drawn again with the old value.
        return { ...next, totalAmount: quotationTotals(next).grand };
    };
}
