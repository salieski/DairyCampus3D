import { THREE as T } from '../lib/three.js';
import { robotInstance } from './barn-robots.js';
import { dressingMaterial } from './campus-dressing.js';

// Exos: the self-driving grass harvester, after the campus photos. The model is
// assets/robots/exos.glb, from assets/robots/exos.blend: a boxy machine on a black
// skirt with foam bumpers, red corrugated container sides, a black nose with the
// oval logo (material `*_Decal`) and two GPS masts.
// Origin at ground level, +X forward. About 4.9 m long with bumpers, 2.45 m
// wide over the bumpers, 2.45 m to the rails and 2.9 m to the GPS caps.

export const EXOS_GLB = 'exos.glb';

/** An Exos group now; its model is added when it has loaded (`userData.loaded`). */
export function buildExos() {
    const g = new T.Group();
    g.name = 'Exos';
    g.userData.footprint = { length: 4.85, width: 2.45, height: 2.9, centreX: 0.02 };
    g.userData.loaded = robotInstance(EXOS_GLB)
        .then(model => {
            model.traverse(o => {
                if (!o.isMesh) return;
                o.castShadow = o.receiveShadow = true;
                o.material = Array.isArray(o.material) ? o.material.map(dressingMaterial) : dressingMaterial(o.material);
                if (/_Decal$/.test([].concat(o.material)[0]?.name || '')) o.castShadow = false;
            });
            g.add(model);
            return g;
        })
        .catch(error => {
            console.warn('Exos model unavailable', error);
            return g;
        });
    return g;
}
