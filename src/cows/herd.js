import { cubicleCount, cubicleCentre } from './cow-placement.js';

// The herd: a fixed number of cows (500 by default) spread at random over the
// barns' lying places (cubicles and straw yards), each with a home place of her
// own. A cow lies, gets up, walks to a free place at the feed fence, eats, and
// walks back. Walks follow a route over a grid of each barn that keeps out of the
// cubicle rows, the feed alleys and (in the game) anything solid, and a cow backs
// out of a cubicle or the fence before she turns, as cows do.
//
// Everything is in campus metres. A cow's position is her body centre; her yaw
// is the way her head points (0 = +z).

export const HERD = Object.freeze({
    size: 500,
    cell: 0.5, // m, route grid
    feedPitch: 0.8, // m between places at a feed fence
    neckToBody: 0.66, // metres from the feed rail to the eating pose origin
    yardArea: 9, // m² of straw yard per lying cow
    walk: [0.75, 1.1], // m/s
    backUp: 0.35, // m/s
    lie: [240, 900], // s
    getUp: [6, 20], // s standing in the cubicle before she leaves
    eat: [90, 420], // s
    settle: [4, 12], // s standing in the cubicle before she lies down
    eatShare: 0.7 // after getting up: share that goes to eat (the rest lies down again)
});

const NAMES = ['Anna', 'Bertha', 'Clara', 'Dora', 'Elsje', 'Fenna', 'Grietje', 'Hilda', 'Ida', 'Joke', 'Klaartje', 'Lies',
    'Marije', 'Nel', 'Ottje', 'Pietje', 'Rika', 'Saar', 'Tjits', 'Uulke', 'Vera', 'Wietske', 'Yfke', 'Zwaantje',
    'Bontje', 'Sterre', 'Madelief', 'Roosje', 'Dikkie', 'Mieke', 'Femke', 'Hinke', 'Geeske', 'Aaltje', 'Trijntje', 'Sjoukje'];

/** Small seeded generator, so the herd is the same on every visit. */
export function seeded(seed = 7) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export function insidePolygon(x, z, ring) {
    let hit = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const a = ring[i], b = ring[j];
        if ((a[1] > z) !== (b[1] > z) && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) hit = !hit;
    }
    return hit;
}

const inZone = (zone, x, z, margin = 0) => Math.abs(x - zone.x) <= zone.w / 2 + margin && Math.abs(z - zone.z) <= zone.d / 2 + margin;
const facing = yaw => ({ fx: Math.sin(yaw), fz: Math.cos(yaw) });
/** Extent of a zone along its facing direction (the cubicle's length, the feed strip's width). */
const depthOf = zone => (Math.abs(Math.sin(zone.yaw)) > Math.abs(Math.cos(zone.yaw)) ? zone.w : zone.d);
const lengthOf = zone => (Math.abs(Math.sin(zone.yaw)) > Math.abs(Math.cos(zone.yaw)) ? zone.d : zone.w);
const angle = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);

/**
 * The way a cubicle row's cows face. Some rows are authored the wrong way round:
 * their back is against another row while their front opens on an alley. Cows lie
 * head to head with their tails to the alley, so those rows are turned round.
 */
export function rowYaw(zone, zones) {
    const { fx, fz } = facing(zone.yaw), reach = depthOf(zone) / 2 + 0.6;
    const rowAt = (x, z) => zones.some(r => r !== zone && r.kind === 'bed' && Number.isFinite(r.yaw) && inZone(r, x, z));
    const backBlocked = rowAt(zone.x - fx * reach, zone.z - fz * reach);
    const frontBlocked = rowAt(zone.x + fx * reach, zone.z + fz * reach);
    return backBlocked && !frontBlocked ? Math.atan2(-fx, -fz) : zone.yaw;
}

