import { THREE as T } from '../lib/three.js';
import { SkeletonUtils } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { robotInstance } from '../world/barn-robots.js';
import { createFeedRobots } from './feed-robots.js';
import { SPOTS, JUNO_PRACTICE_ROUTE, JUNO_EVA_ROUND } from './places.js';
import { routeLength, routePoint } from './juno-taming.js';
import { robotDetail, exosStation } from '../world/machine-detail.js';
import { buildExos } from '../world/exos-model.js';

// Everything the story adds to the world: Juno as an actor, the two
// Triomatics on their rail, a stand-in Exos, Isabel's parked bike, the gag
// cows, pop-up text and the subtle outline on info objects. Models that fail
// to load leave an invisible group behind; the story never waits on them.

const SUN_FONT = 'Fredoka, "Baloo 2", "Arial Rounded MT Bold", Inter, sans-serif';
const srgb = hex => new T.Color(hex).convertSRGBToLinear();
const OUTLINE = new T.MeshBasicMaterial({ color: srgb('#ffd83a'), side: T.BackSide, transparent: true, opacity: 0.75, depthWrite: false });

export const JUNO_STATES = Object.freeze(['NORMAL_AUTONOMOUS', 'PARKED', 'PANIC', 'TAMING', 'CALM', 'FREE_ROAM']);

