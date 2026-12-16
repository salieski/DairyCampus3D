import { roundRect } from './draw.js';

const W = 1000, H = 570, ROBOT_X = 225, START = 320, STEP = 312;
const LANES = [250, 350, 450];
const INK = '#172d3a', CREAM = '#fff9e7', GOLD = '#ffcf45', MINT = '#89e2ad';
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const TAU = Math.PI * 2;

// Curves, a switchback and a final slalom. Every mound lines up with a cow.
// The player can read at least two turns ahead, even at full speed.
const COURSE = [1, 0, 0, 1, 2, 2, 1, 0, 0, 1, 2, 1, 0, 1, 1, 2, 1, 0, 1, 2, 1];
const FINISH = START + COURSE.length * STEP + 72;

export const junoGame = {
    id: 'juno',
    title: 'Juno besturen',
    intro: 'Stuur Juno door het voer en ontwijk de kegels. Tik op een baan of stuur met ↑ en ↓. Hoe langer je reeks, hoe meer punten!',
    create({ g, width, height, easy, setStatus, finish }) {
        const target = easy ? 12 : 16;
        const scale = Math.min(width / W, height / H);
        const left = (width - W * scale) / 2, top = (height - H * scale) / 2;
        const piles = COURSE.map((lane, i) => ({
            x: START + STEP * i, lane, y: LANES[lane],
            cone: i < 1 || (easy && i % 3) ? -1 : (lane + 1 + i % 2) % 3,
            pushed: false, missed: false, hit: false, age: 0
        }));
        let distance = 0, lane = 1, y = LANES[1], time = 0;
        let running = false, over = false, stick = 0, pushed = 0, points = 0, chain = 0, best = 0;
        let bump = 0, glow = 0, message = '', notice = 0, status = '';
        const sparks = [];
        const rect = (x, y, w, h, color) => {
            g.fillStyle = color;
            g.fillRect(x, y, w, h);
        };
        const box = (x, y, w, h, r, color) => {
            roundRect(g, x, y, w, h, r);
            g.fillStyle = color;
            g.fill();
        };
        const oval = (x, y, rx, ry, color, angle = 0) => {
            g.fillStyle = color;
            g.beginPath();
            g.ellipse(x, y, rx, ry, angle, 0, TAU);
            g.fill();
        };
        const text = (value, x, y, size, color, align = 'center') => {
            g.fillStyle = color;
            g.textAlign = align;
            g.textBaseline = 'middle';
            g.font = `600 ${size}px Fredoka, "Trebuchet MS", sans-serif`;
            g.fillText(value, x, y);
        };
        function cow(x, i, fed) {
            const dark = Math.abs(i) % 5 === 3 ? '#8a4d39' : '#263644';
            const bob = Math.sin(i * 3.19 + time * 2.4);
            const chew = fed ? Math.sin(time * 10 + i) : 0;
            g.save();
            g.translate(x, 121);
            oval(2, -16, 51, 61, INK);
            oval(2, -16, 47, 59, CREAM);
            oval(i % 2 ? -21 : 18, -20, 23, 24, dark);
            // Galvanised headlocks, with the head reaching over the rail.
            for (const s of [-1, 1]) {
                g.save();
                g.translate(s * 64, 0);
                g.rotate(s * .23);
                rect(-5, -63, 11, 104, '#394b4b');
                rect(-3, -63, 5, 104, '#a5b9b7');
                g.restore();
            }
            g.translate(5 * bob, 6 + (fed ? 12 + chew : 4 * bob));
            g.rotate(.09 * Math.sin(i + time * 1.8));
            oval(3, 10, 36, 41, '#14253042');
            for (const s of [-1, 1]) {
                const tilt = s * (.38 + .15 * Math.sin(i + s + time * 3));
                oval(40 * s, -13, 21, 11, INK, -tilt);
                oval(42 * s, -13, 14, 6, '#df9580', -tilt);
                box(s * 49 - 5, -11, 10, 13, 2, GOLD);
            }
            oval(0, 0, 35, 40, INK);
            oval(0, 0, 32, 37, dark);
            oval((i % 3) * 4, -16, i % 3 ? 10 : 24, 21, CREAM, .17);
            if (i % 4 === 1) oval(-18, -6, 14, 23, CREAM, -.44);
            oval(0, 8, 8, 21, CREAM);
            for (const s of [-1, 1]) {
                const open = Math.sin(time * 2.1 + i * 4.7) > .987 ? 1 : 7;
                oval(s * 21, 3, 5, open, '#0f1920');
                if (open > 1) oval(s * 21 - 1, 1, 1.8, 2.1, 'white');
            }
            oval(chew * 2, 28, 26, 17, INK);
            oval(chew * 2, 27, 24, 14, '#f4b39b');
            for (const s of [-1, 1]) oval(s * 11 + chew * 2, 27, 4, 3, '#743a37', s * .55);
            g.restore();
            if (fed) {
                oval(x + 41, 96 + bob * 3, 20, 20, CREAM);
                text('♥', x + 41, 98 + bob * 3, 28, '#d93b42');
            }
        }

        function feed(x, py, seed, landed) {
            g.save();
            g.translate(x, py);
            if (landed) g.scale(1.35, .43);
            oval(0, 12, 49, 18, '#2e2f263a');
            oval(0, 5, 44, 23, '#754628');
            oval(-4, 1, 39, 21, '#cd8730');
            oval(7, -5, 28, 19, '#edab36');
            oval(-4, -12, 21, 12, '#ffdb69');
            for (let j = 0; j < 31; j++) {
                const a = seed + j * 2.4;
                const r = Math.sqrt(j / 31);
                oval(40 * r * Math.cos(a), 21 * r * Math.sin(a), 7, 2.1,
                    ['#fff0a2','#bc7622','#a07326','#ffce46','#858337'][j % 5], a * 2);
            }
            g.restore();
        }

        function cone(x, py) {
            g.save();
            g.translate(x, py);
            oval(3, 17, 38, 15, '#352f2945');
            box(-31, -12, 62, 39, 7, '#882f28');
            box(-31, -16, 62, 37, 7, '#ec5537');
            for (const [radius, rise, color] of [[24,0,'#a4332a'],[22,-3,'#ff7540'],[18,-10,CREAM],[15,-15,'#ed4325'],[11,-22,CREAM],[8,-28,'#ff6d36']])
                oval(0, rise, radius, radius * .62, color);
            oval(-1, -28, 4, 2.5, '#ab392d');
            g.restore();
        }

        function robot() {
            g.save();
            g.translate(ROBOT_X + Math.sin(bump * 58) * bump * 14, y);
            oval(-4, 13, 56, 45, '#172d3a55');
            g.rotate(clamp((LANES[lane] - y) * .0035, -.28, .28));
            const rim = bump ? '#fa7454' : glow ? MINT : CREAM;
            oval(0, 2, 54, 49, INK);
            oval(0, 0, 50, 45, rim);
            // Turning outer skirt, fixed housing, sensor arm and stop button.
            for (let j = 0; j < 12; j++) {
                const a = distance / 49 + j * TAU / 12;
                oval(45 * Math.cos(a), 40 * Math.sin(a), 4, 2.3, '#a6b0af', a);
            }
            oval(0, -5, 41, 37, INK);
            oval(0, -9, 38, 33, '#415262');
            box(-34, -31, 62, 44, 15, '#253443');
            box(-31, -26, 57, 34, 12, '#334755');
            box(29, -11, 26, 7, 3, INK);
            box(48, -22, 14, 29, 5, '#dde8e3');
            box(51, -18, 8, 21, 3, '#5bcce3');
            oval(-7, -37, 9, 7, '#892537');
            oval(-7, -40, 8, 6, '#ff4c3b');
            text('JUNO', -2, -7, 18, CREAM);
            box(-18, 15, 36, 6, 3, glow ? GOLD : MINT);
            g.restore();
        }

        function draw() {
            g.setTransform(1, 0, 0, 1, 0, 0);
            rect(0, 0, width, height, INK);
            g.setTransform(scale, 0, 0, scale, left, top);
            g.save();
            g.beginPath();
            g.rect(0, 0, W, H);
            g.clip();
            rect(0, 0, W, 198, '#86725a');
            rect(0, 198, W, 316, '#b8c2bd');
            const view = distance - ROBOT_X;
            for (let x = -(view % 156) - 156; x < W; x += 156) {
                rect(x, 198, 2, 306, '#96a69e');
                for (let j = 0; j < 14; j++) {
                    rect(x + (j * 83 % 156), 93, 7, 60, '#645847');
                    rect(x + (j * 47 % 156), 214 + (j * 37 % 270), 9, 2, '#57695f22');
                }
            }
            rect(0, 146, W, 48, '#746349');
            rect(0, 146, W, 10, '#394849');
            rect(0, 146, W, 4, '#a7bbb7');
            rect(0, 190, W, 10, '#526360');
            rect(0, 191, W, 4, '#dee2cc');
            const first = Math.floor((view - START) / 156);
            for (let i = first; i < first + 9; i++) {
                const p = i % 2 === 0 && piles[i / 2];
                cow(START + i * 156 - view, i, p?.pushed && p.age > .34);
            }
            rect(0, LANES[lane] - 49, W, 98, '#fffada57');
            for (const py of [300,400]) {
                for (let x = -(view % 62) - 62; x < W; x += 62) rect(x, py - 2, 36, 4, '#f3f5e4');
            }
            if (FINISH - view < W + 60) {
                for (let j = 0; j < 12; j++) for (let k = 0; k < 2; k++)
                    rect(FINISH - view + 25 * k - 25, 200 + 25 * j, 25, 25, (j + k) % 2 ? CREAM : INK);
            }
            for (let i = 0; i < piles.length; i++) {
                const p = piles[i], x = p.x - view;
                if (x < -85 || x > W + 85) continue;
                if (p.cone >= 0 && !p.hit) cone(x, LANES[p.cone]);
                const rise = p.pushed ? 1 - (1 - Math.min(1, p.age / .36)) ** 2 : 0;
                feed(x, p.y - (p.y - 176) * rise, i, rise === 1);
            }
            for (const py of LANES) {
                const selected = py === LANES[lane];
                box(18, py - 19, 53, 38, 15, selected ? INK : '#50656267');
                text(selected ? '→' : py < LANES[lane] ? '↑' : '↓', 44, py, 29, selected ? GOLD : CREAM);
            }
            robot();
            for (const f of sparks) {
                oval(f.x - view, f.y, 6, 2.8, f.color, f.a + f.life * 5);
            }
            if (notice > 0) {
                g.globalAlpha = Math.min(1, notice * 5);
                box(205, y - 63 - (1 - notice) * 18, 140, 38, 18, INK);
                text(message, 275, y - 43 - (1 - notice) * 18, 24, bump || message === 'Gemist' ? '#ffa38b' : GOLD);
                g.globalAlpha = 1;
            }
            rect(0, 0, W, 67, INK);
            text('VOER', 22, 34, 20, MINT, 'left');
            text(`${pushed} / ${target}`, 94, 34, 30, CREAM, 'left');
            text('REEKS', 251, 34, 20, MINT, 'left');
            text(`${chain}×`, 339, 34, 30, chain > 2 ? GOLD : CREAM, 'left');
            text(`${points} pt`, W - 25, 34, 30, GOLD, 'right');
            box(428, 28, 361, 12, 6, '#426061');
            box(428, 28, Math.max(12, 361 * distance / FINISH), 12, 6, MINT);
            rect(0, 500, W, 70, INK);
            const help = running
                ? '↑ ↓  Sturen      •      ←  Afremmen      •      →  Versnellen      •      Of tik op een baan'
                : 'Tik op een baan of druk op een pijltje om te starten';
            text(help, W / 2, 535, running ? 23 : 27, running ? CREAM : GOLD);
            g.restore();
            g.setTransform(1, 0, 0, 1, 0, 0);
        }

        function feedback(p, line, color) {
            message = line;
            notice = .76;
            for (let j = 0; j < 12; j++) {
                const a = j * 2.4;
                sparks.push({x: p.x, y, vx: 165 * Math.cos(a), vy: 150 * Math.sin(a) - 75, life: .42, color, a});
            }
        }

        return {
            update(dt, input) {
                if (over) return;
                time += dt;
                const touch = input.pointer;
                const axis = Math.abs(input.y) > .5 ? Math.sign(input.y) : 0;
                const step = axis ? (axis !== stick ? axis : 0) : input.up ? -1 : input.down ? 1 : 0;
                stick = axis;
                if (step) lane = clamp(lane + step, 0, 2);
                const tapping = touch?.active && (touch.click || touch.held || input.hold);
                if (tapping) lane = clamp(Math.round(((touch.y - top) / scale - LANES[0]) / 100), 0, 2);
                running ||= !!(step || tapping || input.confirm || input.x || input.left || input.right);
                if (running) {
                    const pace = (easy ? 158 : 202) + 77 * distance / FINISH;
                    const speed = pace * (1 + (input.x || 0) * .37) * (bump > 0 ? .55 : 1);
                    distance += speed * dt;
                    y += (LANES[lane] - y) * (1 - Math.exp(-15 * dt));
                    notice = Math.max(0, notice - dt);
                    glow = Math.max(0, glow - dt);
                    bump = Math.max(0, bump - dt);
                    for (let i = sparks.length - 1; i >= 0; i--) {
                        const f = sparks[i];
                        f.life -= dt;
                        if (f.life <= 0) { sparks.splice(i, 1); continue; }
                        f.x += f.vx * dt;
                        f.y += f.vy * dt;
                        f.vy += 410 * dt;
                    }
                    for (const p of piles) {
                        if (p.pushed) { p.age += dt; continue; }
                        if (p.missed) continue;
                        const dx = p.x - distance;
                        if (Math.abs(dx) < 70 && Math.abs(p.y - y) < 48) {
                            p.pushed = true;
                            pushed++;
                            best = Math.max(best, ++chain);
                            const reward = 100 + Math.min(5, chain - 1) * 25;
                            points += reward;
                            glow = .38;
                            feedback(p, '+' + reward, GOLD);
                        } else if (!p.hit && p.cone >= 0 && Math.abs(dx) < 62 && Math.abs(LANES[p.cone] - y) < 46) {
                            p.hit = true;
                            chain = 0;
                            bump = .52;
                            feedback(p, 'Kegel!', '#ff7252');
                        } else if (dx < -70) {
                            p.missed = true;
                            chain = 0;
                            if (!p.hit) feedback(p, 'Gemist', CREAM);
                        }
                    }
                }
                const next = !running ? `Schuif ${target} hoopjes naar het hek en ontwijk de kegels.`
                    : pushed < target ? `Nog ${target - pushed} hoopjes voor Aebe` : 'Doel gehaald! Pak nog wat extra punten.';

                if (next !== status) {
                    status = next;
                    setStatus(status);
                }
                draw();
                if (distance >= FINISH) {
                    over = true;
                    const summary = `${pushed} van de ${piles.length} hoopjes • ${points} punten • Beste reeks ${best}`;
                    finish(pushed >= target, summary + (pushed >= target ? '. De koeien kunnen weer bij het voer!' : `. Probeer er ${target} te halen.`));
                }
            }
        };
    }
};
