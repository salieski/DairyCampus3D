import { createTrack } from './race-track.js';
import { VEHICLES, COWS, stepVehicle, startDriver, cowSpeed } from './race-vehicles.js';
import { createRaceScene } from './race-scene.js';
import { createRaceUi } from './race-ui.js';

// The cow race as a mode of its own: loaded on demand (this whole folder is a separate
// chunk), it takes the renderer and camera from the campus while it runs and gives
// them back after. Optional: the story does not wait for it and nothing depends on it.

export function createRaceMode({
    renderer,
    camera,
    campusScene,
    campus,
    renderCampus,
    keyState,
    getPad = () => null,
    touchInput = { moveX: 0, moveZ: 0 },
    avatar = null,
    rig = null,
    sfx = null,
    onEnter = () => {},
    onExit = () => {}
}) {
    let track = createTrack(campus?.barnVariant);
    const ui = createRaceUi({ track });
    let active = false;
    let session = null;
    let resolveRace = null;
    let quitRequested = false;

    ui.onQuit(() => (quitRequested = true));
    window.addEventListener(
        'keydown',
        e => {
            if (!session || session.phase === 'done') return;
            if (e.code === 'Escape') {
                e.preventDefault();
                e.stopImmediatePropagation();
                quitRequested = true;
            } else if (e.code === 'KeyR') respawn();
        },
        true
    );

    function input() {
        const pad = getPad();
        let throttle = (keyState.KeyW || keyState.ArrowUp ? 1 : 0) - (keyState.KeyS || keyState.ArrowDown || keyState.Space ? 1 : 0);
        let steer = (keyState.KeyD || keyState.ArrowRight ? 1 : 0) - (keyState.KeyA || keyState.ArrowLeft ? 1 : 0);
        if (pad) {
            if (Math.abs(pad.moveZ) > 0.2) throttle = -pad.moveZ;
            if (Math.abs(pad.moveX) > 0.15) steer = pad.moveX;
            // Gas: RT/R2 or A/✕ held; brake: LT/L2 or X/□ held.
            const gas = Math.max(pad.rt || 0, pad.held?.a ? 1 : 0);
            const brake = Math.max(pad.lt || 0, pad.held?.x ? 1 : 0);
            if (gas > 0.05 || brake > 0.05) throttle = gas - brake;
        }
        if (Math.abs(touchInput.moveZ) > 0.15) throttle = -touchInput.moveZ;
        if (Math.abs(touchInput.moveX) > 0.12) steer = touchInput.moveX;
        const touch = ui.input();
        return { throttle: touch.throttle || throttle, steer: touch.steer || steer };
    }

    function respawn() {
        if (!session || session.phase !== 'race') return;
        const p = session.player;
        Object.assign(p, track.at(p.total), { lane: 0, steer: 0, offset: 0 });
        session.scene3d.snapCamera();
    }

    async function build(vehicleId, cowId) {
        const spec = VEHICLES[vehicleId];
        const cow = COWS.find(c => c.id === cowId) || COWS[1];

        const scene3d = createRaceScene({ track, campusScene, vehicleId, cow, avatar, rider: rig?.hero });
        await scene3d.ready.catch(error => {
            scene3d.dispose();
            throw error;
        });
        session = {
            spec,
            cow,
            scene3d,
            phase: 'countdown',
            t: 0,
            raceTime: 0,
            player: startDriver(track),
            rival: { s: -6, finish: null, speed: 0, offset: -1 },
            shown: ''
        };
    }

    function finish(won) {
        const s = session;
        s.phase = 'done';
        ui.hud(false);
        ui.countdown(null);
        sfx?.play?.(won ? 'win' : 'lose');
        const saved = s.player.finish ? ui.saveBest(s.spec.id, s.player.finish) : { best: null, newBest: false };
        ui.result({ won, time: s.player.finish, cowTime: s.rival.finish, best: saved.best, newBest: saved.newBest, cowName: s.cow.name }).then(
            choice => resolveRace?.(choice)
        );
    }

    function update(dt) {
        const s = session;
        if (!s) return;
        dt = Math.min(dt, 0.05);
        if (quitRequested) {
            quitRequested = false;
            s.phase = 'done';
            ui.hud(false);
            ui.countdown(null);
            resolveRace?.('leave');
            return;
        }
        const p = s.player,
            r = s.rival;
        s.t += dt;
        if (s.phase === 'countdown') {
            const n = 3 - Math.floor(s.t);
            const label = n > 0 ? String(n) : 'START!';
            if (label !== s.shown) {
                s.shown = label;
                ui.countdown(label);
                sfx?.play?.(n > 0 ? 'tick' : 'objective');
            }
            if (s.t >= 3) {
                s.phase = 'race';
            }
        }
        const racing = s.phase === 'race';
        if (racing) s.raceTime += dt;
        if (s.shown === 'START!' && s.raceTime >= .65) {
            ui.countdown(null);
            s.shown = '';
        }

        if (racing) {
            const last = p.hits;
            Object.assign(p, stepVehicle(track, s.spec, p, input(), dt));
            if (p.hits > last) sfx?.play?.('objective');
            else if (p.next !== s.passed && p.next) sfx?.play?.('tick');
            s.passed = p.next;
            if (p.total >= track.length) p.finish = s.raceTime;
        }
        // Keep the cow in the opposite lane during a pass. At a bridge, both
        // hug their respective edges, following the same curve as the camera.
        const gap = r.s - p.total;
        const at = track.at(r.s);
        r.speed = racing ? cowSpeed(s.cow, at.surface, gap) : 0;
        if (!r.finish) r.s += r.speed * dt;
        else r.speed = 0;
        if (!r.side) r.side = -1;
        if (Math.abs(gap) > 4 && Math.abs(p.lane) > 0.3) r.side = -Math.sign(p.lane);
        if (Math.abs(gap) < 5 && r.side * p.lane > 0) {
            // Give the rival room on a close pass.
            const separation = (s.spec.width + 0.52) * Math.max(0, 1 - Math.max(0, Math.abs(gap) - 2) / 3);
            p.offset = r.side * Math.min(r.side * (p.offset ?? 1), Math.abs(r.offset) - separation);
            const lane = track.at(p.total, p.offset);
            p.x = lane.x;
            p.z = lane.z;
        }
        r.offset += ((at.narrow ? 1.04 : 1.77) * r.side - r.offset) * (1 - Math.exp(-4 * dt));
        const pose = track.at(r.s, r.offset);
        r.x = pose.x;
        r.z = pose.z;
        r.heading = pose.heading;
        r.surface = pose.surface;
        if (racing && !r.finish && r.s >= track.length) r.finish = s.raceTime;
        s.scene3d.update(dt, { player: p, cowState: r, camera, surface: p.surface, intro: Math.max(0, 1 - s.t / 3) });

        if (s.phase !== 'done') {
            ui.paint({
                position: p.total >= r.s ? 1 : 2,
                time: s.raceTime,
                speed: p.speed,
                surface: p.surface,
                player: p,
                cow: r,
                warn: p.boost > 0 ? 'Turbo!' : ''
            });
            if (racing && p.finish) finish(!r.finish || p.finish <= r.finish);
        }
    }

    function teardown() {
        session?.scene3d.dispose();
        session = null;
        quitRequested = false;
    }

    return {
        get active() {
            return active;
        },
        /** The course borrows the campus scene while normal simulation waits. */
        get racing() {
            return !!session;
        },
        /** Choose, race, again or another vehicle, until the player leaves. */
        async open() {
            if (active) return;
            if (campus?.barnVariant && track.variant !== campus.barnVariant) {
                track = createTrack(campus.barnVariant);
                ui.setTrack(track);
            }
            const original = { position: camera.position.clone(), rotation: camera.quaternion.clone(), fov: camera.fov };
            active = true;
            onEnter();
            ui.show(true);
            try {
                for (let choice = await ui.choose(); choice; ) {
                    await ui.fade(1, 0.35);
                    await build(choice.vehicleId, choice.cowId);
                    ui.hud(true);
                    const completed = new Promise(resolve => (resolveRace = resolve));
                    await ui.fade(0, 0.45);
                    const next = await completed;
                    resolveRace = null;
                    await ui.fade(1, 0.3);
                    teardown();
                    if (next === 'again') continue;
                    await ui.fade(0, 0.3);
                    if (next === 'change') choice = await ui.choose();
                    else break;
                }
            } finally {
                teardown();
                ui.show(false);
                ui.fade(0, 0.01);
                camera.position.copy(original.position);
                camera.quaternion.copy(original.rotation);
                camera.fov = original.fov;
                camera.updateProjectionMatrix();
                active = false;
                onExit();
            }
        },
        update,
        /** The controller: on the track Menu/Options stops and Y/△ puts you back on the
         *  road; on the screens it picks. Says which one took it. */
        controller(gp) {
            if (session && session.phase !== 'done') {
                if (gp.pause) quitRequested = true;
                else if (gp.phone) respawn();
                return 'race';
            }
            return ui.controller(gp);
        },
        render() {
            if (session) renderCampus ? renderCampus() : renderer.render(campusScene, camera);
        },
        state: () =>
            session && {
                phase: session.phase,
                vehicle: session.spec.id,
                cow: session.cow.id,
                lap: Math.floor(session.player.total / track.length),
                boosts: session.player.hits,
                length: track.length,
                total: Math.round(session.player.total),
                cowAt: Math.round(session.rival.s),
                time: +session.raceTime.toFixed(2),
                speed: +session.player.speed.toFixed(2),
                x: session.player.x,
                z: session.player.z,
                heading: session.player.heading,
                hint: session.player.s
            }
    };
}
