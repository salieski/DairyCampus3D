import { focusCost } from '../input/focus.js';
import { RACE_FLAG } from '../race/race-track.js';
import { THREE as T } from '../lib/three.js';
import {
    SPOTS,
    LOCATIONS,
    INFO,
    INFO_SPOTS,
    JUNO_PRACTICE_ROUTE,
    JUNO_EVA_ROUND,
    JUNO_TAMING_ROUTE,
    JUNO_TAMING_SPLIT,
    CALVES,
    locationAt,
    playBlock
} from './places.js';
import { createNoGoTape } from './no-go-tape.js';
import { interactClaim } from '../input/interact-claim.js';
import { inputHints } from '../input/input-hints.js';
import { createKitchenTask } from './kitchen-task.js';
import { RAIL } from './feed-robots.js';
import { createTaming, TAMING } from './juno-taming.js';
import { gaze } from './gaze.js';

// Free play: every place, machine and minigame on the campus is open, and each
// one stands on its own. This offers what can be done where Isabel stands (a
// prompt and E): read an info card, ride Juno round the EVA feed fences, load
// the feed kitchen, replay the data and carousel minigames, start the cow race.
// The staff around the campus offer their own minigames (campus-npcs.js), and the
// foreman by the lever switches between the praktijkstal and EVA (barn-switch.js).

const KILL_Y = -25;
const V = (x, y, z) => new T.Vector3(x, y, z);

