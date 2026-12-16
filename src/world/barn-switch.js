import { THREE as T } from '../lib/three.js';
import { SkeletonUtils } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { inputHints } from '../input/input-hints.js';
import { FOREMAN_DIALOGUE } from '../data/npc-dialogue.js';
import { fractureTriangle } from './fracture.js';
import { segmentCandidates } from '../physics/camera-raycast.js';

const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = t => 1 - Math.pow(1 - t, 3);
const backOut = t => {
    const c = 1.7;
    return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
};
const rand = (a, b) => a + Math.random() * (b - a);
const clamp01 = x => Math.min(1, Math.max(0, x));

const INTERACT_RADIUS = 3.2;
// Martin (the manager) runs the lever; he stands close by (data/campus-npcs.js).
const FOREMAN_NAME = 'Martin';
const label = choice => (choice === 'praktijkstal' ? 'De praktijkstal' : 'De EVA-stal');
const other = choice => (choice === 'praktijkstal' ? 'eva' : 'praktijkstal');

const T_LEVER = 0.7;
const T_COUNT = T_LEVER + 2.2;
const T_CHARGES = T_COUNT + 2.4;
const T_BLAST = T_CHARGES + 1.1;
const T_DEBRIS_END = T_BLAST + 4.2;
const T_SINK = T_DEBRIS_END + 1.6;
const T_SINK_END = T_SINK + 1.6;
const BUILD_WINDOW = 5.5;
const BUILD_PIECE_DUR = 0.6;
const T_BUILD_START = T_SINK_END + 0.4;
const T_BUILD_END = T_BUILD_START + BUILD_WINDOW + BUILD_PIECE_DUR + 0.4;
const T_HOLD_END = T_BUILD_END + 2.6;
const T_FADE_OUT = T_HOLD_END + 0.7;
const T_FADE_IN = T_FADE_OUT + 0.9;

const GRAVITY = 14;
const DEMOLISH_CELL = 3.2;
const SHARD_EDGE = 1.4;
const BUILD_CELL = 10;

function edgeDistance(box, angle) {
    const hx = (box.max.x - box.min.x) / 2, hz = (box.max.z - box.min.z) / 2;
    const c = Math.abs(Math.cos(angle)), s = Math.abs(Math.sin(angle));
    return Math.min(c > 1e-4 ? hx / c : Infinity, s > 1e-4 ? hz / s : Infinity);
}
function orbitPoint(shot, angle) {
    const d = edgeDistance(shot.box, angle) + shot.pad;
    return new T.Vector3(shot.center.x + Math.cos(angle) * d, shot.y, shot.center.z + Math.sin(angle) * d);
}
function buildShots(demolishBox, buildBox, clearance = () => 1) {
    const shot = (box, angleDeg, heightFrac, pad, start, end, drift, lookLift = 0) => {
        const center = box.getCenter(new T.Vector3());
        const size = box.getSize(new T.Vector3());
        const look = center.clone();
        look.y = box.min.y + size.y * (0.45 + lookLift);
        const s = { box, center, look, pad, y: box.min.y + Math.max(1.6, size.y * heightFrac), start, end, drift, angle: 0 };
        const sweep = drift * (end - start);
        let bestFree = -1;
        for (const k of [0, 1, -1, 2, -2, 3, -3, 4, -4, 6, -6, 9, -9, 12]) {
            const a = ((angleDeg + k * 15) * Math.PI) / 180;
            const free = Math.min(...[0, 0.5, 1].map(f => clearance(look, orbitPoint(s, a + sweep * f))));
            if (free > bestFree + 0.02) {
                s.angle = a;
                bestFree = free;
            }
            if (free >= 0.98) break;
        }
        s.pos = orbitPoint(s, s.angle);
        return s;
    };
    return [
        shot(demolishBox, 25, 1.4, 55, T_LEVER, T_COUNT, 0.04),
        shot(demolishBox, -40, 0.3, 22, T_COUNT, T_CHARGES, 0.05),
        shot(demolishBox, 70, 0.22, 16, T_CHARGES, T_BLAST, 0.06),
        shot(demolishBox, 15, 0.9, 85, T_BLAST, T_BLAST + 2.4, 0.03, 0.4),
        shot(demolishBox, 150, 0.7, 70, T_BLAST + 2.4, T_DEBRIS_END, 0.05),
        shot(demolishBox, -20, 0.45, 35, T_DEBRIS_END, T_BUILD_START, 0.04),
        shot(buildBox, -70, 1.1, 40, T_BUILD_START, T_BUILD_START + 1.8, 0.05),
        shot(buildBox, 25, 0.6, 26, T_BUILD_START + 1.8, T_BUILD_START + 3.6, 0.12),
        shot(buildBox, 155, 1.4, 38, T_BUILD_START + 3.6, T_BUILD_END, 0.12),
        shot(buildBox, 35, 1.2, 50, T_BUILD_END, T_FADE_IN, 0.05)
    ];
}

const glbCache = new Map();
function loadGlb(url) {
    if (!glbCache.has(url)) glbCache.set(url, new T.GLTFLoader().loadAsync(url));
    return glbCache.get(url);
}

const LEVER_URL = '/barn-lever.glb?v=2';

function buildForeman() {
    // Martin himself is a campus NPC; this only marks where the lever's talk anchors.
    const group = new T.Group();
    group.name = 'Barn switch foreman';
    return group;
}

function buildLever() {
    const group = new T.Group();
    group.name = 'Barn switch lever';
    loadGlb(LEVER_URL).then(gltf => {
        const rig = gltf.scene.clone(true);
        rig.traverse(n => {
            if (n.isMesh) {
                n.castShadow = true;
                n.frustumCulled = false;
            }
        });
        group.add(rig);
        const armPivot = rig.getObjectByName('LeverArmPivot');
        armPivot.rotation.z = -0.5;
        group.userData.armPivot = armPivot;
    });
    return group;
}

function canvasTexture(size, draw) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    draw(c.getContext('2d'), size);
    const tex = new T.CanvasTexture(c);
    tex.encoding = T.sRGBEncoding;
    return tex;
}
const glowTexture = () =>
    canvasTexture(128, (g, s) => {
        const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
        r.addColorStop(0, 'rgba(255,255,255,1)');
        r.addColorStop(0.25, 'rgba(255,255,255,0.85)');
        r.addColorStop(0.6, 'rgba(255,255,255,0.25)');
        r.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = r;
        g.fillRect(0, 0, s, s);
    });
