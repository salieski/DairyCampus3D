// Builds the game. Each setup step adds its systems to `game`, the one shared
// context; systems reach each other through it, at call time, so a step may
// refer to something a later step creates. The order of the steps is the order
// the systems are created in, which is also the order their input listeners run.
import { createGates } from './app/gates.js';
import { setupCore } from './app/setup-core.js';
import { setupCampus } from './app/setup-campus.js';
import { setupMinigames } from './app/setup-minigames.js';
import { setupNpcs } from './app/setup-npcs.js';
import { setupCowsAndSettings } from './app/setup-cows-and-settings.js';
import { setupPlayer } from './app/setup-player.js';
import { setupStory } from './app/setup-story.js';
import { setupLoop } from './app/setup-loop.js';
import { setupLook } from './app/setup-look.js';
import { installDebugHooks } from './app/debug-hooks.js';
import { startGame } from './app/start.js';

const game = {};
game.gates = createGates(game);
/** Ground height under (x, z): the campus surface, 0 before it has loaded. */
game.groundHeight = (x, z) => (game.campus.groundHeight ? game.campus.groundHeight(x, z) : 0);
/** Turn the player to face a point (someone they talk to). */
game.faceTowards = at => {
    const { robloxAvatar, avatarPos } = game.player;
    robloxAvatar.rotation.y = Math.atan2(at.x - avatarPos.x, at.z - avatarPos.z);
};

setupCore(game);
setupCampus(game);
setupMinigames(game);
setupNpcs(game);
setupCowsAndSettings(game);
setupPlayer(game);
setupStory(game);
setupLoop(game);
setupLook(game);
installDebugHooks(game);
startGame(game);
