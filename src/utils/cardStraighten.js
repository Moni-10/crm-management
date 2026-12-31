// Finds the card in a photo and works out how to show it flat: turned upright, cut out of its surroundings and
// with the slant of a photo taken from the side removed. No design is assumed: it only looks at where print is
// and which way its lines run. The result is a small `view` object that can be applied to any size of the photo:
//   { deg, x, y, w, h, a, c }  turn by deg, cut out x/y/w/h (shares of the turned photo), then level the lines,
//   whose slope is a + c * (height in the cut-out, 0..1).

export function loadImage(src) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('This file could not be read as an image'));
        img.src = src;
    });
}

const newCanvas = (w, h) => {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w)); canvas.height = Math.max(1, Math.round(h));
    return canvas;
};

export const turnedSize = (w, h, deg) => {
    const rad = (deg * Math.PI) / 180;
    const cos = Math.abs(Math.cos(rad)); const sin = Math.abs(Math.sin(rad));
    return { w: w * cos + h * sin, h: w * sin + h * cos };
};

// The photo as the view describes it, `longSide` pixels long. `fill` colours what lies outside the photo (null: transparent).
export function applyView(img, view, longSide, fill = '#fff') {
    const full = turnedSize(img.width, img.height, view.deg);
    const cut = { w: view.w * full.w, h: view.h * full.h };
    const scale = longSide / Math.max(cut.w, cut.h);
    const W = Math.round(cut.w * scale); const H = Math.round(cut.h * scale);
    // Levelling needs some of the photo above and below the cut-out.
    const spare = Math.ceil((Math.abs(view.a) + Math.abs(view.c)) * W * 0.5) + 2;
    const turned = newCanvas(W, H + spare * 2);
    const ctx = turned.getContext('2d');
    if (fill) { ctx.fillStyle = fill; ctx.fillRect(0, 0, turned.width, turned.height); }
    ctx.imageSmoothingQuality = 'high';
    ctx.translate(full.w * scale / 2 - view.x * full.w * scale, full.h * scale / 2 - view.y * full.h * scale + spare);
    ctx.rotate((view.deg * Math.PI) / 180);
    ctx.drawImage(img, -img.width * scale / 2, -img.height * scale / 2, img.width * scale, img.height * scale);
    if (!view.a && !view.c) {
        const plain = newCanvas(W, H);
        plain.getContext('2d').drawImage(turned, 0, -spare);
        return plain;
    }
    const flat = newCanvas(W, H);
    const out = flat.getContext('2d');
    out.imageSmoothingQuality = 'high';
    for (let x = 0; x < W; x++) {
        const dx = x - W / 2;
        out.drawImage(turned, x, spare + view.a * dx, 1, H + view.c * dx, x, 0, 1, H);
    }
    return flat;
}

const SIDE = 900;
const CELL = 8;

