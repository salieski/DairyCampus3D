import { UI, gridMove, hitIndex, shuffle } from './draw.js';

const QUESTIONS = [
    { q: 'Wat doet de Lely Juno in de stal?', a: ['Voer aanschuiven naar het voerhek', 'Koeien melken', 'Mest uitrijden'] },
    { q: 'Hoe heet het systeem dat laat zien waar elke koe in de stal staat?', a: ['Velos', 'Juno', 'Vector'] },
    { q: 'Wat meet een RIC-bak?', a: ['Hoeveel en wanneer een koe eet', 'Hoe warm de stal is', 'Hoeveel melk een koe geeft'] },
    { q: 'In welke stad staat Dairy Campus?', a: ['Leeuwarden', 'Groningen', 'Wageningen'] },
    {
        q: 'Wat gebeurt er in de melkcarrousel?',
        a: ['Koeien worden gemolken terwijl het platform draait', 'Kalveren krijgen melk', 'Het voer wordt gemengd']
    },
    { q: 'Wat wordt er in de vergister van mest gemaakt?', a: ['Biogas', 'Kunstmest', 'Stro'] },
    { q: 'Waarvoor dient het oormerk van een koe?', a: ['Elke koe een eigen nummer geven', 'Tegen vliegen', 'Om de melk te meten'] }
];

// Tiny quizzes the visitor across the reception counter. Keep the player
// in the conversation, including when a question is answered incorrectly.
export const quizGame = {
    id: 'quiz',
    title: 'Dairy-quiz',
    async conversation(dialogue, speaker, { anchor, voice }) {
        let correct = 0;
        let reply = '';
        const ask = (settings) => dialogue.talk({ speaker, anchor, voice, hatch: true, ...settings });
        for (const [i, q] of shuffle(QUESTIONS).slice(0, 5).entries()) {
            const options = shuffle([...q.a]);
            const choice = await ask({ job: `Vraag ${i + 1} / 5 · ${correct} goed`, ask: reply + q.q, options, cancelIndex: -1 });
            if (choice == null || choice < 0) return false;
            if (options[choice] === q.a[0]) {
                correct++;
                reply = 'Precies! ';
            } else reply = `Het antwoord is “${q.a[0]}”. `;
        }
        await ask({
            lines: [
                reply +
                    `${correct} van de 5 goed. ` +
                    (correct >= 4 ? 'Jij mag de volgende groep ontvangen!' : 'Met vier goede antwoorden verdien je een zon.')
            ]
        });
        return correct >= 4;
    }
};

export const memoryGame = {
    id: 'memory',
    title: 'Oormerk-memory',
    intro: 'Toos heeft de oormerken door elkaar gegooid. Zoek de paren met hetzelfde koenummer.',
    create({ g, width: W, height: H, easy, setStatus, finish }) {
        const pairs = easy ? 4 : 6;
        const cols = 4;
        const numbers = shuffle(['1560', '1604', '1627', '1653', '1688', '1702', '1735', '1773']).slice(0, pairs);
        const cards = shuffle([...numbers, ...numbers]).map((n, i) => ({
            n,
            open: false,
            matched: false,
            flip: 0,
            pop: 0,
            delay: i * 0.06
        }));
        const rows = Math.ceil(cards.length / cols);
        let selected = 0;
        let first = null;
        let wait = 0;
        let moves = 0;
        let time = 0;
        let rects = [];

        function flip(i) {
            const card = cards[i];
            if (wait > 0 || card.open || card.matched) return;
            card.open = true;
            if (first === null) first = i;
            else {
                moves++;
                const other = cards[first];
                if (other.n === card.n) {
                    other.matched = card.matched = true;
                    other.pop = card.pop = 1;
                    first = null;
                    if (cards.every((c) => c.matched))
                        setTimeout(
                            () => finish(true, `Alle oormerken gevonden in ${moves} beurten. Toos · Mooi, de setjes zijn compleet!`),
                            700
                        );
                } else wait = 1.0;
            }
        }

        function draw() {
            g.fillStyle = '#efe7d6';
            g.fillRect(0, 0, W, H);
            const gap = W * 0.025;
            const cw = (W - gap * (cols + 1)) / cols;
            const ch = (H - gap * (rows + 1)) / rows;
            rects = cards.map((_, i) => ({ x: gap + (i % cols) * (cw + gap), y: gap + Math.floor(i / cols) * (ch + gap), w: cw, h: ch }));
            cards.forEach((card, i) => {
                const r = rects[i];
                const appear = Math.min(1, Math.max(0, (time - card.delay) / 0.35));
                const face = card.flip > 0.5;
                const sx = Math.abs(Math.cos(card.flip * Math.PI)) * appear;
                const s = 1 + card.pop * 0.08;
                g.save();
                g.translate(r.x + r.w / 2, r.y + r.h / 2);
                g.scale(sx * s, appear * s);
                g.beginPath();
                g.moveTo(-r.w * 0.46, -r.h * 0.14);
                g.lineTo(-r.w * 0.21, -r.h * 0.49);
                g.lineTo(r.w * 0.21, -r.h * 0.49);
                g.lineTo(r.w * 0.46, -r.h * 0.14);
                g.lineTo(r.w * 0.46, r.h * 0.45);
                g.lineTo(-r.w * 0.46, r.h * 0.45);
                g.closePath();
                g.lineJoin = 'round';
                g.fillStyle = face ? (card.matched ? '#f6d65a' : '#f1c21b') : UI.teal;
                g.fill();
                g.lineWidth = i === selected ? 8 : 3;
                g.strokeStyle = i === selected ? UI.green : 'rgba(6,49,61,0.3)';
                g.stroke();
                g.textAlign = 'center';
                if (face) {
                    g.fillStyle = '#2b2410';
                    g.beginPath();
                    g.arc(0, -r.h * 0.28, r.h * 0.07, 0, Math.PI * 2);
                    g.fill();
                    g.font = `800 ${r.h * 0.2}px ${UI.font}`;
                    g.fillText('NL', 0, r.h * 0.02);
                    g.font = `800 ${r.h * 0.27}px ${UI.font}`;
                    g.fillText(card.n, 0, r.h * 0.32);
                } else {
                    g.fillStyle = UI.green;
                    g.beginPath();
                    g.ellipse(0, 0, r.w * 0.16, r.h * 0.22, -0.6, 0, Math.PI * 2);
                    g.fill();
                    g.fillStyle = '#fff';
                    g.font = `700 ${r.h * 0.12}px ${UI.font}`;
                    g.fillText('DC', 0, r.h * 0.05);
                }
                g.restore();
            });
            g.textAlign = 'left';
        }

        return {
            update(dt, input) {
                time += dt;
                cards.forEach((c) => {
                    c.flip += ((c.open || c.matched ? 1 : 0) - c.flip) * Math.min(1, dt * 10);
                    c.pop = Math.max(0, c.pop - dt * 2);
                });
                if (wait > 0) {
                    wait -= dt;
                    if (wait <= 0) {
                        cards.forEach((c) => !c.matched && (c.open = false));
                        first = null;
                    }
                }
                selected = gridMove(selected, cards.length, cols, input);
                const hovered = hitIndex(rects, input.pointer);
                if (hovered >= 0) selected = hovered;
                if (input.confirm || (hovered >= 0 && input.pointer.click)) flip(selected);
                setStatus(`Toos · paren ${cards.filter((c) => c.matched).length / 2}/${pairs} · beurten ${moves}`);
                draw();
            }
        };
    }
};
