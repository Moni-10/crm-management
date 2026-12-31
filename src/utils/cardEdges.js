// Finds the four edges of the card around the text that was read, and shows exactly the card: its corners become
// the corners of the picture. Works by colour change, so a dark card on a dark cloth is found too.
import { applyView, turnedSize } from './cardStraighten.js';

const LOOK = 640;
const ROOM = 0.35; // how far beyond the cut-out that was read to look for an edge
const CARD_SHAPE = 1.7; // width : height of a usual visiting card

// A point of the picture `applyView` makes (size W x H) -> the same point in the photo, as shares of its size.
function toPhoto(img, view, W, H, [x, y]) {
    const full = turnedSize(img.width, img.height, view.deg);
    const scale = W / (view.w * full.w);
    const dx = x - W / 2;
    const X = (view.x * full.w * scale + x - (full.w * scale) / 2) / scale;
    const Y = (view.y * full.h * scale + view.a * dx + (y * (H + view.c * dx)) / H - (full.h * scale) / 2) / scale;
    const rad = (-view.deg * Math.PI) / 180;
    return [(X * Math.cos(rad) - Y * Math.sin(rad)) / img.width + 0.5, (X * Math.sin(rad) + Y * Math.cos(rad)) / img.height + 0.5];
}

const cross = (upright, flat) => { // x = p + s * y, y = q + t * x
    const x = (upright.p + upright.s * flat.p) / (1 - upright.s * flat.s);
    return [x, flat.p + flat.s * x];
};

// `text` = where the text is in the view, as shares: { x0, y0, x1, y1 }.
// -> the corners of the card in the photo (top left, top right, bottom right, bottom left, as it is read).
export function cardCorners(img, view, text) {
    const wide = {
        ...view, x: view.x - view.w * ROOM, y: view.y - view.h * ROOM, w: view.w * (1 + 2 * ROOM), h: view.h * (1 + 2 * ROOM),
        a: view.a - view.c * ROOM, c: view.c * (1 + 2 * ROOM)
    };
    const seen = applyView(img, wide, LOOK, null);
    const { width: W, height: H } = seen;
    const soft = document.createElement('canvas');
    soft.width = W; soft.height = H;
    const ctx = soft.getContext('2d', { willReadFrequently: true });
    ctx.filter = 'blur(1.5px)';
    ctx.drawImage(seen, 0, 0);
    const px = ctx.getImageData(0, 0, W, H).data;
    const inWide = (v) => (v + ROOM) / (1 + 2 * ROOM);
    const box = { x0: inWide(text.x0) * W, x1: inWide(text.x1) * W, y0: inWide(text.y0) * H, y1: inWide(text.y1) * H };

    // How much the colour changes across a point (0..1). Nothing at the border of the photo itself.
    const GAP = 4;
    const change = (x, y, dx, dy) => {
        const ax = Math.round(x) - dx * GAP; const ay = Math.round(y) - dy * GAP; const bx = Math.round(x) + dx * GAP; const by = Math.round(y) + dy * GAP;
        if (ax < 0 || ay < 0 || bx < 0 || by < 0 || ax >= W || bx >= W || ay >= H || by >= H) return 0;
        const i = (ay * W + ax) * 4; const j = (by * W + bx) * 4;
        if (px[i + 3] < 250 || px[j + 3] < 250) return 0;
        const d = Math.abs(px[i] - px[j]) + Math.abs(px[i + 1] - px[j + 1]) + Math.abs(px[i + 2] - px[j + 2]);
        return d < 24 ? 0 : Math.min(1, d / 70);
    };

    // The likeliest straight edges on one side of the text: [{ p, s, score }], position = p + s * along.
    const edges = (upright, outward) => {
        const [from, to] = upright ? [box.y0, box.y1] : [box.x0, box.x1];
        const middle = (from + to) / 2;
        const half = Math.max((to - from) / 2, (upright ? H : W) * 0.14);
        const start = upright ? (outward < 0 ? box.x0 : box.x1) : (outward < 0 ? box.y0 : box.y1);
        // Not beyond the photo: a card that fills the photo may have no edge to see there.
        let end = Math.round(start);
        const last = outward < 0 ? 0 : (upright ? W : H) - 1;
        const inPhoto = (at) => px[((upright ? Math.round(middle) : at) * W + (upright ? at : Math.round(middle))) * 4 + 3] > 250;
        while ((last - end) * outward > 0 && inPhoto(end + outward)) end += outward;
        const found = [];
        for (let at = start + outward * 2; (end - at) * outward > 0; at += outward) {
            let best = { score: 0 };
            for (let s = -0.2; s <= 0.2001; s += 0.01) {
                let sum = 0;
                for (let k = -20; k <= 20; k++) {
                    const along = middle + (half * k) / 20;
                    const across = at + s * (along - middle);
                    sum += upright ? change(across, along, 1, 0) : change(along, across, 0, 1);
                }
                const score = sum / 41;
                if (score > best.score) best = { s, p: at - s * middle, at, score };
            }
            if (best.score > 0.4) found.push(best);
        }
        const top = [];
        for (const edge of found.sort((a, b) => b.score - a.score)) {
            if (top.length < 5 && top.every((t) => Math.abs(t.at - edge.at) > 7)) top.push(edge);
        }
        // No visible edge (a white card on white paper): a margin around the text.
        const margin = Math.min((box.x1 - box.x0) * 0.1, (end - start) * outward);
        const flat = (at, score) => ({ s: 0, p: at, at, score });
        // The card may also go on beyond the photo.
        return [...top, flat(end, 0.5), flat(start + outward * Math.max(0, margin), 0.25)];
    };

    // Of the possible edges, the four that are clear and together have the shape of a card.
    const [lefts, rights, tops, bottoms] = [edges(true, -1), edges(true, 1), edges(false, -1), edges(false, 1)];
    let best = null;
    for (const l of lefts) for (const r of rights) for (const t of tops) for (const b of bottoms) {
        const ratio = (r.at - l.at) / Math.max(1, b.at - t.at);
        const off = Math.min(Math.abs(Math.log(ratio / CARD_SHAPE)), Math.abs(Math.log(ratio * CARD_SHAPE)) + 0.05);
        const score = l.score + r.score + t.score + b.score - Math.max(0, off - 0.08) * 4;
        if (!best || score > best.score) best = { l, r, t, b, score };
    }
    const { l, r, t, b } = best;
    return [cross(l, t), cross(r, t), cross(r, b), cross(l, b)]
        .map((point) => toPhoto(img, wide, W, H, point).map((v) => Math.round(v * 10000) / 10000));
}

