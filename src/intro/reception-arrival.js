import { THREE } from '../lib/three.js';
import { DairyCampus } from '../world/dairy-campus.js';
import { NAME_KEY, GENDER_KEY } from '../player/profile.js';

import { createStaffBook } from '../ui/staff-book.js';
import { createLandingIntro } from './landing-intro.js';
import { SPOTS } from '../story/places.js';
import { staffById, HERO } from '../data/staff-characters.js';

export function createReceptionArrival({
    scene,
    camera,
    renderer,
    thirdPerson,
    controls,
    showToast,
    keyState,
    setView,
    campus,
    updateEnvironment,
    avatarPos,
    robloxAvatar,
    leftArmGroup,
    rightArmGroup,
    leftLegGroup,
    rightLegGroup,
    nameSprite,
    avatarShadow,
    localCharacterRig,
    getGroundHeightAt,
    nameModal,
    setLocalNameTag,
    setGameMode,
    openSettings,
    isSettingsOpen,
    onPlaying = null,
    onPan,
    canUseStaffBook = () => true,
    state
} = {}) {
    let introStage = 'landing';
    let cameraLocked = true;
    let cinematicTween = null;
    controls.enabled = false;

    function easeInOutCubic(t) {
        return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    }

    function startCinematicFlight(toPos, toLook, duration, arcHeight, onDone) {
        cinematicTween = {
            elapsedMs: 0,
            duration,
            arcHeight,
            fromPos: camera.position.clone(),
            fromLook: controls.target.clone(),
            toPos: toPos.clone(),
            toLook: toLook.clone(),
            onDone
        };
        state.isTransitioning = false;
    }

    function updateCinematicTween(dt) {
        if (!cinematicTween) return;
        const tw = cinematicTween;
        tw.elapsedMs += dt * 1000;
        const t = Math.min(1, tw.elapsedMs / tw.duration);
        const e = easeInOutCubic(t);
        camera.position.lerpVectors(tw.fromPos, tw.toPos, e);
        camera.position.y += Math.sin(e * Math.PI) * tw.arcHeight;
        controls.target.lerpVectors(tw.fromLook, tw.toLook, e);
        if (t >= 1) {
            camera.position.copy(tw.toPos);
            controls.target.copy(tw.toLook);
            cinematicTween = null;
            if (tw.onDone) tw.onDone();
        }
    }

    const landingOverlay = document.getElementById('landing-overlay');
    const landingIntro = createLandingIntro({
        scene,
        camera,
        campus,
        overlay: landingOverlay,
        onChoose: (profile, pos, yaw) => chooseAtEntrance(profile, pos, yaw)
    });

    function arriveAtEntrance() {
        if (introStage !== 'landing') return;
        introStage = 'entering';
        sessionStorage.setItem('dc_staff_selection_complete_v3', '1');

        landingOverlay.style.display = 'none';
        document.body.classList.remove('landing-active');
        finishStaffSelection(HERO);
        onPlaying?.({ name: HERO.name });
    }

    function chooseAtEntrance(profile, pos, yaw) {
        if (introStage !== 'landing') return;
        introStage = 'entering';
        cameraLocked = true;
        controls.enabled = false;
        state.isTransitioning = false;
        sessionStorage.setItem('dc_staff_selection_complete_v3', '1');
        applyStaff(profile);
        avatarPos.copy(pos);
        state.avatarPosInitialized = true;
        robloxAvatar.position.copy(avatarPos);
        robloxAvatar.rotation.y = yaw;
        avatarShadow.position.set(avatarPos.x, avatarPos.y + 0.005, avatarPos.z);
        landingIntro.leave();
        landingOverlay.classList.add('closing');

        const facing = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
        const camTo = avatarPos
            .clone()
            .addScaledVector(facing, -4.6)
            .setY(avatarPos.y + 2.4);
        const lookTo = avatarPos
            .clone()
            .addScaledVector(facing, 1.5)
            .setY(avatarPos.y + 1.3);
        setTimeout(() => {
            robloxAvatar.visible = true;
            avatarShadow.visible = true;
            landingIntro.releaseChosen();
        }, 900);
        setTimeout(() => {
            startCinematicFlight(camTo, lookTo, 2000, 0.35, () => {
                landingOverlay.style.display = 'none';
                document.body.classList.remove('landing-active');
                finishStaffSelection(profile);
                showToast('Welkom, ' + profile.name + '!');
            });
        }, 350);
    }

    let landingStage = 'letters';
    let pan;
    function descend() {
        if (introStage !== 'landing' || landingStage !== 'letters' || !campus.loaded) return;
        landingStage = 'dive';
        landingIntro.descend();
    }

    function updateLandingCamera(dt) {
        if (!pan) {
            landingIntro.update(dt);
            controls.target.copy(landingIntro.controlsTarget());
            if (landingIntro.phase !== 'arrived') return;
            landingIntro.finish();
            landingStage = 'pan';
            const { x, z, yaw } = SPOTS.playerStart;
            avatarPos.set(x, getGroundHeightAt(x, z), z);
            state.avatarPosInitialized = true;
            robloxAvatar.position.copy(avatarPos);
            robloxAvatar.rotation.y = yaw;
            nameSprite.visible = false;
            onPan?.();
            avatarShadow.position.copy(avatarPos);
            avatarShadow.position.y += 0.005;
            robloxAvatar.visible = avatarShadow.visible = true;
            const rest = thirdPerson.restPose(avatarPos, yaw);
            pan = { elapsed: 0, pos: camera.position.clone(), look: controls.target.clone(), rest };
        }
        localCharacterRig.update(dt, { moving: false, grounded: true });
        pan.elapsed += dt;
        // Hold the sign for a beat, then arc left and settle behind Tony.
        const t = THREE.MathUtils.smootherstep(pan.elapsed, 0.38, 2.95);
        camera.position.lerpVectors(pan.pos, pan.rest.pos, t);
        camera.position.z += 1.15 * Math.sin(Math.PI * t);
        controls.target.lerpVectors(pan.look, pan.rest.look, t);
        camera.lookAt(controls.target);
        if (t >= 1) arriveAtEntrance();
    }

    function initLandingExperience() {
        setView('campus');
        state.isTransitioning = false;
        controls.autoRotate = false;
        controls.enabled = false;
        controls.enableDamping = false;
        DairyCampus.setPonytail(robloxAvatar, state.localPlayerGender === 'girl');
        document.body.classList.add('landing-active');
        landingIntro.begin();
        Promise.resolve(campus.ready).then(() => setTimeout(descend, 1450));
        let touchY = null;
        landingOverlay.addEventListener(
            'wheel',
            e => {
                e.preventDefault();
                if (e.deltaY > 4) descend();
            },
            { passive: false }
        );
        landingOverlay.addEventListener(
            'touchstart',
            e => {
                touchY = e.touches[0].clientY;
            },
            { passive: true }
        );
        landingOverlay.addEventListener(
            'touchmove',
            e => {
                e.preventDefault();
                if (touchY !== null && touchY - e.touches[0].clientY > 30) {
                    touchY = null;
                    descend();
                }
            },
            { passive: false }
        );
        window.addEventListener('keydown', e => {
            if (introStage !== 'landing' || /INPUT|TEXTAREA/.test(e.target.tagName)) return;
            if (['ArrowDown', 'PageDown', ' ', 'Enter'].includes(e.key) || (e.code === 'KeyX' && landingStage === 'letters')) {
                e.preventDefault();
                descend();
            }
            if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                e.preventDefault();
                landingIntro.navigate(e.key === 'ArrowLeft' ? -1 : 1);
            }
        });
        landingOverlay.addEventListener('click', descend);
    }

    let arrivalRoute = null;
    let arrivalIndex = 0;
    let arrivalPhase = 0;
    let arrivalSpeed = 0;

    /** Play as `profile`, under `name` (theirs when none is given). */
    function applyStaff(profile, name) {
        name ||= profile.name;
        state.localStaffId = profile.id;
        state.localPlayerName = name;
        state.localPlayerGender = profile.female ? 'girl' : 'boy';
        sessionStorage.setItem('dc_staff_id', profile.id);
        sessionStorage.setItem(NAME_KEY, name);
        sessionStorage.setItem(GENDER_KEY, state.localPlayerGender);
        localCharacterRig.setHero(profile);
        setLocalNameTag(name);
        nameSprite.visible = false;
    }

    function finishStaffSelection(profile, name) {
        if (profile) applyStaff(profile, name);
        else localCharacterRig.setStaff(state.localStaffId);
        introStage = 'playing';
        cameraLocked = false;
        controls.enabled = true;
        Object.keys(keyState).forEach(k => {
            keyState[k] = false;
        });
        setGameMode(true, { skipIntro: true });
    }

    const staffBook = createStaffBook({
        interior: campus.receptionInterior,
        camera,
        canvas: renderer.domElement,
        canInteract: () => state.isGameMode && canUseStaffBook(),
        onPreview: () => {},
        onOpen: () => {
            document.body.classList.remove('landing-active');
            state.isGameMode = false;
            introStage = 'select';
            cameraLocked = true;
            controls.enabled = false;
            state.isTransitioning = false;
            robloxAvatar.visible = false;
            avatarShadow.visible = false;
        },
        onClose: () => finishStaffSelection(),
        onChoose: profile => {
            finishStaffSelection(profile);
            showToast('Welkom, ' + profile.name + '!');
        }
    });
    campus.cameraCollidables.push(staffBook.partition);

    async function beginCinematicEntry() {
        if (introStage !== 'landing') return;
        introStage = 'loading-reception';
        cameraLocked = true;
        controls.enabled = false;
        state.isTransitioning = false;
        cinematicTween = null;

        const overlay = document.getElementById('landing-overlay');
        overlay.classList.add('closing');
        setTimeout(() => {
            overlay.style.display = 'none';
        }, 800);
        landingIntro.leave();
        nameModal.style.display = 'none';

        const handoffPos = camera.position.clone();
        const handoffLook = controls.target.clone();
        setGameMode(false);
        updateEnvironment(true);
        camera.position.copy(handoffPos);
        controls.target.copy(handoffLook);
        state.isTransitioning = false;

        try {
            await Promise.all([campus.ready, staffBook.ready]);
        } catch (error) {
            staffBook.tour(false);
            showToast('De receptie kon niet laden. Vernieuw de pagina om opnieuw te proberen.');
            console.error(error);
            return;
        }

        const plan = staffBook.plan;
        const entry = campus.layout.doors.find(d => d.id === 'front-annex-entry');

        if (sessionStorage.getItem('dc_staff_selection_complete_v3')) {
            const [x, z] = staffBook.viewer;
            avatarPos.set(x, 0, z);
            state.avatarPosInitialized = true;
            const [cx, cz] = plan.world(...plan.staffViewer);
            const [tx, tz] = plan.world(plan.layout.staffWall, plan.layout.staffV);
            introStage = 'entering';
            startCinematicFlight(new THREE.Vector3(cx, 1.72, cz), new THREE.Vector3(tx, 2.61, tz), 3200, 3, () => {
                document.body.classList.remove('landing-active');
                finishStaffSelection(staffById(state.localStaffId));
            });
            return;
        }

        const [entryU] = plan.local(...entry.center);
        const route = plan.arrival.map(p => [...p]);
        route[0][0] = entryU;
        arrivalRoute = route.map(([u, v]) => {
            const [x, z] = plan.world(u, v);
            return new THREE.Vector3(x, 0, z);
        });
        arrivalIndex = 1;
        arrivalPhase = 0;
        arrivalSpeed = 0;
        avatarPos.copy(arrivalRoute[0]);
        avatarPos.y = getGroundHeightAt(avatarPos.x, avatarPos.z);
        state.avatarPosInitialized = true;
        robloxAvatar.position.copy(avatarPos);
        robloxAvatar.visible = false;
        avatarShadow.visible = false;
        applyStaff(staffById(state.localStaffId));

        const normal = new THREE.Vector3(entry.normal[0], 0, entry.normal[1]);
        robloxAvatar.rotation.y = Math.atan2(-normal.x, -normal.z);
        const doorCam = avatarPos.clone().setY(avatarPos.y + 1.68);
        const doorLook = avatarPos
            .clone()
            .addScaledVector(normal, -2)
            .setY(avatarPos.y + 1.6);
        introStage = 'entering';
        startCinematicFlight(doorCam, doorLook, 2600, 1.2, () => {
            introStage = 'arrival';
        });
    }

    function updateReceptionArrival(dt) {
        if (introStage !== 'arrival' || !arrivalRoute) return;

        campus.update(dt, avatarPos, true);
        for (const id of ['reception-lobby']) {
            const d = campus.doorState().find(d => d.id === id);
            if (d.target === 'closed' && Math.hypot(avatarPos.x - d.x, avatarPos.z - d.z) < 4) campus.toggleDoor(id);
        }

        const target = arrivalRoute[arrivalIndex];
        const direction = target.clone().sub(avatarPos);
        direction.y = 0;
        const distance = direction.length();
        const desiredSpeed = arrivalIndex === arrivalRoute.length - 1 ? Math.min(1.9, distance * 2) : 1.9;
        arrivalSpeed += (desiredSpeed - arrivalSpeed) * (1 - Math.exp(-4 * dt));
        const step = Math.min(distance, dt * arrivalSpeed);
        direction.normalize();
        const next = avatarPos.clone().addScaledVector(direction, step);
        const moved = !campus.blocked(next.x, 0, next.z);
        if (moved) {
            avatarPos.x = next.x;
            avatarPos.z = next.z;
            arrivalPhase += dt * 9;
        }
        avatarPos.y = getGroundHeightAt(avatarPos.x, avatarPos.z);
        robloxAvatar.position.copy(avatarPos);
        robloxAvatar.rotation.y = Math.atan2(direction.x, direction.z);
        avatarShadow.position.set(avatarPos.x, avatarPos.y + 0.01, avatarPos.z);
        leftLegGroup.rotation.x = Math.sin(arrivalPhase) * (moved ? 0.48 : 0);
        rightLegGroup.rotation.x = -leftLegGroup.rotation.x;
        leftArmGroup.rotation.x = -leftLegGroup.rotation.x;
        rightArmGroup.rotation.x = leftLegGroup.rotation.x;
        localCharacterRig.update(dt);

        const cam = avatarPos.clone();
        cam.y = avatarPos.y + 1.68;
        const look = avatarPos.clone().addScaledVector(direction, 1.7);
        look.y = avatarPos.y + 1.61;
        camera.position.lerp(cam, 1 - Math.exp(-5 * dt));
        controls.target.lerp(look, 1 - Math.exp(-2.8 * dt));

        if (distance < 0.07) {
            arrivalIndex++;
            if (arrivalIndex === arrivalRoute.length) {
                arrivalRoute = null;
                staffBook.tour(false);
                [leftArmGroup, rightArmGroup, leftLegGroup, rightLegGroup].forEach(g => (g.rotation.x = 0));
                localCharacterRig.update();
                const plan = staffBook.plan;
                const [cx, cz] = plan.world(...plan.staffViewer);
                const [tx, tz] = plan.world(plan.layout.staffWall, plan.layout.staffV);
                introStage = 'arrival-settle';
                startCinematicFlight(new THREE.Vector3(cx, 1.72, cz), new THREE.Vector3(tx, 2.61, tz), 1000, 0, () =>
                    staffBook.open(state.localStaffId)
                );
            }
        }
    }
    return {
        get introStage() {
            return introStage;
        },
        set introStage(value) {
            introStage = value;
        },
        get cameraLocked() {
            return cameraLocked;
        },
        set cameraLocked(value) {
            cameraLocked = value;
        },
        get cinematicTween() {
            return cinematicTween;
        },
        set cinematicTween(value) {
            cinematicTween = value;
        },
        updateCinematicTween,
        landingIntro,
        get landingStage() {
            return landingStage;
        },
        descend,
        updateLandingCamera,
        initLandingExperience,
        applyStaff,
        staffBook,
        beginCinematicEntry,
        updateReceptionArrival
    };
}
