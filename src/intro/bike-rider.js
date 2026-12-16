import { THREE as T } from '../lib/three.js';
import { ridingPose, fitBikeScale, seatPoint, pedalPoint, gripPoint, twoBoneMid, setRiderLegs, SEAT, BIKE } from './bike-path.js';
import { MODELS, HERO } from '../data/staff-characters.js';
import { normalizeStaff } from '../characters/staff-animation-clips.js';

// Tony on his bike: the bicycle model and Tony seated on it, pedalling, with
// wheels and crank turning at the riding speed. Used by the opening ride and the race.

const BIKE_URL = '/bicycle.glb?v=1';
const CRANK_RATIO = 0.45; // crank turns per wheel turn
const WHEEL_RADIUS = 0.333; // model units, before scaling
// The rider's skeleton, by the roles the riding pose needs (three.js drops
// the dots from glTF names: thigh.L loads as thighL).
export const BONES = {
    Hips: 'spine', Spine: 'spine002', Head: 'spine005',
    LeftLeg: 'thighL', LeftShin: 'shinL', LeftFoot: 'footL', RightLeg: 'thighR', RightShin: 'shinR', RightFoot: 'footR',
    LeftArm: 'upper_armL', LeftForearm: 'forearmL', LeftHand: 'handL', RightArm: 'upper_armR', RightForearm: 'forearmR', RightHand: 'handR'
};

/**
 * Seats the rider on the bike each frame: hips on the saddle (bike-path.js SEAT),
 * feet on the pedals and hands on the grips by two-bone IK, working in world
 * space so it does not depend on how the bones happen to be oriented in the rig.
 */
function createRiderRig(person, bones) {
    const need = Object.keys(BONES);
    if (need.some(n => !bones[n])) return null;
    person.updateWorldMatrix(true, true);
    const rest = new Map(need.map(n => [n, bones[n].quaternion.clone()]));
    const wp = n => bones[n].getWorldPosition(new T.Vector3());
    const wq = b => b.getWorldQuaternion(new T.Quaternion());
    // Rest direction of each bone (towards its child) in the bone's own frame.
    const localDir = (bone, worldDir) => worldDir.clone().normalize().applyQuaternion(wq(bone).invert());
    const limb = (upper, lower, end) => {
        const a = wp(upper), b = wp(lower), c = wp(end);
        return {
            upper: bones[upper],
            lower: bones[lower],
            l1: a.distanceTo(b),
            l2: b.distanceTo(c),
            upperAxis: localDir(bones[upper], b.clone().sub(a)),
            lowerAxis: localDir(bones[lower], c.clone().sub(b))
        };
    };
    const legs = { left: limb('LeftLeg', 'LeftShin', 'LeftFoot'), right: limb('RightLeg', 'RightShin', 'RightFoot') };
    const arms = { left: limb('LeftArm', 'LeftForearm', 'LeftHand'), right: limb('RightArm', 'RightForearm', 'RightHand') };
    // The seat is placed by the thigh roots, not the pelvis bone.
    const origin = person.getWorldPosition(new T.Vector3());
    setRiderLegs({ thigh: legs.left.l1, shin: legs.left.l2, ankle: wp('LeftFoot').y - origin.y });
    const hipRest = wp('LeftLeg').add(wp('RightLeg')).multiplyScalar(0.5).sub(origin);
    // Once, at load: how far the rider's lowest point over the saddle sits from its
    // top, so he rests on it (a few millimetres in) whatever the exact body shape.
    let seatFix = null;
    let body = null;
    person.traverse(o => {
        if (!body && o.isSkinnedMesh) body = o;
    });
    // Rest-pose band of the seat (thigh tops), in the mesh's own units.
    const band = (() => {
        if (!body) return null;
        body.geometry.computeBoundingBox();
        const g = body.geometry.boundingBox, h = new T.Box3().setFromObject(person).getSize(new T.Vector3()).y;
        const unit = (g.max.y - g.min.y) / h;
        return [g.min.y + (hipRest.y - 0.19) * unit, g.min.y + (hipRest.y + 0.08) * unit];
    })();

    const q = new T.Quaternion(), q2 = new T.Quaternion(), v = new T.Vector3(), v2 = new T.Vector3();
    function rotateWorld(bone, axis, angle) {
        const parent = bone.parent.getWorldQuaternion(q2).invert();
        const world = wq(bone).premultiply(q.setFromAxisAngle(axis, angle));
        bone.quaternion.copy(parent.multiply(world));
        bone.updateMatrixWorld(true);
    }
    function aim(bone, axisLocal, dirWorld) {
        const world = wq(bone);
        const now = v.copy(axisLocal).applyQuaternion(world).normalize();
        const turn = q.setFromUnitVectors(now, v2.copy(dirWorld).normalize());
        const parent = bone.parent.getWorldQuaternion(q2).invert();
        bone.quaternion.copy(parent.multiply(turn.multiply(world)));
        bone.updateMatrixWorld(true);
    }
    function reach(chain, target, pole) {
        const root = chain.upper.getWorldPosition(new T.Vector3());
        const mid = new T.Vector3(...twoBoneMid(root.toArray(), target.toArray(), chain.l1, chain.l2, pole.toArray()));
        aim(chain.upper, chain.upperAxis, mid.clone().sub(root));
        aim(chain.lower, chain.lowerAxis, target.clone().sub(chain.lower.getWorldPosition(new T.Vector3())));
    }

    return {
        pose(rider, s, crank, p) {
            for (const [n, r] of rest) bones[n].quaternion.copy(r);
            const [sx, sy] = seatPoint(s);
            person.position.set(sx - hipRest.x, sy - hipRest.y + p.bob + (seatFix ?? 0), -hipRest.z);
            rider.updateMatrixWorld(true);
            const toWorld = arr => new T.Vector3(...arr).applyMatrix4(rider.matrixWorld);
            const forward = new T.Vector3(1, 0, 0).transformDirection(rider.matrixWorld);
            const up = new T.Vector3(0, 1, 0).transformDirection(rider.matrixWorld);
            const side = new T.Vector3(0, 0, 1).transformDirection(rider.matrixWorld);
            // Lean the upper body over the bars, rock the hips with the pedals,
            // keep the head up to look down the road.
            rotateWorld(bones.Hips, forward, p.roll);
            rotateWorld(bones.Hips, side, -SEAT.pelvis);
            rotateWorld(bones.Spine, side, -(p.lean + SEAT.lean - SEAT.pelvis));
            rotateWorld(bones.Head, side, -p.head);
            for (const which of ['left', 'right']) {
                const out = side.clone().multiplyScalar(which === 'left' ? -1 : 1);
                reach(legs[which], toWorld(pedalPoint(which, crank, s)), forward.clone().add(up.clone().multiplyScalar(0.4)).add(out.clone().multiplyScalar(0.15)));
                reach(arms[which], toWorld(gripPoint(which, s)), up.clone().multiplyScalar(-1).add(out).add(forward.clone().multiplyScalar(-0.6)));
            }
            if (seatFix === null && band) seatFix = measureSeat(rider, s);
        }
    };

    /** Lowest point of the posed body over the saddle, against the saddle top (bike space). */
    function measureSeat(rider, s) {
        rider.updateMatrixWorld(true);
        const inv = rider.matrixWorld.clone().invert();
        const pos = body.geometry.attributes.position;
        const v = new T.Vector3();
        const [sx0, sy0] = [BIKE.saddle[0] * s, BIKE.saddle[1] * s];
        let low = Infinity;
        for (let i = 0; i < pos.count; i++) {
            v.fromBufferAttribute(pos, i);
            // Only the seat and the top of the thighs in the rest pose, never
            // the shins that reach down past the saddle.
            if (v.y < band[0] || v.y > band[1]) continue;
            body.boneTransform(i, v);
            v.applyMatrix4(body.matrixWorld).applyMatrix4(inv);
            if (Math.abs(v.z) > 0.09 || v.x < sx0 - 0.13 || v.x > sx0 + 0.1) continue;
            low = Math.min(low, v.y);
        }
        return Number.isFinite(low) ? sy0 - SEAT.sink - low : 0;
    }
}


