// `?mute` in the URL silences every sound for this page load without touching
// the saved preference (for testing late at night, or in automated captures).
export const FORCE_MUTE = typeof location !== 'undefined' && /[?&]mute(=|&|$)/.test(location.search);

/** True when the player turned sound off in the settings, or the page is force-muted. */
export function soundOff() {
    if (FORCE_MUTE) return true;
    try {
        return localStorage.getItem('dc-ambience') === 'off';
    } catch {
        return false;
    }
}
