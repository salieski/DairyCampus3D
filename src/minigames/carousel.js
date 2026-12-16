import { THREE as T } from '../lib/three.js';

const COW_URL = '/cow.glb';
const COWS = 20;
const ENTRY_SECONDS = 3.2;
let cowTemplate = null;

function loadCow() {
    cowTemplate ||= new T.GLTFLoader().loadAsync(COW_URL).then(gltf => {
        gltf.scene.traverse(node => {
            if (node.isMesh) node.castShadow = node.receiveShadow = true;
        });
        return gltf.scene;
    });
    return cowTemplate;
}

function rotaryOf(world) {
    return world.campus?.barnInteriors?.rotary || null;
}

function bayLocal(rotary, j) {
    const t = rotary.bayAngle(j);
    const radius = (rotary.inner + rotary.outer) / 2 + 0.25;
    return { x: Math.cos(t) * radius, z: -Math.sin(t) * radius, yaw: Math.atan2(-Math.cos(t), Math.sin(t)) };
}

function bigText(world, text, face, side, size = 0.55) {
    const group = world.typography.blockText(text, { size, face, side, seed: text.length + 3 });
    const { pos, look } = world.shot;
    const dir = look.clone().sub(pos).normalize();
    group.position.copy(pos).addScaledVector(dir, 5).add(new T.Vector3(0, 0.55, 0));
    const dummy = new T.Object3D();
    dummy.position.copy(pos);
    dummy.lookAt(look);
    group.quaternion.copy(dummy.quaternion).multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), Math.PI));
    world.scene.add(group);
    world.typography.play(group, 'in');
    return group;
}

// Calibrating the rotary: hold to speed up, let go to slow down, and keep the
// speed inside the safe band until the calibration bar is full. No button
// mashing; the real carousel in the milking parlour turns with the speed.
export const CALIBRATION_SECONDS = 18;

/** One step of the calibration speed model; returns the new speed (0–1). */
export function calibrationSpeed(speed, holding, dt, drift = 0) {
    const accel = holding ? 0.42 : -0.34;
    return Math.min(1, Math.max(0, speed + (accel + drift) * dt));
}

