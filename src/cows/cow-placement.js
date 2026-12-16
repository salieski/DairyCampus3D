// Where a cow's body is drawn. Cows in a cubicle stay in it (fixed); the rest
// (walking, at the fence, on the straw) are kept from standing inside each other
// and on the pen side of the feed fences.

export const CUBICLE_PITCH = 1.15;
const BODY_CIRCLES = [-0.95, 0, 0.9]; // along the body, from the centre
const BODY_RADIUS = 0.37;
const MAX_PUSH = 0.6;

/** Row geometry of a bed zone: centre, facing axis a, row axis r and the row's half length. */
function rowOf(zone) {
    const ax = Math.sin(zone.yaw), az = Math.cos(zone.yaw);
    const rx = az, rz = -ax;
    const alongX = Math.abs(rx) > Math.abs(rz);
    return { ax, az, rx, rz, half: (alongX ? zone.w : zone.d) / 2 };
}

/** Number of cubicles in a bed zone row. */
export const cubicleCount = zone => Math.max(1, Math.floor((2 * rowOf(zone).half) / CUBICLE_PITCH));

/** Centre of cubicle k of a bed zone (the body centre of a cow lying in it). */
export function cubicleCentre(zone, k) {
    const { rx, rz, half } = rowOf(zone);
    const n = cubicleCount(zone);
    const v = -half + (half * 2 - n * CUBICLE_PITCH) / 2 + (k + 0.5) * CUBICLE_PITCH;
    return { x: zone.x + rx * v, z: zone.z + rz * v };
}

/** The cubicle a body point is closest to. */
export function nearestCubicle(zone, x, z) {
    const { rx, rz, half } = rowOf(zone);
    const n = cubicleCount(zone);
    const v = (x - zone.x) * rx + (z - zone.z) * rz;
    const k = Math.round((v + half - (half * 2 - n * CUBICLE_PITCH) / 2) / CUBICLE_PITCH - 0.5);
    return Math.max(0, Math.min(n - 1, k));
}

/**
 * Keeps a body on the pen side of the feed fences near it. Fences are
 * { fx, fz, nx, nz, ax, az, length } with n pointing into the feed alley.
 * An eating cow's head goes through the fence; the rest of her does not.
 */
export function keepBehindFences(p, fences, eating = false) {
    for (const f of fences || []) {
        const rx = p.x - f.fx, rz = p.z - f.fz;
        const along = rx * f.ax + rz * f.az;
        const across = rx * f.nx + rz * f.nz;
        if (Math.abs(along) > f.length / 2 + 1.5 || across < -3 || across > 1.5) continue;
        let worst = -Infinity;
        BODY_CIRCLES.forEach((s, i) => {
            if (eating && i === BODY_CIRCLES.length - 1) return;
            const cx = rx + Math.sin(p.yaw) * s, cz = rz + Math.cos(p.yaw) * s;
            worst = Math.max(worst, cx * f.nx + cz * f.nz + BODY_RADIUS * 0.9);
        });
        if (worst > 0) {
            p.x -= f.nx * worst;
            p.z -= f.nz * worst;
        }
    }
    return p;
}

/**
 * Body positions for all cows. `cows`: [{ id, x, z, yaw, slot, activity, fences? }]
 * (herd.js). Returns a Map id -> { x, z, yaw, slot, fromX, fromZ }: where to draw
 * her, and where she was asked to be (so a caller can apply the nudge later on).
 */
export function placeCows(cows) {
    const out = new Map();
    const free = [];
    for (const c of cows) {
        const fixed = c.activity === 'eating' || (c.slot && (c.activity === 'lying' || c.activity === 'standing'));
        out.set(c.id, { x: c.x, z: c.z, yaw: c.yaw, slot: fixed ? c.slot : null, anchored: fixed, fromX: c.x, fromZ: c.z });
        if (!fixed) free.push(c);
    }
    // Two relaxation passes: one resolves a pair, the second settles small crowds.
    for (let pass = 0; pass < 2; pass++) separate(free.map(c => [c.id, out.get(c.id)]), out);
    // Separation can nudge a cow into a fence; the fence wins.
    for (const c of free) if (c.fences) keepBehindFences(out.get(c.id), c.fences);
    return out;
}

