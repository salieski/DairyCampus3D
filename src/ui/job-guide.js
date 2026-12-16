import { THREE as T } from '../lib/three.js';
import { RACE_FLAG } from '../race/race-track.js';
import { roleIn } from '../data/campus-npcs.js';
import { staffById } from '../data/staff-characters.js';

// Use the staff walking grid for turns and follow each person’s current position.
const stops = [
    ['renske-de-jong', 'Meetstal'],
    ['martin-de-bree', 'Voedingstal'],
    ['race', 'Koeienrace'],
    ['tiny-van-der-wal', 'Receptie'],
    ['toos-lettinga', 'Terras'],
    ['bert-klandermans', 'Praktijkstal'],
    ['aebe-aalberts', 'Voerhek'],
    ['fokke-alma', 'Melkstal'],
    ['anna-klaver', 'Voerkeuken']
];

export function createJobGuide(game, counter) {
    const next = document.createElement('button');
    next.className = 'job-guide';
    next.type = 'button';
    next.title = 'Volgende bestemming (G)';
    next.innerHTML = '<span></span><b></b>';
    counter.append(next);
    const arrow = next.querySelector('b');
    const text = next.querySelector('span');
    const direction = new T.Vector3();
    let index = -1;
    let trip = null;
    function bearing(key, p, x, z) {
        const direct = Math.hypot(x - p.x, z - p.z);
        const now = performance.now();
        if (
            game.walkingRoute &&
            game.campus.loaded &&
            direct > 3 &&
            (trip?.key !== key ||
                (!trip.pending &&
                    now > trip.refresh &&
                    (Math.hypot(p.x - trip.fromX, p.z - trip.fromZ) > 3 || Math.hypot(x - trip.x, z - trip.z) > 2)))
        ) {
            // Each request owns its result, so cycling through jobs cannot
            // redirect the current pointer when an earlier search finishes.
            const request = { key, fromX: p.x, fromZ: p.z, x, z, pending: true, refresh: now + 1400 };
            if (trip?.key === key && Math.hypot(p.x - trip.fromX, p.z - trip.fromZ) < 10) request.path = trip.path;
            trip = request;
            game.walkingRoute(p.x, p.z, x, z).then((path) => {
                request.path = path?.slice(1);
                request.pending = false;
            });
        }
        const path = trip?.key === key && direct > 3 ? trip.path : null;
        while (path?.length > 1 && Math.hypot(path[0][0] - p.x, path[0][1] - p.z) < 1) path.shift();
        let dx = x - p.x,
            dz = z - p.z,
            metres = direct;
        if (path?.length > 1) {
            dx = path[0][0] - p.x;
            dz = path[0][1] - p.z;
            metres = Math.hypot(dx, dz);
            for (let i = 1; i < path.length; i++)
                metres += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
        }
        return { dx, dz, metres };
    }
    function cycle() {
        if (!game.gates.canInteract() || game.race?.active) return;
        index = index === stops.length - 1 ? -1 : index + 1;
    }
    next.onclick = cycle;
    window.addEventListener('keydown', (e) => {
        if (e.code === 'KeyG' && !e.repeat && !/INPUT|TEXTAREA/.test(e.target.tagName)) cycle();
    });
    function update() {
        const stop = stops[index];
        let label = 'Kies een spel';
        arrow.hidden = !stop;
        if (stop) {
            const [id, place] = stop;
            const variant = game.campus.barnVariant;
            const role = roleIn(id, variant);
            const actor = role && game.campusNpcs?.actor(id);
            const target = actor?.ready ? actor.position : null;
            const [x, z] = target ? [target.x, target.z] : role?.spot || [RACE_FLAG.x, RACE_FLAG.z];

            const { dx, dz, metres } = bearing(variant + ':' + id + ':' + place, game.player.avatarPos, x, z);
            game.bootstrap.camera.getWorldDirection(direction);
            const angle = Math.atan2(dx, -dz) - Math.atan2(direction.x, -direction.z);
            arrow.style.transform = `rotate(${angle}rad)`;
            const name = role
                ? (game.player.localCharacterRig?.model?.userData.staffId === id
                      ? 'Tony'
                      : staffById(id).name.split(' ')[0]) + ' · '
                : '';
            const area =
                variant === 'eva' && role?.eva ? 'EVA' : place;
            const done = role && (role.games || [role.game]).every((g) => game.minigames.isDone(g));
            label = `${done ? '✓ ' : ''}${name}${area} · ${Math.round(metres)} m`;
        }
        if (text.textContent !== label) text.textContent = label;
    }
    // The player is constructed after the guide. First update runs in the game loop.
    return { update };
}
