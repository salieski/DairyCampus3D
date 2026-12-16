import { inletOffset, sinkDrainBed } from './aerial-layout.js';
import { blendPolder } from '../render/polder.js';
import { THREE as T } from '../lib/three.js';
import { paintShallows, shoreline } from '../render/stylized-water.js';
import { campusKind } from './campus-kinds.js';
import { pavingAtReedRoots } from '../render/paving-verges.js';
import { siteLandscapeMaterial } from '../render/landscape-materials.js';
import { AUTO_COLLIDE_SITE } from '../physics/prop-collision.js';

const SITE_GLB = '/site-ground.glb?v=4';
const EXTRA_GLBS = ['/entrance-gate.glb?v=7'];
const BARE_GROUND = /^Site_Cover_(Ploughed|Apron|Track|Plot|LagoonYard)/;
const MASK_SIZE = 2048;

// Reinvest some of the original 24 stems per tuft in low, irregular fringes.
// Cap the total triangle count at the original 72 triangles per authored tuft.
function reedClusterGeometry() {
    const positions = [], uv = [], indices = [];
    let seed = 41;
    const random = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
    for (let i = 0; i < 16; i++) {
        const angle = i * 2.39996, radius = .48 * Math.sqrt(random());
        const x = Math.cos(angle) * radius, z = Math.sin(angle) * radius;
        const turn = random() * Math.PI * 2, dx = Math.cos(turn), dz = Math.sin(turn);
        const height = .49 + random() * .51, lean = .08 + random() * .23;
        const width = .014 + random() * .012, first = positions.length / 3;
        const straight = i%2===0;
        for (const t of straight ? [0] : [0, .65]) {
            const cx = x + dx * lean * t * t, cz = z + dz * lean * t * t;
            for (const side of [-1, 1]) {
                // Short roots extend below the waterline even on sloping banks.
                positions.push(cx - dz * width * side, t === 0 ? -.18 : height*t, cz + dx * width * side);
                uv.push((side + 1) * .5, 1 - t);
            }
        }
        positions.push(x + dx * lean, height, z + dz * lean); uv.push(.5, 0);
        if (straight) indices.push(first,first+2,first+1);
        else indices.push(first, first + 2, first + 1, first + 1, first + 2, first + 3, first + 2, first + 4, first + 3);
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    geometry.setIndex(indices); geometry.computeVertexNormals(); geometry.computeBoundingSphere();
    return geometry;
}

// The woodland export batches whole rows of identical ico-sphere crowns. Break up
// their silhouettes in metres, once, on the geometry used by both light and shadow.
function shapeTreeCrowns(mesh) {
    const geometry = mesh.geometry;
    const points = geometry.attributes.position;
    const normals = geometry.attributes.normal;
    for (let i = 0; i < points.count; i++) {
        const x = points.getX(i), y = points.getY(i), z = points.getZ(i);
        const lobe = .33 * Math.sin(x * 1.7 + z * .61) * Math.sin(y * 2.2 - z * 1.3);
        points.setXYZ(i, x + normals.getX(i) * lobe, y + normals.getY(i) * lobe, z + normals.getZ(i) * lobe);
    }
    points.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
}

// A second, lower layer of wet grasses follows the water mesh, with breaks
// between patches and a setback from paved paths and bridges.
export function bankTufts(edges, pavingAt, limit) {
    const tufts = [];
    let seed = 227;
    const random = () => (seed = (Math.imul(seed,1664525) + 1013904223) >>> 0) / 4294967296;
    for (const [a,b] of edges) {
        const length = a.distanceTo(b);
        for (let d=.27+random()*.46; d<length; d+=.52+random()*.53) {
            const point = a.clone().lerp(b,d/length);
            const {x,z} = point;
            const patch = .5 + .24*Math.sin(x*.52+z*.37) + .24*Math.cos(z*.67-x*.48);
            const pond = x>-65 && x<-30 && z>-80 && z<132;
            if (patch < .21 || (!pond && random()>.14) || pavingAt(x,z)>.04) continue;
            point.x += (random()-.5)*.49;
            point.z += (random()-.5)*.49;
            if (pavingAt(point.x,point.z)>.04) continue;
            point.y -= .065;
            tufts.push({point, turn: random()*Math.PI*2, height: .39+.6*patch, priority: random()+(pond ? 1 : 0)});
        }
    }
    return tufts.sort((a,b) => b.priority-a.priority).slice(0,limit);
}

function instanceReeds(group, edges) {
    const meshes = group.children.filter(child => child.isMesh);
    if (!meshes.length) return;
    const pavingAt = pavingAtReedRoots();
    const fringe = bankTufts(edges, pavingAt, Math.floor(meshes.length / 2));
    const instanced = new T.InstancedMesh(reedClusterGeometry(), meshes[0].material, meshes.length + fringe.length);
    const tint = new T.Color();
    let count = 0;
    function plant(mesh, green) {
        mesh.updateMatrix();
        instanced.setMatrixAt(count, mesh.matrix);
        instanced.setColorAt(count++, tint.setRGB(1.-.55*green, .95-.21*green, .91-.48*green));
    }
    for (const mesh of meshes) {
        mesh.position.z += inletOffset(mesh.position.x,mesh.position.z);
        const {x,z} = mesh.position;
        const onPaving = pavingAt(x,z);
        group.remove(mesh);
        if (onPaving > .43) continue;
        const variation = .5 + .5*Math.sin(x*7.17 + z*13.31);
        const setback = 1 - T.MathUtils.smoothstep(onPaving,.04,.46);
        const patch = .5 + .5*Math.sin(x*.71 + Math.sin(z*.45))*Math.cos(z*.54);
        const width = (.85 + .7*patch + .25*variation) * (.4 + .6*setback);
        // Some authored root planes sit up to 18 cm above the water.
        // Sink the base without lowering the varied crown of the bed.
        const drop = Math.max(0, mesh.position.y + .46);
        mesh.position.y -= drop;
        mesh.scale.multiply(new T.Vector3(width, (.46 + .42*patch + .29*variation)*(.36 + .64*setback), width));
        mesh.scale.y += drop;
        plant(mesh, .12 + .64*(1.-patch) + .20*variation);
    }
    group.updateWorldMatrix(true,false);
    const tuft = new T.Object3D();
    for (const {point, turn, height} of fringe) {
        tuft.position.copy(group.worldToLocal(point));
        tuft.rotation.y = turn;
        tuft.scale.set(1.13,height,1.13);
        plant(tuft, .53 + .43*Math.sin(turn)**2);
    }
    instanced.count = count;
    instanced.name = group.name;
    instanced.receiveShadow = true;
    group.add(instanced);
}

function rasterize(meshes) {
    const bounds = new T.Box3();
    meshes.forEach(mesh => bounds.expandByObject(mesh));
    const box = { x: bounds.min.x, z: bounds.min.z, w: bounds.max.x - bounds.min.x, d: bounds.max.z - bounds.min.z };
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = MASK_SIZE;
    const g = canvas.getContext('2d');
    g.fillStyle = g.strokeStyle = '#fff';
    g.lineWidth = 1.5;
    const v = new T.Vector3();
    for (const mesh of meshes) {
        const pos = mesh.geometry.attributes.position;
        const index = mesh.geometry.index;
        const count = index ? index.count : pos.count;
        g.beginPath();
        for (let i = 0; i < count; i += 3) {
            for (let k = 0; k < 3; k++) {
                v.fromBufferAttribute(pos, index ? index.getX(i + k) : i + k).applyMatrix4(mesh.matrixWorld);
                const u = ((v.x - box.x) / box.w) * MASK_SIZE;
                const w = ((v.z - box.z) / box.d) * MASK_SIZE;
                if (k) g.lineTo(u, w);
                else g.moveTo(u, w);
            }
            g.closePath();
        }
        g.fill();
        g.stroke();
    }
    return { box, data: g.getImageData(0, 0, MASK_SIZE, MASK_SIZE).data };
}

function registerObstacles(root, campus) {
    const found = [];
    root.traverse(node => node.name.startsWith('Obstacle_') && found.push(node));
    const position = new T.Vector3();
    const quaternion = new T.Quaternion();
    const scale = new T.Vector3();
    for (const node of found) {
        node.updateWorldMatrix(true, false);
        node.matrixWorld.decompose(position, quaternion, scale);
        const axis = new T.Vector3(1, 0, 0).applyQuaternion(quaternion);
        const length = Math.hypot(axis.x, axis.z) || 1;
        campus.addObstacle?.({ x: position.x, z: position.z, c: axis.x / length, s: axis.z / length, w: scale.x * 2, d: scale.z * 2 });
        node.parent.remove(node);
    }
    return found.length;
}

function loadExtras(campus, stats) {
    const loader = new T.GLTFLoader();
    return Promise.all(
        EXTRA_GLBS.map(url =>
            loader
                .loadAsync(url)
                .then(gltf => {
                    gltf.scene.updateMatrixWorld(true);
                    stats.obstacles = (stats.obstacles || 0) + registerObstacles(gltf.scene, campus);
                    gltf.scene.traverse(mesh => {
                        if (!mesh.isMesh) return;
                        mesh.castShadow = true;
                        mesh.receiveShadow = true;
                    });
                    (campus.context || campus.root).add(gltf.scene);
                })
                .catch(error => console.warn('Site prop unavailable', url, error))
        )
    );
}

export function removeDuplicateSiteMeshes(root, existing) {
    const duplicates=[];
    root.traverse(o => { if ((o.isMesh || /^Site_Cover_Parcel_/.test(o.name)) && existing.getObjectByName(o.name)) duplicates.push(o); });
    for (const mesh of duplicates) mesh.parent.remove(mesh);
    return duplicates.length;
}

export function createSiteGround({ campus }) {
    let mask = null;
    const stats = {};

    const ready = campus.ready
        .then(() => new T.GLTFLoader().loadAsync(SITE_GLB))
        .then(gltf => {
            const root = gltf.scene;
            // Newer campus exports already contain the authored covers and yards.
            // Loading the old copy on top creates z-fighting and doubles their draw calls.
            stats.duplicateSurfacesRemoved=removeDuplicateSiteMeshes(root, campus.root);
            root.name = 'Site ground';
            sinkDrainBed(root);
            (campus.context || campus.root).add(root);
            const woodland = root.getObjectByName('Site_Woodland');
            if (woodland) woodland.name = 'Campus woodland';
            const edges = [];
            campus.root.traverse(m => {
                if (m.isMesh && campusKind(m) === 'floor_water') edges.push(...shoreline(m));
            });
            paintShallows(edges, campus.root);
            const reeds = root.getObjectByName('Site_Reeds');
            if (reeds) {
                instanceReeds(reeds,edges);
                stats.reeds = reeds.children[0]?.count || 0;
            }
            root.updateMatrixWorld(true);
            campus.root.traverse(node => {
                if (AUTO_COLLIDE_SITE.test(node.name) && !AUTO_COLLIDE_SITE.test(node.parent?.name || '')) campus.autoCollision?.addObject(node, 'site');
            });
            const bare = [];
            campus.root.traverse(o => { if(o.isMesh && BARE_GROUND.test(o.name)) bare.push(o); });
            root.traverse(mesh => {
                if (!mesh.isMesh) return;
                if (/^Site_Tree_Crowns_/.test(mesh.name)) shapeTreeCrowns(mesh);
                const cover = mesh.name.startsWith('Site_Cover_');
                mesh.material = Array.isArray(mesh.material) ? mesh.material.map(siteLandscapeMaterial) : siteLandscapeMaterial(mesh.material);
                mesh.receiveShadow = true;
                mesh.castShadow = !cover && mesh.name !== 'Site_Reeds';
                for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
                    if (cover && !material.userData.landscapeSurface) {
                        material.polygonOffset = true;
                        material.polygonOffsetFactor = -1;
                        material.polygonOffsetUnits = -4;
                    }
                    if (material.transparent) {
                        material.transparent = false;
                        material.alphaTest = 0.45;
                        material.depthWrite = true;
                        material.side = T.DoubleSide;
                    }
                }
            });
            blendPolder(campus.root, root);
            if (bare.length) mask = rasterize(bare);
            stats.meshes = 0;
            root.traverse(o => o.isMesh && stats.meshes++);
            return loadExtras(campus, stats);
        })
        .catch(error => console.warn('Site ground unavailable', error));

    function bladeAllowed(x, z) {
        if (!mask) return true;
        const { box, data } = mask;
        const u = Math.floor(((x - box.x) / box.w) * MASK_SIZE);
        const v = Math.floor(((z - box.z) / box.d) * MASK_SIZE);
        if (u < 0 || v < 0 || u >= MASK_SIZE || v >= MASK_SIZE) return true;
        return data[(v * MASK_SIZE + u) * 4 + 3] < 128;
    }

    return { ready, bladeAllowed, stats };
}
