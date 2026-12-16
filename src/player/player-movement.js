import { THREE } from '../lib/three.js';

const ACCEL = 10; // 95% of target velocity in 0.3 s
// Speeds (m/s): walking, and running (anywhere, inside the barns too).
const WALK_SPEED = 2.05;
const RUN_SPEED = 5.2;
// Stride: gait radians per metre, so the feet keep pace with the ground
// through the acceleration ramp instead of cycling at a fixed rate.
const STRIDE_WALK = 2.8;
const STRIDE_RUN = 2.5;
const DECEL = 18;

export function createPlayerMovement({
    camera,
    controls,
    keyState,
    avatarPos,
    avatarVelocity,
    touchInput,
    robloxAvatar,
    torsoMesh,
    leftArmGroup,
    rightArmGroup,
    leftLegGroup,
    rightLegGroup,
    avatarShadow,
    localCharacterRig,
    moveAvatar,
    GRAVITY,
    getSurfaceHeightAt,
    shadowHeightAt,
    updateGamepadHUD,
    thirdPerson,
    isCameraBusy = () => false,
    state
} = {}) {
    function placeShadow(surface) {
        const {x,z} = avatarPos;
        const y = shadowHeightAt?.(x,z,surface,avatarShadow.geometry.parameters.radius) ?? surface;
        avatarShadow.position.set(x,y+.005,z);
    }

    function updateRobloxGameMode(dt) {
        const gpInput = state.controllerInput;
        if (gpInput && state.lastConnectedGamepadId) {
            updateGamepadHUD(true, state.lastConnectedGamepadId);
        }

        const camForward = new THREE.Vector3();
        camera.getWorldDirection(camForward);
        camForward.y = 0;
        camForward.normalize();

        const camRight = new THREE.Vector3();
        camRight.crossVectors(camForward, new THREE.Vector3(0, 1, 0)).normalize();

        const moveDir = new THREE.Vector3(0, 0, 0);

        if (keyState['KeyW'] || keyState['ArrowUp']) moveDir.add(camForward);
        if (keyState['KeyS'] || keyState['ArrowDown']) moveDir.sub(camForward);
        if (keyState['KeyD'] || keyState['ArrowRight']) moveDir.add(camRight);
        if (keyState['KeyA'] || keyState['ArrowLeft']) moveDir.sub(camRight);

        if (gpInput) {
            if (gpInput.moveZ !== 0) moveDir.addScaledVector(camForward, -gpInput.moveZ);
            if (gpInput.moveX !== 0) moveDir.addScaledVector(camRight, gpInput.moveX);
            if (gpInput.dpadUp) moveDir.add(camForward);
            if (gpInput.dpadDown) moveDir.sub(camForward);
            if (gpInput.dpadRight) moveDir.add(camRight);
            if (gpInput.dpadLeft) moveDir.sub(camRight);
        }

        if (touchInput.moveZ !== 0) moveDir.addScaledVector(camForward, -touchInput.moveZ);
        if (touchInput.moveX !== 0) moveDir.addScaledVector(camRight, touchInput.moveX);


        const wantsRun =
            keyState['ShiftLeft'] || keyState['ShiftRight'] || (gpInput && gpInput.sprint) || touchInput.isSprinting;
        const isSprinting = !!wantsRun && moveDir.lengthSq() > 0.001;
        state.avatarIsSprinting = isSprinting;
        const currentSpeed = isSprinting ? RUN_SPEED : WALK_SPEED;

        // Planar momentum lives in avatarVelocity.x/z: a short ramp up and a
        // quicker settle give the steps weight without making them sluggish.
        // Every teleport zeroes avatarVelocity, so nothing slides after one.
        const hasInput = moveDir.lengthSq() > 0.001;
        if (hasInput && moveDir.length() > 1) moveDir.normalize();
        const blend = 1 - Math.exp(-(hasInput ? ACCEL : DECEL) * dt);
        avatarVelocity.x += (moveDir.x * currentSpeed - avatarVelocity.x) * blend;
        avatarVelocity.z += (moveDir.z * currentSpeed - avatarVelocity.z) * blend;
        const planarSpeed = Math.hypot(avatarVelocity.x, avatarVelocity.z);

        if (planarSpeed > 0.05) {
            // The physics slides the step along whatever is in the way; momentum
            // keeps only what was really travelled.
            const step = moveAvatar(avatarVelocity.x * dt, avatarVelocity.z * dt);
            avatarPos.x += step.dx;
            avatarPos.z += step.dz;
            const actualMoved = Math.hypot(step.dx, step.dz) > 1e-4;
            if (dt > 0) {
                avatarVelocity.x = step.dx / dt;
                avatarVelocity.z = step.dz / dt;
            }

            state.avatarIsWalking = actualMoved && (hasInput || planarSpeed > 1.2);

            if (hasInput) {
                // Follow the unobstructed component when sliding along a wall.
                const targetFacing = planarSpeed > 0.35 && avatarVelocity.x * moveDir.x + avatarVelocity.z * moveDir.z > 0
                    ? Math.atan2(avatarVelocity.x, avatarVelocity.z)
                    : Math.atan2(moveDir.x, moveDir.z);
                let diff = targetFacing - robloxAvatar.rotation.y;
                while (diff > Math.PI) diff -= Math.PI * 2;
                while (diff < -Math.PI) diff += Math.PI * 2;
                robloxAvatar.rotation.y += diff * (1 - Math.exp(-16 * dt));
            }
        } else {
            avatarVelocity.x = avatarVelocity.z = 0;
            state.avatarIsWalking = false;
        }

        const previousY = avatarPos.y;
        avatarVelocity.y += GRAVITY * dt;
        avatarPos.y += avatarVelocity.y * dt;

        const groundY = getSurfaceHeightAt(avatarPos.x, avatarPos.z, avatarPos.y, previousY);
        if (avatarPos.y <= groundY || (state.isGrounded && avatarVelocity.y <= 0 && avatarPos.y - groundY < 0.35)) {
            avatarPos.y = groundY;
            avatarVelocity.y = 0;
            state.isGrounded = true;
        } else {
            state.isGrounded = false;
        }

        robloxAvatar.position.copy(avatarPos);
        placeShadow(groundY);

        const planarNow = Math.hypot(avatarVelocity.x, avatarVelocity.z);
        const runBlend = THREE.MathUtils.clamp((planarNow - WALK_SPEED) / (RUN_SPEED - WALK_SPEED), 0, 1);
        if (state.avatarIsWalking && state.isGrounded) {
            state.avatarWalkCycle += planarNow * dt * THREE.MathUtils.lerp(STRIDE_WALK, STRIDE_RUN, runBlend);
            leftLegGroup.rotation.x = Math.sin(state.avatarWalkCycle) * (isSprinting ? 0.88 : 0.7);
            rightLegGroup.rotation.x = -Math.sin(state.avatarWalkCycle) * (isSprinting ? 0.88 : 0.7);
            leftArmGroup.rotation.x = -Math.sin(state.avatarWalkCycle) * (isSprinting ? 0.78 : 0.6);
            rightArmGroup.rotation.x = Math.sin(state.avatarWalkCycle) * (isSprinting ? 0.78 : 0.6);
            torsoMesh.position.y = 0.83 + Math.abs(Math.sin(state.avatarWalkCycle * 2)) * 0.04;
        } else if (!state.isGrounded) {
            leftLegGroup.rotation.x = 0.35;
            rightLegGroup.rotation.x = -0.2;
            leftArmGroup.rotation.x = -0.75;
            rightArmGroup.rotation.x = -0.75;
            torsoMesh.position.y = 0.83;
        } else {
            leftLegGroup.rotation.x = THREE.MathUtils.lerp(leftLegGroup.rotation.x, 0, 0.2);
            rightLegGroup.rotation.x = THREE.MathUtils.lerp(rightLegGroup.rotation.x, 0, 0.2);
            leftArmGroup.rotation.x = THREE.MathUtils.lerp(leftArmGroup.rotation.x, 0, 0.2);
            rightArmGroup.rotation.x = THREE.MathUtils.lerp(rightArmGroup.rotation.x, 0, 0.2);
            torsoMesh.position.y = 0.83;
        }

        leftArmGroup.rotation.z = THREE.MathUtils.lerp(leftArmGroup.rotation.z, 0, 0.2);
        rightArmGroup.rotation.z = THREE.MathUtils.lerp(rightArmGroup.rotation.z, 0, 0.2);

        localCharacterRig.update(dt, {
            moving: state.avatarIsWalking,
            sprinting: isSprinting && planarNow > 2.6,
            speed: planarNow,
            grounded: state.isGrounded,
            phase: state.avatarWalkCycle,
            vy: avatarVelocity.y
        });

        if (gpInput && (gpInput.lookX || gpInput.lookY || gpInput.zoom || gpInput.recenter)) state.isTransitioning = false;
        if (state.isTransitioning || isCameraBusy()) {
            thirdPerson.release();
        } else {
            const touching = Math.hypot(touchInput.moveX, touchInput.moveZ) > 0;
            thirdPerson.update(dt, {
                avatarPos,
                heading: robloxAvatar.rotation.y,
                moving: state.avatarIsWalking,
                sprinting: isSprinting && planarNow > 2.6,
                pad: gpInput,
                autoFollow: !!(gpInput && (gpInput.moveX || gpInput.moveZ)) || touching
            });
        }
    }

    /** While something else has the controls: no walking, but gravity still applies. */
    function settle(dt) {
        avatarVelocity.x = avatarVelocity.z = 0;
        state.avatarIsWalking = false;
        const groundY = getSurfaceHeightAt(avatarPos.x, avatarPos.z, avatarPos.y);
        if (state.isGrounded && avatarPos.y - groundY < 0.35) return;
        avatarVelocity.y += GRAVITY * dt;
        avatarPos.y += avatarVelocity.y * dt;
        if (avatarPos.y <= groundY) {
            avatarPos.y = groundY;
            avatarVelocity.y = 0;
            state.isGrounded = true;
        }
        robloxAvatar.position.copy(avatarPos);
        placeShadow(groundY);
    }

    return {
        updateRobloxGameMode,
        settle
    };
}
