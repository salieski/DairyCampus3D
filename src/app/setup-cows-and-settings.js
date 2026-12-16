import { createCows } from '../cows/cows.js';
import { createAmbienceControl } from '../ui/desktop-hud.js';
import { createSettingsScreen } from '../ui/settings-screen.js';
import { createEnvironmentMode } from '../core/environment-mode.js';

/** The campus herd, the ambience and settings screen, and the sky/light environment. */
export function setupCowsAndSettings(game) {
    const { bootstrap, campus, lights } = game;

    game.cows = createCows(campus, {
        camera: bootstrap.camera,
        canvas: bootstrap.renderer.domElement,
        canSelect: () => {
            const stage = game.arrival.introStage;
            if (game.driving?.active) return false;
            return stage === 'playing' || (!game.player.isGameMode && !stage.startsWith('arrival') && stage !== 'select');
        },
        getAvatar: () => (game.gates.inPlay() && !game.driving?.active ? game.player.avatarPos : null),
        getPeople: () => (game.player.isGameMode ? [game.player.avatarPos, ...game.campusNpcs.walkers()] : [])
    });

    game.audioControl = createAmbienceControl({});

    game.settingsScreen = createSettingsScreen({
        toggleFullscreen: game.hud.toggleFullscreen,
        ambience: game.audioControl.ambience,
        camera: game.thirdPerson,
        getAudio: () => game.feel.engine
    });
    document.getElementById('btnGameSettings').addEventListener('click', () => game.settingsScreen.show());

    game.environment = createEnvironmentMode({
        scene: bootstrap.scene,
        skyHorizonColor: bootstrap.skyHorizonColor,
        skyMesh: bootstrap.skyMesh,
        cloudsGroup: bootstrap.cloudsGroup,
        renderer: bootstrap.renderer,
        ambientLight: lights.ambientLight,
        sunLight: lights.sunLight,
        hemiLight: lights.hemiLight,
        campus
    });
}