// Patches of print: strokes in both directions, unlike ruled lines and edges. Patches join when they are close
// and on a similar background, so a light card and the dark keyboard behind it stay apart.
function findPrint(img) {
    const scale = SIDE / Math.max(img.width, img.height);
    const canvas = newCanvas(img.width * scale, img.height * scale);
    const { width: w, height: h } = canvas;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);
    const px = ctx.getImageData(0, 0, w, h).data;
    const grey = new Uint8Array(w * h);
    for (let i = 0; i < grey.length; i++) grey[i] = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2];

    const cols = Math.floor(w / CELL); const rows = Math.floor(h / CELL);
    const print = new Uint8Array(cols * rows);
    const back = new Uint8Array(cols * rows); // the background: the middle brightness around the patch
    for (let cy = 0; cy < rows; cy++) {
        for (let cx = 0; cx < cols; cx++) {
            let flat = 0; let upright = 0;
            for (let y = Math.max(1, cy * CELL); y < Math.min(h - 1, (cy + 1) * CELL); y++) {
                for (let x = Math.max(1, cx * CELL); x < Math.min(w - 1, (cx + 1) * CELL); x++) {
                    const i = y * w + x;
                    if (Math.abs(grey[i + 1] - grey[i - 1]) > 30) upright++;
                    if (Math.abs(grey[i + w] - grey[i - w]) > 30) flat++;
                }
            }
            print[cy * cols + cx] = Math.min(flat, upright) >= 6 ? 1 : 0;
            const around = [];
            for (let y = Math.max(0, (cy - 1) * CELL); y < Math.min(h, (cy + 2) * CELL); y += 2) {
                for (let x = Math.max(0, (cx - 1) * CELL); x < Math.min(w, (cx + 2) * CELL); x += 2) around.push(grey[y * w + x]);
            }
            around.sort((a, b) => a - b);
            back[cy * cols + cx] = around[around.length >> 1];
        }
    }

    const seen = new Uint8Array(cols * rows);
    const groups = [];
    for (let start = 0; start < print.length; start++) {
        if (!print[start] || seen[start]) continue;
        const cells = [];
        const stack = [start]; seen[start] = 1;
        while (stack.length) {
            const k = stack.pop();
            cells.push(k);
            const x = k % cols; const y = (k - x) / cols;
            for (let dy = -4; dy <= 4; dy++) {
                for (let dx = -5; dx <= 5; dx++) {
                    const nx = x + dx; const ny = y + dy;
                    if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
                    const n = ny * cols + nx;
                    if (print[n] && !seen[n] && Math.abs(back[n] - back[k]) < 45) { seen[n] = 1; stack.push(n); }
                }
            }
        }
        if (cells.length >= 8) groups.push(cells);
    }
    // Print far apart on one surface (the name on top, the address at the bottom) is one card: follow the background.
    const surface = new Int32Array(cols * rows).fill(-1);
    for (let start = 0, id = 0; start < back.length; start++) {
        if (surface[start] >= 0) continue;
        const stack = [start]; surface[start] = id;
        while (stack.length) {
            const k = stack.pop(); const x = k % cols;
            for (const n of [x > 0 ? k - 1 : -1, x < cols - 1 ? k + 1 : -1, k - cols, k + cols]) {
                if (n >= 0 && n < back.length && surface[n] < 0 && Math.abs(back[n] - back[k]) < 12) { surface[n] = id; stack.push(n); }
            }
        }
        id++;
    }
    const atBorder = new Set();
    for (let k = 0; k < surface.length; k++) if (k < cols || k >= surface.length - cols || k % cols === 0 || k % cols === cols - 1) atBorder.add(surface[k]);
    const bySurface = new Map();
    for (const cells of groups) {
        const votes = new Map();
        for (const k of cells) votes.set(surface[k], (votes.get(surface[k]) || 0) + 1);
        const id = [...votes].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
        bySurface.set(id, [...(bySurface.get(id) || []), ...cells]);
    }
    const found = [...bySurface].map(([id, cells]) => ({ id, cells, atBorder: atBorder.has(id) })).sort((a, b) => b.cells.length - a.cells.length);

    // The middles of the patches a group's background covers: the card itself, when its edge is visible.
    const groundOf = (id) => {
        const points = [];
        for (let k = 0; k < surface.length; k++) if (surface[k] === id) points.push([(k % cols + 0.5) * CELL - w / 2, (Math.floor(k / cols) + 0.5) * CELL - h / 2]);
        return points;
    };

    // The ink of each group, measured from the middle of the photo.
    const inkOf = (cells) => {
        const points = [];
        for (const k of cells) {
            const cx = k % cols; const cy = (k - cx) / cols;
            for (let y = cy * CELL; y < (cy + 1) * CELL; y++) {
                for (let x = cx * CELL; x < (cx + 1) * CELL; x++) if (Math.abs(grey[y * w + x] - back[k]) > 40) points.push([x - w / 2, y - h / 2]);
            }
        }
        // A sample is enough to find the slope.
        const step = Math.max(1, Math.floor(points.length / 12000));
        return step > 1 ? points.filter((_, i) => i % step === 0) : points;
    };
    return { w, h, groups: found.slice(0, 8).map((g) => ({ size: g.cells.length, atBorder: g.atBorder, ink: inkOf(g.cells), ground: groundOf(g.id) })) };
}

// Level lines of print give full rows and empty gaps between them: the sharper the rows, the higher the score.
function sharpness(points, level) {
    const rows = new Map();
    for (const p of points) {
        const v = Math.round(level(p));
        rows.set(v, (rows.get(v) || 0) + 1);
    }
    let score = 0;
    for (const [v, n] of rows) { const d = n - (rows.get(v - 1) || 0); score += d * d; }
    return score;
}

