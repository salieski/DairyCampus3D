import { FORCE_MUTE } from './mute.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function noiseBuffer(ctx, seconds = 4) {
    const len = ctx.sampleRate * seconds;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        last = (last + 0.02 * white) / 1.02;
        data[i] = last * 3.5;
    }
    return buf;
}

export function createAmbience(options = {}) {
    const getState = options.getState || (() => ({ inside: false, active: false }));
    let ctx = null;
    let started = false;
    let muted = false;
    try { muted = localStorage.getItem('dc-ambience') === 'off'; } catch (e) { muted = false; }
    if (FORCE_MUTE) muted = true;

    let master, outsideGain, insideGain, windGain, rustleGain, humGain, rumbleGain;
    let windFilter, panner;
    let noise;
    let nextBird = 0, nextCow = 0, nextClank = 0, nextPlane = 0;
    let time = 0;
    let target = { outside: 1, inside: 0 };

    function bed() {
        noise = noiseBuffer(ctx, 5);

        const src = () => {
            const s = ctx.createBufferSource();
            s.buffer = noise;
            s.loop = true;
            s.start();
            return s;
        };

        windFilter = ctx.createBiquadFilter();
        windFilter.type = 'lowpass';
        windFilter.frequency.value = 340;
        windFilter.Q.value = 0.7;
        windGain = ctx.createGain();
        windGain.gain.value = 0.0;
        src().connect(windFilter).connect(windGain).connect(outsideGain);

        const rustleFilter = ctx.createBiquadFilter();
        rustleFilter.type = 'bandpass';
        rustleFilter.frequency.value = 2600;
        rustleFilter.Q.value = 0.6;
        rustleGain = ctx.createGain();
        rustleGain.gain.value = 0.0;
        src().connect(rustleFilter).connect(rustleGain).connect(outsideGain);

        const humFilter = ctx.createBiquadFilter();
        humFilter.type = 'lowpass';
        humFilter.frequency.value = 190;
        humGain = ctx.createGain();
        humGain.gain.value = 0.16;
        src().connect(humFilter).connect(humGain).connect(insideGain);

        const tone = ctx.createOscillator();
        tone.type = 'sawtooth';
        tone.frequency.value = 57;
        const toneFilter = ctx.createBiquadFilter();
        toneFilter.type = 'lowpass';
        toneFilter.frequency.value = 240;
        const toneGain = ctx.createGain();
        toneGain.gain.value = 0.020;
        tone.connect(toneFilter).connect(toneGain).connect(insideGain);
        tone.start();

        const rumbleFilter = ctx.createBiquadFilter();
        rumbleFilter.type = 'lowpass';
        rumbleFilter.frequency.value = 120;
        rumbleGain = ctx.createGain();
        rumbleGain.gain.value = 0.05;
        src().connect(rumbleFilter).connect(rumbleGain).connect(master);
    }

    function pan(where) {
        const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
        if (p) p.pan.value = clamp(where, -1, 1);
        return p;
    }

    function bird(at) {
        const kind = Math.random();
        const notes = kind < .45 ? 3 : kind < .8 ? 2 : 5;
        const base = 2200 + Math.random() * 2400;
        const out = pan(Math.random() * 1.6 - .8);
        const bus = ctx.createGain();
        bus.gain.value = 0.055 + Math.random() * 0.05;
        bus.connect(out || outsideGain);
        if (out) out.connect(outsideGain);
        for (let i = 0; i < notes; i++) {
            const t0 = at + i * (0.055 + Math.random() * 0.07);
            const o = ctx.createOscillator();
            o.type = 'sine';
            const g = ctx.createGain();
            const f0 = base * (0.85 + Math.random() * 0.35);
            o.frequency.setValueAtTime(f0, t0);
            o.frequency.exponentialRampToValueAtTime(f0 * (1.35 + Math.random() * 0.5), t0 + 0.035);
            o.frequency.exponentialRampToValueAtTime(f0 * 0.82, t0 + 0.07);
            g.gain.setValueAtTime(0.0001, t0);
            g.gain.exponentialRampToValueAtTime(1, t0 + 0.008);
            g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.075);
            o.connect(g).connect(bus);
            o.start(t0);
            o.stop(t0 + 0.1);
        }
    }

    function cow(at, near) {
        const dur = 0.9 + Math.random() * 0.8;
        const f0 = 108 + Math.random() * 42;
        const out = pan(Math.random() * 1.4 - .7);
        const bus = ctx.createGain();
        bus.gain.value = (near ? 0.30 : 0.10) * (0.7 + Math.random() * 0.6);
        bus.connect(out || master);
        if (out) out.connect(near ? insideGain : outsideGain);

        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(f0 * 0.92, at);
        o.frequency.linearRampToValueAtTime(f0, at + dur * 0.25);
        o.frequency.linearRampToValueAtTime(f0 * 0.78, at + dur);

        const f1 = ctx.createBiquadFilter();
        f1.type = 'bandpass'; f1.Q.value = 5;
        f1.frequency.setValueAtTime(430, at);
        f1.frequency.linearRampToValueAtTime(700, at + dur * 0.4);
        f1.frequency.linearRampToValueAtTime(380, at + dur);
        const f2 = ctx.createBiquadFilter();
        f2.type = 'bandpass'; f2.Q.value = 7;
        f2.frequency.value = 1150;

        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(1, at + 0.12);
        g.gain.setValueAtTime(1, at + dur * 0.6);
        g.gain.exponentialRampToValueAtTime(0.0001, at + dur);

        o.connect(f1);
        f1.connect(f2);
        const mix = ctx.createGain();
        mix.gain.value = 0.6;
        f2.connect(mix);
        f1.connect(g);
        mix.connect(g);
        g.connect(bus);
        o.start(at);
        o.stop(at + dur + 0.05);
    }

    function clank(at) {
        const bus = ctx.createGain();
        bus.gain.value = 0.10 + Math.random() * 0.08;
        bus.connect(insideGain);
        const s = ctx.createBufferSource();
        s.buffer = noise;
        s.loop = true;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1400 + Math.random() * 2600;
        bp.Q.value = 14 + Math.random() * 16;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(1, at + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, at + 0.22 + Math.random() * 0.3);
        s.connect(bp).connect(g).connect(bus);
        s.start(at);
        s.stop(at + 0.6);
    }

    function flyover(at) {
        const dur = 9 + Math.random() * 7;
        const bus = ctx.createGain();
        bus.gain.value = 0.0001;
        bus.gain.exponentialRampToValueAtTime(0.045, at + dur * 0.45);
        bus.gain.exponentialRampToValueAtTime(0.0001, at + dur);
        bus.connect(master);
        const s = ctx.createBufferSource();
        s.buffer = noise;
        s.loop = true;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(260, at);
        bp.frequency.linearRampToValueAtTime(150, at + dur);
        bp.Q.value = 1.2;
        s.connect(bp).connect(bus);
        s.start(at);
        s.stop(at + dur + 0.2);
    }

    function ensure() {
        if (ctx) return true;
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return false;
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = muted ? 0 : 0.0001;
        master.connect(ctx.destination);
        outsideGain = ctx.createGain(); outsideGain.gain.value = 1; outsideGain.connect(master);
        insideGain = ctx.createGain(); insideGain.gain.value = 0; insideGain.connect(master);
        bed();
        return true;
    }

    function start() {
        if (started || muted) return;
        if (!ensure()) return;
        started = true;
        if (ctx.state === 'suspended') ctx.resume();
        master.gain.cancelScheduledValues(ctx.currentTime);
        master.gain.setValueAtTime(Math.max(master.gain.value, 0.0001), ctx.currentTime);
        master.gain.exponentialRampToValueAtTime(0.85, ctx.currentTime + 2.5);
    }

    function setMuted(value) {
        if (FORCE_MUTE) return;
        muted = !!value;
        try { localStorage.setItem('dc-ambience', muted ? 'off' : 'on'); } catch (e) {  }
        if (!ctx) { if (!muted) start(); return; }
        const now = ctx.currentTime;
        master.gain.cancelScheduledValues(now);
        master.gain.setValueAtTime(Math.max(master.gain.value, 0.0001), now);
        master.gain.exponentialRampToValueAtTime(muted ? 0.0001 : 0.85, now + 0.6);
        if (!muted && ctx.state === 'suspended') ctx.resume();
    }

    function update(dt, state) {
        if (!ctx || !started) return;
        const s = state || getState();
        time += dt;
        const now = ctx.currentTime;

        const breath = 0.5 + 0.5 * Math.sin(time * 0.11) * 0.7 + 0.3 * Math.sin(time * 0.037 + 1.1);
        const gust = clamp(breath, 0, 1);
        windFilter.frequency.setTargetAtTime(240 + gust * 520, now, 1.2);
        windGain.gain.setTargetAtTime(0.16 + gust * 0.20, now, 1.5);
        rustleGain.gain.setTargetAtTime(0.012 + gust * 0.030, now, 1.2);

        target.inside = s.inside ? 1 : 0;
        outsideGain.gain.setTargetAtTime(s.inside ? 0.22 : 1.0, now, 0.55);
        insideGain.gain.setTargetAtTime(s.inside ? 1.0 : 0.0, now, 0.55);
        if (humGain) humGain.gain.setTargetAtTime(s.inside ? 0.16 : 0.02, now, 0.8);
        if (rumbleGain) rumbleGain.gain.setTargetAtTime(s.inside ? 0.015 : 0.05, now, 1.0);

        if (time > nextBird) {
            nextBird = time + (s.inside ? 14 : 2.2) + Math.random() * (s.inside ? 22 : 7);
            if (!s.inside) {
                bird(now + Math.random() * 0.3);
                if (Math.random() < 0.3) bird(now + 0.5 + Math.random() * 0.8);
            }
        }
        if (time > nextCow) {
            const cows = s.cowsNear || 0;
            nextCow = time + (s.inside ? 7 : 22) + Math.random() * (s.inside ? 16 : 40) / (1 + cows * 0.25);
            if (s.inside || cows > 0 || Math.random() < 0.5) cow(now + Math.random() * 0.4, !!s.inside);
        }
        if (time > nextClank) {
            nextClank = time + 9 + Math.random() * 26;
            if (s.inside) {
                clank(now + Math.random() * 0.4);
                if (Math.random() < 0.35) clank(now + 0.18 + Math.random() * 0.25);
            }
        }
        if (time > nextPlane) {
            nextPlane = time + 90 + Math.random() * 180;
            if (time > 30) flyover(now + 1);
        }
    }

    return {
        start,
        update,
        setMuted,
        toggle() { setMuted(!muted); return !muted; },
        get muted() { return muted; },
        get running() { return started; },
    };
}
