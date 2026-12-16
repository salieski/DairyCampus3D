import { bindFarmDetail } from '../render/farm-detail.js';
import { THREE as T } from '../lib/three.js';

// Feed along the feed fences, as it behaves in a real barn: cows eat it
// down and, while eating, push it out of reach; Juno drives past and pushes
// it back to the fence; the feed wagon's ration slowly tops it up again.
//
// Rows come from the barn's feed behaviour zones (the thin strip where an
// eating cow's neck is). The fence is on the zone's far edge in the facing
// direction, and the feed lies beyond it. Each row is cut into 0.5 m cells
// with an amount (0..1) and an offset: how far the feed lies from the fence.

export const FEED = Object.freeze({
    cell: 0.5,
    reach: 1.0, // a cow at the fence reaches feed this far out
    home: 0.3, // where freshly pushed feed lies
    maxOffset: 1.7,
    eatRate: 0.012, // amount per second per eating cow
    pushOut: 0.018, // metres per second an eating cow shoves the feed away
    refill: 0.0016, // amount per second the ration adds back
    minAmount: 0.18
});

/** Rows for a list of behaviour zones (only thin, long feed strips count). */
export function feedRowsFromZones(zones) {
    const rows = [];
    for (const zone of zones) {
        if (zone.kind !== 'feed' || !Number.isFinite(zone.yaw)) continue;
        const dx = Math.sin(zone.yaw), dz = Math.cos(zone.yaw);
        const facesX = Math.abs(dx) > Math.abs(dz);
        const thin = facesX ? zone.w : zone.d;
        const length = facesX ? zone.d : zone.w;
        if (thin > 0.9 || length < 4) continue;
        const fx = zone.x + dx * (thin / 2), fz = zone.z + dz * (thin / 2);
        const ax = facesX ? 0 : 1, az = facesX ? 1 : 0; // along the fence
        const n = Math.max(1, Math.round(length / FEED.cell));
        const cells = [];
        for (let i = 0; i < n; i++) cells.push({ amount: 0.8 + ((i * 7919) % 13) / 65, offset: FEED.home + ((i * 104729) % 17) / 60, dirty: true });
        rows.push({ zone, fx, fz, nx: dx, nz: dz, ax, az, length, cells, height: zone.height || 0 });
    }
    return rows;
}

/** Along-fence coordinate s (0..length) and distance from the fence on the feed side. */
export function rowLocal(row, x, z) {
    const rx = x - row.fx, rz = z - row.fz;
    return { s: rx * row.ax + rz * row.az + row.length / 2, d: rx * row.nx + rz * row.nz };
}

/** World position of a point in a row. */
export const rowPoint = (row, s, d) => ({ x: row.fx + row.ax * (s - row.length / 2) + row.nx * d, z: row.fz + row.az * (s - row.length / 2) + row.nz * d });

/**
 * One step. `eaters`: [{ x, z, zone }] neck points of eating cows. `pushers`:
 * [{ x, z, r }] Juno. Returns the number of cells pushed back this step.
 */
export function stepFeed(rows, dt, eaters = [], pushers = []) {
    let pushed = 0;
    for (const row of rows) {
        for (const c of row.cells) {
            if (c.amount < 1) {
                c.amount = Math.min(1, c.amount + FEED.refill * dt);
                c.dirty = true;
            }
        }
    }
    for (const e of eaters) {
        const row = rows.find(r => r.zone === e.zone);
        if (!row) continue;
        const { s } = rowLocal(row, e.x, e.z);
        const i = Math.floor(s / FEED.cell);
        for (const j of [i - 1, i, i + 1]) {
            const c = row.cells[j];
            if (!c) continue;
            const share = j === i ? 1 : 0.35;
            if (c.offset < FEED.reach) c.amount = Math.max(FEED.minAmount, c.amount - FEED.eatRate * dt * share);
            c.offset = Math.min(FEED.maxOffset, c.offset + FEED.pushOut * dt * share);
            c.dirty = true;
        }
    }
    for (const p of pushers) {
        for (const row of rows) {
            const { s, d } = rowLocal(row, p.x, p.z);
            if (d < 0 || d > 3 || s < -p.r || s > row.length + p.r) continue;
            // Juno's near edge; feed lying further out than that is swept inwards.
            const edge = Math.max(FEED.home, d - p.r - 0.08);
            const from = Math.max(0, Math.floor((s - p.r) / FEED.cell)), to = Math.min(row.cells.length - 1, Math.floor((s + p.r) / FEED.cell));
            for (let i = from; i <= to; i++) {
                const c = row.cells[i];
                if (c.offset > edge + 0.05) {
                    c.offset = edge;
                    c.dirty = true;
                    pushed++;
                }
            }
        }
    }
    return pushed;
}

/** Share of the feed a cow at the fence can reach, 0..1 (for tests and HUD). */
export function reachable(rows) {
    let total = 0, near = 0;
    for (const row of rows) for (const c of row.cells) (total += c.amount), c.offset <= FEED.reach && (near += c.amount);
    return total ? near / total : 1;
}

// --- Rendering ------------------------------------------------------------------
const PROFILE = [0, .18, .64, .93, 1, .77, .39, .12, 0];

