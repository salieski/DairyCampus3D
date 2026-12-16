import { THREE } from '../lib/three.js';
import { DairyCampus } from '../world/dairy-campus.js';
import { segmentCandidates } from './camera-raycast.js';

// The player against the campus: walls and doors (the physics world, through
// campus.walker), the ground under their feet, jumping, and keeping the orbit
// camera on this side of walls.
export function createPlayerCollision({ camera, controls, campus, avatarPos, state } = {}) {
    function getGroundHeightAt(x, z, y) {
        return campus.groundHeight ? campus.groundHeight(x, z, y) : 0;
    }

    // Gameplay limits on top of the physics: the free-play area gate and the moving feed robots.
    const stopped = (dx, dz) =>
        !!campus.gate?.(avatarPos.x, avatarPos.z, avatarPos.x + dx, avatarPos.z + dz) ||
        !!campus.movers?.(avatarPos.x + dx, avatarPos.z + dz, avatarPos.y);
    /**
     * How far the player really gets when trying to move (dx, dz): Rapier's character
     * controller (physics-world.js) slides them along walls and round corners.
     */
    const stepHeight = () => state.isGrounded ? .28 : 0;
    function moveAvatar(dx, dz) {
        if (!campus.loaded || !campus.walker) return { dx: 0, dz: 0 };
        for (const [wx, wz] of [[dx, dz], [dx, 0], [0, dz]]) {
            if (!wx && !wz) continue;
            const move = campus.walker.move(avatarPos, wx, wz, getGroundHeightAt(avatarPos.x, avatarPos.z, avatarPos.y), stepHeight());
            if (!stopped(move.dx, move.dz)) return move;
        }
        return { dx: 0, dz: 0 };
    }

    const cameraCollidables = [];
    campus.shell.traverse(obj => {
        if (obj.isMesh) cameraCollidables.push(obj);
    });
    const cameraRaycaster = new THREE.Raycaster();
    cameraRaycaster.firstHitOnly = true; // only the nearest hit is used
    const CAMERA_COLLISION_MARGIN = 0.3;
    function resolveCameraCollision() {
        const target = controls.target;
        const barn = campus.barnBounds || DairyCampus.layout.barn;
        const inside = target.x > barn.minX && target.x < barn.maxX && target.z > barn.minZ && target.z < barn.maxZ && target.y < barn.eaves;
        const indoorOffset = camera.position.clone().sub(target);
        if (inside && indoorOffset.length() > 3.2) camera.position.copy(target).addScaledVector(indoorOffset.normalize(), 3.2);
        // Orbiting over a raised field can put the lens below the turf even
        // while the player stands on level paving. Keep the near plane clear.
        const keepAboveField = () => {
            const ground = campus.outdoorHeight?.(camera.position.x, camera.position.z) ?? -Infinity;
            camera.position.y = Math.max(0.28, ground + CAMERA_COLLISION_MARGIN, camera.position.y);
        };
        keepAboveField();
        const offset = camera.position.clone().sub(target);
        const distance = offset.length();
        if (distance < 0.001) return;
        const dir = offset.multiplyScalar(1 / distance);
        cameraRaycaster.set(target, dir);
        cameraRaycaster.near = 0.05;
        cameraRaycaster.far = distance;
        const candidates = segmentCandidates(cameraCollidables.concat(campus.cameraCollidables || []), target, camera.position, CAMERA_COLLISION_MARGIN);
        const hit = cameraRaycaster.intersectObjects(candidates, false)[0];
        if (hit) {
            camera.position.copy(target).addScaledVector(dir, Math.max(0.08, hit.distance - CAMERA_COLLISION_MARGIN));
            keepAboveField();
        }
    }

    const GRAVITY = -22.0;
    return {
        getGroundHeightAt,
        resolveCameraCollision,
        moveAvatar,
        GRAVITY,
        getSurfaceHeightAt(x, z, y, previousY = y) {
            const floor = getGroundHeightAt(x, z, y);
            return campus.walker?.supportHeight?.(x, z, previousY + stepHeight() + .001, floor) ?? floor;
        },
        // The circular shadow must fit on the surface, even on a narrow bench.
        shadowHeightAt(x, z, surface, radius) {
            const floor = getGroundHeightAt(x, z, surface);
            return campus.walker?.supportHeight?.(x, z, surface, floor, radius) ?? floor;
        },
    };
}
