import { THREE as T } from '../lib/three.js';
import { robotInstance } from '../world/barn-robots.js';
import { buildExos } from '../world/exos-model.js';
import { paintJuno, textSprite } from '../story/story-world.js';
import { createBikeRider } from '../intro/bike-rider.js';
import { splitCow } from '../cows/cow-rig.js';

const srgb = hex => new T.Color(hex).convertSRGBToLinear();

function bannerTexture(text) {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 160;
    const g = c.getContext('2d');
    g.fillStyle = '#2433c9';
    g.fillRect(0, 0, 1024, 160);
    g.fillStyle = '#ffd83a';
    g.fillRect(0, 128, 1024, 32);
    g.font = 'italic 700 86px Fredoka, "Arial Rounded MT Bold", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#ffffff';
    g.fillText(text, 512, 66);
    const tex = new T.CanvasTexture(c);
    tex.encoding = T.sRGBEncoding;
    return tex;
}

function checkerTexture() {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 16;
    const g = c.getContext('2d');
    for (let x = 0; x < 8; x++)
        for (let y = 0; y < 2; y++) {
            g.fillStyle = (x + y) % 2 ? '#111' : '#f4f4f4';
            g.fillRect(x * 8, y * 8, 8, 8);
        }
    const tex = new T.CanvasTexture(c);
    tex.magFilter = T.NearestFilter;
    return tex;
}

/** A galloping cow built from the cow model's rigid parts. */
async function buildCow(coat) {
    const root = new T.Group();
    root.name = 'Race cow';
    const gltf = await new T.GLTFLoader().loadAsync('/cow.glb');
    gltf.scene.updateMatrixWorld(true);
    let black = null;
    if (coat === 'black') {
        black = new T.TextureLoader().load('/cow_black.jpg');
        black.flipY = false;
        black.encoding = T.sRGBEncoding;
    }
    const parts = [];
    gltf.scene.traverse(node => {
        if (!node.isMesh) return;
        const geometry = node.geometry.clone().applyMatrix4(node.matrixWorld);
        if (!geometry.attributes.normal) geometry.computeVertexNormals();
        let material = node.material;
        if (black && material.map) ((material = material.clone()), (material.map = black));
        for (const { part, geometry: piece, pivot } of splitCow(geometry, 'standing')) {
            const mesh = new T.Mesh(piece, material);
            mesh.matrixAutoUpdate = false;
            mesh.castShadow = true;
            mesh.userData = { part, pivot };
            root.add(mesh);
            parts.push(mesh);
        }
    });
    const pivotM = new T.Matrix4(),
        rotM = new T.Matrix4(),
        backM = new T.Matrix4(),
        e = new T.Euler();
    const PHASE = { LF: 0, RF: 0.5, LB: 2.1, RB: 2.6 }; // a gallop: fronts together-ish, backs together-ish
    root.userData.gallop = (gait, amount) => {
        for (const mesh of parts) {
            const { part, pivot } = mesh.userData;
            let pitch = 0;
            if (part in PHASE) pitch = Math.sin(gait + PHASE[part]) * 0.75 * amount;
            else if (part === 'head') pitch = Math.sin(gait * 2) * 0.12 * amount;
            if (!pitch || !pivot) {
                mesh.matrix.identity();
                continue;
            }
            pivotM.makeTranslation(pivot[0], pivot[1], pivot[2]);
            rotM.makeRotationFromEuler(e.set(pitch, 0, 0));
            backM.makeTranslation(-pivot[0], -pivot[1], -pivot[2]);
            mesh.matrix.copy(pivotM).multiply(rotM).multiply(backM);
        }
    };
    return root;
}