const range = (from, to, step) => Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => from + i * step);
const bestOf = (values, score) => values.reduce((best, value) => { const s = score(value); return s > best.s ? { value, s } : best; }, { value: values[0], s: -1 }).value;

const turnBy = (deg) => {
    const cos = Math.cos((deg * Math.PI) / 180); const sin = Math.sin((deg * Math.PI) / 180);
    return ([x, y]) => [x * cos - y * sin, x * sin + y * cos];
};

// The turn (degrees) that levels the lines of a group.
function levelAngle(ink) {
    const score = (deg) => { const t = turnBy(deg); return sharpness(ink, (p) => t(p)[1]); };
    const near = bestOf(range(-32, 32, 1), score);
    return bestOf(range(near - 0.75, near + 0.75, 0.25), score);
}

const boundsOf = (points) => {
    let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
    for (const [x, y] of points) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    return { x0, y0, x1, y1 };
};

// From the side, the lines of a card fan out: the slope at the top and at the bottom differ a little.
function levelFan(points, box) {
    const midX = (box.x0 + box.x1) / 2; const height = Math.max(1, box.y1 - box.y0);
    const score = ([top, bottom]) => {
        const c = bottom - top;
        return sharpness(points, ([x, y]) => { const dx = x - midX; return (y - box.y0 - top * dx) / (1 + (c * dx) / height); });
    };
    let best = [0, 0];
    for (const [reach, step] of [[0.12, 0.02], [0.02, 0.005]]) {
        const [t0, b0] = best;
        best = bestOf(range(t0 - reach, t0 + reach, step).flatMap((t) => range(b0 - reach, b0 + reach, step).map((b) => [t, b])), score);
    }
    // Only when it clearly helps: a card with little print gives no reliable answer.
    return score(best) > score([0, 0]) * 1.08 ? best : [0, 0];
}

// The cut-out grows from the print to the edge of the card: as long as the next strip is mostly the card's own
// background. At most `reach` of the print's size, since a card on a white table has no visible edge.
function growToEdge(img, view) {
    const REACH = 0.22;
    const wide = {
        ...view, x: view.x - view.w * REACH, y: view.y - view.h * REACH, w: view.w * (1 + 2 * REACH), h: view.h * (1 + 2 * REACH),
        a: view.a - view.c * REACH, c: view.c * (1 + 2 * REACH)
    };
    const canvas = applyView(img, wide, 500, null);
    const { width: W, height: H } = canvas;
    const px = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
    const inner = { x0: Math.round((W * REACH) / (1 + 2 * REACH)), y0: Math.round((H * REACH) / (1 + 2 * REACH)) };
    inner.x1 = W - inner.x0; inner.y1 = H - inner.y0;
    const strip = (flat, at) => {
        const out = [];
        const [from, to] = flat ? [inner.x0, inner.x1] : [inner.y0, inner.y1];
        for (let k = from; k < to; k += 2) { const i = (flat ? at * W + k : k * W + at) * 4; out.push([px[i], px[i + 1], px[i + 2], px[i + 3]]); }
        return out;
    };
    const middle = (pixels) => [0, 1, 2].map((ch) => pixels.map((p) => p[ch]).sort((a, b) => a - b)[pixels.length >> 1]);
    const grow = (flat, start, dir, end) => {
        let back = middle([0, 1, 2, 3].flatMap((k) => strip(flat, start - dir * k)));
        let at = start;
        while (at !== end) {
            const pixels = strip(flat, at + dir);
            const same = pixels.filter((p) => p[3] > 250 && Math.abs(p[0] - back[0]) + Math.abs(p[1] - back[1]) + Math.abs(p[2] - back[2]) < 75);
            if (same.length < pixels.length * 0.5) break;
            const now = middle(same);
            back = back.map((v, ch) => v * 0.8 + now[ch] * 0.2); // follows a shaded background
            at += dir;
        }
        return at;
    };
    const x0 = grow(false, inner.x0, -1, 0) / W; const x1 = (grow(false, inner.x1 - 1, 1, W - 1) + 1) / W;
    const y0 = grow(true, inner.y0, -1, 0) / H; const y1 = (grow(true, inner.y1 - 1, 1, H - 1) + 1) / H;
    // Levelling turns around the middle of the cut-out, so moving the middle moves the lines a little.
    const { w: fw, h: fh } = turnedSize(img.width, img.height, view.deg);
    const shift = ((x0 + x1) / 2 - 0.5) * wide.w * fw;
    const a = wide.a + wide.c * y0; const c = wide.c * (y1 - y0);
    const bend = 1 + (wide.c * shift) / (wide.h * fh);
    return {
        deg: view.deg,
        x: wide.x + wide.w * x0, w: wide.w * (x1 - x0),
        y: wide.y + wide.h * (y0 * bend) + (wide.a * shift) / fh, h: wide.h * (y1 - y0) * bend,
        a: a, c: c
    };
}

