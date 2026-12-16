// Home positions face the approach. No synthetic kiosks at the staff's feet.
export const NPC_ROLES = Object.freeze({
    'tiny-van-der-wal': { spot: [-3.92, 45.18, -0.2618], game: 'quiz', greet: 8, station: { kind: 'hatch' } },
    'toos-lettinga': { spot: [-40, 47, 1.57], game: 'memory', greet: 6 },
    'renske-de-jong': { spot: [-179, -22, 1.57], game: 'delivery' },
    'martin-de-bree': { spot: [-90.7, -16, 0], game: 'planning' },
    'anna-klaver': { spot: [-97.65, -78.6, -1.45], game: 'ration' },
    'fokke-alma': { spot: [-135.7, 17.74, -0.55], game: 'carousel' },
    'aebe-aalberts': { spot: [-14.2, -28.9, 1.3], game: 'juno', eva: { spot: [24, 5, Math.PI / 2] } },
    'bert-klandermans': {
        spot: [-10.27, 16.45, Math.PI / 2],
        game: 'measurements',
        games: ['measurements', 'data'],
        eva: { spot: [24, 22, Math.PI / 2] }
    }
});
export const CAMPUS_NPCS = Object.freeze(Object.keys(NPC_ROLES).map((id) => Object.freeze({ id })));
export function roleIn(id, variant) {
    const role = NPC_ROLES[id];
    return role?.[variant] ? { ...role, ...role[variant] } : role;
}
