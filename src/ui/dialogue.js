import './sunshine.css';
import './conversation.css';
import { wrapLines, paginate } from './dialogue-text.js';

const FONT_FAMILY = 'Fredoka, "Baloo 2", "Arial Rounded MT Bold", Inter, sans-serif';
// Unhurried, like Sunshine: letters at a readable pace, real pauses at
// punctuation, and a finished page stays up a moment before a press moves on.
const TYPE_SPEED = 44;
const PAUSES = { ',': 0.09, '.': 0.19, '!': 0.19, '?': 0.19, '…': 0.7, ':': 0.3 };
const READ_DELAY = 0.13; // seconds a typed-out page must be visible
const PAGE_TURN = 0.08; // pause between pages
const ALLOWED_KEYS = new Set(['F11', 'F12']);

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const el = (tag, attrs = {}, ns = null) => {
    const node = ns ? document.createElementNS(ns, tag) : document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    return node;
};

function createVoice(isMuted) {
    let ctx = null;
    let lastAt = 0;
    return function blip(pitch = 1) {
        if (isMuted?.()) return;
        try {
            ctx ||= new (window.AudioContext || window.webkitAudioContext)();
            if (ctx.state === 'suspended') ctx.resume();
            const now = ctx.currentTime;
            if (now - lastAt < 0.05) return;
            lastAt = now;
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.value = (190 + Math.random() * 90) * pitch;
            osc.frequency.exponentialRampToValueAtTime(osc.frequency.value * 0.8, now + 0.05);
            gain.gain.setValueAtTime(0.0001, now);
            gain.gain.exponentialRampToValueAtTime(0.03, now + 0.006);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
            osc.connect(gain).connect(ctx.destination);
            osc.start(now);
            osc.stop(now + 0.06);
        } catch {}
    };
}

