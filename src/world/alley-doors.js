import { THREE as T } from '../lib/three.js';
import { propBatch } from './forecourt.js';
import { cutGeometry } from './mesh-clipping.js';

// The paired cattle fences terminate on the west wall. The two shells of
// the transition barn meet across the same feed lane as the measuring pens.
export const ALLEY_DOORS = [
    { id: 'milk-fenced-entry', name: 'Melkstal · koepad', center: [-165.87, -27.30], normal: [-1, 0], tangent: [0, 1] },
    { id: 'meet-transition', name: 'Transitiestal · voergang', center: [-209.70, -42.615], normal: [0, 1], tangent: [1, 0] },
    { id: 'meet-rear', name: 'Meetstal · achterdeur', center: [-209.70, -134.61], normal: [0, -1], tangent: [-1, 0] }
];
const [milk] = ALLEY_DOORS;
const width = 3.2, height = 3.3; // seven existing Blender leaves and their tracks

export function alleyNavigation(nav) {
    const template = nav.doors.find(d => d.id === milk.id);
    const doors = nav.doors.filter(d => d !== template);
    // The footprint has a narrow unwalkable strip under the open canopy.
    // Bridge it on three sides. The curved glass has its own mesh collision.
    const walkable = [...nav.walkable, {
        outer: [[-155,12],[-128,12],[-128,22.3],[-155,22.3]],
        holes: [], bounds: [-155,12,-128,22.3]
    }];
    // The exported yard stops short of the north wall by up to 62 cm.
    // Bridge the seam and use the physical wall for the entire frontage.
    walkable.push({
        outer: [[-165.87,-30.5],[-128.47,-30.5],[-128.47,-29.12],[-165.87,-29.12]],
        holes: [], bounds: [-165.87,-30.5,-128.47,-29.12]
    });
    for (const d of ALLEY_DOORS) {
        doors.push({ ...template, ...d, barn: d === milk ? template.barn : 'Campus_Building_Sheds_Campus_9' });
        const [x, z] = d.center;
        const w = d === milk ? 1 : width / 2 - .25, h = d === milk ? width / 2 - .25 : 1;
        walkable.push({ outer: [[x-w,z-h], [x+w,z-h], [x+w,z+h], [x-w,z+h]], holes: [], bounds: [x-w,z-h,x+w,z+h] });
    }
    return { ...nav, doors, walkable };
}

function barrier(colliders, name, x0, z0, x1, z1, h = 3.3) {
    const wall = new T.Object3D();
    wall.name = 'Collider_Alley_' + name;
    wall.position.set((x0+x1)/2, h/2, (z0+z1)/2);
    wall.scale.set(Math.hypot(x1-x0,z1-z0)/2, h/2, .10);
    wall.rotation.y = Math.atan2(z0-z1, x1-x0);
    colliders.add(wall);
}

// Keep each sliding section on its original pivot so its frame and glazing
// follow the same track when the door rolls up.
function sectionDoor(door) {
    for (const leaf of door.children) {
        if (!leaf.name.startsWith('DoorLeaf_')) continue;
        // Multi-material GLB leaves load as groups of primitives.
        if (!leaf.isMesh) leaf.clear();
        const {box,part,batch} = propBatch(leaf);
        const pitch = height/7;
        if (leaf.position.y < 2*pitch) {
            part(box(3.16,pitch-.006,.12),0x333a40,0,0,0);
        } else {
            const frame = 0xb1b5b3;
            for (const side of [-1,1])
                part(box(3.16,.031,.12),frame,0,side*(pitch-.031)/2,0);
            for (let i=-2;i<=2;i++)
                part(box(.044,pitch-.062,.12),frame,i*.779,0,0);
            part(box(3.116,pitch-.062,.023),0x505c60,0,0,0);
        }
        batch('Section',true);
        if (!leaf.isMesh) continue;
        const section = leaf.children.at(-1);
        leaf.geometry = section.geometry;
        leaf.material = section.material;
        leaf.remove(section);
    }
}

