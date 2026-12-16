// The course follows campus roads automatically. Lane choice, cornering speed
// and catching consecutive boost pads are the player's job.
export const VEHICLES = Object.freeze({
    bike: {
        id: 'bike',
        name: 'Fiets',
        blurb: 'Vlot op de weg. Neem de bochten van binnen.',
        max: { asphalt: 16, yard: 12, bridge: 12 },
        accel: 8,
        steer: 3.3,
        bonus: 5,
        width: 0.45
    },
    juno: {
        id: 'juno',
        name: 'Juno',
        blurb: 'Draait snel en pakt makkelijk een turbo mee.',
        max: { asphalt: 13.9, yard: 14.5, bridge: 12 },
        accel: 10,
        steer: 4.2,
        bonus: 5.7,
        width: 0.77
    },
    exos: {
        id: 'exos',
        name: 'Exos',
        blurb: 'Komt traag op gang, maar heeft de sterkste turbo.',
        max: { asphalt: 13, yard: 15, bridge: 10 },
        accel: 5,
        steer: 2.7,
        bonus: 7,
        width: 1.23
    }
});

export const COWS = Object.freeze([
    { id: 'dikkie', name: 'Dikkie', title: 'Loopt rustig met je mee', pace: 10.1, coat: 'black' },
    { id: 'bella', name: 'Bella', title: 'Daagt je uit in de bochten', pace: 13.15, coat: 'brown' },
    { id: 'storm', name: 'Storm', title: 'Alleen bij te houden met turbo’s', pace: 14.3, coat: 'black' }
]);

export function cowSpeed(cow, surface, gap) {
    const pace = cow.pace * (surface === 'bridge' ? 0.86 : surface === 'yard' ? 1.02 : 1);
    return pace * (1 - Math.max(-0.04, Math.min(0.04, gap / 900)));
}

export function startDriver(track) {
    return { ...track.at(-6, 1), total: -6, lane: 0, offset: 1, speed: 0, steer: 0, boost: 0, hits: 0, next: 0 };
}

export function stepVehicle(track, spec, state, input, dt) {
    const here = track.at(state.total);
    const ahead = track.at(state.total + 7);
    const turn = here.dx * ahead.dz - here.dz * ahead.dx;
    const steer = state.steer + (input.steer - state.steer) * (1 - Math.exp(-11 * dt));
    const lane = Math.max(-1, Math.min(1, state.lane + steer * spec.steer * dt));
    const boost = Math.max(0, state.boost - dt);
    const corner = Math.min(1, Math.abs(turn) * 1.6);
    const loss = corner * (3 - Math.sign(turn) * lane * 2);
    const target = Math.max(0, input.throttle) * (spec.max[here.surface] + (boost > 0 ? spec.bonus : 0) - loss);
    const speed =
        state.speed < target
            ? Math.min(target, state.speed + (boost > 0 ? 21 : spec.accel) * dt)
            : Math.max(target, state.speed - dt * (input.throttle < 0 ? 21 : !input.throttle ? 6 : 10));
    const total = state.total + speed * dt;
    // Taper lateral travel before a narrow crossing so the vehicle stays on the deck.
    const limit = Math.min(1.67, (here.narrow || ahead.narrow ? 1.68 : 2.85) - spec.width);
    const offset = state.offset == null ? 1 : state.offset + (limit * lane - state.offset) * (1 - Math.exp(-10 * dt));
    const pose = track.at(total, offset);
    pose.heading -= Math.atan2(offset - (state.offset ?? 1), Math.max(speed, 10) * dt) * 0.45;
    const pad = track.boosts[state.next];
    const crossed = pad && total >= pad.s;
    const hit = crossed && lane * pad.side > (spec.id === 'juno' ? 0.25 : 0.42);
    return {
        ...pose,
        speed,
        total,
        lane,
        offset,
        steer,
        boost: hit ? 2.35 : boost,
        hits: state.hits + (hit ? 1 : 0),
        next: state.next + (crossed ? 1 : 0)
    };
}