const puffTexture = () =>
    canvasTexture(256, (g, s) => {
        const body = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s * 0.42);
        body.addColorStop(0, 'rgba(235,235,235,0.95)');
        body.addColorStop(0.55, 'rgba(225,225,225,0.7)');
        body.addColorStop(1, 'rgba(215,215,215,0)');
        g.fillStyle = body;
        g.fillRect(0, 0, s, s);
        for (let i = 0; i < 34; i++) {
            const a = Math.random() * Math.PI * 2;
            const d = Math.random() * s * 0.26;
            const x = s / 2 + Math.cos(a) * d;
            const y = s / 2 + Math.sin(a) * d;
            const rad = s * rand(0.08, 0.2);
            const r = g.createRadialGradient(x, y, 0, x, y, rad);
            const shade = Math.round(rand(185, 255));
            r.addColorStop(0, `rgba(${shade},${shade},${shade},0.55)`);
            r.addColorStop(1, `rgba(${shade},${shade},${shade},0)`);
            g.fillStyle = r;
            g.fillRect(0, 0, s, s);
        }
    });

function createSprites(scene, count, { map, additive }) {
    const pool = [];
    for (let i = 0; i < count; i++) {
        const material = new T.SpriteMaterial({
            map,
            transparent: true,
            depthWrite: false,
            blending: additive ? T.AdditiveBlending : T.NormalBlending,
            opacity: 0,
            fog: true
        });
        const sprite = new T.Sprite(material);
        sprite.visible = false;
        sprite.frustumCulled = false;
        sprite.renderOrder = additive ? 3 : 2;
        scene.add(sprite);
        pool.push({ sprite, alive: false });
    }
    let next = 0;
    const c = new T.Color();
    return {
        spawn(pos, o) {
            const p = pool[next];
            next = (next + 1) % pool.length;
            p.alive = true;
            p.age = 0;
            p.life = o.life;
            p.vel = o.vel ? o.vel.clone() : new T.Vector3();
            p.drag = o.drag ?? 1.2;
            p.lift = o.lift ?? 0;
            p.size0 = o.size0;
            p.size1 = o.size1;
            p.opacity = o.opacity ?? 1;
            p.fadeIn = o.fadeIn ?? 0.05;
            p.c0 = new T.Color(o.c0);
            p.c1 = new T.Color(o.c1 ?? o.c0);
            p.spin = rand(-0.4, 0.4) * (o.spin ?? 1);
            p.floor = o.floor ?? -Infinity;
            p.sprite.position.copy(pos);
            p.sprite.material.rotation = Math.random() * Math.PI * 2;
            p.sprite.visible = true;
        },
        update(dt, fade = 1) {
            for (const p of pool) {
                if (!p.alive) continue;
                p.age += dt;
                const t = p.age / p.life;
                if (t >= 1) {
                    p.alive = false;
                    p.sprite.visible = false;
                    continue;
                }
                p.vel.multiplyScalar(Math.exp(-p.drag * dt));
                p.vel.y += p.lift * dt;
                p.sprite.position.addScaledVector(p.vel, dt);
                if (p.sprite.position.y < p.floor) p.sprite.position.y = p.floor;
                const size = p.size0 + (p.size1 - p.size0) * easeOut(t);
                p.sprite.scale.set(size, size, 1);
                p.sprite.material.rotation += p.spin * dt;
                const a = Math.min(1, p.age / p.fadeIn) * (1 - Math.pow(t, 1.6));
                p.sprite.material.opacity = a * p.opacity * fade;
                p.sprite.material.color.copy(c.copy(p.c0).lerp(p.c1, Math.min(1, t * 1.4)));
            }
        },
        clear() {
            for (const p of pool) {
                p.alive = false;
                p.sprite.visible = false;
            }
        }
    };
}

function createSparks(scene, count, map) {
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new T.BufferAttribute(colors, 3));
    const material = new T.PointsMaterial({
        size: 0.55,
        map,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
        sizeAttenuation: true
    });
    const points = new T.Points(geometry, material);
    points.frustumCulled = false;
    points.renderOrder = 4;
    points.visible = false;
    scene.add(points);
    const parts = Array.from({ length: count }, () => ({ alive: false }));
    let next = 0;
    const hot = new T.Color(0xfff1c2);
    const cool = new T.Color(0xc2410c);
    const c = new T.Color();
    return {
        burst(origin, n, speed, up, floor) {
            for (let i = 0; i < n; i++) {
                const p = parts[next];
                next = (next + 1) % count;
                const dir = new T.Vector3(rand(-1, 1), rand(0.1, 1), rand(-1, 1)).normalize();
                p.alive = true;
                p.age = 0;
                p.life = rand(0.8, 2.4);
                p.pos = origin.clone().add(new T.Vector3(rand(-1.5, 1.5), rand(0, 1.5), rand(-1.5, 1.5)));
                p.vel = dir.multiplyScalar(rand(0.3, 1) * speed).add(new T.Vector3(0, up * rand(0.5, 1), 0));
                p.floor = floor;
            }
            points.visible = true;
        },
        update(dt) {
            let any = false;
            parts.forEach((p, i) => {
                if (p.alive) {
                    p.age += dt;
                    if (p.age >= p.life) p.alive = false;
                }
                if (!p.alive) {
                    positions[i * 3 + 1] = -9999;
                    return;
                }
                any = true;
                p.vel.y -= GRAVITY * 0.6 * dt;
                p.vel.multiplyScalar(Math.exp(-0.6 * dt));
                p.pos.addScaledVector(p.vel, dt);
                if (p.pos.y < p.floor) {
                    p.pos.y = p.floor;
                    p.vel.y *= -0.3;
                    p.vel.x *= 0.5;
                    p.vel.z *= 0.5;
                }
                positions.set([p.pos.x, p.pos.y, p.pos.z], i * 3);
                const t = p.age / p.life;
                c.copy(hot).lerp(cool, t).multiplyScalar(1 - t * t);
                colors.set([c.r, c.g, c.b], i * 3);
            });
            geometry.attributes.position.needsUpdate = true;
            geometry.attributes.color.needsUpdate = true;
            points.visible = any;
        },
        clear() {
            parts.forEach(p => (p.alive = false));
            points.visible = false;
        }
    };
}

