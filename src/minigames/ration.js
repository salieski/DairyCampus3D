import { hitIndex, roundRect } from './draw.js';
import { RATION } from '../story/places.js';

// Setting the ration for one research group: open the right bunkers in the
// feed kitchen, then start the feed belt. A wrong mix is sent back with a hint;
// nothing fails.

/** Pure rule: exactly the target bunkers are open. */
export function rationMatches(open, target = RATION.target) {
    return open.size === target.length && target.every(t => open.has(t));
}

const INK = '#141d7a';
const PAPER = '#f4f1e4';
const GREEN = '#6fdc4a';
const YELLOW = '#ffd83a';
const RED = '#ff6a4d';
const FONT = 'Fredoka, "Arial Rounded MT Bold", Inter, sans-serif';

export const rationGame = {
    id: 'ration',
    title: 'Rantsoen instellen',
    intro: 'Onderzoeksgroep B krijgt vandaag een ander rantsoen. Open de juiste voorraadbunkers en start de voerband.',
    create({ g, width: W, height: H, setStatus, finish }) {
        const open = new Set();
        const items = [...RATION.bunkers, 'START'];
        let focus = 0;
        let hint = 'Anna: "We voeren verschillende groepen niet altijd hetzelfde."';
        let wrong = new Set();
        let running = 0;
        let over = false;
        let time = 0;
        let rects = [];

        function start() {
            if (over || running) return;
            if (rationMatches(open)) {
                running = 0.001;
                hint = 'Anna: "Kijk. Nu doet hij het werk."';
            } else {
                wrong = new Set([...RATION.bunkers].filter(b => open.has(b) !== RATION.target.includes(b)));
                hint = open.size < RATION.target.length ? 'Anna: "Er mist nog iets in dit rantsoen."' : 'Anna: "Bijna. Kijk nog eens naar de lijst."';
            }
        }

        function draw() {
            g.fillStyle = PAPER;
            g.fillRect(0, 0, W, H);
            g.font = `700 ${W * 0.034}px ${FONT}`;
            g.fillStyle = INK;
            g.textAlign = 'left';
            g.fillText(RATION.group, W * 0.05, H * 0.11);
            g.font = `600 ${W * 0.024}px ${FONT}`;
            g.fillText('Doel', W * 0.05, H * 0.22);
            RATION.target.forEach((t, i) => {
                const done = open.has(t);
                g.fillStyle = done ? '#2c8a3a' : INK;
                g.fillText(`${done ? '✓' : '•'} ${t}`, W * 0.06, H * (0.31 + i * 0.08));
            });
            // Bunkers along the top right, belt below them, Triomatic at the end.
            const bw = W * 0.105, bh = H * 0.3, bx = W * 0.34;
            rects = RATION.bunkers.map((_, i) => ({ x: bx + i * (bw + W * 0.018), y: H * 0.16, w: bw, h: bh }));
            RATION.bunkers.forEach((b, i) => {
                const r = rects[i];
                const on = open.has(b);
                g.fillStyle = wrong.has(b) ? 'rgba(255,106,77,0.25)' : on ? 'rgba(111,220,74,0.3)' : '#dcd6bf';
                roundRect(g, r.x, r.y, r.w, r.h, 10);
                g.fill();
                g.lineWidth = focus === i ? 6 : 3;
                g.strokeStyle = focus === i ? YELLOW : INK;
                g.stroke();
                g.fillStyle = INK;
                g.font = `600 ${W * 0.017}px ${FONT}`;
                g.textAlign = 'center';
                g.fillText(b, r.x + r.w / 2, r.y + r.h * 0.18);
                g.font = `700 ${W * 0.02}px ${FONT}`;
                g.fillStyle = on ? '#2c8a3a' : '#7a7466';
                g.fillText(on ? 'OPEN' : 'DICHT', r.x + r.w / 2, r.y + r.h * 0.88);
                g.fillStyle = on ? '#8f7a3c' : '#b9ad86';
                g.fillRect(r.x + r.w * 0.2, r.y + r.h * 0.3, r.w * 0.6, r.h * 0.42);
            });
            const beltY = H * 0.58;
            g.fillStyle = '#5c6663';
            g.fillRect(bx, beltY, W * 0.6, H * 0.05);
            g.fillStyle = '#444c4a';
            for (let x = bx + ((time * 90) % 30) * (running ? 1 : 0); x < bx + W * 0.6; x += 30) g.fillRect(x, beltY, 4, H * 0.05);
            if (running) {
                for (let k = 0; k < 6; k++) {
                    const x = bx + ((time * 120 + k * 60) % (W * 0.52));
                    g.fillStyle = '#8f7a3c';
                    g.beginPath();
                    g.ellipse(x, beltY - 6, 10, 6, 0, 0, Math.PI * 2);
                    g.fill();
                }
            }
            const tx = W * 0.72 + Math.sin(running ? time * 1.4 : 0) * W * 0.08, ty = H * 0.72;
            g.fillStyle = '#c9ccc2';
            roundRect(g, tx, ty, W * 0.2, H * 0.16, 12);
            g.fill();
            g.strokeStyle = INK;
            g.lineWidth = 3;
            g.stroke();
            g.fillStyle = GREEN;
            g.fillRect(tx + 8, ty + H * 0.16 - 8 - Math.min(1, running / 3) * (H * 0.16 - 16), W * 0.2 - 16, Math.min(1, running / 3) * (H * 0.16 - 16));
            g.fillStyle = INK;
            g.font = `700 ${W * 0.02}px ${FONT}`;
            g.fillText('TRIOMATIC', tx + W * 0.1, ty - 10);
            const sr = { x: W * 0.05, y: H * 0.72, w: W * 0.24, h: H * 0.15 };
            rects.push(sr);
            g.fillStyle = focus === items.length - 1 ? YELLOW : '#2433c9';
            roundRect(g, sr.x, sr.y, sr.w, sr.h, 14);
            g.fill();
            g.fillStyle = focus === items.length - 1 ? INK : '#fff';
            g.font = `700 ${W * 0.024}px ${FONT}`;
            g.fillText('START VOERBAND', sr.x + sr.w / 2, sr.y + sr.h * 0.62);
            g.textAlign = 'left';
        }

        return {
            update(dt, input) {
                time += dt;
                if (running) {
                    running += dt;
                    if (running > 3.2 && !over) {
                        over = true;
                        finish(true, 'Voeding ingesteld. De Triomatic brengt het rantsoen naar onderzoeksgroep B.');
                        return;
                    }
                } else {
                    if (input.left) focus = (focus + items.length - 1) % items.length;
                    if (input.right) focus = (focus + 1) % items.length;
                    if (input.down) focus = items.length - 1;
                    if (input.up && focus === items.length - 1) focus = 0;
                    const hovered = hitIndex(rects, input.pointer);
                    if (hovered >= 0) focus = hovered;
                    if (input.confirm || (input.pointer.click && hovered >= 0)) {
                        if (focus === items.length - 1) start();
                        else {
                            const b = RATION.bunkers[focus];
                            open.has(b) ? open.delete(b) : open.add(b);
                            wrong.delete(b);
                        }
                    }
                }
                setStatus(`${hint}  ·  ←→ kiezen, Enter / ✕ openen of starten`);
                draw();
            }
        };
    }
};
