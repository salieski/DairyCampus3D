import { THREE as T } from '../lib/three.js';

export function clipPolygon(poly, distance, interpolate, positive = true) {
    const out = [];
    for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length];
        const da = distance(a), db = distance(b);
        const ia = positive ? da >= 0 : da <= 0;
        const ib = positive ? db >= 0 : db <= 0;
        if (ia) out.push(a);
        if (ia !== ib) out.push(interpolate(a, b, da / (da - db)));
    }
    return out;
}

/** Triangles of `geometry` (world space via `matrix`) with the doorways cut out. */
export function cutGeometry(geometry, matrix, plan, axis = 'z') {
    const source = geometry.index ? geometry.toNonIndexed() : geometry;
    const names = Object.keys(source.attributes);
    const vertex = i => {
        const v = { world: new T.Vector3().fromBufferAttribute(source.attributes.position, i).applyMatrix4(matrix), attrs: {} };
        for (const name of names) {
            const a = source.attributes[name];
            v.attrs[name] = Array.from({ length: a.itemSize }, (_, k) => a.array[i * a.itemSize + k]);
        }
        return v;
    };
    const lerp = (a, b, t) => {
        const attrs = {};
        for (const name of names) attrs[name] = a.attrs[name].map((x, k) => x + (b.attrs[name][k] - x) * t);
        return { world: a.world.clone().lerp(b.world, t), attrs };
    };
    const inWall = tri => plan.walls.some(z => tri.every(v => Math.abs(v.world[axis] - z) < plan.band));
    const out = Object.fromEntries(names.map(n => [n, []]));
    let changed = false;
    const emit = poly => {
        for (let i = 1; i + 1 < poly.length; i++)
            for (const v of [poly[0], poly[i], poly[i + 1]]) {
                for (const name of names) out[name].push(...v.attrs[name]);
            }
    };
    // Material groups survive: each is cut on its own and its range is recorded again.
    const total = source.attributes.position.count;
    const ranges = source.groups.length ? source.groups.map(g => ({ start: g.start, end: Math.min(total, g.start + g.count), materialIndex: g.materialIndex })) : [{ start: 0, end: total }];
    const groups = [];
    for (const range of ranges) {
        const first = out.position.length / 3;
        for (let i = range.start; i + 2 < range.end; i += 3) {
            const tri = [vertex(i), vertex(i + 1), vertex(i + 2)];
            if (!inWall(tri)) {
                emit(tri);
                continue;
            }
            // Everything outside each opening's box stays: left of it, right of it, above it.
            let rest = [tri];
            for (const { x, width } of plan.openings) {
                const x0 = x - width / 2, x1 = x + width / 2, next = [];
                for (const poly of rest) {
                    const left = clipPolygon(poly, v => x0 - v.world[axis === 'z' ? 'x' : 'z'], lerp);
                    if (left.length >= 3) next.push(left);
                    const mid = clipPolygon(poly, v => v.world[axis === 'z' ? 'x' : 'z'] - x0, lerp);
                    if (mid.length < 3) continue;
                    const right = clipPolygon(mid, v => v.world[axis === 'z' ? 'x' : 'z'] - x1, lerp);
                    if (right.length >= 3) next.push(right);
                    const inside = clipPolygon(mid, v => x1 - v.world[axis === 'z' ? 'x' : 'z'], lerp);
                    if (inside.length < 3) continue;
                    const above = clipPolygon(inside, v => v.world.y - plan.height, lerp);
                    if (above.length >= 3) next.push(above);
                    changed = true;
                }
                rest = next;
            }
            rest.forEach(emit);
        }
        groups.push({ start: first, count: out.position.length / 3 - first, materialIndex: range.materialIndex });
    }
    if (!changed) return null;
    const result = new T.BufferGeometry();
    for (const name of names) {
        const a = source.attributes[name];
        result.setAttribute(name, new T.BufferAttribute(new a.array.constructor(out[name]), a.itemSize, a.normalized));
    }
    if (source.groups.length) for (const g of groups) result.addGroup(g.start, g.count, g.materialIndex);
    return result;
}
