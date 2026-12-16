import { createJobGuide } from '../ui/job-guide.js';
import { createMinigameHost } from '../minigames/host.js';
import { carouselGame } from '../minigames/carousel.js';
import { junoGame } from '../minigames/juno.js';
import { quizGame, memoryGame } from '../minigames/easy-games.js';
import { dataGame } from '../minigames/data-routing.js';
import { rationGame } from '../minigames/ration.js';
import { visitorGame, planningGame, measurementsGame } from '../minigames/workday.js';
import { createSunCounter } from '../ui/sun-counter.js';

export const MINIGAMES = [
    quizGame,
    memoryGame,
    planningGame,
    measurementsGame,
    dataGame,
    junoGame,
    carouselGame,
    rationGame,
    visitorGame
];

export function setupMinigames(game) {
    const { bootstrap, campus } = game;
    const minigames = createMinigameHost({
        games: MINIGAMES,
        camera: bootstrap.camera,
        controls: game.cameraControls.controls,
        scene: bootstrap.scene,
        world: { campus },
        onChange: ({ done, total }) => {
            game.sunCounter.set(done, total, true);
            game.hud.showToast(`Goed gedaan! ${done} van de ${total} spellen voltooid.`);
        },
        onResult: (win) => game.feel.onMinigameResult(win),
        onClose: () => game.keyboard.release()
    });
    game.minigames = minigames;
    game.sunCounter = createSunCounter();
    game.jobGuide = createJobGuide(game, game.sunCounter.el);
    game.sunCounter.set(minigames.progress().done, minigames.progress().total);
}
