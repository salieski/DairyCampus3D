import { createAudioEngine } from '../audio/audio-engine.js';
import { createSfx } from '../audio/sfx.js';
import { createMusic } from '../audio/music.js';
import { createJuice } from './juice.js';
import { pickMood } from './moods.js';

// The "feel" layer: listens to what the game already does (story UI calls,
// pop-up words, minigame results, the player's feet) and answers with sound,
// music, camera shake and dust. It never changes game state.

/** What a pop-up word sounds and feels like. */
const POPS = [
    [/^PFFFT/, (f, at) => f.sfx.play('fart', { at })],
    [/^!$/, (f, at) => f.sfx.play('sizzle', { at })],
    [/^BOOM/, (f, at) => {
        f.evaPhase = 'boom';
        f.juice.shake(1);
        f.juice.kick(9);
        f.juice.flash('#fff4c8', 0.9, 260);
        f.sfx.play('debris', { at });
    }],
    [/^TOK/, (f, at) => {
        f.sfx.play('tok', { at, n: 2 });
        f.juice.shake(0.08);
    }],
    [/^BEEP BEEP BEEP/, (f, at) => f.sfx.play('beep', { at, n: 3 })],
    [/^BEEP\?!/, (f, at) => f.sfx.play('beepAlarm', { at })],
    [/^BEEP$/, (f, at) => f.sfx.play('beep', { at })],
    [/^beep ♪/, (f, at) => f.sfx.play('beepHappy', { at })],
    [/^beep\.\.\./, (f, at) => f.sfx.play('beep', { at, pitch: 0.7, gain: 0.05, n: 1 })],
    [/^beep$/, (f, at) => f.sfx.play('beep', { at, pitch: 0.85, gain: 0.05 })],
    [/^KLONK/, (f, at) => {
        f.sfx.play('klonk', { at });
        f.juice.shake(0.12);
    }],
    [/^BONK/, (f, at) => {
        f.sfx.play('bonk', { at });
        f.juice.shake(0.3);
        f.juice.kick(2);
    }],
    [/^(OEPS|BOEH)/, (f, at) => {
        f.sfx.play('oops', { at });
        f.juice.shake(0.35);
    }]
];