// The square 0..1 -> the four corners, as a perspective mapping.
function mapping([[x0, y0], [x1, y1], [x2, y2], [x3, y3]]) {
    const dx1 = x1 - x2; const dx2 = x3 - x2; const dx3 = x0 - x1 + x2 - x3;
    const dy1 = y1 - y2; const dy2 = y3 - y2; const dy3 = y0 - y1 + y2 - y3;
    const den = dx1 * dy2 - dx2 * dy1;
    const g = (dx3 * dy2 - dx2 * dy3) / den; const h = (dx1 * dy3 - dx3 * dy1) / den;
    return (u, v) => {
        const z = g * u + h * v + 1;
        return [((x1 - x0 + g * x1) * u + (x3 - x0 + h * x3) * v + x0) / z, ((y1 - y0 + g * y1) * u + (y3 - y0 + h * y3) * v + y0) / z];
    };
}

// The card between its corners, flat, `longSide` pixels long, with a sliver of its surroundings so nothing is cut.
export function applyCorners(img, corners, longSide) {
    const q = corners.map(([x, y]) => [x * img.width, y * img.height]);
    const side = (a, b) => Math.hypot(q[a][0] - q[b][0], q[a][1] - q[b][1]);
    let ratio = (side(0, 1) + side(3, 2)) / (side(0, 3) + side(1, 2));
    // A photo from the side squeezes the card a little: a nearly usual shape is shown in the usual shape.
    if (Math.abs(Math.log(ratio / CARD_SHAPE)) < 0.15) ratio = CARD_SHAPE;
    const W = Math.round(ratio >= 1 ? longSide : longSide * ratio); const H = Math.round(W / ratio);

    const source = document.createElement('canvas');
    source.width = img.width; source.height = img.height;
    const from = source.getContext('2d', { willReadFrequently: true });
    from.drawImage(img, 0, 0);
    const { width: sw, height: sh } = source;
    const src = from.getImageData(0, 0, sw, sh).data;
    const flat = document.createElement('canvas');
    flat.width = W; flat.height = H;
    const to = flat.getContext('2d');
    const out = to.createImageData(W, H);
    const at = mapping(q);
    const SLIVER = 0.008;
    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            const [X, Y] = at(((x + 0.5) / W) * (1 + 2 * SLIVER) - SLIVER, ((y + 0.5) / H) * (1 + 2 * SLIVER) - SLIVER);
            const sx = Math.min(sw - 1.001, Math.max(0, X - 0.5)); const sy = Math.min(sh - 1.001, Math.max(0, Y - 0.5));
            const ix = Math.floor(sx); const iy = Math.floor(sy); const fx = sx - ix; const fy = sy - iy;
            const i = (iy * sw + ix) * 4; const o = (y * W + x) * 4;
            for (let ch = 0; ch < 3; ch++) {
                out.data[o + ch] = (src[i + ch] * (1 - fx) + src[i + 4 + ch] * fx) * (1 - fy) + (src[i + sw * 4 + ch] * (1 - fx) + src[i + sw * 4 + 4 + ch] * fx) * fy;
            }
            out.data[o + 3] = 255;
        }
    }
    to.putImageData(out, 0, 0);
    return flat;
}
