// Adaptive, generative score. A small band (pad, bass, marimba, bells, shaker,
// kick) plays chord progressions scheduled a little ahead of the audio clock.
// The story picks a mood; tempo and chords change on the next bar, layer
// levels crossfade, so moving between moods never jumps.

const midi = n => 440 * Math.pow(2, (n - 69) / 12);

// Chords are MIDI notes (root first). Pentatonic "scale" feeds the marimba line.
const PROGRESSIONS = {
    // Fmaj7 – Dm7 – Bbmaj7 – C: sunny, a bit Sunday morning.
    morning: [[53, 57, 60, 64], [50, 53, 57, 60], [46, 50, 53, 57], [48, 52, 55, 58]],
    // Dm – Bb – Gm – A: a comedic scramble.
    chaos: [[50, 53, 57], [46, 50, 53], [43, 46, 50], [45, 49, 52]],
    // F – C/E – Dm – Bb – C – F: the end-of-day victory lap.
    triumph: [[53, 57, 60], [52, 55, 60], [50, 53, 57], [46, 50, 53], [48, 52, 55], [53, 57, 60]],
    // Fmaj9 – Cadd9 floating: discovery wonder.
    wonder: [[53, 57, 60, 64, 67], [48, 55, 62, 64], [50, 57, 60, 65], [46, 53, 57, 62]]
};
const SCALE = [0, 2, 4, 7, 9]; // major pentatonic (on F)
const SCALE_ROOT = 65; // F4

const MOODS = {
    silent: { bpm: 84, prog: 'morning', layers: { pad: 0, bass: 0, keys: 0, bells: 0, shaker: 0, kick: 0 }, density: 0 },
    calm: { bpm: 84, prog: 'morning', layers: { pad: 0.55, bass: 0.55, keys: 0.5, bells: 0.35, shaker: 0.12, kick: 0 }, density: 0.4 },
    inside: { bpm: 80, prog: 'morning', layers: { pad: 0.45, bass: 0.45, keys: 0.35, bells: 0.2, shaker: 0, kick: 0 }, density: 0.28 },
    task: { bpm: 104, prog: 'morning', layers: { pad: 0.35, bass: 0.8, keys: 0.7, bells: 0.15, shaker: 0.55, kick: 0.5 }, density: 0.7 },
    wonder: { bpm: 70, prog: 'wonder', layers: { pad: 0.9, bass: 0.25, keys: 0.2, bells: 0.6, shaker: 0, kick: 0 }, density: 0.2 },
    chaos: { bpm: 128, prog: 'chaos', layers: { pad: 0.2, bass: 0.95, keys: 0.8, bells: 0, shaker: 0.6, kick: 0.7 }, density: 0.85, stabs: true },
    triumph: { bpm: 96, prog: 'triumph', layers: { pad: 0.6, bass: 0.7, keys: 0.7, bells: 0.5, shaker: 0.4, kick: 0.45 }, density: 0.65 }
};

