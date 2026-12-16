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
    const vParam = urlParams.has('tour') ? 'game' : urlParams.get('view') || (window.location.hash ? window.location.hash.replace('#', '') : null);
    if (vParam === 'game' || vParam === 'campus') {
        arrival.introStage = 'playing';
        arrival.cameraLocked = false;
        cameraControls.controls.enabled = true;
        document.getElementById('landing-overlay').style.display = 'none';
        arrival.landingIntro.finish();
        if (vParam === 'game') game.viewMode.setGameMode(true, { skipIntro: true });
        game.setView(vParam);
        if (vParam === 'game') campus.ready?.then(() => game.freePlay.begin()).catch(() => {});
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
