const rows = [
    ['aebe-aalberts', 'Aebe Aalberts', 'Manager', 'silver', 'short', 0, 0, 1],
    ['fokke-alma', 'Fokke Alma', 'Veeverzorger', 'brown', 'part'],
    ['edwin-bakker', 'Edwin Bakker', 'Biotechnicus · Stalhoofd Milieustal', 'ash', 'short', 0, 1],
    ['jan-theunis-van-berkum', 'Jan Theunis van Berkum', 'Klauwbekapper', 'silver', 'short'],
    ['hidde-boersma', 'Hidde Boersma', 'Veeverzorger', 'blond', 'part'],
    ['rick-de-boer', 'Rick de Boer', 'Biotechnicus · Plv. Stalhoofd Melkstal', 'brown', 'curly'],
    ['celyza-wissel', 'Celyza Wissel', 'Biotechnicus', 'sand', 'tied', 0, 0, 0, 1],
    ['jan-boonstra', 'Jan Boonstra', 'Veeverzorger', 'silver', 'receding', 1],
    ['martin-de-bree', 'Martin de Bree', 'Directeur · CEO', 'ash', 'short', 1, 0, 1],
    ['oebele-twijnstra', 'Oebele Twijnstra', 'Melker · Veeverzorger', 'silver', 'curly'],
    ['jacob-van-emst', 'Jacob van Emst', 'Biotechnicus · Stalhoofd Melkstal', 'silver', 'short', 1],
    ['tiny-van-der-wal', 'Tiny van der Wal', 'Receptioniste', 'brown', 'long', 1, 0, 1, 1],
    ['nammen-wijnia', 'Nammen Wijnia', 'Veeverzorger · Plv. Stalhoofd Milieustal', 'ash', 'receding'],
    ['paul-huisman', 'Paul Huisman', 'Biotechnicus · Assistent Bedrijfsleider', 'ash', 'part'],
    ['hans-hylkema', 'Hans Hylkema', 'Biotechnicus · Plv. Stalhoofd Voedingstal', 'silver', 'short'],
    ['erwin-janse', 'Erwin Janse', 'Veeverzorger', 'silver', 'bald', 1],
    ['renske-de-jong', 'Renske de Jong', 'Facilitair medewerker', 'sand', 'long', 1, 0, 0, 1],
    ['fedde-de-jong', 'Fedde de Jong', 'Onderzoekcoördinator', 'brown', 'receding', 0, 0, 1],
    ['hester-kamstra-brouwer', 'Hester Kamstra-Brouwer', 'Onderzoekcoördinator', 'brown', 'long', 0, 0, 1, 1],
    ['levi-kingma', 'Levi Kingma', 'ABG Software developer', 'dark', 'part', 1, 1, 1],
    ['bert-klandermans', 'Bert Klandermans', 'Datamanager', 'ash', 'receding', 1, 1, 1],
    ['anna-klaver', 'Anna Klaver', 'Biotechnicus · Stalhoofd Voedingstal', 'blond', 'long', 0, 0, 0, 1],
    ['laura-lenes', 'Laura Lenes', 'Facilitair medewerkster', 'blond', 'tied', 0, 0, 0, 1],
    ['rients-jan-lenes', 'Rients-Jan Lenes', 'Veeverzorger', 'brown', 'part'],
    ['toos-lettinga', 'Toos Lettinga', 'Receptioniste', 'blond', 'bob', 0, 0, 1, 1],
    ['menno-nieuwhof', 'Menno Nieuwhof', 'Biotechnicus', 'silver', 'upright'],
    ['stein-van-reede', 'Stein van Reede', 'Biotechnicus', 'dark', 'short', 0, 1, 0, 0, '#bb8965'],
    ['milja-roosjen', 'Milja Roosjen', 'Communicatieadviseur', 'sand', 'bob', 0, 0, 1, 1],
    ['template-male', 'New employee', 'Customize your look', 'brown', 'short'],
    ['template-female', 'New employee', 'Customize your look', 'brown', 'short', 0, 0, 0, 1]
];
export const STAFF = Object.freeze(
    rows.map(([id, name, role, hair, style, glasses = 0, beard = 0, light = 0, female = 0, skin = '#ddb69a']) =>
        Object.freeze({
            id,
            name,
            role,
            hair,
            style,
            glasses: !!glasses,
            beard: !!beard,
            light: !!light,
            female: !!female,
            skin
        })
    )
);
/** The default player character: Tony, the new intern (PLAYABLE below lists the others). */
export const HERO = Object.freeze({ id: 'tony', name: 'Tony', role: 'Stagiair', female: false });
export const staffById = id => (id === HERO.id ? HERO : STAFF.find(p => p.id === id));

