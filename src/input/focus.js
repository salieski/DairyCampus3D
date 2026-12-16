// Lower is better. Compare horizontal bearings so looking down over Tony's
// shoulder doesn't make the target disappear. Keep a little stickiness at ties.
export function focusCost(dx, dz, forward, retained = false) {
    const distance = Math.hypot(dx, dz);
    const length = Math.hypot(forward.x, forward.z);
    const dot = distance * length > 0.001 ? (dx * forward.x + dz * forward.z) / (distance * length) : 1;
    return distance + 1.35 * (1 - dot) - (retained ? 0.32 : 0);
}
