import { THREE as T } from '../lib/three.js';
import { SkeletonUtils } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { addHeadFeatures } from './head-features.js';
import { addOutfitLogo } from './outfit-logo.js';

const BASE_URL = '/cutes-base.glb?v=1';
const MODEL_SCALE = 0.91;
const THIN_FACTOR = 0.44;
const HEIGHT_FACTOR = 0.75;
const HEAD_WIDTH = 0.78;
const HEAD_HEIGHT = 0.5;
const HEAD_LIFT = 0.13 / (100 * MODEL_SCALE);

const BAKED = [
    { bone: 'Head', property: 'position', axis: 1, add: HEAD_LIFT },
    { bone: 'Head', property: 'scale', axis: 0, times: HEAD_WIDTH },
    { bone: 'Head', property: 'scale', axis: 1, times: HEAD_HEIGHT }
];
const bake = (value, { add = 0, times = 1 }) => value * times + add;

const RUNNING_HANDS = {
    Walk: { swing: 0.1, lead: 0.02, raise: 0.04, tuck: 0.01, tilt: 0.5 },
    Sprint: { swing: 0.13, lead: 0.20, raise: 0.16, tuck: 0.055, tilt: 0.35, tiltLead: 0.65 }
};
const CORE_UNIT = [100 * MODEL_SCALE * THIN_FACTOR, 100 * MODEL_SCALE, 100 * MODEL_SCALE * THIN_FACTOR];

function strideOf(track, duration) {
    const z = i => track.values[i * 3 + 2];
    let best = { energy: -1 };
    for (let k = 1; k <= 4; k++) {
        let a = 0, b = 0;
        track.times.forEach((t, i) => {
            const w = (2 * Math.PI * k * t) / duration;
            a += z(i) * Math.cos(w);
            b += z(i) * Math.sin(w);
        });
        if (a * a + b * b > best.energy) best = { energy: a * a + b * b, k, phase: Math.atan2(b, a) };
    }
    return t => Math.cos((2 * Math.PI * best.k * t) / duration - best.phase);
}

function bakeRunningHands(gltf) {
    const rest = {};
    gltf.scene.traverse(n => {
        if (n.isBone) rest[n.name] = n;
    });
    const tilt = new T.Quaternion(), axis = new T.Vector3(1, 0, 0), q = new T.Quaternion();
    for (const clip of gltf.animations) {
        const pose = RUNNING_HANDS[clip.name.split('|').pop()];
        if (!pose) continue;
        const track = name => clip.tracks.find(t => t.name === name);
        for (const [hand, foot] of [['HandL', 'FootL'], ['HandR', 'FootR']]) {
            const position = track(hand + '.position'), rotation = track(hand + '.quaternion'), stride = track(foot + '.position');
            if (!position || !stride || !rest[hand]) continue;
            const footForward = strideOf(stride, clip.duration);
            const base = rest[hand].position;
            const side = Math.sign(base.x) || 1;
            position.times.forEach((t, i) => {
                const s = -footForward(t);
                position.values[i * 3] = base.x - (side * pose.tuck) / CORE_UNIT[0];
                position.values[i * 3 + 1] = base.y + (pose.raise + 0.2 * pose.swing * Math.max(0, s)) / CORE_UNIT[1];
                position.values[i * 3 + 2] = base.z + (pose.lead + pose.swing * s) / CORE_UNIT[2];
            });
            rotation?.times.forEach((t, i) => {
                tilt.setFromAxisAngle(axis, -((pose.tiltLead || 0) + pose.tilt * -footForward(t)));
                q.copy(tilt).multiply(rest[hand].quaternion).toArray(rotation.values, i * 4);
            });
        }
    }
    return gltf;
}

function bakeProportions(gltf) {
    gltf.scene.traverse(n => {
        if (!n.isBone) return;
        for (const b of BAKED) if (b.bone === n.name) n[b.property].setComponent(b.axis, bake(n[b.property].getComponent(b.axis), b));
    });
    for (const clip of gltf.animations)
        for (const track of clip.tracks) {
            const [bone, property] = track.name.split('.');
            for (const b of BAKED) {
                if (b.bone !== bone || b.property !== property) continue;
                for (let i = b.axis; i < track.values.length; i += 3) track.values[i] = bake(track.values[i], b);
            }
        }
    return gltf;
}

