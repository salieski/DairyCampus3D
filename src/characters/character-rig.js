import { THREE } from '../lib/three.js';
import { staffById, HERO } from '../data/staff-characters.js';
import { createStaffCharacter } from './staff-avatars.js';

export const CharacterRig = (() => {
    const T = THREE;
    const TAG_CLEARANCE = 0.25;
    const CADENCE = 0.75;

    function gaitPose(u, running) {
        const s = Math.sin(u), c = Math.cos(u), c2 = Math.cos(2 * u);
        const swing = cos => Math.max(0, -cos), load = cos => Math.max(0, cos);
        // Thigh swing is for legs that turn at the top of the shorts (0.72 m): a
        // longer lever than the old mid-shorts joint, so a smaller angle.
        const g = running
            ? { thigh: 0.65, bias: -0.1, knee: [0.25, 1.35, 0.2], arm: 0.62, armBias: -0.12, elbow: [1.25, 0.3],
                lean: 0.2, dip: 0.04, twist: 0.2, hipTwist: 0.1, sway: 0.05, drop: 0.045, abduct: 0.16, cross: 0.12 }
            : { thigh: 0.33, bias: -0.03, knee: [0.05, 0.62, 0.12], arm: 0.34, armBias: 0, elbow: [0.28, 0.2],
                lean: 0.05, dip: 0.015, twist: 0.1, hipTwist: 0.07, sway: 0.03, drop: 0.035, abduct: 0.1, cross: 0.05 };
        const knee = cos => g.knee[0] + g.knee[1] * swing(cos) + g.knee[2] * load(cos);
        const elbow = forward => g.elbow[0] + g.elbow[1] * Math.max(0, forward);
        const hipsY = g.hipTwist * s, hipsZ = g.drop * c;
        const spineY = -g.twist * s - hipsY;
        const spineZ = -g.sway * c - hipsZ;
        return {
            legL: g.thigh * s + g.bias, legR: -g.thigh * s + g.bias,
            shinL: knee(c), shinR: knee(-c),
            armL: -g.arm * s + g.armBias, armR: g.arm * s + g.armBias,
            armLz: g.abduct - g.cross * Math.max(0, -s), armRz: -g.abduct + g.cross * Math.max(0, s),
            foreL: -elbow(-s), foreR: elbow(s),
            hipsY, hipsZ,
            spineX: g.lean + g.dip * c2, spineY, spineZ,
            headX: -(g.lean + g.dip * c2) * 0.6, headY: g.twist * s * 0.8, headZ: g.sway * c * 0.7,
            bob: running ? 0.045 * (0.5 - 0.5 * c2) - 0.03 : 0.022 * (0.5 + 0.5 * c2) - 0.01
        };
    }

    const JUMP_SPEED = 8.5;
    const LANDING = 0.3;
    function airPose(rise, running) {
        const up = Math.max(0, rise), down = Math.max(0, -rise);
        const tuck = 0.35 + 0.65 * up;
        const lead = running ? 1 : 0;
        return {
            legL: -0.55 * tuck - 0.15 * lead - 0.1 * down, legR: running ? 0.35 * tuck : -0.55 * tuck - 0.1 * down,
            shinL: 0.35 + 0.75 * tuck - 0.45 * down, shinR: running ? 0.6 + 0.9 * tuck : 0.35 + 0.75 * tuck - 0.45 * down,
            armL: (running ? 0.6 : -2.0) * up - 0.35 * down - 0.2, armR: (running ? -1.3 : -2.0) * up - 0.35 * down - 0.2,
            armLz: 0.12 + 0.2 * up * (1 - lead) + 0.5 * down, armRz: -0.12 - 0.2 * up * (1 - lead) - 0.5 * down,
            foreL: -(0.35 + 0.5 * up), foreR: 0.35 + 0.5 * up,
            hipsY: 0, hipsZ: 0,
            spineX: 0.08 + 0.1 * up - 0.06 * down, spineY: 0, spineZ: 0,
            headX: -0.12 * up + 0.08 * down, headY: 0, headZ: 0,
            bob: 0
        };
    }

    function attach(group, controls, girl = false) {
        const fallback = group.children.filter(child => !child.isSprite);
        const tags = group.children.filter(child => child.isSprite);
        tags.forEach(tag => (tag.userData.baseY = tag.position.y));
        function placeTags() {
            const crown = model?.userData.crown;
            for (const tag of tags) tag.position.y = crown != null ? crown + TAG_CLEARANCE : tag.userData.baseY;
        }
        let version = 0;
        let model = null;
        let bones = {};
        let disposed = false;
        let selected;
        let hero = HERO; // the player's own character, once setHero locks it in
        let gaitWeight = 0, runWeight = 0, gaitPhase = 0, lastPhase = null;
        let airWeight = 0, wasAirborne = false, jumpRunning = false, landing = Infinity;
        let idleClock = Math.random() * 10, talkWeight = 0;

        function release(object) {
            object.userData.dispose?.();
            object.traverse(node => {
                if (!node.isMesh) return;
                node.geometry.dispose();
                (Array.isArray(node.material) ? node.material : [node.material]).forEach(m => {
                    if (m.map) m.map.dispose();
                    m.dispose();
                });
            });
        }

        function loadRigged(url, onLoad) {
            const token = ++version;
            new T.GLTFLoader().load(
                url,
                gltf => {
                    if (disposed || token !== version) {
                        release(gltf.scene);
                        return;
                    }
                    if (model) {
                        group.remove(model);
                        release(model);
                    }
                    model = gltf.scene;
                    bones = {};
                    model.traverse(node => {
                        if (node.isBone) bones[node.name] = node;
                        if (node.isMesh) {
                            node.castShadow = true;
                            node.receiveShadow = true;
                            node.frustumCulled = false;
                        }
                    });
                    fallback.forEach(child => {
                        child.visible = false;
                    });
                    group.add(model);
                    onLoad?.();
                    api.update();
                },
                undefined,
                error => {
                    if (token === version) selected = undefined;
                    console.warn('Character GLB failed to load; retaining current avatar.', error);
                }
            );
        }

        const api = {
            setStaff(idOrProfile) {
                const isId = typeof idOrProfile === 'string';
                const profile = isId ? staffById(idOrProfile) : idOrProfile;
                if (!profile || disposed || (selected === 'hero' && profile.id !== hero.id) || model?.userData.staffId === profile.id) return;
                version++;
                if (model) {
                    group.remove(model);
                    release(model);
                }
                model = createStaffCharacter(profile);
                bones = {};
                if (profile.id !== hero.id) selected = undefined;
                fallback.forEach(child => {
                    child.visible = false;
                });
                group.add(model);
                api.update();
            },
            setGirl(value) {
                value = !!value;
                if (selected === value || selected === 'hero' || disposed) return;
                selected = value;
                loadRigged(value ? '/play_char_girl_rigged.glb?v=3' : '/play_char_rigged.glb?v=3');
            },
            /**
             * The player's own character (Tony, or whoever was picked in the player
             * select); other characters cannot replace it after this. Without a
             * profile it puts back the one picked last.
             */
            setHero(profile = hero) {
                if (disposed) return;
                hero = profile;
                selected = 'hero';
                api.setStaff(hero);
            },
            get hero() {
                return hero;
            },
            update(dt = 1 / 60, motion = {}) {
                if (!model) return;
                placeTags();
                if (model.userData.staffId) {
                    model.userData.animate?.(controls, dt, {
                        ...motion, listening: this.listening, speaking: this.talking, look: motion.look || this.gazeLook
                    });
                    return;
                }
                const step = Math.min(dt, 0.1);
                idleClock += step;
                // Standing still while something else has the controls (a film, the
                // phone, a menu): the walk/run limb angles the movement code left
                // behind would otherwise hold her mid-stride.
                if (motion.rest) {
                    const k = 1 - Math.exp(-10 * step);
                    for (const g of [controls.leftLegGroup, controls.rightLegGroup, controls.leftArmGroup, controls.rightArmGroup]) {
                        g.rotation.x += (0 - g.rotation.x) * k;
                        g.rotation.z += (0 - g.rotation.z) * k;
                    }
                    controls.torsoMesh.position.y += (0.83 - controls.torsoMesh.position.y) * k;
                }
                const airborne = motion.grounded === false;
                gaitWeight = T.MathUtils.lerp(gaitWeight, motion.moving && !airborne ? 1 : 0, 1 - Math.exp(-10 * step));
                // Run pose follows the actual speed (2.05 m/s walk → 5.2 m/s run), so
                // starting a sprint builds into it instead of snapping.
                const runTarget = motion.speed !== undefined ? T.MathUtils.clamp((motion.speed - 2.15) / 2.85, 0, 1) : motion.sprinting ? 1 : 0;
                runWeight = T.MathUtils.lerp(runWeight, runTarget, 1 - Math.exp(-8 * step));
                airWeight = T.MathUtils.lerp(airWeight, airborne ? 1 : 0, 1 - Math.exp(-(airborne ? 18 : 12) * step));
                if (wasAirborne && !airborne) landing = 0;
                wasAirborne = airborne;
                if (airborne) jumpRunning = motion.moving && motion.sprinting;
                const still = {
                    legL: controls.leftLegGroup.rotation.x, legR: controls.rightLegGroup.rotation.x,
                    armL: controls.leftArmGroup.rotation.x, armR: controls.rightArmGroup.rotation.x,
                    armLz: controls.leftArmGroup.rotation.z, armRz: controls.rightArmGroup.rotation.z,
                    shinL: 0, shinR: 0, foreL: 0, foreR: 0, spineX: 0, spineY: 0, spineZ: 0, hipsY: 0, hipsZ: 0,
                    headX: 0, headY: 0, headZ: 0, bob: controls.torsoMesh.position.y - 0.83
                };
                if (airborne) still.legL = still.legR = still.armL = still.armR = still.bob = 0;
                const phase = motion.phase || 0;
                const advance = lastPhase === null ? 0 : phase - lastPhase;
                lastPhase = phase;
                // A slow frame running flat out moves the gait well over 1 rad; only
                // a reset or teleport jumps further than a few.
                if (advance > 0 && advance < 4) gaitPhase += advance * CADENCE;
                const u = gaitPhase;
                const walk = gaitPose(u, false), run = gaitPose(u, true);
                const air = airPose(T.MathUtils.clamp((motion.vy || 0) / JUMP_SPEED, -1, 1), jumpRunning);
                landing = Math.min(landing + step, LANDING);
                const give = landing < LANDING ? Math.sin(Math.PI * landing / LANDING) * (jumpRunning ? 0.7 : 1) : 0;
                const pose = {};
                for (const key in still) {
                    const moving = T.MathUtils.lerp(walk[key], run[key], runWeight);
                    pose[key] = T.MathUtils.lerp(T.MathUtils.lerp(still[key], moving, gaitWeight), air[key], airWeight);
                }
                if (give) {
                    pose.legL -= 0.45 * give;
                    pose.legR -= 0.45 * give;
                    pose.shinL += 0.8 * give;
                    pose.shinR += 0.8 * give;
                    pose.spineX += 0.22 * give;
                    pose.headX -= 0.12 * give;
                    pose.armL -= 0.25 * give;
                    pose.armR -= 0.25 * give;
                    pose.bob -= 0.1 * give;
                }
                // Standing: breathing, a slow weight shift, and a little nodding while she talks.
                const idle = (1 - gaitWeight) * (1 - airWeight);
                talkWeight += ((this.talking ? 1 : 0) - talkWeight) * (1 - Math.exp(-6 * step));
                if (idle > 0.01) {
                    const breath = Math.sin(idleClock * 1.9), shift = Math.sin(idleClock * 0.55);
                    pose.spineX += 0.022 * breath * idle;
                    pose.headX -= 0.012 * breath * idle;
                    pose.armLz += 0.03 * (0.5 + 0.5 * breath) * idle;
                    pose.armRz -= 0.03 * (0.5 + 0.5 * breath) * idle;
                    pose.hipsZ += 0.025 * shift * idle;
                    pose.spineZ -= 0.02 * shift * idle;
                    pose.headZ += 0.012 * shift * idle;
                    pose.bob += 0.004 * breath * idle;
                    if (talkWeight > 0.01) {
                        pose.headX += (0.05 * Math.sin(idleClock * 5.2) + 0.03) * talkWeight * idle;
                        pose.headZ += 0.04 * Math.sin(idleClock * 1.7) * talkWeight * idle;
                        pose.foreL -= 0.35 * talkWeight * idle;
                        pose.foreR += 0.35 * talkWeight * idle;
                        pose.armL -= 0.15 * (1 + Math.sin(idleClock * 2.3)) * talkWeight * idle;
                    }
                }
                // Carrying something in both arms (a feed block): upper arms forward, elbows bent.
                if (this.carrying) {
                    pose.armL = -0.95;
                    pose.armR = -0.95;
                    pose.armLz = 0.28;
                    pose.armRz = -0.28;
                    pose.foreL = -1.1;
                    pose.foreR = 1.1;
                }
                const look = motion.look || this.gazeLook;
                if (look) {
                    // Looking at someone: mostly the head, a little of the chest.
                    pose.headY += 0.75 * look.yaw;
                    pose.spineY += 0.25 * look.yaw;
                    pose.headX += look.pitch;
                }
                const set = (name, x, y, z) => bones[name]?.rotation.set(x, y, z);
                set('LeftLeg', pose.legL, 0, 0);
                set('RightLeg', pose.legR, 0, 0);
                set('LeftShin', pose.shinL, 0, 0);
                set('RightShin', pose.shinR, 0, 0);
                set('LeftArm', pose.armL, 0, -Math.PI / 2 + pose.armLz);
                set('RightArm', pose.armR, 0, Math.PI / 2 + pose.armRz);
                set('LeftForearm', 0, pose.foreL, 0);
                set('RightForearm', 0, pose.foreR, 0);
                set('Hips', 0, pose.hipsY, pose.hipsZ);
                set('Spine', pose.spineX, pose.spineY, pose.spineZ);
                set('Head', pose.headX, pose.headY, pose.headZ);
                model.position.y = pose.bob;
            },
            dispose() {
                disposed = true;
                version++;
                if (model) {
                    group.remove(model);
                    release(model);
                }
            },
            get model() {
                return model;
            }
        };
        group.userData.characterRig = api;
        api.setGirl(girl);
        return api;
    }
    return { attach };
})();
