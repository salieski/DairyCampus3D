import { createScene, createSceneLights } from '../core/scene.js';
import { createCameraControls } from '../core/camera-controls.js';
import { createThirdPersonCamera } from '../player/third-person-camera.js';
import { createDesktopHud } from '../ui/desktop-hud.js';
import { createKeyboardInput } from '../input/keyboard-input.js';
import { createPlayState } from '../story/play-state.js';
import { dialogue } from '../ui/dialogue.js';
import { forward } from './forward.js';

/** Renderer, scene, lights, the orbit and follow cameras, the HUD and the keyboard. */
export function setupCore(game) {
    const bootstrap = createScene({});
    game.bootstrap = bootstrap;

    // Free play: every place, machine and minigame is open from the start; nothing is saved.
    game.play = createPlayState();
    dialogue.attach({ camera: bootstrap.camera, isMuted: () => !!game.audioControl?.ambience?.muted });

    const cameraControls = createCameraControls({ camera: bootstrap.camera, renderer: bootstrap.renderer });
    game.cameraControls = cameraControls;

    const visibleInScene = obj => {
        for (let p = obj; p; p = p.parent) if (!p.visible) return false;
        return true;
    };
    game.thirdPerson = createThirdPersonCamera({
        camera: bootstrap.camera,
        controls: cameraControls.controls,
        indoors: p => !!game.campus.barnAt?.(p.x, p.z),
        getCollidables: () => (game.campus.cameraCollidables || []).filter(visibleInScene),
        getOwnLabel: () => game.player?.nameSprite
    });

    game.hud = createDesktopHud();

    game.keyboard = createKeyboardInput({
        getArrival: () => game.arrival,
        state: forward({ isTransitioning: cameraControls })
    });

    game.lights = createSceneLights({ scene: bootstrap.scene });
}
