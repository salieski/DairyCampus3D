// Music mood for the current moment, picked from what is going on.

/** Which music mood fits this moment. Pure, so it is testable. */
export function pickMood({ playing, switching, evaPhase, taming, minigame, inside }) {
    if (!playing) return 'calm';
    // The barn being pulled down and rebuilt at the lever.
    if (switching) return evaPhase === 'boom' ? 'chaos' : 'wonder';
    if (taming) return 'chaos';
    if (minigame) return 'task';
    return inside ? 'inside' : 'calm';
}
