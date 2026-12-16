// Keeps the frame rate up by drawing fewer pixels when frames are slow. On a
// retina screen the game renders at up to 2x, which is four times the pixels of
// 1x (plus the ink pass over all of them): when the average frame over a short
// window is slower than ~45 fps the pixel ratio steps down, and after a few calm
// windows it steps back up. Only real animation frames count.

const WINDOW_MS = 1500;
const SLOW_MS = 1000 / 45;
const CALM_MS = 1000 / 57;
const CALM_WINDOWS = 3;
const STEP = 0.25;

/** Next pixel ratio after a window whose average frame took `avgMs`. Pure, for tests. */
export function nextPixelRatio(ratio, avgMs, calmWindows, { min, max }) {
    if (avgMs > SLOW_MS && ratio > min) return { ratio: Math.max(min, ratio - STEP), calm: 0 };
    if (avgMs < CALM_MS) {
        const calm = calmWindows + 1;
        if (calm >= CALM_WINDOWS && ratio < max) return { ratio: Math.min(max, ratio + STEP), calm: 0 };
        return { ratio, calm };
    }
    return { ratio, calm: 0 };
}

export function createAdaptiveResolution(renderer, { min = 1, max = renderer.getPixelRatio() } = {}) {
    let ratio = renderer.getPixelRatio();
    let last = 0, sum = 0, frames = 0, started = 0, calm = 0;
    return {
        get ratio() {
            return ratio;
        },
        /** Call once per real animation frame with performance.now(). */
        frame(now) {
            const dt = now - last;
            last = now;
            // A hidden tab or a load hitch says nothing about the steady frame rate.
            if (dt <= 0 || dt > 250) {
                sum = frames = 0;
                started = now;
                return;
            }
            sum += dt;
            frames++;
            if (now - started < WINDOW_MS) return;
            const next = nextPixelRatio(ratio, sum / frames, calm, { min, max });
            calm = next.calm;
            if (next.ratio !== ratio) {
                ratio = next.ratio;
                renderer.setPixelRatio(ratio);
            }
            sum = frames = 0;
            started = now;
        }
    };
}