export function createFreePlay({
    state,
    ui,
    world,
    npcs,
    dialogue,
    minigames,
    player,
    thirdPerson,
    camera,
    controls,
    campus,
    barnSwitch,
    phone,
    keyState,
    getPad = () => null,
    interactKey,
    isBlocked = () => false,
    isPlaying = () => true,
    onRace = null,
    toast = () => {}
}) {
    let active = false;
    let busy = null; // name of the running moment (an info card, the mixing)
    let taming = null; // riding Juno
    let clock = 0;
    let safeClock = 0;
    const lastSafe = new T.Vector3(SPOTS.playerStart.x, 0, SPOTS.playerStart.z);
    const timers = [];
    const ground = (x, z) => {
        const y = campus.groundHeight ? campus.groundHeight(x, z) : 0;
        return Number.isFinite(y) ? y : 0;
    };
    gaze.positionOf = id => (id === 'isabel' ? player.avatarPos : id === 'juno' ? world.juno.position : null);

    // Frame driven, so waits follow the game clock.
    function wait(seconds) {
        return new Promise(resolve => timers.push({ t: seconds, resolve }));
    }

    function putPlayer(spot) {
        if (!spot) return;
        const y = ground(spot.x, spot.z);
        player.avatarPos.set(spot.x, y, spot.z);
        player.avatarVelocity.set(0, 0, 0);
        player.robloxAvatar.position.copy(player.avatarPos);
        if (Number.isFinite(spot.yaw)) player.robloxAvatar.rotation.y = spot.yaw;
        lastSafe.copy(player.avatarPos);
        thirdPerson.snapBehind(player.robloxAvatar.rotation.y);
    }
    const faceTowards = (x, z) => (player.robloxAvatar.rotation.y = Math.atan2(x - player.avatarPos.x, z - player.avatarPos.z));

    // --- Where Isabel may go ------------------------------------------------------------
    // Player movement asks the campus; the campus asks here: inside the grounds, not at the calves.
    campus.gate = (x0, z0, x1, z1) => (active ? playBlock(x0, z0, x1, z1) : null);
    // The hanging feed robots: solid for the player, and they stop for anyone in their way.
    campus.movers = (x, z, y = 0) =>
        world.triomatics.some(m => {
            const p = m.root.position;
            return y < p.y + 2.9 && y + 1.7 > p.y && Math.abs(x - p.x) < 0.66 + 0.3 && Math.abs(z - p.z) < 1.86 + 0.3;
        });
    world.feedPeople = () => [player.avatarPos, ...(npcs.walkers?.() || [])];
    const tape = createNoGoTape({ zones: [CALVES], byName: name => campus.dressing?.byName(name) || null });
    campus.ready?.then(() => tape.update([CALVES])).catch(() => {});
    /** Walking into the edge of the grounds explains itself, for as long as she keeps pushing. */
    function explainGate() {
        const v = player.avatarVelocity;
        const pad = getPad();
        const keys = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].some(k => keyState[k]);
        const pushing = player.avatarIsWalking || Math.hypot(v.x, v.z) > 0.2 || keys || !!(pad && Math.hypot(pad.moveX || 0, pad.moveZ || 0) > 0.3);
        if (!pushing) return;
        const p = player.avatarPos, yaw = player.robloxAvatar.rotation.y;
        const block = campus.gate(p.x, p.z, p.x + Math.sin(yaw) * 0.8, p.z + Math.cos(yaw) * 0.8);
        if (block) ui.restricted ? ui.restricted(block, '') : toast(block.text);
    }

    // The feed kitchen: carrying the ration to the belt by hand.
    const kitchen = createKitchenTask({
        parent: world.root,
        ground,
        byName: name => campus.dressing?.byName(name) || null,
        pop: (text, at) => world.pop(text, at, { color: text === 'NEE' ? '#ff6a4d' : '#9cf07a', size: 0.7, life: 1.1 }),
        puff: (at, color) => world.puff(V(at.x, at.y, at.z), { color, size: 1.1, life: 1.2, vel: V(0, 0.5, 0) })
    });

    const raceFlag = { cloth: null, rest: new T.Quaternion(), bound: false };
    const flagSway = new T.Quaternion(), flagAxis = new T.Vector3(0, 1, 0);
    function bindRaceFlag() {
        if (raceFlag.bound || !campus.dressing) return;
        raceFlag.bound = true;
        raceFlag.cloth = campus.dressing.byName('RaceFlag_Cloth');
        if (raceFlag.cloth) raceFlag.rest.copy(raceFlag.cloth.quaternion);

    }

    // --- The world ------------------------------------------------------------------------
    /** Juno drives the feed fence of whichever barn stands. */
    function junoRound() {
        if (taming) return;
        if (campus.barnVariant === 'eva') world.juno.setState('FREE_ROAM', { route: JUNO_EVA_ROUND });
        else world.juno.setState('NORMAL_AUTONOMOUS', { route: JUNO_PRACTICE_ROUTE });
    }

    /** Sets up the campus for free play. Safe to call any number of times. */
    function applyWorld() {
        player.localCharacterRig?.setHero();
        npcs.setStoryMode(false);
        npcs.quietLabels = false;
        barnSwitch.setStoryMode(false);
        barnSwitch.rearm();
        // Fracture the barns for the lever in the background, a few ms a frame.
        barnSwitch.prepare?.();
        junoRound();
        world.juno.show(true);
        world.exos.visible = true;
        world.parkExos(campus.barnVariant);
        world.bike.visible = true;
        world.fartCow.visible = world.hammerCow.visible = world.blockCow.visible = false;
        phone.phone?.refresh?.();
    }
    campus.onBarnVariant?.(() => {
        world.parkExos(campus.barnVariant);
        junoRound();
        phone.phone?.refresh?.();
    });

    // --- Phone: the map and what has been looked at ----------------------------------------
    const where = (x, z) => locationAt(x, z, undefined, campus.barnVariant);
    phone.phone?.setStory({
        map() {
            const here = where(player.avatarPos.x, player.avatarPos.z);
            return {
                locations: Object.entries(LOCATIONS)
                    .filter(([, l]) => !l.variant || l.variant === campus.barnVariant)
                    .map(([id, l]) => ({ id, name: l.name, box: l.box, unlocked: true, current: here === id })),
                player: { x: player.avatarPos.x, z: player.avatarPos.z }
            };
        },
        found() {
            return Object.entries(INFO)
                .filter(([id]) => state.flags['info:' + id])
                .map(([, info]) => ({ title: info.title, body: info.body, location: LOCATIONS[info.location]?.name || '' }));
        }
    });
    state.on(() => phone.phone?.refresh?.());

    // --- Info points ----------------------------------------------------------------------
    function infoPosition(id) {
        if (id === 'juno') return world.juno.position;
        if (id === 'exos') return world.exos.position;
        if (id === 'triomatic') return world.triomatics[1].root.position;
        return INFO_SPOTS[id] || null;
    }
    /** A card about a place in the praktijkstal is not there once EVA stands (Juno and Exos move along). */
    function infoAvailable(id) {
        if (id === 'exos') return world.exos.visible;
        if (id === 'juno') return true;
        const variant = LOCATIONS[INFO[id].location]?.variant;
        return !variant || variant === campus.barnVariant;
    }
    async function viewInfo(id) {
        await moment('info-' + id, async () => {
            const at = infoPosition(id);
            if (at) faceTowards(at.x, at.z);
            await ui.showCard(INFO[id]);
            state.setFlag('info:' + id, true);
        });
    }

    /** Input stays locked until it ends, whatever happens. */
    async function moment(name, body) {
        if (busy) return false;
        busy = name;
        state.lockInput('scene');
        ui.setPrompt(null);
        try {
            await body();
            return true;
        } catch (error) {
            console.error('Free play:', name, error);
            return false;
        } finally {
            busy = null;
            gaze.clear();
            state.unlockInput('scene');
        }
    }

    function petCow(cow) {
        player.robloxAvatar.rotation.y = Math.atan2(cow.x - player.avatarPos.x, cow.z - player.avatarPos.z);
        for (let i = 0; i < 3; i++)
            setTimeout(() => world.pop('♥', new T.Vector3(cow.x + (Math.random() - 0.5) * 0.6, 1.9 + i * 0.25, cow.z), { color: '#ff5d8f', size: 0.9, life: 1.4 }), i * 180);
    }

    async function replay(game, speaker) {
        state.lockInput('minigame');
        try {
            await minigames.open(game, speaker);
        } finally {
            state.unlockInput('minigame');
        }
    }

    // --- What can be done here -------------------------------------------------------------
    const xz = v => ({ x: v.x, z: v.z });
    function interactables() {
        const list = [];
        for (const id of Object.keys(INFO)) {
            if (!infoAvailable(id)) continue;
            // The card and the ride share Juno's spot: once read, E rides (in EVA).
            if (id === 'juno' && state.flags['info:juno'] && campus.barnVariant === 'eva') continue;
            const at = infoPosition(id);
            // Big machines: reachable from any side of their collision box (which the
            // wall check would otherwise take for a wall).
            const solid = id === 'exos' || id === 'triomatic';
            const r = id === 'exos' ? 3.6 : id === 'triomatic' ? 3.2 : 2.4;
            if (at) list.push({ id: 'info-' + id, x: at.x, z: at.z, r, solid, label: `Bekijk ${INFO[id].title}`, run: () => viewInfo(id) });
        }
        if (onRace) list.push({ id: 'race', x: RACE_FLAG.x, z: RACE_FLAG.z, r: 2.4, label: 'Koeienrace', run: () => onRace() });
        list.push(...kitchen.items());
        if (!kitchen.active) {
            const t = world.triomatics[0].root.position;
            list.push({ id: 'ration', x: t.x, z: t.z, r: 3.2, solid: true, label: 'Rantsoen instellen', run: () => askKitchen() });
        }
        if (campus.barnVariant === 'eva') list.push({ id: 'juno', ...xz(world.juno.position), r: 2.4, label: 'Rijd met Juno', run: () => startRide() });
        // Bert's data game: talk to Bert at his PC (campus-npcs).
        list.push({ id: 'carousel', x: SPOTS.rotaryControl.x, z: SPOTS.rotaryControl.z, r: 2.4, label: 'Carrousel kalibreren', run: () => replay('carousel', '') });
        return list;
    }

    /** No prompts through walls: the player must be able to walk towards the item until
     *  half its radius. Solid machines are exempt: their own box blocks that walk. */
    function reachable(p, item, d) {
        if (item.solid || !campus.canTraverse) return true;
        const stop = item.r * 0.5;
        if (d <= stop) return true;
        const steps = Math.ceil((d - stop) / 0.4);
        const ux = (item.x - p.x) / d, uz = (item.z - p.z) / d;
        let x = p.x, z = p.z;
        for (let s = 1; s <= steps; s++) {
            const t = Math.min(d - stop, s * 0.4);
            const nx = p.x + ux * t, nz = p.z + uz * t;
            if (!campus.canTraverse(x, z, nx, nz, p.y)) return false;
            x = nx;
            z = nz;
        }
        return true;
    }

    // --- The feed kitchen: the loading Triomatic comes to the belt and waits for the feed ----
    /** The Triomatic asks first; Ja starts the feed kitchen task. */
    async function askKitchen() {
        if (kitchen.active || dialogue.isOpen()) return;
        const robot = world.triomatics[world.feedRobots.loader].root.position;
        const choice = await dialogue.talk({
            speaker: 'Triomatic',
            anchor: () => V(robot.x, robot.y + 3.3, robot.z),
            voice: 0.6,
            lines: ['Mijn mengbak is leeg. Ik heb een nieuw rantsoen nodig.'],
            ask: 'Wil je het rantsoen instellen?'
        });
        if (choice === 0) startKitchen();
    }

    function startKitchen() {
        if (kitchen.active) return;
        const loader = world.feedRobots.loader;
        world.moveTriomatic(loader, RAIL.fill);
        kitchen.start({
            done: () => kitchenDone(),
            refuse: (feed, why, bay) => {
                ui.subtitle(
                    'Rantsoen',
                    why === 'bay'
                        ? `Dit vak is voor ${bay.toLowerCase()}. ${feed} moet in het vak met het ${feed.toLowerCase()}-bordje.`
                        : why === 'enough'
                          ? `Genoeg ${feed.toLowerCase()}. Kijk naar het lijstje.`
                          : `${feed}? Die staat niet op het lijstje.`
                );
                setTimeout(() => ui.subtitle(null), 2600);
            }
        });
    }

    async function kitchenDone() {
        kitchen.stop();
        minigames.complete("ration");
        if (player.localCharacterRig) player.localCharacterRig.carrying = false;
        ui.setMeters(null);
        const loader = world.feedRobots.loader;
        const robot = world.triomatics[loader].root.position;
        await moment('ration-done', async () => {
            world.pop('MENGEN', V(robot.x, 3.2, robot.z), { color: '#ffd83a', size: 0.9, life: 2 });
            await wait(2.2);
            // Off along the rail with the new ration, dosing into the RIC bins.
            const going = world.moveTriomatic(loader, RAIL.split - 4);
            world.feedRobots.dose(loader, 7);
            ui.banner('Rantsoen ingesteld!');
            await Promise.race([going, wait(10)]);
        });
        world.feedRobots.release(loader);
    }

    // --- Riding Juno round the EVA feed fences ------------------------------------------------
    function startRide() {
        if (taming || busy) return;
        const game = createTaming({
            route: JUNO_TAMING_ROUTE,
            split: JUNO_TAMING_SPLIT,
            blocked: (x, z) => !!campus.blocked?.(x, 0, z)
        });
        taming = { game, beep: 1.4, side: 1, fading: false, cow: null, t: 0 }; // first beep after the start pop
        state.lockInput('minigame');
        ui.setPrompt(null);
        world.juno.setState('TAMING', { at: { x: JUNO_TAMING_ROUTE[0][0], z: JUNO_TAMING_ROUTE[0][1], yaw: Math.PI } });
        game.start();
        world.pop('BEEP BEEP!', world.juno.position.clone().setY(1.8), { color: '#ff9ad5', size: 1.0, life: 1.2 });
        ui.banner('Fase 1 · Blijf in balans', 2.2);
        thirdPerson.release();
        // Her own nameplate would swing out sideways with the ride's lean.
        if (player.nameSprite) player.nameSprite.visible = false;
    }

    function stopRide(won) {
        if (!taming) return;
        taming = null;
        ui.setMeters(null);
        world.blockCow.visible = false;
        state.unlockInput('minigame');
        player.robloxAvatar.rotation.z = 0;
        if (player.nameSprite) player.nameSprite.visible = true;
        world.juno.tilt(0, 0);
        putPlayer({ x: world.juno.position.x + 1.2, z: world.juno.position.z + 0.6, yaw: player.robloxAvatar.rotation.y });
        junoRound();
        if (!won) return;
        world.pop('beep ♪', world.juno.position.clone().setY(1.8), { color: '#9cf07a', size: 1.1, life: 1.6 });
        ui.banner('Rondje gereden!');
    }
    window.addEventListener(
        'keydown',
        e => {
            if (e.key === 'Escape' && taming) {
                e.preventDefault();
                e.stopImmediatePropagation();
                stopRide(false);
            }
        },
        true
    );

    function updateRide(dt) {
        const tm = taming;
        const { game } = tm;
        const s = game.state;
        const pad = getPad();
        const input = {
            left: !!(keyState.KeyA || keyState.ArrowLeft || (pad && pad.moveX < -0.35)),
            right: !!(keyState.KeyD || keyState.ArrowRight || (pad && pad.moveX > 0.35)),
            up: !!(keyState.KeyW || keyState.ArrowUp || (pad && pad.moveZ < -0.35)),
            down: !!(keyState.KeyS || keyState.ArrowDown || (pad && pad.moveZ > 0.35))
        };
        if (pad?.cancel) return stopRide(false);
        if (!tm.fading) {
            for (const e of game.step(dt, input)) {
                if (e.type === 'fall') fallOff(e.why);
                else if (e.type === 'phase') ui.banner(e.phase === 'route' ? 'Fase 2 · Eén ronde langs het voerhek' : 'Fase 3 · Schuif het voer terug', 2.4);
                else if (e.type === 'pile') world.puff(V(s.x, 0.4, s.z), { color: '#b99a52', size: 0.8, life: 0.7 });
                else if (e.type === 'bump') world.pop('BONK', V(s.x, 1.6, s.z), { size: 0.7, life: 0.6 });
                else if (e.type === 'cow') {
                    world.placeObject(world.blockCow, e.x, e.z, Math.PI / 2);
                    tm.cow = { x: e.x, z: e.z };
                    world.pop('beep...', V(s.x, 1.8, s.z), { color: '#ff9ad5', size: 0.9, life: 1.2 });
                } else if (e.type === 'cowGone') {
                    world.blockCow.visible = false;
                    tm.cow = null;
                } else if (e.type === 'won') {
                    return stopRide(true);
                }
            }
        }
        // The cow ambles out of the alley, extremely slowly.
        if (tm.cow && world.blockCow.visible) world.blockCow.position.x += dt * 0.28;
        // Juno and Isabel on top of it.
        const panic = game.panic();
        const heading = s.phase === 'balance' ? Math.PI + Math.sin(tm.t * 3) * 0.3 * panic : s.heading;
        tm.t += dt;
        world.juno.place(s.x, s.z, heading);
        const lean = s.phase === 'balance' ? s.balance : Math.sin(tm.t * 9) * 0.05 * panic;
        world.juno.tilt(0, -lean * 0.12);
        const top = world.juno.position.y + 0.62;
        player.avatarPos.set(s.x, top, s.z);
        player.robloxAvatar.position.copy(player.avatarPos);
        player.robloxAvatar.rotation.y = heading;
        player.robloxAvatar.rotation.z = -lean * 0.35;
        // Beeps calm down as Juno does.
        tm.beep -= dt;
        if (tm.beep <= 0 && panic > 0.08) {
            tm.beep = 0.5 + (1 - panic) * 2.4;
            // Beside Juno, alternating sides: above Isabel's head it sits in the follow camera's view.
            tm.side = -tm.side;
            const bx = s.x + Math.cos(heading) * 1.3 * tm.side, bz = s.z - Math.sin(heading) * 1.3 * tm.side;
            world.pop(panic > 0.6 ? 'BEEP' : 'beep', V(bx, 1.3, bz), { color: '#ff9ad5', size: 0.4 + panic * 0.4, life: 0.7 });
        }
        // Follow camera.
        const back = V(s.x - Math.sin(heading) * 3.6, top + 2.6, s.z - Math.cos(heading) * 3.6);
        camera.position.lerp(back, 1 - Math.exp(-4 * dt));
        const look = V(s.x + Math.sin(heading) * 2, top + 0.6, s.z + Math.cos(heading) * 2);
        camera.lookAt(look);
        controls.target.copy(look);
        const along = s.phase === 'feed' ? (s.progress - game.split) / (game.total - game.split) : s.phase === 'route' ? s.progress / game.split : 0;
        ui.setMeters(
            s.phase === 'balance'
                ? [
                      { label: 'Balans', value: s.balance, centre: true, warn: Math.abs(s.balance) > 0.7 },
                      { label: `Nog ${Math.max(0, Math.ceil(TAMING.balanceSeconds - s.t))} s`, value: s.t / TAMING.balanceSeconds }
                  ]
                : [
                      { label: s.offRoute ? 'Terug naar het hek!' : 'Ronde', value: along, warn: !!s.offRoute },
                      ...(s.phase === 'feed' ? [{ label: 'Voer', value: game.fed(), zone: [TAMING.feedNeeded, 1] }] : [])
                  ]
        );
    }

    async function fallOff(why) {
        const tm = taming;
        if (!tm || tm.fading) return;
        tm.fading = true;
        world.pop(why === 'cow' ? 'BOEH!' : 'OEPS!', V(tm.game.state.x, 2, tm.game.state.z), { size: 1, life: 1 });
        await ui.fade(1, 0.35);
        if (taming !== tm) return ui.fade(0, 0.3);
        tm.game.retry();
        world.blockCow.visible = false;
        tm.cow = null;
        await wait(0.3);
        await ui.fade(0, 0.35);
        tm.fading = false;
        ui.banner(why === 'feed' ? 'Nog niet genoeg voer teruggeschoven' : 'Nog een keer!', 2.4);
    }

    // --- Frame update ---------------------------------------------------------------------------
    let promptFor = null;
    const facing = new T.Vector3();
    function worldTarget(p) {
        camera.getWorldDirection(facing);
        let best = null, cost = Infinity;
        for (const item of interactables()) {
            const dx = item.x - p.x, dz = item.z - p.z, d = Math.hypot(dx, dz);
            if (d >= item.r || !reachable(p, item, d)) continue;
            const score = focusCost(dx, dz, facing, promptFor?.id === item.id)
                - (item.id.startsWith('bay-') ? 3 : 0);
            if (score < cost) {
                best = item;
                cost = score;
            }
        }
        return { best, cost };
    }
    function canAct() {
        return (
            active &&
            isPlaying() &&
            !busy &&
            !taming &&
            !barnSwitch.isRunning() &&
            !dialogue.isOpen() &&
            !dialogue.isCoolingDown() &&
            !minigames.isOpen() &&
            !ui.cardOpen &&
            !isBlocked()
        );
    }

    function update(dt) {
        dt = Math.min(dt, 0.1);
        clock += dt;
        for (let i = timers.length - 1; i >= 0; i--) {
            const timer = timers[i];
            timer.t -= dt;
            if (timer.t <= 0) {
                timers.splice(i, 1);
                timer.resolve();
            }
        }
        world.update(dt, active && !taming ? player.avatarPos : null);
        kitchen.update(dt, player.avatarPos, player.robloxAvatar.rotation.y);
        kitchen.tickArrow(dt);
        bindRaceFlag();
        if (raceFlag.cloth) raceFlag.cloth.quaternion.copy(raceFlag.rest).multiply(flagSway.setFromAxisAngle(flagAxis, Math.sin(clock * 2.1) * 0.25));
        if (player.localCharacterRig) player.localCharacterRig.carrying = !!kitchen.carrying;
        if (kitchen.active && !taming) {
            const p=player.avatarPos;
            ui.setMeters(Math.hypot(p.x+104,p.z+80)<24 ? kitchen.meters() : null);
        }
        if (!active) return;
        if (taming) return updateRide(dt);

        // Kill plane: never lose Isabel under the world.
        const p = player.avatarPos;
        if (p.y < KILL_Y) putPlayer({ x: lastSafe.x, z: lastSafe.z, yaw: player.robloxAvatar.rotation.y });
        else if ((safeClock += dt) > 1 && player.isGrounded && !busy) {
            safeClock = 0;
            lastSafe.copy(p);
        }

        // Outlines on the machines whose card has not been read yet.
        for (const id of ['juno', 'exos', 'triomatic']) {
            const at = infoPosition(id);
            const show = infoAvailable(id) && !state.flags['info:' + id] && at && Math.hypot(at.x - p.x, at.z - p.z) < 14;
            world.outline(id, !!show);
        }

        if (canAct() || busy) explainGate();
        if (!canAct() || interactClaim.offered || interactClaim.claimed) {
            ui.setPrompt(null);
            promptFor = null;
            interactKey.take();
            return;
        }
        const { best } = worldTarget(p);
        promptFor = best;
        ui.setPrompt(best?.label || null, best ? () => promptFor === best && canAct() && best.run() : null);
        if (best) interactClaim.offer();
        if (interactKey.take() && best) {
            interactClaim.claim();
            best.run();
        }
    }

    return {
        /** Called when the menu hands over: you stand in front of the reception (`name`: picked after Spelen). */
        begin({ name = '', resume } = {}) {
            active = true;
            applyWorld();
            putPlayer(resume || SPOTS.playerStart);
            if (resume) {
                for (const id of resume.seen) state.setFlag('info:' + id);
                toast('Welkom terug op de campus!');
                return;
            }
            const ps = inputHints.padStyle === 'playstation';
            const greeting = name ? `Welkom, ${name.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)}! ` : '';
            toast(
                greeting +
                    'Verken de campus op je eigen tempo. ' +
                    (inputHints.device === 'gamepad'
                        ? `${ps ? '□' : 'X'}: praten en ontdekken · ${ps ? 'Options' : 'Menu'}: besturing`
                        : inputHints.device === 'touch'
                          ? 'Tik op ‘Praat met’ bij een medewerker.'
                          : 'E: praten en ontdekken · H: besturing')
            );
        },
        prefersWorld(cost) { return canAct() && worldTarget(player.avatarPos).cost < cost; },
        get kitchenActive() {return kitchen.active;},
        update,
        applyWorld,
        /** Petting a cow (the cow prompt's action button): hearts over her. */
        petCow(cow) {
            if (!canAct()) return false;
            petCow(cow);
            return true;
        },
        /** True while the ride's camera owns the view (skip camera collision). */
        get cinematicCamera() {
            return !!taming;
        },
        get active() {
            return active;
        },
        get busy() {
            return busy || (taming ? 'taming' : null);
        },
        get carrying() {
            return !!kitchen.carrying;
        },
        get taming() {
            return !!taming;
        },
        state: () => ({
            barn: campus.barnVariant,
            busy: busy || null,
            taming: taming ? { phase: taming.game.state.phase, progress: taming.game.state.progress, fed: taming.game.fed() } : null,
            locked: state.lockReasons,
            seen: Object.keys(state.flags).filter(k => k.startsWith('info:') && state.flags[k]).map(k => k.slice(5)),
            prompt: promptFor?.label || null
        }),
        /** Debug: start a thing directly. */
        debug: { startRide, finishRide: () => taming && stopRide(true), startKitchen, kitchen, viewInfo }
    };
}
