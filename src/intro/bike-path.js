// Route and riding pose for the bicycle intro, kept free of the DOM so it can be tested.

// Centre line of the diagonal approach road (world x, z).
export const LOOP_PATH = [[-24.5, 153], [-12.6, 123]];
// Through the gate and round the bend on the paving (not across the lawn), onto the square.
export const RIDE_PATH = [[-12.6, 123], [-8, 111], [-2.5, 101], [0.5, 93], [3.2, 87], [6.2, 80.5], [6.6, 76], [3.4, 70.5], [-1.2, 66.5]];

/** Point and direction at distance `s` along a polyline of [x, z] points. */
export function alongPath(points, s) {
    let left = Math.max(0, s);
    for (let i = 0; i + 1 < points.length; i++) {
        const [x0, z0] = points[i], [x1, z1] = points[i + 1];
        const len = Math.hypot(x1 - x0, z1 - z0);
        if (left <= len || i + 2 === points.length) {
            const t = Math.min(1, left / len);
            return { x: x0 + (x1 - x0) * t, z: z0 + (z1 - z0) * t, dx: (x1 - x0) / len, dz: (z1 - z0) / len, done: left >= len && i + 2 === points.length };
        }
        left -= len;
    }
    const [x, z] = points[points.length - 1];
    return { x, z, dx: 0, dz: 1, done: true };
}

export function pathLength(points) {
    let sum = 0;
    for (let i = 0; i + 1 < points.length; i++) sum += Math.hypot(points[i + 1][0] - points[i][0], points[i + 1][1] - points[i][1]);
    return sum;
}

// Bicycle geometry in the model's own units (metres before scaling; +x forward,
// +y up, +z to the rider's right). Measured from bicycle.glb in Blender.
export const BIKE = Object.freeze({
    saddle: [-0.31, 0.924], // top of the saddle (x, y)
    crank: [-0.041, 0.306], // bottom bracket centre (x, y)
    crankRadius: 0.172,
    pedalZ: 0.13,
    // Crank-arm angle of each pedal at rest (radians about +z, from +x).
    pedalAngle: { left: -1.986, right: 1.156 },
    grip: [0.29, 1.15, 0.27],
    wheelRadius: 0.333
});

// The rider's legs (metres): thigh and shin lengths are measured from the rider's
// rig when it loads (setRiderLegs). crotch: how high the thigh roots sit above the
// saddle top when seated (the pelvis resting on it: about 10 cm).
// ankle: the ankle joint's height above the sole, so the shoe rests on the pedal.
export const RIDER = { crotch: 0.1, thigh: 0.424, shin: 0.296, ankle: 0.05 };
export function setRiderLegs({ thigh, shin, ankle }) {
    RIDER.thigh = thigh;
    RIDER.shin = shin;
    if (ankle) RIDER.ankle = ankle;
}

// Seated upright on a Dutch city bike: the hip joint a little behind the
// saddle's top point and just above it (the pelvis rests on the saddle), the
// pelvis tilted back onto it and the back upright. Metres / radians, bike space.
export const SEAT = { back: 0.05, up: 0, pelvis: 0.35, lean: -0.2, sink: 0.005 };
if (typeof window !== 'undefined') window.__bikeTune = SEAT;

const hipSeat = s => [BIKE.saddle[0] * s - SEAT.back, BIKE.saddle[1] * s + RIDER.crotch + SEAT.up];

/**
 * Largest bike scale at which the rider, seated on the saddle, still reaches the
 * lowest pedal with a slightly bent knee (`slack` of her full leg).
 */
export function fitBikeScale(slack = 0.95) {
    const reach = (RIDER.thigh + RIDER.shin) * slack;
    let lo = 0.3, hi = 1.2;
    for (let i = 0; i < 40; i++) {
        const s = (lo + hi) / 2;
        const [hx, hy] = hipSeat(s);
        const far = Math.hypot(hx - BIKE.crank[0] * s, hy - BIKE.crank[1] * s) + BIKE.crankRadius * s;
        // The ankle sits above the pedal, so it needs a little less reach.
        if (far - RIDER.ankle <= reach) lo = s;
        else hi = s;
    }
    return lo;
}

/** Hip joint position (bike space, scaled) with the rider seated on the saddle. */
export const seatPoint = s => hipSeat(s);

/** Ankle target for `side` ('left' | 'right') at crank rotation `crank` (bike space, scale s). */
export function pedalPoint(side, crank, s) {
    const a = BIKE.pedalAngle[side] + crank;
    const r = BIKE.crankRadius * s;
    return [
        BIKE.crank[0] * s + Math.cos(a) * r - 0.02,
        BIKE.crank[1] * s + Math.sin(a) * r + RIDER.ankle,
        (side === 'left' ? -1 : 1) * BIKE.pedalZ * s
    ];
}

/** Hand target on the grip for `side` (bike space, scale s). */
export const gripPoint = (side, s) => [BIKE.grip[0] * s, BIKE.grip[1] * s, (side === 'left' ? -1 : 1) * BIKE.grip[2] * s];

/**
 * Two-bone IK: where the middle joint (knee, elbow) goes for a chain rooted at
 * `root` reaching for `target`, bending towards `pole`. Arrays of [x, y, z].
 * Out-of-reach targets straighten the chain towards them.
 */
export function twoBoneMid(root, target, l1, l2, pole) {
    const d = target.map((v, i) => v - root[i]);
    const len = Math.hypot(...d) || 1e-6;
    const n = d.map(v => v / len);
    const D = Math.min(len, (l1 + l2) * 0.9999);
    const a = (l1 * l1 - l2 * l2 + D * D) / (2 * D);
    const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    const dot = pole.reduce((sum, v, i) => sum + v * n[i], 0);
    let p = pole.map((v, i) => v - n[i] * dot);
    const pl = Math.hypot(...p) || 1;
    p = p.map(v => v / pl);
    return root.map((v, i) => v + n[i] * a + p[i] * h);
}

/** Body sway and bob for crank angle `phi` (the limbs come from IK). */
export function ridingPose(phi, effort = 0) {
    const c = Math.cos(phi);
    return {
        lean: 0.42 + 0.12 * effort,
        roll: 0.035 * c * (0.4 + effort),
        head: -0.32 - 0.06 * effort,
        bob: 0.01 * Math.abs(c)
    };
}
