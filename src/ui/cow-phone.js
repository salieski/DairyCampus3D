import './cow-phone.css';
import { inputHints } from '../input/input-hints.js';

const COAT = { black: 'Zwartbont', brown: 'Roodbont' };
const DOING = { lying: 'Ligt', standing: 'Staat', walking: 'Loopt', eating: 'Eet' };
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', 'Zoek'];

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function age(date, now = new Date()) {
    const d = new Date(date);
    if (Number.isNaN(+d)) return '';
    let months = (now.getFullYear() - d.getFullYear()) * 12 + now.getMonth() - d.getMonth();
    if (now.getDate() < d.getDate()) months--;
    return months >= 24 ? `${Math.floor(months / 12)} jaar` : `${Math.max(0, months)} mnd`;
}

const ICONS = {
    tasks: '<path d="M4 6h2M4 12h2M4 18h2M9 6h11M9 12h11M9 18h11"/>',
    chat: '<path d="M4 5h16v11H9l-5 4Z"/>',
    cow: '<path d="M5 9c0-2 1.5-3 3-3h8c1.5 0 3 1 3 3v5H5Z"/><path d="M7 14v4M17 14v4M3 7l2 2M21 7l-2 2"/>',
    lab: '<path d="M9 3h6M10 3v6l-5 9h14l-5-9V3"/>',
    map: '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2Z"/><path d="M9 4v14M15 6v14"/>',
    star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9Z"/>'
};
const TABS = [
    ['map', 'map', 'Kaart'],
    ['found', 'star', 'Ontdekt'],
    ['search', 'cow', 'Dieren']
];
// Campus extent drawn on the phone map (world x/z, metres).
const MAP_BOUNDS = [-216, -138, 32, 74];
const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;

