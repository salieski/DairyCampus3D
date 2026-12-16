// Surveyed in campus world coordinates. From the reception apron via the barn,
// both bridges and the silage clamps, returning past the machinery shed.
export const SURFACES = Object.freeze({
    asphalt: { name: 'Asfalt', color: '#b5c5ee' },
    bridge: { name: 'Brug', color: '#49d9dd' },
    yard: { name: 'Erf', color: '#f5bc59' }
});

// Registration is beside the starting straight, clear of the racing line.
export const RACE_FLAG = Object.freeze({ x: 33, z: 69.5 });

const POINTS = [
    [33, 67],
    [22, 67],
    [16, 65],
    [14, 60],
    [16, 51],
    [21, 43],
    [26, 34],
    [29, 22],
    [29, 7],
    [29, -10],
    [28, -23],
    [25, -30],
    [16, -36],
    [12, -43],
    [11, -57],
    [11, -69],
    [11, -76],
    [8, -81.2],
    [3, -82.6],
    [0, -82.2],
    [-12, -84],
    [-25, -86],
    [-37, -89],
    [-49, -91.8],
    [-61, -95],
    [-71, -98],
    [-88, -99],
    [-105, -99],
    [-115, -101],
    [-119, -107],
    [-120, -119],
    [-120, -138],
    [-120, -155],
    [-120, -175],
    [-120, -196],
    [-119, -211],
    [-114, -222],
    [-104, -226],
    [-87, -226],
    [-76, -223],
    [-70, -215],
    [-69, -201],
    [-69.5, -189],
    [-69.5, -173],
    [-68.5, -164],
    [-65, -160],
    [-58, -158],
    [-46, -155.7],
    [-32, -152.9],
    [-15, -149.4],
    [3, -146.1],
    [16, -143.4],
    [23, -141],
    [26, -136],
    [26, -125],
    [26, -110],
    [26, -93],
    [26, -82],
    [29, -73],
    [39, -69],
    [47, -64],
    [48, -56],
    [44, -40],
    [40, -26],
    [39, -14],
    [43, -5],
    [54, -1],
    [59, 2],
    [60, 11],
    [60, 30],
    [60, 49],
    [59, 59],
    [55, 65],
    [46, 67]
];

export const TRACK_WIDTH = 5.8;

function catmull(p0, p1, p2, p3, t) {
    const t2 = t * t,
        t3 = t2 * t;
    return [0, 1].map(
        k =>
            0.5 *
            (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3)
    );
}

// The campus paving meshes share one surveyed level.
export function terrainHeight() {
    return -0.08;
}

export function createTrack(variant = 'praktijkstal') {
    // The longer EVA building occupies the south crossing. Use the north
    // service road in both directions, turning around the feed stores.
    const points =
        variant === 'eva'
            ? [
                  ...POINTS.slice(0, 11),
                  [29, -42],
                  [26, -57],
                  [26, -76],
                  [26, -93],
                  [26, -115],
                  [26, -135],
                  [23, -141],
                  [16, -143.4],
                  [3, -146.1],
                  [-15, -149.4],
                  [-28, -152],
                  [-31, -149],
                  [-31, -136],
                  [-31, -112],
                  [-31, -98],
                  [-34, -91],
                  ...POINTS.slice(21)
              ]
            : POINTS;
    // Dense polyline first, then resampled at 1 m.
    const dense = [];
    const n = points.length;
    for (let i = 0; i < n; i++) {
        const p0 = points[(i - 1 + n) % n],
            p1 = points[i],
            p2 = points[(i + 1) % n],
            p3 = points[(i + 2) % n];
        for (let k = 0; k < 40; k++) dense.push(catmull(p0, p1, p2, p3, k / 40));
    }
    const pts = [];
    let carry = 0;
    for (let i = 0; i < dense.length; i++) {
        const a = dense[i],
            b = dense[(i + 1) % dense.length];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        let d = carry;
        while (d < len) {
            pts.push([a[0] + ((b[0] - a[0]) * d) / len, a[1] + ((b[1] - a[1]) * d) / len]);
            d += 1;
        }
        carry = d - len;
    }
    const length = pts.length;
    const samples = pts.map(([x, z], i) => {
        const [nx, nz] = pts[(i + 1) % length],
            [px, pz] = pts[(i - 1 + length) % length];
        const tx = nx - px,
            tz = nz - pz,
            tl = Math.hypot(tx, tz) || 1;
        const bridge = x < -39 && x > -68 && z > -163;
        const surface = bridge ? 'bridge' : x < -68 || z > 36 ? 'yard' : 'asphalt';
        const narrow = bridge || (z < -75 && x > -65) || (variant === 'eva' && x > 23 && z < -28) || (x > 53 && z < 57);
        return { x, z, s: i, dx: tx / tl, dz: tz / tl, surface, y: terrainHeight(), narrow };
    });

    // Positive offset moves to screen right when facing along the route.
    function at(distance, offset = 0) {
        const i = ((distance % length) + length) % length;
        const a = samples[Math.floor(i)],
            b = samples[(Math.floor(i) + 1) % length],
            t = i % 1;
        const dx = a.dx + t * (b.dx - a.dx),
            dz = a.dz + t * (b.dz - a.dz);
        return { ...a, dx, dz, x: a.x + t * (b.x - a.x) - dz * offset, z: a.z + t * (b.z - a.z) + dx * offset, heading: Math.atan2(dx, dz) };
    }

    /** Nearest sample to (x, z), searching around `hint` (the last known index). */
    function nearest(x, z, hint = null, reach = 40) {
        let best = 0,
            bestD = Infinity;
        const scan = i => {
            const p = samples[((i % length) + length) % length];
            const d = (p.x - x) ** 2 + (p.z - z) ** 2;
            if (d < bestD) ((bestD = d), (best = ((i % length) + length) % length));
        };
        if (hint === null) for (let i = 0; i < length; i++) scan(i);
        else for (let i = hint - reach; i <= hint + reach; i++) scan(i);
        const p = samples[best];
        // Signed distance to the side (+ is to the right of travel).
        const lateral = (x - p.x) * -p.dz + (z - p.z) * p.dx;
        return { index: best, sample: p, lateral, distance: Math.sqrt(bestD) };
    }

    const boosts = [
        [29, 13, -1],
        [29, -13, 1],
        ...(variant === 'eva'
            ? [
                  [28, -45, -1],
                  [-31, -118, 1]
              ]
            : [[11, -55, -1]]),
        [-29, -87, 1],
        [-84, -99, -1],
        [-108, -99, 1],
        [-120, -132, -1],
        [-120, -171, 1],
        [-120, -201, -1],
        [-95, -226, 1],
        [-69, -191, -1],
        ...(variant === 'eva'
            ? []
            : [
                  [-15, -149, 1],
                  [24, -132, -1],
                  [26, -92, 1]
              ]),
        [45, -43, -1],
        [60, 16, 1],
        [60, 46, -1]
    ].map(([x, z, side]) => ({ s: nearest(x, z).index, side }));
    const sections = [
        [33, 67, 'Receptie'],
        [29, 24, variant === 'eva' ? 'EVA' : 'Praktijkstal'],
        [-46, -91, 'Voedingstal'],
        [-119, -112, 'Sleufsilo’s'],
        [-68, -164, 'Noordbrug'],
        [45, -61, 'Machineberging'],
        [59, 53, 'Finish']
    ].map(([x, z, name]) => ({ s: nearest(x, z).index, name }));
    return { samples, length, nearest, at, width: TRACK_WIDTH, boosts, sections, variant };
}
