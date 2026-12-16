import { THREE as T } from '../lib/three.js';
import { STAFF, SELECTABLE_STAFF } from '../data/staff-characters.js';
import { createStaffCharacter, disposeStaffCharacter } from '../characters/staff-avatars.js';
import './staff-book.css';

const WALL_STAFF = STAFF.filter(p => !p.id.startsWith('template-'));

export function createStaffBook({ interior, camera, canvas, onPreview, onChoose, onOpen, onClose, canInteract }) {
    const { root, plan } = interior;

    const wallU = plan.layout.staffWall;
    const wallV = plan.layout.staffV;
    const wall = new T.Group();
    wall.name = 'Smoelenboekwand';
    wall.position.set(wallU, 1.95, -wallV);
    wall.rotation.y = plan.layout.staffFacing * Math.PI / 2;
    wall.scale.setScalar(.44);
    root.add(wall);

    function box(name, x, y, z, w, h, d, color) {
        const m = new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshStandardMaterial({ color: new T.Color(color).convertSRGBToLinear(), roughness: .9 }));
        m.name = name;
        m.position.set(x, y, z);
        wall.add(m);
        return m;
    }

    const partition = box('Smoelenboek achterplaat', 0, 1.5, .02, 4.3, 2.6, .02, '#577148');
    box('Groene rand boven het bord', 0, 2.8, .03, 4.3, .08, .06, '#577148');

    const tiles = [];
    const textures = new Map();
    const portraits = new Map();
    WALL_STAFF.forEach((p, i) => {
        const card = box(`Smoelenboek · ${p.name}`, (i % 7 - 3) * .6, 2.5 - Math.floor(i / 7) * .66, .06, .57, .62, .035, '#1e2423');
        const face = new T.Mesh(new T.PlaneGeometry(.53, .58), new T.MeshBasicMaterial({ color: '#f0ecdf' }));
        face.position.z = .019;
        face.userData.staffId = p.id;
        card.add(face);
        tiles.push(face);
    });

    const panel = document.createElement('section');
    panel.className = 'staff-book';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-label', 'Smoelenboek — kies je medewerker');
    panel.innerHTML = `<header><div><div class="eyebrow">Dairy Campus · ontmoet het team</div><h1>Het smoelenboek</h1><p>Bekijk een medewerker en stap in diens schoenen.</p></div><button class="staff-close" aria-label="Smoelenboek sluiten">×</button></header><div class="staff-body"><div class="staff-grid" role="group" aria-label="Medewerkers"></div><aside class="staff-preview"><div class="eyebrow">Jouw personage</div><canvas aria-label="Draaiend 3D-personage"></canvas><h2></h2><p></p><button class="staff-choose">Spelen als deze medewerker</button><small>WASD · lopen &nbsp; E · deuren<br>Je kunt hier altijd terugkomen.</small></aside></div>`;
    document.body.appendChild(panel);

    const grid = panel.querySelector('.staff-grid');
    const buttons = [];
    const launch = document.createElement('button');
    launch.className = 'staff-open';
    launch.textContent = 'B · Smoelenboek bekijken';
    document.body.appendChild(launch);

    const tour = document.createElement('div');
    tour.className = 'staff-tour';
    tour.textContent = 'Welkom op Dairy Campus · naar het smoelenboek';
    document.body.appendChild(tour);

    const previewScene = new T.Scene();
    previewScene.background = new T.Color('#dce1d4');
    previewScene.add(new T.HemisphereLight(0xffffff, 0x829084, .7));
    const light = new T.DirectionalLight(0xfff4de, .65);
    light.position.set(-3, 5, 5);
    previewScene.add(light);

    const renderer = new T.WebGLRenderer({ canvas: panel.querySelector('canvas'), antialias: true, alpha: false, preserveDrawingBuffer: true });
    renderer.outputEncoding = T.sRGBEncoding;
    renderer.setPixelRatio(1);
    renderer.setSize(260, 540, false);
    const previewCamera = new T.PerspectiveCamera(29, 260 / 540, .1, 20);
    previewCamera.position.set(0, 1.02, 4.1);
    previewCamera.lookAt(0, .90, 0);
    const pedestal = new T.Mesh(new T.CylinderGeometry(.48, .50, .045, 40), new T.MeshToonMaterial({ color: 0xa8b99c }));
    pedestal.position.y = -.04;
    previewScene.add(pedestal);

    let selected = SELECTABLE_STAFF.find(p => p.id === sessionStorage.getItem('dc_staff_id')) || SELECTABLE_STAFF[0];
    let preview = null;
    let open = false;
    let near = false;
    let phase = 0;
    let previousFocus = null;
    let worldPreview = null;
    let hoverId = null;
    let armedId = null;

    panel.querySelector('header p').textContent = 'Kies je personage: Anna of Bert. Klik eenmaal om te bekijken, klik nogmaals om te bevestigen.';
    panel.querySelector('.staff-close').hidden = true;
    panel.querySelector('.staff-preview small').textContent = 'WASD · lopen   E · deuren';

    function show(profile) {
        if (preview) {
            previewScene.remove(preview);
            disposeStaffCharacter(preview);
        }
        selected = profile;
        preview = createStaffCharacter(profile);
        previewScene.add(preview);
        phase = 0;

        panel.querySelector('h2').textContent = profile.name;
        panel.querySelector('.staff-preview p').textContent = profile.role;
        panel.querySelector('.staff-choose').textContent = armedId === profile.id ? 'Klik nogmaals op het portret' : 'Klik op een portret';
        panel.querySelector('.staff-choose').disabled = true;
        buttons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.staffId === armedId)));
        if (open) onPreview(profile);
    }

    SELECTABLE_STAFF.forEach(p => {
        const b = document.createElement('button');
        b.className = 'staff-card';
        b.dataset.staffId = p.id;
        b.setAttribute('aria-label', `${p.name}, ${p.role}`);
        const img = document.createElement('img');
        img.alt = `Spelpersonage van ${p.name}`;
        const name = document.createElement('strong');
        name.textContent = p.name;
        const role = document.createElement('span');
        role.textContent = p.role;
        b.append(img, name, role);
        grid.append(b);
        buttons.push(b);

        const inspect = () => { if (!armedId && selected.id !== p.id) show(p); };
        b.addEventListener('pointerenter', inspect);
        b.addEventListener('focus', inspect);
        b.addEventListener('click', () => {
            if (armedId === p.id) {
                sessionStorage.setItem('dc_staff_selection_complete_v3', '1');
                close();
                onChoose(p);
            } else {
                armedId = p.id;
                show(p);
            }
        });
    });

    function close() {
        open = false;
        panel.classList.remove('open');
        clearWorldPreview();
        onClose();
        previousFocus?.focus();
    }

    function reveal(id) {
        if (open || sessionStorage.getItem('dc_staff_selection_complete_v3')) return;
        previousFocus = document.activeElement;
        armedId = null;
        open = true;
        panel.classList.add('open');
        launch.style.display = 'none';
        clearWorldPreview();
        onOpen();
        show(SELECTABLE_STAFF.find(p => p.id === id) || selected);
        buttons.find(b => b.dataset.staffId === selected.id)?.focus();
    }

    panel.querySelector('.staff-close').onclick = close;
    launch.remove();

    panel.addEventListener('keydown', e => {
        if (e.key === 'Escape') {
            e.preventDefault();
            armedId = null;
            show(selected);
        }
        if (e.key === 'Tab') {
            const f = [...panel.querySelectorAll('button:not([hidden]):not([disabled])')];
            const first = f[0];
            const last = f[f.length - 1];
            if (e.shiftKey && document.activeElement === first) {
                e.preventDefault();
                last.focus();
            } else if (!e.shiftKey && document.activeElement === last) {
                e.preventDefault();
                first.focus();
            }
        }
    });

    function clearWorldPreview() { hoverId = null; }

    function cardCanvas(profile, portrait) {
        const c = document.createElement('canvas');
        c.width = 384;
        c.height = 416;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#f0ecdf';
        ctx.fillRect(0, 0, 384, 416);
        ctx.fillStyle = '#658569';
        ctx.fillRect(22, 16, 340, 282);
        ctx.drawImage(portrait, 28, 22, 328, 270);
        ctx.fillStyle = '#263b34';
        ctx.textAlign = 'left';
        ctx.font = 'bold 23px Georgia';

        function wrap(text, y, font, maxLines) {
            ctx.font = font;
            let line = '';
            let n = 0;
            for (const word of text.split(' ')) {
                if (ctx.measureText(line + word).width > 342 && line) {
                    ctx.fillText(line, 21, y + n * 23);
                    line = '';
                    n++;
                    if (n === maxLines) return;
                }
                line += word + ' ';
            }
            ctx.fillText(line, 21, y + n * 23);
        }
        wrap(profile.name, 325, 'bold 23px Georgia', 2);
        wrap(profile.role, 373, '17px Georgia', 2);
        return c;
    }

    const ready = (async () => {
        renderer.setSize(320, 264, false);
        previewCamera.aspect = 320 / 264;
        previewCamera.position.set(0, 1.60, 1.50);
        previewCamera.lookAt(0, 1.52, 0);
        previewCamera.updateProjectionMatrix();
        pedestal.visible = false;

        for (let i = 0; i < WALL_STAFF.length; i++) {
            const p = WALL_STAFF[i];
            const character = createStaffCharacter(p);
            await character.userData.ready;
            character.rotation.y = -.12;
            previewScene.add(character);
            renderer.render(previewScene, previewCamera);

            const photo = document.createElement('canvas');
            photo.width = 320;
            photo.height = 264;
            photo.getContext('2d').drawImage(renderer.domElement, 0, 0);
            portraits.set(p.id, photo.toDataURL('image/png'));
            const button = buttons.find(b => b.dataset.staffId === p.id);
            if (button) button.querySelector('img').src = portraits.get(p.id);

            const texture = new T.CanvasTexture(cardCanvas(p, photo));
            texture.encoding = T.sRGBEncoding;
            textures.set(p.id, texture);
            tiles[i].material.map = texture;
            tiles[i].material.color.set(0xffffff);
            tiles[i].material.needsUpdate = true;

            previewScene.remove(character);
            disposeStaffCharacter(character);
            if (i % 4 === 3) await new Promise(requestAnimationFrame);
        }

        renderer.setSize(260, 540, false);
        previewCamera.aspect = 260 / 540;
        previewCamera.position.set(0, 1.02, 4.1);
        previewCamera.lookAt(0, .90, 0);
        previewCamera.updateProjectionMatrix();
        pedestal.visible = true;
        show(selected);
    })();

    return {
        wall, partition, tiles, ready, plan, viewer: plan.world(...plan.staffViewer),
        open: reveal,
        close,
        controller(input) {
            if (!open || !input) return;
            let index = buttons.indexOf(document.activeElement);
            if (index < 0) index = buttons.findIndex(b => b.dataset.staffId === selected.id);

            if (input.menuMove) {
                const columns = buttons.filter(b => Math.abs(b.offsetTop - buttons[0].offsetTop) < 2).length || 7;
                const delta = { left: -1, right: 1, up: -columns, down: columns }[input.menuMove];
                index = Math.max(0, Math.min(buttons.length - 1, index + delta));
                buttons[index].focus();
                buttons[index].scrollIntoView({ block: 'nearest' });
            }
            if (input.cancel) {
                armedId = null;
                show(selected);
            }
            if (input.confirm) buttons[index]?.click();
        },
        tour(value) { tour.style.display = value ? 'block' : 'none'; },
        state: () => ({ open, selected: selected.id, armed: armedId, count: SELECTABLE_STAFF.length, hovered: hoverId, completed: !!sessionStorage.getItem('dc_staff_selection_complete_v3') }),
        update(dt, position, inGame) {
            const [u, v] = plan.local(position.x, position.z);
            near = Math.hypot(u - (wallU + plan.layout.staffFacing * 1.2), v - wallV) < 3.6;
            launch.style.display = near && inGame && !open && (canInteract?.() ?? true) ? 'block' : 'none';
            if (!near && !open) clearWorldPreview();
            if (open && preview) {
                phase += dt;
                preview.rotation.y = Math.sin(phase * .4) * .20;
                preview.userData.animate?.(null, dt, {});
                renderer.render(previewScene, previewCamera);
            }
        }
    };
}
