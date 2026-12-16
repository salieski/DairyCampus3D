import { indexPieces } from '../render/exact-index.js';
import { THREE as T } from '../lib/three.js';

// The cow models are single static meshes per pose. To animate 500
// instanced cows cheaply they are cut into rigid parts (body, head and neck,
// four lower legs), each drawn as its own instanced mesh and rotated about a
// pivot. The cuts sit where the motion is small (neck root, knees), so the
// seams stay closed at the angles used here. Model space: +Z is forward
// (head), +Y up, origin mid-body on the floor.

// Lower-leg columns, measured from the hoof vertices of the standing model.
const LEGS = Object.freeze({
    LF: { x: -0.133, z: 0.239, phase: 0 },
    RF: { x: 0.133, z: 0.239, phase: Math.PI },
    LB: { x: -0.19, z: -1.082, phase: Math.PI },
    RB: { x: 0.19, z: -1.082, phase: 0 }
});
const KNEE = 0.62;
const LEG_RADIUS = 0.2;

// Where the head and neck part starts, and the neck root it turns about.
const HEAD = Object.freeze({
    standing: { from: 0.55, pivot: [0, 1.2, 0.45] },
    eating: { from: 0.5, pivot: [0, 1.25, 0.42] },
    lying: { from: 0.72, pivot: [0, 0.85, 0.6], minY: 0.4 }
});

/** Which part a triangle (by its centroid) belongs to. */
export function classify(pose, x, y, z) {
    if (pose !== 'lying' && y < KNEE) {
        for (const [name, leg] of Object.entries(LEGS)) if (Math.hypot(x - leg.x, z - leg.z) < LEG_RADIUS) return name;
    }
    const head = HEAD[pose];
    if (z > head.from && y > (head.minY ?? 0.3)) return 'head';
    return 'body';
}

/** Splits a pose geometry into { part: geometry } plus each part's pivot. */
export function splitCow(geometry, pose) {
    const source = geometry.index ? geometry.toNonIndexed() : geometry;
    if (pose === 'eating') {
        // Extend the lowered neck progressively from the shoulders. Both LODs
        // share this bind pose, with the forelegs still on the pen side.
        const p=source.attributes.position;
        for(let i=0;i<p.count;i++) {
            const z=p.getZ(i), y=p.getY(i);
            const reach=T.MathUtils.smoothstep(z,.39,.77);
            const neck=T.MathUtils.smoothstep(z,.4,.55)*(1-T.MathUtils.smoothstep(z,.58,.75));
            // Narrow the vertical profile at the crossbars, then dip beyond them.
            p.setZ(i,z+.225*reach);
            p.setY(i,y+(.97-y)*neck*.39-.206*T.MathUtils.smoothstep(z,.59,.78));
        }
    }
    const names = Object.keys(source.attributes);
    const buckets = new Map();
    const pos = source.attributes.position;
    for (let i = 0; i < pos.count; i += 3) {
        const cx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3;
        const cy = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3;
        const cz = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
        const part = classify(pose, cx, cy, cz);
        if (!buckets.has(part)) buckets.set(part, []);
        buckets.get(part).push(i);
    }
    const parts = [];
    for (const [part, starts] of buckets) {
        const g = new T.BufferGeometry();
        for (const name of names) {
            const a = source.attributes[name];
            const out = new Float32Array(starts.length * 3 * a.itemSize);
            let o = 0;
            for (const s of starts) for (let v = 0; v < 3; v++) for (let c = 0; c < a.itemSize; c++) out[o++] = a.array[(s + v) * a.itemSize + c];
            g.setAttribute(name, new T.BufferAttribute(out, a.itemSize, a.normalized));
        }
        indexPieces(g, T.BufferAttribute);
        const pivot = part === 'head' ? HEAD[pose].pivot : LEGS[part] ? [LEGS[part].x, KNEE, LEGS[part].z] : null;
        parts.push({ part, geometry: g, pivot });
    }
    return parts;
}

const hash = id => {
    let h = 2166136261;
    for (const c of String(id)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    return ((h >>> 0) % 10000) / 10000;
};

/**
 * Joint angles for one cow at time `time` (seconds): { head: [pitch, yaw],
 * legs: { LF: pitch, … } }. Walking swings the legs in a diagonal gait with a
 * nodding head; eating sweeps the head along the feed; standing and lying
 * cows look around now and then. Deterministic per cow id.
 */
export function cowJoints(id, pose, { time, gait = 0, walk = 0 }) {
    const seed = hash(id) * 100;
    const look = Math.sin(time * 0.23 + seed) * Math.max(0, Math.sin(time * 0.07 + seed * 1.7));
    let pitch = 0, yaw = 0;
    if (pose === 'eating') {
        pitch = 0.035 + Math.sin(time * 1.9 + seed) * 0.035; // chewing and pulling at the feed
        yaw = Math.sin(time * 0.55 + seed) * 0.07; // sweeping the head along the fence
    } else if (pose === 'lying') {
        pitch = Math.sin(time * 1.3 + seed) * 0.015; // chewing the cud
        yaw = look * 0.35;
    } else {
        pitch = Math.sin(gait * 2) * 0.05 * walk;
        yaw = look * 0.4 * (1 - walk);
    }
    const legs = {};
    for (const [name, leg] of Object.entries(LEGS)) legs[name] = pose === 'lying' ? 0 : Math.sin(gait + leg.phase) * 0.34 * walk;
    return { head: [pitch, yaw], legs };
}

const pivotM = new T.Matrix4(), rotM = new T.Matrix4(), backM = new T.Matrix4(), euler = new T.Euler();
/** out = base · T(pivot) · R(pitch, yaw) · T(-pivot) */
export function partMatrix(out, base, pivot, pitch, yaw) {
    if (!pivot || (!pitch && !yaw)) return out.copy(base);
    pivotM.makeTranslation(pivot[0], pivot[1], pivot[2]);
    rotM.makeRotationFromEuler(euler.set(pitch, yaw, 0, 'YXZ'));
    backM.makeTranslation(-pivot[0], -pivot[1], -pivot[2]);
    return out.copy(base).multiply(pivotM).multiply(rotM).multiply(backM);
}