function createDialogue() {
    let isMuted = () => false;
    let blip = createVoice(() => isMuted());
    let root = null,
        banner = null,
        message = null,
        choiceBox = null,
        choiceBubble = null;
    let current = null;
    let closedAt = -Infinity;
    let opening = 0;
    const listeners = new Set();
    let measureCtx = null;

    const input = { confirm: false, back: false, up: false, down: false };

    function fontSize() {
        return innerWidth < 560 ? 19 : 25;
    }
    function font() {
        return `italic 600 ${fontSize()}px ${FONT_FAMILY}`;
    }
    function measure(text) {
        measureCtx ||= document.createElement('canvas').getContext('2d');
        measureCtx.font = font();
        return measureCtx.measureText(text).width;
    }

    function build() {
        if (root) return;
        root = el('div', { class: 'sun-dialogue campus-chat', hidden: '' }, null);
        banner = el('div', { class: 'sun-banner' }, null);
        message = el('div', { class: 'chat-text' }, null);
        banner.append(message);
        const live = el('p', { class: 'sun-live', 'aria-live': 'polite' }, null);
        choiceBox = el('div', { class: 'sun-choice-anchor', hidden: '' }, null);
        choiceBubble = el('div', { class: 'sun-choice', role: 'listbox' }, null);
        choiceBox.append(choiceBubble);
        root.append(banner, choiceBox, live);
        root.addEventListener('pointerdown', (e) => {
            if (!current) return;
            const option = e.target.closest?.('.sun-option');
            e.preventDefault();
            if (option) {
                current.choiceIndex = Number(option.dataset.index);
                paintChoice();
                pick();
            } else advance();
        });
        document.body.append(root);
        window.addEventListener('keydown', onKey, true);
    }

    // The game keeps running during a conversation: walking and looking keys go
    // to the game, except while a Ja/Nee choice is up (they pick an answer then).
    const MOVE_KEYS = new Set([
        'KeyW',
        'KeyA',
        'KeyS',
        'KeyD',
        'ArrowUp',
        'ArrowDown',
        'ArrowLeft',
        'ArrowRight',
        'ShiftLeft',
        'ShiftRight',
        'KeyQ'
    ]);
    function onKey(e) {
        if (!current || ALLOWED_KEYS.has(e.code)) return;
        if (MOVE_KEYS.has(e.code) && !current.pages[current.page]?.ask) return;
        e.stopImmediatePropagation();
        e.preventDefault();
        if (e.repeat) return;
        if (['KeyE', 'Space', 'Enter', 'NumpadEnter'].includes(e.code)) input.confirm = true;
        else if (e.code === 'Escape' || e.code === 'Backspace') input.back = true;
        else if (['KeyW', 'ArrowUp', 'KeyA', 'ArrowLeft'].includes(e.code)) input.up = true;
        else if (['KeyS', 'ArrowDown', 'KeyD', 'ArrowRight'].includes(e.code)) input.down = true;
    }

    function layout() {
        const name = el('strong', { class: 'chat-speaker' }, null);
        name.textContent = current.speaker;
        const role = el('span', {}, null);
        role.textContent = current.job;
        name.append(role);
        current.nextMark = el('span', { class: 'chat-next' }, null);
        current.nextMark.textContent = '›';
        banner.replaceChildren(name, message, current.nextMark);
        const page = current.pages[current.page];
        message.replaceChildren();
        const shown = el('span', {}, null),
            hidden = el('span', {}, null);
        hidden.style.visibility = 'hidden';
        message.append(shown, hidden);
        current.text = { shown, hidden, line: page.lines.join(' ') };
        root.querySelector('.sun-live').textContent = current.text.line;
    }

    function paintText() {
        const page = current.pages[current.page];
        const { shown, hidden, line } = current.text;
        const n = Math.floor(current.shown);
        const done = n >= page.length;
        shown.textContent = done ? line : line.slice(0, n);
        hidden.textContent = done ? '' : line.slice(n);
        current.nextMark.classList.toggle('visible', done && !page.ask);
    }

    function paintChoice() {
        choiceBox.querySelectorAll('.sun-option').forEach((o, i) => {
            o.classList.toggle('selected', i === current.choiceIndex);
            o.setAttribute('aria-selected', String(i === current.choiceIndex));
        });
    }

    function showChoice(options) {
        choiceBubble.replaceChildren(
            ...options.map((label, i) => {
                const o = el('div', { class: 'sun-option', role: 'option', 'data-index': i }, null);
                o.innerHTML = `<span class="sun-cursor">▶</span><span></span>`;
                o.lastChild.textContent = label;
                return o;
            })
        );
        choiceBox.hidden = false;
        choiceBubble.classList.remove('pop');
        void choiceBubble.offsetWidth;
        choiceBubble.classList.add('pop');
        paintChoice();
    }

    function startPage(index) {
        current.page = index;
        current.shown = 0;
        current.wait = index > 0 ? PAGE_TURN : 0.12;
        current.doneAt = null;
        choiceBox.hidden = true;
        layout();
        paintText();
        banner.classList.remove('boing');
        root.classList.remove('page-done');
        void banner.offsetWidth;
        banner.classList.add('boing');
        emit('page');
    }

    function finishTyping() {
        current.shown = current.pages[current.page].length;
        current.doneAt = current.age;
        root.classList.add('page-done');
        paintText();
        const ask = current.pages[current.page].ask;
        if (ask) showChoice(ask);
    }

    function advance() {
        if (!current || current.age < 0.3) return;
        const page = current.pages[current.page];
        if (current.shown < page.length) return finishTyping();
        if (current.age - (current.doneAt ?? current.age) < READ_DELAY) return;
        if (page.ask) return pick();
        if (current.page + 1 < current.pages.length) startPage(current.page + 1);
        else close(null);
    }

    function pick() {
        const page = current?.pages[current.page];
        if (!page?.ask || current.shown < page.length) return;
        choiceBox.querySelector('.sun-option.selected')?.classList.add('picked');
        const index = current.choiceIndex;
        emit('choice', index);
        close(index, 0.06);
    }

    function close(result, delay = 0) {
        if (!current || current.closing) return;
        current.closing = true;
        const finished = current;
        root.classList.add('leaving');
        setTimeout(
            () => {
                if (current === finished) {
                    root.hidden = true;
                    root.classList.remove('leaving');
                    document.body.classList.remove('dialogue-active');
                    current = null;
                    closedAt = performance.now();
                    emit('close', result);
                }
                finished.resolve(result);
            },
            180 + delay * 1000
        );
    }

    function emit(type, value) {
        for (const fn of listeners) fn(type, value, current);
    }

    function takeInput() {
        const taken = { ...input };
        input.confirm = input.back = input.up = input.down = false;
        return taken;
    }

    return {
        attach(options = {}) {
            if (options.isMuted) isMuted = options.isMuted;
        },
        /**
         * Show a conversation. `lines` are strings; `ask` is an optional question
         * shown last with `options`. Resolves to the chosen option index, or null.
         */
        async talk({
            hatch = false,
            job = '',
            speaker = '',
            anchor = null,
            lines = [],
            ask = null,
            options = ['Ja', 'Nee'],
            voice = 1,
            cancelIndex = null
        } = {}) {
            build();
            if (current) {
                const replaced = current;
                current = null;
                replaced.resolve(null);
            }
            opening++;
            await Promise.race([document.fonts?.load?.(font()).catch(() => {}), new Promise((r) => setTimeout(r, 400))]);
            const maxWidth = Math.min(520, innerWidth - 100) * 0.92;
            const pages = [];
            for (const text of lines) for (const page of paginate(wrapLines(text, measure, maxWidth))) pages.push({ lines: page });
            if (ask) {
                const askPages = paginate(wrapLines(ask, measure, maxWidth));
                askPages.forEach((page, i) => pages.push({ lines: page, ask: i === askPages.length - 1 ? options : null }));
            }
            for (const p of pages) p.length = p.lines.join(' ').length;
            opening--;
            if (current) {
                const replaced = current;
                current = null;
                replaced.resolve(null);
            }
            return new Promise((resolve) => {
                current = {
                    speaker,
                    hatch,
                    job,
                    anchor,
                    pages,
                    resolve,
                    voice,
                    cancelIndex: cancelIndex ?? (ask ? options.length - 1 : null),
                    choiceIndex: 0,
                    page: 0,
                    shown: 0,
                    wait: 0,
                    age: 0,
                    closing: false
                };
                input.confirm = input.back = input.up = input.down = false;
                root.hidden = false;
                root.classList.toggle('at-hatch', hatch);
                root.classList.remove('leaving');
                document.body.classList.add('dialogue-active');
                startPage(0);

                banner.classList.remove('enter');
                void banner.offsetWidth;
                banner.classList.add('enter');
                emit('open');
            });
        },
        /** Feed a sampled controller frame (see controller.js). */
        controller(gp) {
            if (!current || !gp) return;
            if (gp.confirm || gp.interact) input.confirm = true;
            if (gp.cancel) input.back = true;
            if (gp.menuMove === 'up' || gp.menuMove === 'left') input.up = true;
            if (gp.menuMove === 'down' || gp.menuMove === 'right') input.down = true;
        },
        update(dt) {
            if (!current || current.closing) return;
            current.age += dt;
            const page = current.pages[current.page];
            const { confirm, back, up, down } = takeInput();
            if (current.shown < page.length) {
                current.wait -= dt;
                if (current.wait <= 0) {
                    const before = Math.floor(current.shown);
                    current.shown = Math.min(page.length, current.shown + dt * TYPE_SPEED);
                    const flat = current.text.line;
                    for (let i = before; i < Math.floor(current.shown); i++) {
                        const ch = flat[i];
                        if (PAUSES[ch]) current.wait = PAUSES[ch];
                        if (ch === '!' || ch === '?') emit('punct', ch);
                        if (/[a-z0-9]/i.test(ch) && i % 2 === 0) {
                            blip(current.voice);
                            emit('syllable');
                        }
                        if (current.wait > 0) {
                            current.shown = i + 1;
                            break;
                        }
                    }
                    paintText();
                    if (current.shown >= page.length) {
                        current.doneAt ??= current.age;
                        root.classList.add('page-done');
                        if (page.ask) showChoice(page.ask);
                    }
                }
            }
            if (page.ask && current.shown >= page.length && (up || down)) {
                const n = page.ask.length;
                current.choiceIndex = (current.choiceIndex + (down ? 1 : n - 1)) % n;
                paintChoice();
                blip(current.voice * 1.4);
            }
            if (confirm) advance();
            else if (back && current.age > 0.2) {
                if (page.ask && current.shown >= page.length && current.cancelIndex !== null) {
                    current.choiceIndex = current.cancelIndex;
                    paintChoice();
                    pick();
                } else close(current.cancelIndex);
            }
        },
        on(fn) {
            listeners.add(fn);
            return () => listeners.delete(fn);
        },
        close: () => close(null),
        isOpen: () => !!current || opening > 0,
        /** A Ja/Nee question is up (it takes the stick and the arrow keys). */
        hasChoice: () => !!current?.pages[current.page]?.ask,
        /** True for a short moment after closing so the closing key press can't reopen a talk. */
        isCoolingDown: () => performance.now() - closedAt < 350,
        get speaking() {
            return !!current && !current.closing && current.shown < current.pages[current.page].length;
        },
        get anchor() {
            return current?.anchor || null;
        },
        get speaker() {
            return current?.speaker || '';
        },
        state: () =>
            current
                ? {
                      speaker: current.speaker,
                      page: current.page,
                      pages: current.pages.length,
                      text: current.pages[current.page].lines.join(' '),
                      typed: current.shown >= current.pages[current.page].length,
                      choice:
                          current.pages[current.page].ask && current.shown >= current.pages[current.page].length
                              ? current.choiceIndex
                              : null
                  }
                : null
    };
}

export const dialogue = createDialogue();