const DEFAULT_BROW_COLOR = '#3b2b22';
const lookOf = profile => ({
    brows: profile.brows || null,
    browColor: profile.browColor || profile.hairColor || DEFAULT_BROW_COLOR,
    outfitLogo: profile.outfitLogo || null
});

function crownOf(root) {
    root.updateMatrixWorld(true);
    const toRoot = root.matrixWorld.clone().invert();
    const v = new T.Vector3();
    let top = 0;
    root.traverse(mesh => {
        if (!mesh.isSkinnedMesh) return;
        const matrix = toRoot.clone().multiply(mesh.matrixWorld);
        const pos = mesh.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
            v.fromBufferAttribute(pos, i);
            mesh.boneTransform(i, v);
            top = Math.max(top, v.applyMatrix4(matrix).y);
        }
    });
    return top;
}

let basePromise = null;
function loadBase() {
    return (basePromise ||= new T.GLTFLoader().loadAsync(BASE_URL).then(gltf => bakeProportions(bakeRunningHands(gltf))));
}

const partCache = new Map();
function loadPart(url) {
    if (!url) return Promise.resolve(null);
    if (!partCache.has(url)) partCache.set(url, new T.GLTFLoader().loadAsync(url));
    return partCache.get(url);
}

function tintMaterial(material, hex) {
    if (!material || !hex) return;
    material.color.copy(new T.Color(hex).convertSRGBToLinear());
}

function tintPartMaterial(material, hex) {
    if (!material || !hex) return;
    material.map = null;
    material.color.copy(new T.Color(hex).convertSRGBToLinear());
}

function attachPart(parent, bonesByName, sourceMesh, materialName) {
    const srcBones = sourceMesh.skeleton.bones.map(b => b.name);
    const newBones = srcBones.map(name => bonesByName[name]);
    if (newBones.some(b => !b)) {
        console.warn('player-model: missing base bone for part', srcBones.filter((n, i) => !newBones[i]));
        return null;
    }
    const mesh = sourceMesh.clone();
    mesh.geometry = sourceMesh.geometry.clone();
    mesh.material = sourceMesh.material.clone();
    mesh.material.name = materialName;
    mesh.bind(new T.Skeleton(newBones, sourceMesh.skeleton.boneInverses), sourceMesh.bindMatrix);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    parent.add(mesh);
    return mesh;
}

