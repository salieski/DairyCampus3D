import './host.css';
import { dialogue } from '../ui/dialogue.js';
import '../ui/sunshine.css';
import { THREE as T } from '../lib/three.js';
import fontData from '../fonts/helvetiker-bold.js';
import { createLandingTypography } from '../intro/landing-typography.js';

const DONE_KEY = 'dc_minigames_done';
const FAIL_KEY = 'dc_minigame_fails';
const PAD = { confirm: 0, back: 1, action: 2, up: 12, down: 13, left: 14, right: 15 };
const FLY_IN = 0.85;
const FLY_OUT = 0.68;
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const backOut = (t) => 1 + 2.6 * Math.pow(t - 1, 3) + 1.6 * Math.pow(t - 1, 2);
const srgb = (hex) => new T.Color(hex).convertSRGBToLinear();

function load(key) {
    try {
        return JSON.parse(localStorage.getItem(key)) || {};
    } catch {
        return {};
    }
}

function save(key, value) {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch {}
}

function gamepad() {
    for (const pad of navigator.getGamepads?.() || []) if (pad && pad.connected) return pad;
    return null;
}

export function createInteractKey() {
    let pending = false;
    let padWas = false;
    window.addEventListener('keydown', (e) => {
        if (e.code === 'KeyE' && !e.repeat && !/INPUT|TEXTAREA/.test(e.target.tagName)) pending = true;
    });
    return {
        take() {
            const pad = gamepad();
            const padNow = !!pad?.buttons[PAD.action]?.pressed;
            const fired = pending || (padNow && !padWas);
            padWas = padNow;
            pending = false;
            return fired;
        }
    };
}

