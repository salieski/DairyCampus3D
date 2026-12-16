import { FORCE_MUTE } from './mute.js';

// One shared Web Audio graph for music and effects:
//   music ─┐
//   sfx  ──┼─> master ─> compressor ─> out
//   ui   ──┘      ^
//   reverb send ──┘ (a synthetic hall, so everything sits in the same space)
// Volumes are saved per player; "muted" follows the existing sound setting.

const KEY = 'dc-audio-mix';
const DEFAULTS = { music: 0.7, sfx: 0.9 };

function loadMix() {
    try {
        return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY)) || {}) };
    } catch {
        return { ...DEFAULTS };
    }
}

function impulse(ctx, seconds, decay) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
        const data = buf.getChannelData(c);
        let smooth = 0;
        for (let i = 0; i < len; i++) {
            // Slightly low-passed noise: a warm room, not a tin can.
            smooth = smooth * 0.55 + (Math.random() * 2 - 1) * 0.45;
            data[i] = smooth * Math.pow(1 - i / len, decay);
        }
    }
    return buf;
}

export function createAudioEngine({ isMuted = () => false } = {}) {
    let ctx = null;
    let master, musicBus, sfxBus, uiBus, reverbIn, duck, sting;
    const mix = loadMix();
    let noise = null;
    let lastMuted = null;

    function ensure() {
        if (ctx) return true;
        if (FORCE_MUTE) return false;
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return false;
        ctx = new AC();
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -16;
        comp.knee.value = 12;
        comp.ratio.value = 3.5;
        comp.attack.value = 0.004;
        comp.release.value = 0.2;
        comp.connect(ctx.destination);
        master = ctx.createGain();
        master.gain.value = 0;
        master.connect(comp);

        const reverb = ctx.createConvolver();
        reverb.buffer = impulse(ctx, 2.2, 2.6);
        const wet = ctx.createGain();
        wet.gain.value = 0.32;
        reverbIn = ctx.createGain();
        reverbIn.connect(reverb).connect(wet).connect(master);

        duck = ctx.createGain();
        duck.connect(master);
        sting = ctx.createGain();
        sting.connect(duck);
        musicBus = ctx.createGain();
        musicBus.gain.value = mix.music * 0.55;
        musicBus.connect(sting);
        sfxBus = ctx.createGain();
        sfxBus.gain.value = mix.sfx;
        sfxBus.connect(master);
        uiBus = ctx.createGain();
        uiBus.gain.value = mix.sfx * 0.8;
        uiBus.connect(master);

        const len = ctx.sampleRate * 2;
        noise = ctx.createBuffer(1, len, ctx.sampleRate);
        const d = noise.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        return true;
    }

    function save() {
        try {
            localStorage.setItem(KEY, JSON.stringify(mix));
        } catch {}
    }

    const engine = {
        /** Creates the context on the first user gesture (browsers require it). */
        unlock() {
            if (!ensure()) return;
            if (ctx.state === 'suspended') ctx.resume().catch(() => {});
            engine.sync();
        },
        /** Follows the mute setting; cheap enough to call every frame. */
        sync() {
            if (!ctx) return;
            const muted = FORCE_MUTE || !!isMuted();
            if (muted === lastMuted) return;
            lastMuted = muted;
            const now = ctx.currentTime;
            master.gain.cancelScheduledValues(now);
            master.gain.setTargetAtTime(muted ? 0 : 1, now, muted ? 0.05 : 0.4);
        },
        get ready() {
            return !!ctx && ctx.state === 'running' && !lastMuted;
        },
        get ctx() {
            return ctx;
        },
        get now() {
            return ctx ? ctx.currentTime : 0;
        },
        get noise() {
            return noise;
        },
        bus(name) {
            return name === 'music' ? musicBus : name === 'ui' ? uiBus : name === 'reverb' ? reverbIn : sfxBus;
        },
        /** Music ducks under dialogue. */
        duck(level, seconds = 0.25) {
            if (!ctx) return;
            duck.gain.setTargetAtTime(level, ctx.currentTime, seconds);
        },
        /** Music dips under a fanfare for `hold` seconds, then comes back. */
        sting(level = 0.35, hold = 1.4) {
            if (!ctx) return;
            const now = ctx.currentTime;
            sting.gain.cancelScheduledValues(now);
            sting.gain.setTargetAtTime(level, now, 0.05);
            sting.gain.setTargetAtTime(1, now + hold, 0.8);
        },
        get mix() {
            return { ...mix };
        },
        setMix(part, value) {
            mix[part] = Math.max(0, Math.min(1, value));
            save();
            if (!ctx) return;
            const now = ctx.currentTime;
            musicBus.gain.setTargetAtTime(mix.music * 0.55, now, 0.1);
            sfxBus.gain.setTargetAtTime(mix.sfx, now, 0.1);
            uiBus.gain.setTargetAtTime(mix.sfx * 0.8, now, 0.1);
        }
    };
    return engine;
}
