import { THREE as T } from '../lib/three.js';
import { clipPolygon } from '../world/mesh-clipping.js';

function skinnedLocal(mesh, toRoot) {
    const pos = mesh.geometry.attributes.position;
    const matrix = toRoot.clone().multiply(mesh.matrixWorld);
    const out = [];
    for (let i = 0; i < pos.count; i++) {
        const v = new T.Vector3().fromBufferAttribute(pos, i);
        mesh.boneTransform(i, v);
        out.push(v.applyMatrix4(matrix));
    }
    return out;
}

function headWeight(mesh, i, headIndex) {
    const { skinIndex, skinWeight } = mesh.geometry.attributes;
    let w = 0;
    for (const c of ['getX', 'getY', 'getZ', 'getW']) if (skinIndex[c](i) === headIndex) w += skinWeight[c](i);
    return w;
}

function headSurface(root) {
    root.updateMatrixWorld(true);
    const head = root.userData.bones?.Head;
    let skin = null, eyes = null;
    root.traverse(n => {
        if (!n.isSkinnedMesh) return;
        if (n.material.name === 'Skin') skin = n;
        if (n.material.name === 'Eyes') eyes = n;
    });
    if (!head || !skin) return null;

    const toRoot = root.matrixWorld.clone().invert();
    const headIndex = skin.skeleton.bones.indexOf(head);
    const world = skinnedLocal(skin, toRoot);
    const onHead = world.map((_, i) => headWeight(skin, i, headIndex) > 0.9);
    const index = skin.geometry.index;
    const corner = i => (index ? index.getX(i) : i);
    const count = index ? index.count : world.length;
    const triangles = [];
    for (let i = 0; i < count; i += 3) {
        const tri = [corner(i), corner(i + 1), corner(i + 2)];
        if (tri.every(v => onHead[v])) triangles.push(tri);
    }

    const key = p => `${Math.round(p.x * 1e4)},${Math.round(p.y * 1e4)},${Math.round(p.z * 1e4)}`;
    const welded = new Map();
    const a = new T.Vector3(), b = new T.Vector3();
    for (const tri of triangles) {
        const [p0, p1, p2] = tri.map(v => world[v]);
        const n = a.subVectors(p1, p0).cross(b.subVectors(p2, p0)).clone();
        for (const v of tri) {
            const k = key(world[v]);
            welded.set(k, (welded.get(k) || new T.Vector3()).add(n));
        }
    }
    const normals = world.map(p => (welded.get(key(p)) || new T.Vector3(0, 1, 0)).clone().normalize());

    const box = new T.Box3();
    triangles.flat().forEach(v => box.expandByPoint(world[v]));
    const eyeBox = new T.Box3();
    if (eyes) skinnedLocal(eyes, toRoot).forEach(p => eyeBox.expandByPoint(p));
    const toHead = head.matrixWorld.clone().invert().multiply(root.matrixWorld);
    return { head, toHead, world, normals, triangles, box, size: box.getSize(new T.Vector3()), mid: (box.min.x + box.max.x) / 2, eyeBox: eyeBox.isEmpty() ? null : eyeBox };
}

const heightOf = (s, p) => (p.y - s.box.min.y) / s.size.y;
const depthOf = (s, p) => (s.box.max.z - p.z) / s.size.z;

