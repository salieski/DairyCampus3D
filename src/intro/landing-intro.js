import { createLandingCast } from './landing-cast.js';
import { createLandingClouds } from './landing-clouds.js';
import { createLandingTypography } from './landing-typography.js';
import { THREE as T } from '../lib/three.js';
import fontData from '../fonts/helvetiker-bold.js';
import { HERO } from '../data/staff-characters.js';

const LOGO_URL = '/receptie-logo.glb?v=1';
const DIVE_SECONDS = 4.65;
const SKY_COLOR = new T.Color(0xb9d3e3);
const font = new T.Font(fontData);

const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const smooth = (a, b, t) => {
    const x = T.MathUtils.clamp((t - a) / (b - a), 0, 1);
    return x * x * (3 - 2 * x);
};
const backOut = t => {
    const c = 1.6;
    return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
};
const srgb = h => new T.Color(h).convertSRGBToLinear();

const typography = createLandingTypography({
    font,
    backOut,
    srgb
});

export function createLandingIntro({ scene, camera, campus, overlay, onChoose, onMenu }) {
    const root = new T.Group();
    root.name = 'Landing sky intro';
    scene.add(root);

    const rec = campus.layout.reception || {};
    const [fx, fz] = rec.frontCenter || [0, 50];
    const [nx, nz] = rec.frontNormal || [0, 1];
    const N = new T.Vector3(nx, 0, nz);
    const S = new T.Vector3(-nz, 0, nx);
    const front = new T.Vector3(fx, 0, fz);
    const logoGuess = new T.Vector3(3.1, 4.4, 57.0);
    const focus = front.clone().lerp(logoGuess.clone().setY(0), 0.5).setY(3.6);

    const end = {
        pos: logoGuess.clone().addScaledVector(N, 11.6).setY(4.05),
        look: logoGuess.clone()
    };
    const chooseShot = {
        pos: focus.clone().addScaledVector(N, 14.2).setY(2.35),
        look: focus.clone().addScaledVector(N, 8.6).setY(1.45)
    };
    const standBase = focus.clone().addScaledVector(N, 9).setY(0);
    const start = { pos: focus.clone().addScaledVector(N, 230).addScaledVector(S, -120).setY(205) };
    start.look = start.pos.clone().addScaledVector(N, -60).addScaledVector(S, 30).setY(198);
    let path = new T.CubicBezierCurve3(
        start.pos,
        start.pos.clone().lerp(focus, 0.35).setY(185),
        focus.clone().addScaledVector(N, 70).addScaledVector(S, -12).setY(40),
        end.pos
    );

    const clouds = createLandingClouds({
        root,
        N,
        S,
        start,
        state: {
            get path() {
                return path;
            }
        }
    });

    const overlayScene = new T.Scene();
    overlayScene.add(new T.HemisphereLight(0xffffff, 0x8aa08c, 0.8));
    const key = new T.DirectionalLight(0xfff4e0, 0.95);
    overlayScene.add(key, key.target);
    const glow = new T.PointLight(0xfff3d6, 0, 40, 2);
    overlayScene.add(glow);

    const hud = new T.Group();
    overlayScene.add(hud);
    const WHITE = '#f7f5ec',
        DEEP = '#1f3a29',
        GREEN = '#7fd35f',
        GREEN_SIDE = '#1d5a2b';
    const line2 = typography.blockText('DIGITAL TWIN', { size: 0.92, face: GREEN, side: GREEN_SIDE, seed: 2 });
    const cue = typography.blockText('KLIK OM TE BEGINNEN', { size: 0.42, face: WHITE, side: DEEP, seed: 3 });
    line2.position.y = -1.5;
    cue.position.y = -4.25;
    hud.add(line2, cue);
    const arrow = typography.chevron(GREEN);
    arrow.position.y = -5.15;
    arrow.visible = false;
    hud.add(arrow);
    const barTrack = new T.Mesh(
        new T.BoxGeometry(8, 0.16, 0.16),
        new T.MeshStandardMaterial({ color: srgb(WHITE), transparent: true, opacity: 0.35 })
    );
    const barFill = new T.Mesh(
        new T.BoxGeometry(8, 0.22, 0.22),
        new T.MeshStandardMaterial({
            color: srgb(GREEN),
            emissive: srgb(GREEN).multiplyScalar(0.35),
            transparent: true
        })
    );
    barTrack.position.y = barFill.position.y = -4.25;
    hud.add(barTrack, barFill);

    const arriveHud = new T.Group();
    overlayScene.add(arriveHud);
    const inspire = typography.blockText('INSPIRE TO', { size: 1.0, face: WHITE, side: DEEP, seed: 4 });
    const create = typography.blockText('CREATE.', { size: 1.85, face: GREEN, side: GREEN_SIDE, seed: 5 });
    inspire.position.y = 6.0;
    create.position.y = 3.9;
    arriveHud.add(inspire, create);
    const texts = [line2, cue, inspire, create];

    const cast = createLandingCast({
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
        roster: [HERO],
        getPointer: () => pointer,
        state: {
            get phase() {
                return phase;
            },
            get time() {
                return time;
            }
        }
    });

    const logo = new T.Group();
    logo.name = 'Landing logo (Receptie_Logo copy)';
    logo.visible = false;
    overlayScene.add(logo);
    function moveLogoToWorld() {
        if (logo.parent === root) return;
        root.add(logo);
        root.add(glow);
    }
    const facadeGrey = new T.Color(0.2, 0.2196, 0.251);
    const logoMats = [];
    const logoReady = new T.GLTFLoader()
        .loadAsync(LOGO_URL)
        .then(gltf => {
            gltf.scene.traverse(n => {
                if (!n.isMesh) return;
                const name = n.material.name;
                const hero = srgb(name === 'Logo_Dairy' ? '#78a83e' : name === 'Logo_Campus' ? '#f1f4ec' : '#00536b');
                n.material = new T.MeshStandardMaterial({
                    color: hero.clone(),
                    roughness: 0.32,
                    metalness: 0.2,
                    emissive: hero.clone().multiplyScalar(name === 'Logo_Plate' ? 0.35 : 0.22)
                });
                n.material.userData.hero = hero;
                logoMats.push(n.material);
            });
            logo.add(gltf.scene);
            logo.userData.born = 0;
            logo.visible = true;
        })
        .catch(err => console.warn('Landing logo unavailable', err));

    let phase = 'sky';
    let time = 0;
    let diveT = 0;
    let arriveT = 0;
    let leaveT = 0;
    let finalPose = null;
    let diveFrom = null;
    let cueShown = false;
    let continued = false;
    let pickingEnabled = false;
    const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
    const baseFov = camera.fov;
    const look = start.look.clone();
    const tmpQ = new T.Quaternion();
    const logoFront = N.clone();

    window.addEventListener(
        'pointermove',
        e => {
            pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
            pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
        },
        { passive: true }
    );

    function setPhase(p) {
        phase = p;
        overlay.dataset.phase = p;
    }

    function computeFinalPose() {
        const mesh = campus.receptionLogo;
        if (!mesh) return null;
        mesh.updateWorldMatrix(true, false);
        const box = new T.Box3().setFromObject(mesh);
        return { pos: box.getCenter(new T.Vector3()), quat: mesh.getWorldQuaternion(new T.Quaternion()) };
    }

    function placeHud(group, dist, lift = 0) {
        const fwd = new T.Vector3();
        camera.getWorldDirection(fwd);
        const up = new T.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
        group.position.copy(camera.position).addScaledVector(fwd, dist).addScaledVector(up, lift);
        group.quaternion.copy(camera.quaternion);
        group.scale.setScalar((T.MathUtils.clamp(camera.aspect / 1.55, 0.42, 1) * dist) / 20);
    }

    function heroPose(dist, lift, scale, spin) {
        const fwd = new T.Vector3();
        camera.getWorldDirection(fwd);
        const up = new T.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
        const right = new T.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
        const fit = T.MathUtils.clamp(camera.aspect / 1.55, 0.42, 1);
        const pos = camera.position.clone().addScaledVector(fwd, dist).addScaledVector(up, lift);
        const toCam = camera.position.clone().sub(pos).setY(0).normalize();
        const yaw = Math.atan2(toCam.x, toCam.z) - Math.atan2(logoFront.x, logoFront.z) + spin;
        const quat = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), yaw);
        const pitch = Math.asin(T.MathUtils.clamp(-fwd.y, -1, 1));
        quat.premultiply(tmpQ.setFromAxisAngle(right, -pitch * 0.85));
        return { pos, quat, scale: scale * fit };
    }

    function settleLogo() {
        if (!finalPose || !logoMats.length) {
            if (campus.receptionLogo) campus.receptionLogo.visible = true;
            return false;
        }
        // Hand off to the relief built into the facade at the end of the dive.
        logo.visible = false;
        logo.userData.settled = true;
        campus.receptionLogo.visible = true;
        return true;
    }

    function updateSkyCopy(dt) {
        const p = campus.loaded ? 1 : campus.loadProgress || 0;
        barFill.scale.x = Math.max(0.001, THREE_lerp(barFill.scale.x, p, 1 - Math.exp(-6 * dt)));
        barFill.position.x = -4 * (1 - barFill.scale.x);
        const barFade = cueShown ? Math.max(0, barTrack.material.opacity - dt * 1.5) : 0.35;
        barTrack.material.opacity = barFade;
        barFill.material.opacity = cueShown ? Math.max(0, barFill.material.opacity - dt * 3) : 1;
        if (campus.loaded && !cueShown && barFill.scale.x > 0.985) {
            cueShown = true;

            arrow.userData.t = 0;
        }
        if (arrow.visible) {
            arrow.userData.t = (arrow.userData.t || 0) + dt;
            const k = Math.min(1, arrow.userData.t / 0.6);
            arrow.material.opacity = k;
            arrow.position.y = -5.15 + Math.sin(time * 3.2) * 0.18 - (1 - k) * 0.5;
            arrow.rotation.y = Math.sin(time * 1.4) * 0.35;
        }
    }
    const THREE_lerp = T.MathUtils.lerp;
    function settleLogoWhenReady() {
        Promise.all([campus.ready, logoReady])
            .then(() => {
                if (logo.userData.settled) return;
                finalPose = finalPose || computeFinalPose();
                settleLogo();
            })
            .catch(() => {});
    }

    const api = {
        get phase() {
            return phase;
        },
        begin() {
            root.visible = true;
            setPhase('sky');
            scene.fog = new T.Fog(SKY_COLOR, 40, 620);
            camera.position.copy(start.pos);
            camera.lookAt(start.look);
            setTimeout(() => typography.play(line2, 'in'), 350);
        },
        descend() {
            if (phase === 'sky') setPhase(campus.loaded ? 'dive' : 'queued');
            else if (phase === 'choose') {
                const i = cast.hoverIndex >= 0 ? cast.hoverIndex : cast.keyIndex;
                if (i >= 0) api.choose(i);
            }
        },
        navigate(dir) {
            if (phase !== 'choose' || !cast.cast.length) return;
            cast.keyIndex =
                cast.keyIndex < 0
                    ? dir > 0
                        ? cast.cast.length - 1
                        : 0
                    : T.MathUtils.clamp(cast.keyIndex - dir, 0, cast.cast.length - 1);
        },
        enablePicking() {
            if (pickingEnabled) return;
            pickingEnabled = true;
            cast.spawnCast();
            setTimeout(() => {
                if (cast.cast[0]) api.choose(0);
            }, 1700);
        },
        choose(i) {
            if (phase !== 'choose' || !pickingEnabled || cast.chosen || !cast.cast[i]) return;
            cast.chosen = cast.cast[i];
            cast.hoverIndex = i;
            [inspire, create].forEach(t => t.visible && typography.play(t, 'out'));
            cast.cast.forEach(c => {
                if (c !== cast.chosen) {
                    typography.play(c.name, 'out');
                    typography.play(c.role, 'out');
                }
            });
            setTimeout(() => {
                typography.play(cast.chosen.name, 'out');
                typography.play(cast.chosen.role, 'out');
            }, 450);
            onChoose?.(cast.chosen.profile, cast.chosen.pos.clone(), cast.chosen.yaw + Math.PI);
        },
        releaseChosen() {
            if (cast.chosen) {
                cast.chosen.removed = false;
                cast.releaseCast(false);
            }
        },
        skip() {
            if (phase === 'arrived' || phase === 'choose' || phase === 'leaving' || phase === 'done') return;
            diveT = Math.max(diveT, 0.999);
            setPhase(campus.loaded ? 'dive' : 'queued');
        },
        update(dt) {
            time += dt;
            const pe = 1 - Math.exp(-3 * dt);
            pointer.sx += (pointer.x - pointer.sx) * pe;
            pointer.sy += (pointer.y - pointer.sy) * pe;
            texts.forEach(t => typography.animateText(t, dt));

            if (phase === 'queued' && campus.loaded) setPhase('dive');
            if (!finalPose && campus.loaded) {
                finalPose = computeFinalPose();
                if (finalPose && logoMats.length) campus.receptionLogo.visible = false;
            }
            clouds.clouds.position.x = Math.sin(time * 0.05) * 6;
            clouds.clouds.position.z = Math.cos(time * 0.04) * 4;
            key.position.copy(camera.position).add(new T.Vector3(30, 60, 20));
            key.target.position.copy(camera.position).add(camera.getWorldDirection(new T.Vector3()).multiplyScalar(20));

            if (phase === 'sky' || phase === 'queued') {
                const drift = new T.Vector3(
                    Math.sin(time * 0.21) * 1.6 + pointer.sx * 2.5,
                    Math.sin(time * 0.33) * 0.8 - pointer.sy * 1.2,
                    0
                );
                const p = start.pos
                    .clone()
                    .addScaledVector(S, drift.x)
                    .add(new T.Vector3(0, drift.y, 0));
                camera.position.lerp(p, 1 - Math.exp(-2 * dt));
                look.lerp(start.look, 1 - Math.exp(-2 * dt));
                camera.lookAt(look);
                camera.fov += (baseFov - camera.fov) * pe;
                camera.updateProjectionMatrix();
                placeHud(hud, 20);
                hud.rotateY(Math.sin(time * 0.5) * 0.04);
                hud.rotateX(Math.sin(time * 0.37) * 0.025);
                updateSkyCopy(dt);

                if (logo.visible) {
                    logo.userData.born += dt;
                    const k = backOut(T.MathUtils.clamp(logo.userData.born / 1.6, 0, 1));
                    const pose = heroPose(
                        20,
                        1.2 + (1 - k) * -4,
                        2.1 * Math.max(0.001, k),
                        Math.sin(time * 0.6) * 0.22 + (1 - k) * 2.2
                    );
                    pose.pos.y += Math.sin(time * 1.1) * 0.25;
                    logo.position.copy(pose.pos);
                    logo.quaternion.copy(pose.quat);
                    logo.scale.setScalar(pose.scale);
                    glow.position
                        .copy(pose.pos)
                        .addScaledVector(
                            new T.Vector3(1, 0, 0).applyQuaternion(camera.quaternion),
                            Math.sin(time * 0.8) * 6
                        )
                        .add(new T.Vector3(0, 2, 0))
                        .addScaledVector(camera.position.clone().sub(pose.pos).normalize(), 9);
                    glow.intensity = 1.1;
                }
                return;
            }

            if (phase === 'dive') {
                if (!diveFrom) {
                    const fwd = camera.getWorldDirection(new T.Vector3());
                    diveFrom = { pos: camera.position.clone(), look: look.clone(), fwd, fov: camera.fov };
                    path = new T.CubicBezierCurve3(
                        diveFrom.pos.clone(),
                        diveFrom.pos
                            .clone()
                            .addScaledVector(fwd.clone().setY(0).normalize(), 45)
                            .setY(diveFrom.pos.y - 12),
                        path.v2.clone(),
                        path.v3.clone()
                    );
                }
                if (diveT === 0 || (line2.userData.mode !== 'out' && line2.userData.mode !== 'hidden')) {
                    [line2, cue].forEach(t => t.visible && typography.play(t, 'out'));
                    arrow.userData.leaving = true;
                }
                diveT = Math.min(1, diveT + dt / DIVE_SECONDS);
                const e = ease(diveT);
                const p = path.getPointAt(e);
                const lookAhead = path.getPointAt(Math.min(1, e + 0.06));
                const aheadDir = lookAhead.clone().sub(p).normalize();
                const skyDir = diveFrom.look.clone().sub(diveFrom.pos).normalize();
                const dir = skyDir.lerp(aheadDir, smooth(0, 0.22, e)).normalize();
                look.copy(
                    p
                        .clone()
                        .addScaledVector(dir, 40)
                        .lerp(end.look, smooth(0.55, 0.97, e))
                );
                camera.position.copy(p);
                camera.lookAt(look);
                const speed = Math.sin(Math.min(1, e) * Math.PI);
                camera.fov = THREE_lerp(diveFrom.fov, baseFov, smooth(0, 0.15, e)) + speed * 9;
                camera.updateProjectionMatrix();
                overlay.style.setProperty('--speed', speed.toFixed(3));
                scene.fog.near = THREE_lerp(40, 220, smooth(0.5, 1, e));
                scene.fog.far = THREE_lerp(620, 950, smooth(0.5, 1, e));
                scene.fog.color.copy(SKY_COLOR).lerp(new T.Color(0xdce3d5), smooth(0.5, 1, e));

                placeHud(hud, 20);
                if (arrow.visible) {
                    arrow.material.opacity = Math.max(0, arrow.material.opacity - dt * 3);
                    arrow.position.z += dt * 30;
                    if (arrow.material.opacity === 0) arrow.visible = false;
                }
                barTrack.visible = barFill.visible = false;

                if (logo.visible) {
                    const ride = heroPose(20 - smooth(0, 0.6, e) * 6, 3.9 - smooth(0.2, 0.6, e) * 2.4, 2.1, 0);
                    const f = smooth(0.62, 1, e);
                    if (finalPose && f > 0) {
                        if (f > 0.15) moveLogoToWorld();
                        logo.position.lerpVectors(ride.pos, finalPose.pos, f);
                        logo.position.y += Math.sin(f * Math.PI) * 2.5;
                        logo.quaternion.slerpQuaternions(ride.quat, finalPose.quat, Math.min(1, backOut(f)));
                        logo.scale.setScalar(THREE_lerp(ride.scale, 1, f));
                    } else {
                        logo.position.copy(ride.pos);
                        logo.quaternion.copy(ride.quat);
                        logo.scale.setScalar(ride.scale);
                    }
                    const g = smooth(0.8, 1, e);
                    glow.intensity = 1.1 * (1 - g);
                    glow.position
                        .copy(logo.position)
                        .add(new T.Vector3(0, 1.5, 0))
                        .addScaledVector(N, 4);
                }
                if (diveT >= 1) {
                    if (finalPose) {
                        logo.position.copy(finalPose.pos);
                        logo.quaternion.copy(finalPose.quat);
                        logo.scale.setScalar(1);
                    }
                    settleLogo();
                    glow.intensity = 0;
                    overlay.style.setProperty('--speed', '0');
                    camera.fov = baseFov;
                    camera.updateProjectionMatrix();
                    arriveT = 0;
                    setPhase('arrived');

                }
                return;
            }

            if (phase === 'arrived') {
                arriveT += dt;
                const a = Math.sin(time * 0.15) * 0.05 - pointer.sx * 0.03;
                const off = end.pos
                    .clone()
                    .sub(end.look)
                    .applyAxisAngle(new T.Vector3(0, 1, 0), a);
                const p = end.look.clone().add(off);
                p.y -= pointer.sy * 0.25;
                camera.position.lerp(p, 1 - Math.exp(-2 * dt));
                look.lerp(end.look, 1 - Math.exp(-2 * dt));
                camera.lookAt(look);
                placeHud(arriveHud, 14);
                arriveHud.rotateY(Math.sin(time * 0.5) * 0.035);
                if (arriveT > 2.4) {
                    setPhase('choose');
                    [inspire, create].forEach(t => t.visible && typography.play(t, 'out'));
                    onMenu?.();
                }
                return;
            }

            if (phase === 'choose') {
                const k = 1 - Math.exp(-1.6 * dt);
                const a = Math.sin(time * 0.15) * 0.03 - pointer.sx * 0.02;
                const off = chooseShot.pos
                    .clone()
                    .sub(chooseShot.look)
                    .applyAxisAngle(new T.Vector3(0, 1, 0), a);
                const p = chooseShot.look.clone().add(off);
                p.y -= pointer.sy * 0.12;
                camera.position.lerp(p, k);
                look.lerp(chooseShot.look, k);
                camera.lookAt(look);
                placeHud(arriveHud, 14);
                arriveHud.rotateY(Math.sin(time * 0.5) * 0.02);
                cast.updateCast(dt);
                return;
            }

            if (phase === 'leaving') {
                leaveT += dt;
                placeHud(arriveHud, 14);
                cast.updateCast(dt);
                if (leaveT > 1.4 && !cast.cast.some(c => c === cast.chosen && !c.removed)) api.finish();
            }
        },
        leave() {
            if (phase === 'done' || phase === 'leaving') return;
            continued = true;
            leaveT = 0;
            [inspire, create, line2, cue].forEach(
                t => t.visible && t.userData.mode !== 'out' && typography.play(t, 'out')
            );
            if (!logo.userData.settled) settleLogoWhenReady();
            setPhase('leaving');
        },
        finish() {
            setPhase('done');
            cast.releaseCast(false);
            root.visible = false;
            texts.forEach(t => {
                t.visible = false;
                t.userData.mode = 'hidden';
            });
            if (!logo.userData.settled) {
                logo.visible = false;
                settleLogoWhenReady();
            }
            camera.fov = baseFov;
            camera.updateProjectionMatrix();
        },
        standFor(id) {
            const entry = cast.cast.find(c => c.profile.id === id);
            return entry ? { pos: entry.pos.clone(), yaw: entry.yaw } : null;
        },
        controlsTarget: () => look.clone(),
        renderOverlay(renderer) {
            if (phase === 'done') return;
            const auto = renderer.autoClear;
            renderer.autoClear = false;
            renderer.clearDepth();
            renderer.render(overlayScene, camera);
            renderer.autoClear = auto;
        },
        logoReady
    };
    return api;
}
