// The same decisions drive the paper slips, keyboard and controller.
export const tours = [
    {
        stops: ['Melkstal', 'Voerkeuken', 'Lab', 'Lunch'],
        clues: ['We starten bij het melken.', 'Het lab komt direct na het voeren.', 'De lunch sluit de ochtend af.']
    },
    {
        stops: ['Lab', 'Melkstal', 'Lunch', 'Voerkeuken'],
        clues: ['Eerst gaan we naar het lab.', 'Na de lunch gaan we direct voeren.', 'De melkstal moet vóór de lunch.']
    },
    {
        stops: ['Voerkeuken', 'Lab', 'Lunch', 'Melkstal'],
        clues: [
            'Om 12 uur staat de lunch klaar.',
            'Vanuit de voerkeuken lopen we meteen naar het lab.',
            'We eindigen bij de koeien in de melkstal.'
        ]
    }
];

export function samples(round, random = Math.random) {
    const bad = Math.floor(random() * 6);
    const base = 22 + Math.floor(random() * 20);
    const offset = [21, -18, random() < 0.5 ? -13 : 13][round - 1];
    const values = Array.from({ length: 6 }, (_, i) => base + Math.floor(random() * 7) + (i === bad ? offset : 0));
    return { values, bad, low: offset < 0 };
}

function choices(sheet, activate) {
    let index = 0;
    const buttons = () => [...sheet.querySelectorAll('button:not(:disabled)')];
    const select = (i) => {
        const list = buttons();
        index = (i + list.length) % list.length;
        list.forEach((b, j) => b.classList.toggle('picked', j === index));
    };
    sheet.onclick = (e) => {
        const button = e.target.closest('button');
        if (button && !button.disabled) activate(button.value);
    };
    select(0);
    return {
        update(dt, input) {
            if (input.left || input.up) select(index - 1);
            if (input.right || input.down) select(index + 1);
            if (input.confirm) buttons()[index]?.click();
        },
        reset: () => select(0),
        destroy() {
            sheet.onclick = null;
        }
    };
}

export const planningGame = {
    id: 'planning',
    title: 'De open dag',
    paper: true,
    intro: 'Zet de vier bezoeken in de juiste volgorde.',
    create({ sheet, setStatus, finish, easy }) {
        const tour = tours[Math.floor(Math.random() * tours.length)];
        const order = [...tour.stops].sort();
        const selected = [];
        let attempts = 0;
        function render(note) {
            sheet.innerHTML = `<section class="day-plan"><h3>Rondleiding · klas 6B</h3>
                <ul>${tour.clues.map((c) => `<li>${c}</li>`).join('')}</ul>
                <div class="slots">${tour.stops.map((_, i) => `<span><small>${i + 10}.00</small>${selected[i] || '—'}</span>`).join('')}</div>
                <div class="slips">${order
                    .filter((s) => !selected.includes(s))
                    .map((s) => `<button value="${s}">${s}</button>`)
                    .join('')}
                ${selected.length ? '<button value="undo">↶ Terug</button>' : ''}
                ${selected.length === 4 ? '<button value="send">Controleer</button>' : ''}</div></section>`;
            setStatus(note || 'Kies de bezoeken op volgorde. Begin om 10.00 uur.');
        }
        render();
        const controls = choices(sheet, (value) => {
            let note;
            if (value === 'undo') selected.pop();
            else if (value === 'send') {
                const miss = selected.findIndex((s, i) => s !== tour.stops[i]);
                if (miss < 0)
                    return finish(true, `Martin · De route klopt! De klas begint om tien uur bij de ${selected[0].toLowerCase()}.`);
                attempts++;
                if (attempts === 3 && !easy) return finish(false, 'De klas komt zo. Probeer het nog eens met de aanwijzingen van Martin.');
                selected.splice(miss);
                note = `Vanaf ${10 + miss}.00 klopt het nog niet. ${easy ? 'Kies ' + tour.stops[miss] + '.' : 'De juiste bezoeken blijven staan.'}`;
            } else selected.push(value);
            render(note);
            controls.reset();
        });
        return controls;
    }
};

