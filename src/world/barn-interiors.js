import { indexPieces } from '../render/exact-index.js';
import { THREE as T } from '../lib/three.js';
import { meetZones, isFeedPicket, addHeadlocks } from './meet-pens.js';
import { cutGeometry } from './mesh-clipping.js';
import { robotInstance } from './barn-robots.js';

const BARNS = {
    Voeding: 'Campus_Building_Sheds_Campus_3',
    Melk: 'Campus_Building_Sheds_Campus_4',
    Meet: 'Campus_Building_Sheds_Campus_9',
    Innovatie: 'Campus_Building_Sheds_Campus_8',
    EVA: 'research'
};
const TAG = Object.fromEntries(Object.entries(BARNS).map(([tag, id]) => [id, tag]));

// Decimated copies of the supplier models (sources astronaut-2025.glb, collector-WebP.glb):
// 71k instead of 596k and 38k instead of 134k triangles, looking the same at game distance.
const ROBOTS = {
    Astronaut: { file: 'campus-milking-robot.glb?v=4', w: 2.1, h: 2.03, d: 2.82 },
    Collector: { file: 'collector-lod.glb?v=2', w: 1.19, h: 0.63, d: 1.41 }
};

const color = hex => new T.Color(hex).convertSRGBToLinear();
const material = hex => new T.MeshStandardMaterial({ color: color(hex), roughness: 0.86 });

const RIC_RECOLOUR = [
    [[0, 166, 254], '#387f99'],
    [[112, 211, 250], '#336c83'],
    [[179, 200, 225], '#c9c2b0'],
    [[196, 196, 196], '#bab6ac'],
    [[179, 179, 179], '#a9a69d'],
    [[166, 174, 179], '#9b9b95'],
    [[138, 142, 164], '#8f908b'],
    [[42, 195, 151], '#7f8a85'],
    [[101, 243, 117], '#8d9a8f'],
    [[245, 124, 0], '#a9692c'],
    [[184, 84, 27], '#8b5a2c'],
    [[45, 45, 45], '#2c3032']
].map(([from, hex]) => {
    const c = color(hex);
    return { from, to: [c.r, c.g, c.b].map(v => Math.round(v * 255)) };
});

export function recolourRIC(geometry) {
    const attr = geometry.attributes.color;
    if (!attr) return;
    const a = attr.array, step = attr.itemSize;
    const divisor = attr.normalized ? (a instanceof Uint16Array ? 65535 : a instanceof Uint8Array ? 255 : 1) : 1;
    const result = new Float32Array(attr.count * 3);
    const cache = new Map();
    for (let i = 0; i < attr.count; i++) {
        const o = i * step;
        const rgb = [0, 1, 2].map(k => Math.round(a[o + k] / divisor * 255));
        const key = (rgb[0] << 16) | (rgb[1] << 8) | rgb[2];
        let to = cache.get(key);
        if (!to) {
            let best = Infinity;
            for (const entry of RIC_RECOLOUR) {
                const d = entry.from.reduce((s, v, k) => s + (v - rgb[k]) ** 2, 0);
                if (d < best) (best = d), (to = entry.to);
            }
            cache.set(key, to);
        }
        for (let k = 0; k < 3; k++) result[i * 3 + k] = to[k] / 255;
    }
    geometry.setAttribute('color', new T.BufferAttribute(result, 3));
}

