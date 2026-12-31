// A tiny XML reader for the parts of Excel files: { n: tag name, a: attributes, c: children (elements and texts) }.
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (text) => text.replace(/&(#x?[\da-f]+|\w+);/gi, (all, entity) => {
    if (entity[0] !== '#') return ENTITIES[entity] ?? all;
    return String.fromCodePoint(/^#x/i.test(entity) ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10));
});

export function xmlTree(xml) {
    const root = { n: '#', a: {}, c: [] };
    const open = [root];
    for (const match of xml.matchAll(/<\?[^>]*\?>|<(\/?)([\w:]+)((?:\s+[\w:]+="[^"]*")*)\s*(\/?)>|([^<]+)/g)) {
        if (match[0].startsWith('<?')) continue;
        const parent = open[open.length - 1];
        if (match[5] !== undefined) {
            parent.c.push(decode(match[5]));
        } else if (match[1]) {
            open.pop();
        } else {
            const element = { n: match[2], a: {}, c: [] };
            for (const [, key, value] of match[3].matchAll(/([\w:]+)="([^"]*)"/g)) element.a[key] = decode(value);
            parent.c.push(element);
            if (!match[4]) open.push(element);
        }
    }
    return root;
}

export const child = (element, name) => element?.c.find((x) => x.n === name);
export const children = (element, name) => (element ? element.c.filter((x) => x.n === name) : []);
export function descendants(element, name, found = []) {
    for (const x of element?.c || []) {
        if (typeof x === 'string') continue;
        if (x.n === name) found.push(x);
        descendants(x, name, found);
    }
    return found;
}
export const textOf = (element) => (typeof element === 'string' ? element : element.n === 'rPh' ? '' : element.c.map(textOf).join(''));
