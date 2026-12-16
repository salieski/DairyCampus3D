import { THREE as T } from '../lib/three.js';

import { RECEPTION, RECEPTION_REFERENCES, receptionAreaClosed } from './reception-layout.js';
export { RECEPTION, receptionAreaClosed } from './reception-layout.js';

export function receptionPlan(data) {
    const entry = data.doors.find(d => d.id === 'front-annex-entry');
    const footprint = data.barns.find(b => b.id === 'front-annex').footprint.outer;
    const hallEntry = data.doors.find(d => d.id === 'main-reception');
    const n = entry.normal;
    const right = [n[1], -n[0]];

    const projected = footprint.map(([x, z]) => {
        const dx = x - entry.center[0];
        const dz = z - entry.center[1];
        return [dx * right[0] + dz * right[1], -dx * n[0] - dz * n[1]];
    });

    const minU = Math.min(...projected.map(p => p[0]));
    const origin = [entry.center[0] + right[0] * minU, entry.center[1] + right[1] * minU];
    const width = Math.max(...projected.map(p => p[0])) - minU;
    const depth = Math.max(...projected.map(p => p[1]));

    const world = (u, v) => [origin[0] + right[0] * u - n[0] * v, origin[1] + right[1] * u - n[1] * v];
    const local = (x, z) => [(x - origin[0]) * right[0] + (z - origin[1]) * right[1], -(x - origin[0]) * n[0] - (z - origin[1]) * n[1]];
    const door = (id, name, u, v, w, h = 2.5) => ({ id, name, barn: 'front-annex', style: 'public-interior', motion: 'hinged', center: world(u, v), normal: n, tangent: right, width: w, height: h });

    const sideDoor = (id, name, u, v, width, height, outward, extra = {}) => ({
        ...door(id, name, u, v, width, height),
        normal: right.map(x => x * outward),
        tangent: n.map(x => x * -outward), ...extra,
    });
    const entryU = local(...entry.center)[0];
    const staffViewer = [RECEPTION.staffWall + RECEPTION.staffFacing * 2.5, RECEPTION.staffV];
    const courtyardDoor = sideDoor('main-reception', 'Receptie · buitendeur binnenplaats', -.07, RECEPTION.exteriorDoorV, 1.6, 2.3, -1, { style: 'reception-court', doubleLeaf: true });
    return {
        origin, width, depth, world, local, layout: RECEPTION, references: RECEPTION_REFERENCES,
        replacementDoors: [courtyardDoor, { ...entry, automatic: true, sourceHeight: entry.height, height: RECEPTION.notch.height - .32 }],
        staffViewer,
        arrival: [[entryU, -3.2], [entryU, RECEPTION.notch.end + 1.6], [staffViewer[0], RECEPTION.notch.end + 1.6], staffViewer],
        angle: Math.atan2(n[0], n[1]),
        doors: [
            { ...door('reception-lobby', 'Receptie · dubbele binnendeur', entryU, RECEPTION.notch.end, 2.2), doubleLeaf: true },
            { ...hallEntry, id: 'reception-hall', name: 'Receptie · ontvangstruimte', doubleLeaf: true, holdOpen: true },
            { ...door('reception-office', 'Receptie · kantoor gesloten', RECEPTION.officeDoor, RECEPTION.lobbyEnd, .95), locked: true },
            sideDoor('reception-gang', 'Receptie · schuifdeur gesloten', RECEPTION.publicRight, RECEPTION.slideDoorV, 1.65, 2.6, 1, { style: 'barnx', motion: 'sliding', locked: true, singleLeaf: true }),
        ]
    };
}

export function createReceptionInterior(plan, shell) {
    const root = new T.Group();
    root.name = 'Reception interior';
    root.position.set(plan.origin[0], 0, plan.origin[1]);
    root.rotation.y = plan.angle;
    shell.add(root);

    const fill = new T.PointLight(0xfff5e4, .20, 18, 1); fill.position.set(5.4, 3.7, -5); root.add(fill);

    return {
        root, plan,
        /** In one of the closed rooms (their collision is in the physics world; this is for checks). */
        closedAt(x, z) {
            const [u, v] = plan.local(x, z);
            return receptionAreaClosed(u, v, plan.width, plan.depth);
        }
    };
}
