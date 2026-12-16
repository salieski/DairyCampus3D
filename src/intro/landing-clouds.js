import { THREE as T } from '../lib/three.js';

export function createLandingClouds({ root, N, S, start, state } = {}) {
    const cloudMat = new T.MeshStandardMaterial({
        color: 0xffffff,
        emissive: new T.Color(0x9fb4c4),
        emissiveIntensity: 0.35,
        roughness: 1,
        fog: true
    });
    const puff = new T.IcosahedronGeometry(1, 2);
    const puffs = [];
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    function cloud(center, size) {
        const n = 6 + Math.floor(rnd() * 5);
        for (let i = 0; i < n; i++) {
            const a = rnd() * Math.PI * 2;
            const r = size * (0.2 + rnd() * 0.9);
            const s = size * (0.45 + rnd() * 0.45);
            puffs.push([
                center.x + Math.cos(a) * r,
                center.y + (rnd() - 0.35) * size * 0.35,
                center.z + Math.sin(a) * r * 0.7,
                s,
                s * (0.55 + rnd() * 0.2),
                s
            ]);
        }
    }
    const farFromStart = c => Math.hypot(c.x - start.pos.x, c.z - start.pos.z) > 70 || Math.abs(c.y - start.pos.y) > 45;
    for (let i = 0; i < 60; i++) {
        const c = start.pos
            .clone()
            .addScaledVector(N, (rnd() - 0.65) * 560)
            .addScaledVector(S, (rnd() - 0.5) * 620);
        c.y = 95 + rnd() * 55;
        cloud(c, 16 + rnd() * 16);
    }
    for (let i = 0; i < 40; i++) {
        const c = start.pos
            .clone()
            .addScaledVector(N, (rnd() - 0.8) * 420)
            .addScaledVector(S, (rnd() - 0.5) * 420);
        c.y = 175 + rnd() * 60;
        if (farFromStart(c)) cloud(c, 10 + rnd() * 12);
    }
    for (let i = 0; i < 40; i++) {
        const t = 0.12 + rnd() * 0.45;
        const p = state.path.getPointAt(t);
        const side = (rnd() < 0.5 ? -1 : 1) * (10 + rnd() * 36);
        const c = p
            .clone()
            .addScaledVector(S, side)
            .add(new T.Vector3(0, (rnd() - 0.5) * 14, 0));
        if (c.y < 65 || !farFromStart(c)) continue;
        cloud(c, 7 + rnd() * 9);
    }
    const clouds = new T.InstancedMesh(puff, cloudMat, puffs.length);
    const m4 = new T.Matrix4();
    puffs.forEach(([x, y, z, sx, sy, sz], i) => {
        m4.compose(
            new T.Vector3(x, y, z),
            new T.Quaternion().setFromEuler(new T.Euler(rnd(), rnd() * 6, 0)),
            new T.Vector3(sx, sy, sz)
        );
        clouds.setMatrixAt(i, m4);
    });
    clouds.frustumCulled = false;
    root.add(clouds);
    return {
        clouds
    };
}
