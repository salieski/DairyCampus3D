// Taming Juno (S13), as pure rules the director renders in the world.
// Phase 1 "balance": stay upright on a panicking Juno for 15 s with left/right.
// Phase 2 "route": drive it along the feed fence to the far end.
// Phase 3 "feed": drive back along the other fence pushing feed piles; a cow
// steps into the alley at about 60 %. Winning needs the end of the route and
// at least 75 % of the feed pushed. Falling off only restarts the phase.

export const TAMING = Object.freeze({
    balanceSeconds: 15,
    feedNeeded: 0.75,
    cowAt: 0.6,
    maxSpeed: 3.0,
    reverseSpeed: 1.2,
    turnRate: 2.1,
    offRoute: 3.2,
    pileReach: 1.25,
    cowSeconds: 4,
    safeCowSpeed: 1.2
});

export function routeLength(route) {
    let length = 0;
    for (let i = 1; i < route.length; i++) length += Math.hypot(route[i][0] - route[i - 1][0], route[i][1] - route[i - 1][1]);
    return length;
}

/** Point and heading at arc length `s` along a polyline (clamped to its ends). */
export function routePoint(route, s) {
    let left = Math.max(0, s);
    for (let i = 1; i < route.length; i++) {
        const [x0, z0] = route[i - 1];
        const [x1, z1] = route[i];
        const len = Math.hypot(x1 - x0, z1 - z0);
        if (left <= len || i === route.length - 1) {
            const f = len > 0 ? Math.min(1, left / len) : 0;
            return { x: x0 + (x1 - x0) * f, z: z0 + (z1 - z0) * f, heading: Math.atan2(x1 - x0, z1 - z0) };
        }
        left -= len;
    }
    const [x, z] = route[route.length - 1];
    return { x, z, heading: 0 };
}

/** Closest arc length on the route to (x, z) and the distance to it. */
export function project(route, x, z) {
    let best = { s: 0, d: Infinity };
    let base = 0;
    for (let i = 1; i < route.length; i++) {
        const [x0, z0] = route[i - 1];
        const [x1, z1] = route[i];
        const dx = x1 - x0, dz = z1 - z0;
        const len2 = dx * dx + dz * dz;
        const f = len2 > 0 ? Math.max(0, Math.min(1, ((x - x0) * dx + (z - z0) * dz) / len2)) : 0;
        const d = Math.hypot(x - (x0 + dx * f), z - (z0 + dz * f));
        if (d < best.d) best = { s: base + f * Math.sqrt(len2), d };
        base += Math.sqrt(len2);
    }
    return best;
}

/**
 * Balance meter step, an inverted pendulum: any lean grows by itself, `drift`
 * pushes, left/right counter it. |b| > 1 is a fall.
 */
export function balanceStep(b, { left = false, right = false } = {}, dt, drift) {
    return b + (drift + 0.9 * b + (right ? 1.6 : 0) - (left ? 1.6 : 0)) * dt;
}

/** Feed piles along the second half of the route, just off the fence side. */
export function feedPiles(route, split, spacing = 3.2) {
    const total = routeLength(route);
    const piles = [];
    for (let s = split + 2.5; s < total - 1.5; s += spacing) {
        const p = routePoint(route, s);
        const side = piles.length % 2 ? 0.55 : -0.55;
        piles.push({ x: p.x + Math.cos(p.heading) * side, z: p.z - Math.sin(p.heading) * side, s, pushed: false });
    }
    return piles;
}