export function createPlayerCharacter(profile) {
    const root = new T.Group();
    root.name = 'Player · ' + profile.name;
    root.userData.staffId = profile.id;

    let disposed = false;
    let mixer = null;
    let actions = {};
    let active = null;

    root.userData.ready = Promise.all([
        loadBase(),
        loadPart(profile.hairFile),
        loadPart(profile.accessoryFile),
        loadPart(profile.outfitFile),
        loadPart(profile.eyesFile)
    ]).then(([baseGltf, hairGltf, accessoryGltf, outfitGltf, eyesGltf]) => {
        if (disposed) return root;

        const rig = SkeletonUtils.clone(baseGltf.scene);
        rig.name = 'CUTES character rig';
        rig.scale.set(MODEL_SCALE * THIN_FACTOR, MODEL_SCALE * HEIGHT_FACTOR, MODEL_SCALE * THIN_FACTOR);
        root.add(rig);
        root.userData.rig = rig;

        const bonesByName = {};
        rig.traverse(n => {
            if (n.isBone) bonesByName[n.name] = n;
        });
        root.userData.bones = bonesByName;

        let bodyMesh = null;
        const toRemove = [];
        rig.traverse(n => {
            if (!n.isMesh) return;
            if (n.name === 'Cube001') {
                toRemove.push(n);
                return;
            }
            bodyMesh = n;
            n.geometry = n.geometry.clone();
            n.material = n.material.clone();
            n.material.name = 'Skin';
            n.castShadow = true;
            n.receiveShadow = true;
            n.frustumCulled = false;
        });
        toRemove.forEach(n => n.parent?.remove(n));
        tintMaterial(bodyMesh?.material, profile.skin);

        const parts = { Hair: [], Accessory: [], Outfit: [], Eyes: [] };
        function attachSlot(slot, gltf, tint) {
            gltf?.scene.traverse(n => {
                if (!n.isSkinnedMesh) return;
                const mesh = attachPart(rig, bonesByName, n, slot);
                if (!mesh) return;
                tintPartMaterial(mesh.material, tint);
                parts[slot].push(mesh);
            });
        }
        attachSlot('Hair', hairGltf, profile.hairColor);
        attachSlot('Accessory', accessoryGltf, profile.accessoryColor);
        attachSlot('Outfit', outfitGltf, profile.outfitColor);
        attachSlot('Eyes', eyesGltf, null);

        let look = lookOf(profile);
        let lookPieces = [];
        function applyLook() {
            for (const piece of lookPieces) {
                piece.parent?.remove(piece);
                piece.traverse(n => {
                    if (!n.isMesh) return;
                    n.geometry.dispose();
                    n.material.dispose();
                });
            }
            lookPieces = [];
            if (look.brows) lookPieces.push(...addHeadFeatures(root, { brows: { segments: look.brows, color: look.browColor } }).pieces);
            const logo = look.outfitLogo && parts.Outfit.length ? addOutfitLogo(root, look.outfitLogo) : null;
            if (logo) lookPieces.push(logo);
        }
        applyLook();
        root.userData.setLook = next => {
            look = lookOf(next);
            root.userData.ready.then(() => disposed || applyLook());
        };

        const pending = {};
        root.userData.setPart = (slot, file, tint) => {
            const token = (pending[slot] = {});
            const done = loadPart(file).then(gltf => {
                if (disposed || pending[slot] !== token) return root;
                for (const mesh of parts[slot]) {
                    mesh.parent?.remove(mesh);
                    mesh.geometry.dispose();
                    mesh.material.dispose();
                }
                parts[slot] = [];
                attachSlot(slot, gltf, tint);
                applyLook();
                return root;
            });
            root.userData.ready = Promise.all([root.userData.ready, done]).then(() => root);
            return done;
        };

        mixer = new T.AnimationMixer(rig);
        for (const clipName of ['Idle', 'Walk', 'Sprint', 'Jump', 'Grounded']) {
            const clip = baseGltf.animations.find(a => a.name.endsWith('|' + clipName));
            if (clip) actions[clipName] = mixer.clipAction(clip);
        }
        if (actions.Sprint) actions.Sprint.timeScale = 2;
        active = actions.Idle;
        active?.play();
        mixer.update(0);

        root.userData.animate = (_controls, dt = 1 / 60, motion = {}) => {
            if (!mixer) return;
            const name =
                motion.grounded === false ? 'Jump' : motion.moving ? (motion.sprinting ? 'Sprint' : 'Walk') : 'Idle';
            const next = actions[name] || actions.Idle;
            if (next && next !== active) {
                next.reset().play();
                if (active) next.crossFadeFrom(active, 0.2, true);
                active = next;
            }
            mixer.update(Math.min(dt, 0.05));
        };
        root.userData.animate(null, 1 / 60, {});
        root.userData.crown = crownOf(root);
        return root;
    });

    root.userData.dispose = () => {
        disposed = true;
        mixer?.stopAllAction();
    };
    return root;
}

function ensureBoneBind(model) {
    const rig = model?.userData?.rig;
    const bones = model?.userData?.bones;
    if (!rig || !bones) return null;
    if (!model.userData._boneBind) {
        model.userData._boneBind = {
            rigScale: rig.scale.clone(),
            headScale: bones.Head?.scale.clone()
        };
    }
    return { rig, bones, bind: model.userData._boneBind };
}

export function applyBodyMorphs(model, body) {
    const ctx = ensureBoneBind(model);
    if (!ctx || !body) return;
    const { rig, bones, bind } = ctx;
    const heightF = 1 + (body.height - 0.5) * 0.3;
    const headF = 1 + (body.headSize - 0.5) * 0.5;
    rig.scale.set(bind.rigScale.x, bind.rigScale.y * heightF, bind.rigScale.z);
    if (bones.Head && bind.headScale) bones.Head.scale.copy(bind.headScale).multiplyScalar(headF);
    model.userData.crown = crownOf(model);
}
