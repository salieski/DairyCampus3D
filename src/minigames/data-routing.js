import { hitIndex, roundRect, shuffle } from './draw.js';

// Bert's data problem: three RIC feeders each measure one thing; plug each
// into the server port that expects it. Wrong plugs get a dry remark from
// Bert, never a failure screen.

export const DATA_STREAMS = Object.freeze([
    { ric: 'RIC 01', kind: 'VOER', unit: 'kg opgenomen' },
    { ric: 'RIC 02', kind: 'VREETTIJD', unit: 'minuten aan de bak' },
    { ric: 'RIC 03', kind: 'EETMOMENTEN', unit: 'bezoeken per dag' }
]);

const MONO = 'ui-monospace, "SF Mono", Menlo, monospace';
const INK = '#06110a';
const GREEN = '#8dffa6';
const DIM = '#84b998';
const RED = '#ff7a5c';
const WIRE = ['#ffd83a', '#6fb4ff', '#ff9ad5'];

/** Pure rule: is plugging RIC `from` into port `to` right, given the port order? */
export const correctPlug = (from, to, ports) => ports[to] === DATA_STREAMS[from].kind;

export const dataGame = {
    id: 'data',
    title: 'Data verbinden',
    intro: 'De metingen komen binnen, maar niet bij Bert. Verbind elke RIC-bak met de serverpoort die zijn data verwacht.',
    create({ g, width: W, height: H, setStatus, finish }) {
        const ports = shuffle(DATA_STREAMS.map(s => s.kind));
        const linked = new Map(); // ric index -> port index
        let side = 'ric';
        let ric = 0;
        let port = 0;
        let flash = null;
        let over = false;
        let online = 0;
        let time = 0;
        let remark = 'Bert: "De metingen komen binnen... alleen blijkbaar niet hier."';
        let ricRects = [];
        let portRects = [];

        const nextOpen = from => {
            for (let k = 0; k < 3; k++) {
                const i = (from + k) % 3;
                if (!linked.has(i)) return i;
            }
            return from;
        };

        function plug(from, to) {
            if (over || linked.has(from) || [...linked.values()].includes(to)) return;
            if (correctPlug(from, to, ports)) {
                linked.set(from, to);
                remark = linked.size === 3 ? 'Alle verbindingen kloppen.' : `Bert: "${DATA_STREAMS[from].ric} praat weer."`;
                side = 'ric';
                ric = nextOpen(from);
                if (linked.size === 3) {
                    over = true;
                    setTimeout(() => finish(true, 'Bert · Alle drie de bakken sturen hun metingen weer naar de juiste groep.'), 1400);
                }
            } else {
                flash = { from, to, t: 0.7 };
                remark = 'Controleer de groep op het etiket.';
                side = 'ric';
            }
        }

        function node(r, label, sub, on, done, color) {
            g.fillStyle = done ? 'rgba(141,255,166,0.16)' : on ? GREEN : 'rgba(141,255,166,0.05)';
            roundRect(g, r.x, r.y, r.w, r.h, 10);
            g.fill();
            g.lineWidth = 3;
            g.strokeStyle = done ? GREEN : DIM;
            g.stroke();
            g.fillStyle = on && !done ? INK : GREEN;
            g.font = `700 ${W * 0.03}px ${MONO}`;
            g.fillText(label, r.x + r.w * 0.12, r.y + r.h * 0.45);
            g.font = `500 ${W * 0.021}px ${MONO}`;
            g.fillStyle = on && !done ? INK : DIM;
            g.fillText(sub, r.x + r.w * 0.12, r.y + r.h * 0.78, r.w*.84);
            if (color) {
                g.fillStyle = color;
                g.beginPath();
                g.arc(r.x + r.w * 0.06, r.y + r.h / 2, W * 0.009, 0, Math.PI * 2);
                g.fill();
            }
        }

        function wire(a, b, color, width = 5) {
            const x0 = a.x + a.w, y0 = a.y + a.h / 2, x1 = b.x, y1 = b.y + b.h / 2;
            g.strokeStyle = color;
            g.lineWidth = width;
            g.beginPath();
            g.moveTo(x0, y0);
            g.bezierCurveTo(x0 + W * 0.14, y0, x1 - W * 0.14, y1, x1, y1);
            g.stroke();
        }

        function draw() {
            g.fillStyle = INK;
            g.fillRect(0, 0, W, H);
            g.textAlign = 'left';
            g.font = `700 ${W * 0.028}px ${MONO}`;
            g.fillStyle = online > 0 ? GREEN : RED;
            g.fillText(online > 0 ? 'DATA STREAM ONLINE' : 'DATA CONNECTION OFFLINE', W * 0.05, H * 0.1);
            g.fillStyle = DIM;
            g.textAlign = 'right';
            g.fillText(`${linked.size}/3 VERBONDEN`, W * 0.95, H * 0.1);
            g.textAlign = 'left';
            const nw = W * 0.3, nh = H * 0.16;
            ricRects = DATA_STREAMS.map((_, i) => ({ x: W * 0.05, y: H * (0.2 + i * 0.22), w: nw, h: nh }));
            portRects = ports.map((_, i) => ({ x: W * 0.62, y: H * (0.2 + i * 0.22), w: nw, h: nh }));
            // Server cabinet behind the ports.
            g.strokeStyle = DIM;
            g.lineWidth = 2;
            g.strokeRect(W * 0.59, H * 0.16, W * 0.37, H * 0.7);
            g.fillStyle = DIM;
            g.font = `700 ${W * 0.024}px ${MONO}`;
            g.fillText('SERVER', W * 0.61, H * 0.9);
            for (const [from, to] of linked) wire(ricRects[from], portRects[to], WIRE[from], 6);
            if (flash) wire(ricRects[flash.from], portRects[flash.to], RED, 4);
            if (side === 'port' && !over) wire(ricRects[ric], portRects[port], `rgba(141,255,166,${0.35 + 0.25 * Math.sin(time * 8)})`, 3);
            DATA_STREAMS.forEach((s, i) => node(ricRects[i], s.ric, s.unit, side === 'ric' && i === ric, linked.has(i), WIRE[i]));
            ports.forEach((kind, i) => node(portRects[i], `POORT ${String.fromCharCode(65 + i)}`, kind, side === 'port' && i === port, [...linked.values()].includes(i)));
            if (online > 0) {
                g.fillStyle = `rgba(141,255,166,${0.1 + 0.08 * Math.sin(time * 6)})`;
                g.fillRect(0, 0, W, H);
            }
            g.fillStyle = 'rgba(0,0,0,0.18)';
            for (let y = 0; y < H; y += 4) g.fillRect(0, y, W, 1);
        }

        return {
            update(dt, input) {
                time += dt;
                if (flash && (flash.t -= dt) <= 0) flash = null;
                if (over) online += dt;
                else {
                    const list = side === 'ric' ? ricRects : portRects;
                    const hovered = hitIndex(list, input.pointer);
                    const otherHover = hitIndex(side === 'ric' ? portRects : ricRects, input.pointer);
                    if (input.up || input.down) {
                        const d = input.down ? 1 : 2;
                        if (side === 'ric') ric = (ric + d) % 3;
                        else port = (port + d) % 3;
                    }
                    if (hovered >= 0) side === 'ric' ? (ric = hovered) : (port = hovered);
                    if (input.back && side === 'port') side = 'ric';
                    const click = input.pointer.click;
                    if (side === 'ric' && (input.confirm || (click && hovered >= 0)) && !linked.has(ric)) {
                        side = 'port';
                        port = [0, 1, 2].find(i => ![...linked.values()].includes(i)) ?? 0;
                    } else if (side === 'port' && (input.confirm || (click && hovered >= 0))) plug(ric, port);
                    else if (side === 'port' && click && otherHover >= 0) {
                        side = 'ric';
                        ric = otherHover;
                    }
                }
                setStatus(`${remark}  ·  kies met ↑↓ en Enter / ✕`);
                draw();
            }
        };
    }
};
