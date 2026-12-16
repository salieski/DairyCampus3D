import { bindMouseLook } from '../input/mouse-look.js';
import { createEmoteWheel } from '../ui/emote-wheel.js';

/** Mouse look (pointer lock), the emote wheel, and keeping the view sized to the window. */
export function setupLook(game) {
    const { bootstrap, player, gates } = game;

    const lookHint = document.getElementById('look-hint');
    const mouseLook = bindMouseLook({
        canvas: bootstrap.renderer.domElement,
        camera3p: game.thirdPerson,
        canLook: gates.canLook
    });
    game.mouseLook = mouseLook;
    // Hold B: the emote wheel (dances, a bow, a wave… whatever the character's model has).
    game.emoteWheel = createEmoteWheel({
        getEmotes: () => player.localCharacterRig.model?.userData.emotes || [],
        onEmote: id => player.localCharacterRig.model?.userData.emote?.(id),
        canOpen: gates.canEmote,
        onOpen: () => mouseLook.release()
    });
    setInterval(() => {
        const allowed = gates.canLook();
        if (mouseLook.locked && !allowed) mouseLook.release();
        lookHint.hidden = !allowed || mouseLook.locked;
    }, 200);

    window.addEventListener('resize', () => {
        bootstrap.camera.aspect = window.innerWidth / window.innerHeight;
        bootstrap.camera.updateProjectionMatrix();
        bootstrap.renderer.setSize(window.innerWidth, window.innerHeight);
    });
}
