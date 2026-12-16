import { THREE as T } from '../lib/three.js';
import { createStaffCharacter } from '../characters/staff-avatars.js';

export function createLandingCast({
    smooth,
    backOut,
    srgb,
    typography,
    scene,
    camera,
    campus,
    overlay,
    N,
    S,
    standBase,
    overlayScene,
    WHITE,
    DEEP,
    GREEN,
    GREEN_SIDE,
    getPointer,
    state,
    roster
} = {}) {
    const cast = [];
    const raycaster = new T.Raycaster();
    let hoverIndex = -1;
    let keyIndex = -1;
    let chosen = null;
    function spawnCast() {
        if (cast.length) return;
        roster.forEach((profile, i) => {
            const side = roster.length > 1 ? (i === 0 ? 1 : -1) : 0;
            const pos = standBase.clone().addScaledVector(S, side * 1.35);
            pos.y = campus.groundHeight ? campus.groundHeight(pos.x, pos.z) : 0;
            const yaw = roster.length === 1
                ? Math.atan2(camera.position.x - pos.x, camera.position.z - pos.z)
                : Math.atan2(N.x, N.z);
            const model = createStaffCharacter(profile);
            model.position.copy(pos);
            model.rotation.y = yaw;
            model.scale.setScalar(0.001);
            scene.add(model);
            const hit = new T.Mesh(new T.BoxGeometry(1.1, 2.1, 0.9), new T.MeshBasicMaterial({ visible: false }));
            hit.position.copy(pos).add(new T.Vector3(0, 1.05, 0));
            hit.userData.castIndex = i;
            scene.add(hit);
            const ring = new T.Mesh(
                new T.RingGeometry(0.42, 0.58, 48),
                new T.MeshBasicMaterial({
                    color: srgb(GREEN),
                    transparent: true,
                    opacity: 0,
                    depthWrite: false,
                    side: T.DoubleSide
                })
            );
            ring.rotation.x = -Math.PI / 2;
            ring.position.copy(pos).setY(pos.y + 0.03);
            scene.add(ring);
            const disc = new T.Mesh(
                new T.CircleGeometry(0.62, 48),
                new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false })
            );
            disc.rotation.x = -Math.PI / 2;
            disc.position.copy(pos).setY(pos.y + 0.02);
            scene.add(disc);
            const label = new T.Group();
            overlayScene.add(label);
            const name = typography.blockText(profile.name.toUpperCase(), {
                size: 0.17,
                face: WHITE,
                side: DEEP,
                seed: 10 + i
            });
            const role = typography.blockText(profile.role, {
                size: 0.095,
                face: GREEN,
                side: GREEN_SIDE,
                seed: 20 + i
            });
            role.position.y = -0.25;
            label.add(name, role);
            cast.push({
                profile,
                model,
                hit,
                ring,
                disc,
                label,
                name,
                role,
                pos,
                yaw,
                t: -i * 0.22,
                hover: 0,
                height: profile.height || 1.08
            });
        });
    }
    function releaseCast(keepChosen = false) {
        for (const c of cast) {
            if (keepChosen && c === chosen) continue;
            scene.remove(c.model, c.hit, c.ring, c.disc);
            overlayScene.remove(c.label);
            c.model.userData.dispose?.();
            c.removed = true;
        }
    }
    function updateCast(dt) {
        if (!cast.length) return;
        let rayHit = -1;
        if (state.phase === 'choose') {
            raycaster.setFromCamera({ x: getPointer().x, y: -getPointer().y }, camera);
            const hits = raycaster.intersectObjects(
                cast.filter(c => !c.removed).map(c => c.hit),
                false
            );
            if (hits.length) rayHit = hits[0].object.userData.castIndex;
            if (rayHit >= 0) keyIndex = -1;
            hoverIndex = rayHit >= 0 ? rayHit : keyIndex;
            overlay.style.cursor = rayHit >= 0 ? 'pointer' : 'default';
        } else {
            overlay.style.cursor = 'default';
        }
        const anyHover = hoverIndex >= 0;
        cast.forEach((c, i) => {
            if (c.removed) return;
            c.t += dt;
            const target = (chosen ? c === chosen : i === hoverIndex) ? 1 : 0;
            c.hover += (target - c.hover) * (1 - Math.exp(-10 * dt));
            const appear = backOut(T.MathUtils.clamp(c.t / 0.9, 0, 1));
            let scale = Math.max(0.001, appear) * (1 + 0.06 * c.hover);
            if (chosen && c !== chosen) {
                c.leaveT = (c.leaveT || 0) + dt;
                scale *= Math.max(0.001, 1 - c.leaveT / 0.5);
                if (c.leaveT > 0.55) {
                    c.model.visible = false;
                    c.label.visible = false;
                }
            }
            c.model.scale.setScalar(scale);
            c.model.position.y = c.pos.y + Math.max(0, Math.sin(state.time * 5.5)) * 0.05 * c.hover * (chosen ? 0 : 1);
            if (chosen === c) {
                c.turnT = (c.turnT || 0) + dt;
                c.model.rotation.y = c.yaw + Math.PI * smooth(0, 0.6, c.turnT);
            }
            c.model.userData.animate?.(null, dt, {});
            c.ring.material.opacity = (chosen && c !== chosen ? 0 : Math.min(1, c.t * 2)) * (0.18 + 0.72 * c.hover);
            c.ring.scale.setScalar(1 + 0.12 * c.hover * Math.sin(state.time * 4));
            c.disc.material.opacity = 0.12 * c.hover;
            c.label.position.copy(c.pos).add(new T.Vector3(0, c.height + 0.08 * c.hover, 0));
            c.label.quaternion.copy(camera.quaternion);
            c.label.scale.setScalar(1 + 0.22 * c.hover);
            if (c.t > 0.5 && c.name.userData.mode === 'hidden' && !chosen) {
                typography.play(c.name, 'in');
                setTimeout(() => typography.play(c.role, 'in'), 150);
            }
            typography.animateText(c.name, dt);
            typography.animateText(c.role, dt);
            if (!chosen) {
                const dim = anyHover ? 0.4 + 0.6 * c.hover : 1;
                for (const t of [c.name, c.role])
                    if (t.userData.mode === 'shown') t.userData.faceMat.opacity = t.userData.sideMat.opacity = dim;
            }
        });
    }
    return {
        cast,
        get hoverIndex() {
            return hoverIndex;
        },
        set hoverIndex(value) {
            hoverIndex = value;
        },
        get keyIndex() {
            return keyIndex;
        },
        set keyIndex(value) {
            keyIndex = value;
        },
        get chosen() {
            return chosen;
        },
        set chosen(value) {
            chosen = value;
        },
        spawnCast,
        releaseCast,
        updateCast
    };
}
