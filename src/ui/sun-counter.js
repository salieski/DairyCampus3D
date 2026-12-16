import './sunshine.css';

// Top-left "Shine" counter: one sun per finished minigame, Sunshine style.
const SHINE = `
<svg class="sun-shine" viewBox="-50 -50 100 100" aria-hidden="true">
  <g fill="#ffd83a" stroke="#141d7a" stroke-width="4" stroke-linejoin="round">
    <path d="${Array.from({ length: 16 }, (_, i) => {
        const a = (i * Math.PI) / 8 - Math.PI / 2;
        const r = i % 2 ? 30 : 47;
        return `${i ? 'L' : 'M'}${(r * Math.cos(a)).toFixed(1)} ${(r * Math.sin(a)).toFixed(1)}`;
    }).join(' ')}Z"/>
    <circle r="27" fill="#ffe97a"/>
  </g>
  <ellipse cx="-9" cy="-4" rx="4.5" ry="8" fill="#141d7a"/>
  <ellipse cx="9" cy="-4" rx="4.5" ry="8" fill="#141d7a"/>
  <ellipse cx="-8" cy="-7" rx="1.6" ry="2.6" fill="#fff"/>
  <ellipse cx="10" cy="-7" rx="1.6" ry="2.6" fill="#fff"/>
</svg>`;

export function createSunCounter() {
    const el = document.createElement('div');
    el.id = 'sun-counter';
    el.setAttribute('role', 'status');
    el.innerHTML = `${SHINE}<span class="sun-times">×</span><span class="sun-count">0</span><span class="sun-total">/0</span>`;
    document.body.append(el);
    const count = el.querySelector('.sun-count');
    const total = el.querySelector('.sun-total');
    return {
        el,
        set(done, of, bump = false) {
            count.textContent = String(done);
            total.textContent = '/' + of;
            el.setAttribute('aria-label', `${done} van ${of} minigames gehaald`);
            if (bump) {
                el.classList.remove('bump');
                void el.offsetWidth;
                el.classList.add('bump');
            }
        }
    };
}
