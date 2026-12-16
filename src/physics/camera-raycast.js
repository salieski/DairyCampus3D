import { THREE } from '../lib/three.js';

// Camera collision rays are a few metres long, but Raycaster's sphere test uses the
// infinite ray, so merged campus meshes (all silos in one 100k-triangle mesh) got a
// full triangle walk every frame. Candidates are prefiltered by world box against the
// segment, and big meshes are split once into static 4 m chunks that are raycast instead.
const CHUNK_TRIANGLES = 20000;
const CHUNK_SIZE = 4;
const segmentBox = new THREE.Box3();
const worldBox = new THREE.Box3();

function raycastChunks(mesh) {
    if (mesh.userData.cameraChunks !== undefined) return mesh.userData.cameraChunks;
    const geometry = mesh.geometry;
    const position = geometry?.attributes?.position;
    const index = geometry?.index;
    const triangles = position ? (index ? index.count : position.count) / 3 : 0;
    if (triangles < CHUNK_TRIANGLES || geometry.groups?.length > 1 || Array.isArray(mesh.material)) return (mesh.userData.cameraChunks = null);
    mesh.updateMatrixWorld(true);
    const cells = new Map();
    const v = new THREE.Vector3();
    for (let t = 0; t < triangles; t++) {
        let cx = 0, cy = 0, cz = 0;
        for (let k = 0; k < 3; k++) {
            v.fromBufferAttribute(position, index ? index.getX(t * 3 + k) : t * 3 + k).applyMatrix4(mesh.matrixWorld);
            cx += v.x / 3;
            cy += v.y / 3;
            cz += v.z / 3;
        }
        const key = Math.floor(cx / CHUNK_SIZE) + ',' + Math.floor(cy / CHUNK_SIZE) + ',' + Math.floor(cz / CHUNK_SIZE);
        let list = cells.get(key);
        if (!list) cells.set(key, (list = []));
        for (let k = 0; k < 3; k++) list.push(index ? index.getX(t * 3 + k) : t * 3 + k);
    }
    mesh.userData.cameraChunks = [...cells.values()].map(ids => {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', position);
        g.setIndex(ids);
        // computeBoundingBox() reads every vertex of the shared attribute, not the
        // chunk's own triangles, so the bounds are built from the index here.
        const local = new THREE.Box3();
        for (const i of ids) local.expandByPoint(v.fromBufferAttribute(position, i));
        g.boundingBox = local;
        g.boundingSphere = local.getBoundingSphere(new THREE.Sphere());
        const chunk = new THREE.Mesh(g, mesh.material);
        chunk.matrixAutoUpdate = false;
        chunk.matrixWorld.copy(mesh.matrixWorld);
        chunk.userData.box = local.clone().applyMatrix4(mesh.matrixWorld);
        return chunk;
    });
    return mesh.userData.cameraChunks;
}

/** The visible meshes (or chunks of big ones) whose world box touches the from→to segment. */
export function segmentCandidates(list, from, to, margin = 0.3) {
    segmentBox.makeEmpty().expandByPoint(from).expandByPoint(to).expandByScalar(margin);
    const out = [];
    for (const obj of list) {
        let p = obj;
        while (p && p.visible) p = p.parent;
        if (p) continue;
        // Clearance proxies (the Lely robots) have no geometry, only their own cheap raycast.
        if (!obj.geometry) {
            out.push(obj);
            continue;
        }
        if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
        if (!worldBox.copy(obj.geometry.boundingBox).applyMatrix4(obj.matrixWorld).intersectsBox(segmentBox)) continue;
        const chunks = raycastChunks(obj);
        if (!chunks) out.push(obj);
        else for (const c of chunks) if (c.userData.box.intersectsBox(segmentBox)) out.push(c);
    }
    return out;
}
