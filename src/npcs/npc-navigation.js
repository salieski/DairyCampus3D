// Routes for people walking around the campus: A* over a 0.5 m grid of the
// campus collision (doors count as open: walkers open them), then pulled
// tight into a few straight legs. Cells are asked lazily and remembered, and a
// long search is spread over several frames so it never stalls the game.

const SQRT2 = Math.SQRT2;

class Heap {
    constructor() {
        this.items = [];
    }
    get size() {
        return this.items.length;
    }
    push(node, f) {
        const a = this.items;
        a.push([f, node]);
        let i = a.length - 1;
        while (i > 0) {
            const p = (i - 1) >> 1;
            if (a[p][0] <= a[i][0]) break;
            [a[p], a[i]] = [a[i], a[p]];
            i = p;
        }
    }
    pop() {
        const a = this.items;
        const top = a[0];
        const last = a.pop();
        if (a.length) {
            a[0] = last;
            let i = 0;
            for (;;) {
                const l = 2 * i + 1, r = l + 1;
                let m = i;
                if (l < a.length && a[l][0] < a[m][0]) m = l;
                if (r < a.length && a[r][0] < a[m][0]) m = r;
                if (m === i) break;
                [a[m], a[i]] = [a[i], a[m]];
                i = m;
            }
        }
        return top[1];
    }
}

/**
 * @param blocked (x, z) => boolean, true where a person cannot stand.
 * @returns { findPath(x0, z0, x1, z1) -> Promise<[x, z][] | null>, clear() }
 */
// A macrotask without setTimeout's 4 ms clamp, so a sliced search is not mostly waiting.
let channel = null;
const waiting = [];
function nextTask() {
    if (!channel && typeof MessageChannel !== 'undefined' && typeof window !== 'undefined') {
        channel = new MessageChannel();
        channel.port1.onmessage = () => waiting.shift()?.();
    }
    return new Promise(resolve => (channel ? (waiting.push(resolve), channel.port2.postMessage(0)) : setTimeout(resolve, 0)));
}

