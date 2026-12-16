import { THREE as T } from '../lib/three.js';

// Setting the ration in the feed kitchen, by hand: blocks of the five feeds lie in
// piles on the hall floor (mixed up, so the labels matter); Tony carries the right
// ones into their own bay of the Trioliet T40 kitchen. The wrong bay, or feed the
// ration does not need, is refused; nothing fails. An arrow shows where to go next.
//
// Pure rules (recipe, what a drop does) are exported for tests; the rest builds and
// animates the blocks and signs. The director turns `items()` into prompts.

export const KITCHEN = Object.freeze({
    // The T40 kitchen block (x -112.7 … -96.1, z -91.9 … -84.4): its bays open to the north.
    bunkerX: [-110.7, -108, -105.3, -102.9, -99.9], // bay per feed (FEEDS order)
    bayZ: -86.8, // where a block lands inside a bay
    bayFloor: 0.55,
    standZ: -83.3, // in front of the bays
    // The feed piles on the hall floor, north of the kitchen: slot x and which feed lies there.
    supplyZ: -77.2,
    supplyX: [-110.7, -108, -105.3, -102.9, -99.9],
    supplyFeed: [4, 2, 0, 3, 1] // Bierbostel, Luzerne, Graskuil, Stro, Maïskuil
});

export const FEEDS = Object.freeze([
    { name: 'Graskuil', color: '#7c8a3a' },
    { name: 'Maïskuil', color: '#d9b441' },
    { name: 'Luzerne', color: '#5f9a3b' },
    { name: 'Stro', color: '#e6d08a' },
    { name: 'Bierbostel', color: '#8a5a2b' }
]);

/** How many blocks of each feed the ration needs (feeds not listed: none). */
export const RECIPE = Object.freeze({ Graskuil: 2, Luzerne: 1, Bierbostel: 1 });

/** What happens when a block of `feed` goes on the belt with `loaded` already on it. */
export function dropResult(feed, loaded, recipe = RECIPE) {
    const need = recipe[feed] || 0;
    if (!need) return 'wrong';
    if ((loaded[feed] || 0) >= need) return 'enough';
    return 'ok';
}

export function recipeDone(loaded, recipe = RECIPE) {
    return Object.entries(recipe).every(([feed, n]) => (loaded[feed] || 0) >= n);
}

function feedTexture(color, seed) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = color;
    g.fillRect(0, 0, 64, 64);
    let s = seed * 97 + 13;
    const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < 220; i++) {
        g.fillStyle = `rgba(${rand() < 0.5 ? '255,240,190' : '40,30,10'},${0.12 + rand() * 0.2})`;
        const x = rand() * 64, y = rand() * 64;
        g.fillRect(x, y, 1 + rand() * 5, 1);
    }
    const tex = new T.CanvasTexture(c);
    tex.encoding = T.sRGBEncoding;
    return tex;
}

function signSprite(text, color) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 72;
    const g = c.getContext('2d');
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.roundRect?.(4, 4, 248, 64, 18) ?? g.rect(4, 4, 248, 64);
    g.fill();
    g.fillStyle = color;
    g.beginPath();
    g.arc(36, 36, 16, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#141d7a';
    g.font = '600 30px Fredoka, "Arial Rounded MT Bold", sans-serif';
    g.textBaseline = 'middle';
    g.fillText(text, 62, 38);
    const tex = new T.CanvasTexture(c);
    tex.encoding = T.sRGBEncoding;
    const sprite = new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    sprite.scale.set(1.6, 0.45, 1);
    return sprite;
}

/** Blender object name of a bunker's block stack (campus-playable.blend, Dressing / Story props). */
export const stackName = feed => 'Kitchen_Stack_' + feed.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '');

