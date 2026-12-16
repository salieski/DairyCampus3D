const PAINTERLY_DEFAULTS = {
    scale: 5.5,
    patternSmoothness: 0.08,
    patternRandomness: 0.75,
    colorVariation: 0.035,
    brushStrength: 0.14,
    bumpStrength: 0.1,
    rimColor: 0x14100c,
    rimStrength: 0.18,
    rimSpread: 0.65
};

const PAINTERLY_GLSL = `
vec2 painterlyHash2(vec2 p) {
    p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
    return fract(sin(p) * 43758.5453123);
}
vec2 painterlyVoronoi(vec2 p, float randomness) {
    vec2 cellId = floor(p);
    vec2 localPos = fract(p);
    float minDist = 8.0;
    vec2 minCell = cellId;
    for (int j = -1; j <= 1; j++) {
        for (int i = -1; i <= 1; i++) {
            vec2 neighbor = vec2(float(i), float(j));
            vec2 point = painterlyHash2(cellId + neighbor) * randomness;
            vec2 diff = neighbor + point - localPos;
            float dist = dot(diff, diff);
            if (dist < minDist) {
                minDist = dist;
                minCell = cellId + neighbor;
            }
        }
    }
    return vec2(sqrt(minDist), painterlyHash2(minCell).x);
}
vec3 painterlyTriplanarWeights(vec3 n) {
    vec3 w = pow(abs(n), vec3(4.0));
    return w / max(w.x + w.y + w.z, 1e-4);
}
vec2 painterlyPattern(vec3 worldPos, vec3 worldNormal, float scale, float randomness) {
    vec3 w = painterlyTriplanarWeights(worldNormal);
    vec2 a = painterlyVoronoi(worldPos.yz * scale, randomness);
    vec2 b = painterlyVoronoi(worldPos.xz * scale, randomness);
    vec2 c = painterlyVoronoi(worldPos.xy * scale, randomness);
    return a * w.x + b * w.y + c * w.z;
}
`;

export function applyPainterlyShader(material, T, options = {}) {
    if (!material || (!material.isMeshStandardMaterial && !material.isMeshPhysicalMaterial)) return material;
    if (material.userData.authoredSurface || material.userData.landscapeSurface || material.userData.interiorGlass || material.userData.ventilationMesh) return material;
    if (material.userData.painterly) return material;
    const opts = { ...PAINTERLY_DEFAULTS, ...options };
    material.userData.painterly = true;

    const uniforms = {
        uPatternScale: { value: opts.scale },
        uPatternSmoothness: { value: opts.patternSmoothness },
        uPatternRandomness: { value: T.MathUtils.clamp(opts.patternRandomness, 0, 1) },
        uColorVariation: { value: opts.colorVariation },
        uBrushStrength: { value: opts.brushStrength },
        uBumpStrength: { value: opts.bumpStrength },
        uRimColor: { value: new T.Color(opts.rimColor) },
        uRimStrength: { value: opts.rimStrength },
        uRimSpread: { value: opts.rimSpread }
    };
    material.userData.painterlyUniforms = uniforms;

    const previous = material.onBeforeCompile;
    material.onBeforeCompile = shader => {
        if (previous) previous(shader);
        Object.assign(shader.uniforms, uniforms);
        material.userData.painterlyShader = shader;

        shader.vertexShader = shader.vertexShader
            .replace(
                '#include <common>',
                'varying vec3 vPainterlyWorldPos;\nvarying vec3 vPainterlyWorldNormal;\n#include <common>'
            )
            .replace(
                '#include <skinnormal_vertex>',
                '#include <skinnormal_vertex>\n\tvPainterlyWorldNormal = normalize((modelMatrix * vec4(objectNormal, 0.0)).xyz);'
            )
            .replace(
                '#include <skinning_vertex>',
                '#include <skinning_vertex>\n\tvPainterlyWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;'
            );

        shader.fragmentShader = shader.fragmentShader
            .replace(
                '#include <common>',
                `varying vec3 vPainterlyWorldPos;
varying vec3 vPainterlyWorldNormal;
uniform float uPatternScale;
uniform float uPatternSmoothness;
uniform float uPatternRandomness;
uniform float uColorVariation;
uniform float uBrushStrength;
uniform float uBumpStrength;
uniform vec3 uRimColor;
uniform float uRimStrength;
uniform float uRimSpread;
${PAINTERLY_GLSL}
#include <common>`
            )
            .replace(
                '#include <map_fragment>',
                `#include <map_fragment>
{
    vec2 painterlyCell = painterlyPattern(vPainterlyWorldPos, normalize(vPainterlyWorldNormal), uPatternScale, uPatternRandomness);
    float painterlyShade = smoothstep(uPatternSmoothness, uPatternSmoothness + 0.35, painterlyCell.x);
    diffuseColor.rgb *= mix(1.0 - uColorVariation, 1.0 + uColorVariation, painterlyCell.y);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * mix(0.82, 1.12, painterlyShade), uBrushStrength);
}`
            )
            .replace(
                '#include <normal_fragment_maps>',
                `#include <normal_fragment_maps>
{
    vec2 painterlyBump = painterlyPattern(vPainterlyWorldPos * 1.6, normalize(vPainterlyWorldNormal), uPatternScale * 1.6, uPatternRandomness);
    vec2 painterlyOffset = (vec2(painterlyBump.y, fract(painterlyBump.y * 9.17)) - 0.5) * uBumpStrength * 0.18;
    normal = normalize(normal + vec3(painterlyOffset, 0.0));
}`
            )
            .replace(
                'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + reflectedLight.directSpecular + reflectedLight.indirectSpecular + totalEmissiveRadiance;',
                `vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + reflectedLight.directSpecular + reflectedLight.indirectSpecular + totalEmissiveRadiance;
{
    float painterlyFresnel = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 2.0);
    vec2 painterlyRimCell = painterlyPattern(vPainterlyWorldPos * 0.6, normalize(vPainterlyWorldNormal), uPatternScale * 0.6, uPatternRandomness);
    float painterlyRim = smoothstep(uRimSpread, 1.0, painterlyFresnel) * step(0.5, painterlyRimCell.y);
    outgoingLight = mix(outgoingLight, uRimColor, painterlyRim * uRimStrength);
}`
            );
    };
    material.needsUpdate = true;
    return material;
}

export function paintPainterly(root, T, options = {}) {
    if (!root) return;
    root.traverse(obj => {
        if (!obj.isMesh || !obj.material) return;
        const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const material of materials) applyPainterlyShader(material, T, options);
    });
}
