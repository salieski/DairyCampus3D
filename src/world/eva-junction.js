import { THREE as T } from '../lib/three.js';
import { cutGeometry } from './mesh-clipping.js';

// EVA's middle: the front barn's back wall (z -25) and the long barn's front wall
// (z -31) face each other across a corridor with outside doors east and west. The
// authored walls had no openings, while nothing stopped you walking through them.
// Here each wall gets two doorways, in line with the feed alleys (x -3.9 and 4.4),
// with a frame so they read as doorways; the rest of each wall is solid.
export const EVA_JUNCTION = Object.freeze({
    walls: [-24.95, -31.05],
    band: 0.3, // how far from a wall's line its faces may lie
    span: [-21.6, 21.6],
    openings: [
        { x: -3.9, width: 3.0 },
        { x: 4.4, width: 3.0 }
    ],
    height: 3.4
});

const WALL_MESHES = /^Campus_Walls_(Sandwich|Wood|Brick|Concrete|Panels)/;

/** Cuts the doorways into EVA's wall meshes under `nodes`, frames them and adds the wall colliders. */
export function openEvaJunction({ nodes, colliders, parent }) {
    let cut = 0;
    for (const node of nodes)
        node.traverse(mesh => {
            if (!mesh.isMesh || !WALL_MESHES.test(mesh.name)) return;
            mesh.updateWorldMatrix(true, false);
            const geometry = cutGeometry(mesh.geometry, mesh.matrixWorld, EVA_JUNCTION);
            if (!geometry) return;
            geometry.computeBoundingBox();
            geometry.computeBoundingSphere();
            mesh.geometry.dispose();
            mesh.geometry = geometry;
            cut++;
        });

    // Frames: two posts and a lintel per doorway, on both faces of each wall.
    const frames = new T.Group();
    frames.name = 'EVA_Junction_Doorframes';
    const steel = new T.MeshStandardMaterial({ color: 0x5d6970, roughness: 0.6, metalness: 0.3 });
    const box = (w, h, d, x, y, z) => {
        const m = new T.Mesh(new T.BoxGeometry(w, h, d), steel);
        m.position.set(x, y, z);
        m.castShadow = m.receiveShadow = true;
        frames.add(m);
    };
    const { height } = EVA_JUNCTION;
    for (const z of EVA_JUNCTION.walls)
        for (const { x, width } of EVA_JUNCTION.openings) {
            box(0.14, height, 0.34, x - width / 2 - 0.07, height / 2, z);
            box(0.14, height, 0.34, x + width / 2 + 0.07, height / 2, z);
            box(width + 0.28, 0.16, 0.34, x, height + 0.08, z);
        }
    parent.add(frames);

    // The walls between and beside the doorways block (EVA only: Collider_Rooms_EVA_*).
    const [s0, s1] = EVA_JUNCTION.span;
    const edges = [s0, ...EVA_JUNCTION.openings.flatMap(o => [o.x - o.width / 2, o.x + o.width / 2]), s1];
    EVA_JUNCTION.walls.forEach((z, w) => {
        for (let i = 0; i < edges.length; i += 2) {
            const [a, b] = [edges[i], edges[i + 1]];
            if (b - a < 0.05) continue;
            const node = new T.Object3D();
            node.name = `Collider_Rooms_EVA_Junction_${w}_${i / 2}`;
            node.position.set((a + b) / 2, 2, z);
            node.scale.set((b - a) / 2, 2, 0.12);
            node.updateMatrixWorld(true);
            colliders.add(node);
        }
    });
    return { cut, frames };
}
