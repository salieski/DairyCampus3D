const FLOOR_KINDS = [
    [/Floors_(Grass|Ground)/i, 'floor_ground'],
    [/Floors_Paving/i,         'floor_paving'],
    [/Floors_Water/i,          'floor_water'],
    [/Floors/i,                'floor_barn'],
];

const cache = new WeakMap();

export function campusKind(object) {
    if (!object) return null;
    if (cache.has(object)) return cache.get(object);
    let kind = null;
    for (let node = object; node && !kind; node = node.parent) {
        if (!node.name) continue;
        // The apron skirt runs five metres below the lawn. Its exported
        // "Floors" prefix must neither anchor walkers nor clear the grass.
        if (node.name === 'Campus_Floors_Barns_MeetRetainingConcrete') break;
        for (const [pattern, k] of FLOOR_KINDS) {
            if (pattern.test(node.name)) { kind = k; break; }
        }
    }
    cache.set(object, kind);
    return kind;
}

export const blocksCamera = name => /Roof|Walls|Building|Doors|Glass|Silos|Canopies|Voedingstal_SF_Kijkruimte|Campus_Interior_/.test(name);

export const isCollider = name => name.startsWith('Collider_');

export const isPlacement = name => name.startsWith('Place_');

export const isZone = name => name.startsWith('Zone_');

export const isInteriorGlass = materialName => /^DC_InteriorGlass/.test(materialName || '');
