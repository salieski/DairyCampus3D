// Free play: where things are on the campus and what the info points say. Pure
// data plus a few lookups; free-play.js acts on it. Info-card facts come from
// INFOPUNTEN.md only.

// World (x, z) positions.
export const SPOTS = Object.freeze({
    playerStart: { x: -1.8, z: 66.4, yaw: 2.88 },
    bikeParked: { x: -0.4, z: 68.6, yaw: 2.6 },
    // Bert's data terminal in the praktijkstal.
    bert: { x: -9.65, z: 17.6, yaw: -2.4 },
    // Exos is parked outside, beside the long (flex inloop) barn behind the praktijkstal.
    exosPraktijk: { x: 11.15, z: -42.6, yaw: 0 },
    exos: { x: 30.5, z: -62, yaw: -Math.PI / 2 },
    feedKiosk: { x: -95.3, z: -71.2, yaw: 0 },
    triomaticA: { x: -93.2, z: -44, yaw: Math.PI / 2 },
    triomaticB: { x: -93.2, z: -58, yaw: Math.PI / 2 },
    // The stretched carousel (radius 8.75 m round -138.05, 7.01) fills the hall; the control
    // box stands on the free floor by the north door (-140, 19.7).
    rotaryControl: { x: -138.05, z: 16.5, yaw: Math.PI },
    lever: { x: 27.0, z: -28.5, yaw: -Math.PI / 2 },
    junoDock: { x: -3.9, z: -44, yaw: Math.PI }
});

// Juno's routes: along the praktijkstal feed fence, and the EVA round (up one alley,
// back the other). Close along the east feed fence (x 11.8), so the feed it pushes
// ends up within the cows' reach.
export const JUNO_PRACTICE_ROUTE = [[10.75, 22], [10.75, -20]];
// In EVA the two feed alleys (x -3.9 and 4.4) only connect at z ≈ -49 and z ≈ -116.
export const JUNO_EVA_ROUND = [[-3.9, -50], [-3.9, -113], [-2, -117], [2.5, -117], [4.4, -113], [4.4, -50], [2.5, -48.5], [-2, -48.5], [-3.9, -50]];
// Riding Juno in EVA: down the west feed fence and across (phase 2), back up the east fence pushing feed (phase 3).
export const JUNO_TAMING_ROUTE = [[-3.9, -44], [-3.9, -113], [-2, -117], [2.5, -117], [4.4, -113], [4.4, -50]];
export const JUNO_TAMING_SPLIT = 69 + 2 * Math.hypot(1.9, 4) + 4.5;

// Info points that are a place rather than a model: (x, z) of what to look at.
export const INFO_SPOTS = Object.freeze({
    feedFence: { x: 10.4, z: 6 },
    ric: { x: -94.3, z: -38 },
    kitchen: { x: -96.5, z: -74 },
    carousel: { x: -141.2, z: 16.9 },
    cowId: { x: -144.2, z: 15.2 },
    cluster: { x: -133.4, z: 16.6 },
    ventilation: { x: -196.2, z: -12 },
    unit: { x: -202.8, z: -15.5 },
    rubberFloor: { x: -199.1, z: -18.6 }
});

// The buildings, for the phone map and the info cards. The praktijkstal and the EVA
// stand on the same site; each exists only while its barn is the one built
// (campus.barnVariant). The praktijkstal includes the long (inloop flex) barn behind
// it: `more` boxes count as the same location.
export const LOCATIONS = Object.freeze({
    reception: { name: 'Receptie', box: [-10, 39.4, 9.3, 57.3] },
    practice: { name: 'Praktijkstal', subtitle: 'Onderzoek & praktijkonderwijs', detail: '180 koeien', box: [-21.6, -25, 21.6, 32.7], more: [[-11, -93.5, 9, -25]], variant: 'praktijkstal' },
    feeding: { name: 'Voedingsstal', subtitle: 'Voedingsonderzoek', detail: '128 koeien · 64 RIC-bakken', box: [-113.4, -92.5, -73, -23.5] },
    milking: { name: 'Melkstal', subtitle: '40-stands melkcarrousel', detail: 'circa 120–150 koeien per uur', box: [-165.2, -26.9, -129.1, 19.3] },
    milieu: { name: 'Milieu- en meetstal', subtitle: 'Zes meetunits van 15 koeien', detail: 'Ammoniak · methaan · CO₂', box: [-212, -134.1, -187.5, -2.9] },
    eva: { name: 'EVA', subtitle: 'Emissievrije CH₄-stal', detail: '', box: [-21.7, -128.7, 24, 32.3], variant: 'eva' }
});

