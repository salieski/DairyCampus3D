import { THREE as T } from '../lib/three.js';

const cache = new WeakMap();
const paint = new T.Color('#cb2428').convertSRGBToLinear();
const steel = new T.Color('#aebbb9').convertSRGBToLinear();
const rubber = new T.Color('#303536').convertSRGBToLinear();

// The supplier CAD export contains one grey vertex colour. Keep the mixing
// surface and overhead trolley steel; paint the outside housing Trioliet red.
export function triomaticGeometry(source) {
    if (cache.has(source)) return cache.get(source);
    const g = source.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    const p = g.attributes.position, normal = g.attributes.normal;
    const colours = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const insideTub = y > 1.05 && Math.abs(x) < 1.25 && (normal.getX(i) * x + normal.getZ(i) * z < -0.02 || normal.getY(i) > 0.65);
        const c = y < 0.24 ? rubber : y > 2.05 || insideTub ? steel : paint;
        c.toArray(colours, i * 3);
    }
    g.setAttribute('color', new T.BufferAttribute(colours, 3));
    cache.set(source, g);
    return g;
}