export function fitAlleyDoors(buildings, colliders) {
    const template = buildings.getObjectByName('Door_' + milk.id);
    const frame = buildings.children.filter(o => o.name.startsWith('Campus_DoorFrames_' + milk.id + '_'));
    const origin = template.position.clone();
    const prefix = 'Campus_Building_Sheds_Campus';
    for (const node of buildings.children) {
        const west = /^Campus_Building_Sheds_Campus\.?003$/.test(node.name);
        if (!west && !/^(?:Recovered_BarnScreen_)?Campus_Building_Sheds_Campus\.?00[467]$|^Campus_Walls_Meet_InnerConcrete$/.test(node.name)) continue;
        const plan = {
            walls: west ? [milk.center[0]] : ALLEY_DOORS.slice(1).map(d => d.center[1]),
            band: .28, height, openings: [{ x: west ? milk.center[1] : ALLEY_DOORS[1].center[0], width }]
        };
        node.traverse(mesh => {
            if (!mesh.isMesh) return;
            mesh.updateWorldMatrix(true, false);
            const cut = cutGeometry(mesh.geometry, mesh.matrixWorld, plan, west ? 'x' : 'z');
            if (!cut) return;
            mesh.geometry.dispose();
            mesh.geometry = cut;
            cut.computeBoundingBox();
            cut.computeBoundingSphere();
        });
    }
    // Fit the three rail posts and divider behind the inside face of the north wall.
    // The exported post ends and their connecting rails shared a centre at -29.4.
    for (const name of ['Campus_Interior_Melk_HoldingFences', 'Campus_Interior_Melk_HoldingWall']) {
        buildings.getObjectByName(name)?.traverse(mesh => {
            if (!mesh.isMesh) return;
            const g = mesh.geometry, p = g.attributes.position;
            for (let i=0; i<p.count; i++) {
                if (p.getZ(i) < -29.05) p.setZ(i, p.getZ(i) + .36);
            }
            p.needsUpdate = true;
            g.computeBoundingSphere();
            g.computeBoundingBox();
        });
    }
    // Seal the old north opening using the same two finishes as its neighbours.
    const shell = buildings.getObjectByName(prefix + '003') || buildings.getObjectByName(prefix + '.003');
    const finishes = [];
    shell.traverse(m => { if (m.isMesh) finishes.push(...[m.material].flat()); });
    for (const [material, y, h] of [['DC_BarnBase', .75, 1.5], ['DC_BarnCladding', 2.4, 1.8]]) {
        // The GLB is single-skin here. Continue its measured UV pitch across
        // the opening instead of stretching one repeat over each filler panel.
        const panel = new T.PlaneGeometry(width, h);
        const { position, uv } = panel.attributes;
        for (let i=0; i<position.count; i++) {
            const v = y + position.getY(i);
            uv.setXY(i, (origin.x + position.getX(i))/3, .5 + (v - 1.5) * .783 / 3);
        }
        const finish = (finishes.find(m => m.name === material) || finishes[0]).clone();
        finish.side = T.DoubleSide;
        const patch = new T.Mesh(panel, finish);
        patch.position.copy(origin);
        patch.position.y = y;
        patch.receiveShadow = patch.castShadow = true;
        patch.name = 'Campus_Walls_Melk_North_' + material;
        buildings.add(patch);
    }
    barrier(colliders, 'North', -165.87, origin.z, -128.47, origin.z);
    sectionDoor(template);
    // Clone before moving the original; the frame vertices use campus coordinates.
    for (const d of [...ALLEY_DOORS].reverse()) {
        const [x,z] = d.center;
        const angle = Math.atan2(...d.normal);
        const door = d === milk ? template : template.clone();
        door.name = 'Door_' + d.id;
        door.position.set(x, 0, z);
        door.rotation.y = angle;
        for (const panel of door.children) panel.name = panel.name.replace(milk.id, d.id);
        if (d !== milk) buildings.add(door);
        const transform = new T.Matrix4().makeTranslation(x,0,z)
            .multiply(new T.Matrix4().makeRotationY(angle))
            .multiply(new T.Matrix4().makeTranslation(-origin.x,0,-origin.z));
        for (const src of frame) {
            const piece = d === milk ? src : src.clone();
            piece.name = piece.name.replace(milk.id, d.id);
            piece.applyMatrix4(transform);
            if (piece !== src) buildings.add(piece);
        }
        if (d === milk) {
            barrier(colliders, 'WestCorner', x,-29.17,x,z-width/2);
            barrier(colliders, 'West', x,z+width/2,x,-2.63);
        } else {
            barrier(colliders, d.id+'West', -212.06,z,x-width/2,z);
            barrier(colliders, d.id+'East', x+width/2,z,-193.46,z);
        }
    }
}
