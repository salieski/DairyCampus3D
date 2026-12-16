import { normalizeStaff, createClipNpcAnimator } from '../characters/staff-animation-clips.js';
import { focusCost } from '../input/focus.js';
import { gaze } from '../story/gaze.js';
import { THREE as T } from '../lib/three.js';
import { CAMPUS_NPCS, roleIn } from '../data/campus-npcs.js';
import { staffById, MODELS } from '../data/staff-characters.js';
import { npcConversation, NPC_DIALOGUE } from '../data/npc-dialogue.js';
import { dialogue } from '../ui/dialogue.js';
import { interactClaim } from '../input/interact-claim.js';
import { loadStaffGltf } from '../characters/staff-models.js';
import { SkeletonUtils } from 'three/examples/jsm/utils/SkeletonUtils.js';

const LOOK_RADIUS = 6;
const LABEL_RADIUS = 5;
const PUSH_RADIUS = 0.5;
const TALK_RADIUS = 2.8;
const LEAVE_RADIUS = 7; // walking this far from a chat ends it
const WALK_SPEED = 1.7;
const WALK_TIMEOUT = 8;
// Awareness: people follow you with their eyes and head first; they only turn
// round to face you once you stop near them, or when you are behind them.
const HEAD_LIMIT = 1.05; // radians the head (plus a little chest) can turn
const FACE_RADIUS = 2.9; // stop this close and they turn to face you...
const FACE_AFTER = 0.9; // ...after this many seconds
const GREET_RADIUS = 4.5;
const GREET_AGAIN = 25; // seconds before the same person waves again
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

const SUN_FONT = 'Fredoka, "Baloo 2", "Arial Rounded MT Bold", Inter, sans-serif';
const SUN_BLUE_DEEP = '#141d7a';
const SUN_YELLOW = '#ffd83a';
const redraws = new Set();
document.fonts?.load?.(`italic 600 40px ${SUN_FONT}`).then(() => redraws.forEach(fn => fn())).catch(() => {});

function nameTag(name, role) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    const texture = new T.CanvasTexture(canvas);
    texture.encoding = T.sRGBEncoding;
    const draw = () => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        ctx.font = `italic 600 50px ${SUN_FONT}`;
        ctx.lineWidth = 12;
        ctx.strokeStyle = SUN_BLUE_DEEP;
        ctx.strokeText(name, 256, 46);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(name, 256, 46);
        ctx.font = `italic 500 28px ${SUN_FONT}`;
        ctx.lineWidth = 7;
        ctx.strokeText(role, 256, 98, 488);
        ctx.fillStyle = SUN_YELLOW;
        ctx.fillText(role, 256, 98, 488);
        texture.needsUpdate = true;
    };
    draw();
    redraws.add(draw);
    const sprite = new T.Sprite(new T.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
    sprite.scale.set(1.5, 0.375, 1);
    return sprite;
}

function roundedRect(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
}

