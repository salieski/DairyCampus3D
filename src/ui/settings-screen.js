import './settings-screen.css';

export function createSettingsScreen({ toggleFullscreen, ambience, camera, getAudio = () => null } = {}) {
    const root = document.createElement('div');
    root.className = 'settings-screen';
    root.innerHTML = `
        <div class="settings-scrim"></div>
        <div class="settings-panel">
            <div class="settings-header">
                <h2>Instellingen</h2>
                <button type="button" class="settings-close" aria-label="Sluiten">✕</button>
            </div>
            <div class="settings-body">
                <div class="settings-row">
                    <label>Volledig scherm</label>
                    <button type="button" class="settings-toggle" data-toggle="fullscreen">Aan</button>
                </div>
                <div class="settings-row">
                    <label>Geluid</label>
                    <button type="button" class="settings-toggle" data-toggle="sound">Aan</button>
                </div>
                <div class="settings-row">
                    <label for="settings-music">Muziek</label>
                    <span class="settings-range">
                        <input id="settings-music" type="range" min="0" max="1" step="0.05">
                        <output data-out="music"></output>
                    </span>
                </div>
                <div class="settings-row">
                    <label for="settings-sfx">Effecten</label>
                    <span class="settings-range">
                        <input id="settings-sfx" type="range" min="0" max="1" step="0.05">
                        <output data-out="sfx"></output>
                    </span>
                </div>
                <div class="settings-row">
                    <label for="settings-look">Kijkgevoeligheid</label>
                    <span class="settings-range">
                        <input id="settings-look" type="range" min="0.3" max="2.5" step="0.1">
                        <output data-out="look"></output>
                    </span>
                </div>
                <div class="settings-row">
                    <label>Y-as omkeren</label>
                    <button type="button" class="settings-toggle" data-toggle="invert">Uit</button>
                </div>
                <section class="settings-controls" aria-label="Besturing"><h3>Besturing</h3></section>
            </div>
        </div>
    `;
    document.body.appendChild(root);

    const fullscreenBtn = root.querySelector('[data-toggle="fullscreen"]');
    const soundBtn = root.querySelector('[data-toggle="sound"]');
    const lookSlider = root.querySelector('#settings-look');
    const lookOut = root.querySelector('[data-out="look"]');
    const invertBtn = root.querySelector('[data-toggle="invert"]');
    const mixSliders = { music: root.querySelector('#settings-music'), sfx: root.querySelector('#settings-sfx') };
    const mixOut = { music: root.querySelector('[data-out="music"]'), sfx: root.querySelector('[data-out="sfx"]') };
    const closeBtn = root.querySelector('.settings-close');
    const scrim = root.querySelector('.settings-scrim');

    let open = false;

    // The controls, for the keyboard, the controller and touch (the page shows the one in
    // use): the same lists as the help panel outside the game, kept in index.html.
    const controlsSection = root.querySelector('.settings-controls');
    for (const list of document.querySelectorAll('#game-controls .hud-controls')) controlsSection.appendChild(list.cloneNode(true));

    function paint() {
        fullscreenBtn.textContent = document.fullscreenElement ? 'Aan' : 'Uit';
        fullscreenBtn.classList.toggle('is-on', !!document.fullscreenElement);
        soundBtn.textContent = ambience && !ambience.muted ? 'Aan' : 'Uit';
        soundBtn.classList.toggle('is-on', !!ambience && !ambience.muted);
        const audio = getAudio();
        for (const part of ['music', 'sfx']) {
            mixSliders[part].closest('.settings-row').hidden = !audio;
            if (!audio) continue;
            mixSliders[part].value = audio.mix[part];
            mixOut[part].textContent = `${Math.round(audio.mix[part] * 100)}%`;
        }
        if (camera) {
            lookSlider.value = camera.settings.sensitivity;
            lookOut.textContent = `${Number(camera.settings.sensitivity).toFixed(1)}×`;
            invertBtn.textContent = camera.settings.invertY ? 'Aan' : 'Uit';
            invertBtn.classList.toggle('is-on', camera.settings.invertY);
        }
    }

    lookSlider.addEventListener('input', () => {
        camera?.setSensitivity(Number(lookSlider.value));
        paint();
    });
    for (const part of ['music', 'sfx']) {
        mixSliders[part].addEventListener('input', () => {
            getAudio()?.setMix(part, Number(mixSliders[part].value));
            paint();
        });
    }
    invertBtn.addEventListener('click', () => {
        camera?.setInvertY(!camera.settings.invertY);
        paint();
    });

    fullscreenBtn.addEventListener('click', () => {
        toggleFullscreen?.();
    });
    document.addEventListener('fullscreenchange', paint);

    soundBtn.addEventListener('click', () => {
        ambience?.toggle();
        paint();
    });

    function hide() {
        open = false;
        root.classList.remove('visible');
    }
    closeBtn.addEventListener('click', hide);
    scrim.addEventListener('click', hide);
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && open) hide();
    });

    let focus = 0;
    const focusables = () =>
        [fullscreenBtn, soundBtn, mixSliders.music, mixSliders.sfx, lookSlider, invertBtn].filter(el => !el.closest('.settings-row').hidden);
    function paintFocus() {
        const list = focusables();
        focus = Math.max(0, Math.min(focus, list.length - 1));
        list.forEach((el, i) => el.closest('.settings-row').classList.toggle('pad-focus', i === focus));
    }

    return {
        show() {
            paint();
            open = true;
            focus = 0;
            paintFocus();
            root.classList.add('visible');
        },
        hide,
        isOpen() {
            return open;
        },
        controller(gp) {
            if (!open) return;
            const list = focusables();
            if (gp.menuMove === 'up' || gp.menuMove === 'down') {
                focus = (focus + (gp.menuMove === 'down' ? 1 : -1) + list.length) % list.length;
                paintFocus();
            }
            const el = list[focus];
            const sliders = [lookSlider, mixSliders.music, mixSliders.sfx];
            if (sliders.includes(el) && (gp.menuMove === 'left' || gp.menuMove === 'right')) {
                el.value = Number(el.value) + (gp.menuMove === 'right' ? 1 : -1) * Number(el.step);
                el.dispatchEvent(new Event('input'));
            }
            if (gp.confirm && el && !sliders.includes(el)) el.click();
            if (gp.cancel || gp.pause || gp.help) hide();
        }
    };
}
