import { createDriving } from '../player/driving.js';
import { createGameLoop } from '../core/game-loop.js';
import { createAdaptiveResolution } from '../core/adaptive-resolution.js';
import { PHONE } from '../core/scene.js';
import { createInkPass } from '../render/ink-pass.js';
import { shared } from './forward.js';

/** The ink post pass and the frame loop that drives every system. */
export function setupLoop(game) {
    const { bootstrap, cameraControls, player, arrival, playerMovement, freePlay } = game;

    game.inkPass = createInkPass(bootstrap.renderer, { antialias: PHONE });
    const loopState = shared(
        { isTransitioning: cameraControls },
        { isGameMode: player, introStage: arrival, cameraLocked: arrival, cinematicTween: arrival }
    );
    Object.defineProperty(loopState, 'controllerPaused', { get: game.gates.controllerPaused, enumerable: true });

    game.driving = createDriving(game);
    game.gameLoop = createGameLoop({
        driving: game.driving,
        paused: () => game.viewportPaused,
        machineDetail: game.storyWorld.updateDetail,
        // Fewer pixels when frames are slow (retina screens render at up to 2x).
        resolution: createAdaptiveResolution(bootstrap.renderer, { min: PHONE ? Math.min(1.25, bootstrap.renderer.getPixelRatio()) : 1 }),
        inkPass: game.inkPass,
        sunLight: game.lights.sunLight,
        scene: bootstrap.scene,
        skyMesh: bootstrap.skyMesh,
        cloudsGroup: bootstrap.cloudsGroup,
        cloudDrift: bootstrap.cloudDrift,
        camera: bootstrap.camera,
        renderer: bootstrap.renderer,
        campusArt: bootstrap.campusArt,
        controls: cameraControls.controls,
        targetCamPos: cameraControls.targetCamPos,
        targetLookAt: cameraControls.targetLookAt,
        keyState: game.keyboard.keyState,
        campus: game.campus,
        cows: game.cows,
        barnSwitch: game.barnSwitch,
        grassField: game.grassField,
        water: game.water,
        campusNpcs: game.campusNpcs,
        ambience: game.audioControl.ambience,
        ambienceBtn: game.audioControl.ambienceBtn,
        avatarPos: player.avatarPos,
        robloxAvatar: player.robloxAvatar,
        localCharacterRig: player.localCharacterRig,
        resolveCameraCollision: game.playerCollision.resolveCameraCollision,
        updateController: game.gamepad.updateController,
        updateCinematicTween: arrival.updateCinematicTween,
        landingIntro: arrival.landingIntro,
        updateLandingCamera: arrival.updateLandingCamera,
        staffBook: arrival.staffBook,
        updateReceptionArrival: arrival.updateReceptionArrival,
        updateRobloxGameMode: playerMovement.updateRobloxGameMode,
        settlePlayer: dt => playerMovement.settle(dt),
        thirdPerson: game.thirdPerson,
        getControllerInput: () => game.gamepad.controllerInput,
        takeTouchInteract: () => game.touch.takeInteract(),
        freePlay: {
            update: dt => { freePlay.update(dt); game.jobGuide.update(); },
            get cinematicCamera() {
                return freePlay.cinematicCamera;
            },
        },
        feel: game.feel,
        barnLife: game.barnLife,
        race: game.race,
        getTour: () => game.tour,
        hideAvatar: () => game.minigames.isOpen() || game.thirdPerson.atHatch,
        state: loopState
    });
}
