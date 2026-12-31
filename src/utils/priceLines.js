// The lines "NAME :- PRICE" on a price list (the OPTIONAL part), to change the same line on many lists at once.

const BLOCKS = 'p, li, td, th, div, h1, h2, h3, h4, h5, h6';
const tidy = (text) => text.replace(/[\s\u00a0]+/g, ' ').trim();
const parse = (body) => new DOMParser().parseFromString(`<!doctype html><body>${body}</body>`, 'text/html');

// "4. 3 DRIVE SYSTEM" is the item "3 DRIVE SYSTEM", the fourth of its list.
const COUNTER = /^\d+\.\s+/;
// The same item is spelled in a few ways: capitals, dots and "HYDROLIC / HYDROULIC" do not count.
const keyOf = (name) => name.replace(COUNTER, '').toUpperCase().replace(/HYDR[AOU]+LIC/g, 'HYDRAULIC').replace(/&/g, 'AND').replace(/[^A-Z0-9]/g, '');

const NUMBER = /\d+(?:,\s*\d+)*(?:\.\d+)?/g;
const amounts = (value) => (value.match(NUMBER) || []).map((n) => Number(n.replace(/[,\s]/g, '')));
export const isDollar = (value) => value.includes('$');
// "6,50,000.00/-" and "6,50,000/-" are one price; the words around it do not matter.
const priceKey = (value) => `${isDollar(value) ? '$' : ''}${amounts(value).join('|') || value.toUpperCase()}`;

// The dollar price lists are copies of the Indian ones at this many rupees for a dollar, unless the list names its own rate.
const RUPEES_PER_DOLLAR = 93.77;
export const rateOf = (list) => Number(/at Rs ([\d.]+) per \$/.exec(list?.source || '')?.[1]) || RUPEES_PER_DOLLAR;
const RUPEES = /(?:RS\.?\s*|₹\s*)?(?<![\d,.])(\d{1,3}(?:,\s?\d{2,3})*,\s?\d{3}(?!\d)|\d{5,8}(?!\d)|\d+(?=(?:\.00)?\s*\/-))(?:\.00)?(?:\s*\/-)?/gi;
// "6,50,000/- (GAS)" -> "6,935 $ (GAS)", rounded up to 5 dollars as in the copies.
export const inDollars = (text, rate = RUPEES_PER_DOLLAR) => text.replace(RUPEES, (_, price) => {
    const dollars = Number(price.replace(/\D/g, '')) / rate;
    return `${(dollars < 100 ? Math.ceil(dollars) : Math.ceil(dollars / 5) * 5).toLocaleString('en-US')} $`;
});
const lineInDollars = (line, rate) => line && { ...line, value: inDollars(line.value, rate), text: line.text.slice(0, line.text.length - line.value.length) + inDollars(line.value, rate) };
// A change of a rupee price as the dollar lists need it; null when there is no price in it.
export function changeInDollars({ from, to }, rate) {
    const change = { from: lineInDollars(from, rate), to: lineInDollars(to, rate) };
    return [from, to].some((l) => l && isDollar(l.value)) || !isDollar((change.from || change.to).value) ? null : change;
}

