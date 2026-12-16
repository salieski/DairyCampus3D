import { THREE as T } from '../lib/three.js';

// The praktijkstal's floor is the cows' brown slatted floor everywhere, not only on
// the walkways: one sheet over the barn's whole footprint, in the walkway finish of
// BarnFloor_Praktijkstal (its texture, slat direction and size), covering the feed
// alley and the light concrete between. The cubicle beds (0.2 m) stay above it and
// the barn's rooms keep their own floor. A child of the floor, so it is there exactly
// when the praktijkstal is.
const LIFT = 0.05; // m above the slab: clear of the floor finish (0.01–0.03 m) at any distance

/**
 * u and v as affine functions of world x and z, fitted (least squares) to the
 * vertices of one material group: the mapping that group's texture is laid with.
 */
export function fitPlanarUV(geometry, group, matrixWorld = new T.Matrix4()) {
    const { position, uv } = geometry.attributes;
    const index = geometry.index;
    const seen = new Set();
    const p = new T.Vector3();
    // Normal equations for [x z 1] · coef = target.
    const ata = new Array(9).fill(0), atu = [0, 0, 0], atv = [0, 0, 0];
    for (let i = group.start; i < group.start + group.count; i++) {
        const k = index ? index.getX(i) : i;
        if (seen.has(k)) continue;
        seen.add(k);
        p.fromBufferAttribute(position, k).applyMatrix4(matrixWorld);
        const row = [p.x, p.z, 1];
        for (let r = 0; r < 3; r++) {
            for (let c = 0; c < 3; c++) ata[r * 3 + c] += row[r] * row[c];
            atu[r] += row[r] * uv.getX(k);
            atv[r] += row[r] * uv.getY(k);
        }
    }
    if (seen.size < 3) return null;
    const inverse = new T.Matrix3().fromArray(ata).invert();
    const solve = b => new T.Vector3(...b).applyMatrix3(inverse);
    const u = solve(atu), v = solve(atv);
    if (![u.x, u.y, u.z, v.x, v.y, v.z].every(Number.isFinite)) return null;
    return (x, z) => [u.x * x + u.y * z + u.z, v.x * x + v.y * z + v.z];
}

function groupArea(geometry, group) {
    const { position } = geometry.attributes;
    const index = geometry.index;
    const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3();
    let area = 0;
    for (let i = group.start; i + 2 < group.start + group.count; i += 3) {
        const k = j => (index ? index.getX(j) : j);
        a.fromBufferAttribute(position, k(i));
        b.fromBufferAttribute(position, k(i + 1));
        c.fromBufferAttribute(position, k(i + 2));
        area += b.sub(a).cross(c.sub(a)).length() / 2;
    }
    return area;
}

/** The floor-level group (not the raised beds) covering the most ground: the walkways. */
export function walkwayGroup(geometry, bedHeight = 0.1) {
    const { position } = geometry.attributes;
    const index = geometry.index;
    let best = null, bestArea = 0;
    for (const group of geometry.groups) {
        const first = index ? index.getX(group.start) : group.start;
        if (position.getY(first) > bedHeight) continue;
        const area = groupArea(geometry, group);
        if (area > bestArea) [best, bestArea] = [group, area];
    }
    return best;
}

/**
 * Lays the sheet. `outer`: the barn's footprint ring ([x, z] points); `holes`:
 * Box3s (world) of rooms that keep their own floor.
 */
export function addManureFloor({ floor, outer, holes = [] }) {
    if (!floor?.geometry?.attributes.uv || !Array.isArray(floor.material) || !outer || outer.length < 3) return null;
    floor.updateMatrixWorld(true);
    const group = walkwayGroup(floor.geometry);
    const uvAt = group && fitPlanarUV(floor.geometry, group, floor.matrixWorld);
    if (!uvAt) return null;

    // Shape coordinates are (x, -z) so that rotating the shape onto the ground
    // (-90° about x) puts it back at (x, z), facing up.
    const ring = outer[0][0] === outer.at(-1)[0] && outer[0][1] === outer.at(-1)[1] ? outer.slice(0, -1) : outer;
    const shape = new T.Shape(ring.map(([x, z]) => new T.Vector2(x, -z)));
    // A hole touching the outline is dropped by the triangulation: rooms in a corner
    // are pulled 5 cm inside it (that sliver lies under the wall).
    const xs = ring.map(p => p[0]), zs = ring.map(p => p[1]);
    const [minX, maxX, minZ, maxZ] = [Math.min(...xs) + 0.05, Math.max(...xs) - 0.05, Math.min(...zs) + 0.05, Math.max(...zs) - 0.05];
    for (const box of holes) {
        if (!box || box.isEmpty()) continue;
        const x0 = Math.max(box.min.x, minX), x1 = Math.min(box.max.x, maxX);
        const z0 = Math.max(box.min.z, minZ), z1 = Math.min(box.max.z, maxZ);
        if (x0 >= x1 || z0 >= z1) continue;
        shape.holes.push(new T.Path([
            new T.Vector2(x0, -z0), new T.Vector2(x0, -z1), new T.Vector2(x1, -z1), new T.Vector2(x1, -z0)
        ]));
    }
    const geometry = new T.ShapeGeometry(shape);
    geometry.rotateX(-Math.PI / 2);
    geometry.translate(0, LIFT, 0);
    const position = geometry.attributes.position;
    const uv = geometry.attributes.uv;
    for (let i = 0; i < position.count; i++) uv.setXY(i, ...uvAt(position.getX(i), position.getZ(i)));
    uv.needsUpdate = true;
    // Built in world space; the floor is its parent.
    geometry.applyMatrix4(new T.Matrix4().copy(floor.matrixWorld).invert());

    const sheet = new T.Mesh(geometry, floor.material[group.materialIndex]);
    sheet.name = 'BarnFloor_Praktijkstal_Manure';
    sheet.receiveShadow = true;
    floor.add(sheet);
    sheet.updateMatrixWorld(true);
    return sheet;
}