export function createNavigator({ blocked, cost = () => 1, cell = 0.5, maxNodes = 60000, sliceMs = 6, weight = 1.3, now = () => performance.now(), yieldFrame = nextTask } = {}) {
    // Per cell: 0 where blocked, else the cost of walking through it (`cost`, e.g.
    // more indoors, so people keep to the paths outside when there is a way round).
    const memo = new Map();
    const key = (i, j) => i * 131072 + j;
    function price(i, j) {
        const k = key(i, j);
        let v = memo.get(k);
        if (v === undefined) {
            if (memo.size > 800000) memo.clear();
            memo.set(k, (v = blocked(i * cell, j * cell) ? 0 : Math.max(1, cost(i * cell, j * cell))));
        }
        return v;
    }
    const free = (i, j) => price(i, j) > 0;
    /** Nearest free cell to (x, z) within `reach` metres, or null. */
    function snap(x, z, reach = 2.5) {
        const ci = Math.round(x / cell), cj = Math.round(z / cell);
        if (free(ci, cj)) return [ci, cj];
        const rings = Math.ceil(reach / cell);
        for (let r = 1; r <= rings; r++) {
            let best = null, bestD = Infinity;
            for (let di = -r; di <= r; di++)
                for (let dj = -r; dj <= r; dj++) {
                    if (Math.max(Math.abs(di), Math.abs(dj)) !== r || !free(ci + di, cj + dj)) continue;
                    const d = Math.hypot((ci + di) * cell - x, (cj + dj) * cell - z);
                    if (d < bestD) (bestD = d), (best = [ci + di, cj + dj]);
                }
            if (best) return best;
        }
        return null;
    }
    /** Straight line (x0, z0)-(x1, z1) clear of anything blocked (sampled every 0.2 m). */
    function lineFree(x0, z0, x1, z1) {
        const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.2));
        for (let k = 1; k < n; k++) if (blocked(x0 + ((x1 - x0) * k) / n, z0 + ((z1 - z0) * k) / n)) return false;
        return true;
    }
    /** The same on the remembered grid (every cell the line passes through is free). */
    function gridLineFree(x0, z0, x1, z1) {
        const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / (cell * 0.5)));
        // A straight cut may not cross dearer ground (indoors) than its two ends stand on.
        const limit = Math.max(price(Math.round(x0 / cell), Math.round(z0 / cell)), price(Math.round(x1 / cell), Math.round(z1 / cell)), 1);
        for (let k = 1; k < n; k++) {
            const x = x0 + ((x1 - x0) * k) / n, z = z0 + ((z1 - z0) * k) / n;
            const c = price(Math.round(x / cell), Math.round(z / cell));
            if (!c || c > limit) return false;
        }
        return true;
    }
    /** Pulls a cell path tight: from each kept corner, on to the last point still in plain sight. */
    function pull(points) {
        const out = [points[0]];
        let anchor = 0;
        // Each leg the grid allows is checked once more against the real walls before it
        // is kept; if a corner is clipped, the leg ends a cell earlier.
        const commit = j => {
            let k = j;
            const a = points[anchor];
            while (k > anchor + 1 && !lineFree(a[0], a[1], points[k][0], points[k][1])) k--;
            anchor = k;
            out.push(points[k]);
            return k;
        };
        for (let j = 2; j < points.length; j++) {
            const a = points[anchor];
            if (gridLineFree(a[0], a[1], points[j][0], points[j][1])) continue;
            j = commit(j - 1) + 1;
        }
        const last = points.length - 1;
        while (anchor < last) {
            if (anchor === last - 1 || lineFree(points[anchor][0], points[anchor][1], points[last][0], points[last][1])) {
                out.push(points[last]);
                break;
            }
            commit(last);
        }
        return out;
    }

    async function findPath(x0, z0, x1, z1) {
        if (lineFree(x0, z0, x1, z1) && !blocked(x1, z1) && gridLineFree(x0, z0, x1, z1)) return [[x0, z0], [x1, z1]];
        const start = snap(x0, z0), goal = snap(x1, z1);
        if (!start || !goal) return null;
        const [gi, gj] = goal;
        const h = (i, j) => {
            const dx = Math.abs(i - gi), dz = Math.abs(j - gj);
            // A little greedy: a route a few per cent longer, found many times faster.
            return (dx + dz + (SQRT2 - 2) * Math.min(dx, dz)) * weight;
        };
        const g = new Map(), from = new Map(), closed = new Set();
        const open = new Heap();
        const sk = key(...start);
        g.set(sk, 0);
        open.push(start, h(...start));
        let expanded = 0, sliceStart = now(), found = null;
        while (open.size) {
            const [i, j] = open.pop();
            const k = key(i, j);
            if (closed.has(k)) continue;
            closed.add(k);
            if (i === gi && j === gj) {
                found = k;
                break;
            }
            if (++expanded > maxNodes) return null;
            stats.expanded = expanded;
            const base = g.get(k);
            for (let di = -1; di <= 1; di++)
                for (let dj = -1; dj <= 1; dj++) {
                    if (!di && !dj) continue;
                    const ni = i + di, nj = j + dj;
                    const nk = key(ni, nj);
                    if (closed.has(nk) || !free(ni, nj)) continue;
                    // No cutting corners past a wall end.
                    if (di && dj && (!free(i + di, j) || !free(i, j + dj))) continue;
                    const step = base + (di && dj ? SQRT2 : 1) * price(ni, nj);
                    if (step < (g.get(nk) ?? Infinity)) {
                        g.set(nk, step);
                        from.set(nk, k);
                        open.push([ni, nj], step + h(ni, nj));
                    }
                }
            if (now() - sliceStart > sliceMs) {
                await yieldFrame();
                sliceStart = now();
            }
        }
        if (found === null) return null;
        const cells = [];
        for (let k = found; k !== undefined; k = from.get(k)) {
            const j = ((k % 131072) + 131072) % 131072;
            const jj = j > 65536 ? j - 131072 : j;
            cells.push([((k - jj) / 131072) * cell, jj * cell]);
        }
        cells.reverse();
        cells[0] = [x0, z0];
        if (!blocked(x1, z1)) cells.push([x1, z1]);
        return pull(cells);
    }

    const stats = { expanded: 0 };
    return { findPath, lineFree, stats, clear: () => memo.clear() };
}

/** Length of a path of [x, z] points. */
export const pathLength = path => path.reduce((sum, p, i) => (i ? sum + Math.hypot(p[0] - path[i - 1][0], p[1] - path[i - 1][1]) : 0), 0);
