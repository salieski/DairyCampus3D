import { THREE as T } from '../lib/three.js';
import { segmentCandidates } from '../physics/camera-raycast.js';
import { DairyCampus } from '../world/dairy-campus.js';
import { createSiteGround } from '../world/site-ground.js';
import { createGrassField } from '../render/grass-field.js';
import { createStylizedWater } from '../render/stylized-water.js';
import { createBarnSwitch } from '../world/barn-switch.js';
import { dialogue } from '../ui/dialogue.js';

/** The campus model, its ground, grass and water, and Martin's lever that swaps the barns. */
export function setupCampus(game) {
    const { scene, camera } = game.bootstrap;
    const campus = DairyCampus.create(scene);
    game.campus = campus;
    // Cast at eye level so counters still allow conversation. Stop short
    // of the subject itself and ignore transparent glazing at reception.
    const ray = new T.Raycaster(), end = new T.Vector3();
    campus.visibleFrom = (p, target) => {
        ray.ray.origin.set(p.x, p.y + 1.48, p.z);
        end.set(target.x, (target.y ?? p.y) + 1.48, target.z);
        ray.ray.direction.subVectors(end, ray.ray.origin);
        ray.far = ray.ray.direction.length() - 0.24;
        if (ray.far <= 0) return true;
        ray.ray.direction.normalize();
        const nearby = segmentCandidates(campus.cameraCollidables, ray.ray.origin, end);
        return !ray.intersectObjects(nearby, false).some(hit => !hit.object.material?.transparent);
    };
    game.siteGround = createSiteGround({ campus });

    // No grass blades on the feed clamps' floors (the clamps are Blender objects, their boxes Collider_Clamp_*).
    let clampBoxes = null;
    const onClamp = (x, z) => {
        clampBoxes ||= campus.colliders?.boxes('Collider_Clamp_') || null;
        return !!clampBoxes && campus.colliders.inside(clampBoxes, x, z, 0.3);
    };
    game.grassField = createGrassField({
        campus,
        sunLight: game.lights.sunLight,
        allowBlade: (x, z) => game.siteGround.bladeAllowed(x, z) && !onClamp(x, z),
        after: game.siteGround.ready
    });
    game.water = createStylizedWater(game.bootstrap.skyMesh);

    game.barnSwitch = createBarnSwitch({
        scene,
        camera,
        controls: game.cameraControls.controls,
        campus,
        isMuted: () => !!game.audioControl.ambience?.muted,
        hideCows: box => game.cows.hideWithin(box),
        talk: options => dialogue.talk(options),
        canTalk: () => !dialogue.isOpen() && !dialogue.isCoolingDown(),
        onTalk: at => game.faceTowards(at),
        onReturn: ({ position, heading }) => {
            const { player, thirdPerson } = game;
            player.avatarPos.copy(position);
            player.avatarVelocity.set(0, 0, 0);
            player.robloxAvatar.position.copy(position);
            player.robloxAvatar.rotation.y = heading;
            thirdPerson.release();
            thirdPerson.snapBehind(heading);
        }
    });
}
