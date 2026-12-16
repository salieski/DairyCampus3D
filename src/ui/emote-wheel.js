import './emote-wheel.css';
import { inputHints } from '../input/input-hints.js';

/**
 * The emote wheel: hold B (on a controller LB/L1), point at an emote with the mouse
 * (the left stick), let go (or click one) to play it.
 * `getEmotes()` lists what the current character can do ({ id, label, icon });
 * `onEmote(id)` plays one; `canOpen()` says whether the game allows it now.
 */
export function createEmoteWheel({ getEmotes, onEmote, canOpen = () => true, onOpen = null }) {
    const root = document.createElement('div');
    root.className = 'emote-wheel';
    root.hidden = true;
    root.innerHTML = '<div class="emote-wheel-ring"></div><div class="emote-wheel-hub"><span>Emotes</span><small>Laat B los</small></div>';
    document.body.appendChild(root);
    const ring = root.querySelector('.emote-wheel-ring');
    const hubLabel = root.querySelector('.emote-wheel-hub span');
    const hubHint = root.querySelector('.emote-wheel-hub small');

    let open = false;
    let items = [];
    let selected = -1;
    let byPad = false; // opened with the controller: letting go of LB plays it
    let padWait = false; // cancelled while LB is still down: it opens again only after a new press

    function build() {
        const emotes = getEmotes();
        ring.innerHTML = '';
        const radius = Math.max(128, emotes.length * 15.5);
        items = emotes.map((emote, i) => {
            const angle = (i / emotes.length) * Math.PI * 2 - Math.PI / 2;
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'emote-wheel-item';
            button.style.setProperty('--x', `${Math.cos(angle) * radius}px`);
            button.style.setProperty('--y', `${Math.sin(angle) * radius}px`);
            button.innerHTML = `<span class="emote-wheel-icon" aria-hidden="true">${emote.icon}</span><span>${emote.label}</span>`;
            button.addEventListener('pointerenter', () => select(i));
            button.addEventListener('click', () => {
                select(i);
                close(true);
            });
            ring.appendChild(button);
            return { emote, button, angle };
        });
    }

    function select(i) {
        selected = i;
        items.forEach((item, k) => item.button.classList.toggle('selected', k === i));
        hubLabel.textContent = items[i]?.emote.label || 'Emotes';
    }

    function show() {
        if (open || !canOpen()) return;
        build();
        if (!items.length) return;
        open = true;
        byPad = false;
        hubHint.textContent = inputHints.device === 'gamepad' ? `Laat ${inputHints.padStyle === 'playstation' ? 'L1' : 'LB'} los` : 'Laat B los';
        select(-1);
        root.hidden = false;
        onOpen?.();
        requestAnimationFrame(() => root.classList.add('visible'));
    }

    function close(play) {
        if (!open) return;
        open = false;
        root.classList.remove('visible');
        root.hidden = true;
        if (play && items[selected]) onEmote(items[selected].emote.id);
    }

    /** The emote in that direction from the centre (screen angle, y down). */
    function point(angle) {
        let best = -1, bestOff = Infinity;
        items.forEach((item, i) => {
            const off = Math.abs(Math.atan2(Math.sin(angle - item.angle), Math.cos(angle - item.angle)));
            if (off < bestOff) (best = i), (bestOff = off);
        });
        select(best);
    }

    // Pointing anywhere picks the emote in that direction from the centre.
    window.addEventListener('pointermove', e => {
        if (!open) return;
        const dx = e.clientX - window.innerWidth / 2, dy = e.clientY - window.innerHeight / 2;
        if (Math.hypot(dx, dy) < 40) return;
        point(Math.atan2(dy, dx));
    });
    window.addEventListener('keydown', e => {
        if (e.code === 'KeyB' && !e.repeat && !e.target.closest?.('input, textarea')) show();
        else if (e.code === 'Escape' && open) close(false);
    });
    window.addEventListener('keyup', e => {
        if (e.code === 'KeyB') close(true);
    });
    window.addEventListener('blur', () => close(false));

    return {
        isOpen: () => open,
        show,
        close,
        /** The controller: LB held opens it, the left stick points, letting go plays, B cancels.
         *  True while the wheel has the controller. */
        controller(gp) {
            if (!open) {
                if (!gp.emote || padWait) {
                    padWait = !!gp.emote && padWait;
                    return false;
                }
                show();
                byPad = open;
                return open;
            }
            if (gp.cancel) {
                padWait = !!gp.emote;
                close(false);
            } else {
                if (Math.hypot(gp.moveX, gp.moveZ) > 0.5) point(Math.atan2(gp.moveZ, gp.moveX));
                if (byPad && !gp.emote) close(true);
            }
            return true;
        }
    };
}