/** Pushes overlapping free cows apart (three circles per body), capped per frame. */
export function separate(list, placed = null) {
    const cell = 3;
    const C = BODY_CIRCLES.length;
    // Two bodies whose centres are further apart than this cannot touch.
    const reach = 2 * (BODY_RADIUS + Math.max(...BODY_CIRCLES.map(Math.abs)));
    const touch = 4 * BODY_RADIUS * BODY_RADIUS;
    // Every body's circles, worked out once, in two shared arrays (this runs ten times a
    // second for hundreds of cows: no small allocations per cow).
    const ids = [], bodies = [], fixed = [];
    for (const [id, p] of list) ids.push(id), bodies.push(p), fixed.push(false);
    // Cubicle cows are fixed obstacles for the free ones.
    if (placed) for (const [id, p] of placed) if (p.slot || p.anchored) ids.push(id), bodies.push(p), fixed.push(true);
    const xs = new Float64Array(bodies.length * C), zs = new Float64Array(bodies.length * C);
    bodies.forEach((p, b) => {
        const s = Math.sin(p.yaw), c = Math.cos(p.yaw);
        for (let k = 0; k < C; k++) (xs[b * C + k] = p.x + s * BODY_CIRCLES[k]), (zs[b * C + k] = p.z + c * BODY_CIRCLES[k]);
    });
    const grid = new Map();
    const key = (i, j) => i * 73856093 ^ j * 19349663;
    bodies.forEach((p, b) => {
        const k = key(Math.floor(p.x / cell), Math.floor(p.z / cell));
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(b);
    });
    const push = new Float64Array(list.length * 2);
    for (let a = 0; a < list.length; a++) {
        const me = bodies[a];
        const i = Math.floor(me.x / cell), j = Math.floor(me.z / cell);
        let px = 0, pz = 0;
        for (let di = -1; di <= 1; di++)
            for (let dj = -1; dj <= 1; dj++)
                for (const b of grid.get(key(i + di, j + dj)) || []) {
                    if (ids[b] === ids[a]) continue;
                    const cx = me.x - bodies[b].x, cz = me.z - bodies[b].z;
                    if (cx * cx + cz * cz >= reach * reach) continue;
                    const share = fixed[b] ? 1 : 0.5;
                    for (let m = 0; m < C; m++)
                        for (let o = 0; o < C; o++) {
                            const dx = xs[a * C + m] - xs[b * C + o], dz = zs[a * C + m] - zs[b * C + o], d2 = dx * dx + dz * dz;
                            if (d2 >= touch) continue;
                            const d = Math.sqrt(d2), overlap = 2 * BODY_RADIUS - d;
                            const nx = d > 1e-4 ? dx / d : 1, nz = d > 1e-4 ? dz / d : 0;
                            px += nx * overlap * share;
                            pz += nz * overlap * share;
                        }
                }
        push[a * 2] = px;
        push[a * 2 + 1] = pz;
    }
    for (let a = 0; a < list.length; a++) {
        const p = bodies[a];
        let px = push[a * 2], pz = push[a * 2 + 1];
        const m = Math.hypot(px, pz);
        if (m > MAX_PUSH) (px *= MAX_PUSH / m), (pz *= MAX_PUSH / m);
        p.x += px;
        p.z += pz;
    }
}

// Apply after steering and render interpolation: a person against a rail must
// not push a cow through it, even while she is turning to leave the feed rack.
export function constrainToPen(body, pen, pose) {
    if (!pen) return;
    const dx = Math.sin(body.yaw), dz = Math.cos(body.yaw);
    const hx = .43 + .98 * Math.abs(dx), hz = .43 + .98 * Math.abs(dz);
    const feeding = pose === 'eating' && dx < -.9;
    body.x = Math.max(pen.left + (feeding ? .66 : hx), Math.min(pen.right - hx, body.x));
    body.z = Math.max(pen.start + hz, Math.min(pen.end - hz, body.z));
}
