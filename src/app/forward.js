// The systems share live state (is the player in game mode, is the camera in a
// transition…) through small objects whose properties read, and optionally
// write, straight through to the system that owns the value.

/** `{ name: owner }` or `{ name: [owner, ownerKey] }`: read and write through. */
export function forward(map) {
    const out = {};
    for (const [name, spec] of Object.entries(map)) {
        const [owner, key = name] = Array.isArray(spec) ? spec : [spec];
        Object.defineProperty(out, name, {
            get: () => owner[key],
            set: value => (owner[key] = value),
            enumerable: true
        });
    }
    return out;
}

/** forward() for `readWrite`, reads() for `readOnly`, in one object. */
export function shared(readWrite = {}, readOnly = {}) {
    return Object.defineProperties(forward(readWrite), Object.getOwnPropertyDescriptors(reads(readOnly)));
}

/** Like forward(), read-only. */
export function reads(map) {
    const out = {};
    for (const [name, spec] of Object.entries(map)) {
        const [owner, key = name] = Array.isArray(spec) ? spec : [spec];
        Object.defineProperty(out, name, { get: () => owner[key], enumerable: true });
    }
    return out;
}
