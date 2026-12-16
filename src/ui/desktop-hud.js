import { createAmbience } from '../audio/ambience.js';
export function createDesktopHud() {
    let toastTimeout = null;
    function showToast(msg, colorHex) {
        const el = document.getElementById('toast');
        if (!el) return;
        el.innerHTML = msg;
        el.style.color = colorHex || '#38bdf8';
        el.classList.add('visible');
        if (toastTimeout) clearTimeout(toastTimeout);
        toastTimeout = setTimeout(() => {
            el.classList.remove('visible');
        }, 4200);
    }

    function toggleFullscreen() {
        if (!document.fullscreenElement) {
            document.documentElement.requestFullscreen().catch(() => {});
        } else {
            document.exitFullscreen().catch(() => {});
        }
    }
    document.addEventListener('fullscreenchange', () => {
        const btn = document.getElementById('btnFullscreen');
        if (btn) btn.classList.toggle('is-on', !!document.fullscreenElement);
    });

    return {
        showToast,
        toggleFullscreen
    };
}

export function createAmbienceControl({} = {}) {
    const ambience = createAmbience();
    const ambienceBtn = document.createElement('button');
    ambienceBtn.id = 'campus-ambience-btn';
    ambienceBtn.title = 'Omgevingsgeluid aan of uit';
    ambienceBtn.style.cssText =
        'position:fixed;right:18px;top:106px;z-index:100;padding:8px 12px;border-radius:8px;background:#173c2fdd;color:white;border:1px solid #78917f;cursor:pointer;display:none';
    const paintAmbienceBtn = () => {
        ambienceBtn.textContent = ambience.muted ? 'Geluid uit' : 'Geluid aan';
        ambienceBtn.setAttribute('aria-pressed', String(!ambience.muted));
    };
    paintAmbienceBtn();
    ambienceBtn.onclick = () => {
        ambience.toggle();
        paintAmbienceBtn();
    };
    document.body.appendChild(ambienceBtn);
    const wakeAmbience = () => {
        ambience.start();
        window.removeEventListener('pointerdown', wakeAmbience);
        window.removeEventListener('keydown', wakeAmbience);
    };
    window.addEventListener('pointerdown', wakeAmbience);
    window.addEventListener('keydown', wakeAmbience);
    return {
        ambience,
        ambienceBtn
    };
}
