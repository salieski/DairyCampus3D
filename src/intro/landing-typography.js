import { THREE as T } from '../lib/three.js';

export function createLandingTypography({ font, backOut, srgb } = {}) {
    const glyphCache = new Map();
    function glyphGeometry(ch, size, depth) {
        const key = ch + size + '|' + depth;
        if (!glyphCache.has(key)) {
            const g = new T.TextGeometry(ch, {
                font,
                size,
                height: depth,
                curveSegments: 4,
                bevelEnabled: true,
                bevelThickness: depth * 0.22,
                bevelSize: size * 0.028,
                bevelSegments: 2
            });
            g.computeBoundingBox();
            const cx = (g.boundingBox.min.x + g.boundingBox.max.x) / 2;
            g.translate(-cx, -size * 0.5, -depth / 2);
            g.userData.cx = cx;
            glyphCache.set(key, g);
        }
        return glyphCache.get(key);
    }

    function blockText(text, { size, depth = size * 0.42, face, side, spacing = 0.06, seed = 1 }) {
        const group = new T.Group();
        group.name = '3D text · ' + text;
        const faceMat = new T.MeshStandardMaterial({
            color: srgb(face),
            emissive: srgb(face).multiplyScalar(0.28),
            roughness: 0.35,
            metalness: 0.12,
            transparent: true
        });
        const sideMat = new T.MeshStandardMaterial({
            color: srgb(side),
            emissive: srgb(side).multiplyScalar(0.2),
            roughness: 0.55,
            metalness: 0.05,
            transparent: true
        });
        const scale = size / font.data.resolution;
        const letters = [];
        let x = 0;
        let s = seed * 9301 + 49297;
        const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
        for (const ch of text) {
            const glyph = font.data.glyphs[ch] || font.data.glyphs['?'];
            if (ch !== ' ') {
                const g = glyphGeometry(ch, size, depth);
                const m = new T.Mesh(g, [faceMat, sideMat]);
                m.userData.home = new T.Vector3(x + g.userData.cx, 0, 0);
                m.userData.burst = new T.Vector3(rnd() * 2 - 1, rnd() * 1.6 - 0.4, 1.2 + rnd() * 1.5).normalize();
                m.userData.spin = new T.Vector3(rnd() * 6 - 3, rnd() * 6 - 3, rnd() * 4 - 2);
                letters.push(m);
                group.add(m);
            }
            x += glyph.ha * scale + size * spacing;
        }
        const width = x - size * spacing;
        letters.forEach(m => {
            m.userData.home.x -= width / 2;
            m.position.copy(m.userData.home);
        });
        group.userData = { letters, faceMat, sideMat, width, size, mode: 'hidden', t: 0 };
        group.visible = false;
        return group;
    }

    function play(group, mode) {
        group.userData.mode = mode;
        group.userData.t = 0;
        group.visible = true;
    }

    function animateText(group, dt) {
        const u = group.userData;
        if (u.mode === 'hidden') return;
        u.t += dt;
        const n = u.letters.length;
        let alive = false;
        u.letters.forEach((m, i) => {
            const home = m.userData.home;
            if (u.mode === 'in' || u.mode === 'shown') {
                const d = i * 0.045;
                const k = u.mode === 'shown' ? 1 : T.MathUtils.clamp((u.t - d) / 0.75, 0, 1);
                const b = k === 0 ? 0 : backOut(k);
                m.position.set(home.x, home.y + (1 - b) * u.size * 1.6, home.z + (1 - k) * u.size * 2);
                m.rotation.set((1 - b) * 1.6, 0, (1 - k) * 0.3 * (i % 2 ? 1 : -1));
                m.scale.setScalar(Math.max(0.001, b));
                if (k < 1) alive = true;
            } else if (u.mode === 'out') {
                const d = (n - i) * 0.012;
                const k = Math.max(0, u.t - d);
                const v = m.userData.burst;
                const dist = k * (8 + 18 * k) * u.size;
                m.position.set(home.x + v.x * dist, home.y + v.y * dist, home.z + v.z * dist);
                m.rotation.set(m.userData.spin.x * k, m.userData.spin.y * k, m.userData.spin.z * k);
                m.scale.setScalar(Math.max(0.001, 1 - k * 0.35));
                if (k < 1.1) alive = true;
            }
        });
        if (u.mode === 'in') {
            u.faceMat.opacity = u.sideMat.opacity = Math.min(1, u.t * 3);
            if (!alive) u.mode = 'shown';
        } else if (u.mode === 'out') {
            u.faceMat.opacity = u.sideMat.opacity = Math.max(0, 1 - u.t * 1.1);
            if (!alive || u.t > 1.2) {
                u.mode = 'hidden';
                group.visible = false;
            }
        } else {
            u.faceMat.opacity = u.sideMat.opacity = 1;
        }
    }

    function chevron(color) {
        const shape = new T.Shape();
        shape.moveTo(-0.55, 0.25);
        shape.lineTo(0, -0.3);
        shape.lineTo(0.55, 0.25);
        shape.lineTo(0.55, 0.02);
        shape.lineTo(0, -0.53);
        shape.lineTo(-0.55, 0.02);
        shape.closePath();
        const g = new T.ExtrudeGeometry(shape, {
            depth: 0.18,
            bevelEnabled: true,
            bevelThickness: 0.04,
            bevelSize: 0.03,
            bevelSegments: 2
        });
        g.translate(0, 0, -0.09);
        const m = new T.Mesh(
            g,
            new T.MeshStandardMaterial({
                color: srgb(color),
                emissive: srgb(color).multiplyScalar(0.3),
                roughness: 0.35,
                transparent: true
            })
        );
        return m;
    }
    return {
        blockText,
        play,
        animateText,
        chevron
    };
}