export function createFeel({ camera, player, isMuted, surfaceAt = () => 'paving', dust = null, getContext = () => ({}) }) {
    const engine = createAudioEngine({ isMuted });
    const sfx = createSfx(engine);
    const music = createMusic(engine);
    const juice = createJuice({ camera });
    const f = { sfx, juice, evaPhase: null };

    let unlocked = false;
    const unlock = () => {
        engine.unlock();
        if (!engine.ctx) return;
        unlocked = true;
        music.start();
        window.removeEventListener('pointerdown', unlock, true);
        window.removeEventListener('keydown', unlock, true);
    };
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);

    // --- Feet --------------------------------------------------------------------
    let lastStep = 0;
    let wasGrounded = true;
    let fallSpeed = 0;
    let stepCount = 0;
    const at = { x: 0, y: 0, z: 0 };

    function kickDust(surface, count, spread, size) {
        if (!dust || surface === 'barn') return;
        const color = surface === 'grass' ? '#d4dcae' : '#ddd5c4';
        for (let i = 0; i < count; i++) {
            const a = (i / count) * Math.PI * 2 + Math.random() * 0.5;
            dust(
                { x: at.x + Math.cos(a) * 0.2, y: at.y + 0.08, z: at.z + Math.sin(a) * 0.2 },
                { color, size: size * (0.7 + Math.random() * 0.5), life: 0.45 + Math.random() * 0.2, vel: { x: Math.cos(a) * spread, y: 0.35, z: Math.sin(a) * spread } }
            );
        }
    }

    function feet() {
        const p = player.avatarPos;
        at.x = p.x;
        at.y = p.y;
        at.z = p.z;
        const grounded = !!player.isGrounded;
        const vy = player.avatarVelocity.y;
        if (!grounded) fallSpeed = Math.min(fallSpeed, vy);
        if (wasGrounded && !grounded && vy > 1.5) sfx.play('jump', { at });
        if (!wasGrounded && grounded && fallSpeed < -3) {
            const power = Math.min(1, Math.max(0.25, -fallSpeed / 9));
            const surface = surfaceAt(p.x, p.z);
            sfx.play('land', { at, power, surface });
            juice.shake(0.08 + 0.18 * power);
            kickDust(surface, 6, 0.9, 0.55);
        }
        if (grounded) fallSpeed = 0;
        wasGrounded = grounded;

        const index = Math.floor(player.avatarWalkCycle / Math.PI);
        if (index !== lastStep) {
            lastStep = index;
            if (player.avatarIsWalking && grounded) {
                const surface = surfaceAt(p.x, p.z);
                const sprint = !!player.avatarIsSprinting;
                sfx.play('step', { at, surface, sprint });
                if (sprint && ++stepCount % 2 === 0) kickDust(surface, 1, 0.3, 0.45);
            }
        }
    }

    // --- Frame -------------------------------------------------------------------------
    const right = { x: 1, z: 0 };
    let cinematicWas = null;
    let duckWas = 1;
    function update(dt) {
        engine.sync();
        juice.update(dt);
        const c = getContext();
        const e = camera.matrixWorld.elements;
        right.x = e[0];
        right.z = e[2];
        sfx.setListener(camera.position.x, camera.position.z, right.x, right.z);
        if (c.cinematic !== cinematicWas) {
            if (cinematicWas === 'eva' || c.cinematic === 'eva') f.evaPhase = null;
            cinematicWas = c.cinematic;
        }
        if (unlocked) {
            music.setMood(pickMood({ ...c, evaPhase: f.evaPhase }));
            const duck = c.dialogue ? 0.45 : 1;
            if (duck !== duckWas) engine.duck((duckWas = duck), 0.4);
        }
        if (c.playing && !c.cinematic && !c.taming && player.isGameMode) feet();
        else wasGrounded = true;
    }

    let questAt = -10;
    return {
        engine,
        sfx,
        music,
        juice,
        update,
        beforeRender: () => juice.beforeRender(),
        afterRender: () => juice.afterRender(),
        /** Story UI events (see story-ui.js). */
        onUi(type, detail) {
            const now = performance.now() / 1000;
            if (type === 'banner') {
                const text = String(detail || '');
                if (text.startsWith('✓') || text === 'KALIBRATIE OK') {
                    questAt = now;
                    sfx.play('quest');
                    juice.kick(3);
                } else if (text.includes('VOLTOOID')) sfx.play('win');
                else sfx.play('banner');
            } else if (type === 'buzz') sfx.play('phone');
            else if (type === 'card') sfx.play('open');
            else if (type === 'cardClose') sfx.play('close');
            else if (type === 'item') sfx.play('item');
            else if (type === 'prompt') sfx.play('tick');
            else if (type === 'restricted') sfx.play('bonk', { gain: 0.5 });
            else if (type === 'objective') {
                // Let a fanfare finish before the next objective chimes.
                const wait = Math.max(0, 1.3 - (now - questAt));
                setTimeout(() => sfx.play('objective'), wait * 1000);
            } else if (type === 'title') {
                if (detail === 'EVA') f.evaPhase = 'reveal';
                sfx.play('discover');
                sfx.play('whoosh');
            } else if (type === 'letterbox') juice.setCinematic(detail);
        },
        /** Pop-up words in the world (BEEP, TOK TOK, BOOM!, …). */
        onPop(text, position) {
            const rule = POPS.find(([re]) => re.test(String(text)));
            if (rule) rule[1](f, position || null);
        },
        /** Juno's own beep clock (story-world); taming beeps arrive as pop words instead. */
        onJunoBeep(state, at) {
            if (state === 'PANIC') sfx.play('beep', { at, pitch: 0.85 + Math.random() * 0.4, gain: 0.06 });
        },
        onMinigameResult(win) {
            sfx.play(win ? 'win' : 'lose');
            if (win) juice.flash('#ffe97a', 0.28, 380);
        },
        get unlocked() {
            return unlocked;
        }
    };
}