/** Lying places of a barn: every cubicle, and a grid of places on each straw yard. */
export function lyingPlaces(zones, random = Math.random) {
    const places = [];
    for (const zone of zones) {
        if (zone.kind !== 'bed' || !(zone.w > 0 && zone.d > 0)) continue;
        if (Number.isFinite(zone.yaw)) {
            const yaw = rowYaw(zone, zones);
            for (let k = 0, n = cubicleCount(zone); k < n; k++) {
                const c = cubicleCentre(zone, k);
                places.push({ x: c.x, z: c.z, yaw, height: zone.height || 0, zone, slot: { zone, k } });
            }
        } else {
            const step = Math.sqrt(HERD.yardArea);
            const nx = Math.max(1, Math.floor(zone.w / step)), nz = Math.max(1, Math.floor(zone.d / step));
            for (let i = 0; i < nx; i++)
                for (let j = 0; j < nz; j++)
                    places.push({
                        x: zone.x - zone.w / 2 + (i + 0.5) * (zone.w / nx) + (random() - 0.5) * 0.6,
                        z: zone.z - zone.d / 2 + (j + 0.5) * (zone.d / nz) + (random() - 0.5) * 0.6,
                        yaw: random() * Math.PI * 2, height: zone.height || 0, zone, slot: null, yard: true
                    });
        }
    }
    return places;
}

/**
 * Places at the feed fences: along every feed strip at HERD.feedPitch, and one at
 * each feed bin (a feed zone without a direction faces like the nearest fence).
 */
export function feedPlaces(zones) {
    const fences = zones.filter(z => z.kind === 'feed' && Number.isFinite(z.yaw));
    const places = [];
    for (const zone of zones) {
        if (zone.kind !== 'feed' || !(zone.w > 0 && zone.d > 0)) continue;
        if (Number.isFinite(zone.yaw)) {
            const { fx, fz } = facing(zone.yaw);
            // Match the diagonal tubes at neck height, rather than drifting
            // along the rail by a few centimetres per cow.
            const side = Math.abs(zone.x)>10;
            const pitch = zone.praktijk ? (side ? .705 : .70)
                : zone.pen?.cubicles || zone.x < -206 ? .75 : zone.pitch || HERD.feedPitch;
            const first = zone.praktijk ? (side ? -21.45 : -21.63)
                : zone.pen?.cubicles ? -125.21 : zone.x < -206 ? -192.00 : null;
            const rail = lengthOf(zone)>3;
            const setback = rail ? HERD.neckToBody - depthOf(zone)/2 : .24;
            const length = lengthOf(zone), n = Math.floor(length / pitch + 1e-6);
            const ax = Math.abs(fx) > Math.abs(fz) ? 0 : 1, az = 1 - ax; // along the fence
            for (let i = 0; i < n; i++) {
                let s = (i + .5 - n / 2) * pitch;
                if(first!==null && az) s = first + Math.round((zone.z+s-first)/pitch)*pitch - zone.z;
                if(Math.abs(s)>length/2-.23) continue;
                const neck = { x: zone.x + ax * s, z: zone.z + az * s };
                places.push({ x: neck.x - fx * setback, z: neck.z - fz * setback, yaw: zone.yaw, height: zone.height || 0, zone });
            }
        } else {
            let near = null, best = Infinity;
            for (const f of fences) {
                const d = Math.hypot(f.x - zone.x, f.z - zone.z);
                if (d < best) (best = d), (near = f);
            }
            const yaw = near ? near.yaw : 0;
            const { fx, fz } = facing(yaw);
            const reach = Math.max(0, (Math.abs(fx) > Math.abs(fz) ? zone.w : zone.d) / 2 - 0.2);
            places.push({ x: zone.x - fx * (reach + HERD.neckToBody), z: zone.z - fz * (reach + HERD.neckToBody), yaw, height: zone.height || 0, zone, bin: true });
        }
    }
    return places;
}

/**
 * The route grid of one barn. Blocked: outside the footprint, the cubicle rows,
 * the feed bins, the feed alley beyond each fence, and whatever `blocked(x, z)`
 * says (walls and gates in the game). Cells are numbered i + j * nx.
 */
