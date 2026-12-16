// The hall's front elevation is split across the glass and timber primitives.
// Use the most forward glass face to pick up both gable triangles, leaving
// the timber overhang, side walls and rear louvres on their authored materials.
export function fitHallFacade(hall, glass) {
    if (!hall?.isMesh || !Array.isArray(hall.material)) return;
    const geometry = hall.geometry;
    const { index, attributes: { position } } = geometry;
    const glazing = geometry.groups.find(group => hall.material[group.materialIndex] === glass);
    if (!index || !glazing) return;
    let front = Infinity;
    for (let i = glazing.start; i < glazing.start + glazing.count; i++)
        front = Math.min(front, position.getZ(index.getX(i)));

    const panes = [], rest = [], groups = [];
    let left = -Infinity, right = Infinity;
    for (const {start, count, materialIndex} of geometry.groups) {
        const offset = rest.length;
        for (let i = start; i < start + count; i += 3) {
            const triangle = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
            if (triangle.every(v => Math.abs(position.getZ(v) - front) < .004)) {
                panes.push(...triangle);
                for (const v of triangle) {
                    left = Math.max(left, position.getX(v));
                    right = Math.min(right, position.getX(v));
                }
            } else rest.push(...triangle);
        }
        if (rest.length > offset) groups.push({start: offset, count: rest.length - offset, materialIndex});
    }
    if (!panes.length) return;
    geometry.setIndex(rest.concat(panes));
    geometry.groups = groups;
    geometry.addGroup(rest.length, panes.length, hall.material.length);
    hall.material.push(flutedPanels(glass, left, left - right));
}

function flutedPanels(glass, left, width) {
    const panel = glass.clone();
    panel.name = 'Hall fluted glazing';
    panel.transparent = true;
    panel.opacity = .77;
    // Ink derives outlines from depth. Let the translucent skin mask
    // silhouettes of distant rafters, while still blending their colour.
    panel.depthWrite = true;
    panel.roughness = .42;
    panel.metalness = .24;
    panel.color.set('#93acbd').convertSRGBToLinear();
    panel.envMapIntensity = .85;
    // The triangular infills have timber UVs. Generate one continuous pattern
    // in elevation space instead of letting the ribs turn at the eaves.
    panel.normalMap = null;
    panel.extensions = { derivatives: true };
    panel.customProgramCacheKey = () => 'hall-fluted-glazing-v1';
    panel.onBeforeCompile = shader => {
        shader.uniforms.facadeLeft = { value: left };
        shader.uniforms.facadeWidth = { value: width };
        shader.vertexShader = 'uniform float facadeLeft; varying vec2 vPanel;\n' + shader.vertexShader
            .replace('#include <begin_vertex>', `#include <begin_vertex>
                vPanel = vec2(facadeLeft - position.x, position.y);`);
        shader.fragmentShader = `
            varying vec2 vPanel;
            uniform float facadeWidth;
            float panelLine(float d, float halfWidth, float aa) {
                return 1. - smoothstep(halfWidth-aa, halfWidth+aa, abs(d));
            }
        ` + shader.fragmentShader.replace('#include <normal_fragment_maps>', `
            #include <normal_fragment_maps>
            float x = vPanel.x, y = vPanel.y;
            float aa = max(.001, .5 * fwidth(x));
            float ay = max(.001, .5 * fwidth(y));
            // Clear picture window and lower display bays in the frosted skin.
            vec2 small = abs(vPanel - vec2(8.,1.95)) - vec2(3.2,.95);
            vec2 large = abs(vPanel - vec2(facadeWidth-7.35,1.8)) - vec2(7.15,1.85);
            float reveal = min(max(small.x,small.y), max(large.x,large.y));
            float clearBay = 1.-smoothstep(-aa,aa,reveal);
            float frame = max(panelLine(reveal,.076,max(aa,ay)),
                clearBay * step(15.,x) * panelLine(mod(x-facadeWidth+.2+1.1,2.2)-1.1,.032,aa));
            float seam = panelLine(mod(x+.25,.5)-.25,.015,aa) * (1.-smoothstep(.06,.22,aa));
            float rib = sin(x*125.664) * (1.-smoothstep(.004,.016,aa));
            float haze = (1.-clearBay);
            normal = normalize(normal + mat3(viewMatrix) * vec3(.07*rib*haze,0.,0.));
            roughnessFactor = mix(.16,roughnessFactor,haze);
        `).replace('#include <tonemapping_fragment>', `
            float elevation = smoothstep(0.,8.,y);
            float rail = max(panelLine(y-3.,.024,ay),panelLine(y-5.8,.024,ay));
            gl_FragColor.rgb *= mix(.39,1.04,elevation) * (1.+haze*(.055*rib-.46*seam));
            gl_FragColor.rgb += haze * (rail*.28 + .07*smoothstep(.35,.5,fract(2.*x)));
            gl_FragColor.rgb = mix(gl_FragColor.rgb,vec3(.69,.72,.72),frame);
            gl_FragColor.a = mix(mix(.24,opacity+.09*elevation+.08*seam,haze),1.,frame);
            #include <tonemapping_fragment>
        `);
    };
    return panel;
}
