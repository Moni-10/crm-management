// The texts of quotation formats and price lists are HTML that came from Word, Excel or the clipboard.
// Everything passes through cleanHtml()/cleanRows() before it is shown or saved: only plain formatting is let through.

const TAGS = new Set(['B', 'I', 'U', 'S', 'SUB', 'SUP', 'SPAN', 'BR', 'P', 'DIV', 'H1', 'TABLE', 'COLGROUP', 'COL', 'TBODY', 'TR', 'TD', 'IMG']);
const SAME_AS = { STRONG: 'B', EM: 'I', DEL: 'S', STRIKE: 'S', TH: 'TD', FONT: 'SPAN', LI: 'DIV', H2: 'DIV', H3: 'DIV', H4: 'DIV', H5: 'DIV', H6: 'DIV', PRE: 'DIV' };
const DROPPED = new Set(['SCRIPT', 'STYLE', 'TITLE', 'META', 'LINK', 'HEAD', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'MATH', 'TEMPLATE', 'NOSCRIPT', 'TEXTAREA', 'SELECT', 'BUTTON', 'INPUT', 'XML']);
const STYLES = ['font-weight', 'font-style', 'text-decoration', 'color', 'background-color', 'font-size', 'text-align', 'vertical-align', 'float', 'padding-left', 'text-indent', 'width', 'margin-top', 'border-width'];
// Pasted text takes the size, colour and place of the sheet; bold, italic and underline stay.
const PASTED_STYLES = ['font-weight', 'font-style', 'text-decoration', 'text-align'];
const SAFE_VALUE = /^[\w\s.#%,()-]{1,60}$/;
const SAFE_IMAGE = /^(\/quotation-images\/[\w.-]+|data:image\/(png|jpeg|webp|gif);base64,[\w+/=]+)$/;

const escapeText = (text) => text.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

function styleOf(element, names) {
    const parts = [];
    for (const name of names) {
        const value = (name === 'text-decoration' ? element.style.textDecorationLine || element.style.textDecoration : element.style.getPropertyValue(name)).trim();
        if (value && SAFE_VALUE.test(value) && !/url|expression/i.test(value)) parts.push(`${name}:${value};`);
    }
    if (element.nodeName === 'FONT' && names.includes('color') && /^#?\w+$/.test(element.getAttribute('color') || '')) parts.push(`color:${element.getAttribute('color')};`);
    return parts.join('');
}

function serialize(node, options) {
    let html = '';
    node.childNodes.forEach((child) => {
        if (child.nodeType === 3) {
            const text = child.data.replace(/\u200b/g, '');
            // Line breaks inside the source of pasted HTML are spaces.
            html += escapeText(options.pasted ? text.replace(/[ \t]*[\r\n]+[ \t]*/g, ' ') : text);
            return;
        }
        if (child.nodeType !== 1 || DROPPED.has(child.nodeName.toUpperCase())) return;
        const name = SAME_AS[child.nodeName] || child.nodeName;
        const inner = serialize(child, options);
        if (!TAGS.has(name)) {
            html += inner;
            return;
        }
        let attributes = '';
        const style = styleOf(child, options.pasted ? PASTED_STYLES : STYLES);
        if (style) attributes += ` style="${style}"`;
        const className = (child.getAttribute('class') || '').split(/\s+/).filter((c) => /^(ph[a-z-]*|spec|wide|gap)$/.test(c)).join(' ');
        if (className) attributes += ` class="${className}"`;
        if (name === 'TD') {
            for (const key of ['colspan', 'rowspan']) {
                const n = parseInt(child.getAttribute(key), 10);
                if (n > 1 && n < 100) attributes += ` ${key}="${n}"`;
            }
        }
        const tag = name.toLowerCase();
        if (name === 'BR') html += '<br>';
        else if (name === 'COL') html += `<col${attributes}>`;
        else if (name === 'IMG') {
            const src = child.getAttribute('src') || '';
            if (SAFE_IMAGE.test(src)) html += `<img src="${src}" alt=""${attributes}>`;
        } else if (name === 'SPAN' && !attributes) html += inner;
        else html += `<${tag}${attributes}>${inner}</${tag}>`;
    });
    return html;
}

const parse = (html) => new DOMParser().parseFromString(html, 'text/html').body;

export const cleanHtml = (html, options = {}) => serialize(parse(String(html || '')), options);

// The rows of a quotation: '<tr>...</tr>' without the table around them.
export const cleanRows = (rows, options = {}) => {
    const body = parse(`<table><tbody>${String(rows || '')}</tbody></table>`).querySelector('tbody');
    return body ? serialize(body, options) : '';
};

const isBlock = (node) => /^(P|DIV|H1|TR|TABLE)$/.test(node.nodeName);
function nodeText(node) {
    let text = '';
    node.childNodes.forEach((child) => {
        if (child.nodeType === 3) text += child.data;
        else if (child.nodeName === 'BR') text += '\n';
        else if (child.nodeName === 'TR') text += `${[...child.children].map((td) => nodeText(td).replace(/\n+$/, '')).join('\t').replace(/\s+$/, '')}\n`;
        else if (isBlock(child)) text += `${text && !text.endsWith('\n') ? '\n' : ''}${nodeText(child).replace(/\n$/, '')}\n`;
        else text += nodeText(child);
    });
    return text;
}
// Plain text for WhatsApp, email or Notepad: one line per row, the columns separated by tabs.
export const htmlToText = (html) => nodeText(parse(html)).replace(/\u00a0/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
export const rowsToText = (rows) => htmlToText(`<table><tbody>${rows}</tbody></table>`);

// The amount a quotation ends with: the discounted price, or else the last total, or else the highest price. 0 = none found.
export function totalOf(text) {
    const flat = String(text).replace(/\s+/g, ' ');
    const number = (value) => Number(value.replace(/[^\d.]/g, '').replace(/\.(?=.*\.)/g, ''));
    const amount = '[\\d][\\d, ]{2,}(?:\\.\\d+)?';
    const last = (label) => [...flat.matchAll(new RegExp(`${label}[^\\d]{0,60}(${amount})`, 'gi'))].map((m) => number(m[1])).filter((n) => n >= 500 && n < 1e10).at(-1);
    return last('DISCOUNT(?:ED)? PRICE') || last('\\bTOTAL')
        || Math.max(0, ...[...flat.matchAll(new RegExp(`(?:RS|R5|USD|₹)[\\s.:]*(${amount})`, 'gi'))].map((m) => number(m[1])).filter((n) => n < 1e10));
}

// What was selected on a sheet, ready for the clipboard.
export async function copyRich(html, text) {
    if (!document.hasFocus()) window.focus(); // the sheet that had the cursor was drawn again
    try {
        await navigator.clipboard.write([new ClipboardItem({
            'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' })
        })]);
    } catch {
        // The browser refuses this while the cursor is in the sheet's own frame, or without https: the older way.
        const fill = (event) => {
            event.preventDefault();
            event.stopImmediatePropagation();
            event.clipboardData.setData('text/html', html);
            event.clipboardData.setData('text/plain', text);
        };
        document.addEventListener('copy', fill, { capture: true, once: true });
        const done = document.execCommand('copy');
        document.removeEventListener('copy', fill, { capture: true });
        if (!done) await navigator.clipboard.writeText(text);
    }
}
