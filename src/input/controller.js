export function radialStick(x = 0, y = 0, deadzone = .16) {
    const length = Math.hypot(x, y);
    if (length <= deadzone) return [0, 0];
    const amount = Math.min(1, (length - deadzone) / (1 - deadzone));
    return [x / length * amount, y / length * amount];
}

export function createController() {
    let id = null;
    let previous = [];
    let direction = '';
    let repeatAt = 0;
    let looking = false;
    let sprintLatched = false;

    return {
        sample(pads, now) {
            const gp = Array.from(pads || []).find(p => p?.connected && p.mapping === 'standard');
            if (!gp) {
                id = null;
                previous = [];
                direction = '';
                looking = false;
                return null;
            }

            const key = gp.index + ':' + gp.id;
            const buttons = gp.buttons.map(b => !!b.pressed);

            if (key !== id) {
                id = key;
                previous = buttons.slice();
                direction = '';
                looking = false;
            }

            const pressed = i => buttons[i] && !previous[i];
            const [moveX, moveZ] = radialStick(gp.axes[0], gp.axes[1]);

            const lookMagnitude = Math.hypot(gp.axes[2] || 0, gp.axes[3] || 0);
            looking = lookMagnitude > (looking ? .18 : .24);
            const [lookX, lookY] = looking ? radialStick(gp.axes[2], gp.axes[3], .18) : [0, 0];

            const next = buttons[12] ? 'up'
                : buttons[13] ? 'down'
                : buttons[14] ? 'left'
                : buttons[15] ? 'right'
                : Math.abs(moveX) > Math.abs(moveZ) && Math.abs(moveX) > .55 ? (moveX > 0 ? 'right' : 'left')
                : Math.abs(moveZ) > .55 ? (moveZ > 0 ? 'down' : 'up')
                : '';

            let menuMove = '';
            if (next && (next !== direction || now >= repeatAt)) {
                menuMove = next;
                repeatAt = now + (next !== direction ? 400 : 160);
            }
            direction = next;

            if (pressed(10)) sprintLatched = !sprintLatched;
            if (Math.hypot(moveX, moveZ) < .1) sprintLatched = false;
            // One layout everywhere: A/✕ confirm, B/○ back (held: sprint), X/□ action,
            // Y/△ phone, LB/L1 held: emotes, LT/RT zoom (in the race: brake and gas),
            // Menu/Options pause, View/Share the controls overview.
            const result = {
                name: gp.id, moveX, moveZ, lookX, lookY, menuMove,
                sprintHeld: buttons[1], confirm: pressed(0), cancel: pressed(1), interact: pressed(2), feed: pressed(2),
                phone: pressed(3), pause: pressed(9), tabPrev: pressed(4), tabNext: pressed(5), help: pressed(8), recenter: pressed(11), sprint: buttons[1] || sprintLatched,
                zoom: (buttons[6] ? 1 : 0) - (buttons[7] ? 1 : 0),
                emote: buttons[4],
                held: { a: buttons[0], b: buttons[1], x: buttons[2], y: buttons[3] },
                lt: gp.buttons[6]?.value || 0, rt: gp.buttons[7]?.value || 0,
                dpadUp: buttons[12], dpadDown: buttons[13], dpadLeft: buttons[14], dpadRight: buttons[15],
                active: buttons.some(Boolean) || Math.hypot(moveX, moveZ) > 0 || looking
            };
            previous = buttons;
            return result;
        }
    };
}
