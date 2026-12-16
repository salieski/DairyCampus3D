import { focusCost } from '../input/focus.js';
import { interactClaim } from '../input/interact-claim.js';
import { THREE } from '../lib/three.js';
import { createStoryUi } from '../story/story-ui.js';
import { createStoryWorld } from '../story/story-world.js';
import { createFreePlay } from '../story/free-play.js';
import { createFeel } from '../fx/feel.js';
import { createFeedRows } from '../world/feed-rows.js';
import { createInteractKey } from '../minigames/host.js';
import { dialogue } from '../ui/dialogue.js';

/** Free play (info points, feed kitchen, Juno), game feel, the feed rows and the cow race. */
export function setupStory(game) {
    const { bootstrap, campus, player, play, cows } = game;

    const storyUi = createStoryUi({ onEvent: (type, detail) => feel.onUi(type, detail) });
    const storyWorld = createStoryWorld({
        scene: bootstrap.scene,
        groundHeight: game.groundHeight,
        collision: campus.autoCollision
    });
    game.storyUi = storyUi;
    game.storyWorld = storyWorld;

    // Game feel: music, sound effects, camera shake and dust, driven by what the
    // game already does. It reads state and never changes it.
    const feel = createFeel({
        camera: bootstrap.camera,
        player,
        isMuted: () => !!game.audioControl.ambience?.muted,
        surfaceAt: (x, z) => (campus.barnAt?.(x, z) ? 'barn' : game.siteGround.bladeAllowed?.(x, z) ? 'grass' : 'paving'),
        dust: (at, { vel, ...options }) =>
            storyWorld.puff(new THREE.Vector3(at.x, at.y, at.z), { ...options, vel: new THREE.Vector3(vel.x, vel.y, vel.z) }),
        getContext: () => {
            const playing = game.gates.inPlay();
            return {
                playing,
                cinematic: game.barnSwitch.isRunning() ? 'switch' : null,
                switching: game.barnSwitch.isRunning(),
                taming: game.freePlay.taming,
                minigame: game.minigames.isOpen(),
                dialogue: dialogue.isOpen(),
                inside: playing && !!campus.barnAt?.(player.avatarPos.x, player.avatarPos.z)
            };
        }
    });
    game.feel = feel;
    storyWorld.juno.onBeep = state => feel.onJunoBeep(state, storyWorld.juno.position);
    {
        const pop = storyWorld.pop;
        storyWorld.pop = (text, at, options) => {
            feel.onPop(text, at);
            return pop(text, at, options);
        };
    }

    // Feed along the research barn's feed fences: eaten by the cows, pushed
    // back by Juno (whichever barn variant stands there).
    let feedPushAt = 0, researchZones, meetZones, feedZones;
    const feedRows = createFeedRows({
        parent: campus.root,
        getZones: () => {
            const barns = campus.barnInteriors?.interiors;
            const research = barns?.find(i => i.id === 'research')?.behaviourZones;
            const meet = barns?.find(i => i.id === 'Campus_Building_Sheds_Campus_9')?.behaviourZones;
            if (research !== researchZones || meet !== meetZones) {
                researchZones = research;
                meetZones = meet;
                feedZones = [...(research || []), ...(meet || []).filter(zone => !zone.bakedFeed)];
            }
            return feedZones;
        },
        getEaters: () => {
            const list = [];
            // The neck of an eating cow, over the feed (her body is HERD.neckToBody behind it).
            for (const c of cows.all())
                if (c.activity === 'eating' && c.zone) list.push({ x: c.x + Math.sin(c.yaw) * 0.66, z: c.z + Math.cos(c.yaw) * 0.66, zone: c.zone });
            return list;
        },
        getPushers: () => (storyWorld.juno.loaded && storyWorld.juno.root.visible ? [{ x: storyWorld.juno.position.x, z: storyWorld.juno.position.z, r: 0.58 }] : []),
        groundHeight: game.groundHeight,
        onPush: () => {
            const now = performance.now();
            if (now - feedPushAt < 280) return;
            feedPushAt = now;
            const p = storyWorld.juno.position;
            feel.sfx.play('scrape', { at: p });
            storyWorld.puff(new THREE.Vector3(p.x, p.y + 0.25, p.z), { color: '#b99a52', size: 0.5, life: 0.6, vel: new THREE.Vector3(0, 0.3, 0) });
        }
    });
    game.feedRows = feedRows;
    /** Life in the research barn: feed eaten and pushed. (Its floor finish is in Blender, per barn.) */
    game.barnLife = { update: dt => feedRows.update(dt) };

    const freePlay = createFreePlay({
        state: play,
        ui: storyUi,
        world: storyWorld,
        npcs: game.campusNpcs,
        dialogue,
        minigames: game.minigames,
        player,
        thirdPerson: game.thirdPerson,
        camera: bootstrap.camera,
        controls: game.cameraControls.controls,
        campus,
        barnSwitch: game.barnSwitch,
        phone: cows.details,
        keyState: game.keyboard.keyState,
        getPad: () => game.gamepad.controllerInput,
        interactKey: createInteractKey(),
        isBlocked: () => game.driving?.active || game.settingsScreen.isOpen() || cows.details.isOpen() || game.arrival.staffBook.state().open,
        isPlaying: game.gates.inPlay,
        toast: text => game.hud.showToast(text),
        onRace: () => startRace()
    });
    game.freePlay = freePlay;
    // The cow prompt's action button pets her.
    cows.details.setPet(cow => freePlay.petCow(cow));
    // Doors stay shut to E while a feed block is carried (the belt is by a door).
    const forward = new THREE.Vector3();
    campus.doorCost = (door, p, retained) => {
        bootstrap.camera.getWorldDirection(forward);
        return focusCost(door.center[0] - p.x, door.center[1] - p.z, forward, retained);
    };
    campus.suppressInteract = () => game.driving?.active || play.inputLocked || interactClaim.offered || interactClaim.claimed || freePlay.carrying || !!document.querySelector('.story-prompt:not([hidden])');
    campus.ready?.then(() => freePlay.applyWorld()).catch(() => {});
    /** Gamepad while free play holds input: any button closes an info card. */
    game.storyControl = gp => {
        if (storyUi.cardOpen && (gp.confirm || gp.cancel || gp.interact)) storyUi.closeCard();
        return play.inputLocked;
    };

    // The cow race: its code, track and models load only when someone starts a race.
    let raceMode = null;
    game.race = {
        get active() {
            return !!raceMode?.active;
        },
        get racing() {
            return !!raceMode?.racing;
        },
        update: dt => raceMode?.update(dt),
        /** The controller while the race's screens are up: which screen ('select' | 'result' | 'race') took it. */
        controller: gp => raceMode?.controller(gp) || null,
        render: () => raceMode?.render(),
        state: () => raceMode?.state() || null
    };
    async function startRace() {
        if (raceMode?.active) return;
        const { createRaceMode } = await import('../race/race-mode.js');
        raceMode ||= createRaceMode({
            campusScene: bootstrap.scene, campus,
            renderCampus: () => game.inkPass ? game.inkPass.render(bootstrap.scene, bootstrap.camera) : bootstrap.renderer.render(bootstrap.scene, bootstrap.camera),
            renderer: bootstrap.renderer,
            camera: bootstrap.camera,
            keyState: game.keyboard.keyState,
            getPad: () => game.gamepad.controllerInput,
            touchInput: player.touchInput,
            avatar: player.robloxAvatar,
            rig: player.localCharacterRig,
            sfx: feel.sfx,
            onEnter: () => {
                play.lockInput('minigame');
                game.mouseLook.release();
            },
            onExit: () => {
                play.unlockInput('minigame');
                game.thirdPerson.snapBehind(player.robloxAvatar.rotation.y);
            }
        });
        raceMode.open();
    }
}