/**
 * A rider group (bike along +X, `profile` on it: Tony unless the player picked
 * someone else). `loaded` resolves when both models are in; `pose(dt, speed, effort)`
 * pedals at `speed` m/s (effort 0..1 leans the rider in).
 */
export function createBikeRider({ name = 'Tony on his bike', profile = HERO } = {}) {
    const rider = new T.Group();
    rider.name = name;
    const parts = { bike: null, frontWheel: null, rearWheel: null, crank: null, person: null, bones: {}, rig: null };
    let bikeScale = 0.86, wheel = 0, crank = 0, time = 0;
    const loaded = Promise.all([new T.GLTFLoader().loadAsync(BIKE_URL), new T.GLTFLoader().loadAsync(MODELS[profile.id])]).then(([bike, person]) => {
        parts.bike = bike.scene;
        parts.bike.traverse(o => {
            if (o.isMesh) o.castShadow = o.receiveShadow = true;
            if (o.name === 'voor wiel' || o.name === 'voor_wiel') parts.frontWheel = o;
            if (o.name === 'agter wiel' || o.name === 'agter_wiel') parts.rearWheel = o;
            if (o.name === 'trappers') parts.crank = o;
        });
        const model = person.scene;
        normalizeStaff(model, profile.id);
        const byName = {};
        model.traverse(o => {
            if (o.isBone) byName[o.name] = o;
            if (o.isMesh) {
                o.castShadow = o.receiveShadow = true;
                o.frustumCulled = false;
                o.material = new T.MeshToonMaterial({ color: o.material.color?.clone(), map: o.material.map || null, skinning: !!o.isSkinnedMesh });
            }
        });
        for (const [role, bone] of Object.entries(BONES)) parts.bones[role] = byName[bone];
        // The rider sits in his own group, so the IK can move it about on the saddle.
        parts.person = new T.Group();
        parts.person.add(model);
        // Tony faces +Z; the bike points along +X.
        parts.person.rotation.y = Math.PI / 2;
        rider.add(parts.person);
        parts.rig = createRiderRig(parts.person, parts.bones);
        // Size the bike to his legs (measured above), so that seated on the saddle he
        // just reaches the lowest pedal.
        bikeScale = fitBikeScale(1);
        parts.bike.scale.setScalar(bikeScale);
        rider.add(parts.bike);
        return parts;
    });
    return {
        rider,
        parts,
        loaded,
        pose(dt, speed, effort) {
            time += dt;
            wheel -= (speed * dt) / (WHEEL_RADIUS * bikeScale);
            crank = wheel * CRANK_RATIO;
            // In this model the wheels' and crank's local Y is the axle (their local
            // Z points up), so they turn about Y; negative because +Y is world -Z.
            if (parts.frontWheel) parts.frontWheel.rotation.y = -wheel;
            if (parts.rearWheel) parts.rearWheel.rotation.y = -wheel;
            if (parts.crank) parts.crank.rotation.y = -crank;
            const p = ridingPose(crank, effort);
            rider.rotation.z = Math.sin(time * 1.7) * 0.012 * (0.5 + effort);
            parts.rig?.pose(rider, bikeScale, crank, p);
        }
    };
}
