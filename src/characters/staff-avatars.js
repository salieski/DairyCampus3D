import { THREE as T } from '../lib/three.js';
import { SkeletonUtils } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { STAFF, likeness, MODELS } from '../data/staff-characters.js';
import { createModelCharacter } from './staff-models.js';
import { createPlayerCharacter } from './player-model.js';

let sourcePromise;
export function loadStaffBase() {
    return (sourcePromise ||= new T.GLTFLoader().loadAsync('/staff-base.glb?v=3'));
}

const modelScale = 1.8 / 5.5353;
const hairColors = {
    silver: '#a9a8a2',
    brown: '#5b4235',
    ash: '#7d7168',
    blond: '#baa16d',
    sand: '#968061',
    dark: '#352d28'
};

export function createStaffCharacter(profile) {
    if (profile.id === 'template-male' || profile.id === 'template-female') return createPlayerCharacter(profile);
    if (MODELS[profile.id]) return createModelCharacter(profile);
    const root = new T.Group();
    root.name = 'Medewerker · ' + profile.name;
    root.userData.staffId = profile.id;

    let disposed = false;
    let mixer = null;
    let active = null;
    let rig = null;
    let elapsed = 0;
    const shape = profile.shape || likeness[STAFF.indexOf(profile)] || likeness[0];
    const [faceWidth, faceLength, jaw, nose, build, smile] = shape;

    root.userData.ready = loadStaffBase().then(gltf => {
        if (disposed) return root;

        rig = SkeletonUtils.clone(gltf.scene);
        rig.name = 'Supplied animated character base';
        rig.scale.setScalar(modelScale);
        rig.position.y = 0.008;
        root.add(rig);

        const bones = {};
        rig.traverse(n => {
            if (n.isBone) bones[n.name] = n;
        });

        const sourceMesh = (() => {
            let m;
            rig.traverse(n => {
                if (n.isSkinnedMesh && !m) m = n;
            });
            return m;
        })();
        sourceMesh.skeleton.pose();
        rig.updateMatrixWorld(true);

        const headIndex = sourceMesh.skeleton.bones.findIndex(b => b.name === 'Head');
        const headInverse = sourceMesh.skeleton.boneInverses[headIndex].clone();
        const fromHead = headInverse.clone().invert();
        const meter = 69.18270874 * modelScale;
        const point = new T.Vector3();

        rig.traverse(mesh => {
            if (!mesh.isMesh) return;
            mesh.geometry = mesh.geometry.clone();
            const region = mesh.material.name;
            const materialColors = {
                Skin: profile.skin,
                Hair: profile.hairColor || hairColors[profile.hair],
                Polo: profile.light ? '#adc3cf' : '#204b6b',
                Forearm: profile.light ? '#adc3cf' : profile.skin,
                Trousers: '#354650',
                Shoes: '#303838'
            };
            mesh.material = new T.MeshToonMaterial({
                color: new T.Color(materialColors[region] || profile.skin).convertSRGBToLinear(),
                skinning: !!mesh.isSkinnedMesh
            });
            mesh.material.name = region;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            mesh.frustumCulled = false;

            const attr = mesh.geometry.attributes.position;
            for (let i = 0; i < attr.count; i++) {
                point.fromBufferAttribute(attr, i);
                const y = point.y * 69.18270874;
                if (y > 4.45) {
                    point.applyMatrix4(headInverse).multiplyScalar(meter);
                    const lower = T.MathUtils.clamp((0.12 - point.y) / 0.18, 0, 1);
                    point.x *= faceWidth * (1 + (jaw - 1) * lower);
                    point.y = 0.11 + (point.y - 0.11) * faceLength;
                    if (point.z > 0.07) point.z = 0.07 + (point.z - 0.07) * nose;
                    if (['bald', 'receding'].includes(profile.style) && point.y > 0.21)
                        point.y = 0.21 + (point.y - 0.21) * 0.4;
                    point.divideScalar(meter).applyMatrix4(fromHead);
                } else if (y > 2.7 && y < 4.3) {
                    point.z *= build;
                    point.x *= 1 + (build - 1) * 0.8;
                }
                attr.setXYZ(i, point.x, point.y, point.z);
            }
            attr.needsUpdate = true;
            mesh.geometry.computeVertexNormals();
            if (region === 'Hair' && profile.style === 'bald')
                mesh.material.color.set(profile.skin).convertSRGBToLinear();
        });

        const face = new T.Group();
        face.scale.setScalar(1 / meter);
        bones.Head.add(face);

        const mat = c => new T.MeshToonMaterial({ color: new T.Color(c).convertSRGBToLinear() });
        const hair = mat(profile.hairColor || hairColors[profile.hair] || hairColors.brown);
        hair.name = 'Hair';
        const ink = mat('#344044');
        const skin = mat(profile.skin);
        const lip = mat('#94695d');
        const white = mat('#efebde');
        const iris = mat(profile.eyeColor || '#687579');
        iris.name = 'Eyes';

        function oval(parent, m, x, y, z, sx, sy, sz) {
            const o = new T.Mesh(new T.SphereGeometry(1, 16, 10), m);
            o.position.set(x, y, z);
            o.scale.set(sx, sy, sz);
            parent.add(o);
            return o;
        }
        function line(points, r, material, parent = face) {
            const curve = new T.CatmullRomCurve3(points.map(p => new T.Vector3(...p)));
            const m = new T.Mesh(new T.TubeGeometry(curve, 16, r, 6, false), material);
            parent.add(m);
            return m;
        }

        for (const side of [-1, 1]) {
            const x = side * 0.048 * faceWidth;
            oval(face, white, x, 0.145 * faceLength, 0.119, 0.027, 0.015, 0.009);
            oval(face, iris, x, 0.145 * faceLength, 0.129, 0.009, 0.011, 0.004);
            oval(face, ink, x, 0.145 * faceLength, 0.133, 0.0045, 0.008, 0.003);
            oval(face, white, x - 0.002, 0.149 * faceLength, 0.136, 0.0025, 0.0025, 0.002);
            line(
                [
                    [x - 0.025, 0.174 * faceLength, 0.115],
                    [x, 0.181 * faceLength, 0.12],
                    [x + 0.025, 0.175 * faceLength, 0.113]
                ],
                0.0035,
                hair
            );
        }
        line(
            [
                [-0.035, 0.052, 0.109],
                [0, 0.04 - smile * 0.007, 0.116],
                [0.035, 0.052, 0.109]
            ],
            0.003,
            lip
        );
        if (smile > 0.9)
            line(
                [
                    [-0.026, 0.05, 0.114],
                    [0, 0.044, 0.119],
                    [0.026, 0.05, 0.114]
                ],
                0.0028,
                white
            );

        if (profile.beard) {
            const verts = [];
            const indices = [];
            for (let row = 0; row < 3; row++) {
                for (let i = 0; i <= 20; i++) {
                    const a = -1.4 + (i / 20) * 2.8;
                    const y = 0.09 - row * 0.052;
                    verts.push(Math.sin(a) * (0.091 - row * 0.012) * faceWidth, y, Math.cos(a) * (0.148 - row * 0.008));
                    if (row < 2 && i < 20 && !(row === 0 && i >= 7 && i <= 12)) {
                        const k = row * 21 + i;
                        indices.push(k, k + 21, k + 1, k + 1, k + 21, k + 22);
                    }
                }
            }
            const g = new T.BufferGeometry();
            g.setAttribute('position', new T.Float32BufferAttribute(verts, 3));
            g.setIndex(indices);
            g.computeVertexNormals();
            const beard = new T.Mesh(g, hair);
            face.add(beard);
        }

        if (profile.glasses) {
            const frame = mat(
                ['jan-boonstra', 'jacob-van-emst', 'erwin-janse'].includes(profile.id) ? '#6a6b65' : '#383b36'
            );
            for (const side of [-1, 1]) {
                const x = side * 0.049 * faceWidth;
                const w = 0.037;
                const h = 0.023;
                const y = 0.145 * faceLength;
                const z = 0.138;
                line(
                    [
                        [x - w, y - h, z],
                        [x - w, y + h, z],
                        [x + w, y + h, z],
                        [x + w, y - h, z],
                        [x - w, y - h, z]
                    ],
                    0.0034,
                    frame
                );
                line(
                    [
                        [side * 0.088, y, z],
                        [side * 0.113, y, 0.08],
                        [side * 0.112, y, 0.005]
                    ],
                    0.0028,
                    frame
                );
            }
            line(
                [
                    [-0.012, 0.15, 0.14],
                    [0, 0.156, 0.145],
                    [0.012, 0.15, 0.14]
                ],
                0.0028,
                frame
            );
        }

        if (['long', 'bob', 'tied'].includes(profile.style)) {
            const end = profile.style === 'long' ? -0.1 : profile.style === 'bob' ? -0.025 : 0.015;
            const verts = [];
            const indices = [];
            for (let row = 0; row < 6; row++) {
                for (let i = 0; i <= 32; i++) {
                    const a = 0.72 + (i / 32) * (Math.PI * 2 - 1.44);
                    const t = row / 5;
                    const radius = 0.122 + Math.sin(t * Math.PI) * 0.015;
                    verts.push(
                        Math.sin(a) * radius * faceWidth,
                        0.24 + (end - 0.24) * t,
                        Math.cos(a) * (0.145 + t * 0.015) - 0.015
                    );
                    if (row < 5 && i < 32) {
                        const k = row * 33 + i;
                        indices.push(k, k + 1, k + 33, k + 1, k + 34, k + 33);
                    }
                }
            }
            const g = new T.BufferGeometry();
            g.setAttribute('position', new T.Float32BufferAttribute(verts, 3));
            g.setIndex(indices);
            g.computeVertexNormals();
            const hm = hair.clone();
            hm.side = T.DoubleSide;
            face.add(new T.Mesh(g, hm));

            const sweep = oval(face, hair, -0.032, 0.255, 0.023, 0.105, 0.032, 0.12);
            sweep.rotation.z = 0.12;
            if (profile.style === 'tied') {
                oval(face, hair, 0, 0.13, -0.17, 0.052, 0.065, 0.05);
                oval(face, hair, 0, 0.035, -0.19, 0.041, 0.12, 0.043);
            }
        } else if (profile.style === 'curly') {
            for (let i = 0; i < 15; i++) {
                const a = i * 2.4;
                const r = 0.04 + (i % 3) * 0.026;
                oval(face, hair, Math.cos(a) * r, 0.257 + (i % 3) * 0.014, Math.sin(a) * r - 0.02, 0.037, 0.029, 0.038);
            }
        } else if (profile.style === 'upright') {
            for (let i = 0; i < 6; i++)
                oval(face, hair, -0.08 + i * 0.032, 0.265 + (i % 2) * 0.01, 0.005, 0.031, 0.036, 0.08);
        } else if (profile.style === 'receding') {
            for (const side of [-1, 1]) oval(face, hair, side * 0.106, 0.155, -0.053, 0.022, 0.083, 0.074);
        }

        const chest = new T.Group();
        chest.scale.setScalar(1 / meter);
        bones.Spine2.add(chest);
        const fabric = mat(profile.light ? '#c3d2da' : '#316181');
        for (const side of [-1, 1]) {
            const g = new T.BufferGeometry();
            g.setAttribute(
                'position',
                new T.Float32BufferAttribute(
                    [side * 0.02, 0.12, 0.14, side * 0.09, 0.1, 0.13, side * 0.045, 0.045, 0.145],
                    3
                )
            );
            g.computeVertexNormals();
            const cm = fabric.clone();
            cm.side = T.DoubleSide;
            chest.add(new T.Mesh(g, cm));
        }
        for (const y of profile.light ? [0.025, -0.025, -0.075, -0.125] : [0.03, -0.015])
            oval(chest, white, 0, y, 0.124, 0.0035, 0.0035, 0.002);

        const badgeCanvas = document.createElement('canvas');
        badgeCanvas.width = 256;
        badgeCanvas.height = 128;
        const c = badgeCanvas.getContext('2d');
        c.fillStyle = '#e2e8d6';
        c.fillRect(0, 0, 256, 128);
        c.fillStyle = '#47744b';
        c.font = 'bold 54px sans-serif';
        c.textAlign = 'center';
        c.fillText('DAIRY', 128, 55);
        c.font = 'bold 36px sans-serif';
        c.fillText('CAMPUS', 128, 100);
        const map = new T.CanvasTexture(badgeCanvas);
        map.encoding = T.sRGBEncoding;
        const badge = new T.Mesh(new T.PlaneGeometry(0.078, 0.039), new T.MeshBasicMaterial({ map }));
        badge.position.set(-0.095, 0.035, 0.116);
        chest.add(badge);

        bones.Hips.quaternion.premultiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), -Math.PI / 2));
        rig.updateMatrixWorld(true);

        for (const [name, child, side] of [
            ['LeftArm', 'LeftForeArm', 1],
            ['RightArm', 'RightForeArm', -1]
        ]) {
            const bone = bones[name];
            const from = bones[child]
                .getWorldPosition(new T.Vector3())
                .sub(bone.getWorldPosition(new T.Vector3()))
                .normalize();
            const delta = new T.Quaternion().setFromUnitVectors(from, new T.Vector3(side * 0.1, -1, 0.025).normalize());
            const q = bone.getWorldQuaternion(new T.Quaternion()).premultiply(delta);
            bone.quaternion.copy(bone.parent.getWorldQuaternion(new T.Quaternion()).invert().multiply(q));
            rig.updateMatrixWorld(true);
        }

        const idleTracks = [];
        for (const bone of Object.values(bones)) {
            const a = bone.quaternion.clone();
            const b = a.clone();
            if (bone.name === 'Spine2') b.multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), 0.012));
            idleTracks.push(
                new T.QuaternionKeyframeTrack(
                    bone.name + '.quaternion',
                    [0, 2, 4],
                    [...a.toArray(), ...b.toArray(), ...a.toArray()]
                )
            );
        }
        idleTracks.push(
            new T.VectorKeyframeTrack(
                'Hips.position',
                [0, 4],
                [...bones.Hips.position.toArray(), ...bones.Hips.position.toArray()]
            )
        );

        const clips = gltf.animations.filter(a => !a.name.endsWith('|Idle')).map(a => a.clone());
        clips.push(new T.AnimationClip('Campus|Idle', 4, idleTracks));
        for (const clip of clips) {
            for (const track of clip.tracks) {
                if (track.name === 'Hips.position') {
                    for (let i = 0; i < track.values.length; i += 3) {
                        track.values[i] = bones.Hips.position.x;
                        track.values[i + 2] = bones.Hips.position.z;
                        if (clip.name.endsWith('|Jump')) track.values[i + 1] = bones.Hips.position.y;
                    }
                }
            }
        }

        mixer = new T.AnimationMixer(rig);
        const actions = {};
        for (const name of ['Idle', 'Walk', 'Run', 'Jump']) {
            const clip = clips.find(c => c.name.endsWith('|' + name));
            if (clip) actions[name] = mixer.clipAction(clip);
        }
        active = actions.Idle;
        active?.play();
        mixer.update(0);
        root.userData.actions = actions;
        root.userData.animate = (_controls, dt = 1 / 60, motion = {}) => {
            if (!mixer) return;
            const name =
                motion.grounded === false ? 'Jump' : motion.moving ? (motion.sprinting ? 'Run' : 'Walk') : 'Idle';
            const next = actions[name] || actions.Idle;
            if (next !== active) {
                next.reset().play();
                next.crossFadeFrom(active, 0.24, true);
                active = next;
            }
            elapsed += dt;
            mixer.update(Math.min(dt, 0.05));
        };
        root.userData.animate(null, 1 / 60, {});
        return root;
    });

    root.userData.dispose = () => {
        disposed = true;
        mixer?.stopAllAction();
        if (rig) mixer?.uncacheRoot(rig);
    };
    return root;
}

export function disposeStaffCharacter(root) {
    root.userData.dispose?.();
    const materials = new Set();
    const geometries = new Set();
    root.traverse(o => {
        if (o.isMesh) {
            geometries.add(o.geometry);
            materials.add(o.material);
        }
    });
    geometries.forEach(g => g.dispose());
    materials.forEach(m => {
        m.map?.dispose();
        m.dispose();
    });
}