export function routeGrid(zones, footprint, blocked = null) {
    const cell = HERD.cell;
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
    const grow = (x, z) => ((minX = Math.min(minX, x)), (maxX = Math.max(maxX, x)), (minZ = Math.min(minZ, z)), (maxZ = Math.max(maxZ, z)));
    if (footprint?.length) for (const [x, z] of footprint) grow(x, z);
    else for (const zone of zones) grow(zone.x - zone.w / 2 - 4, zone.z - zone.d / 2 - 4), grow(zone.x + zone.w / 2 + 4, zone.z + zone.d / 2 + 4);
    const nx = Math.max(1, Math.ceil((maxX - minX) / cell)), nz = Math.max(1, Math.ceil((maxZ - minZ) / cell));
    const rows = zones.filter(z => z.kind === 'bed' && Number.isFinite(z.yaw));
    const bins = zones.filter(z => z.kind === 'feed' && !Number.isFinite(z.yaw));
    const alleys = zones.filter(z => z.kind === 'feed' && Number.isFinite(z.yaw)).map(zone => {
        const { fx, fz } = facing(zone.yaw), half = depthOf(zone) / 2;
        // From the fence (the strip's far edge) 3 m on into the feed alley.
        return { x: zone.x + fx * (half + 1.5), z: zone.z + fz * (half + 1.5), w: Math.abs(fx) > 0.5 ? 3 : lengthOf(zone) + 0.4, d: Math.abs(fx) > 0.5 ? lengthOf(zone) + 0.4 : 3 };
    });
    const solid = new Uint8Array(nx * nz);
    for (let j = 0; j < nz; j++)
        for (let i = 0; i < nx; i++) {
            const x = minX + (i + 0.5) * cell, z = minZ + (j + 0.5) * cell;
            solid[i + j * nx] =
                (footprint?.length && !insidePolygon(x, z, footprint)) ||
                rows.some(r => inZone(r, x, z, 0.05)) ||
                bins.some(b => inZone(b, x, z)) ||
                alleys.some(a => inZone(a, x, z)) ||
                (blocked && blocked(x, z))
                    ? 1
                    : 0;
        }
    // Connected areas (pens), so a cow only looks for food she can reach.
    const area = new Int32Array(nx * nz).fill(-1);
    let areas = 0;
    const stack = [];
    for (let start = 0; start < solid.length; start++) {
        if (solid[start] || area[start] >= 0) continue;
        area[start] = areas;
        stack.push(start);
        while (stack.length) {
            const c = stack.pop(), i = c % nx, j = (c - i) / nx;
            for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                const a = i + di, b = j + dj, n = a + b * nx;
                if (a < 0 || b < 0 || a >= nx || b >= nz || solid[n] || area[n] >= 0) continue;
                area[n] = areas;
                stack.push(n);
            }
        }
        areas++;
    }
    const cellAt = (x, z) => {
        const i = Math.floor((x - minX) / cell), j = Math.floor((z - minZ) / cell);
        return i < 0 || j < 0 || i >= nx || j >= nz ? -1 : i + j * nx;
    };
    const centre = c => ({ x: minX + ((c % nx) + 0.5) * cell, z: minZ + (Math.floor(c / nx) + 0.5) * cell });
    const open = c => c >= 0 && !solid[c];
    /** The open cell nearest (x, z), within `reach` metres. */
    function nearestOpen(x, z, reach = 1.5) {
        const c = cellAt(x, z);
        if (open(c)) return c;
        const r = Math.ceil(reach / cell);
        let best = -1, bestD = Infinity;
        const i0 = Math.floor((x - minX) / cell), j0 = Math.floor((z - minZ) / cell);
        for (let dj = -r; dj <= r; dj++)
            for (let di = -r; di <= r; di++) {
                const i = i0 + di, j = j0 + dj;
                if (i < 0 || j < 0 || i >= nx || j >= nz || solid[i + j * nx]) continue;
                const p = centre(i + j * nx), d = Math.hypot(p.x - x, p.z - z);
                if (d < bestD && d <= reach) (bestD = d), (best = i + j * nx);
            }
        return best;
    }
    /** Whether a straight walk from a to b crosses no blocked cell. */
    function clear(a, b) {
        const steps = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / (cell * 0.5));
        for (let s = 1; s < steps; s++) if (!open(cellAt(a.x + ((b.x - a.x) * s) / steps, a.z + ((b.z - a.z) * s) / steps))) return false;
        return true;
    }
    /** A* over the grid (8 directions, no corner cutting); points from a to b, straightened. */
    function route(from, to) {
        const start = nearestOpen(from.x, from.z), goal = nearestOpen(to.x, to.z);
        if (start < 0 || goal < 0 || area[start] !== area[goal]) return null;
        const g = new Float32Array(nx * nz).fill(Infinity), came = new Int32Array(nx * nz).fill(-1), done = new Uint8Array(nx * nz);
        const heap = [];
        const push = (c, f) => {
            heap.push([f, c]);
            for (let k = heap.length - 1; k > 0; ) {
                const p = (k - 1) >> 1;
                if (heap[p][0] <= heap[k][0]) break;
                [heap[p], heap[k]] = [heap[k], heap[p]];
                k = p;
            }
        };
        const pop = () => {
            const top = heap[0], last = heap.pop();
            if (heap.length) {
                heap[0] = last;
                for (let k = 0; ; ) {
                    const l = 2 * k + 1, r = l + 1;
                    let m = k;
                    if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
                    if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
                    if (m === k) break;
                    [heap[m], heap[k]] = [heap[k], heap[m]];
                    k = m;
                }
            }
            return top[1];
        };
        const gi = goal % nx, gj = Math.floor(goal / nx);
        const h = c => {
            const di = Math.abs((c % nx) - gi), dj = Math.abs(Math.floor(c / nx) - gj);
            return Math.max(di, dj) + 0.414 * Math.min(di, dj);
        };
        g[start] = 0;
        push(start, h(start));
        while (heap.length) {
            const c = pop();
            if (done[c]) continue;
            done[c] = 1;
            if (c === goal) break;
            const i = c % nx, j = (c - i) / nx;
            for (let dj = -1; dj <= 1; dj++)
                for (let di = -1; di <= 1; di++) {
                    if (!di && !dj) continue;
                    const a = i + di, b = j + dj;
                    if (a < 0 || b < 0 || a >= nx || b >= nz) continue;
                    const n = a + b * nx;
                    if (solid[n] || done[n]) continue;
                    if (di && dj && (solid[i + di + j * nx] || solid[i + (j + dj) * nx])) continue;
                    const cost = g[c] + (di && dj ? 1.414 : 1);
                    if (cost < g[n]) {
                        g[n] = cost;
                        came[n] = c;
                        push(n, cost + h(n));
                    }
                }
        }
        if (!done[goal]) return null;
        const cells = [];
        for (let c = goal; c >= 0; c = came[c]) cells.push(c);
        cells.reverse();
        // Straighten: from each kept point, skip ahead as far as the way is clear.
        const points = cells.map(centre);
        const path = [points[0]];
        for (let k = 0; k < points.length - 1; ) {
            let far = k + 1;
            for (let m = points.length - 1; m > far; m--) if (clear(points[k], points[m])) { far = m; break; }
            path.push(points[far]);
            k = far;
        }
        return path;
    }
    return { cell, nx, nz, minX, minZ, solid, area, areaAt: (x, z) => area[nearestOpen(x, z)] ?? -1, nearestOpen, clear, route, centre };
}