export function tiled(mesh, size = 14) {
    const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const groups = g.groups.length ? g.groups : [{ start: 0, count: g.attributes.position.count, materialIndex: 0 }];
    const attrs = Object.keys(g.attributes);
    const p = g.attributes.position;
    const cells = new Map();
    for (const group of groups) {
        for (let i = group.start; i < group.start + group.count; i += 3) {
            // The red alarm on the window wall shares the old sack material.
            if (mesh.name === 'Campus_Interior_Stal_Voeding' && mats[group.materialIndex].name === 'Campus barn sacks' && p.getZ(i)>-72) continue;
            if (mesh.name === 'Campus_Interior_Stal_Meet' && isFeedPicket(p, i)) continue;
            const cx = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3;
            const cz = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
            // Match the wall jambs to the window. The old left panel covers
            // 1.10 m of glass and overlaps the sill and lintel on both sides.
            if (mesh.name === 'Campus_Interior_Stal_Voeding' && cz < -72.74 && cz > -72.92) {
                for (let j=i;j<i+3;j++) {
                    if (Math.abs(p.getX(j)+98.732)<.002) p.setX(j,-99.832);
                    if (Math.abs(p.getX(j)+97.432)<.002) p.setX(j,-97.332);
                }
            }
            // Orphan rails from the removed swing gate at the rotary wall.
            if (mesh.name === 'Campus_Interior_Stal_Melk' &&
                cx > -134.25 && cx < -134.09 && cz < -2.18 && cz > -4.03 && p.getY(i)<1.36) continue;
            // Keep the full clear width of the overhead door below its header.
            if (mesh.name === 'Campus_Interior_Stal_Voeding' &&
                cx > -113.13 && cx < -112.94 && cz > -75.73 && cz < -75.53) continue;
            const key = Math.floor(cx / size) + ',' + Math.floor(cz / size);
            if (!cells.has(key)) cells.set(key, new Map());
            const byMat = cells.get(key);
            if (!byMat.has(group.materialIndex)) byMat.set(group.materialIndex, []);
            byMat.get(group.materialIndex).push(i);
        }
    }
    const tiles = [];
    for (const byMat of cells.values()) {
        const total = [...byMat.values()].reduce((s, l) => s + l.length * 3, 0);
        const arrays = Object.fromEntries(attrs.map(a => [a, new Float32Array(total * g.attributes[a].itemSize)]));
        const geometry = new T.BufferGeometry();
        const materials = [];
        let n = 0;
        for (const [index, starts] of byMat) {
            geometry.addGroup(n, starts.length * 3, materials.length);
            materials.push(mats[index] || mats[0]);
            for (const s of starts)
                for (let k = 0; k < 3; k++, n++)
                    for (const a of attrs) {
                        const src = g.attributes[a], width = src.itemSize;
                        for (let c = 0; c < width; c++) arrays[a][n * width + c] = src.array[(s + k) * width + c];
                    }
        }
        for (const a of attrs) geometry.setAttribute(a, new T.BufferAttribute(arrays[a], g.attributes[a].itemSize));
        geometry.computeBoundingSphere();
        let fitted = geometry;
        if (mesh.name === 'Campus_Interior_Stal_Meet') {
            geometry.computeBoundingBox();
            const { min, max } = geometry.boundingBox;
            if (max.x > -196.46 && min.x < -194.04 && min.z < -87.34 && max.z > -87.52) {
                // Leave a clear opening between the return door jambs.
                fitted = cutGeometry(geometry, new T.Matrix4(), {
                    walls: [-87.43], band: .085, height: 1.4,
                    openings: [{ x:-195.25, width:2.42 }]
                }) || geometry;
                if (fitted !== geometry) {
                    geometry.dispose();
                    fitted.computeBoundingSphere();
                }
            }
        }
        indexPieces(fitted, T.BufferAttribute);
        const tile = new T.Mesh(fitted, materials);
        tile.name = mesh.name;
        tile.receiveShadow = mesh.receiveShadow;
        tile.castShadow = mesh.castShadow;
        tiles.push(tile);
    }
    if (g !== mesh.geometry) g.dispose();
    mesh.geometry.dispose();
    return tiles;
}

/** How much larger the rotary platform is than its marker (see buildRotary). */
export const ROTARY_STRETCH = 1.33;