export function createMinigameHost({ games, camera, controls, scene, world, onChange, onResult, onClose }) {
    const typography = createLandingTypography({ font: new T.Font(fontData), backOut, srgb });
    const hud = document.createElement('div');
    hud.className = 'minigame-hud';
    hud.hidden = true;
    hud.innerHTML = `
        <button class="task-close" type="button" aria-label="Stoppen">×</button>
        <div class="task-paper"><header><b></b><span></span></header><div class="task-play"></div></div>
        <div class="minigame-pill"><span class="minigame-status"></span></div>
        <div class="minigame-result" hidden>
            <p></p>
            <div class="minigame-actions">
                <button type="button" class="minigame-again">Nog een keer</button>
                <button type="button" class="minigame-easy" hidden>Makkelijker maken</button>
                <button type="button" class="minigame-leave">Verder</button>
            </div>
        </div>
    `;
    document.body.appendChild(hud);

    const status = hud.querySelector('.minigame-status');
    const result = hud.querySelector('.minigame-result');
    const easyButton = hud.querySelector('.minigame-easy');
    const done = load(DONE_KEY);
    const fails = load(FAIL_KEY);
    const held = new Set();
    const pressed = new Set();

    const pointer = { x: 0, y: 0, active: false, click: false, held: false };
    let padPrev = [];
    let stickDir = '';
    let stickRepeatAt = 0;
    let current = null;
    let frame = 0;
    let last = 0;

    const canvas = document.createElement('canvas');
    const g = canvas.getContext('2d');
    const sheet = hud.querySelector('.task-play');
    const card = hud.querySelector('.task-paper');
    canvas.width = 1000;
    canvas.height = 570;
    hud.querySelector('.task-close').onclick = close;
    function complete(id) {
        if (!games.some((g) => g.id === id) || done[id]) return;
        done[id] = true;
        save(DONE_KEY, done);
        onChange?.(progress());
    }

    function readInput() {
        const pad = gamepad();
        const buttons = pad ? pad.buttons.map((b) => b.pressed) : [];
        const edge = (i) => buttons[i] && !padPrev[i];
        const ax = pad ? pad.axes[0] || 0 : 0;
        const ay = pad ? pad.axes[1] || 0 : 0;
        const key = (...codes) => codes.some((c) => held.has(c));
        const tap = (...codes) => codes.some((c) => pressed.has(c));
        // The stick steps through choices like the D-pad: a flick is one step, held it repeats.
        const dir =
            Math.abs(ax) > Math.abs(ay)
                ? Math.abs(ax) > 0.55
                    ? ax > 0
                        ? 'right'
                        : 'left'
                    : ''
                : Math.abs(ay) > 0.55
                  ? ay > 0
                      ? 'down'
                      : 'up'
                  : '';
        let flick = '';
        const now = performance.now();
        if (dir && (dir !== stickDir || now >= stickRepeatAt)) {
            flick = dir;
            stickRepeatAt = now + (dir !== stickDir ? 400 : 160);
        }
        stickDir = dir;
        const input = {
            x: (key('KeyD', 'ArrowRight') ? 1 : 0) - (key('KeyA', 'ArrowLeft') ? 1 : 0) + (Math.abs(ax) > 0.2 ? ax : 0),
            y: (key('KeyS', 'ArrowDown') ? 1 : 0) - (key('KeyW', 'ArrowUp') ? 1 : 0) + (Math.abs(ay) > 0.2 ? ay : 0),
            up: tap('KeyW', 'ArrowUp') || edge(PAD.up) || flick === 'up',
            down: tap('KeyS', 'ArrowDown') || edge(PAD.down) || flick === 'down',
            left: tap('KeyA', 'ArrowLeft') || edge(PAD.left) || flick === 'left',
            right: tap('KeyD', 'ArrowRight') || edge(PAD.right) || flick === 'right',
            confirm: tap('Enter', 'Space') || edge(PAD.confirm),
            hold: key('Space', 'Enter') || !!buttons[PAD.confirm],
            back: tap('Escape') || edge(PAD.back),
            pointer: { ...pointer }
        };
        input.hold = input.hold || pointer.held;
        input.x = Math.max(-1, Math.min(1, input.x));
        input.y = Math.max(-1, Math.min(1, input.y));
        padPrev = buttons;
        pressed.clear();
        pointer.click = false;
        return input;
    }

    function onPointer(e, click) {
        if (!current || current.phase !== 'play' || !canvas.isConnected) return;
        const r = canvas.getBoundingClientRect();
        pointer.x = ((e.clientX - r.left) * canvas.width) / r.width;
        pointer.y = ((e.clientY - r.top) * canvas.height) / r.height;
        pointer.active = pointer.x >= 0 && pointer.y >= 0 && pointer.x < canvas.width && pointer.y < canvas.height;
        if (click && pointer.active) pointer.click = true;
    }
    window.addEventListener('pointermove', (e) => onPointer(e, false));
    window.addEventListener('pointerdown', (e) => {
        if (current && !e.target.closest?.('.minigame-hud button')) pointer.held = true;
        onPointer(e, true);
    });
    for (const type of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(type, () => (pointer.held = false));

    function start(easy) {
        current.session?.destroy?.();
        result.hidden = true;
        status.textContent = '';
        canvas.width = 1000; // reset the drawing state between activities
        hud.classList.remove('finished');
        sheet.replaceChildren();
        if (!current.game.paper && !current.game.worldOnly) sheet.append(canvas);

        const run = ++current.run;
        const owner = current;
        current.phase = 'play';
        current.session = current.game.create({
            canvas,
            sheet,
            g,
            width: canvas.width,
            height: canvas.height,
            easy,
            world: { ...world, camera, scene, typography, shot: current.shot, scenery: current.scenery, hud },
            setStatus: (text) => (status.textContent = text),
            finish: (win, text) => {
                if (current === owner && current.run === run && current.phase === 'play') finish(win, text);
            }
        });
    }

    function finish(win, text) {
        const id = current.game.id;
        if (win) {
            current.won = true;
            complete(id);
        } else {
            fails[id] = (fails[id] || 0) + 1;
            save(FAIL_KEY, fails);
        }
        current.phase = 'result';
        onResult?.(win, id);
        hud.classList.add('finished');
        status.textContent = win ? 'Gelukt!' : 'Nog een poging?';
        result.hidden = false;
        result.classList.toggle('won', win);
        result.querySelector('p').textContent = text || '';
        easyButton.hidden = win || (fails[id] || 0) < 3;
        result.querySelector(win ? '.minigame-leave' : '.minigame-again').focus();
    }

    function cameraLook() {
        return camera.position.clone().add(camera.getWorldDirection(new T.Vector3()).multiplyScalar(5));
    }

    function fly(from, to, t) {
        const k = ease(Math.min(1, t));
        camera.position.lerpVectors(from.pos, to.pos, k);
        camera.position.y += Math.sin(k * Math.PI) * 0.35;
        const look = new T.Vector3().lerpVectors(from.look, to.look, k);
        camera.lookAt(look);
        controls?.target.copy(look);
    }

    function tick(time) {
        if (!current) return;
        if (document.hidden || document.documentElement.hasAttribute('data-game-paused')) {
            last = time;
            pointer.held = pointer.active = pointer.click = false;
            held.clear();
            pressed.clear();
            frame = requestAnimationFrame(tick);
            return;
        }
        const dt = Math.min(0.05, (time - last) / 1000 || 0);
        last = time;
        const input = readInput();
        current.t += dt;
        current.scenery?.update?.(dt);
        if (current.phase === 'intro') {
            if (input.back) close();
            else {
                if (current.game.worldOnly) fly(current.from, current.shot, current.t / FLY_IN);
                if (current.t >= (current.game.worldOnly ? FLY_IN : 0.12)) start(false);
            }
        } else if (current.phase === 'outro') {
            if (!current.game.worldOnly) return finishClose();
            fly(current.shot, current.from, current.t / FLY_OUT);
            if (current.t >= FLY_OUT) return finishClose();
        } else {
            camera.position.copy(current.shot.pos);
            camera.lookAt(current.shot.look);
            controls?.target.copy(current.shot.look);
            if (input.back) {
                close();
                frame = requestAnimationFrame(tick);
                return;
            }
            if (current.phase === 'result') {
                const buttons = [...result.querySelectorAll('button:not([hidden])')];
                if (input.confirm) (buttons.includes(document.activeElement) ? document.activeElement : buttons[0]).click();
                if (input.left || input.right || input.up || input.down) {
                    const i = buttons.indexOf(document.activeElement);
                    buttons[(i + (input.right || input.down ? 1 : buttons.length - 1)) % buttons.length].focus();
                }
            } else current.session?.update?.(dt, input);
        }
        frame = requestAnimationFrame(tick);
    }

    /** Opens a minigame; resolves with { won } once the player leaves it. */
    function open(id, speaker, options = {}) {
        const game = games.find((entry) => entry.id === id);
        if (!game || current) return Promise.resolve({ won: false, opened: false });
        if (game.conversation)
            return game.conversation(dialogue, speaker, options).then((won) => {
                if (won) {
                    complete(id);
                    onResult?.(true, id);
                }
                return { won, opened: true };
            });
        const from = { pos: camera.position.clone(), look: controls?.target.clone() || cameraLook() };
        const shot = game.worldOnly ? game.shot(world) : from;
        if (!shot) return Promise.resolve({ won: false, opened: false });
        let resolveResult;
        const result = new Promise((resolve) => (resolveResult = resolve));
        current = { game, shot, from, phase: 'intro', t: 0, run: 0, won: false, resolve: resolveResult, options };
        current.scenery = game.enter?.({ ...world, camera, scene, typography, shot });
        pointer.active = pointer.click = pointer.held = false;
        card.hidden = !!game.worldOnly;
        card.querySelector('b').textContent = game.title;
        card.querySelector('span').textContent = speaker;
        document.body.classList.add('task-active');
        hud.hidden = false;
        hud.className = 'minigame-hud minigame-' + game.id;
        status.textContent = speaker ? `${speaker} · ${game.intro}` : game.intro;
        held.clear();
        pressed.clear();
        padPrev = (gamepad()?.buttons || []).map((b) => b.pressed);
        last = performance.now();
        frame = requestAnimationFrame(tick);
        return result;
    }

    function close() {
        if (!current || current.phase === 'outro') return;
        current.session?.destroy?.();
        current.session = null;
        if (current.phase === 'intro') current.shot = { pos: camera.position.clone(), look: controls.target.clone() };
        result.hidden = true;
        current.phase = 'outro';
        current.t = 0;
    }

    function finishClose() {
        cancelAnimationFrame(frame);
        current.scenery?.dispose?.();
        document.body.classList.remove('task-active');
        sheet.replaceChildren();
        hud.hidden = true;
        const { won, resolve } = current;
        current = null;
        onClose?.();
        resolve?.({ won, opened: true });
    }

    function progress() {
        return { done: games.filter((entry) => done[entry.id]).length, total: games.length };
    }

    hud.querySelector('.minigame-leave').addEventListener('click', close);
    hud.querySelector('.minigame-again').addEventListener('click', () => start(false));
    easyButton.addEventListener('click', () => start(true));
    window.addEventListener(
        'keydown',
        (e) => {
            if (!current) return;
            e.stopImmediatePropagation();
            if (['Space', 'Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
            if (e.code.startsWith('Arrow') || e.code.startsWith('Key')) pointer.active = false;
            if (!e.repeat) pressed.add(e.code);
            held.add(e.code);
        },
        true
    );
    window.addEventListener(
        'keyup',
        (e) => {
            // Releases still reach the game: a key let go during a minigame must not
            // stay 'held' for walking afterwards.
            if (current) held.delete(e.code);
        },
        true
    );

    return {
        open,
        close,
        isOpen: () => !!current,
        activity: () => (current ? current.game.title : ''),
        isDone: (id) => !!done[id],
        progress,
        complete,
        /** Tests and playthroughs: end the running game as won or lost, as if played. */
        debug: {
            skipIntro() {
                if (current?.phase !== 'intro') return false;

                start(false);
                return true;
            },
            finish(win = true) {
                if (current?.phase !== 'play') return false;
                finish(win, win ? 'Gelukt!' : '');
                return true;
            },
            leave() {
                if (current?.phase !== 'result') return false;
                close();
                finishClose();
                return true;
            },
            get phase() {
                return current?.phase || null;
            }
        }
    };
}
