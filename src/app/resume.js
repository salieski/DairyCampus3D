import { mobile } from '../core/phone-view.js';

const key = 'dc_resume_v1';

// A checkpoint belongs to this tab. Never restore an animation, an input
// lock, or a seated player inside a vehicle which has since been parked.
export function setupResume(game) {
    if (!mobile) return;
    const { player, campus, freePlay } = game;
    function save() {
        if (!freePlay.active || !game.gates.inPlay() || !player.isGrounded ||
            game.driving.active || freePlay.busy || game.gates.overlayOpen() ||
            game.play.inputLocked || game.race?.active) return;
        const { x, y, z } = player.avatarPos;
        if (![x, y, z].every(Number.isFinite) || y < -3) return;
        try {
            sessionStorage.setItem(key, JSON.stringify({
                x, z, yaw: player.robloxAvatar.rotation.y, barn: campus.barnVariant,
                seen: freePlay.state().seen
            }));
        } catch { /* Storage can be disabled. */ }
    }
    setInterval(save, 1500);
    window.addEventListener('pagehide', save);
    document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
    game.bootstrap.renderer.domElement.addEventListener('webglcontextlost', save);
    try {
        const spot = JSON.parse(sessionStorage.getItem(key));
        if (spot && [spot.x, spot.z, spot.yaw].every(Number.isFinite) &&
            ['eva', 'praktijkstal'].includes(spot.barn) && Array.isArray(spot.seen)) return spot;
    } catch { /* Start normally if the checkpoint cannot be read. */ }
}
