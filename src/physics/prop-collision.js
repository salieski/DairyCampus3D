// Collision for props (silos, sheds, calf hutches, clamps, machines…) straight from
// their geometry, so every object blocks the same way without a hand-placed
// Collider_* box for each. The geometry goes into the Rapier world
// (physics-world.js): small meshes as triangle meshes, big ones as convex hulls.
// Calls made before the physics world exists wait for it.

const BAND = { low: -0.6, high: 2.2 }; // only geometry between ankle and head height
const HULL_ABOVE = 3000; // triangles in the band before a mesh becomes its convex hull

export function createPropCollision(physicsReady) {
    const later = fn => physicsReady.then(fn);
    return {
        /** Collision from every mesh under `object` (it must not move afterwards). */
        addObject(object, tag = 'props') {
            const exact = /^Site_(Bunker_Manure|Lagoon_Liner|Lagoon_Cover)/.test(object.name);
            later(physics => physics.meshes(object, tag, exact ? { low:.26, high:1.67 } : { ...BAND, hullAbove: HULL_ABOVE }));
        },
        /** An oriented box footprint (for things the game builds itself, like kiosks). */
        addBox(box, tag = 'props') {
            later(physics => physics.box(box, tag));
        },
        // One reusable Rapier box per machine. Update it only when parking.
        vehicle(box, tag) {
            let body, world;
            later(physics => { world = physics; body = physics.box(box, tag); });
            return {
                leave() { body.setEnabled(false); world.markChanged(); },
                park(x, y, z, yaw) {
                    body.setTranslation({x,y:y+(box.bottom+box.top)/2,z});
                    body.setRotation({x:0,y:Math.sin(yaw/2),z:0,w:Math.cos(yaw/2)});
                    body.setEnabled(true);
                    world.markChanged();
                },
                blocked(x,y,z,yaw) { return world.vehicleBlocked(body,x,y,z,yaw); }
            };
        },
        setEnabled(tag, enabled) {
            later(physics => physics.setEnabled(tag, enabled));
        }
    };
}

// Objects in the campus GLB that get generated collision. Buildings, floors and
// roofs are handled by the walkable areas; barn pens stay open so cows can be
// reached; the praktijkstal and reception have their own colliders.
// The milking hall's curved glass and steel posts are solid where its side is open.
export const AUTO_COLLIDE = /^(Campus_Silos|Campus_Building_Sheds_Campus\.001$|Campus_Interior_CalfHutches|Campus_Walls_Voeding_Post_|Campus_Walls_Melk_(CurvedGlass|WindowPosts)$)/;
// Tree trunks stay walk-through while tree collision is switched off (see README).
export const AUTO_COLLIDE_SITE = /^Site_(Clamp_|Bunker_(Walls|Manure)|Lagoon_(Dike|Liner|Cover))/;

// These are multi-part shells, rail runs and fixed equipment. Keep the
// triangles around their openings, even when the export is very detailed.
const STATIC_FACES = /^(?:Campus_Building_Sheds_Campus(?:001|\.?00[3478])?|Campus_Walls_Meet_InnerConcrete|Campus_Interior_Stal_Meet\.?0(?:09|10|11|12)|Voedingstal_Trioliet_T40_Keuken|Campus_Interior_(?:Ontvangst_Fittings|Steel|Stainless)|Campus_Building_Shed_Practical|Campus_Walls_Connector|Campus_Depth_Trims)$/;

export function collideFixedFaces(buildings, physics) {
    for (const child of buildings.children) {
        if (STATIC_FACES.test(child.name) && child.visible)
            physics.meshes(child, 'shell:' + child.name, { low:.26, high:1.67 });
    }
}
