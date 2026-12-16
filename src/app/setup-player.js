import { createPlayer } from '../player/player.js';
import { createPlayerCollision } from '../physics/player-collision.js';
import { createGamepadInput, bindGamepadEvents } from '../input/gamepad-input.js';
import { bindTouchControls } from '../input/touch-controls.js';
import { createProfile } from '../player/profile.js';
import { createProfileMenu } from '../intro/profile-menu.js';
import { createViewMode } from '../core/view-mode.js';
import { createReceptionArrival } from '../intro/reception-arrival.js';
import { createPlayerMovement } from '../player/player-movement.js';
import { dialogue } from '../ui/dialogue.js';
import { forward, shared } from './forward.js';

/**
 * The player: avatar, collision, gamepad and touch, profile and name tag,
 * the view modes, the intro and reception arrival, and walking.
 */
export function setupPlayer(game) {
    const { bootstrap, campus, cameraControls, keyboard, hud } = game;

    const player = createPlayer({ scene: bootstrap.scene });
    game.player = player;

    const playerCollision = createPlayerCollision({
        camera: bootstrap.camera,
        controls: cameraControls.controls,
        campus,
        avatarPos: player.avatarPos,
        avatarVelocity: player.avatarVelocity,
        state: forward({ isGrounded: player })
    });
    game.playerCollision = playerCollision;

    const gamepadHud = bindGamepadEvents({
        showToast: hud.showToast,
        state: forward({ activeGamepadIndex: player, lastConnectedGamepadId: player })
    });

    const gamepad = createGamepadInput({
        keyState: keyboard.keyState,
        campus,
        updateGamepadHUD: gamepadHud.updateGamepadHUD,
        getArrival: () => game.arrival,
        settings: game.settingsScreen,
        cowPhone: game.cows.details,
        dialogue,
        storyControl: {
            get locked() {
                return game.gates.storyFreezes();
            },
            /** Riding Juno: the ride reads the sticks, ○ gets off. */
            get riding() {
                return !!game.freePlay?.taming;
            },
            controller: gp => game.storyControl(gp)
        },
        race: {
            get active() {
                return !!game.race?.active;
            },
            controller: gp => game.race?.controller(gp) || null
        },
        cards: {
            get open() {
                return !!game.storyUi?.cardOpen;
            },
            close: () => game.storyUi?.closeCard()
        },
        minigames: { isOpen: () => !!game.minigames?.isOpen() },
        emotes: { controller: gp => !!game.emoteWheel?.controller(gp) },
        state: {
            get inputFocused() {
                return keyboard.inputFocused;
            },
            /** The lever scene or a minigame owns the buttons: no phone or action meanwhile. */
            get worldBusy() {
                return game.driving?.active || game.barnSwitch.isRunning() || game.minigames.isOpen();
            },
            get isGameMode() {
                return player.isGameMode;
            }
        }
    });
    game.gamepad = gamepad;

    game.touch = bindTouchControls({
        touchInput: player.touchInput,
        thirdPerson: game.thirdPerson,
        getHeading: () => player.robloxAvatar.rotation.y,
    });

    const profile = createProfile();
    game.profile = profile;

    const profileMenu = createProfileMenu({
        drawNameTagLabel: player.drawNameTagLabel,
        robloxAvatar: player.robloxAvatar,
        nameCanvas: player.nameCanvas,
        nctx: player.nctx,
        nameTexture: player.nameTexture,
        state: forward({ localPlayerName: profile, localPlayerGender: profile })
    });

    const viewMode = createViewMode({
        controls: cameraControls.controls,
        animateCameraTo: cameraControls.animateCameraTo,
        showToast: hud.showToast,
        campus,
        updateEnvironment: game.environment.updateEnvironment,
        avatarPos: player.avatarPos,
        robloxAvatar: player.robloxAvatar,
        avatarShadow: player.avatarShadow,
        getGroundHeightAt: playerCollision.getGroundHeightAt,
        getArrival: () => game.arrival,
        state: shared(
            { isGameMode: player, avatarPosInitialized: player },
            { localStaffId: player, localPlayerName: profile }
        )
    });
    game.viewMode = viewMode;

    /** The two ways in: playing ('game'), or the campus from above behind the menus ('campus'). */
    game.setView = mode => {
        if (mode === 'game') return viewMode.setGameMode(true);
        viewMode.setGameMode(false);
        game.environment.updateEnvironment();
        cameraControls.controls.maxDistance = 1000;
        bootstrap.cloudsGroup.visible = false;
        cameraControls.animateCameraTo({ x: 180, y: 180, z: 200 }, { x: -20, y: 0, z: -45 });
    };

    game.arrival = createReceptionArrival({
        thirdPerson: game.thirdPerson,
        scene: bootstrap.scene,
        camera: bootstrap.camera,
        renderer: bootstrap.renderer,
        controls: cameraControls.controls,
        showToast: hud.showToast,
        keyState: keyboard.keyState,
        setView: mode => game.setView(mode),
        campus,
        updateEnvironment: game.environment.updateEnvironment,
        avatarPos: player.avatarPos,
        robloxAvatar: player.robloxAvatar,
        leftArmGroup: player.leftArmGroup,
        rightArmGroup: player.rightArmGroup,
        leftLegGroup: player.leftLegGroup,
        rightLegGroup: player.rightLegGroup,
        nameSprite: player.nameSprite,
        avatarShadow: player.avatarShadow,
        localCharacterRig: player.localCharacterRig,
        getGroundHeightAt: playerCollision.getGroundHeightAt,
        nameModal: profileMenu.nameModal,
        setLocalNameTag: profileMenu.setLocalNameTag,
        setGameMode: viewMode.setGameMode,
        openSettings: () => game.settingsScreen.show(),
        isSettingsOpen: () => game.settingsScreen.isOpen(),
        onPlaying: opts => game.freePlay.begin(opts),
        canUseStaffBook: () => !game.driving?.active,
        state: forward({
            isTransitioning: cameraControls,
            isGameMode: player,
            avatarPosInitialized: player,
            localStaffId: player,
            localPlayerName: profile,
            localPlayerGender: profile
        })
    });

    game.playerMovement = createPlayerMovement({
        camera: bootstrap.camera,
        controls: cameraControls.controls,
        keyState: keyboard.keyState,
        avatarPos: player.avatarPos,
        avatarVelocity: player.avatarVelocity,
        touchInput: player.touchInput,
        robloxAvatar: player.robloxAvatar,
        torsoMesh: player.torsoMesh,
        leftArmGroup: player.leftArmGroup,
        rightArmGroup: player.rightArmGroup,
        leftLegGroup: player.leftLegGroup,
        rightLegGroup: player.rightLegGroup,
        avatarShadow: player.avatarShadow,
        localCharacterRig: player.localCharacterRig,
        moveAvatar: playerCollision.moveAvatar,
        GRAVITY: playerCollision.GRAVITY,
        getSurfaceHeightAt: playerCollision.getSurfaceHeightAt,
        shadowHeightAt: playerCollision.shadowHeightAt,
        updateGamepadHUD: gamepadHud.updateGamepadHUD,
        thirdPerson: game.thirdPerson,
        isCameraBusy: () => game.barnSwitch.isRunning() || !!game.arrival.cinematicTween || game.arrival.introStage !== 'playing',
        state: shared(
            {
                isTransitioning: cameraControls,
                isGrounded: player,
                avatarWalkCycle: player,
                avatarIsWalking: player,
                avatarIsSprinting: player
            },
            { lastConnectedGamepadId: player, controllerInput: gamepad }
        )
    });
}
