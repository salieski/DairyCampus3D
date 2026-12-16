import { THREE } from '../lib/three.js';
import { DairyCampus } from '../world/dairy-campus.js';

import { staffById } from '../data/staff-characters.js';

export function createViewMode({
    controls,
    animateCameraTo,
    showToast,
    campus,
    updateEnvironment,
    avatarPos,
    robloxAvatar,
    avatarShadow,
    getGroundHeightAt,
    getArrival,
    state
} = {}) {
    function setGameMode(enabled, opts) {
        opts = opts || {};
        if (enabled && !opts.skipIntro && !state.avatarPosInitialized) {
            getArrival().beginCinematicEntry();
            return;
        }
        state.isGameMode = enabled;
        document.body.classList.toggle('game-active', enabled);
        updateEnvironment(enabled);
        campus.shell.visible = true;
        if (robloxAvatar) robloxAvatar.visible = enabled;
        if (avatarShadow) avatarShadow.visible = enabled;

        if (!enabled) document.getElementById('game-controls').open = false;

        const touchCtrl = document.getElementById('touch-controls');
        if (touchCtrl) {
            const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
            touchCtrl.style.display = enabled && isTouch ? 'block' : 'none';
        }

        if (enabled) {
            if (!state.avatarPosInitialized) {
                avatarPos.set(DairyCampus.layout.spawn.x, 0, DairyCampus.layout.spawn.z);
                robloxAvatar.rotation.y = -Math.PI / 2;
                state.avatarPosInitialized = true;
            }
            const floorY = getGroundHeightAt(avatarPos.x, avatarPos.z);
            avatarPos.y = floorY;
            robloxAvatar.position.copy(avatarPos);
            avatarShadow.position.set(avatarPos.x, floorY + 0.005, avatarPos.z);

            controls.minDistance = 1.0;
            controls.maxDistance = 25.0;
            controls.maxPolarAngle = Math.PI / 2 - 0.02;

            if (!opts.skipIntro) {
                const desiredLook = new THREE.Vector3(avatarPos.x, avatarPos.y + 1.25, avatarPos.z);
                const desiredCam = new THREE.Vector3(avatarPos.x + 5.2, avatarPos.y + 2.8, avatarPos.z);
                animateCameraTo(desiredCam, desiredLook);
                showToast('Klik in beeld om rond te kijken · H voor de besturing');
                if (!state.localPlayerName) getArrival().applyStaff(staffById(state.localStaffId));
            }
        } else {
            controls.minDistance = 0.5;
            controls.maxDistance = 260.0;
        }
    }
    return {
        setGameMode
    };
}
