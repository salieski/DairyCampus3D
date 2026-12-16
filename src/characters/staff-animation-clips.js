import { createStaffActing } from './staff-acting.js';
import { THREE as T } from '../lib/three.js';
export const STAFF_HEIGHTS = { 'martin-de-bree': 1.90, 'bert-klandermans': 1.85, 'aebe-aalberts': 1.94, 'anna-klaver': 1.72, 'tiny-van-der-wal': 1.70, 'toos-lettinga': 1.66, 'renske-de-jong': 1.70, 'fokke-alma': 1.82, tony: 1.80 };
export function normalizeStaff(model, id) {
    model.updateWorldMatrix(true,true);
    const box = new T.Box3().setFromObject(model), height = box.max.y-box.min.y;
    if (!Number.isFinite(height) || height < .001) return;
    const scale=(STAFF_HEIGHTS[id] || 1.8)/height;
    model.scale.multiplyScalar(scale); model.updateWorldMatrix(true,true);
    box.setFromObject(model); model.position.y-=box.min.y;
    model.updateWorldMatrix(true,true);
}
const aliases={Idle:['Idle','Idle_4','Idle_11'],Walk:['Walk','Casual_Walk','Walking','Walking_Woman'],Run:['Run','Running'],Jump:['Jump','Basic_Jump'],Talk:['Call_Gesture','Listening_Gesture'],Wave:['Big_Wave_Hello','Wave_for_Help_1'],Yes:['Agree_Gesture'],No:['Shrug']};
const ROOT_POSITION = /(?:root|hips|spine|armature)\.position$/i;
/**
 * A jump clip's flight: from the push-off to just before the feet touch down, found
 * from the hips' height (Basic_Jump stands still for 1.3 s, crouches, flies about
 * 0.75 s and then lands and recovers for seconds). The game's own jump is in the air
 * about as long, so the flight is all of it worth playing.
 */
function flightOf(clip) {
    const track = clip.tracks.find(t => ROOT_POSITION.test(t.name));
    if (!track || track.times.length < 8) return null;
    const y = i => track.values[i * 3 + 1], n = track.times.length;
    let apex = 0;
    for (let i = 1; i < n; i++) if (y(i) > y(apex)) apex = i;
    const ground = y(0), rise = y(apex) - ground;
    if (rise < 0.2) return null;
    let start = apex, end = apex;
    while (start > 0 && y(start - 1) > ground + 0.05 * rise) start--;
    while (end < n - 1 && y(end + 1) > ground + 0.3 * rise) end++;
    const fps = 1000;
    return T.AnimationUtils.subclip(clip, clip.name, Math.round(track.times[start] * fps), Math.round(track.times[end] * fps), fps);
}
const ARM = /^(shoulder|upper_arm|forearm|hand|f_|thumb|palm)/;
/** Keeps a clip's arms, hands and fingers still: held in `rest`'s first pose (the idle, arms hanging). */
export function holdArms(clip, rest) {
    for (const track of clip.tracks) {
        if (!ARM.test(track.name) || !track.name.endsWith('.quaternion')) continue;
        const from = rest?.tracks.find(t => t.name === track.name);
        const pose = (from || track).values.slice(0, 4);
        for (let i = 0; i < track.values.length; i += 4) track.values.set(pose, i);
    }
}
export function staffClip(clips,name) {
    for(const alias of aliases[name] || [name]) {
        const source=clips.find(c=>c.name===alias || c.name.endsWith('|'+alias));
        if(!source) continue;
        const clip=name==='Jump' ? flightOf(source) || source.clone() : source.clone();
        // The controller owns translation. Moving clips lose their root travel (and a jump
        // clip its own rise: the physics does the jumping). Standing clips keep the hips'
        // weight shift over the feet: pinned, the feet skate 6-8 cm under a still body;
        // they are only centred, so the body does not wander off its spot.
        const moving=['Walk','Run','Jump'].includes(name);
        for(const track of clip.tracks) if(ROOT_POSITION.test(track.name)) {
            const v=track.values,n=v.length/3;
            if(moving){for(let i=3;i<v.length;i+=3){v[i]=v[0];v[i+2]=v[2];if(name==='Jump')v[i+1]=v[1];}continue;}
            let mx=0,mz=0;for(let i=0;i<n;i++){mx+=v[i*3];mz+=v[i*3+2];}
            const dx=mx/n-v[0],dz=mz/n-v[2];
            for(let i=0;i<n;i++){v[i*3]-=dx;v[i*3+2]-=dz;}
        }
        return clip;
    }
    return null;
}
export function createClipNpcAnimator(model, clips, id) {
    const mixer = new T.AnimationMixer(model);
    const idle = staffClip(clips, 'Idle'), walk = staffClip(clips, 'Walk');
    if (idle) groundClip(model, idle);
    const resting = idle && mixer.clipAction(idle), moving = walk && mixer.clipAction(walk);
    const acting = createStaffActing(model, id);
    if (resting) {
        resting.time = acting.phase % idle.duration;
        resting.timeScale = acting.tempo;
        resting.play();
    }
    mixer.update(0);
    // Keep the idle running through dialogue so the feet stay planted. The
    // supplied Call_Gesture is a phone call, unsuitable for face-to-face talk.
    let active = resting;
    return {
        react: acting.react,
        syllable: acting.syllable,
        get gesture() { return acting.gesture; },
        update(dt, motion = {}) {
            const next = motion.walking && moving ? moving : resting;
            if (next && next !== active) {
                // A faded-out action is disabled by Three.js. Calling play()
                // alone left returning walkers in the bind pose.
                if (next === moving) next.reset();
                else next.enabled = true;
                next.play();
                if (active) next.crossFadeFrom(active, .25, false);
                active = next;
            }
            if (moving) moving.timeScale = T.MathUtils.clamp((motion.speed || 1.7) / 1.54, .62, 1.65);
            acting.clear();
            mixer.update(dt);
            acting.apply(dt, motion);
        }
    };
}

