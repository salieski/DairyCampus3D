import { THREE as T } from '../lib/three.js';

// Campus metres. Keep the two pitches seated on the existing brick gables.
// The angled wall cuts across the straight edge of the entrance overhang.
const ridge = -0.12,
    front = 61.54,
    east = 9.17,
    west = -8.02;
const height = (x) => 10.68 - Math.abs(x - ridge) * (x < ridge ? 0.39055 : 0.415);
const edge = (x) => 57.05 + (x - ridge) * Math.tan(Math.PI / 12);
const columns = [
    [-6.9905, 56.2265],
    [4.697, 59.3585]
];
const seat = (x) => height(x) - 0.32;

// The frame export already contains two 130 mm uprights. Keep their yaw,
// but land them between the base plates and the new girder bearing plates.
function fitColumns(buildings) {
    const group = buildings.getObjectByName('Campus_DoorFrames');
    group?.traverse((mesh) => {
        if (!mesh.isMesh) return;
        mesh.updateWorldMatrix(true, false);
        const point = new T.Vector3(),
            local = mesh.matrixWorld.clone().invert();
        const p = mesh.geometry.attributes.position;
        for (let i = 0; i < p.count; i++) {
            point.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld);
            for (const [x, z] of columns) {
                if (Math.abs(point.x - x) > 0.085 || Math.abs(point.z - z) > 0.085) continue;
                point.set(x + (point.x - x) * 1.31, point.y < 1 ? 0.166 : seat(x), z + (point.z - z) * 1.31);
                point.applyMatrix4(local);
                p.setXYZ(i, point.x, point.y, point.z);
                break;
            }
        }
        p.needsUpdate = true;
        mesh.geometry.computeBoundingBox();
        mesh.geometry.computeBoundingSphere();
    });
}

function boards(material) {
    material.onBeforeCompile = (shader) => {
        shader.vertexShader =
            'varying vec3 roofPoint;\n' +
            shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nroofPoint = position;');
        shader.fragmentShader =
            'varying vec3 roofPoint;\n' +
            shader.fragmentShader.replace(
                '#include <color_fragment>',
                `#include <color_fragment>
            vec3 n = abs(normalize(cross(dFdx(roofPoint),dFdy(roofPoint))));
            float u = (n.x > .8 ? roofPoint.z : roofPoint.x) / .155;
            float v = n.y > .7 ? roofPoint.z : roofPoint.y;
            float id = floor(u);
            float tone = fract(sin(id*17.27)*359.3);
            float warp = .09*sin(v*2.7+id)+.08*sin(v*5.2+u*3.);
            float grain = sin(33.*u+warp*5.)+.6*sin(82.*u+warp*9.);
            float streak = sin(9.*u+.43*sin(14.*u+v*1.7)+sin(v*.8+id));
            float age = .5+.5*sin(u*.95+sin(2.7*u+v*.5));
            float detail = 1.-smoothstep(.02,.18,fwidth(u));
            float joint = min(fract(u),1.-fract(u));
            float gap = 1.-smoothstep(.003,.018+fwidth(u)*.6,joint);
            diffuseColor.rgb *= (.63+.46*tone+.18*age+.12*grain*detail+.08*streak)*(1.-.61*gap);
            if(n.y>.7) diffuseColor.rgb *= vec3(.38,.34,.31);`
            );
    };
    return material;
}