export const carouselGame = {
    id: 'carousel',
    title: 'Carrousel kalibreren',
    intro: 'Houd Spatie of ✕ ingedrukt om te versnellen en laat los om af te remmen. Houd de snelheid in het groene vak tot de kalibratie vol is.',
    worldOnly: true,
    shot(world) {
        const rotary = rotaryOf(world);
        if (!rotary) return null;
        const [x, z] = rotary.center;
        // From the pit, below the overhead service gantry.
        return { pos: new T.Vector3(x-1, 1.65, z-1), look: new T.Vector3(x-6, 1.36, z-6) };
    },
    enter(world) {
        const rotary = rotaryOf(world);
        const cows = [];
        let time = 0;
        let alive = true;
        rotary.driven = true;
        const startAngle = rotary.angle;
        const scenery = {
            rotary,
            angle: 0,
            shake: 0,
            update(dt) {
                time += dt;
                const [cx,cz]=rotary.center;
                const pan=.785+.31*Math.sin(time*.23);
                world.shot.look.set(cx-8*Math.sin(pan),1.37,cz-8*Math.cos(pan));
                rotary.angle = startAngle + scenery.angle;
                scenery.shake = Math.max(0, scenery.shake - dt);
                cows.forEach(cow => {
                    const k = Math.min(1, Math.max(0, (time - cow.userData.delay) / 1.4));
                    const eased = 1 - Math.pow(1 - k, 3);
                    const { x, z, yaw } = cow.userData.bay;
                    const out = 1 + (1 - eased) * 0.9;
                    cow.position.set(x * out + (scenery.shake > 0 ? (Math.random() - 0.5) * 0.12 : 0), rotary.height * eased + (1 - eased) * 0.2, z * out);
                    cow.rotation.y = yaw;
                    cow.visible = k > 0;
                });
            },
            ready: () => time > ENTRY_SECONDS,
            dispose() {
                alive = false;
                cows.forEach(cow => rotary.group.remove(cow));
                rotary.driven = false;
            }
        };
        loadCow().then(template => {
            if (!alive) return;
            for (let i = 0; i < COWS; i++) {
                const cow = template.clone(true);
                const j = Math.round((i * rotary.bays) / COWS);
                cow.userData.bay = bayLocal(rotary, j);
                cow.userData.delay = (i / COWS) * ENTRY_SECONDS * 0.7;
                cow.visible = false;
                rotary.group.add(cow);
                cows.push(cow);
            }
        });
        return scenery;
    },
    create({ world, easy, setStatus, finish }) {
        const scenery = world.scenery;
        const need = easy ? 12 : CALIBRATION_SECONDS;
        const zone = easy ? [0.3, 0.78] : [0.42, 0.7];
        const meter = document.createElement('div');
        meter.className = 'mg-meter minigame-carousel-meter';
        meter.innerHTML = `<div class="zone" style="left:${zone[0] * 100}%;width:${(zone[1] - zone[0]) * 100}%"></div><div class="fill"></div><div class="mg-meter-label"><span>TE LANGZAAM</span><span>TE SNEL</span></div>`;
        const progress = document.createElement('div');
        progress.className = 'mg-meter mg-progress';
        progress.innerHTML = '<div class="fill"></div>';
        world.hud.prepend(progress);
        world.hud.prepend(meter);
        const fill = meter.querySelector('.fill');
        const bar = progress.querySelector('.fill');
        const texts = [];
        let speed = 0;
        let calibrated = 0;
        let time = 0;
        let over = false;
        let wobble = 0;

        const say = (text, face, side) => {
            const group = bigText(world, text, face, side);
            texts.push(group);
            setTimeout(() => world.typography.play(group, 'out'), 900);
        };

        return {
            update(dt, input) {
                texts.forEach(t => world.typography.animateText(t, dt));
                if (!scenery.ready()) {
                    setStatus('De koeien stappen op het platform…');
                    return;
                }
                if (over) return;
                time += dt;
                // The load on the platform changes a little, so the speed drifts.
                wobble = Math.sin(time * 0.9) * 0.05 + Math.sin(time * 2.3) * 0.03;
                speed = calibrationSpeed(speed, input.hold, dt, wobble);
                if (speed > zone[1] + 0.16) {
                    speed = zone[0] - 0.12;
                    calibrated = Math.max(0, calibrated - 3);
                    scenery.shake = 1.0;
                    say('TE SNEL!', '#e2553a', '#6b1f12');
                }
                const inZone = speed >= zone[0] && speed <= zone[1];
                if (inZone) calibrated = Math.min(need, calibrated + dt);
                if (scenery.shake <= 0) scenery.angle += dt * (0.08 + speed * 0.5);
                fill.style.width = `${speed * 100}%`;
                fill.style.background = inZone ? 'var(--sun-green)' : speed > zone[1] ? 'var(--sun-red)' : 'var(--sun-yellow)';
                bar.style.width = `${(calibrated / need) * 100}%`;
                const label = speed < zone[0] ? 'TE LANGZAAM' : speed > zone[1] ? 'TE SNEL' : 'VEILIG';
                setStatus(`Kalibratie ${Math.floor((calibrated / need) * 100)}% · ${label} · houd vast voor meer snelheid`);
                if (calibrated >= need) {
                    over = true;
                    finish(true, 'De koeien staan rustig en de carrousel draait op snelheid.');
                } else if (time > need * 3.5) {
                    over = true;
                    finish(false, 'Het lukte nog niet om rustig in het groene vak te blijven. Probeer het nog eens.');
                }
            },
            destroy() {
                meter.remove();
                progress.remove();
                texts.forEach(t => world.scene.remove(t));
            }
        };
    }
};
