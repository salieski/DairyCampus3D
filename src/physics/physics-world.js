import { THREE as T } from '../lib/three.js';

// The campus collision world (Rapier). Everything that stops someone walking is
// a collider here: Blender Collider_* boxes, prop and barn geometry, the edges
// of the walkable areas and the water, door leaves (moving kinematic bodies).
// It handles horizontal collision only: heights (terrain, stairs, platforms,
// jumping) stay with campus.groundHeight. A walker is a capsule from 0.3 m
// above their feet (low kerbs and thresholds pass under it) up to 1.7 m.

export const WALKER = Object.freeze({ radius: 0.24, bottom: 0.3, top: 1.7 });
// Point queries (blocked) use a slightly fatter capsule, so a thin wall lying
// between two cells of a 0.5 m navigation grid is always seen from one of them.
const QUERY_RADIUS = 0.3;

export const GROUP = Object.freeze({ STATIC: 1, DOOR: 2, PLAYER: 4, EDGE: 8 });
const SOLID = GROUP.STATIC | GROUP.DOOR | GROUP.EDGE;
const groups = (member, filter) => ((member & 0xffff) << 16) | (filter & 0xffff);
const yawRotation = yaw => ({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });

// A connected piece of a big mesh becomes a convex hull when it has at least this
// many triangles and spans at most this many metres across (a silo, not a row of them).
const HULL_MIN_TRIANGLES = 200;
const HULL_MAX_SPAN = 25;

/**
 * The connected pieces of a triangle list (indices into `positions`, xyz triples),
 * vertices welded by position; each with its triangles and its horizontal span.
 */
function connectedPieces(positions, triangles) {
    const weld = new Map(), parent = [];
    const id = v => {
        const k = Math.round(positions[v * 3] * 500) + ',' + Math.round(positions[v * 3 + 1] * 500) + ',' + Math.round(positions[v * 3 + 2] * 500);
        let i = weld.get(k);
        if (i === undefined) weld.set(k, (i = parent.push(parent.length) - 1));
        return i;
    };
    const find = i => {
        while (parent[i] !== i) i = parent[i] = parent[parent[i]];
        return i;
    };
    const ids = triangles.map(id);
    for (let t = 0; t < ids.length; t += 3) {
        const a = find(ids[t]);
        parent[find(ids[t + 1])] = a;
        parent[find(ids[t + 2])] = a;
    }
    const pieces = new Map();
    for (let t = 0; t < ids.length; t += 3) {
        const root = find(ids[t]);
        let piece = pieces.get(root);
        if (!piece) pieces.set(root, (piece = { triangles: [], x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity }));
        for (let k = 0; k < 3; k++) {
            const v = triangles[t + k];
            piece.triangles.push(v);
            const x = positions[v * 3], z = positions[v * 3 + 2];
            if (x < piece.x0) piece.x0 = x;
            if (x > piece.x1) piece.x1 = x;
            if (z < piece.z0) piece.z0 = z;
            if (z > piece.z1) piece.z1 = z;
        }
    }
    return [...pieces.values()].map(p => ({ triangles: p.triangles, span: Math.max(p.x1 - p.x0, p.z1 - p.z0) }));
}

// Rapier (with its WASM inlined) is its own chunk, fetched alongside the campus model.
let RAPIER = null;
let rapierReady = null;
/** Rapier, loaded and initialised once. */
export const initRapier = () =>
    (rapierReady ||= import('@dimforge/rapier3d-compat').then(async module => {
        await module.default.init();
        return (RAPIER = module.default);
    }));

/** A capsule whose bottom is `bottom` above the feet and top is `top` above the feet. */
function walkerCapsule(radius, bottom = WALKER.bottom, top = WALKER.top) {
    const halfHeight = Math.max(0.01, (top - bottom) / 2 - radius);
    return { shape: new RAPIER.Capsule(halfHeight, radius), lift: bottom + radius + halfHeight };
}

