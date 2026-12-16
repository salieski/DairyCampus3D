import { parkVehicles } from './parked-vehicles.js';
import { fieldDrain, fitBarnRoofs, fitWetland, plantApproach } from './aerial-layout.js';
import { fitHallDetails } from './hall-details.js';
import { fitBarnRoads } from '../render/barn-roads.js';
import { fitCattleRoad } from './cattle-road.js';
import { fitSkybox, skyboxNavigation } from './skybox.js';
import { RACE_FLAG } from '../race/race-track.js';
import { fitReceptionExterior } from './reception-exterior.js';
import { fitFeedFloor } from './feed-hall.js';
import { prepareLobbyFurniture } from './lobby-furniture.js';
import { fitObservationRoom, calfNursery, praktijkDetails, receptionDetails } from './route-fittings.js';
import { fitViewingDeck } from './viewing-deck.js';
import { fitBarnHardware, dressMeadow } from './barn-fittings.js';
import { fitMeetEaves } from '../render/meet-eaves.js';
import { barnFinish, finishBarnSurfaces } from '../render/barn-wear.js';
import { preparePolder } from '../render/polder.js';
import { fitVisitorHall, alignHallTable, reverseAuditorium } from './visitor-hall.js';
import { terraceLawn, dressForecourt, dressMeetApron } from './forecourt.js';
import { addSolarRoof } from './solar-roof.js';
import { barnScreen } from '../render/barn-screen.js';
import { fitHallFacade } from '../render/hall-facade.js';
import { fitMeadowTurns, bakePavingVerge, fitPondVerge } from '../render/paving-verges.js';
import { planarPavingUV } from '../render/architectural-finishes.js';
import { landscapeMaterial, outdoorSurfaceKind } from '../render/landscape-materials.js';
import { openEvaJunction } from './eva-junction.js';
import {
    barnChoice,
    BARN_NODES,
    CAMPUS_GLB,
    PRAKTIJKSTAL_GLB,
    PRAKTIJKSTAL_OMITTED
} from '../config/barn-choice.js';
import { createCampusMaterials } from '../render/campus-materials.js';
import { paintPainterly } from '../render/painterly-shader.js';
import { stylizedWaterMaterial } from '../render/stylized-water.js';
import { THREE, prepareRaycasts } from '../lib/three.js';
import { BufferGeometryUtils } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { fitAlleyDoors, alleyNavigation } from './alley-doors.js';
import { CampusNavigationByBarn } from '../navigation/campus-navigation.js';
import { doorLeafPoses, updateAutomaticDoor } from '../navigation/door-motion.js';
import { receptionPlan, createReceptionInterior } from './reception-interior.js';
import { createBarnInteriors } from './barn-interiors.js';
import { fitPraktijkJunction } from './praktijk-junction.js';
import { addManureFloor } from './manure-floor.js';
import { createColliders } from '../physics/campus-colliders.js';
import { collideFixedFaces, createPropCollision, AUTO_COLLIDE } from '../physics/prop-collision.js';
import { createPhysicsWorld, WALKER } from '../physics/physics-world.js';
import { addReceptionCollision } from '../physics/reception-collision.js';
import { addPraktijkstalCollision } from '../physics/praktijkstal-collision.js';
import { addEdgeWalls, addLevelRails, addPlanBlocks, meshOutlineEdges, ringEdges } from '../physics/campus-physics.js';
import { receptionClosedRects } from './reception-layout.js';
import { bindCampusDressing, dressingMaterial, keepsItsParts } from './campus-dressing.js';
import { TREES_ENABLED } from '../config/landscape-settings.js';
import { createOutdoorSampler, createTerrainSampler } from './terrain-sampler.js';
import { campusKind, blocksCamera, isCollider, isInteriorGlass, isPlacement, isZone } from './campus-kinds.js';
import { inputHints } from '../input/input-hints.js';

function foldPrimitives(node) {
    const parts = node.children;
    if (!node.isGroup || !parts.length || !parts.every(c => c.isMesh && !c.children.length)) return node;
    const identity = new THREE.Matrix4();
    for (const part of parts) {
        part.updateMatrix();
        if (!part.matrix.equals(identity)) return node;
    }
    const layout = g => Object.keys(g.attributes).sort().join() + (g.index ? '+index' : '');
    if (!parts.every(c => layout(c.geometry) === layout(parts[0].geometry))) return node;
    const geometry = BufferGeometryUtils.mergeBufferGeometries(parts.map(c => c.geometry), true);
    if (!geometry) return node;
    parts.forEach(c => c.geometry.dispose());
    const mesh = new THREE.Mesh(geometry, parts.map(c => c.material));
    mesh.name = node.name;
    mesh.userData = node.userData;
    mesh.position.copy(node.position);
    mesh.quaternion.copy(node.quaternion);
    mesh.scale.copy(node.scale);
    return mesh;
}

