// Procedural sound effects. Every sound is a few oscillators or a filtered
// noise burst, with a little pitch and level variation so repeats stay alive.
// World sounds take an optional position and are panned/attenuated from the
// camera; UI sounds play flat.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const midi = n => 440 * Math.pow(2, (n - 69) / 12);

export function createSfx(engine) {
    const listener = { x: 0, z: 0, rx: 1, rz: 0 };
    const recent = new Map();

    /** Output node for one sound: gain + optional pan/distance, optional reverb send. */
    function out({ at = null, gain = 1, bus = 'sfx', wet = 0.15, range = 40 } = {}) {
        const ctx = engine.ctx;
        const g = ctx.createGain();
        let level = gain;
        let panValue = 0;
        if (at) {
            const dx = at.x - listener.x, dz = at.z - listener.z;
            const d = Math.hypot(dx, dz);
            level *= clamp(1 - d / range, 0, 1) ** 1.6;
            panValue = d > 0.5 ? clamp((dx * listener.rx + dz * listener.rz) / d, -1, 1) * 0.75 : 0;
        }
        g.gain.value = level;
        let tail = g;
        if (panValue && ctx.createStereoPanner) {
            const p = ctx.createStereoPanner();
            p.pan.value = panValue;
            g.connect(p);
            tail = p;
        }
        tail.connect(engine.bus(bus));
        if (wet > 0) {
            const send = ctx.createGain();
            send.gain.value = wet;
            tail.connect(send).connect(engine.bus('reverb'));
        }
        return { node: g, level };
    }

    function tone(dest, { type = 'sine', f, f2 = f, t = 0, dur = 0.2, attack = 0.005, gain = 0.3, curve = 'exp', detune = 0, filter = 0 }) {
        const ctx = engine.ctx;
        const at = engine.now + t;
        const o = ctx.createOscillator();
        o.type = type;
        o.detune.value = detune;
        o.frequency.setValueAtTime(f, at);
        if (f2 !== f) o.frequency.exponentialRampToValueAtTime(Math.max(1, f2), at + dur);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(gain, at + attack);
        if (curve === 'exp') g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
        else {
            g.gain.setValueAtTime(gain, at + dur * 0.7);
            g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
        }
        let head = o;
        if (filter) {
            const lp = ctx.createBiquadFilter();
            lp.type = 'lowpass';
            lp.frequency.value = filter;
            o.connect(lp);
            head = lp;
        }
        head.connect(g).connect(dest);
        o.start(at);
        o.stop(at + dur + 0.05);
        return o;
    }

    function hiss(dest, { t = 0, dur = 0.1, type = 'bandpass', f = 2000, f2 = f, q = 1, gain = 0.2, attack = 0.003 }) {
        const ctx = engine.ctx;
        const at = engine.now + t;
        const s = ctx.createBufferSource();
        s.buffer = engine.noise;
        s.playbackRate.value = 0.8 + Math.random() * 0.4;
        const bp = ctx.createBiquadFilter();
        bp.type = type;
        bp.Q.value = q;
        bp.frequency.setValueAtTime(f, at);
        if (f2 !== f) bp.frequency.exponentialRampToValueAtTime(Math.max(20, f2), at + dur);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(gain, at + attack);
        g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
        s.connect(bp).connect(g).connect(dest);
        s.start(at, Math.random() * 1.5);
        s.stop(at + dur + 0.05);
    }

    /** Glockenspiel/marimba-ish bell: fundamental plus fast-decaying inharmonic partials. */
    function bell(dest, f, t = 0, dur = 0.9, gain = 0.2) {
        tone(dest, { f, t, dur, gain, attack: 0.003 });
        tone(dest, { f: f * 2.76, t, dur: dur * 0.35, gain: gain * 0.3, attack: 0.002 });
        tone(dest, { f: f * 5.4, t, dur: dur * 0.15, gain: gain * 0.12, attack: 0.001 });
    }

    const vary = (amount = 0.06) => 1 + (Math.random() * 2 - 1) * amount;

    const SOUNDS = {
        tick: () => {
            const { node } = out({ bus: 'ui', gain: 0.5, wet: 0.05 });
            tone(node, { f: 1650 * vary(0.02), f2: 1900, dur: 0.05, gain: 0.08 });
        },
        open: () => {
            const { node } = out({ bus: 'ui', gain: 0.8, wet: 0.2 });
            bell(node, midi(79), 0, 0.5, 0.12);
            bell(node, midi(84), 0.07, 0.7, 0.12);
            hiss(node, { dur: 0.18, f: 1200, f2: 4000, q: 0.7, gain: 0.04 });
        },
        close: () => {
            const { node } = out({ bus: 'ui', gain: 0.7, wet: 0.15 });
            bell(node, midi(84), 0, 0.35, 0.09);
            bell(node, midi(77), 0.06, 0.5, 0.09);
        },
        objective: () => {
            const { node } = out({ bus: 'ui', gain: 0.7, wet: 0.3 });
            bell(node, midi(81), 0, 0.6, 0.1);
            bell(node, midi(88), 0.1, 0.9, 0.1);
        },
        phone: () => {
            const { node } = out({ bus: 'ui', gain: 0.9, wet: 0.05 });
            // bzzzt bzzzt: a buzzy motor, pulsed.
            for (const t of [0, 0.26]) {
                tone(node, { type: 'sawtooth', f: 150, dur: 0.2, gain: 0.07, filter: 700, t, curve: 'hold' });
                tone(node, { type: 'square', f: 75, dur: 0.2, gain: 0.03, filter: 300, t, curve: 'hold' });
            }
            bell(node, midi(91), 0.56, 0.5, 0.09);
            bell(node, midi(96), 0.66, 0.8, 0.09);
        },
        quest: () => {
            engine.sting(0.35, 1.4);
            const { node } = out({ bus: 'ui', gain: 1, wet: 0.35 });
            [72, 76, 79, 84].forEach((n, i) => bell(node, midi(n), i * 0.085, i === 3 ? 1.6 : 0.6, 0.16));
            // Warm chord under it, and a soft thump.
            for (const n of [60, 64, 67]) tone(node, { type: 'triangle', f: midi(n), t: 0.3, dur: 1.5, attack: 0.05, gain: 0.05, curve: 'hold', filter: 1600 });
            tone(node, { f: 110, f2: 50, dur: 0.25, gain: 0.2 });
            for (let i = 0; i < 7; i++) bell(node, 2200 + Math.random() * 2600, 0.3 + i * 0.07 + Math.random() * 0.04, 0.3, 0.03);
        },
        discover: () => {
            const { node } = out({ bus: 'ui', gain: 0.7, wet: 0.6 });
            const ctx = engine.ctx;
            const at = engine.now;
            const lp = ctx.createBiquadFilter();
            lp.type = 'lowpass';
            lp.frequency.setValueAtTime(300, at);
            lp.frequency.exponentialRampToValueAtTime(2600, at + 1.6);
            lp.frequency.exponentialRampToValueAtTime(900, at + 4);
            const g = ctx.createGain();
            g.gain.setValueAtTime(0.0001, at);
            g.gain.exponentialRampToValueAtTime(0.09, at + 1.2);
            g.gain.exponentialRampToValueAtTime(0.0001, at + 4.2);
            lp.connect(g).connect(node);
            for (const n of [53, 60, 64, 67, 72]) {
                for (const d of [-7, 7]) {
                    const o = ctx.createOscillator();
                    o.type = 'sawtooth';
                    o.frequency.value = midi(n);
                    o.detune.value = d;
                    o.connect(lp);
                    o.start(at);
                    o.stop(at + 4.3);
                }
            }
            bell(node, midi(84), 1.1, 1.4, 0.07);
            bell(node, midi(88), 1.25, 1.4, 0.06);
            bell(node, midi(91), 1.4, 1.8, 0.06);
        },
        item: () => {
            const { node } = out({ bus: 'ui', gain: 0.9, wet: 0.3 });
            [79, 81, 83, 86, 91].forEach((n, i) => tone(node, { type: 'triangle', f: midi(n), t: i * 0.06, dur: i === 4 ? 0.6 : 0.14, gain: 0.08 }));
        },
        banner: () => {
            const { node } = out({ bus: 'ui', gain: 0.8, wet: 0.2 });
            hiss(node, { dur: 0.35, f: 500, f2: 3500, q: 0.8, gain: 0.05, attack: 0.12 });
            bell(node, midi(84), 0.2, 0.5, 0.07);
        },
        whoosh: () => {
            const { node } = out({ bus: 'ui', gain: 1.8, wet: 0.2 });
            hiss(node, { dur: 0.7, f: 300, f2: 2400, q: 0.9, gain: 0.07, attack: 0.3 });
        },
        win: () => {
            SOUNDS.quest();
            const { node } = out({ bus: 'ui', gain: 0.8, wet: 0.3 });
            [84, 88, 91, 96].forEach((n, i) => bell(node, midi(n), 0.5 + i * 0.07, 0.7, 0.07));
        },
        lose: () => {
            const { node } = out({ bus: 'ui', gain: 0.9, wet: 0.2 });
            tone(node, { type: 'triangle', f: midi(67), f2: midi(66), t: 0, dur: 0.32, gain: 0.1, curve: 'hold', filter: 1800 });
            tone(node, { type: 'triangle', f: midi(64), f2: midi(61), t: 0.34, dur: 0.6, gain: 0.1, curve: 'hold', filter: 1500 });
        },
        step: ({ at, surface = 'paving', sprint = false } = {}) => {
            const { node, level } = out({ at, gain: sprint ? 1.8 : 1.3, wet: surface === 'barn' ? 0.3 : 0.04, range: 25 });
            if (level < 0.01) return;
            const v = vary(0.15);
            if (surface === 'grass') {
                hiss(node, { dur: 0.09, f: 2600 * v, q: 0.7, gain: 0.07 });
                hiss(node, { dur: 0.05, f: 700 * v, q: 1, gain: 0.04 });
            } else if (surface === 'barn') {
                hiss(node, { dur: 0.06, f: 1100 * v, q: 1.4, gain: 0.08 });
                tone(node, { f: 150 * v, f2: 90, dur: 0.05, gain: 0.07 });
            } else {
                hiss(node, { dur: 0.05, f: 1800 * v, q: 1.2, gain: 0.07 });
                tone(node, { f: 120 * v, f2: 70, dur: 0.04, gain: 0.06 });
            }
        },
        jump: ({ at } = {}) => {
            const { node } = out({ at, gain: 2, wet: 0.05 });
            hiss(node, { dur: 0.18, f: 600, f2: 1800, q: 0.8, gain: 0.05, attack: 0.02 });
            tone(node, { type: 'triangle', f: 320 * vary(0.05), f2: 560, dur: 0.1, gain: 0.04 });
        },
        land: ({ at, power = 1, surface = 'paving' } = {}) => {
            const { node } = out({ at, gain: 0.5 + power * 0.4, wet: 0.08 });
            tone(node, { f: 120, f2: 48, dur: 0.18, gain: 0.18 * power });
            SOUNDS.step({ at, surface, sprint: true });
        },
        beep: ({ at, pitch = 1, n = 1, gap = 0.14, gain = 0.08 } = {}) => {
            const { node } = out({ at, gain: 1.5, wet: 0.12, range: 50 });
            for (let i = 0; i < n; i++) tone(node, { type: 'square', f: 1320 * pitch * vary(0.01), t: i * gap, dur: 0.09, gain, curve: 'hold', filter: 4200 });
        },
        beepAlarm: ({ at } = {}) => {
            const { node } = out({ at, gain: 1, wet: 0.12, range: 50 });
            tone(node, { type: 'square', f: 900, f2: 1900, dur: 0.28, gain: 0.07, curve: 'hold', filter: 4200 });
        },
        beepHappy: ({ at } = {}) => {
            const { node } = out({ at, gain: 1, wet: 0.2, range: 50 });
            tone(node, { type: 'square', f: midi(84), dur: 0.09, gain: 0.06, curve: 'hold', filter: 3500 });
            tone(node, { type: 'square', f: midi(91), t: 0.11, dur: 0.18, gain: 0.06, curve: 'hold', filter: 3500 });
        },
        tok: ({ at, n = 1 } = {}) => {
            const { node } = out({ at, gain: 1, wet: 0.2, range: 60 });
            for (let i = 0; i < n; i++) {
                const v = vary(0.08);
                tone(node, { f: 820 * v, f2: 640 * v, t: i * 0.16, dur: 0.07, gain: 0.2 });
                hiss(node, { t: i * 0.16, dur: 0.04, f: 2600 * v, q: 6, gain: 0.12 });
            }
        },
        fart: ({ at } = {}) => {
            const { node } = out({ at, gain: 1, wet: 0.1, range: 40 });
            const ctx = engine.ctx;
            const t0 = engine.now;
            const o = ctx.createOscillator();
            o.type = 'sawtooth';
            o.frequency.setValueAtTime(95, t0);
            o.frequency.linearRampToValueAtTime(70, t0 + 1.1);
            const wob = ctx.createOscillator();
            wob.frequency.setValueAtTime(24, t0);
            wob.frequency.linearRampToValueAtTime(14, t0 + 1.1);
            const wobG = ctx.createGain();
            wobG.gain.value = 22;
            wob.connect(wobG).connect(o.frequency);
            const lp = ctx.createBiquadFilter();
            lp.type = 'lowpass';
            lp.frequency.value = 520;
            lp.Q.value = 4;
            const g = ctx.createGain();
            g.gain.setValueAtTime(0.0001, t0);
            g.gain.exponentialRampToValueAtTime(0.22, t0 + 0.05);
            g.gain.setValueAtTime(0.2, t0 + 0.7);
            g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.15);
            o.connect(lp).connect(g).connect(node);
            o.start(t0);
            wob.start(t0);
            o.stop(t0 + 1.2);
            wob.stop(t0 + 1.2);
            hiss(node, { dur: 1.1, f: 400, q: 1.5, gain: 0.06, attack: 0.05 });
        },
        sizzle: ({ at } = {}) => {
            const { node } = out({ at, gain: 1, wet: 0.1, range: 40 });
            hiss(node, { dur: 0.7, type: 'highpass', f: 4500, q: 0.5, gain: 0.08, attack: 0.02 });
        },
        debris: ({ at } = {}) => {
            // Planks and bits landing for a second and a half after the blast.
            for (let i = 0; i < 9; i++)
                setTimeout(() => {
                    if (!engine.ready) return;
                    const { node } = out({ at, gain: 0.6 + Math.random() * 0.4, wet: 0.3, range: 120 });
                    const v = vary(0.25);
                    tone(node, { f: 520 * v, f2: 380 * v, dur: 0.08, gain: 0.12 });
                    hiss(node, { dur: 0.06, f: 1800 * v, q: 4, gain: 0.08 });
                }, 700 + i * 150 + Math.random() * 180);
        },
        klonk: ({ at } = {}) => {
            const { node } = out({ at, gain: 1, wet: 0.3, range: 50 });
            for (const [f, g, d] of [[410, 0.14, 0.5], [1085, 0.07, 0.3], [1730, 0.05, 0.2]]) tone(node, { f, dur: d, gain: g, attack: 0.002 });
            hiss(node, { dur: 0.05, f: 3000, q: 2, gain: 0.1 });
        },
        bonk: ({ at } = {}) => {
            const { node } = out({ at, gain: 1, wet: 0.1 });
            tone(node, { f: 330, f2: 120, dur: 0.14, gain: 0.2 });
            tone(node, { type: 'triangle', f: 660, f2: 240, dur: 0.1, gain: 0.06 });
        },
        gate: ({ at } = {}) => {
            // The gate motor: a low electric hum while the leaf rolls, a clunk at the end.
            const { node } = out({ at, gain: 1, wet: 0.2, range: 60 });
            tone(node, { type: 'sawtooth', f: 62, f2: 70, dur: 2.5, attack: 0.25, gain: 0.05, curve: 'hold', filter: 300 });
            hiss(node, { dur: 2.4, type: 'bandpass', f: 1400, q: 3, gain: 0.02, attack: 0.3 });
            tone(node, { f: 140, f2: 60, t: 2.45, dur: 0.2, gain: 0.16 });
            hiss(node, { t: 2.45, dur: 0.08, f: 2200, q: 4, gain: 0.08 });
        },
        scrape: ({ at } = {}) => {
            // Feed shoved along the concrete by Juno's skirt.
            const { node } = out({ at, gain: 0.8, wet: 0.08, range: 25 });
            hiss(node, { dur: 0.35, type: 'lowpass', f: 900 * vary(0.2), q: 0.7, gain: 0.07, attack: 0.05 });
            hiss(node, { dur: 0.2, f: 2400 * vary(0.2), q: 1.5, gain: 0.025, attack: 0.03 });
        },
        oops: ({ at } = {}) => {
            SOUNDS.bonk({ at });
            SOUNDS.lose();
        }
    };

    return {
        /** Camera position and its right vector (for panning). */
        setListener(x, z, rx, rz) {
            listener.x = x;
            listener.z = z;
            const l = Math.hypot(rx, rz) || 1;
            listener.rx = rx / l;
            listener.rz = rz / l;
        },
        /** play('quest'), play('step', { at, surface }) … Silently ignored before unlock or when muted. */
        play(name, options) {
            if (!engine.ready || !SOUNDS[name]) return;
            // The same sound twice in the same instant is one sound.
            const now = engine.now;
            if (now - (recent.get(name) ?? -1) < 0.03) return;
            recent.set(name, now);
            try {
                SOUNDS[name](options);
            } catch (error) {
                console.warn('sfx', name, error);
            }
        },
        names: Object.keys(SOUNDS)
    };
}
