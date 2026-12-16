import { focusCost } from '../input/focus.js';
import { THREE as T } from '../lib/three.js';
import { createCowPhone } from '../ui/cow-phone.js';
import { inputHints } from '../input/input-hints.js';
import { interactClaim } from '../input/interact-claim.js';

const NEAR = 3.2;
const BARN_NAMES = {
    Campus_Building_Sheds_Campus_3: 'Voedingsstal',
    Campus_Building_Sheds_Campus_4: 'Melkstal',
    Campus_Building_Sheds_Campus_8: 'Innovatiestal',
    Campus_Building_Sheds_Campus_9: 'Meetstal'
};
const PET = 2.2; // close enough to pet her
const actionTaken = () => {
    const b = document.getElementById('campus-door-action');
    const barn = document.getElementById('barn-switch-prompt');
    return (!!b && b.style.display !== 'none') || (!!barn && barn.style.display !== 'none') || !!document.querySelector('.story-prompt:not([hidden])') || interactClaim.offered;
};
const visible = o => {
    for (let p = o; p; p = p.parent) if (!p.visible) return false;
    return true;
};

export function createCowDetails({ campus, root, herd, groups, camera, canvas, canSelect, getAvatar = () => null }) {
    let selected = null;
    let down = null;
    let lastPaint = 0;
    let nearby = null;
    let inReach = false;
    let petCow = null; // the story's petting (hearts, Isabel turns to her)
    const ray = new T.Raycaster();
    const pointer = new T.Vector2();

    const phone = createCowPhone({ onSearch: n => lookUp(n), onClose: () => close() });

    // One prompt for the cow in front of you, a button for each thing to do with her:
    // the action button (E, X/□) pets her when close by, the phone button (T, Y/△)
    // opens her page on the phone. They never share a button.
    const prompt = document.createElement('div');
    prompt.id = 'cow-phone-prompt';
    prompt.className = 'action-prompt cow-prompt';
    prompt.style.display = 'none';
    prompt.innerHTML = '<button type="button" class="cow-prompt-pet" hidden></button><button type="button" class="cow-prompt-view"></button>';
    const petButton = prompt.querySelector('.cow-prompt-pet');
    const viewButton = prompt.querySelector('.cow-prompt-view');
    petButton.addEventListener('click', () => pet());
    viewButton.addEventListener('click', () => nearby && choose(nearby));
    document.body.append(prompt);

    const cowById = id => (id ? herd()?.cow(id) || null : null);
    const where = cow => cow.drawn || cow;
    const barnName = cow => (cow.barn === 'research' ? (campus.barnVariant === 'eva' ? 'EVA-stal' : 'Praktijkstal') : BARN_NAMES[cow.barn] || 'Stal');

    function pet() {
        const cow = nearby && inReach ? cowById(nearby) : null;
        if (!cow || !petCow) return false;
        return petCow({ x: where(cow).x, z: where(cow).z, cow: cow.number }) !== false;
    }

    const marker = new T.Mesh(new T.RingGeometry(.72, .79, 40), new T.MeshBasicMaterial({ color: 0x78a83e, side: T.DoubleSide, depthWrite: false }));
    marker.rotation.x = -Math.PI / 2;
    marker.visible = false;
    marker.name = 'Selected cow ring';
    root.add(marker);

    const freePointer = () => document.pointerLockElement && document.exitPointerLock?.();

    function close() {
        selected = null;
        phone.hide();
        marker.visible = false;
    }

    function openPhone() {
        freePointer();
        selected = null;
        if (phone.pending) phone.openThread(phone.pending);
        else if (phone.lastTab === 'search') phone.openSearch();
        else phone.openTab(phone.lastTab);
    }

    function lookUp(number) {
        const cow = herd()?.byNumber(number);
        if (!cow) {
            phone.message(`Geen koe met nummer ${number}.`);
            return;
        }
        show(cow.id);
    }

    function show(id) {
        freePointer();
        selected = id;
        lastPaint = 0;
        phone.openAnimal();
    }

    function choose(id) {
        if (cowById(id)) show(id);
    }

    /** The phone button: the cow in front of you on the phone, or else the phone itself. */
    function togglePhone() {
        if (phone.isOpen) close();
        else if (nearby) choose(nearby);
        else if (getAvatar()) openPhone();
    }

    function inGame() {
        return campus.root.visible && root.visible && canSelect();
    }

    const key = e => {
        if (e.defaultPrevented || e.repeat || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
        if (e.key === 'Escape' && phone.isOpen) close();
        else if (e.code === 'KeyT' && getAvatar()) togglePhone();
        else if (e.code === 'KeyE' && nearby && !phone.isOpen && !actionTaken()) pet();
    };
    window.addEventListener('keydown', key);

    const press = e => {
        if (e.button === 0) down = { x: e.clientX, y: e.clientY, id: e.pointerId, locked: !!document.pointerLockElement };
    };

    const release = e => {
        const start = down;
        down = null;
        if (!start || start.id !== e.pointerId || !inGame()) return;
        if (start.locked) pointer.set(0, 0);
        else {
            if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 6) return;
            const rect = canvas.getBoundingClientRect();
            pointer.set((e.clientX - rect.left) / rect.width * 2 - 1, 1 - (e.clientY - rect.top) / rect.height * 2);
        }
        ray.setFromCamera(pointer, camera);
        ray.far = camera.far;

        const hits = ray.intersectObjects(Object.values(groups).flatMap(g => [...g.parts, ...(g.farParts || [])]), false);
        const hit = hits.find(h => h.instanceId !== undefined);
        if (!hit) return;

        const group = groups[hit.object.userData.pose];
        const id = (hit.object.userData.far ? group.farIds : group.ids)[hit.instanceId];
        if (!id) return;

        ray.far = Math.max(0, hit.distance - .04);
        const blockers = (campus.cameraCollidables || []).filter(o => visible(o) && !o.material?.transparent);
        if (ray.intersectObjects(blockers, false).length) return;

        choose(id);
    };

    canvas.addEventListener('pointerdown', press);
    canvas.addEventListener('pointerup', release);
    const cancel = () => { down = null; };
    canvas.addEventListener('pointercancel', cancel);

    const facing = new T.Vector3();
    function updatePrompt() {
        const at = inGame() && !phone.isOpen && !actionTaken() ? getAvatar() : null;
        let best = null, bestD = NEAR, cost = Infinity;
        if (at) camera.getWorldDirection(facing);
        if (at) for (const cow of herd()?.cows || []) {
            const p = where(cow);
            if (Math.abs(p.x - at.x) > NEAR || Math.abs(p.z - at.z) > NEAR) continue;
            const d = Math.hypot(p.x - at.x, p.z - at.z);
            if (d >= NEAR || Math.abs(p.y - at.y) > 2) continue;
            const score = focusCost(p.x - at.x, p.z - at.z, facing, nearby === cow.id);
            if (score < cost && campus.visibleFrom(at, p)) { best = cow; bestD = d; cost = score; }
        }
        inReach = !!best && bestD < PET && !!petCow;
        const name = best ? `${best.name} (${best.number})` : 'Koe';
        const petHtml = inReach ? inputHints.prompt('pet', 'Aaien') : '';
        const viewHtml = best ? inputHints.prompt('cow', inReach ? name : `${name} bekijken`) : '';
        nearby = best?.id || null;
        petButton.hidden = !inReach;
        if (petButton.innerHTML !== petHtml) petButton.innerHTML = petHtml;
        if (viewButton.innerHTML !== viewHtml) viewButton.innerHTML = viewHtml;
        prompt.style.display = nearby ? 'inline-flex' : 'none';
    }

    return {
        choose, close, phone,
        selected: () => selected,
        isOpen: () => phone.isOpen,
        openTab(tab) {
            freePointer();
            selected = null;
            phone.openTab(tab);
        },
        togglePhone,
        /** The story's petting: fn({ x, z, cow }). */
        setPet(fn) {
            petCow = fn;
        },
        /** The action button: pets the cow in front of you (her page is on the phone button). */
        action() {
            if (!nearby || !inReach || phone.isOpen || actionTaken() || !pet()) return false;
            interactClaim.claim();
            return true;
        },
        controller(gp) {
            if (!phone.isOpen) return false;
            if (gp.phone) close();
            else phone.controller(gp);
            return true;
        },
        update(now) {
            if (!campus.root.visible && phone.isOpen) close();
            updatePrompt();

            const cow = cowById(selected);
            marker.visible = !!cow && phone.screen === 'animal';
            if (marker.visible) {
                const p = where(cow);
                marker.position.set(p.x, (cow.height || 0) + .08, p.z);
                marker.rotation.z = p.yaw ?? cow.yaw; // the ring is stretched along her body
                marker.scale.set(1, cow.activity === 'lying' ? 1.35 : 1.7, 1);
            }

            if (!phone.isOpen || now - lastPaint < 500) return;
            lastPaint = now;
            if (!selected) return phone.tick();
            if (cow) phone.render({ cow, barn: barnName(cow) });
            else phone.message('Deze koe is er niet meer.');
        },
        dispose() {
            phone.hide();
            prompt.remove();
            root.remove(marker);
            marker.geometry.dispose();
            marker.material.dispose();
            window.removeEventListener('keydown', key);
            canvas.removeEventListener('pointerdown', press);
            canvas.removeEventListener('pointerup', release);
            canvas.removeEventListener('pointercancel', cancel);
        }
    };
}