/** Where a cow stands to step into a place (or out of it): behind it, in the alley. */
function doorstep(place) {
    if (place.yard) return { x: place.x, z: place.z };
    const { fx, fz } = facing(place.yaw);
    const back = place.slot ? depthOf(place.zone) / 2 + 1.1 : 1.3;
    return { x: place.x - fx * back, z: place.z - fz * back };
}

/**
 * The herd. `barns`: [{ id, zones, footprint?, blocked? }] (zones as barn-interiors
 * makes them). `gridCache`: a WeakMap keyed by zone list, to reuse route grids.
 * Returns { cows, update(now), cow(id), byNumber(n) }; every cow is
 * { id, number, name, coat, born, barn, x, z, yaw, height, activity, zone, slot, reason }.
 */
export function createHerd({ barns, size = HERD.size, random = seeded(), now = Date.now(), gridCache = null }) {
    const between = ([lo, hi]) => lo + random() * (hi - lo);
    const stalls = [];
    for (const barn of barns) {
        const zones = barn.zones || [];
        const places = lyingPlaces(zones, random);
        if (!places.length) continue;
        let grid = gridCache?.get(zones);
        if (!grid) {
            grid = routeGrid(zones, barn.footprint, barn.blocked);
            gridCache?.set(zones, grid);
        }
        const feeds = feedPlaces(zones).map(p => ({ ...p, area: grid.areaAt(doorstep(p).x, doorstep(p).z), taken: null }));
        stalls.push({ barn, zones, places, grid, feeds });
    }

    // Every lying place in every barn, shuffled: the first `size` get a cow.
    const all = stalls.flatMap(s => s.places.map(place => ({ stall: s, place })));
    for (let i = all.length - 1; i > 0; i--) {
        const k = Math.floor(random() * (i + 1));
        [all[i], all[k]] = [all[k], all[i]];
    }
    const numbers = new Set();
    const cows = all.slice(0, size).map(({ stall, place }, index) => {
        let number;
        do number = 100 + Math.floor(random() * 9900);
        while (numbers.has(number));
        numbers.add(number);
        const ageDays = 700 + Math.floor(random() * 2200);
        const home = { ...place, door: doorstep(place) };
        home.area = stall.grid.areaAt(home.door.x, home.door.z);
        const cow = {
            id: String(number), number, index,
            name: NAMES[Math.floor(random() * NAMES.length)],
            coat: random() < 0.35 ? 'brown' : 'black',
            born: new Date(now - ageDays * 86400000).toISOString().slice(0, 10),
            barn: stall.barn.id, stall, home,
            speed: between(HERD.walk),
            x: place.x, z: place.z, yaw: place.yaw, height: place.height,
            activity: 'lying', zone: place.zone, slot: place.slot, feed: null,
            legs: null, until: 0, next: null, reason: ''
        };
        return cow;
    });

    const say = cow => {
        cow.reason = cow.activity === 'lying' ? (cow.slot ? `Ligt in ligbox ${cow.slot.k + 1}` : 'Ligt in het stro')
            : cow.activity === 'eating' ? 'Eet aan het voerhek'
            : cow.activity === 'walking' ? (cow.next === 'eat' ? 'Loopt naar het voerhek' : 'Loopt terug naar haar ligplek')
            : cow.slot && cow.feed === null ? 'Staat in haar ligbox' : 'Staat';
    };
    const rest = (cow, activity, at, seconds) => {
        cow.activity = activity;
        cow.until = at + seconds * 1000;
        cow.legs = null;
        say(cow);
    };
    const atHome = cow => {
        Object.assign(cow, { x: cow.home.x, z: cow.home.z, yaw: cow.home.yaw, height: cow.home.height, zone: cow.home.zone, slot: cow.home.slot });
    };
    const atFeed = (cow, f) => {
        Object.assign(cow, { x: f.x, z: f.z, yaw: f.yaw, height: f.height, zone: f.zone, slot: null });
    };

    /** A walk: backing out (when in a place), the route, stepping in. Returns legs or null. */
    function plan(cow, from, fromDoor, to, toDoor) {
        const route = cow.stall.grid.route(fromDoor, toDoor);
        if (!route) return null;
        const points = [{ x: cow.x, z: cow.z }];
        const legs = [];
        // `stepping`: into or out of a place (a cubicle, the fence), not along the route.
        const add = (p, backward, stepping = false) => {
            const a = points[points.length - 1], length = Math.hypot(p.x - a.x, p.z - a.z);
            if (length < 0.05) return;
            legs.push({ a, b: p, length, backward, stepping, yaw: backward ? from.yaw : angle(a, p) });
            points.push(p);
        };
        // Out of a cubicle or away from the fence backwards; off the straw forwards.
        add(fromDoor, !from.yard, true);
        for (const p of route.slice(1, -1)) add(p, false);
        add(toDoor, false);
        add({ x: to.x, z: to.z }, false, true);
        return legs.length ? legs : null;
    }
    function walk(cow, at, legs, next) {
        cow.activity = 'walking';
        cow.legs = legs;
        cow.backward = legs[0].backward;
        cow.stepping = legs[0].stepping;
        cow.leg = 0;
        cow.legStart = at;
        cow.next = next;
        cow.zone = null;
        cow.slot = null;
        cow.height = cow.home.zone.pen?.height || 0;
        say(cow);
    }
    function freeFeed(cow) {
        const options = cow.stall.feeds.filter(f => !f.taken && f.area === cow.home.area && f.zone.pen === cow.home.zone.pen);
        if (!options.length) return null;
        // Mostly one of the nearer places, now and then one further along.
        options.sort((a, b) => Math.hypot(a.x - cow.x, a.z - cow.z) - Math.hypot(b.x - cow.x, b.z - cow.z));
        return options[Math.floor(random() ** 2 * Math.min(options.length, 24))];
    }
    function goEat(cow, at) {
        const f = freeFeed(cow);
        const legs = f && plan(cow, cow.home, cow.home.door, f, doorstep(f));
        if (!legs) return rest(cow, 'lying', at, between(HERD.lie) * 0.5);
        f.taken = cow;
        cow.feed = f;
        walk(cow, at, legs, 'eat');
    }
    function goHome(cow, at) {
        const f = cow.feed;
        const legs = plan(cow, f, doorstep(f), cow.home, cow.home.door);
        if (!legs) return rest(cow, 'eating', at, 30);
        f.taken = null;
        cow.feed = null;
        walk(cow, at, legs, 'home');
    }

    // A herd in the middle of its day: most lying, a share at the fence, a few up.
    for (const cow of cows) {
        const r = random();
        if (r < 0.26) {
            const f = freeFeed(cow);
            if (f) {
                f.taken = cow;
                cow.feed = f;
                atFeed(cow, f);
                rest(cow, 'eating', now, between(HERD.eat) * random());
                continue;
            }
        }
        rest(cow, r < 0.33 ? 'standing' : 'lying', now, (r < 0.33 ? between(HERD.getUp) : between(HERD.lie)) * random());
    }

    function step(cow, at) {
        if (cow.activity === 'walking') {
            let leg = cow.legs[cow.leg];
            let t = (at - cow.legStart) / 1000;
            for (;;) {
                const time = leg.length / (leg.backward ? HERD.backUp : cow.speed);
                if (t < time) break;
                t -= time;
                cow.legStart += time * 1000;
                if (++cow.leg >= cow.legs.length) {
                    if (cow.next === 'eat') {
                        atFeed(cow, cow.feed);
                        rest(cow, 'eating', at, between(HERD.eat));
                    } else {
                        atHome(cow);
                        rest(cow, 'standing', at, between(HERD.settle));
                        cow.justBack = true;
                    }
                    return;
                }
                leg = cow.legs[cow.leg];
            }
            const k = t / (leg.length / (leg.backward ? HERD.backUp : cow.speed));
            cow.x = leg.a.x + (leg.b.x - leg.a.x) * k;
            cow.z = leg.a.z + (leg.b.z - leg.a.z) * k;
            cow.yaw = leg.yaw;
            cow.backward = leg.backward;
            cow.stepping = leg.stepping;
            const yard = cow.stall.zones.find(z => z.kind === 'bed' && !Number.isFinite(z.yaw) && inZone(z, cow.x, cow.z));
            cow.height = yard ? yard.height || 0 : 0;
            return;
        }
        cow.backward = cow.stepping = false;
        if (at < cow.until) return;
        if (cow.activity === 'lying') rest(cow, 'standing', at, between(HERD.getUp));
        else if (cow.activity === 'eating') goHome(cow, at);
        else if (cow.activity === 'standing') {
            // Just home from the fence, or up for a while: lie down, or go and eat.
            if (cow.justBack || random() > HERD.eatShare) {
                cow.justBack = false;
                rest(cow, 'lying', at, between(HERD.lie));
            } else goEat(cow, at);
        }
    }

    const byId = new Map(cows.map(c => [c.id, c]));
    return {
        cows,
        size: cows.length,
        capacity: all.length,
        barns: stalls.map(s => ({ id: s.barn.id, places: s.places.length, feeds: s.feeds.length, cows: cows.filter(c => c.stall === s).length })),
        cow: id => byId.get(String(id)),
        byNumber: n => byId.get(String(Number(n))),
        update(at = Date.now()) {
            for (const cow of cows) step(cow, at);
        }
    };
}
