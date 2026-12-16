import './juice.css';

// Camera juice: trauma-based shake, FOV kick and a full-screen flash, plus a
// soft vignette. Shake and kick are added just before rendering and removed
// right after, so the follow camera never inherits them.

const TRAUMA_DECAY = 1.3;
const MAX_OFFSET = 0.32;
const MAX_ROLL = 0.045;

const noise = (t, seed) => {
    const x = Math.sin(t * 12.9898 + seed * 78.233) * 43758.5453;
    return (x - Math.floor(x)) * 2 - 1;
};
// Smooth value noise so the shake rolls rather than jitters.
const smooth = (t, seed) => {
    const i = Math.floor(t), f = t - i;
    const k = f * f * (3 - 2 * f);
    return noise(i, seed) * (1 - k) + noise(i + 1, seed) * k;
};

export function createJuice({ camera }) {
    const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    let trauma = 0;
    let time = 0;
    let kick = 0;
    let saved = null;

    const flashEl = document.createElement('div');
    flashEl.className = 'juice-flash';
    const vignette = document.createElement('div');
    vignette.className = 'juice-vignette';
    document.body.append(vignette, flashEl);

    return {
        /** 0.15 small bump · 0.4 hit · 0.9 explosion. Capped at 1. */
        shake(amount) {
            trauma = Math.min(1, trauma + amount * (reduced ? 0.3 : 1));
        },
        /** Additive FOV punch in degrees; decays over ~0.25 s. */
        kick(degrees) {
            kick = Math.min(12, kick + (reduced ? degrees * 0.3 : degrees));
        },
        flash(color = '#fff', opacity = 0.8, ms = 140) {
            if (reduced) opacity *= 0.4;
            flashEl.style.background = color;
            flashEl.animate([{ opacity }, { opacity: 0 }], { duration: ms, easing: 'ease-out' });
        },
        /** Cinematic framing: deepen the vignette while the letterbox is up. */
        setCinematic(on) {
            vignette.classList.toggle('cinematic', !!on);
        },
        /** Every tick, rendered or not. */
        update(dt) {
            time += dt;
            trauma = Math.max(0, trauma - TRAUMA_DECAY * dt);
            kick *= Math.exp(-dt / 0.22);
            if (kick < 0.02) kick = 0;
        },
        beforeRender() {
            if (trauma <= 0 && kick <= 0) return;
            saved = { pos: camera.position.clone(), quat: camera.quaternion.clone(), fov: camera.fov };
            if (trauma > 0) {
                const s = trauma * trauma;
                const f = time * 18;
                camera.position.x += MAX_OFFSET * s * smooth(f, 1);
                camera.position.y += MAX_OFFSET * s * smooth(f, 2) * 0.7;
                camera.position.z += MAX_OFFSET * s * smooth(f, 3);
                camera.rotateZ(MAX_ROLL * s * smooth(f, 4));
            }
            if (kick > 0) {
                camera.fov += kick;
                camera.updateProjectionMatrix();
            }
        },
        afterRender() {
            if (!saved) return;
            camera.position.copy(saved.pos);
            camera.quaternion.copy(saved.quat);
            if (camera.fov !== saved.fov) {
                camera.fov = saved.fov;
                camera.updateProjectionMatrix();
            }
            saved = null;
        },
        get trauma() {
            return trauma;
        }
    };
}
