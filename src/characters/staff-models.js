import { createStaffActing } from './staff-acting.js';
import { normalizeStaff, staffClip, EMOTES, emoteClip, groundClip, holdArms } from './staff-animation-clips.js';
import { THREE as T } from '../lib/three.js';
import { SkeletonUtils } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { MODELS } from '../data/staff-characters.js';

const modelPromises = {};
/** One download and parse per staff model URL, shared by the player, the staff book and the NPCs. */
export const loadStaffGltf = url => (modelPromises[url] ||= new T.GLTFLoader().loadAsync(url));

export function createModelCharacter(profile) {
    const root = new T.Group();
    root.name = 'Medewerker · ' + profile.name;
    root.userData.staffId = profile.id;
    let disposed = false;
    let mixer = null;
    let rig = null;
    let active = null;
    const url = MODELS[profile.id];
    root.userData.ready = loadStaffGltf(url).then(gltf => {
        if (disposed) return root;
        rig = SkeletonUtils.clone(gltf.scene);
        rig.name = 'Rigged staff model ' + profile.id;
        rig.traverse(n => {
            if (!n.isMesh) return;
            const toon = src => {
                const material = new T.MeshToonMaterial({
                    color: src.color?.clone() || new T.Color(0xffffff),
                    map: src.map || null,
                    skinning: !!n.isSkinnedMesh,
                    side: src.side,
                    transparent: src.transparent,
                    opacity: src.opacity,
                    alphaTest: src.alphaTest,
                    depthWrite: src.depthWrite
                });
                material.name = src.name;
                return material;
            };
            n.material = Array.isArray(n.material) ? n.material.map(toon) : toon(n.material);
            n.castShadow = true;
            n.receiveShadow = true;
            n.frustumCulled = false;
        });
        normalizeStaff(rig, profile.id);
        root.add(rig);
        root.userData.crown = new T.Box3().setFromObject(rig).max.y;

        mixer = new T.AnimationMixer(rig);
        const actions = {};
        const tony = profile.id === 'tony';
        const speed = { Idle: 1, Walk: 1.25, Run: 1.1, Jump: 1 };
        let idleClip = null;
        for (const name of ['Idle', 'Walk', 'Run', 'Jump']) {
            const clip = staffClip(gltf.animations, name);
            if (clip && name === 'Idle') groundClip(rig, (idleClip = clip));
            // Tony's authored hop includes a small arm swing. Borrowed jumps use the relaxed arms.
            if (clip && name === 'Jump' && !(tony && clip.name === 'Jump')) holdArms(clip, idleClip);
            if (clip) {
                actions[name] = mixer.clipAction(clip);
                actions[name].timeScale = speed[name];
            }
            // The jump is its flight only: once, holding its last pose if the fall lasts longer.
            if (clip && name === 'Jump') {
                actions.Jump.setLoop(T.LoopOnce, 1);
                actions.Jump.clampWhenFinished = true;
            }
        }
        active = actions.Idle;
        active?.play();
        mixer.update(0);
        root.userData.actions = actions;
        // Emotes (the emote wheel): played once, in place; walking or jumping ends one.
        const emotes = {};
        for (const emote of EMOTES) {
            const clip = emoteClip(gltf.animations, emote);
            if (!clip) continue;
            // Borrowed standing gestures; the model's own dances keep their footwork.
            if (['wave', 'confused', 'party'].includes(emote.id)) groundClip(rig, clip);
            const action = mixer.clipAction(clip);
            action.setLoop(T.LoopOnce, 1);
            action.clampWhenFinished = true;
            emotes[emote.id] = action;
        }
        const acting = createStaffActing(rig, profile.id);
        let emoting = null;
        root.userData.emotes = EMOTES.filter(e => emotes[e.id]);
        root.userData.emote = id => {
            const next = emotes[id];
            if (!next) return false;
            next.reset().play();
            if (active) next.crossFadeFrom(active, 0.2, true);
            active = emoting = next;
            return true;
        };
        root.userData.animate = (_controls, dt = 1 / 60, motion = {}) => {
            if (!mixer) return;
            acting.clear();
            if (emoting && (motion.moving || motion.grounded === false || emoting.time >= emoting.getClip().duration - 0.05)) emoting = null;
            if (emoting) {
                mixer.update(Math.min(dt, 0.05));
                return;
            }
            const name =
                motion.grounded === false ? 'Jump' : motion.moving ? (motion.sprinting ? 'Run' : 'Walk') : 'Idle';
            const next = actions[name] || actions.Idle;
            if (tony && (name === 'Walk' || name === 'Run') && next && next !== actions.Idle && Number.isFinite(motion.speed)) {
                // Ease into the stride as the character accelerates.
                next.timeScale = T.MathUtils.clamp(motion.speed / (name === 'Walk' ? 1.85 : 5.6), 0.65, 1.3);
            }
            if (next && next !== active) {
                next.reset().play();
                if (active) {
                    const jumping = active === actions.Jump || next === actions.Jump;
                    // Warping a short stride to Tony's fourteen-second idle stalls the first step.
                    next.crossFadeFrom(active, tony && jumping ? 0.1 : 0.22, !tony);
                }
                active = next;
            }
            mixer.update(Math.min(dt, tony ? 0.08 : 0.05));
            const atRest = name === 'Idle';
            acting.apply(dt, {
                walking: !atRest,
                aware: !!motion.look,
                listening: atRest && motion.listening,
                speaking: atRest && motion.speaking,
                look: atRest ? motion.look : null
            });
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