function shell(s, keeps, offset) {
    const positions = [];
    const mix = (u, v, t) => ({ p: u.p.clone().lerp(v.p, t), n: u.n.clone().lerp(v.n, t) });
    for (const tri of s.triangles) {
        let poly = tri.map(v => ({ p: s.world[v], n: s.normals[v] }));
        for (const keep of keeps) {
            poly = clipPolygon(poly, v => keep(v.p), mix);
            if (poly.length < 3) break;
        }
        for (let j = 1; j + 1 < poly.length; j++)
            for (const v of [poly[0], poly[j], poly[j + 1]])
                positions.push(...v.p.clone().addScaledVector(v.n.clone().normalize(), offset).toArray());
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geometry.computeVertexNormals();
    return geometry;
}

function boxes(list) {
    const positions = [], normals = [];
    for (const [x, y, z, sx, sy, sz, rotZ = 0] of list) {
        const g = new T.BoxGeometry(sx, sy, sz).toNonIndexed();
        if (rotZ) g.rotateZ(rotZ);
        g.translate(x, y, z);
        positions.push(...g.attributes.position.array);
        normals.push(...g.attributes.normal.array);
        g.dispose();
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
    return geometry;
}

function material(color, extra = {}) {
    return new T.MeshStandardMaterial({ color: new T.Color(color).convertSRGBToLinear(), roughness: 0.85, metalness: 0, ...extra });
}

function crop(s, { color, front, back, offset = 0.012 }) {
    const g = shell(s, [p => heightOf(s, p) - (front + (back - front) * depthOf(s, p))], offset);
    return new T.Mesh(g, material(color, { side: T.DoubleSide }));
}

function beard(s, { color, top = 0.37, reach = 0.55, offset = 0.006 }) {
    const g = shell(s, [p => top - heightOf(s, p), p => reach - depthOf(s, p)], offset);
    return new T.Mesh(g, material(color, { side: T.DoubleSide }));
}

function eyesOf(s) {
    return s.eyeBox || new T.Box3(
        new T.Vector3(s.mid - s.size.x * 0.27, s.box.min.y + s.size.y * 0.42, s.box.max.z),
        new T.Vector3(s.mid + s.size.x * 0.27, s.box.min.y + s.size.y * 0.65, s.box.max.z)
    );
}

function brows(s, { color, segments, lift = 0.035 }) {
    const e = eyesOf(s);
    const half = (e.max.x - e.min.x) / 2, mid = (e.min.x + e.max.x) / 2;
    const inner = half * 0.12, span = half * 0.9;
    const y = e.max.y + lift, z = e.max.z + 0.001;
    const parts = [];
    for (const sign of [-1, 1])
        for (const [u0, v0, u1, v1, thickness] of segments) {
            const x0 = mid + sign * (inner + span * u0), x1 = mid + sign * (inner + span * u1);
            const length = Math.hypot(x1 - x0, v1 - v0) + thickness * 0.3;
            parts.push([(x0 + x1) / 2, y + (v0 + v1) / 2, z, length, thickness, 0.014, Math.atan2(v1 - v0, x1 - x0)]);
        }
    return new T.Mesh(boxes(parts), material(color));
}

function glasses(s, { frame, rim = 0.012, brow = rim }) {
    const e = eyesOf(s);
    const half = (e.max.x - e.min.x) / 2, mid = (e.min.x + e.max.x) / 2;
    const cy = (e.min.y + e.max.y) / 2;
    const lensW = half * 0.82, lensH = (e.max.y - e.min.y) * 0.78, cx = half * 0.56;
    const z = e.max.z + 0.008, depth = 0.012;
    const hinge = cy + lensH / 2 - rim;
    const side = s.size.x * 0.45;
    const ear = s.box.min.z + s.size.z * 0.45;
    const parts = [];
    for (const sign of [-1, 1]) {
        const x = mid + sign * cx, outer = cx + lensW / 2 + rim;
        parts.push(
            [x, cy + (lensH + brow) / 2, z, lensW + 2 * rim, brow, depth],
            [x, cy - (lensH + rim) / 2, z, lensW + 2 * rim, rim, depth],
            [x - sign * (lensW + rim) / 2, cy, z, rim, lensH, depth],
            [x + sign * (lensW + rim) / 2, cy, z, rim, lensH, depth],
            [s.mid + sign * (outer + side) / 2, hinge, z, side - outer + rim, rim, depth],
            [s.mid + sign * side, hinge, (z + ear) / 2, rim, rim, z - ear]
        );
    }
    parts.push([mid, hinge, z, 2 * (cx - lensW / 2 - rim) + 0.004, rim, depth]);
    const group = new T.Group();
    group.add(new T.Mesh(boxes(parts), material(frame, { roughness: 0.45 })));
    group.add(new T.Mesh(
        boxes([-1, 1].map(sign => [mid + sign * cx, cy, z - 0.002, lensW, lensH, 0.002])),
        new T.MeshBasicMaterial({ color: 0xe4f3ff, transparent: true, opacity: 0.22, depthWrite: false })
    ));
    return group;
}

function ponytail(s, { color, tie = '#2f5d9a', at = 0.66 }) {
    const y = s.box.min.y + s.size.y * at;
    const z = s.box.min.z - 0.02;
    const w = s.size.x, h = s.size.y, x = s.mid;
    const group = new T.Group();
    group.add(new T.Mesh(boxes([
        [x, y - h * 0.08, z - 0.05, w * 0.34, h * 0.18, 0.1],
        [x, y - h * 0.22, z - 0.085, w * 0.28, h * 0.16, 0.085],
        [x, y - h * 0.35, z - 0.1, w * 0.2, h * 0.12, 0.07]
    ]), material(color)));
    group.add(new T.Mesh(boxes([[x, y + h * 0.02, z - 0.012, w * 0.3, h * 0.055, 0.05]]), material(tie)));
    return group;
}

const BUILDERS = { brows, crop, beard, glasses, ponytail };

export function addHeadFeatures(root, features = {}) {
    const s = headSurface(root);
    if (!s) return { pieces: [], headBox: null };
    const added = [];
    for (const [name, options] of Object.entries(features)) {
        if (!options || !BUILDERS[name]) continue;
        const piece = BUILDERS[name](s, options);
        piece.name = 'Head feature · ' + name;
        piece.traverse(n => {
            if (!n.isMesh) return;
            n.geometry.applyMatrix4(s.toHead);
            n.geometry.computeBoundingSphere();
            n.castShadow = !n.material.transparent;
            n.receiveShadow = true;
            n.frustumCulled = false;
        });
        s.head.add(piece);
        added.push(piece);
    }
    return { pieces: added, headBox: s.box };
}
