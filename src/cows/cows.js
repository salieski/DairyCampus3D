import { THREE as T } from '../lib/three.js';
import { createHerd, HERD } from './herd.js';
import { createCowDetails } from './cow-details.js';
import { splitCow, cowJoints, partMatrix } from './cow-rig.js';
import { placeCows, constrainToPen } from './cow-placement.js';
import { feedRowsFromZones } from '../world/feed-rows.js';

// The campus herd (herd.js) drawn as instanced cows: one instanced mesh per pose,
// coat and rigid part (cow-rig.js), the near ones outlined, the far ones from a
// decimated model. The herd is rebuilt when the research barn's variant changes.

// Cows step aside for people: a body is kept this far (m, centre to centre) from anyone walking.
const PERSON_CLEAR = 1.7;
const POSES = [['standing', 'cow.glb'], ['lying', 'cow_lying.glb'], ['eating', 'cow_eating.glb']];
const COATS = ['brown', 'black'];

export function createCows(campus, { camera, canvas, canSelect = () => true, getAvatar, getPeople = () => [], size = HERD.size }) {
    const root = new T.Group();
    root.name = 'Campus cows';
    campus.root.add(root);

    const groups = {};
    const capacity = size + 50;
    const dummy = new T.Object3D();
    const partM = new T.Matrix4();
    // Cows are drawn when in view and within DRAW_DISTANCE m; outlined within OUTLINE_DISTANCE m.
    const DRAW_DISTANCE = 220, OUTLINE_DISTANCE = 45;
    const frustum = new T.Frustum(), projView = new T.Matrix4(), cowSphere = new T.Sphere(new T.Vector3(), 2.6);
    // Feed fence lines per zone list (the zone arrays are swapped with the barn variant).
    const fenceCache = new WeakMap();
    const fencesOf = zones => {
        if (!zones) return null;
        if (!fenceCache.has(zones)) fenceCache.set(zones, feedRowsFromZones(zones).map(({ fx, fz, nx, nz, ax, az, length }) => ({ fx, fz, nx, nz, ax, az, length })));
        return fenceCache.get(zones);
    };
    let clock = 0;
    let assetReady = false;
    let assetError = false;
    let herd = null, herdVariant = null;

    const blackCoat = new T.TextureLoader().load('/cow_black.jpg');
    blackCoat.flipY = false;
    blackCoat.encoding = T.sRGBEncoding;

    // Both coats use the same shape: parse and split each pose once, then share
    // its immutable part geometry. Instance transforms and materials stay separate.
    // Far cows use a decimated copy of each pose (name-lod.glb, 15 % of the triangles).
    for (const [pose, file] of POSES) {
        for (const coat of COATS) groups[pose + ':' + coat] = { parts: [], farParts: [], ids: [], farIds: [], ready: false };
        const addParts = (gltf, far) => {
            gltf.scene.updateMatrixWorld(true);
            gltf.scene.traverse(node => {
                if (!node.isMesh) return;
                const geometry = node.geometry.clone().applyMatrix4(node.matrixWorld);
                if (!geometry.attributes.normal) geometry.computeVertexNormals();
                const parts = splitCow(geometry, pose);
                geometry.dispose();
                for (const coat of COATS) {
                    const key = pose + ':' + coat;
                    let material = node.material;
                    if (coat === 'black' && material.map) {
                        material = material.clone();
                        material.map = blackCoat;
                    }
                    for (const { part, geometry: piece, pivot } of parts) {
                        const mesh = new T.InstancedMesh(piece, material, capacity);
                        mesh.count = 0;
                        mesh.frustumCulled = false;
                        mesh.receiveShadow = true;
                        mesh.name = `Cow ${pose} (${coat}) ${part}${far ? ' far' : ''}`;
                        Object.assign(mesh.userData, { campusCow: true, pose: key, part, pivot, far });
                        root.add(mesh);
                        groups[key][far ? 'farParts' : 'parts'].push(mesh);
                    }
                }
            });
        };
        new T.GLTFLoader().load('/' + file, gltf => {
            addParts(gltf, false);
            for (const coat of COATS) groups[pose + ':' + coat].ready = true;
            assetReady = Object.values(groups).every(g => g.ready);
        }, undefined, () => { assetError = true; });
        // Optional: without it, far cows use the full model.
        new T.GLTFLoader().load('/' + file.replace(/\.glb$/, '-lod.glb'), gltf => addParts(gltf, true), undefined, () => {});
    }

    // Route grids per zone list: built once per barn and variant (walls come from the campus colliders).
    const gridCache = new WeakMap();
    function buildHerd() {
        const footprints = new Map((campus.layout?.barns || []).map(b => [b.id, b.footprint?.outer]));
        const barns = campus.barnInteriors.interiors
            .filter(i => i.behaviourZones?.length)
            .map(i => ({ id: i.id, zones: i.behaviourZones, footprint: footprints.get(i.id), blocked: campus.colliders ? (x, z) => campus.colliders.blocked(x, 0, z) : null }));
        return createHerd({ barns, size, gridCache });
    }

    let hiddenBox = null;
    const THINK_EVERY = 0.1; // s between placement passes
    let thinkIn = 0, frame = 0, placement = new Map();
    const details = createCowDetails({ campus, root, herd: () => herd, groups, camera, canvas, canSelect, getAvatar });

    const cleanup = () => details.dispose();
    window.addEventListener('pagehide', cleanup);
    if (import.meta.hot) import.meta.hot.dispose(cleanup);

    const draw = new Map(); // cow id -> what is drawn: body position, yaw, floor, gait

    return {
        root, groups, details,
        /** The herd now (null until the campus has loaded). */
        herd: () => herd,
        /** Every cow, or an empty list before the herd exists. */
        all: () => herd?.cows || [],
        hideWithin(box) {
            hiddenBox = box;
        },
        state: () => ({
            cows: herd?.size || 0,
            capacity: herd?.capacity || 0,
            barns: herd?.barns || [],
            selectedCow: details.selected(),
            behaviours: Object.fromEntries(['lying', 'eating', 'walking', 'standing'].map(a => [a, (herd?.cows || []).filter(c => c.activity === a).length])),
            assetReady, assetError
        }),
        update(dt, now = Date.now()) {
            const interiors = campus.barnInteriors?.interiors || [];
            if (campus.loaded && interiors.some(i => i.behaviourZones?.length) && (!herd || herdVariant !== campus.barnVariant)) {
                herd = buildHerd();
                herdVariant = campus.barnVariant;
                draw.clear();
                placement = new Map();
                thinkIn = 0;
            }
            root.visible = assetReady && !!herd;
            if (!herd) return;
            herd.update(now);
            clock += Math.min(dt, 0.1);
            frame++;

            // Cubicle cows lie in their own cubicle; the rest are kept out of each other
            // and behind the feed fences, ten times a second.
            thinkIn -= dt;
            if (thinkIn <= 0) {
                thinkIn = THINK_EVERY;
                placement = placeCows(herd.cows.map(c => ({
                    id: c.id, x: c.x, z: c.z, yaw: c.yaw, slot: c.slot, activity: c.activity,
                    fences: c.activity === 'walking' || c.activity === 'eating' ? fencesOf(interiors.find(i => i.id === c.barn)?.behaviourZones) : null
                })));
            }

            const k = 1 - Math.exp(-Math.min(dt, .1) * 5);
            const people = getPeople();
            // Only cows in view get an instance slot, nearest first, so the outline
            // (which shares the instance matrices) is drawn for the near ones only.
            projView.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
            frustum.setFromProjectionMatrix(projView);
            const near = [], far = [];
            for (const cow of herd.cows) {
                const pose = cow.activity === 'lying' || cow.activity === 'eating' ? cow.activity : 'standing';
                const group = groups[pose + ':' + cow.coat];
                if (!group.ready) continue;
                if (hiddenBox && cow.x >= hiddenBox.min.x && cow.x <= hiddenBox.max.x && cow.z >= hiddenBox.min.z && cow.z <= hiddenBox.max.z) continue;
                // Placement is ten times a second: a walking cow uses it as an offset on where she is now.
                const placed = placement.get(cow.id);
                let target = { x: cow.x + (placed ? placed.x - placed.fromX : 0), z: cow.z + (placed ? placed.z - placed.fromZ : 0), yaw: cow.yaw };
                if (cow.activity !== 'lying' && cow.activity !== 'eating')
                    for (const p of people) {
                        const dx = target.x - p.x, dz = target.z - p.z, d = Math.hypot(dx, dz);
                        if (d < PERSON_CLEAR && d > 1e-3) target = { ...target, x: p.x + (dx / d) * PERSON_CLEAR, z: p.z + (dz / d) * PERSON_CLEAR };
                    }
                let d = draw.get(cow.id);
                if (!d || Math.hypot(target.x - d.x, target.z - d.z) > 4) {
                    d = { x: target.x, z: target.z, yaw: target.yaw, floor: cow.height, gait: 0, walk: 0, index: draw.size, lastX: target.x, lastZ: target.z, partPose: null };
                    draw.set(cow.id, d);
                } else {
                    d.x += (target.x - d.x) * k;
                    d.z += (target.z - d.z) * k;
                    d.yaw += Math.atan2(Math.sin(target.yaw - d.yaw), Math.cos(target.yaw - d.yaw)) * k;
                }
                constrainToPen(d, cow.home.zone.pen, pose);
                d.floor += (cow.height - d.floor) * k;
                d.gait += Math.hypot(d.x - d.lastX, d.z - d.lastZ) * 3.4;
                d.lastX = d.x;
                d.lastZ = d.z;
                d.walk += ((cow.activity === 'walking' ? 1 : 0) - d.walk) * (1 - Math.exp(-Math.min(dt, .1) * 4));

                const dx = d.x - camera.position.x, dz = d.z - camera.position.z;
                const d2 = dx * dx + dz * dz;
                cowSphere.center.set(d.x, d.floor + 0.8, d.z);
                if (d2 > DRAW_DISTANCE * DRAW_DISTANCE || !frustum.intersectsSphere(cowSphere)) continue;
                (d2 < OUTLINE_DISTANCE * OUTLINE_DISTANCE ? near : far).push({ cow, d, group, pose, d2 });
            }

            for (const g of Object.values(groups)) {
                g.ids.length = 0;
                g.farIds.length = 0;
                g.outlined = 0;
            }
            for (const list of [near, far]) {
                for (const { cow, d, group, pose, d2 } of list) {
                    // Near cows: the full model (outlined); far cows: the decimated one, once loaded.
                    const lod = list === far && group.farParts.length > 0;
                    const parts = lod ? group.farParts : group.parts;
                    const ids = lod ? group.farIds : group.ids;
                    if (ids.length >= capacity) continue;
                    const slot = ids.length;
                    ids.push(cow.id);
                    if (list === near) group.outlined++;
                    // Far from the camera the legs and head only need a new pose every fourth frame.
                    const fresh = d2 <= 4900 || !d.partPose || d.partPose.group !== group || (frame + d.index) % 4 === 0;
                    if (fresh) {
                        const bob = Math.abs(Math.sin(d.gait)) * .035 * d.walk;
                        const sway = Math.sin(d.gait) * .025 * d.walk;
                        dummy.position.set(d.x, .02 + d.floor + bob, d.z);
                        dummy.rotation.set(Math.cos(d.gait * 2) * .012 * d.walk, d.yaw, sway);
                        dummy.scale.setScalar(1);
                        dummy.updateMatrix();
                        const joints = cowJoints(cow.id, pose, { time: clock, gait: d.gait, walk: d.walk });
                        d.partPose ||= { group: null, matrices: {} };
                        d.partPose.group = group;
                        for (const mesh of group.parts) {
                            const { part, pivot } = mesh.userData;
                            if (part === 'head') partMatrix(partM, dummy.matrix, pivot, joints.head[0], joints.head[1]);
                            else if (part in joints.legs) partMatrix(partM, dummy.matrix, pivot, joints.legs[part], 0);
                            else partM.copy(dummy.matrix);
                            (d.partPose.matrices[part] ||= new T.Matrix4()).copy(partM);
                        }
                    }
                    for (const mesh of parts) {
                        const m = d.partPose.matrices[mesh.userData.part];
                        if (m) mesh.setMatrixAt(slot, m);
                    }
                    cow.drawn = d;
                }
            }

            for (const g of Object.values(groups)) {
                for (const mesh of [...g.parts, ...g.farParts]) {
                    mesh.count = mesh.userData.far ? g.farIds.length : g.ids.length;
                    mesh.instanceMatrix.needsUpdate = true;
                    for (const child of mesh.children) {
                        if (child.isInstancedMesh && child.userData.campusInk) child.count = mesh.userData.far ? 0 : g.outlined;
                    }
                }
            }
            details.update(now);
        }
    };
}
