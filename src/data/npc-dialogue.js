// Short invitations, with a specific action on the reply button.
function task(voice, line, ask, action, no) {
    return { voice, lines: [line], ask, action, no };
}
export const NPC_DIALOGUE = Object.freeze({
    'tiny-van-der-wal': task(
        1.35,
        'Straks staat hier een klas vol vragen. Ik oefen even op jou!',
        'Hoeveel van de vijf weet jij er?',
        'Stel je vragen',
        'Dan bewaar ik de moeilijkste voor straks.'
    ),
    'toos-lettinga': task(
        1.25,
        'Voor de rondleiding leg ik de oormerken in paren. Nu ligt alles door elkaar.',
        'Weet jij nog waar de tweede ligt?',
        'Zoek de paren',
        'Ik bewaar ze voor je.'
    ),
    'anna-klaver': task(
        1.2,
        'Groep B krijgt vandaag een andere mix. De voorraad ligt hier achter me.',
        'Kies jij de juiste bunkers voor groep B?',
        'Aan de slag',
        'Dan kijk ik zelf even naar het rantsoen.'
    ),
    'fokke-alma': task(
        0.93,
        'Kijk, de eerste koeien staan al klaar. Ik help ze opstappen.',
        'Houd jij de draaischijf rustig op snelheid?',
        'Neem het stuur over',
        'Dan draai ik de eerste ronde zelf.'
    ),
    'renske-de-jong': task(
        1.08,
        'Ik ontvang vandaag de bezoekers. Ze willen allemaal iets anders zien.',
        'Weet jij waar ze moeten zijn?',
        'Wijs de weg',
        'Tot straks op het erf!'
    ),
    'bert-klandermans': task(
        0.85,
        'Er klopt iets niet in de metingen van de voerbakken. Kijk eens naar de pieken.',
        'Welk meetpunt zou jij opnieuw controleren?',
        'Bekijk de metingen',
        'Ik houd de grafieken even bij de hand.'
    ),
    'martin-de-bree': task(
        0.95,
        'Een schoolklas wil alles zien. Maar de stallen draaien gewoon door.',
        'Kun jij de rondleiding inplannen?',
        'Maak de planning',
        'Dan bel ik de leerkracht straks terug.'
    ),
    'aebe-aalberts': task(
        0.8,
        'De koeien schuiven het voer steeds verder weg. Ik wil testen of Juno het bijhoudt.',
        'Stuur jij de robot langs het voerhek?',
        'Start de proefrit',
        'Ik laat Juno nog even laden.'
    )
});
export const FOREMAN_DIALOGUE = {
    voice: 0.95,
    lines: ['Met deze hendel wissel je tussen de Praktijkstal en EVA.'],
    ask: 'Zal ik de stal ombouwen?',
    no: 'We laten de stal zo staan.'
};
const cables = task(
    0.85,
    'De voerbakken sturen hun cijfers naar de verkeerde groep.',
    'Sluit jij elke bak aan op de juiste ingang?',
    'Verbind de kabels',
    'Ik nummer de kabels alvast.'
);
export function npcConversation(id, { title = '', done = false, game = null } = {}) {
    const script = game === 'data' && id === 'bert-klandermans' ? cables : NPC_DIALOGUE[id];
    if (!script) return null;
    return done ? { ...script, lines: [`De vorige keer ging “${title}” je goed af.`], ask: 'Nog een keer spelen?' } : script;
}