function createBoom(isMuted) {
    let ctx = null;
    const noise = seconds => {
        const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
        return buffer;
    };
    function play(big) {
        if (isMuted?.()) return;
        try {
            ctx ||= new (window.AudioContext || window.webkitAudioContext)();
            ctx.resume?.();
            const now = ctx.currentTime;
            const master = ctx.createGain();
            master.gain.value = big ? 0.55 : 0.18;
            master.connect(ctx.destination);
            const src = ctx.createBufferSource();
            src.buffer = noise(big ? 3.5 : 0.4);
            const filter = ctx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.setValueAtTime(big ? 1800 : 3500, now);
            filter.frequency.exponentialRampToValueAtTime(big ? 90 : 400, now + (big ? 3 : 0.35));
            const env = ctx.createGain();
            env.gain.setValueAtTime(1, now);
            env.gain.exponentialRampToValueAtTime(0.001, now + (big ? 3.4 : 0.38));
            src.connect(filter).connect(env).connect(master);
            src.start(now);
            if (big) {
                const thump = ctx.createOscillator();
                thump.frequency.setValueAtTime(70, now);
                thump.frequency.exponentialRampToValueAtTime(28, now + 1.2);
                const tg = ctx.createGain();
                tg.gain.setValueAtTime(1.2, now);
                tg.gain.exponentialRampToValueAtTime(0.001, now + 1.4);
                thump.connect(tg).connect(master);
                thump.start(now);
                thump.stop(now + 1.5);
            }
        } catch {
        }
    }
    return play;
}

// Jittered cell centres: each triangle joins the nearest one, so the break lines
// zig-zag through the fractured slivers instead of following a grid.
function jitteredSeed(cell) {
    const seeds = new Map();
    const hash = (i, j, k, n) => {
        const x = Math.sin(i * 127.1 + j * 311.7 + k * 74.7 + n * 19.19) * 43758.5453;
        return x - Math.floor(x);
    };
    return (x, y, z) => {
        const ci = Math.floor(x / cell), cj = Math.floor(y / cell), ck = Math.floor(z / cell);
        let best = null, bestD = Infinity;
        for (let i = ci - 1; i <= ci + 1; i++)
            for (let j = cj - 1; j <= cj + 1; j++)
                for (let k = ck - 1; k <= ck + 1; k++) {
                    const key = i + ',' + j + ',' + k;
                    let seed = seeds.get(key);
                    if (!seed) seeds.set(key, (seed = [(i + hash(i, j, k, 1)) * cell, (j + hash(i, j, k, 2)) * cell, (k + hash(i, j, k, 3)) * cell]));
                    const d = (seed[0] - x) ** 2 + ((seed[1] - y) * 1.6) ** 2 + (seed[2] - z) ** 2;
                    if (d < bestD) (bestD = d), (best = key);
                }
        return best;
    };
}

function shatter(nodes, into, cell, options) {
    const steps = shatterSteps(nodes, into, cell, options);
    for (;;) {
        const r = steps.next();
        if (r.done) return r.value;
    }
}

// The same work in slices: yields every few hundred slivers so the
// fracture can be prepared in the background instead of freezing the lever pull.
function* shatterSteps(nodes, into, cell, { jagged = false } = {}) {
    const buckets = new Map();
    const seedOf = jagged ? jitteredSeed(cell) : null;
    const doubleSided = new Map();
    const debrisMaterial = m => {
        if (!jagged || m.side === T.DoubleSide) return m;
        if (!doubleSided.has(m.uuid)) {
            const copy = m.clone();
            copy.side = T.DoubleSide;
            doubleSided.set(m.uuid, copy);
        }
        return doubleSided.get(m.uuid);
    };
    const a = new T.Vector3();
    const b = new T.Vector3();
    const c = new T.Vector3();
    const n = new T.Vector3();
    const normalMatrix = new T.Matrix3();
    const meshes = [];
    for (const node of nodes) {
        node.updateWorldMatrix(true, true);
        const shownWithin = o => {
            for (let p = o; p && p !== node; p = p.parent) if (!p.visible) return false;
            return true;
        };
        node.traverse(mesh => {
            if (mesh.isMesh && !mesh.isInstancedMesh && !mesh.isSkinnedMesh && (mesh === node || shownWithin(mesh))) meshes.push(mesh);
        });
    }
    let work = 0;
    for (const mesh of meshes) {
        {
            const geo = mesh.geometry;
            const pos = geo.attributes.position;
            const normal = geo.attributes.normal;
            const uv = geo.attributes.uv;
            const index = geo.index;
            const matrix = mesh.matrixWorld;
            normalMatrix.getNormalMatrix(matrix);
            const flip = matrix.determinant() < 0;
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            const count = index ? index.count : pos.count;
            const groups = geo.groups.length ? geo.groups : [{ start: 0, count, materialIndex: 0 }];
            const vi = i => (index ? index.getX(i) : i);
            for (const group of groups) {
                const material = mats[group.materialIndex || 0];
                if (!material || !material.visible) continue;
                const end = Math.min(count, group.start + group.count);
                for (let i = group.start; i + 2 < end; i += 3) {
                    if (work >= 400) {
                        work = 0;
                        yield;
                    }
                    const ids = flip ? [vi(i), vi(i + 2), vi(i + 1)] : [vi(i), vi(i + 1), vi(i + 2)];
                    a.fromBufferAttribute(pos, ids[0]).applyMatrix4(matrix);
                    b.fromBufferAttribute(pos, ids[1]).applyMatrix4(matrix);
                    c.fromBufferAttribute(pos, ids[2]).applyMatrix4(matrix);
                    if (normal) n.fromBufferAttribute(normal, ids[0]).applyMatrix3(normalMatrix).normalize();
                    else n.subVectors(b, a).cross(c.clone().sub(a)).normalize();
                    const uvs = uv ? ids.map(id => [uv.getX(id), uv.getY(id)]) : null;
                    const parts = jagged ? fractureTriangle(a.clone(), b.clone(), c.clone(), SHARD_EDGE) : [[a, b, c]];
                    work += parts.length;
                    for (const [p0, p1, p2] of parts) {
                        const mx = (p0.x + p1.x + p2.x) / 3, my = (p0.y + p1.y + p2.y) / 3, mz = (p0.z + p1.z + p2.z) / 3;
                        const cellKey = jagged ? seedOf(mx, my, mz) : Math.floor(mx / cell) + ',' + Math.floor(my / cell) + ',' + Math.floor(mz / cell);
                        const key = cellKey + '|' + material.uuid;
                        let bucket = buckets.get(key);
                        if (!bucket) {
                            bucket = { material: debrisMaterial(material), pos: [], normal: [], uv: uv ? [] : null, shadow: mesh.castShadow };
                            buckets.set(key, bucket);
                        }
                        for (const p of [p0, p1, p2]) {
                            bucket.pos.push(p.x, p.y, p.z);
                            bucket.normal.push(n.x, n.y, n.z);
                            // Fractured slivers reuse the corner UVs of the source triangle by barycentric weight.
                            // A mesh without UVs can share a bucket (same material) with one that has them.
                            if (bucket.uv && !uvs) bucket.uv.push(0, 0);
                            else if (bucket.uv) {
                                const w = barycentric(p, a, b, c);
                                bucket.uv.push(w[0] * uvs[0][0] + w[1] * uvs[1][0] + w[2] * uvs[2][0], w[0] * uvs[0][1] + w[1] * uvs[1][1] + w[2] * uvs[2][1]);
                            }
                        }
                    }
                }
            }
        }
    }

    const pieces = [];
    for (const bucket of buckets.values()) {
        if ((work += 8) >= 400) {
            work = 0;
            yield;
        }
        if (jagged) addSplinters(bucket);
        const p = bucket.pos;
        const centre = new T.Vector3();
        for (let i = 0; i < p.length; i += 3) centre.x += p[i], centre.y += p[i + 1], centre.z += p[i + 2];
        centre.divideScalar(p.length / 3);
        let radius = 0;
        for (let i = 0; i < p.length; i += 3) {
            p[i] -= centre.x;
            p[i + 1] -= centre.y;
            p[i + 2] -= centre.z;
            radius = Math.max(radius, Math.hypot(p[i], p[i + 1], p[i + 2]));
        }
        const geometry = new T.BufferGeometry();
        geometry.setAttribute('position', new T.Float32BufferAttribute(p, 3));
        if (bucket.normal.length) geometry.setAttribute('normal', new T.Float32BufferAttribute(bucket.normal, 3));
        else geometry.computeVertexNormals();
        if (bucket.uv) geometry.setAttribute('uv', new T.Float32BufferAttribute(bucket.uv, 2));
        const mesh = new T.Mesh(geometry, bucket.material);
        mesh.name = 'Barn switch debris';
        mesh.position.copy(centre);
        mesh.castShadow = bucket.shadow;
        mesh.receiveShadow = true;
        mesh.visible = false;
        pieces.push({ mesh, basePos: centre.clone(), radius });
    }
    for (const p of pieces) into.add(p.mesh);
    return pieces;
}