export function createTaming({ route, split, blocked = () => false, rng = Math.random } = {}) {
    const total = routeLength(route);
    const splitAt = split ?? routeLength(route.slice(0, 2));
    let piles = feedPiles(route, splitAt);
    const s = {
        phase: 'balance',
        t: 0,
        balance: 0,
        drift: 0,
        x: route[0][0],
        z: route[0][1],
        heading: routePoint(route, 0).heading,
        speed: 0,
        progress: 0,
        cow: null,
        cowDone: false,
        falls: 0
    };

    function startPhase(phase) {
        s.phase = phase;
        s.t = 0;
        s.balance = 0;
        s.drift = (rng() - 0.5) * 0.6;
        s.speed = 0;
        s.cow = null;
        const at = phase === 'feed' ? splitAt : 0;
        const p = routePoint(route, at);
        s.x = p.x;
        s.z = p.z;
        s.heading = p.heading;
        s.progress = at;
        if (phase === 'feed') {
            piles = feedPiles(route, splitAt);
            s.cowDone = false;
        }
    }

    const fed = () => (piles.length ? piles.filter(p => p.pushed).length / piles.length : 1);
    // 1 = full panic, 0 = calm; beeps and wobble follow it.
    const panic = () => {
        if (s.phase === 'balance') return 1 - 0.35 * Math.min(1, s.t / TAMING.balanceSeconds);
        if (s.phase === 'route') return 0.65 - 0.3 * (s.progress / splitAt);
        if (s.phase === 'feed') return 0.35 - 0.35 * ((s.progress - splitAt) / (total - splitAt));
        return 0;
    };

    function fall(events, why) {
        s.falls++;
        events.push({ type: 'fall', why });
        const phase = s.phase;
        s.phase = 'fallen';
        s.fallenFrom = phase;
    }

    return {
        state: s,
        get piles() {
            return piles;
        },
        get total() {
            return total;
        },
        get split() {
            return splitAt;
        },
        fed,
        panic,
        /** Restart the phase that was lost (after the fade). */
        retry() {
            startPhase(s.fallenFrom || 'balance');
        },
        start() {
            startPhase('balance');
        },
        /** Advances one frame; returns events for the director to show. */
        step(dt, input = {}) {
            const events = [];
            if (s.phase === 'fallen' || s.phase === 'won') return events;
            s.t += dt;
            if (s.phase === 'balance') {
                // The drift wanders and flips; stronger early on.
                s.drift += (rng() - 0.5) * 3.2 * dt;
                s.drift = Math.max(-1.1, Math.min(1.1, s.drift)) * (1 - 0.1 * dt);
                if (Math.abs(s.balance) > 0.35 && rng() < dt * 0.6) s.drift = -Math.sign(s.balance) * 0.2 + s.drift * 0.5;
                s.balance = balanceStep(s.balance, input, dt, s.drift * (0.7 + 0.5 * panic()));
                if (Math.abs(s.balance) > 1) fall(events, 'balance');
                else if (s.t >= TAMING.balanceSeconds) {
                    startPhase('route');
                    events.push({ type: 'phase', phase: 'route' });
                }
                return events;
            }

            // Driving: up/down throttle, left/right steer.
            const throttle = (input.up ? 1 : 0) - (input.down ? 1 : 0);
            const target = throttle > 0 ? TAMING.maxSpeed : throttle < 0 ? -TAMING.reverseSpeed : 0;
            s.speed += (target - s.speed) * (1 - Math.exp(-(throttle ? 1.8 : 3) * dt));
            const steer = (input.left ? 1 : 0) - (input.right ? 1 : 0);
            s.heading += steer * TAMING.turnRate * dt * Math.min(1, Math.abs(s.speed) / 0.8 + 0.3);
            const nx = s.x + Math.sin(s.heading) * s.speed * dt;
            const nz = s.z + Math.cos(s.heading) * s.speed * dt;
            if (blocked(nx, nz)) {
                if (Math.abs(s.speed) > 2.4) {
                    fall(events, 'wall');
                    return events;
                }
                events.push({ type: 'bump' });
                s.speed *= -0.3;
            } else {
                s.x = nx;
                s.z = nz;
            }

            const at = project(route, s.x, s.z);
            s.offRoute = at.d > TAMING.offRoute;
            if (!s.offRoute && at.s <= s.progress + 4 && at.s > s.progress) s.progress = at.s;

            if (s.phase === 'feed') {
                for (const p of piles) {
                    if (!p.pushed && Math.hypot(p.x - s.x, p.z - s.z) < TAMING.pileReach) {
                        p.pushed = true;
                        events.push({ type: 'pile' });
                    }
                }
                const along = (s.progress - splitAt) / (total - splitAt);
                if (!s.cow && !s.cowDone && along >= TAMING.cowAt) {
                    const p = routePoint(route, Math.min(total - 1, s.progress + 5));
                    s.cow = { x: p.x, z: p.z, t: 0 };
                    events.push({ type: 'cow', x: p.x, z: p.z });
                }
                if (s.cow) {
                    s.cow.t += dt;
                    const d = Math.hypot(s.cow.x - s.x, s.cow.z - s.z);
                    if (d < 1.3) {
                        if (Math.abs(s.speed) > TAMING.safeCowSpeed) {
                            fall(events, 'cow');
                            return events;
                        }
                        // Juno stops dead in front of her.
                        s.x -= Math.sin(s.heading) * s.speed * dt;
                        s.z -= Math.cos(s.heading) * s.speed * dt;
                        s.speed = 0;
                    }
                    if (s.cow.t > TAMING.cowSeconds) {
                        s.cow = null;
                        s.cowDone = true;
                        events.push({ type: 'cowGone' });
                    }
                }
            }

            const end = s.phase === 'route' ? splitAt : total;
            if (s.progress >= end - 1.2) {
                if (s.phase === 'route') {
                    startPhase('feed');
                    events.push({ type: 'phase', phase: 'feed' });
                } else if (fed() >= TAMING.feedNeeded) {
                    s.phase = 'won';
                    s.speed = 0;
                    events.push({ type: 'won' });
                } else {
                    fall(events, 'feed');
                }
            }
            return events;
        }
    };
}