export const likeness = [
    [1.08, 1.02, 1.1, 0.94, 1.12, 0.85],
    [0.91, 1.02, 0.9, 0.93, 0.94, 1.1],
    [1.01, 1.06, 1.06, 1.1, 1.08, 0.7],
    [1.1, 0.98, 1.08, 1.02, 1.09, 0.45],
    [0.94, 0.98, 0.95, 0.94, 0.94, 1.15],
    [1.0, 0.98, 0.93, 0.95, 0.98, 1.05],
    [0.91, 1.01, 0.84, 0.87, 0.88, 1.1],
    [1.04, 1.04, 1.03, 1.08, 1.03, 1.05],
    [1.0, 1.04, 0.96, 1.0, 1.05, 0.95],
    [1.01, 1.0, 0.98, 0.94, 1.02, 1.15],
    [0.95, 1.07, 0.95, 1.06, 0.96, 1.15],
    [1.02, 1.03, 0.87, 0.92, 0.95, 1.15],
    [1.04, 1.02, 1.04, 0.98, 1.06, 1.1],
    [1.09, 1.02, 1.08, 1.02, 1.12, 0.8],
    [1.08, 1.0, 1.05, 1.02, 1.08, 0.65],
    [1.05, 1.02, 1.05, 0.97, 1.02, 1.0],
    [0.99, 0.97, 0.86, 0.89, 0.91, 1.15],
    [0.96, 1.07, 0.99, 1.04, 1.02, 1.05],
    [0.94, 1.06, 0.84, 0.93, 0.92, 1.05],
    [0.9, 1.1, 0.91, 1.05, 0.92, 0.65],
    [1.06, 1.04, 1.07, 1.02, 1.1, 1.0],
    [0.94, 1.02, 0.86, 0.91, 0.91, 1.15],
    [0.98, 0.99, 0.87, 0.88, 0.91, 1.0],
    [0.99, 1.01, 0.99, 1.01, 1.02, 1.1],
    [1.03, 0.97, 0.87, 0.88, 0.97, 1.2],
    [1.1, 0.96, 1.11, 1.06, 1.12, 0.95],
    [0.96, 1.0, 0.98, 1.05, 1.0, 1.1],
    [0.99, 1.04, 0.91, 1.03, 0.94, 0.55],
    [1, 1, 1, 1, 1, 1],
    [1, 1, 1, 1, 1, 1]
];

export const MODELS = {
    'martin-de-bree': '/martin-game.glb?v=5',
    'aebe-aalberts': '/aebe-game.glb?v=12',
    'bert-klandermans': '/bert-game.glb?v=5',
    'anna-klaver': '/staff-anna-klaver.glb?v=4',
    'tiny-van-der-wal': '/tiny-game.glb?v=2',
    'toos-lettinga': '/toos-game.glb?v=2',
    'renske-de-jong': '/renske-game.glb?v=2',
    'fokke-alma': '/fokke-game.glb?v=1',
    tony: '/faton-game.glb?v=5'
};
export const SELECTABLE_STAFF = Object.freeze(STAFF.filter(p => MODELS[p.id]));
export const isSelectableStaff = id => SELECTABLE_STAFF.some(p => p.id === id);

/**
 * The characters you can play. To offer someone else, add their id here; they
 * need a game model in MODELS with the shared skeleton (thigh.L, upper_arm.L, …)
 * to ride the bike.
 */
export const PLAYABLE = Object.freeze(['tony', 'renske-de-jong', 'fokke-alma'].map(staffById).filter(p => p && MODELS[p.id]));

export const PLAYER_TEMPLATES = Object.freeze(STAFF.filter(p => p.id.startsWith('template-')));
