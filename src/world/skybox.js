import { THREE as T } from '../lib/three.js';

const id = 'voedingstal-kijkruimte';
const center = -90.9,
    width = 1.7,
    wall = -23.53;
const offset = -0.26; // Pocket runs along the room side, clear of the landing and jambs.

export function skyboxNavigation(nav) {
    return {
        ...nav,
        doors: nav.doors.map((door) =>
            door.id !== id
                ? door
                : {
                      ...door,
                      width,
                      motion: 'slide',
                      singleLeaf: true,
                      slideDirection: -1,
                      slideOffset: offset
                  }
        ),
        levels: nav.levels.map((level) =>
            level.id !== 'sf-door'
                ? level
                : {
                      ...level,
                      outer: level.outer.map(([x, z]) => [center + Math.sign(x - center) * (width / 2 - 0.08), z])
                  }
        )
    };
}

export function fitSkybox(buildings) {
    const point = new T.Vector3();
    // The opening is cut through the siding, two trim layers and stair enclosure.
    for (const root of buildings.children) {
        if (
            !/^(Campus_Building_Sheds_Campus\.?009|Campus_DoorFrames_Barns(?:\.?001)?|Voedingstal_SF_Trap)$/.test(
                root.name
            )
        )
            continue;
        root.traverse((mesh) => {
            if (!mesh.isMesh) return;
            mesh.updateWorldMatrix(true, false);
            const inverse = mesh.matrixWorld.clone().invert();
            const p = mesh.geometry.attributes.position;
            for (let i = 0; i < p.count; i++) {
                point.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld);
                const dx = point.x - center;
                if (
                    Math.abs(point.z - wall) > 0.21 ||
                    point.y < 4.27 ||
                    point.y > 6.61 ||
                    Math.abs(dx) < 0.55 ||
                    Math.abs(dx) > 0.71
                )
                    continue;
                point.x += (Math.sign(dx) * (width - 1.2)) / 2;
                point.applyMatrix4(inverse);
                p.setXYZ(i, point.x, point.y, point.z);
            }
            p.needsUpdate = true;
            mesh.geometry.computeBoundingBox();
            mesh.geometry.computeBoundingSphere();
        });
    }
    const panel = buildings.getObjectByName('DoorLeaf_' + id + '_00');
    if (!panel) return;
    panel.scale.x *= (width - 0.025) / 1.175;
    panel.position.z = offset;
    const track = new T.Mesh(
        new T.BoxGeometry(2 * width + 0.24, 0.105, 0.17),
        new T.MeshStandardMaterial({ color: 0x333d42, roughness: 0.6 })
    );
    track.name = 'Kijkruimte · schuifrail';
    track.position.set(center - width / 2 - 0.05, 6.56, wall + offset);
    buildings.add(track);
}