/** Emotes for the emote wheel (B): label and the clip it plays, when the model has it. */
export const EMOTES = [
    { id: 'wave', label: 'Zwaaien', icon: '👋', clip: 'Wave_for_Help_1' },
    { id: 'bow', label: 'Buigen', icon: '🎩', clip: 'Gentlemans_Bow' },
    { id: 'gangnam', label: 'Gangnam', icon: '🕺', clip: 'Gangnam_Groove' },
    { id: 'pop', label: 'Popdans', icon: '💃', clip: 'Love_You_Pop_Dance' },
    { id: 'shuffle', label: 'Shuffle', icon: '🎶', clip: 'Arm_Circle_Shuffle' },
    { id: 'backflip', label: 'Salto', icon: '🤸', clip: 'Backflip' },
    { id: 'kungfu', label: 'Kungfu', icon: '🥋', clip: 'Kung_Fu_Punch' },
    { id: 'golf', label: 'Golfslag', icon: '⛳', clip: 'golf_drive' },
    { id: 'confused', label: 'Hè?', icon: '🤔', clip: 'Confused_Scratch' },
    { id: 'party', label: 'Feest', icon: '🎉', clip: 'All_Night_Dance' }
];

/** An emote clip, played in place: root travel along the ground removed (a jump or flip keeps its height). */
export function emoteClip(clips, emote) {
    const source = clips.find(c => c.name === emote.clip || c.name.endsWith('|' + emote.clip));
    if (!source) return null;
    const clip = source.clone();
    for (const track of clip.tracks) if (/(?:root|hips|spine|armature)\.position$/i.test(track.name))
        for (let i = 3; i < track.values.length; i += 3) {
            track.values[i] = track.values[0];
            track.values[i + 2] = track.values[2];
        }
    return clip;
}

/**
 * Standing clips borrowed from another rig can leave the soles a few centimetres in
 * (or above) the ground. Lifts the clip's hips so the lowest point of the body at its
 * first frame is where it is in the bind pose (the model is grounded in that pose).
 */
export function groundClip(model, clip) {
    const track = clip.tracks.find(t => /(?:root|hips|spine|armature)\.position$/i.test(t.name));
    let mesh = null;
    model.traverse(o => {
        if (!mesh && o.isSkinnedMesh) mesh = o;
    });
    if (!track || !mesh) return;
    const lowest = () => {
        model.updateMatrixWorld(true);
        mesh.skeleton.update();
        const pos = mesh.geometry.attributes.position, v = new T.Vector3();
        let low = Infinity;
        for (let i = 0; i < pos.count; i += 3) {
            v.fromBufferAttribute(pos, i);
            mesh.boneTransform(i, v);
            low = Math.min(low, v.applyMatrix4(mesh.matrixWorld).y);
        }
        return low;
    };
    const rest = lowest();
    const mixer = new T.AnimationMixer(model);
    mixer.clipAction(clip).play();
    mixer.update(0);
    const posed = lowest();
    mixer.stopAllAction();
    mixer.uncacheRoot(model);
    mesh.skeleton.pose();
    // World metres to the hips' parent space.
    const bone = model.getObjectByName(track.name.split('.')[0]);
    const scale = bone?.parent ? bone.parent.getWorldScale(new T.Vector3()).y : 1;
    const lift = (rest - posed) / (scale || 1);
    if (Math.abs(lift) < 1e-4) return;
    for (let i = 1; i < track.values.length; i += 3) track.values[i] += lift;
}