export async function createPhysicsWorld() {
    await initRapier();
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    const tagged = new Map(); // tag -> Set<Collider>
    const tagOf = new Map(); // collider handle -> tag
    const off = new Set();
    const doors = new Map(); // collider handle -> door state (for walkers who open doors)
    let dirty = true;

    function register(collider, tag) {
        if (!tagged.has(tag)) tagged.set(tag, new Set());
        tagged.get(tag).add(collider);
        tagOf.set(collider.handle, tag);
        collider.setEnabled(!off.has(tag));
        dirty = true;
        return collider;
    }
    function fixed(desc, tag, group) {
        desc.setCollisionGroups(groups(group, 0xffff));
        return register(world.createCollider(desc), tag);
    }

    /** A box: centre (x, y, z), half sizes, turned `yaw` about the vertical. */
    // Only furniture with an authored flat top supports feet. Keep these out
    // of terrain queries used for NPC paths, object placement and respawns.
    const supports = new Map();
    function supportHeight(x, z, ceiling, floor, inset = 0) {
        let best = floor;
        for (const b of supports.values()) {
            if (b.top <= best || b.top > ceiling || Math.abs(x-b.x) > b.span || Math.abs(z-b.z) > b.span) continue;
            const dx = x-b.x, dz = z-b.z;
            const u = Math.max(0, Math.abs(dx*b.c-dz*b.s)-b.hx+inset);
            const v = Math.max(0, Math.abs(dx*b.s+dz*b.c)-b.hz+inset);
            // Include the edge of a shoe, with rounded corners.
            if (u*u+v*v <= (inset ? 0 : .12*.12) && b.collider.isEnabled()) best = b.top;
        }
        return best;
    }

    function cuboid({ x, y, z, hx, hy, hz, yaw = 0 }, tag, group = GROUP.STATIC) {
        if (!(hx > 0 && hy > 0 && hz > 0)) return null;
        const desc = RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setRotation(yawRotation(yaw));
        const collider = fixed(desc, tag, group);
        if (/^(?:Collider_Ontvangst_(?:Table|Birch)(?:\.?\d+)?|terrace-seat|terrace-table|hall-seat|rotary-step|rotary-deck)$/.test(tag)) {
            supports.set(collider.handle, { collider, x, z, hx, hz, top:y+hy, span:hx+hz+.12, c:Math.cos(yaw), s:Math.sin(yaw) });
        }
        return collider;
    }

    /** A box standing on the ground: footprint centre, half width/depth, bottom and top heights. */
    function box({ x, z, yaw = 0, halfWidth, halfDepth, bottom = 0, top = 1.8 }, tag, group) {
        return cuboid({ x, y: (bottom + top) / 2, z, hx: halfWidth, hy: (top - bottom) / 2, hz: halfDepth, yaw }, tag, group);
    }

    /**
     * A thin wall along the segment (x0, z0)–(x1, z1), pushed `offset` m to its
     * left (looking from 0 to 1) and lengthened by `extend` at both ends.
     */
    function wall(x0, z0, x1, z1, { bottom, top, offset = 0, extend = 0, thickness = 0.1 }, tag, group = GROUP.EDGE) {
        const dx = x1 - x0, dz = z1 - z0, length = Math.hypot(dx, dz);
        if (length < 1e-4) return null;
        const nx = -dz / length, nz = dx / length;
        const cx = (x0 + x1) / 2 + nx * (offset + thickness / 2), cz = (z0 + z1) / 2 + nz * (offset + thickness / 2);
        return cuboid({ x: cx, y: (bottom + top) / 2, z: cz, hx: length / 2 + extend, hy: (top - bottom) / 2, hz: thickness / 2, yaw: Math.atan2(-dz, dx) }, tag, group);
    }

    function trimesh(vertices, indices, tag, group = GROUP.STATIC) {
        if (!indices.length) return null;
        return fixed(RAPIER.ColliderDesc.trimesh(vertices, indices), tag, group);
    }

    function convex(points, tag, group = GROUP.STATIC) {
        const desc = points.length >= 12 ? RAPIER.ColliderDesc.convexHull(points) : null;
        return desc ? fixed(desc, tag, group) : null;
    }

    /** A solid ring (the rotary parlour platform): `segments` blocks between radius `inner` and `outer`. */
    function annulus({ x, z, inner, outer, bottom, top, segments = 48 }, tag) {
        const step = (Math.PI * 2) / segments;
        const mid = (inner + outer) / 2;
        for (let i = 0; i < segments; i++) {
            const a = (i + 0.5) * step;
            // A chord block long enough to close the gaps between neighbours on the outer edge.
            cuboid(
                { x: x + Math.cos(a) * mid, y: (bottom + top) / 2, z: z + Math.sin(a) * mid, hx: (outer - inner) / 2, hy: (top - bottom) / 2, hz: outer * Math.tan(step / 2), yaw: -a },
                tag
            );
        }
    }

    /**
     * Collision from the triangles of every mesh under `object` (world matrices must
     * be current) that reach into [low, high]. Small meshes become a trimesh; a mesh
     * with more than `hullAbove` triangles in the band becomes its convex hull.
     */
    function meshes(object, tag, { low = -0.6, high = 2.2, hullAbove = Infinity, skip = () => false } = {}) {
        object.updateWorldMatrix(true, true);
        const e = new Float32Array(16);
        object.traverse(mesh => {
            if (!mesh.isMesh || mesh.isInstancedMesh || skip(mesh)) return;
            const position = mesh.geometry.attributes.position;
            if (!position) return;
            const index = mesh.geometry.index;
            const count = index ? index.count : position.count;
            mesh.matrixWorld.toArray(e);
            const world = new Float32Array(position.count * 3);
            for (let i = 0; i < position.count; i++) {
                const px = position.getX(i), py = position.getY(i), pz = position.getZ(i);
                world[i * 3] = e[0] * px + e[4] * py + e[8] * pz + e[12];
                world[i * 3 + 1] = e[1] * px + e[5] * py + e[9] * pz + e[13];
                world[i * 3 + 2] = e[2] * px + e[6] * py + e[10] * pz + e[14];
            }
            const kept = [];
            for (let t = 0; t + 2 < count; t += 3) {
                const a = index ? index.getX(t) : t, b = index ? index.getX(t + 1) : t + 1, c = index ? index.getX(t + 2) : t + 2;
                const ya = world[a * 3 + 1], yb = world[b * 3 + 1], yc = world[c * 3 + 1];
                if (Math.max(ya, yb, yc) < low || Math.min(ya, yb, yc) > high) continue;
                kept.push(a, b, c);
            }
            if (!kept.length) return;
            if (kept.length / 3 <= hullAbove) {
                trimesh(world, new Uint32Array(kept), tag);
                return;
            }
            // A big mesh is often many objects merged on export (every silo in one mesh):
            // each connected piece of a modest size becomes its own convex hull, the rest a trimesh.
            const rest = [];
            for (const piece of connectedPieces(world, kept)) {
                if (piece.triangles.length >= 3 * HULL_MIN_TRIANGLES && piece.span <= HULL_MAX_SPAN) {
                    const used = [...new Set(piece.triangles)];
                    const points = new Float32Array(used.length * 3);
                    used.forEach((v, i) => points.set(world.subarray(v * 3, v * 3 + 3), i * 3));
                    if (convex(points, tag)) continue;
                }
                rest.push(...piece.triangles);
            }
            trimesh(world, new Uint32Array(rest), tag);
        });
    }

    /** A door leaf that moves: a kinematic box fitted to the leaf, following it every sync(). */
    function doorLeaf(panel, door, tag) {
        panel.updateWorldMatrix(true, true);
        const p = new T.Vector3(), q = new T.Quaternion(), s = new T.Vector3();
        panel.matrixWorld.decompose(p, q, s);
        // The leaf's geometry boxed in the panel's frame, scale included (the body carries position and rotation only).
        const toPanel = new T.Matrix4().compose(p, q, new T.Vector3(1, 1, 1)).invert();
        const bounds = new T.Box3(), v = new T.Vector3(), m = new T.Matrix4();
        panel.traverse(mesh => {
            if (!mesh.isMesh) return;
            const position = mesh.geometry.attributes.position;
            m.multiplyMatrices(toPanel, mesh.matrixWorld);
            for (let i = 0; i < position.count; i++) bounds.expandByPoint(v.fromBufferAttribute(position, i).applyMatrix4(m));
        });
        if (bounds.isEmpty()) return null;
        const half = bounds.getSize(new T.Vector3()).multiplyScalar(0.5);
        const centre = bounds.getCenter(new T.Vector3());
        const body = world.createRigidBody(
            RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(p.x, p.y, p.z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
        );
        const desc = RAPIER.ColliderDesc.cuboid(Math.max(0.03, half.x), Math.max(0.03, half.y), Math.max(0.03, half.z))
            .setTranslation(centre.x, centre.y, centre.z)
            .setCollisionGroups(groups(GROUP.DOOR, 0xffff));
        const collider = register(world.createCollider(desc, body), tag);
        doors.set(collider.handle, door);
        return {
            collider,
            /** Move the box to where the leaf is now. */
            follow() {
                panel.matrixWorld.decompose(p, q, s);
                body.setNextKinematicTranslation({ x: p.x, y: p.y, z: p.z });
                body.setNextKinematicRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
                dirty = true;
            },
            setEnabled(on) {
                collider.setEnabled(on && !off.has(tag));
                dirty = true;
            }
        };
    }

    function setEnabled(tag, enabled) {
        if (enabled) off.delete(tag);
        else off.add(tag);
        for (const collider of tagged.get(tag) || []) collider.setEnabled(enabled);
        dirty = true;
    }

    /** Bring queries up to date with everything added or moved since the last call. */
    function sync() {
        if (!dirty) return;
        world.step();
        dirty = false;
    }

    const filterFor = throughDoors =>
        throughDoors ? collider => !(doors.has(collider.handle) && !doors.get(collider.handle).locked) : undefined;

    const queries = new Map();
    const queryShape = radius => queries.get(radius) || queries.set(radius, walkerCapsule(radius)).get(radius);
    const at = { x: 0, y: 0, z: 0 };
    const upright = { x: 0, y: 0, z: 0, w: 1 };
    /**
     * The collider in the way of someone standing at (x, y, z) (y = their feet), or
     * null. `throughDoors`: they open unlocked doors on their way (NPC routes).
     * `radius`: of their capsule (default a little more than a walker's, see QUERY_RADIUS).
     */
    function obstacleAt(x, y, z, { throughDoors = false, exclude, radius = QUERY_RADIUS } = {}) {
        sync();
        const query = queryShape(radius);
        at.x = x;
        at.y = y + query.lift;
        at.z = z;
        return world.intersectionWithShape(at, upright, query.shape, undefined, groups(0xffff, SOLID), exclude, undefined, filterFor(throughDoors));
    }

    /** The player: a capsule moved by Rapier's character controller (slides along walls). */
    function createWalker() {
        const { shape, lift } = walkerCapsule(WALKER.radius);
        const collider = world.createCollider(RAPIER.ColliderDesc.capsule(shape.halfHeight, shape.radius).setCollisionGroups(groups(GROUP.PLAYER, SOLID)));
        const controller = world.createCharacterController(0.02);
        controller.setUp({ x: 0, y: 1, z: 0 });
        controller.setSlideEnabled(true);
        controller.setApplyImpulsesToDynamicBodies(false);
        const want = { x: 0, y: 0, z: 0 };
        return {
            collider,
            supportHeight,
            /** How far someone at `from` really gets when they try to move (dx, dz). */
            move(from, dx, dz, floor = from.y, step = 0) {
                sync();
                // Keep the lateral footprint against livestock fences, equipment
                // and plants through a jump. Only clear a seat once feet clear it.
                want.x = dx;
                want.z = dz;
                if (from.y > floor + .01) {
                    // Preserve head-height collision while elevated, then check
                    // the resulting slide against the obstacles below.
                    collider.setTranslation({ x: from.x, y: from.y + lift, z: from.z });
                    controller.computeColliderMovement(collider, want, undefined, groups(GROUP.PLAYER, SOLID));
                    const upper = controller.computedMovement();
                    want.x = upper.x;
                    want.z = upper.z;
                }
                collider.setTranslation({ x: from.x, y: Math.min(floor, from.y) + lift, z: from.z });
                controller.computeColliderMovement(collider, want, undefined, groups(GROUP.PLAYER, SOLID),
                    other => (supports.get(other.handle)?.top ?? Infinity) > from.y + step + .001);
                const done = controller.computedMovement();
                return { dx: done.x, dz: done.z };
            }
        };
    }

    return {
        world,
        cuboid,
        box,
        wall,
        trimesh,
        convex,
        annulus,
        meshes,
        doorLeaf,
        setEnabled,
        sync,
        /** Something outside this module enabled, disabled or moved a collider. */
        vehicleBlocked(body,x,y,z,yaw) {
            sync();
            return !!world.intersectionWithShape({x,y:y+1.4,z},yawRotation(yaw),body.shape,
                undefined,groups(0xffff,SOLID),body);
        },
        markChanged: () => (dirty = true),
        obstacleAt,
        blocked: (x, y, z, options) => !!obstacleAt(x, y, z, options),
        /** The tag (what kind of thing) of a collider, for debugging. */
        tagOf: collider => (collider ? tagOf.get(collider.handle) : null),
        createWalker,
        get colliderCount() {
            return world.colliders.len();
        }
    };
}
