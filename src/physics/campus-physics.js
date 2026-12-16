import { WALKER } from './physics-world.js';

// Builds the campus's invisible walls in the physics world from navigation data.
//
// The walkable areas, the water and the closed reception rooms used to be tested
// at the centre of whoever walked; a capsule has a radius, so every wall here is
// pushed that radius into the closed side. A 0.9 m doorway stays 0.9 m wide.

const SAMPLE = 0.25; // m between the samples that decide where a wall runs
const PROBE = 0.05; // m either side of an edge where the two sides are tested
// Edge walls stand from below the lowest ground to above anyone jumping, but
// under the raised levels (3.3 m and up), so they never fence someone up there.
const EDGE_BOTTOM = -3, EDGE_TOP = 2.9;

/**
 * Walls along every candidate edge where one side is closed and the other open.
 * `closed(x, z)`: whether a point is out of bounds. Consecutive closed samples
 * along an edge become one wall; ends at a polygon corner are lengthened by the
 * radius so corners stay shut, ends at an opening are not, so openings keep their width.
 */
export function addEdgeWalls(physics, edges, closed, tag) {
    let walls = 0;
    for (const [x0, z0, x1, z1] of edges) {
        const length = Math.hypot(x1 - x0, z1 - z0);
        if (length < 1e-3) continue;
        const tx = (x1 - x0) / length, tz = (z1 - z0) / length;
        const lx = -tz, lz = tx; // left of the edge
        const n = Math.max(1, Math.round(length / SAMPLE));
        let run = null; // { from, side }
        // A wall end at a polygon corner is lengthened by the radius when that piece
        // lies in the closed area (an outside corner, which would otherwise leave a
        // gap); at an inside corner, a door jamb, it would narrow the opening instead.
        const r = WALKER.radius;
        const lengthens = (x, z, along, side) => closed(x + tx * along * r * 0.5 + lx * side * (r + 0.05), z + tz * along * r * 0.5 + lz * side * (r + 0.05));
        const flush = (to, endsAtCorner) => {
            if (!run) return;
            const a = run.from * length, b = to * length;
            const ax0 = x0 + tx * a, az0 = z0 + tz * a, bx0 = x0 + tx * b, bz0 = z0 + tz * b;
            const startExt = run.from === 0 && lengthens(ax0, az0, -1, run.side) ? r : 0;
            const endExt = endsAtCorner && lengthens(bx0, bz0, 1, run.side) ? r : 0;
            // offset > 0 pushes to the left; the wall goes to the closed side.
            physics.wall(ax0 - tx * startExt, az0 - tz * startExt, bx0 + tx * endExt, bz0 + tz * endExt, { bottom: EDGE_BOTTOM, top: EDGE_TOP, offset: run.side * r }, tag);
            walls++;
            run = null;
        };
        for (let i = 0; i < n; i++) {
            const t = (i + 0.5) / n;
            const px = x0 + (x1 - x0) * t, pz = z0 + (z1 - z0) * t;
            const left = closed(px + lx * PROBE, pz + lz * PROBE);
            const right = closed(px - lx * PROBE, pz - lz * PROBE);
            const side = left === right ? 0 : left ? 1 : -1;
            if (run && run.side !== side) flush(i / n, false);
            if (side && !run) run = { from: i / n, side };
        }
        flush(1, true);
    }
    return walls;
}

/** The edges of polygon rings ([[x, z], …]) as [x0, z0, x1, z1]. */
export function ringEdges(rings) {
    const edges = [];
    for (const ring of rings)
        for (let i = 0; i < ring.length; i++) {
            const a = ring[i], b = ring[(i + 1) % ring.length];
            edges.push([a[0], a[1], b[0], b[1]]);
        }
    return edges;
}

