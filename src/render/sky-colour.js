// A single sky for the dome and the reflected view in campus water.
export const SKY_COLOUR = `
uniform sampler2D cloudNoise;
uniform float wind, cloudCover;
float cloudDensity(vec2 p) {
    vec2 uv = p / 128.;
    return .52 * texture2D(cloudNoise, uv).r
         + .27 * texture2D(cloudNoise, uv * 2.13 + .31).r
         + .14 * texture2D(cloudNoise, uv * 4.37 + .53).r
         + .07 * texture2D(cloudNoise, uv * 8.81 + .79).r;
}
uniform vec3 topColor;
uniform vec3 midColor;
uniform vec3 horizonColor;
uniform vec3 sunDir;
vec3 skyColour(vec3 dir) {
    float h = dir.y;
    vec3 sky;
    if (h >= 0.0) {
        float t = pow(h, 0.45);
        sky = mix(horizonColor, midColor, t);
        if (h > 0.12) {
            float t2 = pow((h - 0.12) / 0.88, 1.25);
            sky = mix(sky, topColor, t2);
        }
    } else {
        float t = pow(clamp(-h * 5.0, 0.0, 1.0), 0.6);
        sky = mix(horizonColor, vec3(0.65, 0.70, 0.71), t);
    }
    float d = max(dot(dir, normalize(sunDir)), 0.0);
    float halo = pow(d, 26.0) * 0.30 + pow(d, 5.0) * 0.10;
    float disc = smoothstep(0.9975, 0.9990, d);
    sky += vec3(1.0, 0.93, 0.78) * halo;
    sky = mix(sky, vec3(1.0, 0.97, 0.88), disc * 0.85);
    vec2 plane = dir.xz / max(.09, h + .08);
    float cloud = cloudDensity(plane * vec2(2.6, 3.8) + vec2(wind, 2.7));
    float amount = smoothstep(.44, .68, cloud) * smoothstep(.0, .14, h);
    vec3 light = mix(vec3(.78,.82,.84), vec3(.98,.97,.94), smoothstep(.47,.73,cloud));
    sky = mix(sky, light, cloudCover * amount * .88);
    return sky;
}
`;
