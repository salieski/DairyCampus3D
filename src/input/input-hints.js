const ACTIONS = {
    interact: { key: 'E', pad: 2 },
    feed: { key: 'E', pad: 2 },
    pet: { key: 'E', pad: 2 },
    // A cow's page is on the phone, so the phone button opens it.
    cow: { key: 'T', pad: 3 },
    phone: { key: 'T', pad: 3 },
    sprint: { key: 'Shift', pad: 1 },
    back: { key: 'Esc', pad: 1 }
};
const XBOX = ['A', 'B', 'X', 'Y'];
const PLAYSTATION = ['✕', '○', '□', '△'];

let device = 'ontouchstart' in window && matchMedia('(pointer: coarse)').matches ? 'touch' : 'keyboard';
let padStyle = 'xbox';
const listeners = new Set();

function set(next) {
    if (next === device) return;
    device = next;
    document.documentElement.dataset.input = device;
    listeners.forEach(fn => fn(device));
}
document.documentElement.dataset.input = device;
window.addEventListener('keydown', () => set('keyboard'), true);
window.addEventListener('mousemove', e => {
    if (Math.abs(e.movementX) + Math.abs(e.movementY) > 2) set('keyboard');
}, true);
window.addEventListener('touchstart', () => set('touch'), { capture: true, passive: true });

export const inputHints = {
    get device() {
        return device;
    },
    get padStyle() {
        return padStyle;
    },
    noteGamepad(gp, active) {
        if (!gp) return;
        const name = gp.name || '';
        padStyle = /054c|dualsense|dualshock|playstation/i.test(name) || /^wireless controller/i.test(name) ? 'playstation' : 'xbox';
        document.documentElement.dataset.pad = padStyle;
        if (active) set('gamepad');
    },
    onChange(fn) {
        listeners.add(fn);
        return () => listeners.delete(fn);
    },
    padGlyph(index) {
        const label = (padStyle === 'playstation' ? PLAYSTATION : XBOX)[index];
        return `<span class="glyph glyph-pad glyph-${padStyle} glyph-b${index}">${label}</span>`;
    },
    keyGlyph(label) {
        return `<span class="glyph glyph-key">${label}</span>`;
    },
    /** Shoulder, trigger and system buttons, named the way this controller names them. */
    padButton(which) {
        const ps = padStyle === 'playstation';
        const label = { lb: ps ? 'L1' : 'LB', rb: ps ? 'R1' : 'RB', lt: ps ? 'L2' : 'LT', rt: ps ? 'R2' : 'RT', menu: ps ? 'Options' : 'Menu', view: ps ? 'Share' : 'View' }[which];
        return `<span class="glyph glyph-shoulder">${label}</span>`;
    },
    stickGlyph(label = 'L') {
        return `<span class="glyph glyph-stick">${label}</span>`;
    },
    glyph(action) {
        const a = ACTIONS[action];
        if (!a || device === 'touch') return '';
        return device === 'gamepad' ? this.padGlyph(a.pad) : this.keyGlyph(a.key);
    },
    prompt(action, label) {
        const g = this.glyph(action);
        return `${g}<span class="prompt-label">${label}</span>`;
    }
};