/** Boundary edges (used by one triangle only) of the meshes, in world x/z. */
export function meshOutlineEdges(meshes) {
    const edges = [];
    const v = (position, e, i) => {
        const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
        return [e[0] * x + e[4] * y + e[8] * z + e[12], e[2] * x + e[6] * y + e[10] * z + e[14]];
    };
    for (const mesh of meshes) {
        mesh.updateWorldMatrix(true, false);
        const e = mesh.matrixWorld.elements;
        const position = mesh.geometry.attributes.position, index = mesh.geometry.index;
        const count = index ? index.count : position.count;
        // Vertices are welded by position (exports split them along UV seams).
        const key = i => {
            const [x, z] = v(position, e, i);
            return Math.round(x * 1000) + ',' + Math.round(z * 1000);
        };
        const uses = new Map();
        for (let t = 0; t + 2 < count; t += 3) {
            const ids = [0, 1, 2].map(k => (index ? index.getX(t + k) : t + k));
            for (let k = 0; k < 3; k++) {
                const a = ids[k], b = ids[(k + 1) % 3];
                const ka = key(a), kb = key(b);
                if (ka === kb) continue;
                const id = ka < kb ? ka + '|' + kb : kb + '|' + ka;
                const entry = uses.get(id);
                if (entry) entry.n++;
                else uses.set(id, { n: 1, a, b });
            }
        }
        for (const { n, a, b } of uses.values()) if (n === 1) edges.push([...v(position, e, a), ...v(position, e, b)]);
    }
    return edges;
}

/**
 * Rails round the raised levels (stair rooms, the hall podium): walking off a
 * level is blocked wherever the floor does not carry on at about the same
 * height, on another level or (at the foot of a stair) on open ground.
 */
export function addLevelRails(physics, levels, { surface, levelAt, openGround }, tag) {
    let rails = 0;
    for (const level of levels) {
        if (!level.ramp && !(level.height > 0.3)) continue;
        for (const [x0, z0, x1, z1] of ringEdges([level.outer])) {
            const length = Math.hypot(x1 - x0, z1 - z0);
            const tx = (x1 - x0) / length, tz = (z1 - z0) / length;
            // Outward: away from the level's centre.
            const cx = (level.bounds[0] + level.bounds[2]) / 2, cz = (level.bounds[1] + level.bounds[3]) / 2;
            const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
            const fromCentre = (x, z) => (x - cx) ** 2 + (z - cz) ** 2;
            let ox = -tz, oz = tx;
            if (fromCentre(mx + ox, mz + oz) < fromCentre(mx - ox, mz - oz)) {
                ox = -ox;
                oz = -oz;
            }
            // Sampled every 0.1 m; neighbouring samples that need a rail at about the
            // same height become one rail (a stair's side becomes a few, following it up).
            const n = Math.max(1, Math.round(length / 0.1));
            const side = ox * -tz + oz * tx > 0 ? 1 : -1; // the wall's left is (-tz, tx): push it outward
            let run = null; // { from, low, high }
            const flush = to => {
                if (!run) return;
                const ax = x0 + (x1 - x0) * run.from, az = z0 + (z1 - z0) * run.from;
                const bx = x0 + (x1 - x0) * to, bz = z0 + (z1 - z0) * to;
                physics.wall(ax, az, bx, bz, { bottom: run.low - 0.2, top: run.high + 2, offset: side * WALKER.radius }, tag);
                rails++;
                run = null;
            };
            for (let i = 0; i < n; i++) {
                const t = (i + 0.5) / n;
                const px = x0 + (x1 - x0) * t, pz = z0 + (z1 - z0) * t;
                const h = surface(level, px, pz);
                const qx = px + ox * 0.3, qz = pz + oz * 0.3;
                const beyond = levelAt(qx, qz, h);
                const carriesOn = (beyond !== null && Math.abs(beyond - h) < 0.55) || (h < 0.35 && openGround(qx, qz));
                if (carriesOn || (run && Math.max(run.high, h) - Math.min(run.low, h) > 0.3)) flush(i / n);
                if (carriesOn) continue;
                if (!run) run = { from: i / n, low: h, high: h };
                run.low = Math.min(run.low, h);
                run.high = Math.max(run.high, h);
            }
            flush(1);
        }
    }
    return rails;
}

/** Axis-aligned rooms [u0, v0, u1, v1] in a building's own frame, as boxes shrunk by the walker radius. */
export function addPlanBlocks(physics, plan, rects, { bottom = -1, top = 6 } = {}, tag) {
    const [o0, o1] = plan.world(0, 0), [r0, r1] = plan.world(1, 0);
    const yaw = Math.atan2(-(r1 - o1), r0 - o0);
    for (const [u0, v0, u1, v1] of rects) {
        const [x, z] = plan.world((u0 + u1) / 2, (v0 + v1) / 2);
        physics.box(
            { x, z, yaw, halfWidth: (u1 - u0) / 2 - WALKER.radius, halfDepth: (v1 - v0) / 2 - WALKER.radius, bottom, top },
            tag
        );
    }
}