function linesOf(doc) {
    const found = [];
    const add = (nodes, block) => {
        const text = tidy(nodes.map((n) => n.data).join(''));
        const match = /^(.{2,}?)\s*:\s*-+\s*(.+)$/.exec(text);
        if (match && keyOf(match[1])) found.push({ key: keyOf(match[1]), name: match[1], value: match[2], text, nodes, block });
    };
    for (const block of doc.body.querySelectorAll(BLOCKS)) {
        if (block.closest('[class^="ph-"], [class*=" ph-"]') || block.querySelector(BLOCKS)) continue;
        const walker = doc.createTreeWalker(block, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
        let nodes = [];
        while (walker.nextNode()) {
            const node = walker.currentNode;
            if (node.nodeType === Node.TEXT_NODE) nodes.push(node);
            else if (node.tagName === 'BR') { add(nodes, block); nodes = []; }
        }
        add(nodes, block);
    }
    return found;
}

const numbered = (lines) => {
    const seen = {};
    return new Map(lines.map((line) => { seen[line.key] = (seen[line.key] || 0) + 1; return [`${line.key}#${seen[line.key]}`, line]; }));
};
const plain = ({ key, name, value, text }) => ({ key, name, value, text });

// What was changed or added between two versions of a sheet -> [{ from: line | null, to: line }]
export function changedLines(before, after) {
    const old = numbered(linesOf(parse(before)));
    const now = numbered(linesOf(parse(after)));
    const gone = [...old].filter(([id]) => !now.has(id)).map(([, line]) => line);
    const changes = [];
    for (const [id, line] of now) {
        const was = old.get(id);
        if (was) {
            if (was.text !== line.text) changes.push({ from: plain(was), to: plain(line) });
            continue;
        }
        const renamed = gone.findIndex((g) => g.value === line.value);
        changes.push({ from: renamed < 0 ? null : plain(gone.splice(renamed, 1)[0]), to: plain(line) });
    }
    return changes;
}

const optionalLines = (doc) => {
    const heading = [...doc.body.querySelectorAll(BLOCKS)].find((b) => !b.querySelector(BLOCKS) && /^OPTIONAL\b.{0,14}$/i.test(tidy(b.textContent)));
    return heading ? linesOf(doc).filter((l) => !l.block.closest('table') && (heading.compareDocumentPosition(l.block) & Node.DOCUMENT_POSITION_FOLLOWING)) : [];
};

// Only the price was changed: the other sheets keep their own words, such as "(GAS, DEASEL)".
const onlyPrice = ({ from, to }) => from.key === to.key && from.value.replace(NUMBER, '#') === to.value.replace(NUMBER, '#');
// Lines count as the same by their price; when words were changed, by all their text.
const markOf = (change, value) => (onlyPrice(change) ? priceKey(value) : value.toUpperCase());

// Where a change could go on another sheet -> [{ value, at, same }]: the prices of this item there now (`at` finds them again),
// and whether that is the old price.
export function placesFor(change, body) {
    const doc = parse(body);
    const lines = linesOf(doc);
    if (!change.from) {
        if (lines.some((l) => l.key === change.to.key)) return [];
        const optional = optionalLines(doc);
        return optional.length && optional.some((l) => isDollar(l.value)) === isDollar(change.to.value) ? [{ value: '', at: '', same: false }] : [];
    }
    const found = new Map();
    for (const line of lines) {
        if (line.key !== change.from.key || line.text === change.to.text || isDollar(line.value) !== isDollar(change.from.value)) continue;
        const at = markOf(change, line.value);
        // Already at the new price: only its words are different.
        if (at === markOf(change, change.to.value) && at !== markOf(change, change.from.value)) continue;
        if (!found.has(at)) found.set(at, { value: line.value, at, same: at === markOf(change, change.from.value) });
    }
    return [...found.values()];
}

const write = (line, text) => line.nodes.forEach((node, i) => { node.data = i === 0 ? text : ''; });

// The body of another sheet with the change made in it, in the lines that have the price `at` now.
export function withChange(change, body, at) {
    const doc = parse(body);
    if (!change.from) {
        const last = optionalLines(doc).at(-1);
        if (!last) return body;
        const copy = last.block.cloneNode(false);
        copy.textContent = change.to.text;
        last.block.after(doc.createTextNode('\n'), copy);
        return doc.body.innerHTML;
    }
    const { from, to } = change;
    const prices = to.value.match(NUMBER) || [];
    for (const line of linesOf(doc).filter((l) => l.key === from.key && isDollar(l.value) === isDollar(from.value) && markOf(change, l.value) === at)) {
        if (onlyPrice(change) && amounts(line.value).length === prices.length) {
            let i = 0;
            const at = line.text.length - line.value.length;
            write(line, line.text.slice(0, at) + line.value.replace(NUMBER, () => prices[i++]));
        } else write(line, (COUNTER.exec(line.text)?.[0] || '') + to.text.replace(COUNTER, ''));
    }
    return doc.body.innerHTML;
}