/** Grass silage: olive and straw strands over a darker base (the colour lives in the texture). */
function silageTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#625537';
    g.fillRect(0, 0, 128, 128);
    let s = 11;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const tones = ['#8c8051', '#a39461', '#e3ca92', '#493e27', '#746237', '#50482c'];
    for (let i = 0; i < 2750; i++) {
        g.strokeStyle = tones[i % tones.length];
        g.lineWidth = .55 + rnd() * .94;
        const x = rnd() * 128, y = rnd() * 128, a = rnd() * Math.PI, l = 1 + rnd() ** 2 * 11;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
        g.stroke();
    }
    const tex = new T.CanvasTexture(c);
    tex.encoding = T.sRGBEncoding;
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    return tex;
}

export function createFeedRows({ parent, getZones, getEaters = () => [], getPushers = () => [], groundHeight = () => 0, onPush = () => {} }) {
    const material = new T.MeshStandardMaterial({ map: silageTexture(), vertexColors:true, roughness: 1, side: T.DoubleSide });
    material.userData.keepStandard = material.userData.authoredSurface = true;
    // Use the last strip of the existing moving mesh for loose fragments.
    // The mask follows the ration when Juno sweeps it back towards the rail.
    material.onBeforeCompile = shader => {
        bindFarmDetail(shader);
        shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>', `
            #include <map_fragment>
            vec4 fleck = texture2D(farmDetail,vUv*vec2(.56,.75));
            float fringe = smoothstep(1.69,2.,vUv.y);
            if (fringe > .12+.29*fleck.g+.57*fleck.b+.12*fleck.r) discard;
        `);
    };
    let mesh, rows = [], zonesRef = null;

    // Share cross sections between cells so moving the ration never opens a seam.
    function rebuild(zones) {
        zonesRef = zones;
        rows = feedRowsFromZones(zones || []);
        if (mesh) {
            parent.remove(mesh);
            mesh.geometry.dispose();
        }
        let count = 0;
        const indices = [], uv = [], colors = [], stride = PROFILE.length;
        for (const row of rows) {

            row.first = count;
            row.sections = row.cells.length*3;
            row.bed = [];
            for (let i=0; i<=row.sections; i++) {
                const mid = rowPoint(row,i*row.length/row.sections,.55);
                row.bed.push(groundHeight(mid.x, mid.z));
                for (let j=0; j<stride; j++, count++) {
                    // Dark compacted edges and looser, lighter crests. Bake the
                    // variation once, leaving the eating and pushing loop alone.
                    const tint = .69+.42*PROFILE[j]+.13*Math.sin(i*.61+row.fx)+.11*Math.cos(i*2.7+j*3.1);
                    colors.push(tint,tint,tint*.96);
                    uv.push(i*.31+.06*Math.sin(j+i), j*.25+(j<7 ? .07*Math.sin(i*.97) : 0));
                    if (i && j) indices.push(count-stride-1,count-stride,count, count-stride-1,count,count-1);
                }
            }
        }
        const g = new T.BufferGeometry();
        g.setIndex(indices);
        g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
        g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
        g.setAttribute('position',new T.BufferAttribute(new Float32Array(count*3),3));
        mesh = new T.Mesh(g,material);
        mesh.name = 'Feed along the fences';
        mesh.frustumCulled = false;
        mesh.receiveShadow = true;
        parent.add(mesh);
    }

    function draw() {
        const pos = mesh.geometry.attributes.position;
        let changed = false;
        for (const row of rows) {
            if (!row.cells.some(c=>c.dirty)) continue;
            changed = true;
            let k = row.first;
            for (let i=0; i<=row.sections; i++) {
                const f = Math.max(0,i/3-.5), index = Math.floor(f);
                const a = row.cells[index], b = row.cells[index+1] || a;
                const offset = a.offset+(b.offset-a.offset)*(f-index);
                const amount = a.amount+(b.amount-a.amount)*(f-index);
                const taper = Math.min(1,i*.45,(row.sections-i)*.45);
                const width = (.34 + amount*.23 + .064*Math.sin(i*3.8+row.fx))*taper;
                for (let j=0; j<PROFILE.length; j++) {
                    const grain = Math.sin(k*17.53+row.fz)*Math.cos(i*.43+j);
                    const d = Math.max(.025, offset+.09 + width*((j-4)*.25+.12*grain));
                    const outer = j===PROFILE.length-1;
                    const xz = rowPoint(row,i*row.length/row.sections,d+(outer ? .24*taper : 0));
                    const h = PROFILE[j]*amount*taper*(.28+.07*grain+.04*Math.sin(i*.75));
                    pos.setXYZ(k++,xz.x,row.bed[i]+(outer ? .003 : h-(PROFILE[j] ? .006 : .10)),xz.z);
                }
            }
            for (const c of row.cells) c.dirty=false;
        }
        if (changed) {
            pos.needsUpdate = true;
            mesh.geometry.computeVertexNormals();
        }
    }

    return {
        update(dt) {
            const zones = getZones();
            if (zones !== zonesRef) rebuild(zones);
            if (!rows.length) return;
            const pushed = stepFeed(rows, Math.min(dt, 0.1), getEaters(), getPushers());
            if (pushed) onPush(pushed);
            draw();
        },
        get rows() {
            return rows;
        },
        reachable: () => reachable(rows),
        get mesh() {
            return mesh;
        }
    };
}