export const measurementsGame = {
    id: 'measurements',
    title: 'De vreemde piek',
    paper: true,
    intro: 'Welke van de zes voerbakken geeft een afwijkende meting door?',
    create({ sheet, setStatus, finish, easy }) {
        let round = 1,
            errors = 0,
            row;
        function render() {
            row = samples(round);
            sheet.innerHTML = `<section class="sample-log"><h3>Voeropname <small>Reeks ${round} / 3</small></h3>
                <p>Groep ${'ABC'[round - 1]} · kilogram per bak</p>
                <div class="samples">${row.values.map((n, i) => `<button value="${i}"><strong>${n}</strong><i style="height:${n * 1.14}%"></i>RIC ${i + 1}</button>`).join('')}</div></section>`;
            setStatus(
                [
                    'Kies de bak die veel meer registreert dan de rest.',
                    'Eén bak registreert veel te weinig. Welke?',
                    'Welke bak wijkt het meest af van de groep?'
                ][round - 1]
            );
        }
        render();
        const controls = choices(sheet, (value) => {
            if (Number(value) !== row.bad) {
                if (++errors === 3 && !easy)
                    return finish(false, 'Drie controles van de verkeerde bak. Vergelijk de hoogtes van de balken.');
                setStatus(
                    row.low ? 'Die bak past bij de groep. Zoek de laagste balk.' : 'Die bak past bij de groep. Zoek de hoogste balk.'
                );
                sheet.querySelector(`button[value="${value}"]`).disabled = true;
            } else {
                if (++round > 3)
                    return finish(
                        true,
                        `Bert · Alle drie de pieken gevonden. ${errors ? 'Ik laat de bakken opnieuw meten.' : 'In één keer goed!'}`
                    );
                render();
            }
            controls.reset();
        });
        return controls;
    }
};

// Keep the saved progress key from the former open-day errand.
export const visitorGame = {
    id: 'delivery',
    title: 'Wijs de weg',
    intro: 'Kies voor elke bezoeker de juiste plek.',
    paper: true,
    create({ sheet, setStatus, finish, easy }) {
        const visits = [
            ['Melkstal', 'Ik wil zien hoe de koeien op de draaischijf worden gemolken.', 'Daar werkt Fokke met de melkcarrousel.'],
            ['Voerkeuken', 'Ik wil weten hoe Anna het rantsoen voor de koeien mengt.', 'Zoek de plek waar het voer wordt klaargemaakt.'],
            ['Receptie', 'Ik ben hier voor het eerst en wil mijn klas aanmelden.', 'Tiny ontvangt de groepen bij de balie.'],
            ['Meetstal', 'Ik wil zien hoe er per koe wordt gemeten hoeveel ze eet.', 'Kijk naar de naam van de stal waar we meten.']
        ];
        const destinations = visits.map(v => v[0]);
        for (let i = visits.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [visits[i], visits[j]] = [visits[j], visits[i]];
        }
        let round = 0;
        function render() {
            const [, question, hint] = visits[round];
            sheet.innerHTML = `<section class="day-plan"><h3>Bezoeker ${round + 1} van 3</h3>
                <p>“${question}”</p><div class="slips">${destinations.map(place =>
                    `<button value="${place}">${place}</button>`).join('')}</div></section>`;
            setStatus(easy ? hint : 'Waar stuur je deze bezoeker naartoe?');
        }
        render();
        const controls = choices(sheet, place => {
            if (round >= 3) return;
            const [answer, ,hint] = visits[round];
            if (place !== answer) {
                sheet.querySelector(`button[value="${place}"]`).disabled = true;
                setStatus(hint);
            } else if (++round === 3) {
                return finish(true, 'Renske · Bedankt! Alle drie de bezoekers weten waar ze moeten zijn.');
            } else render();
            controls.reset();
        });
        return controls;
    }
};
