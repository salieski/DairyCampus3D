// Opt-in diagnostics (?profile=1). No scene or quality changes until a preset is selected.
export function summarizeFrames(samples) {
    if (!samples.length) return null;
    const times = samples.map(s => s.ms).sort((a, b) => a - b);
    const mean = key => samples.reduce((sum, s) => sum + s[key], 0) / samples.length;
    return { fps: 1000 / mean('ms'), p95: times[Math.ceil(times.length * .95) - 1], cpu: mean('cpu'), calls: mean('calls'), triangles: mean('triangles') };
}

export function createPerformancePanel(renderer, ink, ready) {
    const original = { ratio: renderer.getPixelRatio(), shadows: renderer.shadowMap.enabled, ink: ink.enabled };
    const panel = document.createElement('section');
    panel.style.cssText = 'position:fixed;left:12px;top:12px;z-index:10002;background:#10212fee;color:#fff;padding:12px;border-radius:8px;font:12px/1.5 monospace;pointer-events:auto';
    panel.innerHTML = '<label>Performance comparison <select aria-label="Performance comparison"><option value="auto">Automatic quality</option><option value="baseline">Fixed DPR 1</option><option value="pixels">Fixed DPR 0.75</option><option value="ink">DPR 1 · ink off</option><option value="shadows">DPR 1 · shadows off</option></select></label><pre aria-label="Performance measurements">Waiting for campus…</pre>';
    document.body.appendChild(panel);
    const select = panel.querySelector('select'), output = panel.querySelector('pre');
    let samples = [], last = 0, start = 0, started = 0, oldAutoReset = true, settleUntil = performance.now() + 5000;
    let previousMode = 'auto', autoRatio = original.ratio;
    function reset() { samples = []; last = 0; settleUntil = performance.now() + 3000; }
    select.addEventListener('change', () => {
        if (previousMode === 'auto') autoRatio = renderer.getPixelRatio();
        previousMode = select.value;
        renderer.setPixelRatio(select.value === 'pixels' ? .75 : select.value === 'auto' ? autoRatio : 1);
        ink.enabled = select.value === 'ink' ? false : original.ink;
        renderer.shadowMap.enabled = select.value === 'shadows' ? false : original.shadows;
        reset();
    });
    document.addEventListener('visibilitychange', reset);
    return {
        get manualQuality() { return select.value !== 'auto'; },
        begin() {
            start = performance.now();
            oldAutoReset = renderer.info.autoReset;
            renderer.info.autoReset = false;
            renderer.info.reset();
        },
        end() {
            const now = performance.now(), ms = start - last;
            last = start;
            renderer.info.autoReset = oldAutoReset;
            if (!ready() || document.hidden || now < settleUntil || ms <= 0 || ms > 1000) {
                samples = []; started = now;
                output.textContent = ready() ? 'Settling…' : 'Waiting for campus…';
                return;
            }
            samples.push({ ms, cpu: now - start, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles });
            if (now - started < 3000) return;
            const s = summarizeFrames(samples);
            output.textContent = `${s.fps.toFixed(1)} FPS | p95 ${s.p95.toFixed(1)} ms\nJS + render submission ${s.cpu.toFixed(1)} ms (not GPU time)\n${Math.round(s.calls)} calls | ${Math.round(s.triangles).toLocaleString()} triangles / frame\nDPR ${renderer.getPixelRatio().toFixed(2)} | ${renderer.domElement.width} × ${renderer.domElement.height}\n${renderer.info.memory.geometries} geometries | ${renderer.info.memory.textures} textures\n${samples.length} frames · 3-second window`;
            samples = []; started = now;
        }
    };
}
