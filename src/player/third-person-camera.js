import { THREE } from '../lib/three.js';
import { segmentCandidates } from '../physics/camera-raycast.js';

const PIVOT_HEIGHT = 1.28;
const SHOULDER = 0.42;
const LOOK_RAISE = 0.12;
const DISTANCE = { min: 1.8, max: 6.5, start: 3.6 };
const PITCH = { min: -0.5, max: 1.1, start: 0.26 };
const FOV = { base: 60, sprint: 66, portrait: 14 };
const COLLISION_MARGIN = 0.28;
const FLOOR_CLEARANCE = 0.3;
const TALK = { side: 1.35, perSpan: 0.47, back: 0.87, height: 1.52, look: 1.28 };

const MOUSE_RADIANS_PER_PIXEL = 0.0024;
const TOUCH_RADIANS_PER_PIXEL = 0.006;
const STICK = { yaw: 3.1, pitch: 2.0, curve: 1.7 };

const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const damp = (current, target, rate, dt) => THREE.MathUtils.lerp(current, target, 1 - Math.exp(-rate * dt));

export function createThirdPersonCamera({ camera, controls, indoors = () => false, getCollidables = () => [], getOwnLabel = () => null } = {}) {
    const settings = {
        sensitivity: Number(localStorage.getItem('dc_look_sensitivity')) || 1,
        invertY: localStorage.getItem('dc_look_invert_y') === '1'
    };

    let yaw = 0, pitch = PITCH.start;
    let zoom = DISTANCE.start, distance = DISTANCE.start;
    let shoulder = SHOULDER, interior = 0;
    let recenter = null;
    let lastSteer = -Infinity;
    let active = false;
    let started = false;
    let snap = null;
    let fov = FOV.base;
    const stick = { x: 0, y: 0 };
    const pivot = new THREE.Vector3();
    const look = new THREE.Vector3();
    const dir = new THREE.Vector3();
    const right = new THREE.Vector3();
    const ray = new THREE.Raycaster();
    ray.firstHitOnly = true; // only the nearest hit is used
    let talk = null, placement = null;
    let resync = false;
    let returnTime = 0;
    const returnPos = new THREE.Vector3(), returnLook = new THREE.Vector3();
    const talkPos = new THREE.Vector3(), talkLook = new THREE.Vector3(), talkDir = new THREE.Vector3();
    const segEnd = new THREE.Vector3();
    const other = new THREE.Vector3(), mid = new THREE.Vector3(), axis = new THREE.Vector3(), side = new THREE.Vector3();

    // Look past the player's shoulder. Keep the speaker above the subtitles.
    function frameConversation(dt, avatarPos) {
        talk.target(other);
        axis.set(other.x - avatarPos.x, 0, other.z - avatarPos.z);
        const span = Math.max(0.8, axis.length());
        if (axis.lengthSq()<.001) axis.set(0,0,1);
        else axis.normalize();
        side.set(-axis.z, 0, axis.x);
        mid.set((avatarPos.x + other.x) / 2, 0, (avatarPos.z + other.z) / 2);
        if (talk.side === null) {
            const toCamera = (camera.position.x - mid.x) * side.x + (camera.position.z - mid.z) * side.z;
            talk.side = toCamera < 0 ? -1 : 1;
        }
        const floor = avatarPos.y;
        talk.age = (talk.age || 0) + dt;
        const push = .18 * THREE.MathUtils.smootherstep(talk.age, .45, 3.8);
        const focus = .13 + .09 * THREE.MathUtils.smootherstep(talk.age, .6, 2.8);
        talkLook.set(mid.x, floor + TALK.look, mid.z).addScaledVector(axis,span*focus);
        talkLook.y += Math.max(-.12,Math.min(.13,other.y-floor-1.94));
        talkPos.copy(mid)
            .addScaledVector(side, talk.side * (TALK.side + span * TALK.perSpan - push))
            .addScaledVector(axis, -TALK.back - span*.29 + push);
        talkPos.y = floor + TALK.height + .09 * span;
        if (talk.hatch) {
            // Centre the lens on the opening, clear of the vertical glazing bars.
            talkLook.set(other.x,floor+1.4,other.z);
            talkPos.set(-4.06,floor+1.64,47.51).addScaledVector(axis,push);
        } else {
            const collidables = getCollidables();
            if (collidables.length) {
                const clearance=()=>{
                    talkDir.copy(talkPos).sub(talkLook);
                    ray.near=.05;
                    ray.far=talkDir.length()+COLLISION_MARGIN;
                    ray.set(talkLook,talkDir.normalize());
                    const hit=ray.intersectObjects(segmentCandidates(collidables,talkLook,talkPos,COLLISION_MARGIN),false)[0];
                    return hit ? hit.distance-COLLISION_MARGIN : Infinity;
                };
                let room=clearance();
                if (room<1.6 && !talk.checked) {
                    const shift=-2*talk.side*(TALK.side+span*TALK.perSpan-push);
                    talkPos.addScaledVector(side,shift);
                    const opposite=clearance();
                    if(opposite>room+.25) {
                        talk.side*=-1;
                        room=opposite;
                    } else {
                        talkPos.addScaledVector(side,-shift);
                        room=clearance();
                    }
                }
                talk.checked=true;
                if(Number.isFinite(room)) talkPos.copy(talkLook).addScaledVector(talkDir,Math.max(.8,room));
            }
        }
        // Ease the eye and the aim separately. Once framed, follow a
        // moving speaker without swinging the camera around them.
        if (talk.age < .82) {
            camera.position.lerpVectors(talk.start, talkPos, THREE.MathUtils.smootherstep(talk.age,0,.82));
            controls.target.lerpVectors(talk.aim,talkLook,THREE.MathUtils.smootherstep(talk.age,0,.72));
        } else {
            const k = 1 - Math.exp(-7 * dt);
            camera.position.lerp(talkPos,k);
            controls.target.lerp(talkLook,k);
        }
        camera.lookAt(controls.target);
        const label = getOwnLabel();
        if (label) label.visible = false;
    }

    function aimFromCamera(avatarPos) {
        pivot.set(avatarPos.x, avatarPos.y + PIVOT_HEIGHT, avatarPos.z);
        const offset = camera.position.clone().sub(pivot);
        const flat = Math.hypot(offset.x, offset.z);
        if (flat < 1e-3 && Math.abs(offset.y) < 1e-3) return;
        yaw = Math.atan2(offset.x, offset.z);
        pitch = THREE.MathUtils.clamp(Math.atan2(offset.y, flat), PITCH.min, PITCH.max);
        zoom = distance = THREE.MathUtils.clamp(offset.length(), DISTANCE.min, DISTANCE.max);
    }

    function steer(dYaw, dPitch, byPlayer = true) {
        yaw = wrap(yaw - dYaw);
        pitch = THREE.MathUtils.clamp(pitch + dPitch * (settings.invertY ? -1 : 1), PITCH.min, PITCH.max);
        if (!byPlayer) return;
        recenter = null;
        lastSteer = performance.now();
    }

    return {
        settings,
        get active() {
            return active;
        },
        get yaw() {
            return yaw;
        },
        lookMouse(dx, dy) {
            const k = MOUSE_RADIANS_PER_PIXEL * settings.sensitivity;
            steer(dx * k, dy * k);
        },
        lookTouch(dx, dy) {
            const k = TOUCH_RADIANS_PER_PIXEL * settings.sensitivity;
            steer(dx * k, dy * k);
        },
        zoomBy(steps) {
            zoom = THREE.MathUtils.clamp(zoom * Math.pow(1.12, steps), DISTANCE.min, DISTANCE.max);
        },
        recenterBehind(heading) {
            recenter = wrap(heading + Math.PI);
        },
        snapBehind(heading) {
            snap = heading;
            resync = false;
        },
        /** Where snapBehind(heading) will put the camera: { pos, look }, for a cinematic to end on. */
        restPose(avatarPos, heading) {
            const y = wrap(heading + Math.PI), p = PITCH.start;
            const look = new THREE.Vector3(avatarPos.x + Math.cos(y) * SHOULDER, avatarPos.y + PIVOT_HEIGHT + LOOK_RAISE, avatarPos.z - Math.sin(y) * SHOULDER);
            const pos = look.clone().add(new THREE.Vector3(Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)).multiplyScalar(DISTANCE.start));
            return { pos, look };
        },
        setSensitivity(value) {
            settings.sensitivity = value;
            localStorage.setItem('dc_look_sensitivity', String(value));
        },
        setInvertY(value) {
            settings.invertY = !!value;
            localStorage.setItem('dc_look_invert_y', value ? '1' : '0');
        },
        /** Frame a conversation; `target(v)` writes the other speaker's head position into v. */
        converse(target,hatch=false) {
            returnTime = 0;
            talk = { target, hatch, side: talk?.side ?? null, start:camera.position.clone(), aim:controls.target.clone() };
        },
        framePlacement(p, heading, elapsed) {
            if (!placement) {
                const right = new THREE.Vector3(Math.cos(heading),0,-Math.sin(heading));
                const forward = new THREE.Vector3(Math.sin(heading),0,Math.cos(heading));
                const aim = p.clone().addScaledVector(forward,.27);
                aim.y += .76;
                const end = aim.clone().addScaledVector(right, camera.position.clone().sub(p).dot(right)<0 ? -2.05 : 2.05);
                end.addScaledVector(forward,-.94);
                end.y += .89;
                placement = {start:camera.position.clone(),look:controls.target.clone(),end,aim};
            }
            const k = THREE.MathUtils.smootherstep(elapsed,0,.72);
            camera.position.lerpVectors(placement.start,placement.end,k);
            controls.target.lerpVectors(placement.look,placement.aim,k);
            camera.lookAt(controls.target);
        },
        endPlacement() {
            if (placement) resync = true;
            placement = null;
        },
        endConversation() {
            if (!talk) return;
            talk = null;
            resync = true;
        },
        get atHatch(){return !!talk?.hatch;},
        get inConversation() {
            return !!talk;
        },
        frameConversation(dt, avatarPos) {
            if (talk) frameConversation(dt, avatarPos);
        },
        release() {
            talk = null;
            resync = false;
            returnTime = 0;
            if (!active) return;
            active = false;
            controls.enabled = true;
            const label = getOwnLabel();
            if (label) label.visible = true;
        },
        update(dt, { avatarPos, heading, moving, sprinting, pad, autoFollow }) {
            dt = Math.min(dt, 0.1);
            if (!active) {
                aimFromCamera(avatarPos);
                if (!started || snap !== null) {
                    if (snap !== null) heading = snap;
                    snap = null;
                    recenter = null;
                    yaw = wrap(heading + Math.PI);
                    pitch = PITCH.start;
                    zoom = distance = DISTANCE.start;
                    pivot.set(avatarPos.x, avatarPos.y + PIVOT_HEIGHT, avatarPos.z);
                }
                started = active = true;
            }
            controls.enabled = false;
            // Walking off mid-conversation hands the camera back.
            if (talk && moving) {
                talk = null;
                resync = true;
            }
            if (talk) return frameConversation(dt, avatarPos);
            if (resync) {
                resync = false;
                returnPos.copy(camera.position);
                returnLook.copy(controls.target);
                returnTime = .63;
            }
            const label = getOwnLabel();
            if (label) label.visible = false;

            const shape = v => Math.sign(v) * Math.pow(Math.abs(v), STICK.curve);
            const held = !!(pad && (pad.lookX || pad.lookY));
            stick.x = damp(stick.x, held ? shape(pad.lookX) : 0, 18, dt);
            stick.y = damp(stick.y, held ? shape(pad.lookY) : 0, 18, dt);
            if (!held && Math.abs(stick.x) < 0.01 && Math.abs(stick.y) < 0.01) stick.x = stick.y = 0;
            if (stick.x || stick.y)
                steer(stick.x * STICK.yaw * settings.sensitivity * dt, stick.y * STICK.pitch * settings.sensitivity * dt, held);
            if (pad?.zoom) zoom = THREE.MathUtils.clamp(zoom + pad.zoom * 3.2 * dt, DISTANCE.min, DISTANCE.max);
            if (pad?.recenter) this.recenterBehind(heading);

            if (recenter !== null) {
                yaw = wrap(yaw + wrap(recenter - yaw) * (1 - Math.exp(-10 * dt)));
                pitch = damp(pitch, PITCH.start, 10, dt);
                if (Math.abs(wrap(recenter - yaw)) < 0.01) recenter = null;
            } else if (autoFollow && moving && performance.now() - lastSteer > 900) {
                const behind = wrap(heading + Math.PI);
                const off = wrap(behind - yaw);
                const rate = (sprinting ? 1.4 : 0.9) * Math.min(1, Math.abs(Math.sin(off)) + 0.25);
                yaw = wrap(yaw + Math.sign(off) * Math.min(Math.abs(off), rate * dt));
            }

            const tx = avatarPos.x, ty = avatarPos.y + PIVOT_HEIGHT, tz = avatarPos.z;
            pivot.x = damp(pivot.x, tx, 16, dt);
            pivot.z = damp(pivot.z, tz, 16, dt);
            pivot.y = damp(pivot.y, ty, 9, dt);

            dir.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
            right.set(Math.cos(yaw), 0, -Math.sin(yaw));
            look.copy(pivot);
            look.y += LOOK_RAISE;

            // Preserve the player's zoom setting across thresholds. Ease the
            // framing in, but retract immediately on a real obstruction.
            interior = damp(interior, indoors(avatarPos) ? 1 : 0, 4, dt);
            const arm = Math.max(DISTANCE.min, zoom * (1 - 0.19 * interior));
            const offset = SHOULDER - 0.16 * interior;
            let want = arm;
            const collidables = getCollidables();
            if (collidables.length) {
                // Both the offset aim point and the camera arm must stay on the
                // player's side of the wall. Share one broad-phase query.
                segEnd.copy(look).addScaledVector(dir, zoom + COLLISION_MARGIN);
                const candidates = segmentCandidates(collidables, look, segEnd, SHOULDER + COLLISION_MARGIN);
                ray.set(look, right);
                ray.near = 0;
                ray.far = SHOULDER + COLLISION_MARGIN;
                const sideHit = ray.intersectObjects(candidates, false)[0];
                const limit = sideHit ? Math.min(offset, Math.max(0, sideHit.distance - COLLISION_MARGIN)) : offset;
                shoulder = limit < shoulder ? limit : damp(shoulder, limit, 7, dt);
                look.addScaledVector(right, shoulder);
                ray.set(look, dir);
                ray.far = zoom + COLLISION_MARGIN;
                const hit = ray.intersectObjects(candidates, false)[0];
                if (hit) want = Math.min(arm, Math.max(0.001, hit.distance - COLLISION_MARGIN));
                // A centre ray can miss a jamb between Tony and the offset lens.
                // Sweep both near-plane edges using the same candidate set.
                for (const edge of [-0.13, 0.13]) {
                    ray.ray.origin.copy(look).addScaledVector(right, edge);
                    ray.far = want + COLLISION_MARGIN;
                    const clip = ray.intersectObjects(candidates, false)[0];
                    if (clip) want = Math.min(want, Math.max(0.001, clip.distance - COLLISION_MARGIN));
                }
            } else {
                shoulder = damp(shoulder, offset, 7, dt);
                look.addScaledVector(right, shoulder);
            }
            const floor = avatarPos.y + FLOOR_CLEARANCE;
            if (dir.y < 0 && look.y + dir.y * want < floor) want = Math.max(0.45, (look.y - floor) / -dir.y);
            distance = want < distance ? want : damp(distance, want, 3.5, dt);

            camera.position.copy(look).addScaledVector(dir, distance);
            controls.target.copy(look);
            if (returnTime>0) {
                returnTime=Math.max(0,returnTime-dt*(moving?1.7:1));
                const t=returnTime/.63;
                const k=t*t*(3-2*t);
                camera.position.lerp(returnPos,k);
                controls.target.lerp(returnLook,k);
            }
            camera.lookAt(controls.target);

            const portrait = camera.aspect < 1 ? FOV.portrait : 0;
            fov = damp(fov, (sprinting && moving ? FOV.sprint - 3 * interior : FOV.base) + portrait, 5, dt);
            if (Math.abs(camera.fov - fov) > 0.01) {
                camera.fov = fov;
                camera.updateProjectionMatrix();
            }
        }
    };
}
