import './race.css';
import { VEHICLES, COWS } from './race-vehicles.js';
import { SURFACES } from './race-track.js';
import { inputHints } from '../input/input-hints.js';

// Race screens: choosing a vehicle and a cow, the countdown, the HUD while racing
// (lap, position, time, speed, surface, a map of the circuit) and the result.

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export const formatTime = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;

export function createRaceUi({ track }) {
    const root = document.createElement('div');
    root.className = 'race-ui';
    root.hidden = true;
    root.innerHTML = `
        <section class="race-select" hidden>
            <header><small class="race-course"></small><h2>Koeienrace</h2><p>Wie is het eerst terug bij de receptie? De route volgt de weg. Kies de binnenbocht en stuur over de gele pijlen voor een turbo.</p><div class="race-keys"></div></header>
            <h3>Waarmee rij je?</h3>
            <div class="race-cards race-vehicles"></div>
            <h3>Tegen welke koe?</h3>
            <div class="race-cards race-cows"></div>
            <footer><button type="button" class="race-btn race-back">Terug</button><button type="button" class="race-btn race-go">Start de race</button></footer>
        </section>
        <div class="race-hud" hidden>
            <div class="race-chip race-lap"><small>NOG</small><b></b></div>
            <div class="race-chip race-pos"><small>POSITIE</small><b></b></div>
            <div class="race-chip race-time"><small>TIJD</small><b></b></div>
            <canvas class="race-map" width="180" height="180"></canvas>
            <div class="race-speed"><b></b><small>km/u</small><span class="race-surface"></span></div>
            <div class="race-guide"><span></span><b></b><i></i></div>
            <div class="race-touch"><button data-drive="left" aria-label="Links">◀</button><button data-drive="right" aria-label="Rechts">▶</button><button data-drive="brake">Rem</button><button data-drive="gas">Gas</button></div>
            <div class="race-warn" hidden></div>
            <button type="button" class="race-quit">Stoppen <kbd>Esc</kbd></button>
        </div>
        <div class="race-count" hidden></div>
        <section class="race-result" hidden>
            <small class="race-result-kicker"></small>
            <h2></h2>
            <p class="race-result-times"></p>
            <footer>
                <button type="button" class="race-btn race-again">Nog een keer</button>
                <button type="button" class="race-btn race-change">Ander voertuig</button>
                <button type="button" class="race-btn race-leave">Terug naar de campus</button>
            </footer>
        </section>
        <div class="race-fade"></div>`;
    document.body.append(root);
    const $ = s => root.querySelector(s);
    const select = $('.race-select'),
        hud = $('.race-hud'),
        count = $('.race-count'),
        result = $('.race-result'),
        fade = $('.race-fade');

    let vehicleId = localStorage.getItem('dc_race_vehicle') || 'bike';
    let cowId = localStorage.getItem('dc_race_cow') || 'bella';
    const bestOf = id => Number(localStorage.getItem('dc_race_campus_' + track.variant + '_' + id)) || null;
    const stat = (label, n) => `<span class="race-stat"><i>${label}</i>${'<b></b>'.repeat(n)}${'<b class="off"></b>'.repeat(5 - n)}</span>`;

    function paintCards() {
        $('.race-vehicles').innerHTML = Object.values(VEHICLES)
            .map(v => {
                const best = bestOf(v.id);
                return `<button type="button" class="race-card${v.id === vehicleId ? ' on' : ''}" data-vehicle="${v.id}">
                    <strong>${esc(v.name)}</strong><em>${esc(v.blurb)}</em>

                    <small>${best ? 'Beste tijd ' + formatTime(best) : 'Nog geen tijd'}</small></button>`;
            })
            .join('');
        $('.race-cows').innerHTML = COWS.map(
            (c, i) => `<button type="button" class="race-card cow${c.id === cowId ? ' on' : ''}" data-cow="${c.id}">
                <strong>${esc(c.name)}</strong><em>${esc(c.title)}</em>${stat('Tempo', [2, 3, 5][i])}</button>`
        ).join('');
    }
    root.addEventListener('click', e => {
        const v = e.target.closest('[data-vehicle]')?.dataset.vehicle;
        const c = e.target.closest('[data-cow]')?.dataset.cow;
        if (v) vehicleId = v;
        if (c) cowId = c;
        if (v || c) paintCards();
    });

    // Minimap: the circuit once, the two dots every frame.
    const map = $('.race-map'),
        mg = map.getContext('2d');
    const down = new Set();
    for (const button of root.querySelectorAll('[data-drive]')) {
        button.onpointerdown = e => {
            e.preventDefault();
            button.setPointerCapture(e.pointerId);
            down.add(button.dataset.drive);
        };
        button.onlostpointercapture = () => down.delete(button.dataset.drive);
    }
    const base = document.createElement('canvas');
    base.width = base.height = 180;
    let mx, mz;
    function setTrack(course) {
        track = course;
        base.getContext('2d').clearRect(0, 0, 180, 180);
        let minX = Infinity,
            maxX = -Infinity,
            minZ = Infinity,
            maxZ = -Infinity;
        for (const p of track.samples)
            ((minX = Math.min(minX, p.x)), (maxX = Math.max(maxX, p.x)), (minZ = Math.min(minZ, p.z)), (maxZ = Math.max(maxZ, p.z)));
        const scale = 150 / Math.max(maxX - minX, maxZ - minZ);
        mx = x => 90 + (x - (maxX + minX) / 2) * scale;
        mz = z => 90 + (z - (maxZ + minZ) / 2) * scale;
        {
            const g = base.getContext('2d');
            g.lineCap = g.lineJoin = 'round';
            for (const [w, color] of [
                [9, 'rgba(10,14,60,.55)'],
                [5, null]
            ]) {
                for (let i = 0; i < track.length; i += 2) {
                    const a = track.samples[i],
                        b = track.samples[(i + 2) % track.length];
                    g.strokeStyle = color || SURFACES[a.surface].color;
                    g.lineWidth = w;
                    g.beginPath();
                    g.moveTo(mx(a.x), mz(a.z));
                    g.lineTo(mx(b.x), mz(b.z));
                    g.stroke();
                }
            }
        }
    }
    setTrack(track);
    const keyHandlers = new Set();
    window.addEventListener('keydown', e => keyHandlers.forEach(fn => fn(e)), true);
    // The screen up now, for the keyboard and the controller alike: move(dir), confirm(), back().
    let screen = null;
    const DIRS = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down' };
    const onKey = e => {
        if (!screen) return;
        if (DIRS[e.code]) screen.move(DIRS[e.code]);
        else if (e.code === 'Enter' || e.code === 'Space') screen.confirm();
        else if (e.code === 'Escape') screen.back();
        else return;
        e.preventDefault();
        e.stopImmediatePropagation();
    };
    keyHandlers.add(onKey);

    return {
        root,
        setTrack,
        input: () => ({ throttle: Number(down.has('gas')) - Number(down.has('brake')), steer: Number(down.has('right')) - Number(down.has('left')) }),
        get vehicleId() {
            return vehicleId;
        },
        get cowId() {
            return cowId;
        },
        show(on) {
            root.hidden = !on;
            document.body.classList.toggle('race-active', !!on);
        },
        /** The choosing screen; resolves with { vehicleId, cowId } or null (back). Rows:
         *  vehicles, cows, then the buttons; left/right picks within a row. */
        choose() {
            $('.race-course').textContent = 'DAIRY CAMPUS   /   ' + track.length + ' M   /   ' + track.boosts.length + ' TURBO’S';
            $('.race-keys').textContent =
                inputHints.device === 'gamepad'
                    ? 'RT  Gas     LT  Rem     Linkerstick  Sturen'
                    : matchMedia('(pointer:coarse)').matches
                      ? 'Houd Gas vast en stuur met de pijlen.'
                      : 'W   Gas      S   Rem      A   Links      D   Rechts';
            paintCards();
            select.hidden = false;
            hud.hidden = result.hidden = count.hidden = true;
            return new Promise(resolve => {
                const ids = Object.keys(VEHICLES),
                    cows = COWS.map(c => c.id);
                const buttons = [$('.race-back'), $('.race-go')];
                let row = 0,
                    button = 1;
                const paintFocus = () => {
                    $('.race-vehicles').classList.toggle('row-focus', row === 0);
                    $('.race-cows').classList.toggle('row-focus', row === 1);
                    buttons.forEach((b, i) => b.classList.toggle('pad-focus', row === 2 && i === button));
                };
                const done = value => {
                    select.hidden = true;
                    screen = null;
                    buttons.forEach(b => ((b.onclick = null), b.classList.remove('pad-focus')));
                    if (value) {
                        localStorage.setItem('dc_race_vehicle', vehicleId);
                        localStorage.setItem('dc_race_cow', cowId);
                    }
                    resolve(value);
                };
                screen = {
                    kind: 'select',
                    move(dir) {
                        if (dir === 'up') row = Math.max(0, row - 1);
                        else if (dir === 'down') row = Math.min(2, row + 1);
                        else if (row === 2) button = dir === 'left' ? 0 : 1;
                        else {
                            const list = row ? cows : ids,
                                current = row ? cowId : vehicleId;
                            const next = list[(list.indexOf(current) + (dir === 'left' ? -1 : 1) + list.length) % list.length];
                            row ? (cowId = next) : (vehicleId = next);
                            paintCards();
                        }
                        paintFocus();
                    },
                    confirm: () => done(row === 2 && button === 0 ? null : { vehicleId, cowId }),
                    back: () => done(null)
                };
                paintFocus();
                $('.race-go').onclick = () => done({ vehicleId, cowId });
                $('.race-back').onclick = () => done(null);
            });
        },
        fade(to, seconds = 0.4) {
            fade.style.transition = `opacity ${seconds}s ease`;
            fade.style.opacity = String(to);
            return new Promise(r => setTimeout(r, seconds * 1000 + 30));
        },
        countdown(text) {
            count.hidden = !text;
            if (!text) return;
            count.textContent = text;
            count.classList.remove('pop');
            void count.offsetWidth;
            count.classList.add('pop');
        },
        hud(on) {
            hud.hidden = !on;
            down.clear();
            if (on) $('.race-quit').innerHTML = 'Stoppen ' + (inputHints.device === 'gamepad' ? inputHints.padButton('menu') : '<kbd>Esc</kbd>');
        },
        onQuit(fn) {
            $('.race-quit').onclick = fn;
        },
        paint({ position, time, speed, surface, player, cow, warn }) {
            $('.race-lap b').textContent = Math.max(0, Math.round(track.length - player.total)) + ' m';
            const pad = track.boosts[player.next];
            const next = pad ? Math.ceil(pad.s - player.total) : null;
            const guide = $('.race-guide');
            const zone = track.sections.filter(s => s.s <= player.total).at(-1) || track.sections[0];
            guide.querySelector('span').textContent = zone.name;
            guide.querySelector('b').textContent = pad ? (pad.side < 0 ? '◀  Links' : 'Rechts  ▶') + '   ·   ' + next + ' m' : 'Naar de finish!';
            guide.querySelector('i').textContent = player.hits + '/' + track.boosts.length + ' turbo’s';
            $('.race-pos b').textContent = position === 1 ? '1e' : '2e';
            $('.race-pos').classList.toggle('lead', position === 1);
            $('.race-time b').textContent = formatTime(time);
            $('.race-speed b').textContent = Math.round(Math.abs(speed) * 3.6);
            const s = $('.race-surface');
            s.textContent = Math.round(Math.abs(player.total - cow.s)) + ' m ' + (player.total >= cow.s ? 'voor' : 'achter');
            s.style.setProperty('--c', SURFACES[surface]?.color || '#fff');
            const w = $('.race-warn');
            w.hidden = !warn;
            if (warn) w.textContent = warn;
            mg.clearRect(0, 0, 180, 180);
            mg.drawImage(base, 0, 0);
            if (pad) {
                const pt = track.at(pad.s);
                mg.fillStyle = '#ffde20';
                mg.fillRect(mx(pt.x) - 4, mz(pt.z) - 4, 8, 8);
            }

            for (const [p, color] of [
                [cow, '#ffffff'],
                [player, '#ffd83a']
            ]) {
                mg.fillStyle = color;
                mg.strokeStyle = '#141d7a';
                mg.lineWidth = 2.5;
                mg.beginPath();
                mg.arc(mx(p.x), mz(p.z), 5.5, 0, Math.PI * 2);
                mg.fill();
                mg.stroke();
            }
        },
        /** Result screen; resolves with 'again' | 'change' | 'leave'. */
        result({ won, time, cowTime, best, newBest, cowName }) {
            hud.hidden = true;
            result.hidden = false;
            result.classList.toggle('won', won);
            $('.race-result-kicker').textContent = won ? (newBest ? 'NIEUWE BESTE TIJD' : 'GEWONNEN') : 'VERLOREN';
            result.querySelector('h2').textContent = won ? `Je hebt ${cowName} verslagen!` : `${cowName} was sneller.`;
            result.querySelector('.race-result-times').innerHTML =
                `Jouw tijd <b>${time ? formatTime(time) : '—'}</b> · ${esc(cowName)} <b>${cowTime ? formatTime(cowTime) : 'nog onderweg'}</b>` +
                (best ? `<br><small>Beste tijd met dit voertuig: ${formatTime(best)}</small>` : '');
            return new Promise(resolve => {
                const buttons = [$('.race-again'), $('.race-change'), $('.race-leave')];
                const choices = ['again', 'change', 'leave'];
                let focus = 0;
                const paintFocus = () => buttons.forEach((b, i) => b.classList.toggle('pad-focus', i === focus));
                const done = v => {
                    result.hidden = true;
                    screen = null;
                    buttons.forEach(b => b.classList.remove('pad-focus'));
                    resolve(v);
                };
                screen = {
                    kind: 'result',
                    move(dir) {
                        focus = (focus + (dir === 'left' || dir === 'up' ? -1 : 1) + buttons.length) % buttons.length;
                        paintFocus();
                    },
                    confirm: () => done(choices[focus]),
                    back: () => done('leave')
                };
                paintFocus();
                buttons.forEach((b, i) => (b.onclick = () => done(choices[i])));
            });
        },
        /** The controller on the choosing and result screens; says which screen took it. */
        controller(gp) {
            const current = screen;
            if (!current) return null;
            if (gp.menuMove) current.move(gp.menuMove);
            if (gp.confirm) current.confirm();
            else if (gp.cancel) current.back();
            return current.kind;
        },
        saveBest(vehicle, time) {
            const best = bestOf(vehicle);
            if (best && best <= time) return { best, newBest: false };
            localStorage.setItem('dc_race_campus_' + track.variant + '_' + vehicle, String(time));
            return { best: time, newBest: true };
        },
        dispose() {
            root.remove();
            document.body.classList.remove('race-active');
        }
    };
}