// Every marker belongs to this one disposable group. Never clone or tear down
// the campus, the local avatar or the cached robot assets.
export function createRaceScene({ track, campusScene, vehicleId, cow, avatar = null, rider }) {
    const scene = new T.Group();
    scene.name = 'Koeienrace';
    const avatarVisible = avatar?.visible;
    const marks = new T.Group();
    scene.add(marks);

    // Rubber course markers and painted chevrons, batched by colour.
    const dashes = [],
        pads = [],
        arrows = [];
    function place(list, s, offset, w, h, depth, angle = 0, lift = 0) {
        const p = track.at(s, offset);
        const matrix = new T.Matrix4().makeRotationY(p.heading + angle);
        matrix.scale(new T.Vector3(w, h, depth));
        matrix.setPosition(p.x, p.y + h / 2 + 0.025 + lift, p.z);
        list.push(matrix);
    }
    for (let i = 4; i < track.length - 3; i += 4) {
        const here = track.at(i);
        for (const side of [-1, 1]) {
            const edge = side * (here.narrow ? 1.57 : 2.77);
            place(dashes, i, edge, 0.13, 0.025, 1.8);
        }
    }
    for (const pad of track.boosts) {
        const narrow = track.at(pad.s).narrow;
        const offset = pad.side * (narrow ? 0.84 : 1.58);
        place(pads, pad.s, offset, narrow ? 1.54 : 2.1, 0.035, 3.8);
        for (const n of [-1, 0, 1])
            for (const side of [-1, 1]) {
                place(arrows, pad.s + n, offset + side * (narrow ? 0.3 : 0.4), 0.26, 0.02, narrow ? 0.83 : 1.11, side * 0.95, 0.049);
            }
    }
    for (const [list, color] of [
        [dashes, '#fff6ca'],
        [pads, '#1554c0'],
        [arrows, '#ffde20']
    ]) {
        const stamps = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshBasicMaterial({ color: srgb(color) }), list.length);
        list.forEach((m, i) => stamps.setMatrixAt(i, m));
        stamps.frustumCulled = false;
        marks.add(stamps);
    }

    // Start/finish: a checkered line and an arch with the banner.
    const s0 = track.samples[0];
    const lineGeo = new T.PlaneGeometry(track.width, 1.2);
    lineGeo.rotateX(-Math.PI / 2);
    const line = new T.Mesh(lineGeo, new T.MeshBasicMaterial({ map: checkerTexture() }));
    line.rotation.y = Math.atan2(s0.dx, s0.dz);
    line.position.set(s0.x, s0.y + 0.06, s0.z);
    const arch = new T.Group();
    const poleMat = new T.MeshLambertMaterial({ color: srgb('#f2f2ee') });
    for (const side of [-1, 1]) {
        const pole = new T.Mesh(new T.CylinderGeometry(0.18, 0.18, 5.4, 8), poleMat);
        pole.position.set(side * (track.width / 2 + 1), 2.7, 0);
        pole.castShadow = true;
        arch.add(pole);
    }
    const banner = new T.Mesh(
        new T.PlaneGeometry(track.width + 2.4, 1.4),
        new T.MeshBasicMaterial({ map: bannerTexture('KOEIENRACE'), side: T.DoubleSide })
    );
    banner.position.y = 5.1;
    banner.rotation.y = Math.PI; // readable for whoever races towards it
    arch.add(banner);
    arch.position.set(s0.x, s0.y, s0.z);
    arch.rotation.y = Math.atan2(s0.dx, s0.dz);
    marks.add(line, arch);

    // --- Vehicle -------------------------------------------------------------
    const vehicle = new T.Group();
    vehicle.name = 'Race vehicle';
    scene.add(vehicle);
    let bike = null;
    const ready = [];

    if (vehicleId === 'bike') {
        bike = createBikeRider({ name: 'Race bike', profile: rider });
        vehicle.add(bike.rider);
        bike.rider.rotation.y = -Math.PI / 2; // the bike runs along +X
        ready.push(bike.loaded);
    } else if (vehicleId === 'exos') {
        const exos = buildExos();
        exos.rotation.y = -Math.PI / 2; // Exos' front is +X
        vehicle.add(exos);
        ready.push(exos.userData.loaded);
    } else {
        ready.push(
            robotInstance('juno-WebP.glb').then(model => {
                paintJuno(model);
                vehicle.add(model);
            })
        );
    }
    // --- Cow -----------------------------------------------------------------
    let cowModel = null;
    ready.push(
        buildCow(cow.coat).then(model => {
            cowModel = model;
            scene.add(model);
        })
    );
    const cowTag = textSprite(cow.name, { color: '#ffd83a', size: 0.9 });
    cowTag.scale.multiplyScalar(0.8);
    scene.add(cowTag);
    cowTag.material.depthTest = true;

    // --- Spray from the wheels ----------------------------------------------------
    const sprayTex = (() => {
        const cv = document.createElement('canvas');
        cv.width = cv.height = 32;
        const g = cv.getContext('2d');
        const gr = g.createRadialGradient(16, 16, 1, 16, 16, 15);
        gr.addColorStop(0, 'rgba(255,255,255,1)');
        gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr;
        g.fillRect(0, 0, 32, 32);
        return new T.CanvasTexture(cv);
    })();
    const spray = [];
    for (let i = 0; i < 40; i++) {
        const sp = new T.Sprite(new T.SpriteMaterial({ map: sprayTex, transparent: true, depthWrite: false }));
        sp.visible = false;
        scene.add(sp);
        spray.push({ sp, t: 1, life: 1, v: new T.Vector3() });
    }
    let sprayNext = 0;
    const SPRAY = { yard: '#cbbfa8', boost: '#ffc41c' };
    function emit(x, y, z, surface, speed) {
        const color = SPRAY[surface];
        if (!color || speed < 3) return;
        const p = spray[sprayNext++ % spray.length];
        p.t = 0;
        p.life = 0.5 + Math.random() * 0.4;
        p.sp.material.color = srgb(color);
        p.sp.position.set(x + (Math.random() - 0.5) * 0.8, y + 0.2, z + (Math.random() - 0.5) * 0.8);
        p.v.set((Math.random() - 0.5) * 1.5, 1.2 + Math.random(), (Math.random() - 0.5) * 1.5);
        p.sp.visible = true;
    }

    const camPos = new T.Vector3(),
        camLook = new T.Vector3();
    let camPlaced = false;
    let clock = 0,
        gallop = 0;

    return {
        scene,
        ready: Promise.all(ready).then(() => {
            if (avatar) avatar.visible = false;
            campusScene.add(scene);
        }),
        /** Place everything for this frame. */
        update(dt, { player, cowState, camera, surface, intro }) {
            clock += dt;
            const h = player.heading;
            const y = player.y;
            vehicle.position.set(player.x, y, player.z);
            vehicle.rotation.y = h;
            if (bike) {
                const bend = track.at(player.total + 5);
                vehicle.rotation.z = Math.min(1, player.speed / 9) * (0.23 * (player.dx * bend.dz - player.dz * bend.dx) + player.steer * 0.12);
                bike.pose(dt, player.speed, Math.min(1, player.speed / 14));
            }
            if (player.boost > 0) surface = 'boost';
            if (Math.random() < Math.min(1, Math.abs(player.speed) / 10))
                emit(player.x - Math.sin(h) * 1.2, y, player.z - Math.cos(h) * 1.2, surface, Math.abs(player.speed));

            if (cowModel) {
                const cy = y;
                cowModel.position.set(cowState.x, cy, cowState.z);
                cowModel.rotation.y = cowState.heading;
                gallop += cowState.speed * dt * 0.9;
                cowModel.userData.gallop(gallop, Math.min(1, cowState.speed / 6));
                cowModel.position.y += Math.abs(Math.sin(gallop)) * 0.12 * Math.min(1, cowState.speed / 6);
                cowTag.visible = Math.abs(player.total - cowState.s) < 34;
                cowTag.position.set(cowState.x, cy + 2.4, cowState.z);
                if (Math.random() < 0.5) emit(cowState.x, cy, cowState.z, cowState.surface, cowState.speed);
            }
            for (const p of spray) {
                if (!p.sp.visible) continue;
                p.t += dt;
                p.v.y -= 6 * dt;
                p.sp.position.addScaledVector(p.v, dt);
                const k = p.t / p.life;
                p.sp.material.opacity = Math.max(0, 0.8 * (1 - k));
                p.sp.scale.setScalar(0.4 + k * 0.9);
                if (k >= 1) p.sp.visible = false;
            }

            // Follow distance along the road instead of rotating a rigid boom
            // through the barn corners. The opening crane move finishes at GO.
            const large = vehicleId === 'exos';
            const ease = intro * intro * (3 - 2 * intro);
            const back = (large ? 9 : 6.2) + ease * 3;
            const rear = track.at(player.total - back, (player.offset ?? 1) * 0.52 - ease * 2);
            const front = track.at(player.total + 4.5);
            const k = camPlaced ? 1 - Math.exp(-11 * dt) : 1;
            camPlaced = true;
            camPos.lerp(new T.Vector3(rear.x, y + (large ? 4.7 : 3.2) + ease * 3, rear.z), k);
            camLook.lerp(new T.Vector3(front.x, y + (large ? 1.32 : 0.8), front.z), k);
            camera.position.copy(camPos);
            camera.lookAt(camLook);
            const fov = 58 + Math.min(10, player.speed * 0.56) + (player.boost > 0 ? 5 : 0);
            camera.fov += (fov - camera.fov) * (1 - Math.exp(-5 * dt));
            camera.updateProjectionMatrix();
            camera.updateMatrixWorld(true);
            // Keep the gantry from passing through the camera over the line.
            arch.visible = !(player.total > 0 && player.total < back + 2);
        },
        snapCamera() {
            camPlaced = false;
        },
        dispose() {
            if (avatar) avatar.visible = avatarVisible;
            campusScene.remove(scene);
            if (!bike) scene.remove(vehicle);
            scene.traverse(o => {
                if (o.isMesh || o.isSprite) {
                    if (!o.isSprite) o.geometry?.dispose?.();
                    const mats = Array.isArray(o.material) ? o.material : [o.material];
                    for (const mt of mats) {
                        mt?.map?.dispose?.();
                        mt?.dispose?.();
                    }
                }
            });
        }
    };
}
