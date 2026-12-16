import './story.css';
import { inputHints } from '../input/input-hints.js';

// DOM layer for free play: banners, the "closed way" notice, the interaction
// prompt, subtitles, the ride and kitchen meters, fades and info cards. It only
// renders what free-play.js tells it; it holds no state of its own.

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function createStoryUi({ onEvent = () => {} } = {}) {
    const emit = (type, detail) => {
        try {
            onEvent(type, detail);
        } catch (error) {
            console.warn('story-ui event', type, error);
        }
    };
    const root = document.createElement('div');
    root.className = 'story-ui';
    root.innerHTML = `
        <div class="story-banner" hidden></div>
        <div class="story-noentry" hidden role="status"><i aria-hidden="true"></i><div><b></b><span></span><small></small></div></div>
        <button type="button" class="story-prompt action-prompt" hidden></button>
        <p class="story-subtitle" hidden><b></b><span></span></p>
        <div class="story-meters" hidden></div>
        <div class="story-fade"></div>
        <section class="story-card" hidden role="dialog" aria-modal="true">
            <h3></h3><p></p><ul></ul><footer></footer>
        </section>
    `;
    document.body.append(root);
    const $ = s => root.querySelector(s);
    const banner = $('.story-banner');
    const prompt = $('.story-prompt');
    const fade = $('.story-fade');
    const card = $('.story-card');
    const subtitle = $('.story-subtitle');
    const meters = $('.story-meters');
    const noEntry = $('.story-noentry');
    let noEntryKey = '';
    let noEntryTimer = 0;
    let bannerTimer = 0;
    let cardClose = null;
    let promptAction = null;

    prompt.addEventListener('click', () => promptAction?.());
    card.addEventListener('click', () => cardClose?.());
    // E / Space / Enter / Esc put the card away (checked before the game sees the key).
    window.addEventListener(
        'keydown',
        e => {
            if (!cardClose || e.repeat || !['KeyE', 'Space', 'Enter', 'Escape'].includes(e.code)) return;
            e.preventDefault();
            e.stopImmediatePropagation();
            cardClose();
        },
        true
    );

    function pop(el) {
        el.classList.remove('pop');
        void el.offsetWidth;
        el.classList.add('pop');
    }

    return {
        banner(text, seconds = 2.6) {
            // "✓ ..." rewards get a two-line card with sparkles; everything else stays a pill.
            const quest = /^✓\s*/.test(text) ? ['GELUKT', text.replace(/^✓\s*/, '')] : null;
            banner.className = 'story-banner' + (quest ? ' quest' : '');
            if (quest) {
                const sparks = Array.from({ length: 12 }, (_, i) => `<i style="--a:${i * 30}deg;--d:${60 + (i % 3) * 26}px"></i>`).join('');
                banner.innerHTML = `<small>${esc(quest[0])}</small><b>${esc(quest[1])}</b>${sparks}`;
            } else banner.textContent = text;
            banner.hidden = false;
            pop(banner);
            emit('banner', text);
            clearTimeout(bannerTimer);
            bannerTimer = setTimeout(() => (banner.hidden = true), (quest ? Math.max(seconds, 3.2) : seconds) * 1000);
        },
        /**
         * Isabel walked into a closed way: { title, text } plus what to do instead.
         * Held while she keeps pushing, gone a moment after she turns away.
         */
        restricted(block, now = '') {
            clearTimeout(noEntryTimer);
            noEntryTimer = setTimeout(() => {
                noEntry.classList.add('out');
                noEntryTimer = setTimeout(() => {
                    noEntry.hidden = true;
                    noEntryKey = '';
                }, 320);
            }, 2400);
            const key = block.title + block.text + now;
            if (key === noEntryKey && !noEntry.hidden) return;
            const fresh = noEntry.hidden;
            noEntryKey = key;
            noEntry.querySelector('b').textContent = block.title;
            noEntry.querySelector('span').textContent = block.text;
            noEntry.querySelector('small').textContent = now ? 'Nu: ' + now : '';
            noEntry.classList.remove('out');
            noEntry.hidden = false;
            if (fresh) {
                pop(noEntry);
                emit('restricted', block.id);
            }
        },
        setPrompt(text, action) {
            promptAction = action || null;
            if (!text) {
                prompt.hidden = true;
                prompt.dataset.text = '';
                return;
            }
            const html = `${inputHints.glyph('interact')}<span class="prompt-label">${esc(text)}</span>`;
            if (prompt.dataset.text !== html) {
                prompt.innerHTML = prompt.dataset.text = html;
                pop(prompt);
                emit('prompt', text);
            }
            prompt.hidden = false;
        },
        /** A line under the picture; null clears it. */
        subtitle(speaker, text) {
            subtitle.hidden = !text;
            if (!text) return;
            subtitle.querySelector('b').textContent = speaker || '';
            subtitle.querySelector('span').textContent = text;
            pop(subtitle);
        },
        /** In-world meters: [{ label, value 0..1, zone: [a, b] | null, centre: bool }]; null hides. */
        setMeters(list) {
            meters.hidden = !list;
            if (!list) return;
            if (meters.children.length !== list.length)
                meters.innerHTML = list.map(() => '<div class="story-meter"><b></b><span><i></i><em></em></span></div>').join('');
            list.forEach((m, i) => {
                const el = meters.children[i];
                el.querySelector('b').textContent = m.label;
                const bar = el.querySelector('i');
                const zone = el.querySelector('em');
                el.classList.toggle('centre', !!m.centre);
                el.classList.toggle('warn', !!m.warn);
                if (m.centre) {
                    bar.style.left = `${50 + Math.max(-1, Math.min(1, m.value)) * 50}%`;
                    bar.style.width = '';
                } else {
                    bar.style.left = '0';
                    bar.style.width = `${Math.max(0, Math.min(1, m.value)) * 100}%`;
                }
                zone.hidden = !m.zone;
                if (m.zone) {
                    zone.style.left = `${m.zone[0] * 100}%`;
                    zone.style.width = `${(m.zone[1] - m.zone[0]) * 100}%`;
                }
            });
        },
        /** Fade to (1) or from (0) black over `seconds`; resolves when done. */
        fade(to, seconds = 0.6) {
            fade.style.transition = `opacity ${seconds}s ease`;
            fade.style.opacity = String(to);
            return new Promise(resolve => setTimeout(resolve, seconds * 1000 + 30));
        },
        showCard(info) {
            card.querySelector('h3').textContent = info.title;
            card.querySelector('p').textContent = info.body;
            card.querySelector('ul').innerHTML = (info.more || []).map(m => `<li>${esc(m)}</li>`).join('');
            card.querySelector('footer').innerHTML = `${inputHints.glyph('interact') || ''} Sluiten`;
            card.hidden = false;
            pop(card);
            emit('card', info.title);
            return new Promise(resolve => {
                cardClose = () => {
                    card.hidden = true;
                    emit('cardClose');
                    cardClose = null;
                    resolve();
                };
            });
        },
        closeCard: () => cardClose?.(),
        get cardOpen() {
            return !card.hidden;
        },
        get root() {
            return root;
        }
    };
}
