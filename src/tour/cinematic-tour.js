import { THREE as T } from '../lib/three.js';
import './cinematic-tour.css';

// ?tour=1: a camera tour of the campus for recording a highlight video. One click
// starts it (browsers only allow sound after one); every game panel and all text is
// hidden, the camera glides from shot to shot, and it ends with Martin's
// lever blowing up the barn and building the other one.

const ease = t => t * t * (3 - 2 * t);
const V = (x, y, z) => new T.Vector3(x, y, z);

/**
 * Shots: the camera moves from `from` to `to` looking from `look[0]` to `look[1]`
 * over `seconds`. `orbit` instead circles `around` (radius, height, start angle, turn).
 * `enter` runs as the shot starts (staging: who stands where, who waves).
 */
function shots({ campus, npcs, player, stage }) {
    const plan = campus.receptionInterior?.plan;
    const lobby = (u, v, y) => {
        const [x, z] = plan ? plan.world(u, v) : [-4.7, 50.6];
        return V(x, y, z);
    };
    return [
        {
            seconds: 9, from: V(210, 150, 230), to: V(120, 95, 170), look: [V(-40, 0, -20), V(-50, 0, -30)]
        },
        {
            seconds: 7, from: V(14, 3.2, 84), to: V(4, 2.4, 70), look: [V(-4, 3, 52), V(-2.2, 1.3, 64.5)],
            enter: () => stage.hero(-2.2, 64.5, Math.PI - 0.26, 'gangnam')
        },
        {
            seconds: 7, from: lobby(3.2, 2.6, 1.8), to: lobby(4.0, 4.9, 1.65), look: [lobby(4.4, 9, 1.35), lobby(4.2, 9, 1.35)],
            enter: () => {
                for (const id of ['tiny-van-der-wal', 'toos-lettinga']) npcs.actor(id)?.react('greet');
                // Tony waits by the lever from here on, so the finale is ready when we get there.
                stage.hero(29, -26.5, Math.PI / 2);
            }
        },
        {
            seconds: 9, from: V(14.5, 3.4, 24), to: V(14.5, 2.8, -8), look: [V(8, 1.2, 8), V(8, 1.2, -24)]
        },
        {
            seconds: 8, from: V(-88, 3.5, -30), to: V(-88, 3, -58), look: [V(-95, 1, -40), V(-95, 1, -70)]
        },
        {
            seconds: 9, orbit: { around: V(-138.05, 0.8, 7.01), radius: 6, height: 5, start: 0.4, turn: 1.3 }
        },
        {
            seconds: 8, from: V(-196, 3.6, -132.5), to: V(-200, 3, -129), look: [V(-206, 1.8, -124), V(-207, 1.6, -124)]
        },
        {
            seconds: 7, orbit: { around: V(30.5, 1.2, -62), radius: 7.5, height: 2.6, start: -0.6, turn: 1.1 }
        },
        {
            seconds: 5, from: V(34, 3, -21), to: V(32, 2.2, -24), look: [V(27, 1.2, -28.5), V(27, 1.1, -28.5)],
            finale: true
        }
    ];
}

export function createCinematicTour({ campus, npcs, player, play, barnSwitch, camera, controls }) {
    const overlay = document.createElement('div');
    overlay.className = 'tour-overlay';
    overlay.innerHTML = `
        <div class="tour-bars"><i></i><i></i></div>
        <button type="button" class="tour-start">
            <strong>Dairy Campus · highlight tour</strong>
            <span>Start je schermopname, klik dan hier</span>
        </button>
        <div class="tour-end"></div>`;
    document.body.appendChild(overlay);
    document.body.classList.add('tour-mode');
    const startButton = overlay.querySelector('.tour-start');
    const endCard = overlay.querySelector('.tour-end');

    const stage = {
        /** Puts Tony somewhere (and optionally starts an emote). */
        hero(x, z, yaw, emote) {
            const y = campus.groundHeight ? campus.groundHeight(x, z) : 0;
            player.avatarPos.set(x, y, z);
            player.avatarVelocity.set(0, 0, 0);
            player.robloxAvatar.position.copy(player.avatarPos);
            player.robloxAvatar.rotation.y = yaw;
            player.avatarShadow.position.set(x, y + 0.005, z);
            if (emote) setTimeout(() => player.localCharacterRig.model?.userData.emote?.(emote), 600);
        }
    };

    let list = [];
    let index = -1;
    let t = 0;
    let phase = 'waiting'; // waiting → shots → switch → outro → done
    const look = new T.Vector3();
    const focus = new T.Vector3();

    function next() {
        index++;
        t = 0;
        const shot = list[index];
        if (!shot) return;
        shot.enter?.();
    }

    function place(shot, k) {
        if (shot.orbit) {
            const { around, radius, height, start, turn } = shot.orbit;
            const a = start + turn * k;
            camera.position.set(around.x + Math.cos(a) * radius, around.y + height, around.z + Math.sin(a) * radius);
            look.copy(around);
        } else {
            camera.position.lerpVectors(shot.from, shot.to, k);
            look.lerpVectors(shot.look[0], shot.look[1], k);
        }
        controls.target.copy(look);
        camera.lookAt(look);
        focus.copy(look);
    }

    startButton.addEventListener('click', () => {
        startButton.hidden = true;
        list = shots({ campus, npcs, player, stage });
        play.lockInput('tour');
        barnSwitch.prepare?.();
        phase = 'shots';
        next();
    });

    return {
        /** True while the tour owns the camera. */
        get active() {
            return phase === 'shots' || phase === 'outro';
        },
        /** Where the sun's shadows should be sharpest. */
        focus,
        update(dt) {
            if (phase === 'shots') {
                const shot = list[index];
                t += dt;
                place(shot, ease(Math.min(1, t / shot.seconds)));
                if (t < shot.seconds) return;
                if (shot.finale) {
                    phase = barnSwitch.pullQuiet() ? 'switch' : 'outro';
                    if (phase === 'outro') t = 0;
                } else next();
            } else if (phase === 'switch') {
                if (barnSwitch.isRunning()) return;
                phase = 'outro';
                t = 0;
            } else if (phase === 'outro') {
                t += dt;
                place({ from: V(70, 45, 60), to: V(58, 60, 20), look: [V(0, 0, -30), V(0, 0, -40)] }, ease(Math.min(1, t / 9)));
                if (t > 7) endCard.classList.add('visible');
                if (t > 11) {
                    phase = 'done';
                    play.unlockInput('tour');
                }
            }
        }
    };
}
