import { THREE as T } from '../lib/three.js';

let badge = null;
function badgeTexture() {
    if (badge) return badge;
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    ctx.textBaseline = 'alphabetic';
    ctx.font = '900 150px "Arial Black", "Helvetica Neue", Arial, sans-serif';
    ctx.save();
    ctx.translate(256, 150);
    ctx.scale(Math.min(1, 500 / ctx.measureText('DAIRY').width), 1);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#78a83e';
    ctx.fillText('DAIRY', 0, 0);
    ctx.restore();
    ctx.fillStyle = '#00536b';
    ctx.fillRect(8, 164, 496, 76);
    ctx.font = 'bold 62px Arial, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#f1f4ec';
    ctx.fillText('CAMPUS', 490, 224);
    badge = new T.CanvasTexture(canvas);
    badge.encoding = T.sRGBEncoding;
    badge.anisotropy = 4;
    return badge;
}

function bodyWeight(mesh, i, boneIndex) {
    const { skinIndex, skinWeight } = mesh.geometry.attributes;
    let w = 0;
    for (const c of ['getX', 'getY', 'getZ', 'getW']) if (skinIndex[c](i) === boneIndex) w += skinWeight[c](i);
    return w;
}

export function addOutfitLogo(root, { x = 0, height = 0.72, width = 0.12 } = {}) {
    root.updateMatrixWorld(true);
    const body = root.userData.bones?.Body;
    let outfit = null;
    root.traverse(n => {
        if (n.isSkinnedMesh && n.material.name === 'Outfit') outfit = n;
    });
    if (!body || !outfit) return null;

    const toRoot = root.matrixWorld.clone().invert().multiply(outfit.matrixWorld);
    const boneIndex = outfit.skeleton.bones.indexOf(body);
    const pos = outfit.geometry.attributes.position;
    const points = [];
    for (let i = 0; i < pos.count; i++) {
        if (bodyWeight(outfit, i, boneIndex) < 0.9) continue;
        const v = new T.Vector3().fromBufferAttribute(pos, i);
        outfit.boneTransform(i, v);
        points[i] = v.applyMatrix4(toRoot);
    }
    const torso = new T.Box3();
    points.forEach(p => p && torso.expandByPoint(p));
    if (torso.isEmpty()) return null;
    const chestY = torso.min.y + (torso.max.y - torso.min.y) * height;

    const index = outfit.geometry.index;
    const corner = i => (index ? index.getX(i) : i);
    const count = index ? index.count : pos.count;
    const triangles = [];
    const normal = new T.Vector3(), n = new T.Vector3(), e = new T.Vector3();
    for (let i = 0; i < count; i += 3) {
        const tri = [corner(i), corner(i + 1), corner(i + 2)].map(k => points[k]);
        if (tri.some(p => !p)) continue;
        triangles.push(tri);
        const [a, b, c] = tri;
        n.subVectors(b, a).cross(e.subVectors(c, a));
        if (n.z > 0.6 * n.length() && Math.abs((a.y + b.y + c.y) / 3 - chestY) < 0.12) normal.add(n);
    }
    if (normal.lengthSq() === 0) return null;
    normal.normalize();
    const up = new T.Vector3(0, 1, 0).addScaledVector(normal, -normal.y).normalize();
    const right = new T.Vector3().crossVectors(up, normal);

    let low = Infinity, high = -Infinity;
    for (const p of points) {
        if (!p || Math.abs(p.y - chestY) > 0.12) continue;
        low = Math.min(low, p.dot(right));
        high = Math.max(high, p.dot(right));
    }
    const across = (low + high) / 2 + x * Math.max(0, (high - low) / 2 - width / 2);
    const centre = new T.Vector3(0, chestY, 0).addScaledVector(right, across).addScaledVector(normal, 2);
    const direction = normal.clone().negate();
    const ray = new T.Ray(), hit = new T.Vector3();
    let nearest = Infinity;
    for (const [dx, dy] of [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        ray.set(centre.clone().addScaledVector(right, (dx * width) / 2).addScaledVector(up, (dy * width) / 4), direction);
        for (const [a, b, c] of triangles)
            if (ray.intersectTriangle(a, b, c, true, hit)) nearest = Math.min(nearest, hit.distanceTo(ray.origin));
    }
    if (!Number.isFinite(nearest)) return null;
    const at = centre.addScaledVector(direction, nearest - 0.004);

    const geometry = new T.PlaneGeometry(width, width / 2);
    geometry.applyMatrix4(new T.Matrix4().makeBasis(right, up, normal).setPosition(at));
    geometry.applyMatrix4(body.matrixWorld.clone().invert().multiply(root.matrixWorld));
    geometry.computeBoundingSphere();
    const mesh = new T.Mesh(
        geometry,
        new T.MeshStandardMaterial({ map: badgeTexture(), alphaTest: 0.5, roughness: 0.9, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2 })
    );
    mesh.name = 'Outfit logo · Dairy Campus';
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    body.add(mesh);
    return mesh;
}