export const PlannedCampus = (() => {
    const nav = Object.fromEntries(Object.entries(CampusNavigationByBarn).map(([k, v]) => [k, skyboxNavigation(alleyNavigation(v))]));
    const receptionLayout = receptionPlan(nav.eva);
    const T = THREE;
    const evaDoorIds = new Set(nav.eva.doors.map(d => d.id));
    const praktijkDoorIds = new Set(nav.praktijkstal.doors.map(d => d.id));
    const doorVariant = id =>
        evaDoorIds.has(id) && praktijkDoorIds.has(id) ? null : evaDoorIds.has(id) ? 'eva' : 'praktijkstal';
    const data = {
        ...nav.eva,
        doors: [
            ...[...nav.eva.doors.filter(d => d.id !== 'service-court'), ...nav.praktijkstal.doors.filter(d => !evaDoorIds.has(d.id))].map(d => ({
                ...(receptionLayout.replacementDoors.find(r => r.id === d.id) ||
                    (d.id === 'reception-barn-link' ? { ...d, locked: true } : d)),
                variant: doorVariant(d.id)
            })),
            ...receptionLayout.doors
        ]
    };
    let activeVariant = null;
    const doorActive = d => !d.variant || d.variant === activeVariant;
    let receptionInterior = null;
    let barnInteriors = null;
    const colliders = createColliders();
    // The collision world (Rapier). Its WASM loads while the campus GLB downloads.
    let physics = null;
    const physicsReady = createPhysicsWorld().then(world => (physics = world));
    const autoCollision = createPropCollision(physicsReady);
    // Blender dressing (campus-dressing.js), bound once the campus GLB is in.
    let dressing = null;
    const placements = new Map();
    const zones = [];
    let praktijkDoorFrames = null;
    let evaBehaviourZones = [], praktijkBehaviourZones = [];

    const bins = new Map();
    const cellSize = 12;
    const ringBounds = ring => {
        let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
        for (const [x, z] of ring) {
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (z < z0) z0 = z;
            if (z > z1) z1 = z;
        }
        return [x0, z0, x1, z1];
    };
    const holeBounds = new WeakMap();
    function indexWalkable() {
        bins.clear();
        data.walkable.forEach(poly => {
            // Most queries are nowhere near most holes: test a hole's box before its ring.
            if (!holeBounds.has(poly)) holeBounds.set(poly, poly.holes.map(ringBounds));
            const [x0, z0, x1, z1] = poly.bounds;
            for (let x = Math.floor(x0 / cellSize); x <= Math.floor(x1 / cellSize); x++) {
                for (let z = Math.floor(z0 / cellSize); z <= Math.floor(z1 / cellSize); z++) {
                    const key = x + ',' + z;
                    if (!bins.has(key)) bins.set(key, []);
                    bins.get(key).push(poly);
                }
            }
        });
    }
    indexWalkable();


    function inRing(x, z, ring) {
        let inside = false;
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
            const a = ring[i], b = ring[j];
            const az = a[1], bz = b[1];
            if (az > z !== bz > z && x < ((b[0] - a[0]) * (z - az)) / (bz - az) + a[0]) inside = !inside;
        }
        return inside;
    }

    function allowed(x, z) {
        const candidates = bins.get(Math.floor(x / cellSize) + ',' + Math.floor(z / cellSize)) || [];
        return candidates.some(
            p =>
                x >= p.bounds[0] &&
                x <= p.bounds[2] &&
                z >= p.bounds[1] &&
                z <= p.bounds[3] &&
                inRing(x, z, p.outer) &&
                !p.holes.some((h, i) => {
                    const b = holeBounds.get(p)?.[i];
                    return (!b || (x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3])) && inRing(x, z, h);
                })
        );
    }

    // Doors open by themselves for whoever comes near and close a moment after they
    // have gone (navigation/door-motion.js updateAutomaticDoor); locked and held-open
    // doors keep their own rule, and a door marked automatic: false keeps the E prompt.
    const doorStates = (data.doors || []).map(d => ({
        ...d,
        automatic: d.automatic ?? (!d.locked && !d.holdOpen),
        progress: d.holdOpen ? 1 : 0,
        target: d.holdOpen ? 1 : 0,
        group: null,
        panels: []
    }));

    function doorCoordinates(d, x, z) {
        const dx = x - d.center[0];
        const dz = z - d.center[1];
        return { along: dx * d.tangent[0] + dz * d.tangent[1], across: dx * d.normal[0] + dz * d.normal[1] };
    }

    const levels = (data.levels || []).map(l => {
        const xs = l.outer.map(p => p[0]);
        const zs = l.outer.map(p => p[1]);
        return { ...l, bounds: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)] };
    });
    function levelSurface(l, x, z) {
        if (!l.ramp) return l.height;
        const [ax, az] = l.ramp.p0;
        const vx = l.ramp.p1[0] - ax;
        const vz = l.ramp.p1[1] - az;
        const t = Math.min(1, Math.max(0, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz)));
        return l.ramp.h0 + (l.ramp.h1 - l.ramp.h0) * t;
    }
    function levelAt(x, z, y = 0) {
        let best = null;
        for (const l of levels) {
            const b = l.bounds;
            if (x < b[0] || x > b[2] || z < b[1] || z > b[3] || !inRing(x, z, l.outer)) continue;
            const h = levelSurface(l, x, z);
            if (h < y - 2.0 || h > y + 0.55) continue;
            if (best === null || h > best) best = h;
        }
        return best;
    }

    let waterBlocked = () => false;
    const waterMemo = new Map();
    /** Out of bounds by the navigation data: off the walkable areas, or in the water (not on a raised level). */
    const outOfBounds = (x, z) => !allowed(x, z) || waterBlocked(x, z);
    /**
     * Whether someone with their feet at (x, y, z) cannot stand there. The walkable
     * areas and water are regions (a point inside a closed building is blocked even
     * though no wall touches it); everything solid is a collider in the physics world.
     * `elevated`: they are up on a raised level and may not step off it.
     * `throughDoors`: they open the unlocked doors they walk through (NPC routes).
     * `radius`: of the walker's capsule; by default a little fatter, for grid routes.
     */
    function blocked(x, y, z, elevated = false, throughDoors = false, radius = undefined) {
        if (!physics) return true;
        const level = levels.length ? levelAt(x, z, y) : null;
        if (elevated && level === null) return true;
        if (level === null && outOfBounds(x, z)) return true;
        return physics.blocked(x, y, z, { throughDoors, radius });
    }

    const materials = createCampusMaterials({
        T
    });

    function create(scene) {
        const root = new T.Group();
        root.name = 'Planned Dairy Campus';
        root.visible = false;
        scene.add(root);

        const shell = new T.Group();
        shell.name = 'Architectural buildings';
        root.add(shell);
        const context = new T.Group();
        context.name = 'Source paths, terrain and woodland';
        root.add(context);


        const buildings = new T.Group();
        const terrain = new T.Group();
        shell.add(buildings);
        context.add(terrain);

        const cameraCollidables = [];
        const groundMeshes = [];
        const interiorFloors = [];
        const evaGround = new Set();
        receptionInterior = createReceptionInterior(receptionLayout, shell);
        barnInteriors = createBarnInteriors();
        const hallLight = new T.PointLight(0xfff3df, 0.18, 30, 1);
        hallLight.position.set(-14, 6, 63);
        shell.add(hallLight);

        const groundRay = new T.Raycaster();
        const down = new T.Vector3(0, -1, 0);
        let groundCache = { x: NaN, z: NaN, y: -0.08 };
        const BARN_BOUNDS = {
            praktijkstal: { minX: -21.62, maxX: 21.62, minZ: -24.98, maxZ: 32.7, eaves: 4.2, ridge: 11.8 },
            eva: { minX: -21.9, maxX: 21.9, minZ: -23.2, maxZ: 32.7, eaves: 4.4, ridge: 13.62 }
        };
        const barnBounds = { ...BARN_BOUNDS.eva };
        const barnNodes = { eva: [], praktijkstal: [] };
        let groundTargets = groundMeshes;
        let terrainSampler = null, meetSurface = null;

        const status = document.createElement('div');
        status.id = 'campus-load-status';
        status.textContent = 'Campus laden…';
        document.body.appendChild(status);

        const api = {
            root,
            shell,
            context,
            cameraCollidables,
            barnBounds,
            receptionInterior,
            barnInteriors,
            receptionLogo: null,
            loadProgress: 0,
            loaded: false,
            blocked(x, y, z) {
                return !api.loaded || blocked(x, y, z);
            },
            /** Blocked for someone walking a route, who opens any unlocked door on the way. */
            navBlocked(x, z, y = 0) {
                return !api.loaded || blocked(x, y, z, false, true);
            },
            vehicleBoundary: outOfBounds,
            autoCollision,
            /** A landmark the game places itself (x, z centre, axis c/s, width w along it, depth d). */
            addObstacle({ x, z, c, s, w, d }) {
                // Kept 0.3 m clear of the footprint, as before: the box grows by that less the walker radius.
                autoCollision.addBox({ x, z, yaw: Math.atan2(-s, c), halfWidth: w / 2 + 0.06, halfDepth: d / 2 + 0.06, bottom: -1, top: 4.5 }, 'landmarks');
            },
            canTraverse(x0, z0, x1, z1, y = 0) {
                if (!api.loaded) return false;
                // Where Isabel may go at all: the grounds, not the calves (places.js playBlock).
                if (api.gate?.(x0, z0, x1, z1)) return false;
                const start = levels.length ? levelAt(x0, z0, y) : null;
                const elevated = start !== null && start > 0.3;
                const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.15));
                for (let i = 1; i <= steps; i++) {
                    const x = x0 + ((x1 - x0) * i) / steps, z = z0 + ((z1 - z0) * i) / steps;
                    // Moving things (the feed robots) block the player, never the cached NPC routes.
                    if (blocked(x, y, z, elevated, false, WALKER.radius) || api.movers?.(x, z, y)) return false;
                }
                return true;
            },
            levelAt(x, z, y) {
                return levelAt(x, z, y);
            },
            levels,
            outdoorHeight(x, z) {
                return terrainSampler?.at(x, z) ?? null;
            },
            groundHeight(x, z, y) {
                if (y !== undefined && levels.length) {
                    const level = levelAt(x, z, y);
                    if (level !== null) return level;
                }
                if (activeVariant === 'eva' && x > barnBounds.minX && x < barnBounds.maxX && z > barnBounds.minZ && z < barnBounds.maxZ) return 0;
                if (groundCache.x === x && groundCache.z === z) return groundCache.y;
                groundRay.set(new T.Vector3(x, 20, z), down);
                groundRay.firstHitOnly = true;
                const hit = groundRay.intersectObjects(groundTargets, false)[0];
                groundRay.firstHitOnly = false; // the interior floors below are filtered, they need every hit
                const lawnHeight = terrainSampler?.at(x, z);
                // An authored barn slab takes precedence over outdoor terrain.
                const indoor = hit && campusKind(hit.object) === 'floor_barn';
                let height = hit ? indoor ? hit.point.y : Math.max(hit.point.y, lawnHeight ?? -Infinity) : lawnHeight ?? -0.08;
                if (indoor && x < -186 && z > -135) height = Math.max(height, meetSurface?.at(x,z) ?? -Infinity);
                const floor = groundRay.intersectObjects(interiorFloors, false).find(h => h.point.y < height + 0.35 && h.face && Math.abs(h.face.normal.y) > 0.9);
                if (floor) height = Math.max(height, floor.point.y);
                groundCache = { x, z, y: height };
                return groundCache.y;
            },
            setVisible(value, showBuilding = true) {
                root.visible = value;
                shell.visible = showBuilding;
                button.style.display = value ? '' : 'none';
            },
            layout: data
        };

        let praktijkLoad = null;
        function loadPraktijkstal() {
            return (praktijkLoad ||= new Promise((resolve, reject) => {
                new T.GLTFLoader().load(
                    PRAKTIJKSTAL_GLB,
                    gltf => {
                        const node = new T.Group();
                        node.name = BARN_NODES.praktijkstal[0];
                        const place = placements.get('Place_Praktijkstal');
                        node.position.set(place.position.x, 0, place.position.z);
                        node.quaternion.copy(place.quaternion);
                        node.scale.copy(place.scale);
                        for (const child of [...gltf.scene.children])
                            if (!PRAKTIJKSTAL_OMITTED.includes(child.userData.assembly)) node.add(child);
                        node.visible = activeVariant === 'praktijkstal';
                        buildings.add(node);
                        node.traverse(mesh => {
                            if (!mesh.isMesh) return;
                            if (/^(Red \/ sliding doors|Red \/ personnel doors|Long \/ sliding door)$/.test(mesh.userData.assembly || '')) {
                                mesh.visible = false;
                                mesh.userData.runtimeDoorReplaced = true;
                                return;
                            }
                            mesh.receiveShadow = true;
                            mesh.material = Array.isArray(mesh.material) ? mesh.material.map(materials.importedMaterial) : materials.importedMaterial(mesh.material);
                            if (mesh.name.startsWith('Red__side_ventilation__')) mesh.material = barnScreen();
                            cameraCollidables.push(mesh);
                            if (/foundation|walkways|platforms|pit base/.test(mesh.userData.assembly || '')) {
                                groundMeshes.push(mesh);
                                praktijkGround.add(mesh);
                            }
                        });
                        node.updateWorldMatrix(true, true);
                        addSolarRoof(node);
                        const westLane = praktijkDetails(node);
                        westLane.traverse(m => { if (m.isMesh) cameraCollidables.push(m); });
                        const { outer, apron, rail } = fitPraktijkJunction(node, landscapeMaterial('apron'));
                        cameraCollidables.push(rail);
                        groundMeshes.push(apron);
                        praktijkGround.add(apron);
                        const rooms = buildings.getObjectByName('Dressing_Rooms_Praktijkstal');
                        const slats = addManureFloor({
                            floor: buildings.getObjectByName('BarnFloor_Praktijkstal'),
                            outer,
                            holes: rooms ? [new T.Box3().setFromObject(rooms)] : []
                        });
                        // Sample the surface Tony stands on, including the last 5 cm at the sill.
                        if (slats) {
                            slats.material = barnFinish('practice');
                            groundMeshes.push(slats);
                            praktijkGround.add(slats);
                        }
                        praktijkBehaviourZones = [];
                        node.traverse(marker => {
                            const z = marker.userData.praktijkZone;
                            if (!z) return;
                            const p = marker.getWorldPosition(new T.Vector3());
                            praktijkBehaviourZones.push({praktijk:true,kind:z.kind,x:p.x,z:p.z,w:z.w,d:z.d,
                                yaw:-z.yaw,height:p.y});
                        });
                        paintPainterly(node, T);
                        physicsReady.then(physics => addPraktijkstalCollision(physics, node, 'praktijkstal'));
                        // Its dressed rooms and roof undersides are campus objects that come and go with it.
                        const praktijkDressing = ['Dressing_Rooms_Praktijkstal', 'Praktijkstal_RoofUndersides'].map(name => buildings.getObjectByName(name));
                        barnNodes.praktijkstal = [node, praktijkDoorFrames, ...praktijkDressing].filter(Boolean);
                        resolve(barnNodes.praktijkstal);
                    },
                    undefined,
                    error => {
                        praktijkLoad = null;
                        reject(error);
                    }
                );
            }));
        }

        api.ready = new Promise((resolve, reject) => {
            new T.GLTFLoader().load(
                CAMPUS_GLB,
                gltf => {
                    const glass = m => {
                        if (isInteriorGlass(m?.name)) m.userData.interiorGlass = true;
                        return materials.importedMaterial(dressingMaterial(m));
                    };
                    for (const node of [...gltf.scene.children]) {
                        // The old minigame kiosks and their boxes retired together.
                        if (/^(Collider_)?Station_(carousel-control|ration)$/.test(node.name) || node.name === 'Door_service-court' || node.name === 'Cube' || node.name === 'Sketchfab Model' || node.name === 'Site_Ground' || node.name === 'Entrance_Gate') {
                            gltf.scene.remove(node);
                            continue;
                        }
                        if (node.name === 'RaceFlag' || node.name === 'RaceFlag_Cloth') {
                            node.position.x += RACE_FLAG.x - 3.4;
                            node.position.z += RACE_FLAG.z - 70.2;
                        }
                        // Tuck Bert's workstation against the service wall. The
                        // original box missed the chair on the aisle side.
                        if (node.name === 'Station_data') node.position.x -= 1.02;
                        if (node.name === 'Collider_Station_data') {
                            node.position.x -= .77;
                            node.scale.z += .25;
                        }
                        if (isCollider(node.name)) {
                            alignHallTable(node);
                            colliders.add(node);
                            continue;
                        }
                        if (isPlacement(node.name)) {
                            placements.set(node.name, node);
                            continue;
                        }
                        if (isZone(node.name)) {
                            zones.push(node);
                            continue;
                        }
                        if (node.name === 'Ontvangst_Hall_Furnishing' || node.name === 'Campus_Interior_Ontvangst_Fittings')
                            reverseAuditorium(node);
                        if (node.name === 'Ontvangst_Hall_Furnishing') fitVisitorHall(node, buildings, autoCollision);
                        if (node.name === 'Receptie_Interior_Furnishing') prepareLobbyFurniture(node, receptionLayout);
                        const child = keepsItsParts(node.name) ? node : foldPrimitives(node);
                        gltf.scene.remove(node);
                        (/^Campus_(Floors|Banks)_/.test(child.name) ? terrain : buildings).add(child);
                        child.traverse(mesh => {
                            if (!mesh.isMesh) return;
                            mesh.receiveShadow = true;
                            if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
                            mesh.castShadow = blocksCamera(child.name) && mesh.geometry.boundingSphere.radius < 90;
                            const siteFloor = child.name.startsWith('Campus_Floors_') ? campusKind(mesh) : null;
                            if (siteFloor === 'floor_water') mesh.material = stylizedWaterMaterial();
                            mesh.material = Array.isArray(mesh.material) ? mesh.material.map(glass) : glass(mesh.material);
                            const outdoorKind = outdoorSurfaceKind(child.name);
                            if (outdoorKind) mesh.material = landscapeMaterial(outdoorKind);
                            if (child.name === 'Campus_Thresholds_Voeding') {
                                groundMeshes.push(mesh);
                                mesh.material = landscapeMaterial('castConcrete');
                            }
                            if (child.name === 'Campus_Floors_Barns') fitFeedFloor(mesh.geometry);
                            // On the Meet apron the turf is only 15 mm below
                            // grade, less than one depth step in the aerial view.
                            if (child.name === 'Campus_Floors_Paving_MeetApron') {
                                const concrete = mesh.material;
                                mesh.material = concrete.clone();
                                mesh.material.onBeforeCompile = concrete.onBeforeCompile;
                                mesh.material.customProgramCacheKey = concrete.customProgramCacheKey;
                                mesh.material.polygonOffset = true;
                                mesh.material.polygonOffsetUnits = -2;
                            }
                            if (child.name === 'Campus_Floors_PavingReceptie') planarPavingUV(mesh);
                            if (blocksCamera(child.name))
                                cameraCollidables.push(mesh);
                            if (child.name === 'EVA_Completion' && /Floor$/.test(mesh.name)) {
                                groundMeshes.push(mesh);
                                evaGround.add(mesh);
                            }
                            if (siteFloor === 'floor_ground' || siteFloor === 'floor_paving' || siteFloor === 'floor_barn') {
                                groundMeshes.push(mesh);
                                if (child.name === 'Campus_Floors_Barns_EVA') evaGround.add(mesh);
                            }
                        });
                    }
                    fitMeetEaves(buildings);
                    fitBarnRoofs(buildings);
                    fitWetland(terrain);
                    fieldDrain(terrain, landscapeMaterial('lawn'));
                    plantApproach(buildings, autoCollision);
                    fitHallFacade(buildings.getObjectByName('Campus_Building_Main'), materials.reflectiveGlass('DC_ReflectiveGlass'));
                    fitHallDetails(buildings, landscapeMaterial('lawn'));
                    fitBarnRoads(root);
                    fitPondVerge(root.getObjectByName('Campus_Floors_Grass'), root.getObjectByName('Campus_Banks_Paving'));
                    preparePolder(root);
                    groundMeshes.push(fitMeadowTurns(terrain, landscapeMaterial('concrete')));
                    groundMeshes.push(...terraceLawn(terrain.getObjectByName('Campus_Floors_PavingReceptie'),
                        buildings, autoCollision, landscapeMaterial('lawn'), landscapeMaterial('apron')));
                    bakePavingVerge(root);
                    dressing = bindCampusDressing(buildings);
                    dressForecourt(buildings, autoCollision);
                    api.tractors = parkVehicles(buildings, autoCollision);
                    fitViewingDeck(buildings, autoCollision);
                    fitObservationRoom(buildings);
                    fitSkybox(buildings);
                    calfNursery(buildings, autoCollision);
                    receptionDetails(receptionInterior, autoCollision);
                    dressMeetApron(buildings, autoCollision);
                    fitCattleRoad(buildings, autoCollision);
                    api.dressing = dressing;
                    api.colliders = colliders;
                    // Console: why is (x, y, z) blocked? The navigation rule, or which collider.
                    api.collisionReason = (x, y, z) => ({
                        walkable: allowed(x, z), water: waterBlocked(x, z), level: levelAt(x, z, y),
                        collider: physics ? physics.tagOf(physics.obstacleAt(x, y, z)) : 'physics not loaded'
                    });
                    fitAlleyDoors(buildings, colliders);
                    fitBarnHardware(buildings, colliders);
                    dressMeadow(buildings, autoCollision);
                    const exterior = fitReceptionExterior(buildings, autoCollision);
                    cameraCollidables.push(...exterior.children);
                    finishBarnSurfaces(root);
                    // The raised walks and pen slabs are part of the interior,
                    // above the building footprint. Exclude the railings.
                    const meet = buildings.getObjectByName('Campus_Interior_Stal_Meet');
                    if (meet) meetSurface = createTerrainSampler([meet], 4, .19);
                    bindDoors();
                    root.updateMatrixWorld(true);
                    terrainSampler = createOutdoorSampler(root);
                    buildings.traverse(m => m.isMesh && /^Receptie_(Interior_Furnishing|Floors)/.test(m.name) && interiorFloors.push(m));
                    // Bounds trees for what every frame casts rays at (ground height, camera), built
                    // while loading instead of on the first frames of play.
                    prepareRaycasts([...groundMeshes, ...interiorFloors, ...cameraCollidables]);
                    const waterMeshes = [];
                    terrain.traverse(m => { if (m.isMesh && campusKind(m) === 'floor_water') waterMeshes.push(m); });
                    const waterSampler = createTerrainSampler(waterMeshes);
                    const overWater = (x, z) => {
                        const waterY = waterSampler.at(x, z);
                        if (waterY === null) return false;
                        const lawnY = terrainSampler.at(x, z);
                        if (lawnY !== null && lawnY > waterY) return false;
                        groundRay.set(new T.Vector3(x, 20, z), down);
                        const cover = groundRay.intersectObjects(groundTargets, false)[0];
                        return !cover || cover.point.y <= waterY;
                    };
                    // The ground raycast is the costliest part of every collision query and the
                    // answer never changes for a barn variant: one answer per 25 cm cell.
                    waterBlocked = (x, z) => {
                        const i = Math.round(x * 4), j = Math.round(z * 4);
                        const key = i * 65536 + j;
                        let hit = waterMemo.get(key);
                        if (hit === undefined) {
                            if (waterMemo.size > 500000) waterMemo.clear();
                            waterMemo.set(key, (hit = overWater(i / 4, j / 4)));
                        }
                        return hit;
                    };
                    barnNodes.eva = [...BARN_NODES.eva, 'Campus_DoorFrames_EVA', 'Dressing_Rooms_EVA'].map(name => root.getObjectByName(name)).filter(Boolean);
                    // EVA's middle corridor: doorways into both barns (eva-junction.js).
                    barnNodes.eva.push(openEvaJunction({ nodes: barnNodes.eva, colliders, parent: buildings }).frames);
                    praktijkDoorFrames = buildings.getObjectByName('Campus_DoorFrames_Praktijk');
                    if (praktijkDoorFrames) praktijkDoorFrames.visible = false;
                    api.receptionLogo = buildings.getObjectByName('Receptie_Logo') || null;
                    for (const child of buildings.children) {
                        if (AUTO_COLLIDE.test(child.name)) autoCollision.addObject(child, 'campus');
                        // Grass banks collide with their own shape: one box round a bent bank covered the path beside it.
                        if (/^grasswall/i.test(child.name)) autoCollision.addObject(child, 'grass-bank');
                    }
                    barnInteriors.load({ shell, buildings, zones, placements, colliders, cameraCollidables, physicsReady });
                    evaBehaviourZones = barnInteriors.interiors.find(i => i.id === 'research').behaviourZones;
                    plantWoodland([...placements].filter(([name]) => name.startsWith('Place_Tree_')).map(([, marker]) => marker));
                    placeCowStatues();
                    root.updateMatrixWorld(true);
                    paintPainterly(root, T);
                    Promise.all([physicsReady, barnChoice === 'praktijkstal' ? loadPraktijkstal() : null])
                        .then(() => {
                            buildPhysics();
                            setBarnVariant(barnChoice);
                            api.loaded = true;
                            status.remove();
                            api.loadProgress = 1;
                            resolve(api);
                        })
                        .catch(error => {
                            status.textContent = 'Campus laden mislukt. Ververs de pagina om opnieuw te proberen.';
                            console.error(error);
                            reject(error);
                        });
                },
                event => {
                    if (event.total) api.loadProgress = Math.min(0.99, event.loaded / event.total);
                },
                error => {
                    status.textContent = 'Campus laden mislukt. Ververs de pagina om opnieuw te proberen.';
                    console.error(error);
                    reject(error);
                }
            );
        });
        api.ready.catch(() => {});

        const forest = new T.Group();
        forest.name = 'Campus woodland';
        context.add(forest);
        function plantWoodland(markers) {
            if (!TREES_ENABLED) return;
            const count = markers.length;
            const dummy = new T.Object3D();
            const euler = new T.Euler();
            const trunks = new T.InstancedMesh(
                new T.CylinderGeometry(0.18, 0.35, 1, 6),
                new T.MeshStandardMaterial({ color: new T.Color(0x665343).convertSRGBToLinear(), roughness: 1 }),
                count
            );
            forest.add(trunks);
            const leaves = [0x426f59, 0x658953, 0x95ab63].map(
                color =>
                    new T.InstancedMesh(
                        new T.IcosahedronGeometry(1, 1),
                        new T.MeshStandardMaterial({ color: new T.Color(color).convertSRGBToLinear(), roughness: 1 }),
                        count
                    )
            );
            forest.add(...leaves);
            markers.forEach((marker, i) => {
                const { x, y, z } = marker.position;
                const h = marker.scale.y;
                const turn = euler.setFromQuaternion(marker.quaternion, 'YXZ').y;
                autoCollision.addBox({ x, z, halfWidth: 0.41, halfDepth: 0.41, bottom: y - 1, top: y + 4 }, 'trees');
                dummy.position.set(x, y + h * 0.3 - 0.15, z);
                dummy.scale.set(1, h * 0.6, 1);
                dummy.rotation.set(0, turn, 0);
                dummy.updateMatrix();
                trunks.setMatrixAt(i, dummy.matrix);
                leaves.forEach((mesh, j) => {
                    dummy.position.set(x + Math.sin(turn + j), y + h * (0.53 + j * 0.15) - 0.15, z + Math.cos(turn + j));
                    dummy.scale.set(h * (0.28 - j * 0.025), h * 0.3, h * (0.27 - j * 0.018));
                    dummy.updateMatrix();
                    mesh.setMatrixAt(i, dummy.matrix);
                });
            });
        }

        function placeCowStatues() {
            for (const [name, marker, glossy] of [
                ['Ontvangstruimte cow statue', 'Place_CowStatue_Hall', true],
                ['Cow on windvang', 'Place_CowStatue_Windvang', false]
            ]) {
                const place = placements.get(marker);
                new T.GLTFLoader().load('/cow-statue.glb', gltf => {
                    const cow = gltf.scene;
                    cow.name = name;
                    cow.position.copy(place.position);
                    cow.quaternion.copy(place.quaternion);
                    cow.scale.copy(place.scale);
                    if (glossy)
                        cow.traverse(n => {
                            if (n.isMesh) {
                                n.material = n.material.clone();
                                n.material.roughness = 0.35;
                            }
                        });
                    shell.add(cow);
                });
            }
        }

        const boundaries = new T.Group();
        boundaries.name = 'Restricted area bounding boxes';
        boundaries.visible = false;
        context.add(boundaries);
        data.restricted.forEach(p => {
            const [x0, z0, x1, z1] = p.bounds;
            boundaries.add(new T.Box3Helper(new T.Box3(new T.Vector3(x0, 0, z0), new T.Vector3(x1, 5, z1)), 0xf5a64a));
        });

        const button = document.createElement('button');
        button.id = 'campus-bounds-btn';
        button.textContent = 'Gebiedsgrenzen';
        button.title = 'Toon de afgesloten gebouwen en terreingrenzen';
        button.onclick = () => {
            boundaries.visible = !boundaries.visible;
            button.setAttribute('aria-pressed', String(boundaries.visible));
        };
        document.body.appendChild(button);

        function drawBoundaries() {
            boundaries.children.forEach(line => { line.geometry.dispose(); line.material.dispose(); });
            boundaries.clear();
            data.restricted.forEach(p =>
                [p.outer, ...p.holes].forEach(r => {
                    const points = r.map(([x, z]) => new T.Vector3(x, 0.12, z));
                    boundaries.add(
                        new T.LineLoop(
                            new T.BufferGeometry().setFromPoints(points),
                            new T.LineBasicMaterial({ color: 0xf5a64a })
                        )
                    );
                })
            );
        }
        drawBoundaries();

        const doorButton = document.createElement('button');
        doorButton.id = 'campus-door-action';
        doorButton.className = 'action-prompt';
        doorButton.type = 'button';
        doorButton.style.display = 'none';
        document.body.appendChild(doorButton);


        let nearestDoor = null;
        let player = null;
        let enabled = false;
        let usingController = false;

        // Door leaves are Blender objects: `Door_<id>` at the opening, its leaves
        // `DoorLeaf_<id>_NN` in order. They are posed from the navigation data every frame.
        function bindDoors() {
            for (const d of doorStates) {
                const group = buildings.getObjectByName('Door_' + d.id);
                if (!group) {
                    console.warn('Door without a Blender model:', d.id);
                    continue;
                }
                d.group = group;
                d.panels = group.children.filter(c => c.name.startsWith('DoorLeaf_')).sort((a, b) => a.name.localeCompare(b.name));
                group.traverse(o => o.isMesh && cameraCollidables.push(o));
                group.visible = doorActive(d);
            }
        }

        /**
         * Everything the campus GLB and the navigation data put into the physics world,
         * once both are in: Collider_* boxes, door leaves, rails round raised levels,
         * the reception's closed rooms, and the player's capsule. The edges of the
         * walkable areas and the water follow per barn variant (ensureEdgeWalls).
         */
        function buildPhysics() {
            colliders.attach(physics);
            collideFixedFaces(buildings, physics);
            addReceptionCollision(physics, buildings);
            // The navigation outline skips long runs of the EVA side plinths.
            // Use the fitted faces after the junction openings have been cut.
            for (const wall of barnNodes.eva) {
                if (/^Campus_Walls_(Brick|Concrete)$/.test(wall.name))
                    physics.meshes(wall, 'eva-masonry', { low: .26, high: 1.67 });
            }
            physics.setEnabled('eva-masonry', activeVariant === 'eva');
            for (const d of doorStates) {
                d.leaves = d.panels.map(panel => physics.doorLeaf(panel, d, 'doors')).filter(Boolean);
                d.posedAt = d.progress;
            }
            addLevelRails(physics, levels, { surface: levelSurface, levelAt, openGround: (x, z) => !outOfBounds(x, z) }, 'rails');
            addPlanBlocks(physics, receptionLayout, receptionClosedRects(receptionLayout.width, receptionLayout.depth), {}, 'reception');
            api.walker = physics.createWalker();
            api.physics = physics;
        }
        const edgeWallsBuilt = new Set();
        /** Walls where the walkable areas or the water end, for the barn variant now set up. */
        function ensureEdgeWalls(variant) {
            if (edgeWallsBuilt.has(variant)) return;
            edgeWallsBuilt.add(variant);
            const water = [];
            terrain.traverse(m => { if (m.isMesh && campusKind(m) === 'floor_water') water.push(m); });
            const edges = [...ringEdges(data.walkable.flatMap(p => [p.outer, ...p.holes])), ...meshOutlineEdges(water)];
            // On a raised level's footprint the level's own rails decide.
            const onLevel = (x, z) => levels.some(l => x >= l.bounds[0] && x <= l.bounds[2] && z >= l.bounds[1] && z <= l.bounds[3] && inRing(x, z, l.outer));
            addEdgeWalls(physics, edges, (x, z) => !onLevel(x, z) && outOfBounds(x, z), 'edges:' + variant);
        }

        const praktijkGround = new Set();
        const variantListeners = new Set();
        api.onBarnVariant = fn => variantListeners.add(fn);
        function setBarnVariant(variant) {
            const changed = activeVariant !== null && activeVariant !== variant;
            activeVariant = variant;
            for (const v of ['eva', 'praktijkstal']) for (const node of barnNodes[v]) node.visible = v === variant;
            barnInteriors.setBarnEnabled('research', variant === 'eva');
            // What belongs to one barn: its rooms' collision, its floor finish and (praktijkstal) Bert's desk.
            colliders.setEnabled('Collider_Rooms_EVA', variant === 'eva');
            colliders.setEnabled('Collider_Rooms_praktijkstal', variant === 'praktijkstal');
            colliders.setEnabled('Collider_Station_data', variant === 'praktijkstal');
            for (const [name, v] of [['BarnFloor_EVA', 'eva'], ['BarnFloor_Praktijkstal', 'praktijkstal'], ['Station_data', 'praktijkstal']]) {
                const o = buildings.getObjectByName(name);
                if (o) o.visible = variant === v;
            }
            barnInteriors.interiors.find(i => i.id === 'research').behaviourZones =
                variant === 'eva' ? evaBehaviourZones : praktijkBehaviourZones;
            data.walkable = nav[variant].walkable;
            data.barns = nav[variant].barns;
            data.restricted = nav[variant].restricted;
            indexWalkable();
            drawBoundaries();
            Object.assign(barnBounds, BARN_BOUNDS[variant]);
            for (const d of doorStates) {
                const on = doorActive(d);
                if (d.group) d.group.visible = on;
                for (const leaf of d.leaves || []) leaf.setEnabled(on);
                if (!on) d.progress = d.target = d.holdOpen ? 1 : 0;
            }
            groundTargets = groundMeshes.filter(m => campusKind(m) !== 'floor_ground' && (variant === 'praktijkstal' ? !evaGround.has(m) : !praktijkGround.has(m)));
            groundCache = { x: NaN, z: NaN, y: -0.08 };
            waterMemo.clear();
            if (physics) {
                ensureEdgeWalls(variant);
                for (const v of ['eva', 'praktijkstal']) physics.setEnabled('edges:' + v, v === variant);
                physics.setEnabled('praktijkstal', variant === 'praktijkstal');
                physics.setEnabled('eva-masonry', variant === 'eva');
            }
            if (changed) variantListeners.forEach(fn => fn(variant));
        }
        setBarnVariant(barnChoice);
        api.placement = name => placements.get(name) || null;
        api.setBarnVariant = setBarnVariant;
        Object.defineProperty(api, 'barnVariant', { get: () => activeVariant });
        api.ensureBarnVariant = variant =>
            variant === 'praktijkstal' ? loadPraktijkstal() : api.ready.then(() => barnNodes.eva);
        api.barnVariantNodes = variant => barnNodes[variant];
        api.showBarnVariant = (variant, visible) => {
            for (const node of barnNodes[variant]) node.visible = visible;
            if (variant === 'eva') {
                barnInteriors.setBarnEnabled('research', visible);
            }
        };

        function occupied(d, positions) {
            return positions.some(p => {
                const q = doorCoordinates(d, p.x, p.z);
                const sweep = d.motion === 'hinged' ? d.width / (d.doubleLeaf || d.width > 1.8 ? 2 : 1) + 0.35 : 0.8;
                return (
                    Math.abs(q.along) < d.width / 2 + 0.45 &&
                    q.across * (d.swing || 1) > -sweep &&
                    q.across * (d.swing || 1) < 0.8 &&
                    (p.y || 0) - (d.elevation || 0) < d.height &&
                    (p.y || 0) - (d.elevation || 0) > -1.5
                );
            });
        }

        api.toggleDoor = id => {
            const d = doorStates.find(d => d.id === id);
            if (
                !d ||
                !doorActive(d) ||
                d.locked ||
                d.automatic ||
                d.holdOpen ||
                !player ||
                !enabled ||
                Math.hypot(player.x - d.center[0], player.z - d.center[1]) > 4.5 ||
                Math.abs((player.y || 0) - (d.elevation || 0)) > 1.6
            )
                return false;
            if (d.target > 0 && occupied(d, [player])) return false;
            if (d.target === 0 && d.progress === 0 && d.motion === 'hinged')
                d.swing = doorCoordinates(d, player.x, player.z).across >= 0 ? 1 : -1;
            d.target = d.target ? 0 : 1;
            return true;
        };
        /** Story: open a door by id (for someone walking through it), whatever its lock. */
        api.openDoor = id => {
            const d = doorStates.find(d => d.id === id);
            if (!d || !doorActive(d)) return false;
            if (d.target === 0 && d.progress === 0 && d.motion === 'hinged') d.swing = 1;
            d.target = 1;
            // An automatic door would close again at once with nobody near it yet.
            if (d.automatic) d.presenceHold = Math.max(d.presenceHold || 0, 3);
            return true;
        };
        /** Opens the closed, unlocked doors within `radius` of (x, z) (someone is walking through). */
        api.openDoorsNear = (x, z, radius = 2.6) => {
            for (const d of doorStates) {
                if (!doorActive(d) || d.locked) continue;
                if (Math.hypot(x - d.center[0], z - d.center[1]) > radius) continue;
                // An automatic door stays open while they keep walking through it.
                if (d.automatic) d.presenceHold = Math.max(d.presenceHold || 0, 1.2);
                if (d.target === 1) continue;
                if (d.progress === 0 && d.motion === 'hinged') d.swing = doorCoordinates(d, x, z).across >= 0 ? 1 : -1;
                d.target = 1;
            }
        };
        api.interact = () => {
            if (api.suppressInteract?.()) return false;
            return nearestDoor ? api.toggleDoor(nearestDoor.id) : false;
        };
        doorButton.onclick = () => api.interact();
        api.setController = value => {
            usingController = value;
        };
        window.addEventListener('keydown', event => {
            if (
                event.code !== 'KeyE' ||
                event.repeat ||
                !enabled ||
                api.suppressInteract?.() ||
                !nearestDoor ||
                document.querySelector('.staff-book.open') ||
                event.defaultPrevented ||
                /INPUT|TEXTAREA|SELECT/.test(event.target.tagName)
            )
                return;
            event.preventDefault();
            api.interact();
        });

        api.update = (dt, position, inGame, others = []) => {
            barnInteriors?.update(dt);
            dressing?.update(dt);
            player = position;
            enabled = inGame && api.loaded;
            const prior = nearestDoor;
            nearestDoor = null;
            let nearest = Infinity;
            doorStates.forEach(d => {
                if (!doorActive(d)) return;
                if (d.automatic) {
                    const people = enabled ? [position, ...others] : [];
                    const wasClosed = d.target === 0 && d.progress === 0;
                    updateAutomaticDoor(d, dt, people);
                    // A hinged door swings away from whoever it opens for.
                    if (wasClosed && d.target === 1 && d.motion === 'hinged' && people.length) {
                        const near = people.reduce((a, b) => (Math.hypot(a.x - d.center[0], a.z - d.center[1]) <= Math.hypot(b.x - d.center[0], b.z - d.center[1]) ? a : b));
                        d.swing = doorCoordinates(d, near.x, near.z).across >= 0 ? 1 : -1;
                    }
                }
                if (d.holdOpen) d.target = 1;
                if (d.locked) {
                    d.target = 0;
                    d.progress = 0;
                }
                if (d.target === 0 && d.progress > 0 && occupied(d, [position, ...others])) d.target = 1;
                d.progress = T.MathUtils.clamp(
                    d.progress +
                        Math.sign(d.target - d.progress) * Math.min(Math.abs(d.target - d.progress), dt * 1.35),
                    0,
                    1
                );
                if (d.group) {
                    doorLeafPoses(d, d.progress).forEach((pose, i) => {
                        const panel = d.panels[i];
                        if (!panel) return;
                        panel.position.set(pose.x, pose.y, pose.z);
                        panel.rotation.set(pose.rx, pose.ry, 0);
                    });
                    d.group.updateMatrixWorld(true);
                    if (d.leaves && d.progress !== d.posedAt) {
                        d.posedAt = d.progress;
                        for (const leaf of d.leaves) leaf.follow();
                    }
                }
                const distance = Math.hypot(position.x - d.center[0], position.z - d.center[1]);
                if (
                    !d.locked &&
                    !d.automatic &&
                    !d.holdOpen &&
                    distance < 3 &&
                    Math.abs((position.y || 0) - (d.elevation || 0)) <= 1.6
                ) {
                    const cost = api.doorCost?.(d, position, d === prior) ?? distance;
                    if (cost < nearest) {
                        nearest = cost;
                        nearestDoor = d;
                    }
                }
            });
            doorButton.style.display = enabled && !api.suppressInteract?.() && nearestDoor ? 'inline-flex' : 'none';
            const html = nearestDoor ? inputHints.prompt('interact', nearestDoor.target ? 'Deur sluiten' : 'Deur openen') : '';
            if (html !== doorButton.dataset.html) {
                doorButton.dataset.html = html;
                doorButton.innerHTML = html;
            }
        };
        api.doorState = () =>
            doorStates.filter(doorActive).map(d => ({
                id: d.id,
                name: d.name,
                motion: d.motion,
                locked: !!d.locked,
                automatic: !!d.automatic,
                holdOpen: !!d.holdOpen,
                x: d.center[0],
                z: d.center[1],
                open: d.progress > 0.98,
                moving: Math.abs(d.progress - d.target) > 0.01,
                target: d.target ? 'open' : 'closed'
            }));
        api.barnAt = (x, z) => (data.barns || []).find(b => inRing(x, z, b.footprint.outer));
        api.boundaries = boundaries;
        return api;
    }

    return { create, blocked, allowed };
})();