function barycentric(p, a, b, c) {
    const v0x = b.x - a.x, v0y = b.y - a.y, v0z = b.z - a.z;
    const v1x = c.x - a.x, v1y = c.y - a.y, v1z = c.z - a.z;
    const v2x = p.x - a.x, v2y = p.y - a.y, v2z = p.z - a.z;
    const d00 = v0x * v0x + v0y * v0y + v0z * v0z, d01 = v0x * v1x + v0y * v1y + v0z * v1z, d11 = v1x * v1x + v1y * v1y + v1z * v1z;
    const d20 = v2x * v0x + v2y * v0y + v2z * v0z, d21 = v2x * v1x + v2y * v1y + v2z * v1z;
    const den = d00 * d11 - d01 * d01 || 1;
    const v = (d11 * d20 - d01 * d21) / den, w = (d00 * d21 - d01 * d20) / den;
    return [1 - v - w, v, w];
}

// A few long, thin spikes jut out of every chunk so no piece reads as a tidy block.
function addSplinters(bucket) {
    const p = bucket.pos;
    const count = p.length / 3;
    if (count < 3) return;
    const spikes = 1 + Math.floor(Math.random() * 3);
    for (let s = 0; s < spikes; s++) {
        const i = Math.floor(Math.random() * count) * 3;
        const base = new T.Vector3(p[i], p[i + 1], p[i + 2]);
        const dir = new T.Vector3(rand(-1, 1), rand(-0.6, 1), rand(-1, 1)).normalize();
        const tip = base.clone().addScaledVector(dir, rand(0.5, 1.7));
        const side = new T.Vector3(0, 1, 0).cross(dir);
        if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
        side.normalize().multiplyScalar(rand(0.06, 0.2));
        const up = dir.clone().cross(side).normalize().multiplyScalar(rand(0.03, 0.12));
        const corners = [base.clone().add(side), base.clone().sub(side), base.clone().add(up)];
        for (let k = 0; k < 3; k++) {
            const tri = [corners[k], corners[(k + 1) % 3], tip];
            const nrm = tri[1].clone().sub(tri[0]).cross(tri[2].clone().sub(tri[0])).normalize();
            for (const v of tri) {
                p.push(v.x, v.y, v.z);
                bucket.normal.push(nrm.x, nrm.y, nrm.z);
                if (bucket.uv) bucket.uv.push(0.5, 0.5);
            }
        }
    }
}

function clearPieces(pieces) {
    // Thousands of debris meshes: one filter per parent instead of a splice each.
    const gone = new Set(pieces.map(p => p.mesh));
    for (const parent of new Set(pieces.map(p => p.mesh.parent).filter(Boolean)))
        parent.children = parent.children.filter(child => !gone.has(child));
    for (const mesh of gone) {
        mesh.parent = null;
        mesh.geometry.dispose();
    }
    return [];
}

function boxOf(nodes) {
    const box = new T.Box3();
    for (const node of nodes) {
        node.updateWorldMatrix(true, true);
        box.expandByObject(node);
    }
    return box;
}

