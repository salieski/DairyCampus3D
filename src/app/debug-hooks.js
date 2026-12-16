import { THREE } from '../lib/three.js';
import { barnChoice } from '../config/barn-choice.js';
import { CampusNavigation } from '../navigation/campus-navigation.js';
import { DairyCampus } from '../world/dairy-campus.js';
import { staffById } from '../data/staff-characters.js';
import { dialogue } from '../ui/dialogue.js';

/**
 * Handles on the running game for the console and for browser tests:
 * window.__* objects, render_game_to_text() and advanceTime().
 */
export function installDebugHooks(game) {
    const { bootstrap, campus, player, arrival, cows, freePlay } = game;

    Object.assign(window, {
        __site: game.siteGround,
        __minigames: game.minigames,
        __intro: () => arrival.landingIntro,
        __dialogue: dialogue,
        __cows: cows,
        __feel: game.feel,
        __feed: game.feedRows,
        __play: { state: game.play, freePlay, ui: game.storyUi, world: game.storyWorld, phone: cows.details, npcs: game.campusNpcs },
        __race: game.race,
        __ink: game.inkPass,
        __campus: campus,
        __art: bootstrap.campusArt,
        __player: player,
        __controls: game.cameraControls.controls,
        __camera: bootstrap.camera,
        __renderer: bootstrap.renderer,
        __scene: bootstrap.scene,
        __game: game
    });

    window.render_game_to_text = () =>
        JSON.stringify({
            campusVariant: campus.barnVariant || barnChoice,
            campusLoaded: campus.loaded,
            mode: player.isGameMode ? 'game' : campus.root.visible ? 'campus' : 'technical',
            coordinates: 'metres: +Y up, +X courtyard, +Z lawn; barn coordinates unchanged',
            player: { x: player.avatarPos.x, y: player.avatarPos.y, z: player.avatarPos.z, grounded: player.isGrounded },
            intro: arrival.introStage,
            staff: { character: player.localStaffId, ...arrival.staffBook.state() },
            controller: { connected: !!game.gamepad.controllerInput, paused: game.gamepad.controllerPaused },
            herd: cows.state(),
            npcs: game.campusNpcs.state(),
            story: freePlay.state(),
            dialogue: dialogue.state(),
            grass: game.grassField.stats(),
            campusCows: cows.all().map(c => ({ id: c.id, barn: c.barn, x: c.x, z: c.z, activity: c.activity })),
            area:
                player.avatarPos.x > -21.9 && player.avatarPos.x < 21.9 && player.avatarPos.z > -23.2 && player.avatarPos.z < 32.7
                    ? 'active barn'
                    : 'outdoor campus',
            campusVisible: campus.root.visible,
            doors: campus.doorState ? campus.doorState() : [],
            activeBuilding: campus.barnAt ? campus.barnAt(player.avatarPos.x, player.avatarPos.z)?.name || 'outside' : 'barn',
            outfit:
                {
                    'bert-klandermans': 'light-blue Dairy Campus shirt, cowboy hat',
                    'anna-klaver': 'dark-blue Dairy Campus overall'
                }[player.localStaffId] ||
                (staffById(player.localStaffId)?.light ? 'light-blue Dairy Campus shirt' : 'navy Dairy Campus polo'),
            barn: campus.barnBounds || DairyCampus.layout.barn,
            outdoorBounds: CampusNavigation ? CampusNavigation.walkable.map(p => p.bounds) : DairyCampus.layout.walkable.slice(1)
        });

    // ?physics=1: draw the collision world (Rapier's debug lines), refreshed twice a second.
    if (new URLSearchParams(window.location.search).has('physics'))
        campus.ready?.then(() => {
            const geometry = new THREE.BufferGeometry();
            const lines = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true, opacity: 0.8 }));
            lines.name = 'Physics debug';
            lines.frustumCulled = false;
            lines.renderOrder = 999;
            bootstrap.scene.add(lines);
            const draw = () => {
                const { vertices, colors } = campus.physics.world.debugRender();
                geometry.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
                geometry.setAttribute('color', new THREE.BufferAttribute(colors, 4));
            };
            draw();
            setInterval(draw, 500);
        });

    // ?coords=1: where the player stands and what stops them (for reporting invisible walls).
    if (new URLSearchParams(window.location.search).has('coords')) {
        const box = document.createElement('div');
        box.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:10000;font:12px/1.4 ui-monospace,monospace;color:#fff;background:rgba(0,0,0,.65);padding:6px 9px;border-radius:6px;pointer-events:none;white-space:pre';
        document.body.appendChild(box);
        setInterval(() => {
            if (!campus.loaded) return;
            const { x, y, z } = player.avatarPos;
            // What is half a metre ahead, the way the player faces.
            const yaw = player.robloxAvatar.rotation.y;
            const ax = x + Math.sin(yaw) * 0.5, az = z + Math.cos(yaw) * 0.5;
            const why = campus.collisionReason(ax, y, az);
            const ahead = !why.walkable ? 'outside the walkable area (navigation data)' : why.water ? 'water' : why.collider || 'nothing';
            box.textContent = `x ${x.toFixed(2)}  z ${z.toFixed(2)}  (Blender ${x.toFixed(2)}, ${(-z).toFixed(2)})\nheight ${y.toFixed(2)}  barn ${campus.barnVariant}\nahead: ${ahead}`;
        }, 200);
    }

    /** Test hook: step the game `ms` forward; `render: false` runs the logic only (fast headless tests). */
    window.advanceTime = (ms, { render = true } = {}) => {
        const steps = Math.max(1, Math.ceil(ms / (1000 / 60)));
        for (let i = 0; i < steps; i++) game.gameLoop.animate(ms / 1000 / steps, { render: render || i === steps - 1 });
    };
}
