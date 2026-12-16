import { bindCampusHedges } from './campus-hedges.js';
import { THREE as T } from '../lib/three.js';

// Dressing that used to be built here in JavaScript is now authored in
// campus-playable.blend (collection `Dressing`).
// The GLB brings it in by name; this file only does what glTF cannot:
//  - linked duplicates (fence posts, tree belts, shrubs, tyres, polder herd)
//    arrive as one mesh object per copy and become an InstancedMesh again;
//  - the wind turbine rotors spin;
//  - material flags glTF has no field for travel in the material name:
//    `*_Standard` keeps the plain shading, `*_Decal` draws on top of its face.

const INSTANCED = /^(Fences_|Dressing_|Polder_)/;
const MIN_COPIES = 4;
const SHADOWS = /^(Fences_|Dressing_|Station_|DoorLeaf_|RaceFlag|Kitchen_Stack_)/;
const NO_RAYCAST = /^(Polder_|Praktijkstal_RoofUndersides|NoGo_)/;
const TURBINE_SPEEDS = [0.27, 0.24, 0.31, 0.22];
// Shown by the story when needed (no-go tape, the kitchen task's feed stacks).
const HIDDEN_AT_START = /^(NoGo_|Kitchen_Stack_)/;

/** Linked duplicates keep their per-material parts, so their shared geometry stays shared. */
export const keepsItsParts = name => INSTANCED.test(name) || name.startsWith('Door_') || name === 'EVA_Completion';

/** Material flags carried in the name. */
export function dressingMaterial(material) {
    if (!material) return material;
    if (/_Standard$/.test(material.name)) material.userData.keepStandard = true;
    if (/_Decal$/.test(material.name)) {
        material.polygonOffset = true;
        material.polygonOffsetFactor = -2;
        material.depthWrite = false;
    }
    return material;
}

/** A copy's meshes: the node itself, or the per-material meshes of a multi-material node. */
function partsOf(node) {
    if (node.isMesh) return node.children.length ? null : [node];
    return node.children.length && node.children.every(c => c.isMesh && !c.children.length) ? node.children : null;
}

/** Meshes (or multi-material groups) that share their geometry become one InstancedMesh per part. */
function instanceCopies(parent) {
    const byShape = new Map();
    for (const node of parent.children) {
        const parts = INSTANCED.test(node.name) && partsOf(node);
        if (!parts) continue;
        const key = parts.map(p => p.geometry.uuid + ':' + [].concat(p.material).map(m => m.uuid).join(',')).join('|');
        if (!byShape.has(key)) byShape.set(key, []);
        byShape.get(key).push(node);
    }
    let made = 0;
    const local = new T.Matrix4();
    for (const nodes of byShape.values()) {
        if (nodes.length < MIN_COPIES) continue;
        const first = nodes[0];
        partsOf(first).forEach((part, p) => {
            const mesh = new T.InstancedMesh(part.geometry, part.material, nodes.length);
            mesh.name = first.name.replace(/_\d+$/, '') + (first.isMesh ? '' : '_' + p);
            nodes.forEach((node, i) => {
                node.updateMatrix();
                const own = partsOf(node)[p];
                own.updateMatrix();
                local.copy(node.matrix);
                if (own !== node) local.multiply(own.matrix);
                mesh.setMatrixAt(i, local);
            });
            mesh.instanceMatrix.needsUpdate = true;
            mesh.castShadow = SHADOWS.test(first.name);
            mesh.receiveShadow = true;
            // r128 culls instanced meshes by the unit shape at the origin.
            mesh.frustumCulled = false;
            parent.add(mesh);
        });
        for (const node of nodes) parent.remove(node);
        made++;
    }
    return made;
}

export function bindCampusDressing(buildings) {
    buildings.updateMatrixWorld(true);
    bindCampusHedges(buildings);
    const instanced = instanceCopies(buildings);
    buildings.traverse(o => {
        if (!o.isMesh) return;
        let top = o;
        while (top.parent && top.parent !== buildings) top = top.parent;
        if (SHADOWS.test(top.name)) o.castShadow = true;
        if (NO_RAYCAST.test(top.name)) o.raycast = () => {};
    });
    for (const node of buildings.children) if (HIDDEN_AT_START.test(node.name)) node.visible = false;
    const turbines = [];
    buildings.traverse(o => {
        const m = /^Polder_Turbine_(\d+)_Rotor$/.exec(o.name);
        if (m) turbines.push({ rotor: o, rest: o.quaternion.clone(), speed: TURBINE_SPEEDS[(+m[1] - 1) % TURBINE_SPEEDS.length] });
    });
    const byName = name => buildings.getObjectByName(name) || null;
    const spin = new T.Quaternion(), zAxis = new T.Vector3(0, 0, 1);
    let clock = 0;
    return {
        instanced,
        byName,
        /** Every object whose name starts with `prefix`. */
        named(prefix) {
            const out = [];
            buildings.traverse(o => o.name.startsWith(prefix) && out.push(o));
            return out;
        },
        update(dt) {
            clock += dt;
            for (const t of turbines) t.rotor.quaternion.copy(t.rest).multiply(spin.setFromAxisAngle(zAxis, clock * t.speed));
        }
    };
}