export function createKitchenTask({ parent, ground = () => 0, pop = () => {}, puff = () => {}, byName = () => null }) {
    const root = new T.Group();
    root.name = 'Feed kitchen task';
    root.visible = false;
    parent.add(root);
    const blockGeo = new T.BoxGeometry(0.62, 0.42, 0.5);
    const materials = FEEDS.map((f, i) => new T.MeshLambertMaterial({ map: feedTexture(f.color, i + 1) }));

    // Per feed: its bay in the kitchen (a sign over it) and its pile on the floor (the
    // pile is a Blender object, Kitchen_Stack_<feed>, laid on the floor here; a small sign).
    const bunkers = FEEDS.map((feed, i) => {
        const x = KITCHEN.bunkerX[i];
        const sign = signSprite(feed.name, feed.color);
        sign.position.set(x, 3.3, KITCHEN.bayZ + 1.2);
        root.add(sign);
        const slot = KITCHEN.supplyFeed.indexOf(i);
        const pile = { x: KITCHEN.supplyX[slot], z: KITCHEN.supplyZ };
        const tag = signSprite(feed.name, feed.color);
        tag.scale.multiplyScalar(0.7);
        tag.position.set(pile.x, ground(pile.x, pile.z) + 1.15, pile.z);
        root.add(tag);
        return { feed, x, sign, pile };
    });
    const showStacks = visible => {
        FEEDS.forEach((feed, i) => {
            const stack = byName(stackName(feed.name));
            if (!stack) return;
            stack.visible = visible;
            if (!visible) return;
            // On the floor at its pile.
            const { x, z } = bunkers[i].pile;
            stack.updateWorldMatrix(true, true);
            const box = new T.Box3().setFromObject(stack);
            const shift = new T.Vector3(x - (box.min.x + box.max.x) / 2, ground(x, z) - box.min.y, z - (box.min.z + box.max.z) / 2);
            const world = stack.getWorldPosition(new T.Vector3()).add(shift);
            stack.position.copy(stack.parent ? stack.parent.worldToLocal(world) : world);
        });
    };

    const carriedMesh = new T.Mesh(blockGeo, materials[0]);
    carriedMesh.castShadow = true;
    carriedMesh.visible = false;
    root.add(carriedMesh);

    // A bobbing arrow over where to go next: the right bay with a block, else the next pile needed.
    const arrow = new T.Mesh(new T.ConeGeometry(0.22, 0.45, 16), new T.MeshBasicMaterial({ color: 0xffd83a }));
    arrow.rotation.x = Math.PI;
    arrow.visible = false;
    root.add(arrow);
    let arrowClock = 0;

    // Blocks riding up the belt (and refused ones flying back).
    const flying = [];

    let active = false;
    let carried = null; // index into FEEDS
    let loaded = {};
    let onDone = null;
    let onRefuse = null;

    function fly(index, from, to, seconds, arc, then) {
        const mesh = new T.Mesh(blockGeo, materials[index]);
        mesh.position.copy(from);
        root.add(mesh);
        flying.push({ mesh, from: from.clone(), to: to.clone(), t: 0, seconds, arc, then });
    }

    const pileAt = i => new T.Vector3(bunkers[i].pile.x, ground(bunkers[i].pile.x, bunkers[i].pile.z) + 0.5, bunkers[i].pile.z);
    const bayAt = i => new T.Vector3(KITCHEN.bunkerX[i], KITCHEN.bayFloor + 0.25, KITCHEN.bayZ);

    function take(i) {
        carried = i;
        puff(pileAt(i), FEEDS[i].color);
    }
    function putBack() {
        carried = null;
    }
    /** The carried block into bay `bay`. */
    function drop(bay) {
        if (carried === null) return;
        const i = carried;
        const feed = FEEDS[i].name;
        const from = carriedMesh.position.clone();
        if (bay !== i) {
            // Not its bay: he keeps it.
            pop('NEE', bayAt(bay).setY(2.2));
            onRefuse?.(feed, 'bay', FEEDS[bay].name);
            return;
        }
        carried = null;
        const result = dropResult(feed, loaded);
        if (result !== 'ok') {
            // Not needed (any more): back onto its pile.
            fly(i, from, pileAt(i), 0.9, 1.2);
            pop('NEE', bayAt(bay).setY(2.2));
            onRefuse?.(feed, result);
            return;
        }
        loaded[feed] = (loaded[feed] || 0) + 1;
        fly(i, from, bayAt(bay), 0.45, 0.6, () => {
            puff(bayAt(bay), FEEDS[i].color);
            if (recipeDone(loaded) && active) onDone?.();
        });
        pop(`+ ${feed}`, bayAt(bay).setY(2.4));
    }
    /** Where the arrow points: the carried block's bay (or its pile, when not needed), else the next pile needed. */
    function target() {
        if (carried !== null) return dropResult(FEEDS[carried].name, loaded) === 'ok' ? bayAt(carried).setY(2.3) : pileAt(carried).setY(1.9);
        const next = Object.entries(RECIPE).find(([feed, n]) => (loaded[feed] || 0) < n);
        if (!next) return null;
        return pileAt(FEEDS.findIndex(f => f.name === next[0])).setY(1.9);
    }

    return {
        root,
        get active() {
            return active;
        },
        get carrying() {
            return carried === null ? null : FEEDS[carried].name;
        },
        get loaded() {
            return { ...loaded };
        },
        start({ done, refuse } = {}) {
            active = true;
            root.visible = true;
            showStacks(true);
            carried = null;
            loaded = {};
            onDone = done;
            onRefuse = refuse;
        },
        stop() {
            active = false;
            root.visible = false;
            showStacks(false);
            carried = null;
            carriedMesh.visible = false;
        },
        /** Bobs the drop arrow (call every frame). */
        tickArrow(dt) {
            arrowClock += dt;
            const at = active ? target() : null;
            arrow.visible = !!at;
            if (at) arrow.position.set(at.x, at.y + Math.sin(arrowClock * 4) * 0.12, at.z);
        },
        /** Interaction points for the director: [{ id, x, z, r, label, run }]. */
        items() {
            if (!active) return [];
            const list = [];
            bunkers.forEach((b, i) => {
                // Piles: take a block (or put the carried one back on its own pile).
                if (carried === null) list.push({ id: 'pile-' + i, x: b.pile.x, z: b.pile.z, r: 1.6, solid: true, label: `Pak ${b.feed.name}`, run: () => take(i) });
                else if (carried === i) list.push({ id: 'pile-' + i, x: b.pile.x, z: b.pile.z, r: 1.6, solid: true, label: `Leg ${b.feed.name} terug`, run: putBack });
                // Bays: in with it.
                if (carried !== null) list.push({ id: 'bay-' + i, x: b.x, z: KITCHEN.standZ, r: 1.3, label: `In vak ${b.feed.name}`, run: () => drop(i) });
            });
            return list;
        },
        /** HUD meters: one per feed in the recipe. */
        meters() {
            return Object.entries(RECIPE).map(([feed, n]) => ({
                label: `${feed} ${Math.min(n, loaded[feed] || 0)}/${n}`,
                value: Math.min(1, (loaded[feed] || 0) / n)
            }));
        },
        update(dt, player, heading) {
            if (!active) return;
            if (carried !== null) {
                // In her arms, in front of her chest.
                carriedMesh.material = materials[carried];
                carriedMesh.visible = true;
                carriedMesh.position.set(player.x + Math.sin(heading) * 0.42, player.y + 1.02, player.z + Math.cos(heading) * 0.42);
                carriedMesh.rotation.set(0, heading, 0);
            } else carriedMesh.visible = false;
            for (let i = flying.length - 1; i >= 0; i--) {
                const f = flying[i];
                f.t += dt;
                const k = Math.min(1, f.t / f.seconds);
                f.mesh.position.lerpVectors(f.from, f.to, k);
                f.mesh.position.y += Math.sin(Math.PI * k) * f.arc;
                f.mesh.rotation.x += dt * 3;
                if (k >= 1) {
                    root.remove(f.mesh);
                    flying.splice(i, 1);
                    f.then?.();
                }
            }
        }
    };
}
