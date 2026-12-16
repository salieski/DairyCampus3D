import { mobile, portrait, rotatePrompt } from '../core/phone-view.js';

export function bindViewport(game) {
    const { camera, renderer } = game.bootstrap;
    const canvas = renderer.domElement;
    const box = canvas.parentElement;
    let timer, lost = false;

    function sync() {
        clearTimeout(timer);
        rotatePrompt.hidden = !portrait();
        game.viewportPaused = !rotatePrompt.hidden || lost || document.hidden;
        document.documentElement.toggleAttribute('data-game-paused', game.viewportPaused);
        if (game.viewportPaused) {
            game.touch.reset();
            return;
        }
        // On iOS the dynamic viewport units can lag the visible viewport by
        // a toolbar transition. Keep the CSS surface at least as large as it.
        const view = window.visualViewport;
        if (mobile && view && view.scale === 1) {
            box.style.minWidth = Math.ceil(view.width) + 'px';
            box.style.minHeight = Math.ceil(view.height) + 'px';
        }
        // CSS fills the screen immediately. Only allocate the color, depth and
        // FXAA buffers once Safari has finished moving its bars and rotating.
        const apply = () => {
            const w = box.clientWidth, h = box.clientHeight;
            if (!w || !h || (mobile && w <= h)) return;
            camera.aspect = w / h;
            camera.updateProjectionMatrix();
            const ratio = renderer.getPixelRatio();
            if (canvas.width !== Math.floor(w * ratio) || canvas.height !== Math.floor(h * ratio))
                renderer.setSize(w, h, false);
        };
        if (mobile) timer = setTimeout(apply, 180);
        else apply();
    }

    canvas.addEventListener('webglcontextlost', event => {
        event.preventDefault();
        lost = true;
        sync();
    });
    canvas.addEventListener('webglcontextrestored', () => {
        lost = false;
        sync();
    });
    window.addEventListener('resize', sync);
    window.addEventListener('pageshow', sync);
    window.addEventListener('orientationchange', sync);
    window.visualViewport?.addEventListener('resize', sync);
    document.addEventListener('visibilitychange', sync);
    new ResizeObserver(sync).observe(box);
    sync();
}