// Info objects: the thing itself gets a subtle outline until its card has been read.
export const INFO = Object.freeze({
    juno: {
        location: 'practice',
        title: 'Juno',
        body: 'Juno rijdt langs het voerhek en schuift voer dat koeien van zich af hebben geduwd weer terug.',
        more: ['Arbeidsbesparing', 'Regelmatiger aanschuiven van voer', 'Constanter aanbod van ruwvoer', 'Meer rust bij het voerhek']
    },
    exos: { location: 'practice', title: 'Exos', body: 'Exos, de zelfrijdende grasoogstmachine van de campus, staat hier geparkeerd naast de lange stal.' },
    feedFence: { location: 'practice', title: 'Praktijkstal', body: 'Voor onderzoek en praktijkonderwijs. Capaciteit: 180 koeien.' },
    ric: {
        location: 'feeding',
        title: 'RIC-bakken',
        body: 'Koeien die met hun kop in de voerbak staan, worden automatisch geregistreerd. De bak staat op weegsensoren en de computer registreert per koe de opgenomen hoeveelheid voer, de vreettijd en de momenten waarop de koe eet.'
    },
    triomatic: {
        location: 'feeding',
        title: 'Triomatic',
        body: 'De meng-doseercontainer mengt maximaal vijf verschillende ruwvoeders uit de voerkeuken en doseert het mengsel per voerbak. In verschillende secties kunnen verschillende mengsels worden aangeboden.'
    },
    kitchen: {
        location: 'feeding',
        title: 'Voerkeuken',
        body: 'Vijf voorraadbunkers. Een beweegbare vloer brengt het blokvoer naar de snijinrichting; per voerbeurt wordt een afgewogen hoeveelheid afgesneden en via een opvoerband naar de meng-doseercontainer gebracht.'
    },
    carousel: {
        location: 'milking',
        title: 'Melkcarrousel',
        body: 'De draaimelkstal draait langzaam rond; één ronde duurt ongeveer 15 minuten, maar dit is instelbaar. De melker staat op een vaste positie, maakt de uier schoon en sluit de tepelbekers aan.'
    },
    cowId: {
        location: 'milking',
        title: 'Koeherkenning',
        body: 'De 40 koeien staan met hun uier naar buiten en worden automatisch herkend in de melkstand op het draaiplateau.'
    },
    cluster: {
        location: 'milking',
        title: 'Melkstel',
        body: 'Na een korte stimulatie begint het melken, gemiddeld zo’n zes minuten. Onder de 0,3 kg per minuut wordt het vacuüm afgesloten en het melkstel automatisch afgenomen.'
    },
    ventilation: {
        location: 'milieu',
        title: 'Ventilatie',
        body: 'Per unit kan mechanisch of natuurlijk worden geventileerd. Tijdens meetperiodes wordt de in- en uitgaande lucht bemonsterd via slangetjes op verschillende plaatsen.'
    },
    unit: {
        location: 'milieu',
        title: 'Meetunit',
        body: 'Zes afsluitbare units voor elk 15 koeien. In iedere unit worden onder andere ammoniak, methaan en CO₂ gemeten.'
    },
    rubberFloor: {
        location: 'milieu',
        title: 'Rubberrooster',
        body: 'Zachte rubberen balken met goten ertussen. De mest wordt met een schuif verwijderd, de urine loopt via de goten weg. Voor dierwelzijn, beloopbaarheid en minder ammoniakemissie.'
    }
});

export const RATION = Object.freeze({
    group: 'ONDERZOEKSGROEP B',
    bunkers: ['Graskuil', 'Maïskuil', 'Luzerne', 'Stro', 'Bierbostel'],
    target: ['Graskuil', 'Luzerne', 'Bierbostel']
});

// Where Isabel may walk at all: the campus grounds between the buildings, from the
// entrance gate to the milieu barn. The fields and the manure silos lie outside it.
// [x, z] ring, drawn over the walk map.
// The paved starting straight continues east past the old diagonal boundary.
// Keep the sign and race approach on the visitor side of the calf pens.
export const OPEN_DAY_ROUTE = Object.freeze([[28.6, 68.9], [12, 66], [-4.8, 55.3]]);
export const PLAY_AREA = Object.freeze([
    [-6, 97], [10, 97], [16, 74], [16, 92], [36, 92], [37, 74], [37, 64], [42, 45], [44, -100], [30, -138], [-60, -140], [-120, -142],
    [-218, -140], [-222, 30], [-140, 32], [-70, 60], [-30, 70], [-14, 72]
]);

// No visitors at the calves (biosecurity): the way there is closed off with barrier
// tape (the Blender object NoGo_calves). [x0, z0, x1, z1] boxes.
export const CALVES = Object.freeze({ id: 'calves', name: 'Kalverruimte', text: 'Geen bezoek bij de kalveren.', boxes: [[34, -2, 62, 64]] });

export function inRing(x, z, ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [ax, az] = ring[i], [bx, bz] = ring[j];
        if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
    }
    return inside;
}

const inBox = (x, z, [x0, z0, x1, z1]) => x >= x0 && x <= x1 && z >= z0 && z <= z1;
const inCalves = (x, z) => CALVES.boxes.some(b => inBox(x, z, b));

/**
 * Why Isabel may not step from (x0, z0) to (x1, z1), or null when she may: { id, title, text }.
 * Stepping *out* of the grounds or the calves' area is always allowed (nobody gets stuck).
 */
export function playBlock(x0, z0, x1, z1) {
    if (inRing(x0, z0, PLAY_AREA) && !inRing(x1, z1, PLAY_AREA)) return { id: 'bounds', title: 'Einde van het terrein', text: 'Verder gaat de campus niet.' };
    if (!inCalves(x0, z0) && inCalves(x1, z1)) return { id: CALVES.id, title: CALVES.name, text: CALVES.text };
    return null;
}

/** Name of the location whose footprint contains (x, z), or null. `variant` leaves out the barn that is not built. */
export function locationAt(x, z, allowed = Object.keys(LOCATIONS), variant) {
    for (const id of allowed) {
        const l = LOCATIONS[id];
        if (variant && l.variant && l.variant !== variant) continue;
        if (inBox(x, z, l.box) || l.more?.some(b => inBox(x, z, b))) return id;
    }
    return null;
}
