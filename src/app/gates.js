import { dialogue } from '../ui/dialogue.js';

// Who may act right now. Every check the systems make about "is something else
// on screen" is built from the same few questions, so they cannot drift apart.
export function createGates(game) {
    /** A screen or scene that owns the controls: settings, the cow phone, a minigame, the lever. */
    const overlayOpen = () =>
        game.settingsScreen.isOpen() || game.cows.details.isOpen() || game.minigames.isOpen() || game.barnSwitch.isRunning();
    /** Walking around the campus as the player (not in the intro or the free camera). */
    const inPlay = () => game.player.isGameMode && game.arrival.introStage === 'playing';
    // The game never pauses for talking: conversations ('scene' locks) leave the player
    // free to walk and look; films, minigames and the credits do take the controls.
    const storyFreezes = () => game.play.lockReasons.some(reason => reason !== 'scene');

    return {
        overlayOpen,
        inPlay,
        storyFreezes,
        /** Talk to staff and take their minigames. */
        canInteract: () => !game.driving?.active && inPlay() && !overlayOpen() && !dialogue.isOpen() && !dialogue.isCoolingDown(),
        /** Hold B for the emote wheel. */
        canEmote: () => !game.driving?.active && inPlay() && !overlayOpen() && !dialogue.isOpen() && !storyFreezes(),
        /** Mouse look (pointer lock). */
        canLook: () =>
            !game.driving?.active && inPlay() &&
            !overlayOpen() &&
            !game.gamepad.controllerPaused &&
            !game.arrival.staffBook.state().open &&
            !storyFreezes() &&
            !game.emoteWheel.isOpen(),
        /** Esc opens the settings screen. */
        canOpenSettings: () => inPlay() && !game.play.inputLocked && !overlayOpen() && !dialogue.isOpen(),
        /** The player stands still (no walking) while one of these runs. */
        controllerPaused: () => game.gamepad.controllerPaused || overlayOpen() || storyFreezes()
    };
}
