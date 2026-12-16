import { interactClaim } from '../input/interact-claim.js';
import { followSunShadow } from './scene.js';
import { updateCameraDepth } from './camera-controls.js';
import { THREE } from '../lib/three.js';
import { gaze } from '../story/gaze.js';
import { paintPainterly } from '../render/painterly-shader.js';
import { dialogue } from '../ui/dialogue.js';
import { HERO } from '../data/staff-characters.js';

export function createGameLoop({
    driving, machineDetail,
    paused = () => false,
    resolution = null,
    inkPass,
    sunLight,
    scene,
    skyMesh,
    cloudsGroup,
    cloudDrift,
    camera,
    renderer,
    campusArt,
    controls,
    targetCamPos,
    targetLookAt,
    keyState,
    campus,
    cows,
    barnSwitch,
    grassField,
    water,
    campusNpcs,
    ambience,
    ambienceBtn,
    avatarPos,
    robloxAvatar,
    localCharacterRig,
    resolveCameraCollision,
    updateController,
    updateCinematicTween,
    landingIntro,
    updateLandingCamera,
    staffBook,
    updateReceptionArrival,
    updateRobloxGameMode,
    settlePlayer,
    thirdPerson,
    getControllerInput = () => null,
    takeTouchInteract = () => false,
    freePlay = null,
    feel = null,
    barnLife = null,
    getTour = () => null,
    hideAvatar = () => false,
    // A full-screen menu over the campus (the character carousel): it updates, unseen and undrawn.
    isCovered = () => false,
    race = null,
    state
} = {}) {
    let lastAnimateTime = performance.now() * 0.001;
    let painterlySweepAt = 0;
    let lastBarnSwitchE = false;
    let worldTime = 0;
    let shadowAt = 0;
    const shadowFocus = new THREE.Vector3(Infinity,0,0);
    const isabelLook = { yaw: 0, pitch: 0 };
    const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
    /**
     * In a conversation Isabel looks at whoever is talking, or, when she talks, at the
     * one she answers (story/gaze.js); standing still or walking alike.
     */
    function updateIsabelGaze(dt) {
        let at = gaze.targetFor('isabel');
        let atHead = false;
        if (!at && dialogue.isOpen() && dialogue.state?.()?.speaker !== HERO.name && typeof dialogue.anchor === 'function') {
            at = dialogue.anchor();
            atHead = true;
        }
        let yaw = 0, pitch = 0;
        if (at) {
            const dx = at.x - avatarPos.x, dz = at.z - avatarPos.z;
            yaw = Math.max(-1, Math.min(1, wrap(Math.atan2(dx, dz) - robloxAvatar.rotation.y)));
            const rise = atHead ? at.y - avatarPos.y - 1.5 : (at.y || 0) - avatarPos.y;
            pitch = Math.max(-0.3, Math.min(0.3, -Math.atan2(rise, Math.max(0.6, Math.hypot(dx, dz)))));
        }
        const k = 1 - Math.exp(-6 * dt);
        isabelLook.yaw += (yaw - isabelLook.yaw) * k;
        isabelLook.pitch += (pitch - isabelLook.pitch) * k;
        if (localCharacterRig) {
            localCharacterRig.gazeLook = Math.abs(isabelLook.yaw) + Math.abs(isabelLook.pitch) > 0.01 ? isabelLook : null;
            localCharacterRig.listening = dialogue.isOpen() && dialogue.speaker !== HERO.name;
            localCharacterRig.talking = dialogue.isOpen() && dialogue.speaker === HERO.name && dialogue.speaking;
        }
    }
    /** While the controls are paused Isabel keeps breathing and looks at whoever is talking. */
    function idleIsabel(dt) {
        settlePlayer?.(dt);
        localCharacterRig?.update(dt, { moving: false, grounded: true, look: isabelLook, rest: true });
    }
    const grassTramplers = [];
    let stats = null; // stats.js panel (?stats=1): times each frame
    let profiler = null;
    function animate(forcedDt, options) {
        if (typeof forcedDt !== 'number' || forcedDt > 1) {
            requestAnimationFrame(animate);
            if (paused()) {
                lastAnimateTime = performance.now() * 0.001;
                return;
            }
            if (!profiler?.manualQuality) resolution?.frame(performance.now());
        }
        stats?.begin();
        profiler?.begin();
        try {
            frame(forcedDt, options);
        } finally {
            profiler?.end();
            stats?.end();
        }
    }
    function frame(forcedDt, { render = true } = {}) {

        const currentTime = performance.now() * 0.001;
        const dt =
            typeof forcedDt === 'number' && forcedDt <= 1
                ? forcedDt
                : Math.min(0.08, Math.max(0.001, currentTime - lastAnimateTime));
        lastAnimateTime = currentTime;

        // The cow race runs its own world; the campus waits until it is over.
        if (race?.racing) {
            updateController(performance.now());
            race.update(dt);
            if (render) race.render();
            return;
        }

        interactClaim.beginFrame();
        worldTime += dt;
        if (grassField) {
            grassTramplers.length = 0;
            if (state.isGameMode) grassTramplers.push(avatarPos);
            grassField.update(worldTime, camera, grassTramplers);
        }
        water?.update(worldTime);
        barnLife?.update(dt);
        campusNpcs?.update(dt, avatarPos);
        dialogue.update(dt);
        freePlay?.update(dt);

        if (currentTime > painterlySweepAt) {
            painterlySweepAt = currentTime + 1.5;
            paintPainterly(scene, THREE);
        }

        if (skyMesh) skyMesh.position.copy(camera.position);

        if (state.isGameMode && cloudsGroup && cloudsGroup.visible) {
            cloudDrift(dt);
        }

        updateCinematicTween(dt);
        updateReceptionArrival(dt);
        staffBook.update(dt, avatarPos, state.isGameMode);
        cows.update(dt);
        updateController(performance.now());

        // A story cinematic owns the camera: no leftover view transition may pull at it.
        if (state.isTransitioning && freePlay?.cinematicCamera) state.isTransitioning = false;
        if (state.isTransitioning && !state.cinematicTween) {
            camera.position.lerp(targetCamPos, 0.08);
            controls.target.lerp(targetLookAt, 0.08);
            if (camera.position.distanceTo(targetCamPos) < 0.05 && controls.target.distanceTo(targetLookAt) < 0.05) {
                camera.position.copy(targetCamPos);
                controls.target.copy(targetLookAt);
                state.isTransitioning = false;
            }
        }
        if (!state.isGameMode) thirdPerson?.release();
        const riding = driving?.update(dt);
        if (riding) {
            lastBarnSwitchE = !!keyState.KeyE;
        } else if (state.isGameMode) {
            updateIsabelGaze(dt);
            if (!state.controllerPaused) updateRobloxGameMode(dt);
            else {
                idleIsabel(dt);
                if (thirdPerson?.inConversation && !barnSwitch?.isRunning()) thirdPerson.frameConversation(dt, avatarPos);
            }
            if (barnSwitch && state.introStage === 'playing' && !staffBook.state().open) {
                const ePressed =
                    !dialogue.isOpen() &&
                    ((!!keyState['KeyE'] && !lastBarnSwitchE) || !!getControllerInput()?.interact || takeTouchInteract());
                barnSwitch.update(dt, avatarPos, ePressed, document.getElementById('barn-switch-prompt'));
            }
            lastBarnSwitchE = !!keyState['KeyE'];
        } else if (state.introStage === 'landing' && !state.cinematicTween) {
            updateLandingCamera(dt);
        } else if (landingIntro.phase === 'leaving') {
            landingIntro.update(dt);
        } else if (state.introStage === 'select') {
            localCharacterRig.update(dt);
        }

        if (campus.update) {
            campus.update(
                dt,
                avatarPos,
                state.isGameMode || state.introStage === 'arrival',
                []
            );
        }
        ambienceBtn.style.display = 'none';
        if (state.isGameMode) {
            const barn = campus.barnAt ? campus.barnAt(avatarPos.x, avatarPos.z) : null;
            let cowsNear = 0;
            if (cows) {
                for (const t of cows.all()) {
                    if (Math.hypot(t.x - avatarPos.x, t.z - avatarPos.z) < 30) cowsNear++;
                }
            }
            ambience.update(dt, { inside: !!barn, barn: barn?.id || null, cowsNear });
        }
        if (state.introStage.startsWith('arrival'))
            document.getElementById('campus-door-action').style.display = 'none';
        const tour = getTour();
        tour?.update(dt);
        const storyCamera = riding || !!freePlay?.cinematicCamera || !!tour?.active;
        if (!thirdPerson?.active && !storyCamera) controls.update();
        if (state.isGameMode) {
            if ((!barnSwitch || !barnSwitch.isRunning()) && !thirdPerson?.active && !storyCamera) resolveCameraCollision();
            // Hidden with the camera inside him, or while a minigame screen fills the view.
            robloxAvatar.visible = camera.position.distanceTo(controls.target) > 0.6 && !hideAvatar();
        }
        if (sunLight) {
            const focus = tour?.active ? tour.focus : state.isGameMode ? avatarPos : controls.target;
            // Reuse the 2048px map between updates. Move its camera only
            // when rendering the map, so cached shadows stay anchored.
            const shadow = sunLight.shadow;
            shadow.autoUpdate = false;
            if (worldTime >= shadowAt || shadowFocus.distanceToSquared(focus) > .16) {
                shadowAt = worldTime + 1/30 - .001;
                shadowFocus.copy(focus);
                followSunShadow(sunLight, focus);
                shadow.needsUpdate = true;
            }
        }
        campusArt.update(
            currentTime,
            campus,
            [robloxAvatar],
            cloudsGroup
        );
        updateCameraDepth(camera);
        feel?.update(dt);
        if (!render || isCovered()) return;
        feel?.beforeRender();
        machineDetail?.(camera.position);
        campus.barnInteriors?.updateDetail(camera.position);
        if (inkPass) inkPass.render(scene, camera);
        else renderer.render(scene, camera);
        feel?.afterRender();
        if (landingIntro.phase !== 'done') landingIntro.renderOverlay(renderer);
    }
    return {
        animate,
        setStats: s => (stats = s),
        setProfiler: p => (profiler = p)
    };
}