export function createBarnInteriors() {
    const root = new T.Group();
    root.name = 'Documented barn interiors';
    const interiors = Object.values(BARNS).map(id => ({ id, behaviourZones: [], robots: [] }));
    const interior = id => interiors.find(i => i.id === id);
    const barnObjects = new Map();
    const interiorTiles = [];
    const hideWith = (id, object) => {
        if (!barnObjects.has(id)) barnObjects.set(id, []);
        barnObjects.get(id).push(object);
    };
    const disabled = new Set();
    let physics = null;
    let colliders = null;
    let rotary = null;

    function zone(node) {
        const [, tag, kind, free] = node.name.match(/^Zone_([A-Za-z]+)_(Bed|Feed)(_Free)?/) || [];
        if (!BARNS[tag]) return;
        const yaw = new T.Euler().setFromQuaternion(node.quaternion, 'YXZ').y;
        const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw));
        const hx = node.scale.x, hz = node.scale.z;
        interior(BARNS[tag]).behaviourZones.push({
            kind: kind.toLowerCase(),
            x: node.position.x,
            z: node.position.z,
            w: 2 * (hx * c + hz * s),
            d: 2 * (hx * s + hz * c),
            yaw: free ? null : yaw,
            height: node.position.y
        });
    }

    function buildRotary(marker, buildings) {
        // The platform is stretched to fill the milking hall: its nearest wall (the
        // curved glass to the east) is 9.1 m from the centre; the outer hoses were at
        // 6.58 m. 1.33 leaves 0.3 m to the glass; the height is unchanged.
        const f = ROTARY_STRETCH;
        const r = marker.scale.x * f, inner = marker.scale.z * f, height = marker.scale.y, BAYS = 40;
        const { x, z } = marker.position;
        const group = new T.Group();
        group.name = 'Rotary parlour platform';
        group.position.set(x, 0, z);
        root.add(group);
        root.updateWorldMatrix(true, true);
        const pieces = [];
        const pit = [];
        buildings.traverse(node => {
            if (node.name.startsWith('Campus_Rotary_')) pieces.push(node);
            else if (node.isMesh && /^Campus_(Interior_Stal_Melk_(BasinWall|CentralBasin)|Floors_Barns_MelkBasinSurround)/.test(node.name)) pit.push(node);
        });
        for (const mesh of pieces) group.attach(mesh);
        group.scale.set(f, 1, f);
        // The operator pit and its surround floor stretch with it, about the same centre.
        const about = new T.Matrix4().makeTranslation(x, 0, z).multiply(new T.Matrix4().makeScale(f, 1, f)).multiply(new T.Matrix4().makeTranslation(-x, 0, -z));
        for (const mesh of pit) {
            mesh.updateMatrixWorld(true);
            const local = mesh.matrixWorld.clone().invert().multiply(about).multiply(mesh.matrixWorld);
            mesh.geometry = mesh.geometry.clone().applyMatrix4(local);
            mesh.geometry.computeBoundingBox();
            mesh.geometry.computeBoundingSphere();
        }
        hideWith(BARNS.Melk, group);
        const sessions = [
            [5.5, 8.5],
            [15.5, 18.5]
        ];
        return {
            group, center: [x, z], inner, outer: r, bays: BAYS, height,
            angle: 0, speed: 0, revolution: 480, occupants: new Map(), sessions,
            collision: { x, z, r, inner, bottom: -.6, top: height + 1.3 },
            inSession(date = new Date()) {
                const h = date.getHours() + date.getMinutes() / 60;
                return sessions.some(([s0, s1]) => h >= s0 && h < s1);
            },
            bayPose(j) {
                const t = ((j + 0.5) * Math.PI * 2) / BAYS + 0.0325;
                const lx = Math.cos(t), lz = -Math.sin(t);
                const cs = Math.cos(this.angle), sn = Math.sin(this.angle);
                const dx = lx * cs + lz * sn, dz = -lx * sn + lz * cs;
                const rad = (inner + r) / 2 + 0.25;
                return { x: x + dx * rad, z: z + dz * rad, yaw: Math.atan2(-dx, -dz), height };
            },
            bayAngle(j) {
                return ((j + 0.5) * Math.PI * 2) / BAYS + 0.0325;
            }
        };
    }

    function placeRobot(kind, marker, cameraCollidables) {
        const spec = ROBOTS[kind];
        const mount = new T.Group();
        mount.name = kind === 'Astronaut' ? 'Campus milking robot' : 'Barn cleaner';
        mount.position.copy(marker.position);
        mount.quaternion.copy(marker.quaternion);
        root.add(mount);
        hideWith(BARNS.EVA, mount);
        const status = { file: spec.file, loaded: false };
        interior(BARNS.EVA).robots.push(status);
        const { x, z } = marker.position;
        const bounds = new T.Box3(
            new T.Vector3(x - spec.w / 2, 0, z - spec.d / 2),
            new T.Vector3(x + spec.w / 2, spec.h + 0.04, z + spec.d / 2)
        );
        const proxy = new T.Object3D();
        proxy.name = mount.name + ' camera clearance';
        const hit = new T.Vector3();
        proxy.raycast = (raycaster, hits) => {
            if (!mount.visible || !raycaster.ray.intersectBox(bounds, hit)) return;
            const distance = hit.distanceTo(raycaster.ray.origin);
            if (distance >= raycaster.near && distance <= raycaster.far) hits.push({ distance, point: hit.clone(), object: proxy });
        };
        root.add(proxy);
        cameraCollidables.push(proxy);
        robotInstance(spec.file)
            .then(model => {
                mount.add(model);
                status.loaded = true;
            })
            .catch(() => (status.error = 'model unavailable'));
    }

    // Three r128 does not cull an instanced mesh by the combined bounds.
    // Keep collision and camera meshes registered regardless of render range.
    const ricBounds = new T.Box3(), ricParts = [];
    const detailGroups = [{bounds:ricBounds,parts:ricParts}];
    function placeRICs(markers, cameraCollidables) {
        if (!markers.length) return;
        // The supplied bins already have grilles. Keep the instance bounds for culling.
        for (const marker of markers) ricBounds.expandByPoint(marker.position);
        ricBounds.expandByScalar(2);
        new T.GLTFLoader().load('/ric-campus-lod.glb', gltf => {
            gltf.scene.updateMatrixWorld(true);
            gltf.scene.traverse(n => {
                if (!n.isMesh) return;
                const geometry = n.geometry.clone().applyMatrix4(n.matrixWorld);
                recolourRIC(geometry);
                n.material.metalness = 0;
                n.material.roughness = 0.85;
                n.material.side = T.DoubleSide;
                const mesh = new T.InstancedMesh(geometry, n.material, markers.length);
                markers.forEach((m, i) => {
                    m.updateMatrix();
                    mesh.setMatrixAt(i, m.matrix);
                });
                mesh.instanceMatrix.needsUpdate = true;
                mesh.name = 'Hokofarm RIC supplied bins';
                ricParts.push(mesh);
                mesh.receiveShadow = true;
                root.add(mesh);
                cameraCollidables.push(mesh);
            });
        });
    }

    return {
        root,
        interiors,
        load({ shell, buildings, zones, placements, colliders: campusColliders, cameraCollidables, physicsReady }) {
            shell.add(root);
            colliders = campusColliders;
            zones.sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true })).forEach(zone);
            const meet = interior(BARNS.Meet);
            meet.behaviourZones = meetZones(meet.behaviourZones);
            for (const [tag, id] of Object.entries(BARNS)) {
                const group = new T.Group();
                group.name = 'Barn interior · ' + id;
                buildings.add(group);
                hideWith(id, group);
                if (id === BARNS.Meet) addHeadlocks(group);
                for (const name of ['Campus_Interior_Stal_' + tag, 'Campus_Interior_Stal_' + tag + 'Pit']) {
                    const mesh = buildings.getObjectByName(name);
                    if (!mesh) continue;
                    const tiles = tiled(mesh);
                    mesh.parent.remove(mesh);
                    const index = cameraCollidables.indexOf(mesh);
                    if (index >= 0) cameraCollidables.splice(index, 1, ...tiles);
                    group.add(...tiles);
                    interiorTiles.push(...tiles);
                }
            }
            const markers = prefix => [...placements].filter(([name]) => name.startsWith(prefix)).map(([, m]) => m);
            const rotaryMarker = placements.get('Place_Rotary');
            if (rotaryMarker) interior(BARNS.Melk).rotary = rotary = buildRotary(rotaryMarker, buildings);
            // The rotary platform is a solid ring in the physics world, there while its barn is.
            physicsReady?.then(world => {
                physics = world;
                const c = rotary?.collision;
                if (c) physics.annulus({ x: c.x, z: c.z, inner: c.inner, outer: c.r, bottom: c.bottom, top: c.top }, 'interior:' + BARNS.Melk);
                for (const id of disabled) physics.setEnabled('interior:' + id, false);
            });
            for (const kind of Object.keys(ROBOTS)) for (const m of markers('Place_Robot_' + kind)) placeRobot(kind, m, cameraCollidables);
            placeRICs(markers('Place_RIC_'), cameraCollidables);
            // The four grilles are a separate group across campus. The silo
            // shell is visible at all ranges, only its ribs are small detail.
            for (const pattern of [
                /^Campus_Door_Springs$/, /^Site_Clamp_Tyres$/, /^Voedingstal_Trioliet_T40_Keuken$/,
                /^Campus_Interior_Ontvangst_Fittings$/, /^Campus_Interior_Stal_Meet_RIC_\d+$/, /^Campus_Silos_Meet_Corrugation$/
            ]) {
                const parts = buildings.children.filter(o => pattern.test(o.name));
                if (!parts.length) continue;
                const bounds = new T.Box3();
                for (const part of parts) {
                    part.updateWorldMatrix(true,true);
                    bounds.expandByObject(part);
                }
                detailGroups.push({bounds,parts});
            }
        },
        // Static interior tiles are in campus coordinates. Keep the outer shell
        // visible at all ranges. Visibility of the parent still follows the barn variant.
        updateDetail(eye) {
            for (const {bounds,parts} of detailGroups) {
                const show = bounds.distanceToPoint(eye) < 70;
                for (const mesh of parts) mesh.visible = show;
            }
            for (const tile of interiorTiles) {
                const { center, radius } = tile.geometry.boundingSphere;
                tile.visible = eye.distanceToSquared(center) < (110 + radius) ** 2;
            }
        },
        get rotary() {
            return rotary;
        },
        update(dt) {
            if (!rotary) return;
            if (rotary.driven) {
                rotary.group.rotation.y = rotary.angle;
                return;
            }
            const active = rotary.occupants.size > 0 || rotary.inSession();
            const target = active ? (Math.PI * 2) / rotary.revolution : 0;
            rotary.speed += (target - rotary.speed) * Math.min(1, Math.max(dt, 0) * 0.5);
            rotary.angle = (rotary.angle + rotary.speed * Math.min(Math.max(dt, 0), 0.1)) % (Math.PI * 2);
            rotary.group.rotation.y = rotary.angle;
        },
        setBarnEnabled(id, enabled) {
            for (const object of barnObjects.get(id) || []) object.visible = enabled;
            colliders?.setEnabled('Collider_Stal_' + TAG[id], enabled);
            if (enabled) disabled.delete(id);
            else disabled.add(id);
            physics?.setEnabled('interior:' + id, enabled);
        }
    };
}
