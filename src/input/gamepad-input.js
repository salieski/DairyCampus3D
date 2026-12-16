import { createController } from './controller.js';
import { inputHints } from './input-hints.js';
import { interactClaim, withoutAction } from './interact-claim.js';

export function createGamepadInput({ keyState, campus, updateGamepadHUD, getArrival, settings, cowPhone, dialogue, storyControl = null, race = null, cards = null, minigames = null, emotes = null, state } = {}) {
    const controller = createController();
    let controllerInput = null;
    let controllerPaused = false;
    // After a menu closes, a ○ that is still held must not turn into a sprint.
    let handoff = false;

    const controllerHelp = document.createElement('div');
    controllerHelp.id = 'pad-hints';
    document.body.appendChild(controllerHelp);
    const hint = (glyph, label) => `<span class="pad-hint">${glyph}${label}</span>`;
    const pad = i => inputHints.padGlyph(i);
    const button = name => inputHints.padButton(name);
    const stick = (label = 'L') => inputHints.stickGlyph(label);
    let shownHelp = '';
    function showHelp(visible, html) {
        controllerHelp.classList.toggle('visible', visible);
        if (visible && html !== shownHelp) controllerHelp.innerHTML = shownHelp = html;
    }
    // The hint bar for each screen: the same buttons mean the same everywhere.
    const MENU = () => hint(stick(), 'Kiezen') + hint(pad(0), 'Kies') + hint(pad(1), 'Terug');
    const RACE = {
        select: () => hint(stick(), 'Kiezen') + hint(pad(0), 'Start') + hint(pad(1), 'Terug'),
        result: () => hint(stick(), 'Kiezen') + hint(pad(0), 'Kies') + hint(pad(1), 'Naar de campus'),
        race: () => hint(button('rt'), 'Gas') + hint(button('lt'), 'Rem') + hint(stick(), 'Sturen') + hint(pad(3), 'Terugzetten') + hint(button('menu'), 'Stoppen')
    };

    function updateController(now) {
        controllerInput = controller.sample(state.inputFocused ? navigator.getGamepads?.() : [], now);
        // Whatever already used this frame's □ press (a story prompt, someone to talk to) keeps it to itself.
        if (interactClaim.claimed) controllerInput = withoutAction(controllerInput);
        const gp = controllerInput;
        campus.setController(!!gp);

        if (!gp) {
            handoff = false;
            controllerPaused = false;
            showHelp(false);
            updateGamepadHUD(false);
            return;
        }

        inputHints.noteGamepad(gp, gp.active);
        updateGamepadHUD(true, gp.name);
        const onPad = inputHints.device === 'gamepad';
        const arrival = getArrival();
        const ui = !!(settings?.isOpen() || dialogue?.isOpen() || cowPhone?.isOpen() || arrival.staffBook.state().open || race?.active || (storyControl?.locked && !dialogue?.isOpen()));
        if (ui) handoff = true;
        else if (!gp.sprintHeld) handoff = false;

        if (settings?.isOpen()) {
            settings.controller(gp);
            showHelp(onPad, MENU());
            controllerInput = null;
            return;
        }
        // The cow race: its screens pick, on the track the race reads the controller itself.
        if (race?.active) {
            const screen = race.controller(gp);
            showHelp(onPad && !!screen, screen ? RACE[screen]() : '');
            if (screen !== 'race') controllerInput = null;
            return;
        }
        // A minigame reads the controller itself (stick or D-pad, A, B).
        if (minigames?.isOpen()) {
            showHelp(onPad, MENU());
            controllerInput = null;
            return;
        }
        if (storyControl?.locked && !dialogue?.isOpen() && !cowPhone?.isOpen()) {
            // Cinematics and scenes: ○ skips; riding Juno reads the sticks itself (○ gets off).
            storyControl.controller(gp);
            showHelp(onPad, storyControl.riding ? hint(stick(), 'Sturen') + hint(pad(1), 'Afstappen') : hint(pad(1), 'Overslaan'));
            return;
        }
        // An info card: any of A, B or X puts it away.
        if (cards?.open) {
            if (gp.confirm || gp.cancel || gp.interact) cards.close();
            showHelp(onPad, hint(pad(0), 'Sluiten'));
            controllerInput = null;
            return;
        }
        if (dialogue?.isOpen()) {
            dialogue.controller(gp);
            // Only a Ja/Nee choice takes the stick; otherwise Isabel can keep walking.
            if (dialogue.hasChoice?.()) {
                showHelp(onPad, hint(stick(), 'Kiezen') + hint(pad(0), 'Kies'));
                controllerInput = null;
                return;
            }
            showHelp(onPad, hint(pad(0), 'Verder') + hint(pad(1), 'Stoppen'));
            controllerInput = { ...gp, interact: false, confirm: false, cancel: false };
            return;
        }
        if (cowPhone?.isOpen()) {
            cowPhone.controller(gp);
            showHelp(onPad, MENU() + hint(pad(3), 'Wegstoppen'));
            controllerInput = null;
            return;
        }
        if (arrival.staffBook.state().open) {
            showHelp(onPad, hint(stick(), 'Medewerker') + hint(pad(0), 'Bekijken') + hint(pad(1), 'Wissen'));
            arrival.staffBook.controller(gp);
            controllerInput = null;
            return;
        }

        if (arrival.introStage === 'landing') {
            showHelp(false);
            if (gp.confirm || gp.interact) arrival.descend();
            return;
        }
        if (arrival.introStage === 'entering' || arrival.introStage === 'loading-reception') {
            showHelp(false);
            return;
        }

        if (state.isGameMode) {
            const free = !state.worldBusy;
            // The emote wheel: LB held, the stick points, letting go plays.
            if (free && emotes?.controller(gp)) {
                showHelp(onPad, hint(stick(), 'Kiezen') + hint(button('lb'), 'Loslaten: doen') + hint(pad(1), 'Annuleren'));
                controllerInput = null;
                return;
            }
            showHelp(
                onPad,
                hint(pad(2), 'Actie') + hint(pad(3), 'Telefoon') + hint(pad(1), 'Sprint') +
                    hint(button('lb'), 'Emotes') + hint(button('menu'), 'Pauze')
            );
            if (gp.pause || gp.help) {
                Object.keys(keyState).forEach(k => (keyState[k] = false));
                settings?.show();
                controllerInput = null;
                return;
            }
            if (handoff && gp.sprintHeld) controllerInput = { ...controllerInput, sprint: false };
            // Whatever happens on the world this frame, the press belongs to one thing only.
            if (free && gp.phone) cowPhone?.togglePhone();
            if (free && gp.interact) {
                const used = campus.interact() || cowPhone?.action();
                if (used) {
                    interactClaim.claim();
                    controllerInput = withoutAction(controllerInput);
                }
            }
        } else showHelp(false);
    }
    return {
        get controllerInput() {
            return controllerInput;
        },
        set controllerInput(value) {
            controllerInput = value;
        },
        get controllerPaused() {
            return controllerPaused;
        },
        set controllerPaused(value) {
            controllerPaused = value;
        },
        updateController
    };
}

export function bindGamepadEvents({ showToast, state } = {}) {
    window.addEventListener('gamepadconnected', e => {
        console.log('🎮 Controller verbonden:', e.gamepad.id);
        state.activeGamepadIndex = e.gamepad.index;
        state.lastConnectedGamepadId = e.gamepad.id;
        updateGamepadHUD(true, e.gamepad.id);
        showToast(`🎮 Controller verbonden: ${e.gamepad.id.split('(')[0]}`);
    });

    window.addEventListener('gamepaddisconnected', e => {
        console.log('🎮 Controller losgekoppeld');
        if (state.activeGamepadIndex === e.gamepad.index) {
            state.activeGamepadIndex = null;
        }
        updateGamepadHUD(false);
        showToast('🎮 Controller losgekoppeld');
    });

    function updateGamepadHUD(connected, name) {
        const badge = document.getElementById('hud-controller-badge');
        if (!badge) return;
        const onPad = connected && inputHints.device === 'gamepad';
        const text = onPad ? (name || 'Controller').split('(')[0].trim() : inputHints.device === 'touch' ? 'Touchscreen' : 'Toetsenbord & muis';
        if (badge.textContent !== text) badge.textContent = text;
    }
    return {
        updateGamepadHUD
    };
}
