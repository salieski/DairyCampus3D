import { FEEDER_Z } from '../world/meet-feeders.js';
import { THREE as T } from '../lib/three.js';

const RADIUS = 0.24, HEIGHT = 1.7, CELL = 4;
export function keepsCampusCollider(name, bottom, top) {
    // GLTFLoader strips dots from Blender copy suffixes. These proxies
    // outlived the old changing room, kitchen equipment and doorway post.
    if (/^Collider_Stal_(Melk\.?019|Voeding\.?(18[4-8]|239|24[01]|25[12]))$/.test(name)) return false;
    // Removed trough row behind the measuring pens. The four replacement
    // bins use separate PhotoRIC proxies.
    if (/^Collider_Stal_Meet\.?(029|0[34]\d|05[0-2])$/.test(name)) return false;
    // Floor mats and thresholds: lower than a step, so they never stop anyone.
    if (top - bottom < 0.2 && bottom < 0.1) return false;
    // Old barn exports included filled boxes around entire cattle pens,
    // troughs and pallets. These aren't building walls.
    if (/^Collider_Stal_[A-Za-z]+(?:\.\d+)?$/.test(name) && top - bottom < 1.7) return false;
    return true;
}

export function createColliders() {
    const cells = new Map();
    const all = [];
    const seen = new Set();
    const off = new Set();
    const key = (i, j) => i + ',' + j;
    const position = new T.Vector3(), rotation = new T.Quaternion(), scale = new T.Vector3(), euler = new T.Euler();

    function add(node) {
        node.updateWorldMatrix(true, false);
        node.matrixWorld.decompose(position, rotation, scale);
        const yaw = euler.setFromQuaternion(rotation, 'YXZ').y;
        const box = {
            name: node.name, x: position.x, z: position.z, yaw, cos: Math.cos(yaw), sin: Math.sin(yaw),
            // A mirrored box (negative scale) is as big as its unmirrored twin.
            hx: Math.abs(scale.x), hz: Math.abs(scale.z), bottom: position.y - Math.abs(scale.y), top: position.y + Math.abs(scale.y)
        };
        // Match the north ends shortened in fitAlleyDoors. Keep the
        // opposite ends of the holding pens anchored at z = -8.
        if (box.name.startsWith('Collider_Melk_Holding_') && box.hz > 10) {
            box.z += .18;
            box.hz -= .18;
        }
        // The old EVA gable proxies stand 55 cm into the aisle. The
        // fitted junction owns this wall and both openings at z = -24.95.
        if (/^Collider_Stal_EVA\.?\d+$/.test(box.name) && Math.abs(box.z+24.4)<.002 &&
            Math.abs(box.hz-.08)<.002 && box.bottom<.01 && Math.abs(box.x)<21.6) return;
        // The narrow 1.34 m high rail proxies match the installed steelwork.
        // Leave the filled bed volumes and removed feed troughs out of physics.
        const rail = /^Collider_Stal_(Meet|Innovatie|Melk)(?:\.?\d+)?$/.test(box.name)
            && Math.min(box.hx, box.hz) < .05 && Math.abs(box.top - 1.34) < .01;
        if (!rail && !keepsCampusCollider(box.name, box.bottom, box.top)) return;
        // Match the shortened fence in meet-pens.js. The first three
        // groups have individual feed barriers closer to the cows.
        if (rail && box.name.startsWith('Collider_Stal_Meet') && Math.abs(box.x+207.495)<.07 && box.hz>20) {
            const start=box.z-box.hz;
            if (start > -87.63) return;
            box.z=(start-87.63)/2;
            box.hz=(-87.63-start)/2;
        }
        // The partition return door replaced the last bay of this fence.
        if (/^Collider_Stal_Meet\.?018$/.test(box.name)) {
            const start = box.x - box.hx;
            box.x = (start - 196.46) / 2;
            box.hx = -196.46 - box.x;
        }
        const bin = /^Collider_Stal_Meet_PhotoRIC_([0-3])$/.exec(box.name);
        if (bin) box.z = FEEDER_Z[Number(bin[1])];
        // Some barn exports carry every stall box twice.
        const same = [box.x, box.z, box.hx, box.hz, box.bottom, yaw].map(n => n.toFixed(2)).join();
        if (seen.has(same)) return;
        seen.add(same);
        all.push(box);
        const reach = Math.hypot(scale.x, scale.z) + RADIUS;
        for (let i = Math.floor((box.x - reach) / CELL); i <= Math.floor((box.x + reach) / CELL); i++)
            for (let j = Math.floor((box.z - reach) / CELL); j <= Math.floor((box.z + reach) / CELL); j++) {
                if (!cells.has(key(i, j))) cells.set(key(i, j), []);
                cells.get(key(i, j)).push(box);
            }
    }

    function blocked(x, y, z) {
        for (const b of cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) || []) {
            if (y + 0.18 >= b.top || y + HEIGHT <= b.bottom) continue;
            if (isOff(b.name)) continue;
            const dx = x - b.x, dz = z - b.z;
            if (Math.abs(dx * b.cos - dz * b.sin) < b.hx + RADIUS && Math.abs(dx * b.sin + dz * b.cos) < b.hz + RADIUS) return true;
        }
        return false;
    }

    const isOff = name => off.size > 0 && [...off].some(prefix => name.startsWith(prefix));

    function setEnabled(prefix, enabled) {
        if (enabled) off.delete(prefix);
        else off.add(prefix);
        for (const b of all) if (b.collider) b.collider.setEnabled(!isOff(b.name));
        physics?.markChanged();
    }

    /** Puts every box into the physics world (physics-world.js) as a Rapier cuboid. */
    let physics = null;
    function attach(world) {
        physics = world;
        for (const b of all) {
            b.collider = physics.cuboid({ x: b.x, y: (b.bottom + b.top) / 2, z: b.z, hx: b.hx, hy: (b.top - b.bottom) / 2, hz: b.hz, yaw: b.yaw }, b.name);
            b.collider?.setEnabled(!isOff(b.name));
        }
    }

    /** The boxes whose collider name starts with `prefix`. */
    function boxes(prefix) {
        return all.filter(b => b.name.startsWith(prefix));
    }

    /** True when (x, z) lies inside one of `list`, grown by `margin`. */
    function inside(list, x, z, margin = 0) {
        return list.some(b => {
            const dx = x - b.x, dz = z - b.z;
            return Math.abs(dx * b.cos - dz * b.sin) < b.hx + margin && Math.abs(dx * b.sin + dz * b.cos) < b.hz + margin;
        });
    }

    return { add, attach, blocked, setEnabled, boxes, inside };
}
