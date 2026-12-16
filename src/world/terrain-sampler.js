import { THREE as T } from '../lib/three.js';
import { campusKind } from './campus-kinds.js';

// Field covers have their own measured relief, sometimes above the base
// lawn and sometimes extending past it. Sample the visible upper surface.
export function createOutdoorSampler(root) {
    const surfaces = [];
    root.traverse(mesh => {
        if (!mesh.isMesh) return;
        if (campusKind(mesh) === 'floor_ground' || /^Site_Cover_/.test(mesh.name) || /^Site_Cover_/.test(mesh.parent?.name))
            surfaces.push(mesh);
    });
    return createTerrainSampler(surfaces);
}

export function createTerrainSampler(meshes, cellSize = 8, maxHeight = Infinity) {
    const cells = new Map(), triangles = [];
    const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3();
    for (const mesh of meshes) {
        mesh.updateWorldMatrix(true, false);
        const p = mesh.geometry.attributes.position, index = mesh.geometry.index;
        for (let i = 0, count = index ? index.count : p.count; i < count; i += 3) {
            a.fromBufferAttribute(p, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld);
            b.fromBufferAttribute(p, index ? index.getX(i + 1) : i + 1).applyMatrix4(mesh.matrixWorld);
            c.fromBufferAttribute(p, index ? index.getX(i + 2) : i + 2).applyMatrix4(mesh.matrixWorld);
            if (Math.max(a.y,b.y,c.y) > maxHeight) continue;
            const det = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z);
            if (Math.abs(det) < 1e-10) continue;
            const id = triangles.length;
            triangles.push([a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, 1 / det]);
            for (let x = Math.floor(Math.min(a.x, b.x, c.x) / cellSize); x <= Math.floor(Math.max(a.x, b.x, c.x) / cellSize); x++) {
                for (let z = Math.floor(Math.min(a.z, b.z, c.z) / cellSize); z <= Math.floor(Math.max(a.z, b.z, c.z) / cellSize); z++) {
                    const key = x + ',' + z;
                    if (!cells.has(key)) cells.set(key, []);
                    cells.get(key).push(id);
                }
            }
        }
    }
    return {
        at(x, z) {
            let highest = null;
            for (const id of cells.get(Math.floor(x / cellSize) + ',' + Math.floor(z / cellSize)) || []) {
                const [ax, ay, az, bx, by, bz, cx, cy, cz, inv] = triangles[id];
                const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) * inv;
                const v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) * inv;
                const w = 1 - u - v;
                if (u < -1e-7 || v < -1e-7 || w < -1e-7) continue;
                const y = u * ay + v * by + w * cy;
                if (highest === null || y > highest) highest = y;
            }
            return highest;
        }
    };
}
