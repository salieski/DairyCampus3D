import { faceMotion } from './face-motion.js';
import { THREE as T } from '../lib/three.js';

// Each person has a habitual stance, a side to check while waiting and their own
// cadence. Keep the authored idle's weight transfer and finger curls underneath.
const manner = {
    'aebe-aalberts':    ['hip',   -1,  0.1, 1.12],
    'anna-klaver':      ['hip',    1,  3.3, 0.96],
    'bert-klandermans': ['check', -1,  8.1, 0.88],
    'fokke-alma':       ['hip',   -1,  6.7, 0.93],
    'martin-de-bree':   ['rest',   1,  1.6, 0.84],
    'renske-de-jong':   ['check',  1, 10.1, 1.05],
    'tiny-van-der-wal': ['desk',  -1,  4.9, 0.91],
    'toos-lettinga':    ['desk',   1, 11.6, 1.06]
};

const smooth = T.MathUtils.smoothstep;
const pulse = (t, rise, hold, end) => smooth(t, 0, rise) * (1 - smooth(t, hold, end));
const ease = (value, target, rate, dt) => value + (target - value) * (1 - Math.exp(-rate * dt));

export function createStaffActing(model, id) {
    const [stance, side, phase, tempo] = manner[id] || ['rest', 1, 0, 1];
    // GLTFLoader sanitises the rig's dots (spine.005 becomes spine005).
    // Axes differ between rigs, so express offsets in the character's space.
    const pose = [];
    const frame = new T.Quaternion(), inverse = new T.Quaternion(), delta = new T.Quaternion(), angles = new T.Euler();
    function joint(name) {
        const bone = model.getObjectByName(name);
        if (!bone) return () => {};
        const rest = bone.quaternion.clone();
        pose.push({ bone, rest });
        return (pitch, yaw, roll) => {
            rest.copy(bone.quaternion);
            frame.identity();
            for (let b = bone.parent; b && b !== model; b = b.parent) frame.premultiply(b.quaternion);
            inverse.copy(frame).invert();
            delta.setFromEuler(angles.set(pitch, yaw, roll, 'YXZ'));
            bone.quaternion.premultiply(delta.premultiply(inverse).multiply(frame));
        };
    }
    const chest = joint('spine002'), neck = joint('spine004'), head = joint('spine005');
    const face = model.getObjectByName('headfront');
    const expression = faceMotion(model,id);
    const direction = new T.Vector3();
    const arms = ['L', 'R'].map(suffix => ({
        side: suffix === 'L' ? 1 : -1,
        shoulder: joint('shoulder' + suffix),
        upper: joint('upper_arm' + suffix),
        elbow: joint('forearm' + suffix),
        wrist: joint('hand' + suffix)
    }));
    let time = phase, reaction = '', age = 10, greeting = -Infinity;
    let still = 1, attending = 0, speech = 0, accent = 0, phrase = 0, activeHand = side;
    let listenTime = 0, listenWeight = 0;
    let gesture = 'Idle', sampled = false;

    return {
        phase, tempo,
        get gesture() { return gesture; },
        react(kind) {
            // Walking up and pressing interact should give a single welcome.
            if (kind === 'greet') {
                if (time - greeting < 5) return;
                greeting = time;
            }
            reaction = kind;
            age = 0;
        },
        syllable() { accent = 1; },
        // Restore the last sampled frame before advancing the mixer. Tracks
        // without a value change this frame won't be rewritten by Three.
        clear() {
            if (sampled) for (const { bone, rest } of pose) bone.quaternion.copy(rest);
            sampled = false;
        },
        apply(dt, { walking, listening, speaking, look, aware }) {
            sampled = true;
            time += dt;
            age += dt;
            still = ease(still, walking ? 0 : 1, 10, dt);
            attending = ease(attending, listening || aware ? 1 : 0, 5, dt);
            speech = ease(speech, speaking ? 1 : 0, speaking ? 6 : 4, dt);
            accent *= Math.exp(-7 * dt);
            if (speaking) {
                phrase += dt * tempo;
                if (phrase >= 2.25) { phrase -= 2.25; activeHand *= -1; }
            }
            const t = time * tempo;
            // Uneven blink intervals, a brief close on a nod and softer releases between syllables.
            if (expression) {
                const cycle = (t + phase + 1.7) % 9.7;
                expression.x = Math.max(pulse(cycle,.068,.098,.208), pulse(cycle-4.12,.06,.09,.19),
                    reaction==='yes' ? pulse(age,.065,.09,.18) : 0);
                const vowel = .41 + .27*Math.sin(phrase*24) + .21*Math.sin(phrase*37);
                expression.y = ease(expression.y, speech*Math.min(1,vowel+.55*accent),24,dt);
            }
            const hearing = listening && !speaking && !walking;
            listenWeight = ease(listenWeight,hearing ? 1 : 0,5,dt);
            listenTime = listening ? listenTime + dt * tempo : 0;
            const acknowledge = listenWeight * pulse(listenTime % 5.7,1.08,1.16,1.53);
            const tilt = listenWeight * Math.sin(listenTime * 1.36 + phase);
            const glance = pulse((t + phase) % 8.1, .78, 2.48, 3.31) * (1 - attending) * still;
            const settle = pulse((t + 1.43) % 12.4, 1.15, 6.1, 7.12) * still * (1 - speech);
            const wave = reaction === 'greet' ? pulse(age, .4, 1.05, 1.58) * still : 0;
            const nod = reaction === 'yes' || reaction === 'exclaim' ? pulse(age, .15, .2, .5) : 0;
            const shake = reaction === 'no' ? Math.sin(age * 11) * pulse(age, .14, .45, .81) : 0;
            const ask = reaction === 'ask' ? pulse(age, .18, .4, .94) : 0;
            const beat = pulse(phrase, .32, 1.44, 2.24) * speech;
            // Attentive poses counter the baked downward glance in Idle_4.
            // Measure the current facing in the rig, independent of world yaw.
            if (face && (still > .001 || attending > .001)) {
                direction.copy(face.position).normalize();
                for (let b = face.parent; b && b !== model; b = b.parent) direction.applyQuaternion(b.quaternion);
            } else direction.set(0, 0, 1);
            const correction = .76 * attending;
            const yaw = (look?.yaw || 0) - correction * Math.atan2(direction.x, direction.z) + side * (.42 * glance + .07 * Math.sin(t * .81) * still * (1 - attending)) + .14 * shake;
            const downward = stance === 'desk' || stance === 'check' || id === 'anna-klaver' || id === 'fokke-alma';
            // Lift the gaze toward the horizon while keeping the idle eye-line
            // just below it. Yield to conversation targets and walking.
            const rest = still * (1 - attending);
            const level = Math.atan2(direction.y, Math.hypot(direction.x,direction.z));
            const inhale = Math.sin(t*1.72+.35*Math.sin(t*.57));
            const pitch = -.017*inhale*rest + .028*speech*accent + rest * T.MathUtils.clamp(level + .055, -.34, .12) + .115 * acknowledge + (look?.pitch || 0) + correction * Math.atan2(direction.y, direction.z) + (downward ? .26 : -.04) * glance + .15 * nod - .076 * ask +
                .044 * Math.sin(phrase * 4.8) * speech + .033 * accent;
            chest(-.028 * rest + .018 * inhale * still + .048 * speech + .035 * listenWeight, yaw * .22 + .045 * tilt + .026 * rest * Math.sin(t*.93), side * .035 * settle);
            neck(.31 * pitch, yaw * .28, 0);
            head(.69 * pitch, yaw * .5, .055 * tilt + side * (.107 * ask + .035 * attending + .024 * Math.cos(t * .87)));
            for (const arm of arms) {
                const s = arm.side;
                const raised = s === side ? wave : 0;
                const hold = (id === 'tony' ? 0 : .46) * settle * (1 - raised) * (1 - listenWeight * .8);
                const hip = stance === 'hip' && s === side ? hold : 0;
                const forward = stance === 'desk' ? hold * (s === side ? 1 : .65) :
                    stance === 'check' && s === side ? hold * .84 : stance === 'rest' ? hold * .74 : 0;
                const offer = (s === activeHand ? 1 : .23) * beat * (1 - wave);
                const reach = offer * (.92 + .16 * accent + .13 * Math.sin(phrase * 6));
                // Shoulder leads, elbow follows, wrist finishes the gesture.
                // Drop the clavicles without pulling the elbows into the ribs.
                const loose = still * (1 - raised) * (1 - offer);
                const drop = (.135 + .012 * Math.sin(1.67 * t + s)) * loose;
                arm.shoulder(0, s * .065 * loose, -s * drop);
                arm.upper(.047 * loose - .06 * offer + .22 * hip - .21 * forward - .35 * offer - .94 * raised,
                    s * (.18 * offer - .2 * forward), s * (drop - .028 * loose + .44 * hip + .18 * raised - .11 * forward));
                arm.elbow(-.012 * loose - .52 * hip - .79 * forward - reach - 1.78 * raised,
                    -s * (.66 * forward + .3 * hip), -s * (.97 * hip + .2 * offer - .34 * Math.sin(age * 11) * raised));
                arm.wrist(.16 * forward + .17 * offer, s * (.59 * offer + 1.22 * raised),
                    s * (.39 * hip + .36 * Math.sin(age * 13) * raised));
            }
            gesture = walking ? 'Walk' : wave > .1 ? 'Wave' : speech > .15 ? 'Talk' :
                listening ? 'Listen' : glance > .4 ? 'Glance' : settle > .4 ? stance : 'Idle';
        }
    };
}