export function createBarnSwitch({ scene, camera, controls, campus, onReturn, isMuted, hideCows, talk = null, canTalk = () => true, onTalk = null }) {
    let talking = false;
    let talkClock = 0;
    const foremanHead = new T.Vector3();
    async function converse() {
        if (!talk) return beginTransform();
        talking = true;
        onTalk?.(group.position);
        const anchor = () => foremanHead.copy(group.position).setY(group.position.y + 2.05);
        const script = FOREMAN_DIALOGUE;
        try {
            const choice = await talk({ speaker: FOREMAN_NAME, anchor, voice: script.voice, lines: script.lines, ask: script.ask });
            if (choice === 0) beginTransform();
            else if (choice === 1) await talk({ speaker: FOREMAN_NAME, anchor, voice: script.voice, lines: [script.no] });
        } finally {
            talking = false;
        }
    }
    const group = new T.Group();
    group.name = 'Barn switch';
    group.visible = false;
    scene.add(group);

    const foreman = buildForeman();
    group.add(foreman);
    const lever = buildLever();
    lever.position.set(1.1, 0, 0.2);
    group.add(lever);

    const explosionRoot = new T.Group();
    explosionRoot.name = 'Barn switch — demolition debris';
    scene.add(explosionRoot);
    const assemblyRoot = new T.Group();
    assemblyRoot.name = 'Barn switch — assembly debris';
    scene.add(assemblyRoot);

    // Fracturing a barn takes seconds, so the pieces for the next pull are prepared
    // in slices of a few ms per frame once the story asks for it (prepare()) and the
    // player comes near the lever.
    const PREPARE_BUDGET_MS = 4;
    const PREPARE_NEAR = 70, PREPARE_DROP = 130; // metres from the lever
    const prepared = { demolish: null, build: null };
    let wantPrepare = false;
    function dropPrepared(kind) {
        const job = prepared[kind];
        if (!job) return;
        if (job.pieces) clearPieces(job.pieces);
        else job.steps.return();
        prepared[kind] = null;
    }
    function queuePrepare() {
        const jobs = { demolish: [campus.barnVariant, explosionRoot, DEMOLISH_CELL, { jagged: true }], build: [other(campus.barnVariant), assemblyRoot, BUILD_CELL, {}] };
        for (const [kind, [variant, root, cell, options]] of Object.entries(jobs)) {
            if (prepared[kind]?.variant === variant) continue;
            dropPrepared(kind);
            const nodes = campus.barnVariantNodes(variant);
            if (nodes?.length) prepared[kind] = { variant, steps: shatterSteps(nodes, root, cell, options), pieces: null };
        }
    }
    function stepPrepared(budgetMs) {
        const until = performance.now() + budgetMs;
        for (const job of Object.values(prepared)) {
            while (job && !job.pieces && performance.now() < until) {
                const r = job.steps.next();
                if (r.done) job.pieces = r.value;
            }
        }
    }
    /** Prepared pieces for this variant (finishing any remaining slices now), or null. */
    function takePrepared(kind, variant) {
        const job = prepared[kind];
        if (!job || job.variant !== variant) return null;
        prepared[kind] = null;
        if (job.pieces) return job.pieces;
        for (;;) {
            const r = job.steps.next();
            if (r.done) return r.value;
        }
    }

    const glow = glowTexture();
    const puff = puffTexture();
    const fire = createSprites(scene, 90, { map: glow, additive: true });
    const smoke = createSprites(scene, 160, { map: puff, additive: false });
    const dust = createSprites(scene, 110, { map: puff, additive: false });
    const trails = createSprites(scene, 180, { map: puff, additive: false });
    const sparks = createSparks(scene, 700, glow);
    const blastLight = new T.PointLight(0xffa04a, 0, 260, 1.4);
    scene.add(blastLight);
    const ring = new T.Mesh(
        new T.RingGeometry(0.82, 1, 96),
        new T.MeshBasicMaterial({ color: 0xfff0d8, transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.visible = false;
    ring.frustumCulled = false;
    scene.add(ring);
    const boom = createBoom(isMuted);

    const overlay = (css, z) => {
        const el = document.createElement('div');
        el.style.cssText = `position:fixed;inset:0;z-index:${z};pointer-events:none;opacity:0;${css}`;
        document.body.appendChild(el);
        return el;
    };
    const letterbox = overlay('transition:opacity .6s ease;', 9400);
    letterbox.innerHTML =
        '<div style="position:absolute;top:0;left:0;right:0;height:9vh;background:#000;"></div>' +
        '<div style="position:absolute;bottom:0;left:0;right:0;height:9vh;background:#000;"></div>';
    const flash = overlay('background:radial-gradient(circle at 50% 55%,#fffdf5 0%,#ffe2b0 45%,#ff9d4a 100%);mix-blend-mode:screen;', 9450);
    const fade = overlay('background:#000;', 9600);
    const captionLayer = overlay(
        'display:flex;align-items:flex-end;justify-content:center;padding-bottom:14vh;transition:opacity .5s ease;',
        9500
    );
    const caption = document.createElement('div');
    caption.style.cssText =
        'font:600 16px Inter,-apple-system,system-ui,sans-serif;letter-spacing:.04em;color:#06313d;' +
        'background:rgba(250,252,247,.9);border-radius:999px;padding:11px 24px;box-shadow:0 8px 28px rgba(6,49,61,.2);' +
        'transition:opacity .25s ease;';
    captionLayer.appendChild(caption);
    const countdown = overlay(
        'display:grid;place-items:center;font:800 min(26vw,220px)/1 Inter,-apple-system,system-ui,sans-serif;color:#fff;' +
            'text-shadow:0 6px 40px rgba(0,0,0,.45);',
        9450
    );
    let captionShown = '';
    let storyMode = false;
    let story = null; // { onCue, resolve } while the story drives a switch
    let quiet = false; // a pull without captions or countdown (the camera tour)
    function showCaption(text) {
        if (story || quiet) text = '';
        if (captionShown === text) return;
        captionShown = text;
        caption.style.opacity = '0';
        setTimeout(() => {
            caption.textContent = text;
            caption.style.opacity = text ? '1' : '0';
        }, 180);
    }

    let used = false;
    let running = false;
    let clock = 0;
    let maxDistanceSave = null;
    let from = null;
    let to = null;
    let shots = [];
    let demolish = [];
    let build = [];
    let demolishBox = null;
    let buildBox = null;
    let buildReady = false;
    let flipped = false;
    let placedBack = false;
    let charges = [];
    let fired = new Set();
    let shakeT = 0;
    let shakeStrength = 0;
    let smokeFade = 1;
    let flashT = Infinity;

    const ray = new T.Raycaster();
    let blockers = [];
    function collectBlockers() {
        const excluded = new Set();
        for (const v of ['praktijkstal', 'eva']) for (const n of campus.barnVariantNodes(v) || []) n.traverse(o => excluded.add(o));
        const shown = o => {
            for (let p = o; p; p = p.parent) if (!p.visible) return false;
            return true;
        };
        blockers = [];
        campus.root.traverse(o => {
            if (o.isMesh && !o.isInstancedMesh && !excluded.has(o) && !/^Campus_(Floors|Banks)_/.test(o.name) && shown(o)) blockers.push(o);
        });
    }
    function clearance(look, pos) {
        const dir = pos.clone().sub(look);
        const len = dir.length();
        ray.set(look, dir.normalize());
        ray.far = len;
        const hit = ray.intersectObjects(segmentCandidates(blockers, look, pos, 0), false)[0];
        return hit ? hit.distance / len : 1;
    }
    function keepClear(look, shot) {
        const blocked = () => clearance(look, camera.position) < 0.999;
        for (let i = 0; i < 10 && blocked(); i++) camera.position.y += 3;
        if (blocked()) {
            const dir = camera.position.clone().sub(look);
            const len = dir.length();
            ray.set(look, dir.normalize());
            ray.far = len;
            const hit = ray.intersectObjects(segmentCandidates(blockers, look, camera.position, 0), false)[0];
            const angle = Math.atan2(dir.z, dir.x);
            const outside = edgeDistance(shot.box, angle) + 4;
            if (hit) camera.position.copy(look).addScaledVector(dir, Math.max(outside, hit.distance - 4));
        }
        const ground = campus.groundHeight ? campus.groundHeight(camera.position.x, camera.position.z) : 0;
        if (Number.isFinite(ground)) camera.position.y = Math.max(camera.position.y, ground + 1.4);
    }
    function shake(strength) {
        if (strength >= shakeStrength * Math.max(0, 1 - shakeT / 1.2)) {
            shakeT = 0.0001;
            shakeStrength = strength;
        }
    }
    const once = (key, fn) => {
        if (fired.has(key)) return;
        fired.add(key);
        fn();
    };

    function beginTransform() {
        if (running || used || !campus.loaded) return false;
        used = true;
        running = true;
        clock = 0;
        buildReady = false;
        flipped = false;
        placedBack = false;
        fired = new Set();
        smokeFade = 1;
        from = campus.barnVariant;
        to = other(from);
        if (controls) {
            controls.enabled = false;
            maxDistanceSave = controls.maxDistance;
            controls.maxDistance = 400;
        }
        letterbox.style.opacity = '1';
        captionLayer.style.opacity = story ? '0' : '1';
        showCaption(`${label(from)} wordt opgeblazen`);

        const fromNodes = campus.barnVariantNodes(from);
        demolishBox = boxOf(fromNodes);
        buildBox = demolishBox;
        const center = demolishBox.getCenter(new T.Vector3());
        const size = demolishBox.getSize(new T.Vector3());
        const reach = 0.5 * Math.hypot(size.x, size.z);
        demolish = (takePrepared('demolish', from) || shatter(fromNodes, explosionRoot, DEMOLISH_CELL, { jagged: true })).map(p => {
            const out = p.basePos.clone().sub(center).setY(0);
            const dist = out.length();
            if (dist < 0.01) out.set(rand(-1, 1), 0, rand(-1, 1));
            out.normalize();
            const heavy = T.MathUtils.clamp(p.radius / DEMOLISH_CELL, 0.3, 1.6);
            const power = (1.15 - 0.6 * clamp01(dist / reach)) / Math.sqrt(heavy);
            return {
                ...p,
                vel: out.multiplyScalar(rand(4, 13) * power).add(new T.Vector3(rand(-1.5, 1.5), rand(6, 16) * power, rand(-1.5, 1.5))),
                spin: new T.Vector3(rand(-4, 4), rand(-4, 4), rand(-4, 4)).multiplyScalar(1 / heavy),
                delay: rand(0, 0.12) + 0.05 * clamp01(dist / reach),
                smoking: Math.random() < 0.22,
                trail: 0,
                landed: false
            };
        });

        charges = [];
        const nCharges = story ? 0 : 14;
        for (let i = 0; i < nCharges; i++) {
            const u = i / nCharges;
            const edge = u * 4;
            const side = Math.floor(edge);
            const f = edge - side;
            const { min, max } = demolishBox;
            const x = side === 0 ? min.x + f * (max.x - min.x) : side === 1 ? max.x : side === 2 ? max.x - f * (max.x - min.x) : min.x;
            const z = side === 0 ? min.z : side === 1 ? min.z + f * (max.z - min.z) : side === 2 ? max.z : max.z - f * (max.z - min.z);
            charges.push({ pos: new T.Vector3(x, min.y + rand(0.4, 1.4), z), at: T_CHARGES + (i / nCharges) * 1.0 + rand(-0.03, 0.03) });
        }

        collectBlockers();
        shots = buildShots(demolishBox, demolishBox, clearance);
        const target = to;
        campus.ensureBarnVariant(target).then(
            nodes => {
                if (!running || to !== target) return;
                buildBox = boxOf(nodes);
                build = (takePrepared('build', target) || shatter(nodes, assemblyRoot, BUILD_CELL)).sort((p, q) => p.basePos.y - q.basePos.y);
                build.forEach((p, i) => (p.delay = build.length > 1 ? (i / (build.length - 1)) * BUILD_WINDOW : 0));
                collectBlockers();
                shots = buildShots(demolishBox, buildBox, clearance);
                buildReady = true;
            },
            error => {
                console.error('Barn switch: could not load', target, error);
                abort();
            }
        );
    }

    function abort() {
        to = from;
        demolish = clearPieces(demolish);
        build = clearPieces(build);
        campus.setBarnVariant(from);
        hideCows?.(null);
        used = false;
        placeBack();
        finish();
    }

    function placeBack() {
        const center = (buildBox || demolishBox).getCenter(new T.Vector3());
        const origin = group.position.clone();
        const dir = center.clone().sub(origin).setY(0).normalize();
        const spot = origin.clone().addScaledVector(dir, 2.4).add(new T.Vector3(-dir.z, 0, dir.x).multiplyScalar(-1.2));
        spot.y = campus.groundHeight ? campus.groundHeight(spot.x, spot.z, origin.y + 2) : origin.y;
        const heading = Math.atan2(dir.x, dir.z);
        onReturn?.({ position: spot, heading });
    }

    function finish() {
        captionLayer.style.opacity = '0';
        letterbox.style.opacity = '0';
        countdown.style.opacity = '0';
        flash.style.opacity = '0';
        captionShown = '';
        if (controls) {
            controls.enabled = true;
            controls.maxDistance = maxDistanceSave;
        }
        running = false;
        quiet = false;
        const done = story;
        story = null;
        done?.resolve(to);
    }

    const cue = (name, detail) => {
        try {
            story?.onCue?.(name, detail);
        } catch (error) {
            console.error('Barn switch cue failed', name, error);
        }
    };

    function currentShot(t) {
        for (const s of shots) if (t >= s.start && t < s.end) return s;
        return shots[shots.length - 1] || null;
    }

    function driveCamera(dt, t) {
        const custom = story?.camera?.(t);
        if (custom) {
            camera.position.copy(custom.pos);
            camera.lookAt(custom.look);
            if (controls) controls.target.copy(custom.look);
            return;
        }
        const shot = currentShot(t);
        if (!shot) return;
        camera.position.copy(orbitPoint(shot, shot.angle + shot.drift * (t - shot.start)));
        const look = shot.look.clone();
        if (shakeT > 0) {
            shakeT += dt;
            const decay = Math.max(0, 1 - shakeT / 1.2);
            const s = shakeStrength * decay * decay;
            camera.position.x += (Math.sin(clock * 53) + rand(-0.5, 0.5)) * s;
            camera.position.y += (Math.sin(clock * 61 + 1) + rand(-0.5, 0.5)) * s * 0.8;
            look.x += Math.sin(clock * 31) * s * 0.6;
            look.y += Math.sin(clock * 37 + 2) * s * 0.6;
            if (decay <= 0) shakeT = 0;
        }
        keepClear(shot.look, shot);
        camera.lookAt(look);
        if (controls) controls.target.copy(look);
    }

    function fireCharge(c) {
        const floor = demolishBox.min.y;
        fire.spawn(c.pos, { life: 0.35, size0: 1.2, size1: 3.6, c0: 0xfff4d6, c1: 0xff7a1a, opacity: 1, fadeIn: 0.01, lift: 2 });
        for (let i = 0; i < 3; i++)
            smoke.spawn(c.pos.clone().add(new T.Vector3(rand(-0.6, 0.6), rand(0, 0.8), rand(-0.6, 0.6))), {
                life: rand(3, 5), size0: 1.2, size1: rand(5, 8), c0: 0x565049, c1: 0x9b958b, opacity: 0.75,
                vel: new T.Vector3(rand(-1.5, 1.5), rand(1, 3), rand(-1.5, 1.5)), drag: 1.4, lift: 0.4, floor, fadeIn: 0.1
            });
        sparks.burst(c.pos, 25, 9, 3, floor);
        shake(0.12);
        boom(false);
    }

    function blast() {
        const center = demolishBox.getCenter(new T.Vector3());
        const size = demolishBox.getSize(new T.Vector3());
        const floor = demolishBox.min.y;
        const base = new T.Vector3(center.x, floor + size.y * 0.3, center.z);
        const spread = Math.max(size.x, size.z) * 0.5;

        campus.showBarnVariant(from, false);
        demolish.forEach(p => (p.mesh.visible = true));
        hideCows?.(demolishBox.clone().union(buildBox));

        flashT = 0;
        blastLight.position.copy(base).setY(floor + size.y * 0.8);
        blastLight.intensity = 9;

        for (let i = 0; i < 46; i++) {
            const p = base.clone().add(new T.Vector3(rand(-spread, spread) * 0.8, rand(0, size.y), rand(-spread, spread) * 0.5));
            fire.spawn(p, {
                life: rand(0.8, 1.8), size0: rand(3, 6), size1: rand(11, 20), c0: 0xffc978, c1: 0x8f1d08, opacity: rand(0.45, 0.7),
                vel: p.clone().sub(base).setY(0).normalize().multiplyScalar(rand(2, 7)).add(new T.Vector3(0, rand(3, 9), 0)),
                drag: 1.6, lift: 4, fadeIn: 0.02
            });
        }
        for (let i = 0; i < 90; i++) {
            const p = base.clone().add(new T.Vector3(rand(-spread, spread), rand(0, size.y * 1.2), rand(-spread, spread) * 0.7));
            smoke.spawn(p, {
                life: rand(8, 13), size0: rand(6, 10), size1: rand(22, 36), c0: 0x24211f, c1: 0x8d877e, opacity: rand(0.8, 1),
                vel: p.clone().sub(base).setY(0).normalize().multiplyScalar(rand(2, 8)).add(new T.Vector3(0, rand(2, 7), 0)),
                drag: 0.7, lift: 0.5, floor: floor + 1, fadeIn: rand(0.1, 0.5)
            });
        }
        for (let i = 0; i < 90; i++) {
            const a = Math.random() * Math.PI * 2;
            const dir = new T.Vector3(Math.cos(a), 0, Math.sin(a));
            const p = base.clone().setY(floor + rand(0.5, 2.5));
            p.x += dir.x * size.x * 0.5 * rand(0.3, 1.05);
            p.z += dir.z * size.z * 0.5 * rand(0.3, 1.05);
            const tone = rand(0, 1);
            dust.spawn(p, {
                life: rand(3.5, 7), size0: rand(3, 9), size1: rand(12, 30),
                c0: tone < 0.5 ? 0x857866 : 0x9a8c77, c1: tone < 0.5 ? 0xbdb19e : 0xd6ccba, opacity: rand(0.45, 0.8),
                vel: dir.multiplyScalar(rand(8, 28)).add(new T.Vector3(0, rand(0.3, 3), 0)), drag: rand(1, 1.6), lift: rand(0.1, 0.5), floor: floor + 0.5,
                fadeIn: rand(0.05, 0.3)
            });
        }
        ring.position.set(center.x, floor + 0.25, center.z);
        ring.visible = true;
        ring.userData.t = 0;
        ring.userData.reach = spread * 3.2;
        sparks.burst(base, 520, 30, 10, floor);
        shake(1.1);
        boom(true);
    }

    function updateDebris(dt, t) {
        const floor = demolishBox.min.y;
        const et = t - T_BLAST;
        for (const p of demolish) {
            if (et < p.delay) continue;
            if (!p.landed) {
                p.vel.y -= GRAVITY * dt;
                p.vel.multiplyScalar(Math.exp(-0.15 * dt));
                p.mesh.position.addScaledVector(p.vel, dt);
                p.mesh.rotation.x += p.spin.x * dt;
                p.mesh.rotation.y += p.spin.y * dt;
                p.mesh.rotation.z += p.spin.z * dt;
                if (p.smoking && et < 2.6) {
                    p.trail -= dt;
                    if (p.trail <= 0) {
                        p.trail = rand(0.1, 0.16);
                        trails.spawn(p.mesh.position, { life: rand(1.4, 2.2), size0: 1.4, size1: 5, c0: 0x2e2b28, c1: 0x7d776f, opacity: 0.6, lift: 0.6 });
                    }
                }
                const rest = floor + Math.min(p.radius * 0.35, 1.2);
                if (p.mesh.position.y < rest) {
                    p.mesh.position.y = rest;
                    if (Math.abs(p.vel.y) > 2.5) {
                        if (p.vel.y < -8) trails.spawn(p.mesh.position, { life: 2.4, size0: 2, size1: 7, c0: 0xa89a84, c1: 0xd2c8b6, opacity: 0.5, lift: 0.3, floor });
                        p.vel.y *= -0.28;
                        p.vel.x *= 0.55;
                        p.vel.z *= 0.55;
                        p.spin.multiplyScalar(0.5);
                    } else {
                        p.landed = true;
                    }
                }
            } else if (t >= T_SINK) {
                const s = clamp01((t - T_SINK) / (T_SINK_END - T_SINK));
                p.mesh.position.y -= dt * (1 + p.radius) * 1.6;
                p.mesh.scale.setScalar(Math.max(0.001, 1 - s));
            }
        }
    }

    function update(dt, avatarPos, interactPressed, promptEl) {
        foreman.userData.animate?.(null, dt, {});
        talkClock = talking ? talkClock + dt : 0;
        const squash = talking ? 0.04 * Math.sin(talkClock * 17) * Math.min(1, talkClock * 4) : 0;
        foreman.scale.set(1 - squash * 0.5, 1 + squash, 1 - squash * 0.5);
        fire.update(dt);
        smoke.update(dt, smokeFade);
        dust.update(dt, smokeFade);
        trails.update(dt, smokeFade);
        sparks.update(dt);
        if (blastLight.intensity > 0) blastLight.intensity = Math.max(0, blastLight.intensity - dt * 7);
        if (flashT < 1) {
            flashT += dt;
            flash.style.opacity = String(0.92 * Math.pow(Math.max(0, 1 - flashT / 0.75), 2));
        }
        if (ring.visible) {
            ring.userData.t += dt;
            const rt = ring.userData.t / 1.1;
            ring.scale.setScalar(2 + easeOut(clamp01(rt)) * ring.userData.reach);
            ring.material.opacity = Math.max(0, 0.85 * (1 - rt));
            if (rt >= 1) ring.visible = false;
        }

        // The fractured barns weigh a few hundred MB: only kept while someone is near
        // the lever (plenty of walking time to finish), dropped again further away.
        const fromLever = Math.hypot(avatarPos.x - group.position.x, avatarPos.z - group.position.z);
        if (!running && fromLever > PREPARE_DROP) {
            dropPrepared('demolish');
            dropPrepared('build');
        } else if (!running && wantPrepare && campus.loaded && fromLever < PREPARE_NEAR) {
            queuePrepare();
            stepPrepared(PREPARE_BUDGET_MS);
        }
        if (!running) {
            const near = !storyMode && !used && !talking && canTalk() && Math.hypot(avatarPos.x - group.position.x, avatarPos.z - group.position.z) < INTERACT_RADIUS;
            if (near) {
                promptEl.style.display = 'inline-flex';
                const html = inputHints.prompt('interact', `Praat met ${FOREMAN_NAME}`);
                if (promptEl.dataset.html !== html) promptEl.innerHTML = promptEl.dataset.html = html;
                if (interactPressed) converse();
            } else {
                promptEl.style.display = 'none';
            }
            return;
        }
        promptEl.style.display = 'none';
        clock = !buildReady && clock + dt >= T_BUILD_START ? T_BUILD_START : clock + dt;
        const t = clock;

        if (t < T_LEVER) {
            const lt = ease(Math.min(1, t / T_LEVER));
            if (lever.userData.armPivot) lever.userData.armPivot.rotation.z = -0.5 + lt * 1.0;
            return;
        }
        driveCamera(dt, t);

        if (story) {
            once('cue-fart', () => cue('fart', { box: demolishBox }));
            if (t >= T_CHARGES) once('cue-ignite', () => cue('ignite', { box: demolishBox }));
        } else if (!quiet && t >= T_COUNT && t < T_CHARGES) {
            const n = 3 - Math.floor(((t - T_COUNT) / (T_CHARGES - T_COUNT)) * 3);
            const phase = (((t - T_COUNT) / (T_CHARGES - T_COUNT)) * 3) % 1;
            countdown.textContent = String(n);
            countdown.style.opacity = String(Math.max(0, 1 - phase * 1.2));
            countdown.style.transform = `scale(${1.25 - 0.25 * easeOut(phase)})`;
        } else if (countdown.style.opacity !== '0') countdown.style.opacity = '0';

        for (const c of charges) if (t >= c.at) once(c, () => fireCharge(c));
        if (t >= T_BLAST) once('blast', () => {
            blast();
            cue('blast', { box: demolishBox });
        });
        if (t >= T_BLAST && t < T_BUILD_START) updateDebris(dt, t);
        if (t >= T_BLAST + 0.2) showCaption('');
        if (t >= T_SINK_END) {
            smokeFade = Math.max(0, smokeFade - dt * 0.35);
            if (demolish.length) demolish = clearPieces(demolish);
        }

        if (t >= T_BUILD_START && t < T_BUILD_END) {
            showCaption(`${label(to)} wordt gebouwd`);
            if (story) cue('build', { progress: (t - T_BUILD_START) / (T_BUILD_END - T_BUILD_START), pieces: build, box: buildBox });
            build.forEach(p => {
                const local = clamp01((t - T_BUILD_START - p.delay) / BUILD_PIECE_DUR);
                p.mesh.visible = local > 0;
                if (local <= 0) return;
                const dropFrom = 3.5 * Math.max(0, 1 - local * 1.6);
                p.mesh.position.set(p.basePos.x, p.basePos.y + dropFrom, p.basePos.z);
                p.mesh.scale.setScalar(Math.max(0.001, backOut(local)));
                if (local >= 1 && !p.popped) {
                    p.popped = true;
                    smokeFade = 1;
                    dust.spawn(p.basePos, { life: 1.4, size0: 1.5, size1: 5, c0: 0xcdc3b2, c1: 0xe8e2d6, opacity: 0.55, lift: 0.4 });
                }
            });
        } else if (t >= T_BUILD_END) {
            if (!flipped) {
                flipped = true;
                build = clearPieces(build);
                campus.setBarnVariant(to);
                hideCows?.(null);
                showCaption(`${label(to)} staat er`);
                cue('built', { box: buildBox });
            }
            if (t >= T_HOLD_END - 0.6) captionLayer.style.opacity = '0';
            if (t >= T_HOLD_END && t < T_FADE_OUT) {
                fade.style.opacity = String(ease((t - T_HOLD_END) / (T_FADE_OUT - T_HOLD_END)));
            } else if (t >= T_FADE_OUT) {
                if (!placedBack) {
                    placedBack = true;
                    letterbox.style.opacity = '0';
                    fire.clear();
                    smoke.clear();
                    dust.clear();
                    trails.clear();
                    sparks.clear();
                    placeBack();
                    finish();
                }
            }
        }
    }

    function updateFade(dt) {
        if (running || !placedBack) return;
        const o = Math.max(0, Number(fade.style.opacity || 0) - dt / (T_FADE_IN - T_FADE_OUT));
        fade.style.opacity = String(o);
        if (o <= 0) placedBack = false;
    }

    function place(marker) {
        group.position.copy(marker.position);
        group.quaternion.copy(marker.quaternion);
        group.visible = true;
    }

    return {
        update(dt, ...rest) {
            update(dt, ...rest);
            updateFade(dt);
        },
        beginTransform,
        place,
        /** The story hides the foreman and drives the lever itself. */
        setStoryMode(on) {
            storyMode = on;
            foreman.visible = !on;
        },
        /** Story lever pull: no countdown or captions, cues instead. Resolves with the new variant. */
        pullLever({ onCue, camera: cameraFor } = {}) {
            if (running) return Promise.resolve(null);
            used = false;
            return new Promise(resolve => {
                story = { onCue, resolve, camera: cameraFor };
                if (beginTransform() === false) {
                    story = null;
                    resolve(null);
                }
            });
        },
        /** A pull with the full show but no words on screen (for recording). */
        pullQuiet() {
            quiet = true;
            if (beginTransform() !== false) return true;
            quiet = false;
            return false;
        },
        /** Start fracturing the barns for the next pull in the background. */
        prepare() {
            wantPrepare = true;
        },
        /** Free roam: the lever works again. */
        rearm() {
            if (!running) used = false;
        },
        get leverPosition() {
            return group.position;
        },
        group,
        isRunning: () => running,
        isTalking: () => talking,
        available: () => !used && !running
    };
}
