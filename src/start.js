import { mobile, portrait, rotatePrompt } from './core/phone-view.js';

// Avoid allocating a portrait WebGL surface only to replace it during startup.
let loading = false;
function start() {
    rotatePrompt.hidden = !portrait();
    if (!rotatePrompt.hidden) return;
    if (!loading) {
        loading = true;
        import('./main.js').then(() => window.removeEventListener('resize', start));
    }
}
if (mobile) {
    window.addEventListener('resize', start);
    const lock = async () => {
        try {
            await screen.orientation?.lock?.('landscape');
        } catch {
            // Some browsers only allow locking after entering fullscreen.
        }
    };
    document.addEventListener('pointerdown', lock, { once: true });
    document.addEventListener('fullscreenchange', () => { if (document.fullscreenElement) lock(); });
}
start();
