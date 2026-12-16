// What a free-play session keeps: which info cards have been read (flags), and
// who has taken the controls away from the player (input locks: a minigame, a
// ride, an info card). Nothing is saved between visits.

export function createPlayState() {
    const flags = {};
    const locks = new Set();
    const listeners = new Set();
    const emit = (type, detail) => listeners.forEach(fn => fn(type, detail));
    return {
        get flags() {
            return flags;
        },
        setFlag(name, value = true) {
            if (flags[name] === value) return false;
            flags[name] = value;
            emit('flag', { name, value });
            return true;
        },
        lockInput(reason) {
            locks.add(reason);
        },
        unlockInput(reason) {
            locks.delete(reason);
        },
        get inputLocked() {
            return locks.size > 0;
        },
        get lockReasons() {
            return [...locks];
        },
        on(fn) {
            listeners.add(fn);
            return () => listeners.delete(fn);
        }
    };
}
