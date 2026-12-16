import { barnDoorSpec } from '../navigation/barn-door-spec.js';

export const barnChoice = 'praktijkstal';
export const isPraktijkstal = barnChoice === 'praktijkstal';

export const BARN_NODES = {
    eva: [
        'Campus_Floors_Barns_EVA',
        'EVA_Completion',
        'Campus_Banks_Barns_EVA',
        'Campus_Door_Springs',
        'Campus_Doors_Industrial',
        'Campus_Glass',
        'Campus_Gutters',
        'Campus_Misc',
        'Campus_Mullions',
        'Campus_Railings_Stairs',
        'Campus_Roofs',
        'Campus_Walls_Brick',
        'Campus_Walls_Concrete',
        'Campus_Walls_Panels',
        'Campus_Walls_Sandwich',
        'Campus_Walls_Wood'
    ],
    praktijkstal: ['Praktijkstal_existing_replacement']
};
export const CAMPUS_GLB = '/campus-playable.glb?v=92';
export const PRAKTIJKSTAL_GLB = '/praktijkstal.glb?v=17';
export const PRAKTIJKSTAL_OMITTED = ['Red / external feed bins', 'Red / bin legs', 'Long / junction end gates', 'Red / interbarn return rails',
    // Legacy curtain hanging across the junction and duplicate service frontage fittings.
    'Long / ventilation curtains', 'Red / room label', 'Red / room door labels', 'Red / photo tank envelopes',
    'Red / door glazing', 'Red / door lower panels'];
const NEVER_BUILT = [[14, 34, 21.2, 40.3]];
const EVA_ONLY = [
    [-23.2, -132.1, 24.6, -29.4],
    [18.9, -44.3, 26.5, 6.4],
    [11, 10.1, 22.6, 33.1],
    [7, 32.2, 7.7, 33.1],
    [-23.2, -26.5, -9.2, 33.1],
    [-26.5, -111.1, -22.7, -101.3]
];
const ringBounds = ring => ring.reduce(([x0, z0, x1, z1], [x, z]) =>
    [Math.min(x0, x), Math.min(z0, z), Math.max(x1, x), Math.max(z1, z)], [Infinity, Infinity, -Infinity, -Infinity]);
const within = regions => ring => {
    const [x0, z0, x1, z1] = ringBounds(ring);
    return regions.some(([a0, b0, a1, b1]) => x0 >= a0 && z0 >= b0 && x1 <= a1 && z1 <= b1);
};
function withoutObstacles(nav, regions) {
    const gone = within(regions);
    return {...nav,
        walkable: nav.walkable.map(p => ({...p, holes: p.holes.filter(h => !gone(h))})),
        restricted: nav.restricted.filter(r => !gone(r.outer))};
}

export const withoutNeverBuilt = nav => withoutObstacles(nav, NEVER_BUILT);

export function navigationForBarn(base, choice = barnChoice) {
    if (choice !== 'praktijkstal') return base;
    base = withoutObstacles(base, EVA_ONLY);
    // The long (inloop flex) barn ends at -77.58: shortened by its two end bays (in praktijkstal.blend).
    const footprint = {
        outer: [[-21.62,32.7],[21.62,32.7],[21.62,-24.98],[9.3,-24.98],[9.3,-77.58],[-9.3,-77.58],[-9.3,-24.98],[-21.62,-24.98],[-21.62,32.7]],
        holes: [], bounds: [-21.62,-77.58,21.62,32.7]
    };
    return {...base, variant: choice,
        barns: base.barns.map(b => b.id === 'research' ? {...b,name:'Huidige praktijkstal',footprint} : b),
        doors: [...base.doors.filter(d => d.barn !== 'research'),
            ...[
                ['red-front-east',9.62,32.88,1,4.2,3.8,1],
                ['red-front-west',-9.58,32.88,1,4.2,3.8,1],
                ['red-rear-east',9.32,-25.16,-1,4.2,3.8,-1],
                ['red-rear-west',-9.28,-25.16,-1,4.2,3.8,1],
                ['long-end',0,-77.81,-1,3.04,3.5,1]
            ].map(([id,x,z,normal,width,height,slideDirection]) => ({id:'praktijk-'+id,barn:'research',
                name:id==='long-end'?'Lange stal · schuifdeur':'Praktijkstal · sectionaaldeur',
                center:[x,z],normal:[0,normal],tangent:[1,0],width,height,style:'store',motion:id==='long-end'?'sliding':'lift',singleLeaf:true,slideDirection})).map(barnDoorSpec),
            ...[
                ['front',.32,32.7,1],
                ['rear',.32,-24.98,-1]
            ].map(([id,x,z,nz]) => barnDoorSpec({id:'praktijk-personnel-'+id,barn:'research',
                name:'Praktijkstal · personeelsdeur',center:[x,z],normal:[0,nz],tangent:[nz,0],
                width:1.6,height:2.4,motion:'hinged',locked:true}))],
        walkable: [...base.walkable, {...footprint, outer:[[-22,33],[22,33],[22,-132],[-22,-132],[-22,33]],bounds:[-22,-132,22,33]}]
    };
}
