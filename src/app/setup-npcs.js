import { THREE } from '../lib/three.js';
import { createCampusNpcs } from '../npcs/campus-npcs.js';
import { createNavigator } from '../npcs/npc-navigation.js';
import { roleIn } from '../data/campus-npcs.js';
import { createInteractKey } from '../minigames/host.js';
import { SPOTS } from '../story/places.js';
import { dialogue } from '../ui/dialogue.js';
import { inputHints } from '../input/input-hints.js';
import { MINIGAMES } from './setup-minigames.js';

const UP = new THREE.Vector3(0, 1, 0);
const standingAt = (game, x, z, yaw) => ({
    position: new THREE.Vector3(x, game.groundHeight(x, z), z),
    quaternion: new THREE.Quaternion().setFromAxisAngle(UP, yaw)
});

/** The staff on the campus: their spots and routes, the conversation camera, Esc for settings, the lever. */
export function setupNpcs(game) {
    const { campus } = game;

    // A conversation frames the two speakers; the camera returns shortly after it ends.
    let conversationEnd = null;
    dialogue.on((type,_,talk) => {
        if (type === 'open') {
            game.mouseLook.release();
            clearTimeout(conversationEnd);
            const anchor = dialogue.anchor;
            if (anchor && game.player.isGameMode) game.thirdPerson.converse(target => target.copy(anchor()),talk.hatch);
        } else if (type === 'close') {
            game.keyboard.release();
            clearTimeout(conversationEnd);
            conversationEnd = setTimeout(() => {
                game.thirdPerson.endConversation();
            }, 100);
        }
    });

    function npcSpot(id, variant = campus.barnVariant) {
        const role = roleIn(id, variant);
        if (!role) return campus.placement('Place_NPC_' + id);
        const [x, z, yaw] = role.spot;
        return standingAt(game, x, z, yaw);
    }
    // Routes for people on foot (round the buildings, through the doors), one grid per barn variant.
    const npcNavigators = {};
    const npcNavigator = () =>
        (npcNavigators[campus.barnVariant || 'none'] ||= createNavigator({
            blocked: (x, z) => !!campus.navBlocked?.(x, z),
            // Through a building only when there is no reasonable way round it.
            cost: (x, z) => (campus.barnAt?.(x, z) ? 3 : 1)
        }));
    const navigate = (x0, z0, x1, z1) =>
        campus.loaded ? npcNavigator().findPath(x0, z0, x1, z1) : Promise.resolve(null);

    // The grid assumes open doors. A path grazing the edge of the angled
    // vestibule can still catch a folded leaf. Guide visitors down its centre.
    const lobby = campus.layout.doors.find(d => d.id === 'reception-lobby');
    game.walkingRoute = async (x0, z0, x1, z1) => {
        const path = await navigate(x0, z0, x1, z1);
        if (!path || !lobby) return path;
        const { center: [x, z], normal: [nx, nz] } = lobby;
        return path.map(([px, pz], i) => {
            const depth = (px - x) * nx + (pz - z) * nz;
            const lateral = (px - x) * nz - (pz - z) * nx;
            if (!i || i === path.length - 1 || depth < -1 || depth > 3 || Math.abs(lateral) > 1.15)
                return [px, pz];
            return [x + nx * depth, z + nz * depth];
        });
    };
    game.campusNpcs = createCampusNpcs({
        camera: game.bootstrap.camera,
        prefersWorld: cost => game.freePlay?.prefersWorld(cost),
        movePlayer: (dx, dz) => game.playerCollision.moveAvatar(dx, dz),
        playerId: () => game.player?.localCharacterRig?.model?.userData.staffId,
        navigate,
        openDoorsNear: (x, z, r) => campus.openDoorsNear?.(x, z, r),
        scene: game.bootstrap.scene,
        groundHeight: game.groundHeight,
        groundReady: campus.ready || Promise.resolve(),
        spotFor: npcSpot,
        minigames: game.minigames,
        interactKey: createInteractKey(),
        canInteract: id => game.gates.canInteract() && !game.play.inputLocked &&
            !(id === 'anna-klaver' && game.freePlay?.kitchenActive),
        gameTitle: id => MINIGAMES.find(g => g.id === id)?.title || '',
        keyLabel: () => (document.documentElement.dataset.input === 'gamepad' ? (inputHints.padStyle === 'playstation' ? '□' : 'X') : 'E'),
        onTalk: at => game.faceTowards(at),
        variant: () => campus.barnVariant,

        // Both in the same building (or both outside).
        sameRoom: (a, b) => (campus.barnAt?.(a.x, a.z)?.id || null) === (campus.barnAt?.(b.x, b.z)?.id || null) && campus.visibleFrom(b, a)
    });

    window.addEventListener('keydown', e => {
        // Esc, and H for the controls: the pause screen lists them.
        if ((e.key === 'Escape' || (e.code === 'KeyH' && !e.repeat)) && game.gates.canOpenSettings()) game.settingsScreen.show();
    });

    // Martin's lever stands just outside the praktijkstal, clear of both barn variants.
    campus.ready
        ?.then(() => {
            const { x, z, yaw } = SPOTS.lever;
            game.barnSwitch.place(standingAt(game, x, z, yaw));
        })
        .catch(() => {});
}