function seeded(seed) {
    return () => {
        seed |= 0;
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export function createMusic(engine) {
    const rng = seeded(20260926);
    let layers = null;
    let mood = 'silent';
    let playing = null; // mood currently driving tempo/chords (changes on the bar)
    let step = 0;
    let bar = 0;
    let nextAt = 0;
    let timer = 0;
    let melody = 4;

    function build() {
        const ctx = engine.ctx;
        layers = {};
        for (const name of Object.keys(MOODS.calm.layers)) {
            const g = ctx.createGain();
            g.gain.value = 0;
            g.connect(engine.bus('music'));
            layers[name] = g;
        }
        // The marimba and bells get a bit of the hall.
        const send = ctx.createGain();
        send.gain.value = 0.5;
        layers.keys.connect(send);
        layers.bells.connect(send);
        layers.pad.connect(send);
        send.connect(engine.bus('reverb'));
    }

    function applyLevels(seconds = 1.6) {
        if (!layers) return;
        const now = engine.now;
        for (const [name, level] of Object.entries(MOODS[mood].layers)) layers[name].gain.setTargetAtTime(level, now, seconds / 3);
    }

    // --- Instruments ---------------------------------------------------------------
    function pad(notes, at, dur) {
        const ctx = engine.ctx;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(700, at);
        lp.frequency.linearRampToValueAtTime(1100, at + dur * 0.5);
        lp.frequency.linearRampToValueAtTime(700, at + dur);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, at);
        g.gain.linearRampToValueAtTime(0.045, at + Math.min(0.6, dur * 0.3));
        g.gain.setValueAtTime(0.045, at + dur * 0.75);
        g.gain.linearRampToValueAtTime(0.0001, at + dur + 0.4);
        lp.connect(g).connect(layers.pad);
        for (const n of notes) {
            for (const [type, det] of [['sawtooth', -6], ['triangle', 5]]) {
                const o = ctx.createOscillator();
                o.type = type;
                o.frequency.value = midi(n);
                o.detune.value = det;
                o.connect(lp);
                o.start(at);
                o.stop(at + dur + 0.5);
            }
        }
    }
    function pluck(dest, f, at, dur, gain, type = 'sine') {
        const ctx = engine.ctx;
        const o = ctx.createOscillator();
        o.type = type;
        o.frequency.value = f;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(gain, at + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
        o.connect(g).connect(dest);
        o.start(at);
        o.stop(at + dur + 0.02);
    }
    function bass(n, at, dur) {
        pluck(layers.bass, midi(n), at, dur, 0.22);
        pluck(layers.bass, midi(n + 12), at, dur * 0.5, 0.05, 'triangle');
    }
    function marimba(n, at, gain = 0.09) {
        const f = midi(n);
        pluck(layers.keys, f, at, 0.5, gain);
        pluck(layers.keys, f * 4, at, 0.08, gain * 0.25);
        pluck(layers.keys, f * 10, at, 0.03, gain * 0.1);
    }
    function bellNote(n, at) {
        const f = midi(n);
        pluck(layers.bells, f, at, 1.8, 0.05);
        pluck(layers.bells, f * 2.76, at, 0.6, 0.015);
    }
    function shaker(at, accent) {
        const ctx = engine.ctx;
        const s = ctx.createBufferSource();
        s.buffer = engine.noise;
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 6500;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(accent ? 0.05 : 0.025, at + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, at + 0.07);
        s.connect(hp).connect(g).connect(layers.shaker);
        s.start(at, rng() * 1.5);
        s.stop(at + 0.1);
    }
    function kick(at) {
        const ctx = engine.ctx;
        const o = ctx.createOscillator();
        o.frequency.setValueAtTime(120, at);
        o.frequency.exponentialRampToValueAtTime(42, at + 0.14);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(0.28, at + 0.005);
        g.gain.exponentialRampToValueAtTime(0.0001, at + 0.22);
        o.connect(g).connect(layers.kick);
        o.start(at);
        o.stop(at + 0.25);
    }

    // --- Sequencer ------------------------------------------------------------------
    function scaleNote(i) {
        const octave = Math.floor(i / SCALE.length);
        return SCALE_ROOT + octave * 12 + SCALE[((i % SCALE.length) + SCALE.length) % SCALE.length];
    }

    function play16th(at, sixteenth) {
        const m = MOODS[playing];
        const prog = PROGRESSIONS[m.prog];
        const chord = prog[bar % prog.length];
        const beat = 60 / m.bpm;
        const s = step % 16;
        if (s === 0) {
            pad(chord.map(n => n + 12), at, beat * 4);
            if (bar % 2 === 0) bellNote(chord[1] + 36, at + beat * 0.02);
        }
        // Bass: root on 1 and 3, a walk-up in busier moods.
        if (s === 0) bass(chord[0] - 12, at, beat * 1.6);
        if (s === 8) bass((m.stabs ? chord[0] : chord[2]) - 12, at, beat * 1.4);
        if (m.density > 0.6 && s === 14) bass(chord[0] - 10, at, beat * 0.4);
        // Oom-pah stabs in the chaos theme.
        if (m.stabs && (s === 4 || s === 12)) for (const n of chord) marimba(n + 12, at, 0.05);
        // Marimba melody: a random walk on the pentatonic, on 8ths.
        if (s % 2 === 0 && rng() < m.density * (s % 4 === 0 ? 1 : 0.7)) {
            melody += rng() < 0.5 ? -1 : 1;
            if (rng() < 0.2) melody += rng() < 0.5 ? -2 : 2;
            melody = Math.max(0, Math.min(9, melody));
            let n = scaleNote(melody);
            // On the downbeat, lean to a chord tone.
            if (s === 0) {
                const tones = chord.map(c => c + 12 * Math.round((n - c) / 12));
                n = tones.reduce((a, b) => (Math.abs(b - n) < Math.abs(a - n) ? b : a));
            }
            marimba(n, at);
        }
        if (s % 4 === 2) shaker(at, false);
        if (s % 8 === 6) shaker(at + sixteenth * 0.5, true);
        if (s === 0 || s === 8 || (m.stabs && (s === 4 || s === 12))) kick(at);
    }

    function tick(horizon = 0.2) {
        if (!engine.ready || !layers) return;
        const ctx = engine.ctx;
        if (nextAt < ctx.currentTime - 0.2) nextAt = ctx.currentTime + 0.05; // after a stall
        while (nextAt < ctx.currentTime + horizon) {
            if (step % 16 === 0 && playing !== mood) {
                playing = mood;
                bar = 0;
            }
            const sixteenth = 60 / MOODS[playing].bpm / 4;
            if (MOODS[playing].density > 0 || Object.values(MOODS[playing].layers).some(v => v > 0)) play16th(nextAt, sixteenth);
            nextAt += sixteenth;
            step++;
            if (step % 16 === 0) bar++;
        }
    }

    return {
        /** Starts the sequencer once audio is unlocked. */
        start() {
            if (timer || !engine.ctx) return;
            build();
            playing = mood;
            nextAt = engine.now + 0.1;
            applyLevels(3);
            timer = setInterval(tick, 40);
        },
        setMood(next) {
            if (!MOODS[next] || next === mood) return;
            mood = next;
            applyLevels(next === 'silent' ? 0.8 : 2.4);
        },
        get mood() {
            return mood;
        },
        /** Schedules `seconds` of the current mood at once (offline rendering in tests). */
        renderAhead(seconds) {
            if (!layers) build();
            playing = mood;
            applyLevels(0.03);
            nextAt = engine.now;
            tick(seconds);
        },
        moods: Object.keys(MOODS)
    };
}