const tidy = (view) => Object.fromEntries(Object.entries(view).map(([k, v]) => [k, Math.round(v * 10000) / 10000]));

// Where the card may be, likeliest first. The caller reads each one and keeps the one with real text.
export function cardViews(img) {
    const { w, h, groups } = findPrint(img);
    const likely = groups.filter((g) => g.size >= groups[0].size * 0.25).slice(0, 3);
    return likely.map((group) => {
        const deg = levelAngle(group.ink);
        const turn = turnBy(deg);
        let points = group.ink.map(turn);
        // The edge of the card also counts as ink: keep what lies on the card (all but the outermost 1% of its patches).
        let card = null;
        if (!group.atBorder) {
            const ground = group.ground.map(turn);
            const edge = (axis, share) => ground.map((p) => p[axis]).sort((a, b) => a - b)[Math.floor((ground.length - 1) * share)];
            card = { x0: edge(0, 0.01) - CELL / 2, x1: edge(0, 0.99) + CELL / 2, y0: edge(1, 0.01) - CELL / 2, y1: edge(1, 0.99) + CELL / 2 };
            const within = points.filter(([x, y]) => x > card.x0 && x < card.x1 && y > card.y0 && y < card.y1);
            if (within.length > points.length * 0.4) points = within; else card = null;
        }
        const main = boundsOf(points);
        // Print beside it belongs to the card too: a logo, a second column, a coloured band.
        const box = { ...main };
        const size = Math.max(main.y1 - main.y0, (main.x1 - main.x0) * 0.4);
        for (const other of groups) {
            if (other === group) continue;
            const b = boundsOf(other.ink.map(turn));
            const inside = Math.min(b.x1, main.x1) - Math.max(b.x0, main.x0) > (b.x1 - b.x0) * 0.6;
            const beside = Math.min(b.y1, main.y1) - Math.max(b.y0, main.y0) > (b.y1 - b.y0) * 0.6;
            const far = Math.max(b.x0 - main.x1, main.x0 - b.x1, b.y0 - main.y1, main.y0 - b.y1);
            // What runs on to the border of the photo is more likely the table or a keyboard.
            const small = b.y1 - b.y0 < (main.y1 - main.y0) * 0.6;
            if ((inside || beside) && small && far < size * (other.atBorder ? 0.1 : 0.6)) {
                box.x0 = Math.min(box.x0, b.x0); box.x1 = Math.max(box.x1, b.x1); box.y0 = Math.min(box.y0, b.y0); box.y1 = Math.max(box.y1, b.y1);
            }
        }
        const pad = Math.max(6, (box.y1 - box.y0) * 0.03);
        box.x0 -= pad; box.x1 += pad; box.y0 -= pad; box.y1 += pad;
        // With a visible edge the cut-out is the card itself.
        if (card) { box.x0 = Math.min(box.x0 + pad, card.x0); box.x1 = Math.max(box.x1 - pad, card.x1); box.y0 = Math.min(box.y0 + pad, card.y0); box.y1 = Math.max(box.y1 - pad, card.y1); }
        const [top, bottom] = levelFan(points, box);
        const full = turnedSize(w, h, deg);
        const view = {
            deg, x: (box.x0 + full.w / 2) / full.w, y: (box.y0 + full.h / 2) / full.h, w: (box.x1 - box.x0) / full.w, h: (box.y1 - box.y0) / full.h,
            a: top, c: bottom - top
        };
        return tidy(card ? view : growToEdge(img, view));
    });
}

// No cut-out: used when nothing card-like is found.
export const WHOLE_PHOTO = { deg: 0, x: 0, y: 0, w: 1, h: 1, a: 0, c: 0 };
