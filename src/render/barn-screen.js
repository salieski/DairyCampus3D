import { THREE as T } from '../lib/three.js';

// The side curtains are thin closed boxes. Draw only the outward face on
// each side of the barn so the weave doesn't double up at grazing angles.
export function barnScreen() {
    const screen = new T.MeshStandardMaterial({
        name: 'Woven side ventilation', color: new T.Color('#494a40').convertSRGBToLinear(),
        roughness: 1, transparent: true, depthWrite: false, side: T.FrontSide
    });
    screen.userData.keepStandard = true;
    screen.userData.ventilationMesh = true;
    screen.extensions = { derivatives: true };
    screen.onBeforeCompile = shader => {
        shader.vertexShader = 'varying vec2 vWeave;\n' + shader.vertexShader.replace(
            '#include <begin_vertex>', `#include <begin_vertex>
            vWeave = (modelMatrix * vec4(transformed,1.)).zy;`);
        shader.fragmentShader = 'varying vec2 vWeave;\n' + shader.fragmentShader.replace(
            '#include <color_fragment>', `#include <color_fragment>
            // Fade each thread direction to its average coverage below pixel resolution.
            vec2 grid = vWeave / vec2(.032,.024);
            vec2 aa = max(fwidth(grid)*.5, vec2(.001));
            vec2 dist = abs(fract(grid)-.5);
            vec2 thread = 1.-smoothstep(vec2(.094)-aa,vec2(.094)+aa,dist);
            thread = mix(thread,vec2(.188),smoothstep(.10,.36,aa));
            diffuseColor.a = 1.-(1.-thread.x)*(1.-thread.y);`);
    };
    return screen;
}