// A small name badge with one action. Introduce the task in the conversation.
function talkBubble() {
    const canvas = document.createElement('canvas');
    canvas.width = 768;
    canvas.height = 192;
    const texture = new T.CanvasTexture(canvas);
    texture.encoding = T.sRGBEncoding;
    const sprite = new T.Sprite(new T.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
    // Do not cut the action key in half with the reception hatch frame.
    sprite.material.depthTest = false;
    sprite.renderOrder = 20;
    sprite.scale.set(1.86, .465, 1);
    sprite.visible = false;
    let last = '';
    let args;
    sprite.userData.draw = (key, name, role, done) => {
        const id = key + name + role + done;
        if (id === last) return;
        last = id;
        args = [key, name, role, done];
        const g = canvas.getContext('2d');
        g.clearRect(0, 0, canvas.width, canvas.height);
        g.font = `600 53px ${SUN_FONT}`;
        const label = name + (done ? '  ✓' : '');
        const w = g.measureText(label).width;
        g.font = `500 39px ${SUN_FONT}`;
        const width = Math.min(750, 192 + Math.max(w, g.measureText(role).width));
        const x = (768 - width) / 2;
        g.fillStyle = '#172d3a';
        roundedRect(g, x, 12, width, 147, 54);
        g.fill();
        g.beginPath();
        g.moveTo(361, 156);
        g.lineTo(384, 179);
        g.lineTo(407, 156);
        g.fill();
        g.fillStyle = SUN_YELLOW;
        roundedRect(g, x + 23, 38, 94, 94, 32);
        g.fill();
        g.textBaseline = 'middle';
        g.textAlign = 'center';
        g.fillStyle = '#172d3a';
        g.font = `600 53px ${SUN_FONT}`;
        g.fillText(key, x + 70, 87);
        g.textAlign = 'left';
        g.fillStyle = '#fffdf5';
        g.fillText(label, x + 144, 60, width - 178);
        g.font = `500 39px ${SUN_FONT}`;
        g.fillStyle = '#b2e8d5';
        g.fillText(role, x + 144, 115, width - 178);
        texture.needsUpdate = true;
    };
    redraws.add(() => {
        if (!args) return;
        last = '';
        sprite.userData.draw(...args);
    });
    return sprite;
}

/** A staff member's game model (data/staff-characters.js MODELS), with its clip animator. */
function loadModel(staff) {
    const root = new T.Group();
    root.userData.ready = loadStaffGltf(MODELS[staff.id]).then(gltf => {
        const model = SkeletonUtils.clone(gltf.scene);
        model.traverse(o => {
            if (!o.isMesh) return;
            o.castShadow = true;
            o.receiveShadow = true;
            o.frustumCulled = false;
        });
        normalizeStaff(model, staff.id);
        root.add(model);
        root.updateWorldMatrix(true, true);
        root.userData.height = new T.Box3().setFromObject(model).max.y;
        root.userData.animator = createClipNpcAnimator(model, gltf.animations, staff.id);
        return root;
    });
    return root;
}

export function createCampusNpcs({ scene, spotFor, camera, prefersWorld, movePlayer, playerId = () => null, groundHeight = null, groundReady = Promise.resolve(), minigames = null, interactKey = null, canInteract = () => false, gameTitle = () => '', keyLabel = () => 'E', onTalk = null, navigate = null, openDoorsNear = null, variant = () => null, sameRoom = () => true, onVariant = null }) {
    const group = new T.Group();
    group.name = 'Campus NPCs';
    scene.add(group);
    const bubble = talkBubble();
    group.add(bubble);
    const talkButton = document.createElement('button');
    talkButton.type = 'button';
    talkButton.className = 'tap-staff';
    talkButton.hidden = true;
    document.body.append(talkButton);
    let touchTarget = null;
    let tapped = null;
    talkButton.onclick = () => { tapped = touchTarget; };
    const head = new T.Vector3();
    let talking = null;
    dialogue.on((type, value) => {
        const animator = talking?.character.userData.animator;
        if (type === 'syllable') animator?.syllable();
        else if (type === 'punct') animator?.react(value === '?' ? 'ask' : 'exclaim');
        else if (type === 'choice') animator?.react(value === 0 ? 'yes' : 'no');
    });

    async function converse(npc, game) {
        const first = npc.staff.name.split(' ')[0];
        const title = gameTitle(game);
        const script = npcConversation(npc.def.id, { title, done: minigames.isDone(game), game }) || { lines: [], ask: `Wil je ${title} proberen?`, no: 'Tot later!' };
        const c = npc.character;
        const anchor = () => head.set(c.position.x, c.position.y + c.userData.height + 0.2, c.position.z);
        talking = npc;
        onTalk?.(c.position);
        c.userData.animator?.react('greet');
        try {
            const games = roleIn(npc.def.id, variant())?.games || [game];
            const other = games.find(id => id !== game);
            const options = [script.action || title];
            if (other) options.push(gameTitle(other));
            options.push('Later');
            const choice = await dialogue.talk({
                speaker:first, hatch:roleIn(npc.def.id,variant()).station?.kind==='hatch', job:npc.staff.role.split(' · ').at(-1), anchor,
                voice:script.voice, lines:script.lines, ask:script.ask, options
            });
            if (choice === 0 || (choice === 1 && other)) {
                const outcome = await minigames.open(choice === 0 ? game : other, first, {anchor,voice:script.voice});
                if (outcome?.won) c.userData.animator?.react('yes');
            }
        } finally {
            talking = null;
        }
    }

    /** What `npc` offers now: the first of its games not yet played (else the first). */
    function gameFor(npc) {
        const role = roleIn(npc.def.id, variant());
        const games = role?.games || (role?.game ? [role.game] : []);
        return games.find(g => !minigames?.isDone(g)) || games[0] || null;
    }
    /** Where `npc` belongs with the current barn variant. */
    function homeFor(npc) {
        const spot = spotFor(npc.def.id, variant());
        return { position: spot.position.clone(), facing: new T.Euler().setFromQuaternion(spot.quaternion, 'YXZ').y };
    }
    let lastVariant, lastTalk;
    const forward = new T.Vector3();

    let storyMode = false;
    let quietLabels = false;
    let clock = 0, lastWelcome = -Infinity;
    const ground = (x, z) => (groundHeight ? groundHeight(x, z) : 0);

    function placeLabel(npc) {
        const c = npc.character;
        npc.label.position.set(c.position.x, c.position.y + (c.userData.height || 1.7) + 0.3, c.position.z);
    }

    function setShown(npc, on) {
        npc.shown = on;
        npc.character.visible = on && npc.ready;
        if (!on) npc.label.visible = false;
    }

    // Walking follows a route (npc-navigation: round buildings, through doors) when the
    // campus can give one; otherwise, or while it is being worked out, a straight line.
    function stepWalk(npc, dt) {
        const w = npc.walk;
        const c = npc.character;
        w.t += dt;
        if (w.pending || w.hold) {
            w.moving = false;
            if (w.pending && w.t > 2) w.pending = false; // no route in time: go straight
            if (!w.hold) return;
            if (Number.isFinite(w.holdYaw)) w.heading = w.holdYaw;
            return;
        }
        const legs = w.path && w.path.length ? w.path : [[w.x, w.z]];
        const [tx, tz] = legs[0];
        const dx = tx - c.position.x, dz = tz - c.position.z;
        const left = Math.hypot(dx, dz);
        const step = Math.min(left, w.speed * dt);
        if (left > 1e-3) {
            c.position.x += (dx / left) * step;
            c.position.z += (dz / left) * step;
            w.heading = Math.atan2(dx, dz);
        }
        w.moving = true;
        c.position.y = ground(c.position.x, c.position.z);
        openDoorsNear?.(c.position.x + Math.sin(w.heading) * 1.2, c.position.z + Math.cos(w.heading) * 1.2, 2.2);
        if (left - step < 0.02 && legs.length > 1) {
            legs.shift();
            return;
        }
        // Kinematic and never stuck: past the timeout the NPC is simply put there.
        if ((left - step < 0.02 && legs.length <= 1) || w.t > w.timeout) {
            c.position.set(w.x, ground(w.x, w.z), w.z);
            if (Number.isFinite(w.yaw)) npc.facing = w.yaw;
            npc.walk = null;
            w.resolve(true);
        }
    }

    /** Story handle for one NPC; every call is safe before the model loads. */
    function actor(id) {
        const npc = npcs.find(n => n.def.id === id);
        if (!npc) return null;
        const first = npc.staff.name.split(' ')[0];
        const anchor = () => head.set(npc.character.position.x, npc.character.position.y + (npc.character.userData.height || 1.7) + 0.2, npc.character.position.z);
        return {
            id,
            name: first,
            get ready() {
                return npc.ready;
            },
            get root() { return npc.character; },
            get position() {
                return npc.character.position;
            },
            get walking() {
                return !!npc.walk;
            },
            show(on = true) {
                setShown(npc, on);
            },
            place(x, z, yaw) {
                npc.walk?.resolve(false);
                npc.walk = null;
                npc.placed = true;
                npc.character.position.set(x, ground(x, z), z);
                if (Number.isFinite(yaw)) npc.facing = npc.character.rotation.y = yaw;
                placeLabel(npc);
                setShown(npc, true);
            },
            face(yaw) {
                npc.facing = yaw;
            },
            lookAtPlayer(on) {
                npc.lookAtPlayer = on;
            },
            walkTo(x, z, { yaw, speed = WALK_SPEED, timeout, route = true } = {}) {
                npc.walk?.resolve(false);
                setShown(npc, true);
                return new Promise(resolve => {
                    const from = npc.character.position;
                    const straight = Math.hypot(x - from.x, z - from.z);
                    const walk = { x, z, yaw, speed, timeout: timeout ?? Math.max(WALK_TIMEOUT, (straight / speed) * 2.2 + 4), t: 0, heading: npc.character.rotation.y, resolve, path: null, pending: false };
                    npc.walk = walk;
                    if (!npc.ready) {
                        npc.walk = null;
                        npc.placed = true;
                        npc.character.position.set(x, ground(x, z), z);
                        if (Number.isFinite(yaw)) npc.facing = yaw;
                        resolve(true);
                        return;
                    }
                    if (route && navigate && straight > 1.2) {
                        walk.pending = true;
                        navigate(from.x, from.z, x, z)
                            .then(path => {
                                if (npc.walk !== walk) return;
                                if (path && path.length > 1) {
                                    walk.path = path.slice(1);
                                    let length = 0;
                                    path.forEach((p, i) => i && (length += Math.hypot(p[0] - path[i - 1][0], p[1] - path[i - 1][1])));
                                    if (timeout === undefined) walk.timeout = walk.t + Math.max(WALK_TIMEOUT, (length / walk.speed) * 2.2 + 4);
                                }
                                walk.pending = false;
                            })
                            .catch(() => (walk.pending = false));
                    }
                });
            },
            /** Walking speed of the current walk (m/s), for someone keeping pace with Isabel. */
            setPace(speed) {
                if (npc.walk) npc.walk.speed = speed;
            },
            /** Stops on the spot (facing `yaw` if given) until released; the walk resumes after. */
            hold(on, yaw) {
                if (!npc.walk) return;
                npc.walk.hold = !!on;
                npc.walk.holdYaw = on ? yaw : undefined;
            },
            /** Remaining route as [x, z] points (the next corner first). */
            get route() {
                const w = npc.walk;
                return w ? [...(w.path || []), [w.x, w.z]] : [];
            },
            react(kind) {
                npc.character.userData.animator?.react(kind);
            },
            /**
             * Moved by the story frame by frame (a walk it choreographs itself): puts the NPC
             * at (x, z) facing `heading`, walking at `speed` (0 stands). Lapses when not called.
             */
            drive(x, z, heading, speed) {
                npc.walk?.resolve(false);
                npc.walk = null;
                npc.placed = true;
                npc.character.position.set(x, ground(x, z), z);
                npc.driven = { heading, speed, at: clock };
                npc.facing = heading;
                setShown(npc, true);
            },
            anchor,
            /** Talks in the Sunshine dialogue; resolves with the chosen option (or null). */
            async say(lines, { ask, options, cancelIndex } = {}) {
                talking = npc;
                onTalk?.(npc.character.position);
                try {
                    return await dialogue.talk({ speaker: first, anchor, voice: NPC_DIALOGUE[id]?.voice ?? 1, lines, ask, options, cancelIndex });
                } finally {
                    if (talking === npc) talking = null;
                }
            }
        };
    }

    const npcs = CAMPUS_NPCS.map(def => {
        const staff = staffById(def.id);
        const character = loadModel(staff);
        character.name = 'Campus NPC · ' + staff.name;
        character.visible = false;
        group.add(character);
        const label = nameTag(staff.name, staff.role);
        label.visible = false;
        group.add(label);
        const npc = { def, staff, character, label, facing: 0, ready: false, home: null, shown: true, walk: null, lookAtPlayer: true,
            look: { yaw: 0, pitch: 0 }, nearFor: 0, greetedAt: -Infinity, wasNear: false };
        Promise.all([character.userData.ready, groundReady])
            .then(() => {
                npc.home = homeFor(npc);
                if (!npc.placed) {
                    character.position.copy(npc.home.position);
                    npc.facing = npc.home.facing;
                    character.rotation.y = npc.facing;
                }
                character.visible = npc.shown;
                npc.ready = true;
            })
            .catch(error => {
                character.visible = false;
                console.warn('Campus NPC could not load:', staff.name, error);
            });
        return npc;
    });

    // Two members of staff can also be chosen as the player. Keep their
    // workstation playable, with the intern covering their shift. Reuse the
    // loaded rigs when the player changes character in the staff book.
    let cover, covering;
    function staffShift() {
        const id = playerId();
        const duty = !storyMode && (id === 'fokke-alma' || id === 'renske-de-jong')
            ? npcs.find(n => n.def.id === id && n.ready) : null;
        if (covering === duty || talking) return;
        function swap(npc, replacement) {
            const {character, label} = npc;
            character.visible = label.visible = false;
            replacement.character.position.copy(character.position);
            replacement.character.rotation.copy(character.rotation);
            Object.assign(npc, replacement);
        }
        if (covering) {
            swap(covering, covering.regular);
            covering = null;
        }
        if (!duty) return;
        if (!cover) {
            cover = loadModel(staffById('tony'));
            cover.name = 'Campus NPC · Tony';
            cover.visible = false;
            group.add(cover);
            cover.userData.ready.catch(error => console.warn('Intern unavailable:', error));
        }
        if (!cover.userData.animator) return;
        if (!duty.regular) {
            const {character, label, staff} = duty;
            duty.regular = {character, label, staff};
            const substitute = {...staffById('tony'), role: 'Stagiair · ' + staff.role};
            duty.substitute = {character: cover, label: nameTag(substitute.name, substitute.role), staff: substitute};
            group.add(duty.substitute.label);
        }
        swap(duty, duty.substitute);
        covering = duty;
    }

    return {
        group,
        npcs,
        update(dt, player) {
            clock += dt;
            staffShift();
            // The barn was switched: people whose place moves with it go there.
            if (variant() !== lastVariant) {
                lastVariant = variant();
                for (const npc of npcs) {
                    if (!npc.ready || storyMode) continue;
                    const home = homeFor(npc);
                    if (npc.home && home.position.distanceTo(npc.home.position) < 0.01) continue;
                    npc.home = home;
                    npc.walk?.resolve(false);
                    npc.walk = null;
                    npc.character.position.copy(home.position);
                    npc.facing = npc.character.rotation.y = home.facing;
                }
                onVariant?.(lastVariant);
            }
            let nearest = null;
            let nearestDistance = LABEL_RADIUS, bestCost = Infinity;
            camera?.getWorldDirection(forward);
            for (const npc of npcs) {
                npc.label.visible = false;
                const role = roleIn(npc.def.id, variant());
                // Someone who belongs to the other barn variant is not around at all.
                npc.present = !role?.variant || role.variant === variant();
                if (!npc.present) npc.character.visible = false;
                else if (npc.ready && npc.shown) npc.character.visible = true;
                if (!npc.ready || !npc.shown || !npc.present) continue;
                const { character } = npc;
                if (npc.walk) stepWalk(npc, dt);
                placeLabel(npc);
                const dx = player.x - character.position.x;
                const dz = player.z - character.position.z;
                const distance = Math.hypot(dx, dz);
                const level = Math.abs(character.position.y - player.y) < 1.4;
                if (level && distance < PUSH_RADIUS && distance > 1e-4 && movePlayer) {
                    const scale = (PUSH_RADIUS - distance) / distance;
                    const step = movePlayer(dx * scale, dz * scale);
                    player.x += step.dx;
                    player.z += step.dz;
                }

                const toPlayer = Math.atan2(dx, dz);
                // Receptionists see the whole lobby; everyone else only who is close by.
                const greetRadius = role?.greet || GREET_RADIUS;
                const withinSight = level && distance < Math.max(LOOK_RADIUS, greetRadius) && sameRoom(character.position, player);
                const score = focusCost(-dx, -dz, forward, npc === lastTalk) + (distance >= TALK_RADIUS || npc.walk ? 6 : 0);
                if (withinSight && distance < LABEL_RADIUS && score < bestCost) {
                    bestCost = score;
                    nearest = npc;
                    nearestDistance = distance;
                }
                const aware = npc.lookAtPlayer && withinSight;
                npc.aware = aware;
                npc.nearFor = aware && distance < FACE_RADIUS ? npc.nearFor + dt : 0;
                // Body: walking faces the way; in a conversation, or once you have
                // stopped close by, faces you; otherwise keeps its own facing unless
                // you are so far round that the head alone cannot follow.
                // In a story conversation: look at the one talking (or, when speaking,
                // at the one addressed), turning the body when the head can't get there.
                const gazeAt = !npc.walk && npc.shown ? gaze.targetFor(npc.def.id) : null;
                const inTalk = !!gazeAt && Math.hypot(gazeAt.x - character.position.x, gazeAt.z - character.position.z) < 12;
                const toGaze = inTalk ? Math.atan2(gazeAt.x - character.position.x, gazeAt.z - character.position.z) : 0;
                const driven = npc.driven && clock - npc.driven.at < 0.25 ? npc.driven : (npc.driven = null);
                let body = npc.facing;
                if (driven) body = driven.heading;
                else if (npc.walk) body = npc.walk.heading;
                else if (inTalk) body = Math.abs(wrap(toGaze - npc.facing)) > 0.45 ? toGaze : npc.facing;
                else if (npc === talking || (aware && npc.nearFor > FACE_AFTER)) body = toPlayer;
                else if (aware) {
                    const off = wrap(toPlayer - npc.facing);
                    if (Math.abs(off) > HEAD_LIMIT + 0.25) body = npc.facing + Math.sign(off) * (Math.abs(off) - HEAD_LIMIT);
                }
                // Pivot at a human pace. Avoid snapping through half a turn
                // on the first frame after a visitor approaches from behind.
                const turn = wrap(body - character.rotation.y);
                character.rotation.y += T.MathUtils.clamp(turn * (1 - Math.exp(-(driven ? 8 : 4) * dt)), -4.1 * dt, 4.1 * dt);
                // Head: towards whoever is talking nearby, else towards you when close.
                let lookAt = null;
                const speaker = talking && talking !== npc && talking.character.position.distanceTo(character.position) < 7 ? talking.character.position : null;
                if ((npc.walk && !npc.walk.hold) || driven?.speed > 0) lookAt = null;
                else if (inTalk) lookAt = gazeAt;
                else if (speaker) lookAt = speaker;
                else if (aware || npc === talking) lookAt = player;
                let yaw = 0, pitch = 0;
                if (lookAt) {
                    const lx = lookAt.x - character.position.x, lz = lookAt.z - character.position.z;
                    yaw = Math.max(-HEAD_LIMIT, Math.min(HEAD_LIMIT, wrap(Math.atan2(lx, lz) - character.rotation.y)));
                    const rise = (lookAt.y || 0) - character.position.y - 0.05;
                    pitch = Math.max(-0.3, Math.min(0.3, -Math.atan2(rise, Math.max(0.6, Math.hypot(lx, lz)))));
                }
                const k = 1 - Math.exp(-6 * dt);
                npc.look.yaw += (yaw - npc.look.yaw) * k;
                npc.look.pitch += (pitch - npc.look.pitch) * k;
                // A wave when you first come up to someone (not every time you pass).
                const near = aware && distance < greetRadius;
                if (near && !npc.wasNear && !talking && !npc.walk && !dialogue.isOpen() && clock - npc.greetedAt > GREET_AGAIN) {
                    npc.greetedAt = clock;
                    // Reception colleagues acknowledge arrivals in turn.
                    character.userData.animator?.react(role.greet && clock - lastWelcome < 2 ? 'yes' : 'greet');
                    if (role.greet) lastWelcome = clock;
                }
                npc.wasNear = near;
            }
            const game = !storyMode && nearest && nearestDistance < TALK_RADIUS ? gameFor(nearest) : null;
            const talk = !!(game && minigames && !talking && !nearest.walk && canInteract(nearest.def.id) && !prefersWorld?.(bestCost));
            lastTalk = talk ? nearest : null;
            for (const npc of npcs) {
                if (!npc.ready || !npc.shown || !npc.present) continue;
                const listening = npc === talking;
                const driven = npc.driven && clock - npc.driven.at < 0.25 ? npc.driven : null;
                const walking = driven ? driven.speed > 0.05 : !!npc.walk && npc.walk.moving !== false && !npc.walk.hold && !npc.walk.pending;
                const pace = driven ? driven.speed : walking ? npc.walk.speed : 0;
                npc.character.userData.animator?.update(dt, { listening, speaking: listening && dialogue.speaking, walking, speed: pace, look: npc.look, aware: npc.aware });
            }
            if (nearest && !talk && !talking && !quietLabels) nearest.label.visible = true;
            const touch = document.documentElement.dataset.input === 'touch';
            touchTarget = talk && touch ? nearest : null;
            talkButton.hidden = !touchTarget;
            if (touchTarget) {
                const label = 'Praat met ' + nearest.staff.name.split(' ')[0];
                if (talkButton.textContent !== label) talkButton.textContent = label;
            }
            bubble.visible = talk && !touch;
            if (talk) {
                const c = nearest.character;
                bubble.position.set(c.position.x, c.position.y + c.userData.height + 0.42, c.position.z);
                bubble.userData.draw(keyLabel(), nearest.staff.name.split(' ')[0], nearest.staff.role.split(' · ').at(-1), minigames.isDone(game));
            }
            const pressed = interactKey?.take() || (tapped && tapped === touchTarget);
            tapped = null;
            if (talk) interactClaim.offer();
            if (talk && pressed) {
                interactClaim.claim();
                converse(nearest, game);
            }
            // The game doesn't stop for a chat: walking away ends it.
            if (talking && dialogue.isOpen() && player) {
                const c = talking.character;
                if (Math.hypot(c.position.x - player.x, c.position.z - player.z) > LEAVE_RADIUS) dialogue.close();
            }
        },
        inVehiclePath(x,z,c,s,halfLength,halfWidth) {
            for(const npc of npcs) {
                if(!npc.shown || !npc.ready) continue;
                const p=npc.character.position, dx=p.x-x, dz=p.z-z;
                if(p.y<3 && Math.abs(dx*c-dz*s)<halfLength && Math.abs(dx*s+dz*c)<halfWidth) return true;
            }
            return false;
        },
        isTalking: () => !!talking,
        /** Positions of the people out walking (for cows to make room). */
        walkers: () => npcs.filter(n => n.shown && n.ready && (n.walk || n.driven)).map(n => n.character.position),
        actor,
        /** Story mode: the director places everyone; nobody offers a minigame on their own. */
        setStoryMode(on) {
            if (storyMode === on) return;
            storyMode = on;
            for (const npc of npcs) {
                npc.walk?.resolve(false);
                npc.walk = null;
                npc.lookAtPlayer = true;
                if (!on && npc.home) {
                    npc.character.position.copy(npc.home.position);
                    npc.facing = npc.character.rotation.y = npc.home.facing;
                }
                setShown(npc, !on);
            }
        },
        set quietLabels(value) {
            quietLabels = value;
        },
        state: () => npcs.map(n => ({ id: n.def.id, ready: n.ready, x: n.character.position.x, z: n.character.position.z }))
    };
}
