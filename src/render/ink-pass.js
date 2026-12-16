import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';
import { THREE as T } from '../lib/three.js';

const VERT = `
varying vec2 vUv;
void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const FRAG = `
#include <packing>
varying vec2 vUv;
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform vec2 uTexel;
uniform float uNear;
uniform float uFar;
uniform mat4 uProjInv;
uniform float uInk;
uniform float uWidth;
uniform float uTime;
uniform vec3 uInkColor;
uniform vec3 uPaper;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

vec3 viewPos(vec2 uv, float depth) {
    vec4 clip = vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
    vec4 v = uProjInv * clip;
    return v.xyz / v.w;
}
vec3 viewNormal(vec2 uv, float depth) {
    vec2 right = uv + vec2(uTexel.x, 0.0);
    vec2 up = uv + vec2(0.0, uTexel.y);
    vec3 c = viewPos(uv, depth);
    vec3 r = viewPos(right, texture2D(tDepth, right).x);
    vec3 u = viewPos(up, texture2D(tDepth, up).x);
    return normalize(cross(r - c, u - c));
}

void main() {
    vec4 base = texture2D(tColor, vUv);
    float depth = texture2D(tDepth, vUv).x;
    float z = -perspectiveDepthToViewZ(depth, uNear, uFar);
    bool sky = depth >= 0.99999;
    const vec3 W = vec3(0.299, 0.587, 0.114);

    float ink = 0.0, wet = 0.0;
    if (!sky && z < 300.0) {
        float brush = 0.8 + 0.4 * noise(vUv * vec2(16.0, 12.0));
        vec2 o = uTexel * uWidth * brush;
        vec2 rightUv = vUv + vec2(o.x, 0.0), upUv = vUv + vec2(0.0, o.y);
        float rightDepth = texture2D(tDepth, rightUv).x;
        float upDepth = texture2D(tDepth, upUv).x;
        float zr = -perspectiveDepthToViewZ(rightDepth, uNear, uFar);
        float zu = -perspectiveDepthToViewZ(upDepth, uNear, uFar);
        float zl = -perspectiveDepthToViewZ(texture2D(tDepth, vUv - vec2(o.x, 0.0)).x, uNear, uFar);
        float zd = -perspectiveDepthToViewZ(texture2D(tDepth, vUv - vec2(0.0, o.y)).x, uNear, uFar);
        // Reciprocal view depth varies linearly across a projected plane.
        // Its second difference isolates an edge even on a steeply receding roof.
        float iz = 1.0 / z;
        vec2 discontinuity = abs(vec2(1.0 / zl + 1.0 / zr, 1.0 / zd + 1.0 / zu) - 2.0 * iz);
        float silhouette = smoothstep(0.04, 0.09, max(discontinuity.x, discontinuity.y) * z);

        vec4 left = texture2D(tColor, vUv - vec2(o.x, 0.0));
        vec4 right = texture2D(tColor, vUv + vec2(o.x, 0.0));
        vec4 down = texture2D(tColor, vUv - vec2(0.0, o.y));
        vec4 up = texture2D(tColor, vUv + vec2(0.0, o.y));
        float ll = dot(left.rgb,W), lr = dot(right.rgb,W);
        float ld = dot(down.rgb,W), lu = dot(up.rgb,W);
        float cedge = max(abs(ll - lr), abs(ld - lu));
        float border = smoothstep(0.14, 0.3, cedge);

        float fade = 1.0 - smoothstep(65.0, 300.0, z);
        float detailFade=1.-smoothstep(16.,95.,z);
        float architecture=1.-smoothstep(.01,.04,abs(base.a-.875));
        // Flat yards should not grow crease lines from grazing-angle depth precision.
        float ground = 1.0-smoothstep(.01,.06,abs(base.a-.75));
        // Avoid inking a shallow change of grade between two ground finishes.
        // Real drops and silhouettes against buildings or water keep their line.
        float adjacentGround = max(max(abs(left.a-.75),abs(right.a-.75)),max(abs(up.a-.75),abs(down.a-.75)));
        float stepDepth = max(max(abs(zl-z),abs(zr-z)),max(abs(zu-z),abs(zd-z)));
        silhouette *= 1.-ground*(1.-smoothstep(.015,.07,adjacentGround))*(1.-smoothstep(.35,1.2,stepDepth));
        float crease = 0.0;
        if (ground < 1.0 && z < 95.0) {
            vec3 n = viewNormal(vUv, depth);
            vec3 nr = viewNormal(rightUv, rightDepth), nu = viewNormal(upUv, upDepth);
            crease = smoothstep(0.4, 0.7, max(1.0 - dot(n, nr), 1.0 - dot(n, nu)));
        }
        ink = max(max(silhouette, crease * .6 * (1.-ground) * detailFade * mix(1.,.4,architecture)), border * .25 * (1.-ground) * detailFade) * fade;
        // Avoid drawing the other half of a blade outline onto the lawn beside it.
        float bladeDistance = min(min(abs(left.a-.5),abs(right.a-.5)),min(abs(down.a-.5),abs(up.a-.5)));
        ink *= mix(1., .12, ground * (1.-smoothstep(.01,.06,bladeDistance)));
        wet = smoothstep(0.1, 0.3, cedge) * fade;

    }

    vec3 col = base.rgb;
    float l = dot(col, W);
    float q = (floor(l * 7.0) + 0.5) / 7.0;
    if (!sky) col *= mix(1.0, q / max(l, 1e-3), 0.15);
    l = dot(col, W);
    col = mix(vec3(l), col, 1.08);
    col *= vec3(1.01, 1.0, 0.98);
    col *= 1.0 - 0.04 * wet;

    float grain = noise(vUv / uTexel * 0.35) * 0.6 + noise(vUv / uTexel * 0.08) * 0.4;
    vec2 px = vUv / uTexel;
    float fibre = 0.5 * noise(vec2(px.x * 0.12 + px.y * 0.05, px.y * 0.5 - px.x * 0.2))
                + 0.5 * noise(vec2(px.x * 0.5 + px.y * 0.2, px.y * 0.12 - px.x * 0.05) + 17.0);
    col *= mix(vec3(1.0), uPaper, 0.08);
    col *= 0.985 + 0.025 * grain + 0.01 * fibre;
    vec2 v = vUv - 0.5;
    col *= 1.0 - 0.08 * dot(v, v);

    // Opaque grass/reed shaders reserve alpha=0.5 in this intermediate target.
    // Keep their thin silhouettes readable instead of filling each blade with ink.
    float vegetation = 1.0 - smoothstep(0.01, 0.06, abs(base.a - 0.5));
    col = mix(col, uInkColor, clamp(ink * uInk * mix(1.0, 0.12, vegetation), 0.0, 1.0));
    gl_FragColor = vec4(col, 1.0);
}`;

export function createInkPass(renderer, { antialias = false } = {}) {
    const size = new T.Vector2();
    const target = new T.WebGLRenderTarget(1, 1, {
        minFilter: T.LinearFilter,
        magFilter: T.LinearFilter,
        depthBuffer: true
    });
    target.texture.encoding = T.sRGBEncoding;
    target.depthTexture = new T.DepthTexture(1, 1);
    target.depthTexture.type = T.UnsignedIntType;

    const material = new T.ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: FRAG,
        uniforms: {
            tColor: { value: target.texture },
            tDepth: { value: target.depthTexture },
            uTexel: { value: new T.Vector2() },
            uNear: { value: 0.1 },
            uFar: { value: 1000 },
            uProjInv: { value: new T.Matrix4() },
            uInk: { value: 0.85 },
            uWidth: { value: 1.0 },
            uTime: { value: 0 },
            uInkColor: { value: new T.Color(0x1d1712) },
            uPaper: { value: new T.Color(0xf4e6c8) }
        },
        depthTest: false,
        depthWrite: false
    });
    const quad = new T.Mesh(new T.PlaneGeometry(2, 2), material);
    quad.frustumCulled = false;
    const quadScene = new T.Scene();
    quadScene.add(quad);
    const quadCamera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    // Resolve the final ink edges too. Reuse the quad and skip the depth buffer.
    const inkBuffer = antialias ? new T.WebGLRenderTarget(1, 1, { depthBuffer: false }) : null;
    const fxaa = antialias ? new T.ShaderMaterial({
        ...FXAAShader,
        uniforms: {
            tDiffuse: { value: inkBuffer.texture },
            resolution: material.uniforms.uTexel
        },
        depthTest: false,
        depthWrite: false
    }) : null;
    let enabled = true;

    return {
        get enabled() {
            return enabled;
        },
        set enabled(v) {
            enabled = !!v;
        },
        render(scene, camera) {
            if (!enabled || !camera.isPerspectiveCamera) return renderer.render(scene, camera);
            renderer.getDrawingBufferSize(size);
            if (target.width !== size.x || target.height !== size.y) target.setSize(size.x, size.y);
            const u = material.uniforms;
            u.uTexel.value.set(1 / size.x, 1 / size.y);
            u.uNear.value = camera.near;
            u.uFar.value = camera.far;
            u.uProjInv.value.copy(camera.projectionMatrixInverse);
            u.uWidth.value = 1.4 * Math.max(1, renderer.getPixelRatio());
            u.uTime.value = performance.now() / 1000;
            renderer.setRenderTarget(target);
            renderer.render(scene, camera);
            if (inkBuffer && (inkBuffer.width !== size.x || inkBuffer.height !== size.y)) {
                inkBuffer.setSize(size.x, size.y);
            }
            renderer.setRenderTarget(inkBuffer);
            const auto = renderer.autoClear;
            renderer.autoClear = false;
            renderer.render(quadScene, quadCamera);
            if (fxaa) {
                renderer.setRenderTarget(null);
                quad.material = fxaa;
                renderer.render(quadScene, quadCamera);
                quad.material = material;
            }
            renderer.autoClear = auto;
        }
    };
}
