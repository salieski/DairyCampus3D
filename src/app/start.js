import { setupResume } from './resume.js';
/**
 * Starts the game the way the URL asks:
 * - `?view=game` / `?view=campus` (or `#game`): skip the intro.
 * - `?tour=1`: the camera tour for a highlight video (tour/cinematic-tour.js); it starts in the game.
 * - otherwise the landing intro.
 * Then the frame loop, plus `?profile=1` (performance panel) and `?stats=1` (stats.js).
 */
export function startGame(game) {
    const { bootstrap, campus, arrival, cameraControls, gameLoop } = game;
    const urlParams = new URLSearchParams(window.location.search);
    const tour = urlParams.has('tour');
    const view = urlParams.get('view') || window.location.hash.slice(1);
    const resume = !tour && (!view || view === 'game') ? setupResume(game) : null;
    const vParam = tour || resume ? 'game' : view;
    if (vParam === 'game' || vParam === 'campus') {
        arrival.introStage = 'playing';
        arrival.cameraLocked = false;
        cameraControls.controls.enabled = true;
        document.getElementById('landing-overlay').style.display = 'none';
        arrival.landingIntro.finish();
        if (vParam === 'game') game.viewMode.setGameMode(true, { skipIntro: true });
        game.setView(vParam);
        if (vParam === 'game') campus.ready?.then(async () => {
            if (resume && campus.barnVariant !== resume.barn) {
                try {
                    await campus.ensureBarnVariant(resume.barn);
                    campus.setBarnVariant(resume.barn);
                } catch {
                    return game.freePlay.begin();
                }
            }
            game.freePlay.begin({ resume });
        }).catch(console.error);
        if (urlParams.has('tour'))
            Promise.all([import('../tour/cinematic-tour.js'), campus.ready]).then(([{ createCinematicTour }]) => {
                game.tour = createCinematicTour({
                    campus,
                    npcs: game.campusNpcs,
                    player: game.player,
                    play: game.play,
                    barnSwitch: game.barnSwitch,
                    camera: bootstrap.camera,
                    controls: cameraControls.controls
                });
            });
    } else {
        arrival.initLandingExperience();
    }

    gameLoop.animate();
    if (urlParams.has('profile'))
        import('../core/performance-panel.js').then(({ createPerformancePanel }) => {
            gameLoop.setProfiler(createPerformancePanel(bootstrap.renderer, game.inkPass, () => campus.loaded));
        });
    // ?stats=1: FPS, ms per frame and memory (stats.js); click the panel to switch.
    if (urlParams.has('stats'))
        import('stats.js').then(({ default: Stats }) => {
            const stats = new Stats();
            stats.dom.style.cssText += ';left:auto;right:0;z-index:10000';
            document.body.appendChild(stats.dom);
            gameLoop.setStats(stats);
        });
    Object.assign(window, { toggleFullscreen: game.hud.toggleFullscreen, setView: game.setView });
}