/** Pop-up comic text ("BEEP?!", "TOK TOK", "BOOM!") as a camera-facing sprite. */
export function textSprite(text, { color = '#ffffff', stroke = '#141d7a', size = 1, burst = null } = {}) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const g = canvas.getContext('2d');
    if (burst) {
        g.fillStyle = burst;
        g.beginPath();
        for (let i = 0; i < 28; i++) {
            const a = (i / 28) * Math.PI * 2;
            const r = i % 2 ? 0.62 : 0.98;
            g.lineTo(256 + Math.cos(a) * 250 * r, 128 + Math.sin(a) * 124 * r);
        }
        g.closePath();
        g.fill();
    }
    g.font = `italic 700 ${text.length > 6 ? 96 : 120}px ${SUN_FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = 18;
    g.strokeStyle = stroke;
    g.strokeText(text, 256, 132);
    g.fillStyle = color;
    g.fillText(text, 256, 132);
    const texture = new T.CanvasTexture(canvas);
    texture.encoding = T.sRGBEncoding;
    const sprite = new T.Sprite(new T.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, depthTest: false }));
    sprite.scale.set(2 * size, size, 1);
    sprite.renderOrder = 30;
    return sprite;
}

/**
 * A thin yellow back-face hull around every mesh of `object`: the subtle
 * "you can look at this" outline. Each hull grows about its own mesh centre so
 * pieces stay put; returns a handle whose `visible` toggles all of them.
 */
function outlineOf(object, grow = 0.035) {
    const hulls = [];
    object.traverse(o => {
        if (!o.isMesh || o.userData.outline) return;
        o.geometry.computeBoundingBox();
        const c = o.geometry.boundingBox.getCenter(new T.Vector3());
        const hull = new T.Mesh(o.geometry, OUTLINE);
        hull.userData.outline = true;
        hull.scale.setScalar(1 + grow);
        hull.position.copy(c).multiplyScalar(-grow);
        hull.raycast = () => {};
        hull.visible = false;
        hulls.push([o, hull]);
    });
    hulls.forEach(([o, hull]) => o.add(hull));
    return {
        set visible(on) {
            hulls.forEach(([, hull]) => (hull.visible = on));
        }
    };
}

function box(parent, material, w, h, d, x, y, z) {
    const mesh = new T.Mesh(new T.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
}

/** A plain wooden-handled hammer for the hammer cow. */
function buildHammer() {
    const g = new T.Group();
    const wood = new T.MeshStandardMaterial({ color: srgb('#b98a52'), roughness: 0.8 });
    const steel = new T.MeshStandardMaterial({ color: srgb('#6f777d'), roughness: 0.4, metalness: 0.6 });
    box(g, wood, 0.08, 1.1, 0.08, 0, 0.55, 0);
    box(g, steel, 0.42, 0.22, 0.22, 0, 1.15, 0);
    return g;
}

const COW_URL = '/cow.glb';
let cowTemplate = null;
function loadCow() {
    cowTemplate ||= new T.GLTFLoader().loadAsync(COW_URL).then(gltf => {
        gltf.scene.traverse(n => {
            if (n.isMesh) n.castShadow = n.receiveShadow = true;
        });
        return gltf.scene;
    });
    return cowTemplate;
}

/**
 * The campus Juno as photographed: charcoal hood, dusty cream body and
 * bumper hoop, a grey bolted steel band at the floor (the GLB ships red).
 * Materials are cloned, so the cached model stays as it was.
 */
export function paintJuno(model) {
    const tint = (m, hex, roughness, metalness = 0) => {
        m.color = srgb(hex);
        m.roughness = roughness;
        m.metalness = metalness;
    };
    const lowest = new T.Box3().setFromObject(model).min.y;
    model.traverse(mesh => {
        if (!mesh.isMesh) return;
        const top = new T.Box3().setFromObject(mesh).max.y - lowest;
        const paint = m0 => {
            const m = m0.clone();
            if (m.name === 'kap') (m.map = null), tint(m, '#3a3e41', 0.6);
            else if (m.name === 'aluminium' && top < 0.9) tint(m, '#d9cba6', 0.85);
            else if (m.name === 'rubber') tint(m, '#d2c29a', 0.9);
            else if (m.name === 'lak_beige') tint(m, '#d8ccae', 0.85);
            else if (m.name === 'plastic_rood') top < 0.5 ? tint(m, '#74787b', 0.5, 0.5) : tint(m, '#34383a', 0.5);
            else if (m.name === 'rubber.001') tint(m, '#3a3d3f', 0.8);
            else if (m.name === 'veegstrip') m.color = srgb('#8f9396');
            else if (m.name === '' && m.color) m.color = srgb('#8d9194');
            return m;
        };
        mesh.material = Array.isArray(mesh.material) ? mesh.material.map(paint) : paint(mesh.material);
    });
}

export function createStoryWorld({ scene, groundHeight = () => 0, collision = null }) {
    const root = new T.Group();
    root.name = 'Story world';
    scene.add(root);
    const ground = (x, z) => {
        const y = groundHeight(x, z);
        return Number.isFinite(y) ? y : 0;
    };
    const pops = [];
    const outlines = new Map(); // id -> hull

    // --- Juno -------------------------------------------------------------
    const details = [];
    const juno = {
        root: new T.Group(),
        state: 'PARKED',
        heading: 0,
        speed: 0,
        s: 0,
        dir: 1,
        route: JUNO_PRACTICE_ROUTE,
        t: 0,
        wobble: 0,
        beepClock: 0,
        beepEvery: Infinity,
        onBeep: null,
        loaded: false
    };
    juno.root.name = 'Juno (story)';
    root.add(juno.root);
    robotInstance('juno-WebP.glb')
        .then(model => {
            paintJuno(model);
            juno.root.add(model);
            juno.model = model;
            details.push(robotDetail(juno.root,model,true));
            juno.loaded = true;
            outlines.set('juno', outlineOf(model, 0.05));
        })
        .catch(error => console.warn('Juno model unavailable; the story continues without it.', error));

    function placeJuno(x, z, heading = juno.heading) {
        juno.root.position.set(x, ground(x, z), z);
        juno.heading = heading;
        juno.root.rotation.y = heading;
    }

    function setJunoState(state, { route, at } = {}) {
        if (!JUNO_STATES.includes(state)) return;
        juno.state = state;
        juno.t = 0;
        juno.wobble = 0;
        juno.root.rotation.z = juno.root.rotation.x = 0;
        if (route) juno.route = route;
        if (state === 'NORMAL_AUTONOMOUS') juno.route = route || JUNO_PRACTICE_ROUTE;
        if (state === 'PANIC' || state === 'CALM' || state === 'FREE_ROAM') juno.route = route || JUNO_EVA_ROUND;
        juno.s = 0;
        juno.dir = 1;
        juno.beepEvery = state === 'PANIC' ? 0.35 : state === 'TAMING' ? 0.6 : Infinity;
        if (at) placeJuno(at.x, at.z, at.yaw ?? juno.heading);
        else if (state !== 'TAMING' && state !== 'PARKED') {
            const p = routePoint(juno.route, 0);
            placeJuno(p.x, p.z, p.heading);
        }
    }

    function updateJuno(dt, player) {
        juno.t += dt;
        const { state } = juno;
        if (state === 'NORMAL_AUTONOMOUS' || state === 'CALM' || state === 'FREE_ROAM') {
            const speed = state === 'NORMAL_AUTONOMOUS' ? 0.55 : 0.8;
            const length = routeLength(juno.route);
            const closed = juno.route.length > 2 && juno.route[0][0] === juno.route.at(-1)[0] && juno.route[0][1] === juno.route.at(-1)[1];
            juno.s += speed * dt * juno.dir;
            if (closed) juno.s = ((juno.s % length) + length) % length;
            else if (juno.s > length || juno.s < 0) {
                juno.dir *= -1;
                juno.s = Math.max(0, Math.min(length, juno.s));
            }
            const p = routePoint(juno.route, juno.s);
            const heading = juno.dir > 0 ? p.heading : p.heading + Math.PI;
            const turn = Math.atan2(Math.sin(heading - juno.heading), Math.cos(heading - juno.heading));
            placeJuno(p.x, p.z, juno.heading + turn * (1 - Math.exp(-3 * dt)));
            // Juno waits politely when someone stands in its way.
            if (player && Math.hypot(player.x - p.x, player.z - p.z) < 1.1) juno.s -= speed * dt * juno.dir;
        } else if (state === 'PANIC') {
            // Zigzags along its round, spinning now and then.
            juno.s += 1.6 * dt;
            const length = routeLength(juno.route);
            juno.s %= length;
            const p = routePoint(juno.route, juno.s);
            const zig = Math.sin(juno.t * 5.3) * 0.4;
            const nx = Math.cos(p.heading), nz = -Math.sin(p.heading);
            const spin = Math.sin(juno.t * 0.9) > 0.85 ? juno.t * 9 : 0;
            placeJuno(p.x + nx * zig, p.z + nz * zig, p.heading + zig * 0.6 + spin);
            juno.root.rotation.z = Math.sin(juno.t * 17) * 0.05;
        }
        // Keep the player from walking through it.
        if (player && state !== 'TAMING') {
            const dx = player.x - juno.root.position.x, dz = player.z - juno.root.position.z;
            const d = Math.hypot(dx, dz);
            if (d < 0.75 && d > 1e-4) {
                player.x = juno.root.position.x + (dx / d) * 0.75;
                player.z = juno.root.position.z + (dz / d) * 0.75;
            }
        }
        if (Number.isFinite(juno.beepEvery)) {
            juno.beepClock += dt;
            if (juno.beepClock > juno.beepEvery) {
                juno.beepClock = 0;
                juno.onBeep?.(state);
            }
        }
    }

    // --- Triomatics, Exos, bike --------------------------------------------
    const triomatics = [SPOTS.triomaticA, SPOTS.triomaticB].map((spot, i) => {
        const g = new T.Group();
        g.name = `Triomatic ${i + 1} (story)`;
        g.position.set(spot.x, ground(spot.x, spot.z), spot.z);
        g.rotation.y = spot.yaw;
        root.add(g);
        robotInstance('triomatic-hp2-300.glb')
            .then(model => {
                g.add(model);
                details.push(robotDetail(g,model));
                g.userData.height = model.userData.dimensions?.[1] ?? 2.91;
                if (i === 0) outlines.set('triomatic', outlineOf(model, 0.03));
            })
            .catch(() => {});
        return { root: g };
    });
    // They hang from the rail over the feed alley and feed the RIC bins in turns.
    const feedRobots = createFeedRobots({
        robots: triomatics,
        pop: (text, at) => pop(text, new T.Vector3(at.x, at.y, at.z), { color: '#ffd83a', size: 0.45, life: 0.9 }),
        puff: (at, kind) =>
            puff(new T.Vector3(at.x, at.y, at.z), kind === 'dose'
                ? { color: '#b99a52', size: 0.35, life: 0.9, vel: new T.Vector3(0, -1.1, 0) }
                : { color: '#c7b27a', size: 0.6, life: 1.1, vel: new T.Vector3(0, -0.5, 0) })
    });
    let feedPeople = () => [];

    const exos = buildExos();
    root.add(exos);
    const docks = { eva: SPOTS.exos, praktijkstal: SPOTS.exosPraktijk };
    const machine = {root:exos, exos:true, width:2.45, length:5.6, offset:-.35, wheels:[]};
    function parkExos(variant) {
        const spot = docks[variant] || docks.eva;
        exos.position.set(spot.x, ground(spot.x, spot.z), spot.z);
        exos.rotation.y = spot.yaw;
        const x=spot.x+machine.offset*Math.cos(spot.yaw), z=spot.z-machine.offset*Math.sin(spot.yaw);
        if(machine.collider) machine.collider.park(x,exos.position.y,z,spot.yaw);
        else machine.collider=collision?.vehicle({x,z,yaw:spot.yaw,halfWidth:2.8,halfDepth:1.225,bottom:.18,top:2.73},'exos');
    }
    parkExos('eva');
    exos.userData.loaded.then(() => {
        if (!exos.children.length) return;
        outlines.set('exos', outlineOf(exos, 0.02));
        machine.doors=exosStation(exos);
    });

    const bike = new T.Group();
    bike.name = 'Isabel’s bike (parked)';
    bike.visible = false;
    root.add(bike);
    new T.GLTFLoader()
        .loadAsync('/bicycle.glb?v=1')
        .then(gltf => {
            // The size Tony rides it at in the intro (bike-path.js fitBikeScale with his legs).
            gltf.scene.scale.setScalar(0.94);
            gltf.scene.traverse(o => o.isMesh && (o.castShadow = o.receiveShadow = true));
            bike.add(gltf.scene);
        })
        .catch(() => {});
    const { bikeParked } = SPOTS;
    bike.position.set(bikeParked.x, ground(bikeParked.x, bikeParked.z), bikeParked.z);
    // Leaning onto its stand: a roll about its length (its wheels touch the ground on
    // that axis), not a pitch, which sank the rear wheel into the paving.
    bike.rotation.order = 'YXZ';
    bike.rotation.set(0.12, bikeParked.yaw, 0);

    // --- Gag cows ----------------------------------------------------------
    function spawnCow(name) {
        const g = new T.Group();
        g.name = name;
        g.visible = false;
        root.add(g);
        loadCow()
            .then(template => g.add(SkeletonUtils.clone(template)))
            .catch(() => {});
        return g;
    }
    const fartCow = spawnCow('CH₄ cow');
    const hammerCow = spawnCow('Hammer cow');
    const hammer = buildHammer();
    hammer.position.set(0.45, 1.05, 0.9);
    hammerCow.add(hammer);
    const blockCow = spawnCow('Cow in the way');

    function placeObject(obj, x, z, yaw = 0) {
        obj.position.set(x, ground(x, z), z);
        obj.rotation.y = yaw;
        obj.visible = true;
    }

    // --- Pop-up text and puffs ----------------------------------------------
    function pop(text, at, { color, burst, size = 1, life = 1.2, rise = 0.8 } = {}) {
        const sprite = textSprite(text, { color, burst, size });
        sprite.position.copy(at);
        root.add(sprite);
        pops.push({ sprite, t: 0, life, rise, base: at.clone(), size });
        return sprite;
    }

    const puffTex = (() => {
        const c = document.createElement('canvas');
        c.width = c.height = 64;
        const g = c.getContext('2d');
        const grad = g.createRadialGradient(32, 32, 2, 32, 32, 31);
        grad.addColorStop(0, 'rgba(255,255,255,1)');
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = grad;
        g.fillRect(0, 0, 64, 64);
        return new T.CanvasTexture(c);
    })();
    const puffs = [];
    function puff(at, { color = '#9be05a', size = 1, life = 2.4, vel = new T.Vector3(0, 0.4, 0) } = {}) {
        const sprite = new T.Sprite(new T.SpriteMaterial({ map: puffTex, color: srgb(color), transparent: true, depthWrite: false, opacity: 0.8 }));
        sprite.position.copy(at);
        sprite.scale.setScalar(size * 0.5);
        root.add(sprite);
        puffs.push({ sprite, t: 0, life, size, vel });
    }

    return {
        root,
        juno: {
            get root() {
                return juno.root;
            },
            get state() {
                return juno.state;
            },
            get loaded() {
                return juno.loaded;
            },
            get position() {
                return juno.root.position;
            },
            get heading() {
                return juno.heading;
            },
            setState: setJunoState,
            place: placeJuno,
            set onBeep(fn) {
                juno.onBeep = fn;
            },
            set beepEvery(seconds) {
                juno.beepEvery = seconds;
            },
            tilt(x, z) {
                juno.root.rotation.x = x;
                juno.root.rotation.z = z;
            },
            show(on) {
                juno.root.visible = on;
            }
        },
        triomatics,
        feedRobots,
        /** Who the feed robots must stop for: () => [{ x, z }]. */
        set feedPeople(fn) {
            feedPeople = fn;
        },
        /** Send Triomatic `i` along its rail to world z (the story holds it there); resolves on arrival. */
        moveTriomatic(i, z) {
            return feedRobots.take(i, z);
        },
        exos, parkExos, machine,
        updateDetail(eye) { for(const update of details) update(eye); },
        bike,
        fartCow,
        hammerCow,
        hammer,
        blockCow,
        placeObject,
        pop,
        puff,
        /** Show or hide the yellow outline for an info object that has one. */
        outline(id, on) {
            const hull = outlines.get(id);
            if (hull) hull.visible = on;
            return !!hull;
        },
        hasOutline: id => outlines.has(id),
        update(dt, player) {
            updateJuno(dt, player);
            feedRobots.update(dt, feedPeople());
            for (let i = pops.length - 1; i >= 0; i--) {
                const p = pops[i];
                p.t += dt;
                const k = p.t / p.life;
                const grow = k < 0.15 ? 0.4 + (k / 0.15) * 0.75 : 1.15 - Math.min(0.15, (k - 0.15) * 0.5);
                p.sprite.scale.set(2 * p.size * grow, p.size * grow, 1);
                p.sprite.position.copy(p.base).setY(p.base.y + p.rise * k);
                p.sprite.material.opacity = k > 0.75 ? Math.max(0, 1 - (k - 0.75) / 0.25) : 1;
                if (k >= 1) {
                    root.remove(p.sprite);
                    p.sprite.material.map.dispose();
                    p.sprite.material.dispose();
                    pops.splice(i, 1);
                }
            }
            for (let i = puffs.length - 1; i >= 0; i--) {
                const p = puffs[i];
                p.t += dt;
                const k = p.t / p.life;
                p.sprite.position.addScaledVector(p.vel, dt);
                p.sprite.scale.setScalar(p.size * (0.5 + k * 1.6));
                p.sprite.material.opacity = 0.8 * (1 - k);
                if (k >= 1) {
                    root.remove(p.sprite);
                    p.sprite.material.dispose();
                    puffs.splice(i, 1);
                }
            }
        }
    };
}