export function fitCanopy(buildings, { add, box, block, finish, concrete, steel }) {
    const old = buildings.getObjectByName('Receptie_Floors');
    if (!old) return;
    // Despite its exported name, this node contains only the roof skin,
    // fascia and soffit. Replace all three together to leave the sky bays open.
    old.parent.remove(old);
    fitColumns(buildings);
    const timber = boards(finish(0x9a9287, { side: T.DoubleSide }));
    const zinc = finish(0x58656a, { metalness: 0.32, roughness: 0.58, side: T.DoubleSide });
    const frame = finish(0x41494b, { metalness: 0.25, roughness: 0.7 });
    const flashing = finish(0x30383a);
    function face(m, points) {
        const g = new T.BufferGeometry();
        g.setAttribute('position', new T.Float32BufferAttribute(points.flat(), 3));
        g.setAttribute('uv', new T.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
        g.setIndex([0, 1, 2, 0, 2, 3]);
        g.computeVertexNormals();
        add(m, g);
    }
    function beam(m, a, b, w, d = w) {
        const start = new T.Vector3(...a),
            end = new T.Vector3(...b);
        const delta = end.clone().sub(start);
        const g = new T.BoxGeometry(w, delta.length(), d);
        g.applyMatrix4(
            new T.Matrix4().makeRotationFromQuaternion(
                new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), delta.normalize())
            )
        );
        add(m, g.translate(...start.lerp(end, 0.5).toArray()));
    }
    // Top surface and underside share each edge. Keep the standing seams
    // running down the slope. The last two bays on the right are open.
    const back = (x) => edge(x) - 14.61;
    function deck(l, r, near, far, ends) {
        const below = [
            [l, near(l)],
            [r, near(r)],
            [r, far(r)],
            [l, far(l)]
        ].map(([x, z]) => [x, height(x), z]);
        const above = below.map(([x, y, z]) => [x, y + 0.44, z]);
        face(zinc, above);
        face(timber, [...below].reverse());
        for (const i of ends) {
            const j = (i + 1) % 4;
            face(timber, [below[i], below[j], above[j], above[i]]);
            const lip = (k) => [above[k][0], above[k][1], above[k][2]];
            beam(flashing, lip(i), lip(j), 0.068);
        }
        // Clip each seam at the actual rake, including the angled rear edge.
        for (let z = Math.ceil(Math.min(far(l), far(r)) / 0.52) * 0.52; z < Math.max(near(l), near(r)); z += 0.52) {
            const a = near(l) === near(r) ? l : Math.max(l, l + ((r - l) * (z - near(l))) / (near(r) - near(l)));
            const b = far(l) === far(r) ? r : Math.min(r, l + ((r - l) * (z - far(l))) / (far(r) - far(l)));
            if (b - a > 0.04) beam(zinc, [a, height(a) + 0.458, z], [b, height(b) + 0.458, z], 0.042, 0.024);
        }
    }
    deck(-11.645, west, edge, back, [0, 2, 3]);
    deck(west, ridge, () => front, back, [0, 2]);
    deck(ridge, east, edge, back, [0, 1, 2]);
    face(timber, [
        [west, height(west), edge(west)],
        [west, height(west), front],
        [west, height(west) + 0.44, front],
        [west, height(west) + 0.44, edge(west)]
    ]);
    box(flashing, ridge, 11.135, (front + back(ridge)) / 2, 0.21, 0.067, front - back(ridge));
    // Exposed end of the deep timber ridge and the two steel outriggers.
    box(timber, ridge, 10.89, (front + edge(ridge)) / 2, 0.14, 0.42, front - edge(ridge));
    const rafterZ = (x, t) => edge(x) + (front - edge(x)) * t;
    for (const t of [0.5, 1]) {
        const at = (x) => [x, height(x) + 0.265, rafterZ(x, t)];
        beam(frame, at(ridge), at(east), 0.235, 0.16);
    }
    box(frame, east, height(east) + 0.265, (front + edge(east)) / 2, 0.16, 0.23, front - edge(east) + 0.13);
    // Continuous bearing rails under the outer rafters. The tension rods
    // meet at the ridge tie instead of filling the opening with steel webs.
    for (const [x, z] of columns) {
        box(concrete, x, 0.024, z, 0.37, 0.208, 0.37);
        box(steel, x, 0.147, z, 0.334, 0.038, 0.334);
        for (const dx of [-0.128, 0.128])
            for (const dz of [-0.128, 0.128])
                add(steel, new T.CylinderGeometry(0.023, 0.023, 0.035, 6).translate(x + dx, 0.18, z + dz));
        block(x, z, 0.37, 0.37, 0.166);
        box(frame, x, seat(x) + 0.026, z, 0.29, 0.052, 0.31);
        const start = edge(x) - 0.24;
        box(frame, x, height(x) - 0.138, (front + start) / 2, 0.19, 0.276, front - start);
        for (const y of [height(x) - 0.268, height(x) - 0.012])
            box(steel, x, y, (front + start) / 2, 0.245, 0.023, front - start);
        for (const dx of [-0.107, 0.107]) {
            box(steel, x + dx, seat(x) - 0.07, z, 0.043, 0.19, 0.21);
            for (const dz of [-0.064, 0.064])
                add(
                    frame,
                    new T.CylinderGeometry(0.022, 0.022, 0.025, 6)
                        .rotateZ(Math.PI / 2)
                        .translate(x + dx * 1.23, seat(x) - 0.071, z + dz)
                );
        }
        if (x > 0) for (const t of [0.5, 1]) box(frame, x, height(x) + 0.076, rafterZ(x, t), 0.19, 0.17, 0.15);
        beam(steel, [x, seat(x) - 1.12, z], [x, height(x) - 0.22, z + 1.12], 0.095);
    }
    const tie = [ridge, 7.63, front - 0.08];
    for (const [x] of columns) {
        beam(steel, [x, height(x) - 0.14, front - 0.08], tie, 0.105);
        beam(steel, [x, height(x) - 0.14, front - 0.08], [ridge, 10.69, edge(ridge)], 0.045);
    }
    beam(steel, tie, [ridge, 10.69, front - 0.08], 0.055);
    beam(steel, tie, [ridge, 10.69, edge(ridge)], 0.055);
    // Steel ties across the covered half, beneath the timber soffit.
    for (const z of [57.32, 59.42, 61.42])
        beam(frame, [west, height(west) - 0.082, z], [ridge, height(ridge) - 0.082, z], 0.145, 0.105);
    // Brackets carry the east overhang back to the angled masonry.
    for (const z of [52.05, 56.35]) {
        const x = 5.995 + (57.09 - z) * Math.tan(Math.PI / 12);
        box(steel, x, 4.38, z, 0.18, 0.36, 0.25);
        beam(steel, [x, 4.38, z], [east - 0.12, height(east - 0.12) - 0.03, z], 0.115);
    }
    // Folded gutter and end caps along the east eave.
    const midZ = (back(east) + edge(east)) / 2,
        run = edge(east) - back(east);
    box(flashing, east + 0.09, height(east) + 0.32, midZ, 0.18, 0.035, run);
    box(frame, east + 0.17, height(east) + 0.38, midZ, 0.035, 0.15, run);
    for (const z of [back(east), edge(east)]) box(frame, east + 0.09, height(east) + 0.38, z, 0.18, 0.15, 0.022);
    box(
        frame,
        east - 0.12,
        height(east - 0.12) - 0.06,
        (back(east) + edge(east)) / 2,
        0.145,
        0.16,
        edge(east) - back(east)
    );
}
