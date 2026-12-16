const VERTEX_PARS = 'varying vec3 vLawnWorld;\n';
const VERTEX = '\n\tvLawnWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;';
const FRAGMENT_PARS = `varying vec3 vLawnWorld;
float lawnHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float lawnNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(lawnHash(i), lawnHash(i + vec2(1.0, 0.0)), f.x),
               mix(lawnHash(i + vec2(0.0, 1.0)), lawnHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
`;
const FRAGMENT = `
	{
		vec2 lawnP = vLawnWorld.xz;
		float lawnN = lawnNoise(lawnP / 58.0) * 0.65 + lawnNoise(lawnP / 17.0 + 3.7) * 0.35;
		float lawnS = smoothstep(0.2, 0.8, lawnN) * 2.0;
		float band = (floor(lawnS) + smoothstep(0.35, 0.65, fract(lawnS))) / 2.0;
		diffuseColor.rgb *= mix(vec3(0.86, 0.9, 0.8), vec3(1.0, 1.0, 0.9), band) * vec3(0.88, 0.9, 0.78);
	}`;

export function addLawnVariation(material) {
    if (!material || material.userData.lawnVariation) return material;
    material.userData.lawnVariation = true;
    material.onBeforeCompile = shader => {
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', VERTEX_PARS + '#include <common>')
            .replace('#include <project_vertex>', '#include <project_vertex>' + VERTEX);
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', FRAGMENT_PARS + '#include <common>')
            .replace('#include <map_fragment>', '#include <map_fragment>' + FRAGMENT);
    };
    material.customProgramCacheKey = () => 'lawn-variation';
    material.needsUpdate = true;
    return material;
}