export function createCowPhone({ onSearch, onClose } = {}) {
    const root = document.createElement('section');
    root.className = 'cow-phone';
    root.setAttribute('aria-label', 'Telefoon: Dieren');
    root.innerHTML = `
        <div class="cow-phone-body">
            <div class="cow-phone-status"><b data-time></b><span class="cow-phone-notch"></span><i class="cow-phone-sys"><s></s><s></s><s></s><em></em></i></div>
            <header class="cow-phone-bar">
                <span class="cow-phone-logo"><b>DAIRY</b><small>CAMPUS</small></span>
                <h2>Dieren</h2>
                <button type="button" class="cow-phone-close" aria-label="Telefoon wegstoppen">✕</button>
            </header>
            <div class="cow-phone-screen" data-screen="search">
                <h3 class="cow-phone-title">Zoek dier</h3>
                <label class="cow-phone-label" for="cow-phone-input">Koenummer</label>
                <input id="cow-phone-input" class="cow-phone-input" inputmode="numeric" autocomplete="off" maxlength="6" placeholder="Koenummer">
                <button type="button" class="cow-phone-go">Zoek ${icon('cow')}</button>
                <p class="cow-phone-msg" data-msg></p>
                <div class="cow-phone-keypad">${KEYS.map((k, i) => `<button type="button" data-key="${i}">${k}</button>`).join('')}</div>
            </div>
            <div class="cow-phone-screen" data-screen="animal" hidden>
                <button type="button" class="cow-phone-picker"><i class="back"></i><span data-reg></span><span>Diergegevens</span></button>
                <div class="cow-phone-scroll">
                    <p class="cow-phone-name" data-name></p>
                    <dl class="cow-phone-rows" data-rows></dl>
                </div>
            </div>
            <div class="cow-phone-screen cow-phone-list" data-screen="messages" hidden><h3 class="cow-phone-title">Berichten</h3><div class="cow-phone-scroll" data-list="messages"></div></div>
            <div class="cow-phone-screen cow-phone-chat" data-screen="thread" hidden>
                <button type="button" class="cow-phone-picker cow-phone-back"><i class="back"></i><span class="cow-phone-avatar" data-thread-avatar></span><span data-thread-name></span></button>
                <div class="cow-phone-scroll cow-phone-bubbles" data-list="thread"></div>
            </div>
            <div class="cow-phone-lock" aria-hidden="true">
                <b class="cow-phone-clock" data-lock-time></b>
                <div class="cow-phone-notice"><span class="cow-phone-avatar" data-notice-avatar></span><div><small>Berichten · zojuist</small><b data-notice-from></b><p data-notice-text></p></div></div>
                <small class="cow-phone-lock-hint" data-lock-hint></small>
            </div>
            <div class="cow-phone-screen cow-phone-list" data-screen="tasks" hidden><h3 class="cow-phone-title" data-tasks-title>Taken</h3><div class="cow-phone-scroll" data-list="tasks"></div></div>
            <div class="cow-phone-screen cow-phone-list" data-screen="map" hidden><h3 class="cow-phone-title">Kaart</h3><div class="cow-phone-map" data-list="map"></div></div>
            <div class="cow-phone-screen cow-phone-list" data-screen="found" hidden><h3 class="cow-phone-title">Ontdekt</h3><div class="cow-phone-scroll" data-list="found"></div></div>
            <nav class="cow-phone-tabs">
                ${TABS.map(([id, ic, name]) => `<button type="button" data-tab="${id}">${icon(ic)}${name}<i hidden></i></button>`).join('')}
            </nav>
        </div>
    `;
    document.body.appendChild(root);
    const $ = s => root.querySelector(s);
    const input = $('.cow-phone-input');
    const keys = [...root.querySelectorAll('[data-key]')];
    const screens = Object.fromEntries([...root.querySelectorAll('[data-screen]')].map(el => [el.dataset.screen, el]));
    const tabButtons = [...root.querySelectorAll('[data-tab]')];
    let story = null;
    let lastTab = 'search';
    const scroll = $('.cow-phone-scroll');

    let open = false;
    let screen = 'search';
    let focus = 11;

    function show(name) {
        screen = name;
        for (const [k, el] of Object.entries(screens)) el.hidden = k !== name;
        const tab = name === 'animal' ? 'search' : name === 'thread' ? 'messages' : name;
        if (TABS.some(([id]) => id === tab)) lastTab = tab;
        tabButtons.forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
        root.setAttribute('aria-label', 'Telefoon: ' + TABS.find(([id]) => id === tab)?.[2]);
        $('.cow-phone-bar h2').textContent = TABS.find(([id]) => id === tab)?.[2] || 'Dieren';
        if (name === 'thread') $('.cow-phone-bar h2').textContent = 'Berichten';
        if (name !== 'search' && name !== 'animal') paintStory(name);
        if (name === 'search' && inputHints.device === 'keyboard') setTimeout(() => open && input.focus(), 50);
        paintFocus();
    }
    function paintFocus() {
        keys.forEach((k, i) => k.classList.toggle('pad-focus', screen === 'search' && i === focus));
    }
    function submit() {
        const number = input.value.replace(/\D/g, '');
        if (!number) {
            $('[data-msg]').textContent = 'Vul een oornummer in.';
            return;
        }
        onSearch?.(number);
    }
    function press(i) {
        const k = KEYS[i];
        if (k === 'Zoek') return submit();
        $('[data-msg]').textContent = '';
        input.value = k === '⌫' ? input.value.slice(0, -1) : (input.value + k).slice(0, 6);
    }

    let thread = null;
    let pending = null;
    let peekTimer = 0;
    let readTimer = 0;
    const times = new Map(); // message index -> time it arrived this session
    const COLORS = { Anna: '#2f5d9a', Bert: '#6b8f3a', Martin: '#b5552c', Aebe: '#7a5aa6', Tiny: '#c0467a' };
    const avatar = (from, attr = '') => `<span class="cow-phone-avatar" ${attr} style="background:${COLORS[from] || '#3d5a7e'}">${esc((from || '?')[0])}</span>`;
    const stamp = i => times.get(i) || '';
    function openThread(from) {
        thread = from;
        open = true;
        root.classList.add('open');
        root.classList.remove('peek');
        pending = null;
        show('thread');
    }
    root.addEventListener('click', e => {
        const row = e.target.closest('[data-thread]');
        if (row) openThread(row.dataset.thread);
        if (e.target.closest('.cow-phone-back')) show('messages');
        if (e.target.closest('.cow-phone-lock') && pending) openThread(pending);
    });

    function paintStory(name) {
        const el = root.querySelector(`[data-list="${name}"]`);
        if (!el) return;
        const data = name === 'thread' ? story?.messages?.() : story?.[name]?.();
        if (name === 'messages') {
            // One row per contact, newest conversation first.
            const threads = new Map();
            (data || []).forEach((m, i) => threads.set(m.from, { from: m.from, last: m, index: i, unread: (threads.get(m.from)?.unread || 0) + (m.unread ? 1 : 0) }));
            const rows = [...threads.values()].sort((a, b) => b.index - a.index);
            el.innerHTML = rows.length
                ? rows.map(t => `<button type="button" class="cow-phone-thread${t.unread ? ' unread' : ''}" data-thread="${esc(t.from)}">${avatar(t.from)}<span><b>${esc(t.from)}</b><small>${esc(t.last.text)}</small></span>${t.unread ? `<i>${t.unread}</i>` : `<em>${esc(stamp(t.index))}</em>`}</button>`).join('')
                : '<p class="cow-phone-empty">Nog geen berichten.</p>';
        } else if (name === 'thread') {
            const list = (data || []).map((m, i) => ({ ...m, i })).filter(m => m.from === thread);
            $('[data-thread-name]').textContent = thread || '';
            $('[data-thread-avatar]').outerHTML = avatar(thread || '?', 'data-thread-avatar');
            const fresh = list.filter(m => m.unread);
            el.innerHTML =
                `<p class="cow-phone-day">Vandaag</p>` +
                list.map(m => `<div class="cow-phone-bubble${fresh.includes(m) ? ' fresh' : ''}" data-i="${m.i}"><p>${esc(m.text)}</p><small>${esc(stamp(m.i))}</small></div>`).join('');
            // New messages arrive the way they do in a chat app: dots, then the text.
            el.querySelectorAll('.cow-phone-bubble.fresh').forEach((b, k) => {
                b.hidden = true;
                const dots = document.createElement('div');
                dots.className = 'cow-phone-typing';
                dots.innerHTML = '<i></i><i></i><i></i>';
                setTimeout(() => {
                    b.before(dots);
                    el.scrollTop = el.scrollHeight;
                }, 250 + k * 1400);
                setTimeout(() => {
                    dots.remove();
                    b.hidden = false;
                    b.classList.add('pop');
                    el.scrollTop = el.scrollHeight;
                }, 1150 + k * 1400);
            });
            el.scrollTop = el.scrollHeight;
            // Mark read once the new bubbles have typed in (marking repaints).
            clearTimeout(readTimer);
            readTimer = setTimeout(() => story?.read?.(), fresh.length ? 1300 + fresh.length * 1400 : 0);
        } else if (name === 'tasks') {
            const { title = 'Taken', items = [] } = data || {};
            $('[data-tasks-title]').textContent = title;
            el.innerHTML = items.length
                ? `<ul class="cow-phone-tasks">${items.map(t => `<li class="${t.state}"><i></i>${esc(t.label)}</li>`).join('')}</ul>`
                : '<p class="cow-phone-empty">Geen taken.</p>';
        } else if (name === 'map') {
            const { locations = [], player = null } = data || {};
            const [x0, z0, x1, z1] = MAP_BOUNDS;
            const W = 100, H = ((z1 - z0) / (x1 - x0)) * 100;
            // North (−z) is up, like the site plan.
            const px = x => ((x - x0) / (x1 - x0)) * W;
            const pz = z => ((z - z0) / (z1 - z0)) * H;
            const rects = locations.map(l => {
                const [a, b, c, d] = l.box;
                const cls = l.unlocked ? (l.current ? 'here' : 'open') : 'locked';
                return `<g class="${cls}"><rect x="${px(a)}" y="${pz(b)}" width="${px(c) - px(a)}" height="${pz(d) - pz(b)}" rx="1.5"/>` +
                    `<text x="${px((a + c) / 2)}" y="${pz((b + d) / 2)}">${esc(l.unlocked ? l.name : '?')}</text></g>`;
            }).join('');
            const me = player ? `<circle class="me" cx="${px(player.x)}" cy="${pz(player.z)}" r="2.2"/>` : '';
            el.innerHTML = `<svg viewBox="0 0 ${W} ${H.toFixed(1)}" preserveAspectRatio="xMidYMid meet">${rects}${me}</svg>`;
        } else if (name === 'found') {
            const list = data || [];
            el.innerHTML = list.length
                ? list.map(f => `<details class="cow-phone-found"><summary><b>${esc(f.title)}</b><small>${esc(f.location)}</small></summary><p>${esc(f.body)}</p></details>`).join('')
                : '<p class="cow-phone-empty">Nog niets ontdekt. Kijk goed rond!</p>';
        }
    }
    function paintBadges() {
        const unread = story?.unread?.() || 0;
        const dot = tabButtons.find(b => b.dataset.tab === 'messages')?.querySelector('i');
        if (!dot) return;
        dot.hidden = !unread;
        dot.textContent = unread > 9 ? '9+' : String(unread);
    }
    function tabStep(delta) {
        const order = TABS.map(([id]) => id);
        const i = order.indexOf(screen === 'animal' ? 'search' : screen);
        show(order[(i + delta + order.length) % order.length]);
    }
    tabButtons.forEach(b => b.addEventListener('click', () => show(b.dataset.tab)));
    window.addEventListener('keydown', e => {
        if (!open || /INPUT|TEXTAREA/.test(e.target.tagName)) return;
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault();
            tabStep(e.key === 'ArrowLeft' ? -1 : 1);
        }
    });

    keys.forEach((b, i) => b.addEventListener('click', () => { focus = i; paintFocus(); press(i); }));
    $('.cow-phone-go').addEventListener('click', submit);
    $('.cow-phone-close').addEventListener('click', () => onClose?.());
    $('.cow-phone-picker').addEventListener('click', () => show('search'));
    input.addEventListener('input', () => {
        input.value = input.value.replace(/\D/g, '').slice(0, 6);
        $('[data-msg]').textContent = '';
    });
    input.addEventListener('keydown', e => {
        if (e.key === 'Enter') submit();
        if (e.key === 'Escape') onClose?.();
        e.stopPropagation();
    });

    return {
        get isOpen() {
            return open;
        },
        get screen() {
            return screen;
        },
        /**
         * A new message: *bzzzt*. With the phone away it slides up like a lock
         * screen with the notification; open, a banner drops in. T opens the chat.
         */
        notify({ from, text, index }) {
            if (Number.isInteger(index)) times.set(index, new Date().toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' }));
            paintBadges();
            if (open) {
                if (screen === 'thread' && thread === from) paintStory('thread');
                else if (screen === 'messages') paintStory('messages');
                root.classList.remove('buzz');
                void root.offsetWidth;
                root.classList.add('buzz');
                return;
            }
            pending = from;
            $('[data-lock-time]').textContent = new Date().toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
            $('[data-notice-avatar]').outerHTML = avatar(from, 'data-notice-avatar');
            $('[data-notice-from]').textContent = from;
            $('[data-notice-text]').textContent = text;
            $('[data-lock-hint]').textContent = inputHints.device === 'gamepad' ? '△ om te openen' : inputHints.device === 'touch' ? 'Tik om te openen' : 'T om te openen';
            root.classList.remove('peek', 'buzz');
            void root.offsetWidth;
            root.classList.add('peek', 'buzz');
            clearTimeout(peekTimer);
            peekTimer = setTimeout(() => root.classList.remove('peek'), 7000);
        },
        get pending() {
            if (root.classList.contains('peek') && pending) return pending;
            // Otherwise the newest unread message still wins over the last tab.
            const unread = (story?.messages?.() || []).filter(m => m.unread);
            return unread.length ? unread[unread.length - 1].from : null;
        },
        openThread,
        /** Story content for the Berichten / Taken / Kaart / Ontdekt tabs. */
        setStory(provider) {
            story = provider;
            paintBadges();
        },
        refresh() {
            paintBadges();
            if (open && screen !== 'search' && screen !== 'animal') paintStory(screen);
        },
        get lastTab() {
            return lastTab;
        },
        openTab(tab) {
            open = true;
            root.classList.add('open');
            if (tab === 'search') {
                input.value = '';
                $('[data-msg]').textContent = '';
            }
            show(tab);
        },
        openSearch() {
            open = true;
            root.classList.add('open');
            input.value = '';
            $('[data-msg]').textContent = '';
            show('search');
        },
        openAnimal() {
            open = true;
            root.classList.add('open');
            scroll.scrollTop = 0;
            show('animal');
        },
        hide() {
            open = false;
            root.classList.remove('open', 'peek');
            input.blur();
        },
        message(text) {
            $('[data-msg]').textContent = text;
        },
        /** The page of a herd cow (cows/herd.js); `barn` is the barn's name. */
        render({ cow, barn }) {
            $('[data-time]').textContent = new Date().toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
            $('[data-reg]').textContent = `Koe ${cow.number}`;
            $('[data-name]').textContent = cow.name;
            const rows = [
                ['Nummer', cow.number],
                ['Stal', barn, 'link'],
                ['Nu', cow.reason || DOING[cow.activity]],
                ['Haarkleur', COAT[cow.coat]],
                ['Geboren', `${cow.born} · ${age(cow.born)}`]
            ].filter(([, v]) => v);
            $('[data-rows]').innerHTML = rows.map(([k, v, cls]) => `<dt>${esc(k)}</dt><dd${cls ? ` class="${cls}"` : ''}>${esc(v)}</dd>`).join('');
        },
        tick() {
            $('[data-time]').textContent = new Date().toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
            if (open && screen === 'map') paintStory('map');
        },
        controller(gp) {
            if (!open) return false;
            if (gp.tabPrev || gp.tabNext) {
                tabStep(gp.tabPrev ? -1 : 1);
                return true;
            }
            if (screen === 'thread') {
                const list = root.querySelector('[data-list="thread"]');
                if (gp.menuMove === 'up' || gp.menuMove === 'down') list.scrollBy({ top: gp.menuMove === 'up' ? -80 : 80, behavior: 'smooth' });
                if (gp.cancel) show('messages');
                return true;
            }
            if (screen === 'messages' && gp.confirm) {
                const first = root.querySelector('[data-thread]');
                if (first) openThread(first.dataset.thread);
                return true;
            }
            if (screen !== 'search' && screen !== 'animal') {
                const list = root.querySelector(`[data-screen="${screen}"] .cow-phone-scroll`);
                if (list && (gp.menuMove === 'up' || gp.menuMove === 'down')) list.scrollBy({ top: gp.menuMove === 'up' ? -80 : 80, behavior: 'smooth' });
                if (gp.menuMove === 'left' || gp.menuMove === 'right') tabStep(gp.menuMove === 'left' ? -1 : 1);
                if (gp.cancel) onClose?.();
                return true;
            }
            if (screen === 'search') {
                const col = focus % 3, row = Math.floor(focus / 3);
                if (gp.menuMove === 'left') focus = row * 3 + Math.max(0, col - 1);
                if (gp.menuMove === 'right') focus = row * 3 + Math.min(2, col + 1);
                if (gp.menuMove === 'up') focus = Math.max(0, row - 1) * 3 + col;
                if (gp.menuMove === 'down') focus = Math.min(3, row + 1) * 3 + col;
                if (gp.menuMove) paintFocus();
                if (gp.confirm) press(focus);
                if (gp.cancel) {
                    if (input.value) press(9);
                    else onClose?.();
                }
            } else {
                if (gp.menuMove === 'up' || gp.menuMove === 'down') scroll.scrollBy({ top: gp.menuMove === 'up' ? -80 : 80, behavior: 'smooth' });
                if (gp.lookY) scroll.scrollTop += gp.lookY * 14;
                if (gp.cancel || gp.confirm) show('search');
            }
            return true;
        }
    };
}
