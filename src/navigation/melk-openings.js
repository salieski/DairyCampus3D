// The Melkstal's open bays: the gaps between the posts of the rotary hall's canopy
// on its west side, where nothing stands between floor and roof. The navigation
// data's wall strip still ran through them; a small walkable passage across the strip
// lets people walk in and out there (the east side's bays are cut in the walkable data
// itself). The side walls of the rectangular hall are solid up to the windows, so they
// stay closed. Game metres: the strip's x, and the open stretch along z.
const OPENINGS = [
    [-154.5, [[11.4, 15.7], [17.4, 21.4]]]
];
const HALF_DEPTH = 0.6; // either side of the strip's centre line: through its 0.7 m width

export const MELK_OPENINGS = OPENINGS.flatMap(([x, runs]) => runs.map(([z0, z1]) => [x - HALF_DEPTH, z0, x + HALF_DEPTH, z1]));

// The sectional door at the end of the alley, in the wall between the holding area and
// the rotary hall (authored in campus-playable.blend): a copy of the entrance door that
// rolls up into the holding area. Both sides are walkable already.
export const MELK_DOORS = [{
    id: 'melk-carrousel', barn: 'Campus_Building_Sheds_Campus_4', name: 'Melkstal · deur naar de carrousel',
    center: [-130.9, -2.63], normal: [0, 1], tangent: [1, 0], width: 3.6, height: 3.3, motion: 'lift', elevation: 0,
    family: 'vehicle', style: 'glazed', sections: 6, solidSections: 2, glassColumns: 3
}];

export function addMelkOpenings(nav) {
    const passages = MELK_OPENINGS.map(([x0, z0, x1, z1]) => ({
        outer: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]],
        holes: [],
        bounds: [x0, z0, x1, z1]
    }));
    return { ...nav, doors: [...nav.doors, ...MELK_DOORS], walkable: [...nav.walkable, ...passages] };
}
