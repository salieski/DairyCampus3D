import { THREE as T } from '../lib/three.js';
import { LANDSCAPE_PALETTE } from './landscape-materials.js';
import { campusKind } from '../world/campus-kinds.js';

const TILE = 8;
const RADIUS = 52;
const FULL_DENSITY_RADIUS = 14;
const DENSITY = 88;
const EDGE = 0.1;
const CELL = 0.5;
const BUILD_PER_FRAME = 3;
const MAX_TRAMPLERS = 8;
const BLADE = { minWidth: 0.028, maxWidth: 0.055, minLength: 0.12, maxLength: 0.22, tiltMax: 0.16, segments: 3 };

const srgb = hex => new T.Color(hex).convertSRGBToLinear();

function makeBladeGeometry(segments) {
    const seg = Math.max(1, Math.round(segments));
    const positions = new Float32Array((seg * 2 + 1) * 3);
    for (let i = 0; i < seg; i++) {
        const t = i / seg;
        const w = 0.5 * Math.pow(1 - t, 1.2);
        positions[i * 6 + 0] = -w;
        positions[i * 6 + 1] = t;
        positions[i * 6 + 3] = w;
        positions[i * 6 + 4] = t;
    }
    positions[seg * 6 + 1] = 1;
    const indices = [];
    for (let i = 0; i < seg - 1; i++) {
        const l = i * 2;
        indices.push(l, l + 2, l + 1, l + 1, l + 2, l + 3);
    }
    const lastL = (seg - 1) * 2;
    indices.push(lastL, seg * 2, lastL + 1);
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
}

const NOISE_GLSL =  `
  float _gmHash(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 19.19);
    return fract(p.x * p.y);
  }
  float _gmNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(_gmHash(i), _gmHash(i + vec2(1.0, 0.0)), u.x),
               mix(_gmHash(i + vec2(0.0, 1.0)), _gmHash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float _gmFbm(vec2 p) {
    float v = 0.0, a = 0.5, n = 0.0;
    for (int i = 0; i < 4; i++) {
      v += a * _gmNoise(p);
      n += a;
      p = p * 2.03 + vec2(3.1, 7.7);
      a *= 0.5;
    }
    return v / max(n, 0.001);
  }
  mat3 _gfTranspose(mat3 m) {
    return mat3(m[0][0], m[1][0], m[2][0], m[0][1], m[1][1], m[2][1], m[0][2], m[1][2], m[2][2]);
  }
`;

const BLADE_UNIFORMS_GLSL =  `
  #define MAX_TRAMPLERS ${MAX_TRAMPLERS}
  uniform float uTime;
  uniform float uWindStrength;
  uniform float uWindSpeed;
  uniform float uWindFreq;
  uniform float uWindTurb;
  uniform float uWindLean;
  uniform vec2  uWindDir;
  uniform float uPatchScale;
  uniform float uShadowSampleY;
  uniform float uFadeStart;
  uniform float uFadeEnd;
  uniform vec3  uCamPos;
  uniform vec4  uTramplers[ MAX_TRAMPLERS ];
  uniform int   uTramplerCount;
  uniform float uTrampleFalloff;
  uniform float uTrampleFlatten;
  uniform float uTrampleBend;
  varying float vBH;
  varying vec3  vWorldPos;
  varying vec3  vBladeN;
  varying float vPatch;
`;

const BLADE_VERTEX_GLSL =  `
  #include <begin_vertex>

  vec2 baseXZ = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz;
  vPatch = _gmFbm(baseXZ * uPatchScale);

  float trInfl = 0.0;
  vec2  trAway = vec2(1.0, 0.0);
  for (int i = 0; i < MAX_TRAMPLERS; i++) {
    if (i >= uTramplerCount) break;
    vec4  tr   = uTramplers[i];
    vec2  d    = baseXZ - tr.xz;
    float dist = length(d);
    float infl = 1.0 - smoothstep(tr.w, tr.w + uTrampleFalloff, dist);
    if (infl > trInfl) {
      trInfl = infl;
      trAway = dist > 1e-4 ? d / dist : vec2(1.0, 0.0);
    }
  }

  float fade = 1.0 - smoothstep(uFadeStart, uFadeEnd, distance(baseXZ, uCamPos.xz));
  float shrink = (1.0 - uTrampleFlatten * trInfl) * fade;
  transformed.x *= fade;
  transformed.y *= shrink;
  vBH = position.y * shrink;
  float hMask = vBH * vBH;

  vec3 wPos = (instanceMatrix * vec4(position, 1.0)).xyz;
  vWorldPos = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;

  float primary = sin(dot(wPos.xz, uWindDir) * uWindFreq + uTime * uWindSpeed);
  float second  = sin(dot(wPos.xz, uWindDir) * uWindFreq * 2.6 + uTime * uWindSpeed * 1.8 + 1.3) * 0.35;
  vec2  perp    = vec2(-uWindDir.y, uWindDir.x);
  float turb    = sin(dot(wPos.xz, perp) * uWindFreq * 1.9 + uTime * uWindSpeed * 0.7 + 2.6) * uWindTurb;
  float swing   = (primary + second + turb) * uWindStrength * hMask;
  float lean    = uWindLean * hMask;

  mat3 instRot = mat3(normalize(vec3(instanceMatrix[0])), normalize(vec3(instanceMatrix[1])), normalize(vec3(instanceMatrix[2])));
  mat3 toLocal = _gfTranspose(instRot);
  vec3 bend = vec3(uWindDir.x, 0.0, uWindDir.y) * (swing + lean);
  bend += vec3(trAway.x, 0.0, trAway.y) * (uTrampleBend * trInfl * hMask);
  // Convert the bend from blade lengths to local units before the instance scale.
  vec3 bladeScale = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
  transformed += (toLocal * bend) * bladeScale.y / bladeScale;

  vBladeN = normalize(mat3(modelMatrix) * instRot * normal);
`;

const BLADE_WORLDPOS_GLSL =  `
  #if defined( USE_ENVMAP ) || defined( DISTANCE ) || defined ( USE_SHADOWMAP )
    vec4 worldPosition = modelMatrix * instanceMatrix * vec4( 0.0, uShadowSampleY, 0.0, 1.0 );
  #endif
`;

function makeBladeMaterial(uniforms) {
    const mat = new T.MeshLambertMaterial({ side: T.DoubleSide });
    mat.userData.keepStandard = true;
    mat.onBeforeCompile = shader => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', `#include <common>\n${NOISE_GLSL}\n${BLADE_UNIFORMS_GLSL}`)
            .replace('#include <begin_vertex>', BLADE_VERTEX_GLSL)
            .replace('#include <worldpos_vertex>', BLADE_WORLDPOS_GLSL)
            .replace(
                '#include <defaultnormal_vertex>',
                `#include <defaultnormal_vertex>
                transformedNormal = normalize( mat3( viewMatrix ) * vec3( 0.0, 1.0, 0.0 ) );`
            );

        shader.fragmentShader =
            `varying float vBH;
            varying vec3  vWorldPos;
            varying vec3  vBladeN;
            varying float vPatch;
            uniform vec3  uGrassBottom;
            uniform vec3  uGrassTop;
            uniform float uBrightness;
            uniform float uGradStart;
            uniform float uGradEnd;
            uniform float uGradPower;
            uniform vec3  uPatchLush;
            uniform vec3  uPatchDry;
            uniform float uPatchStrength;
            uniform float uPatchBias;
            uniform vec3  uCamPos;
            uniform vec3  uSunDir;
            uniform vec3  uSunColor;
            uniform vec3  uTransColor;
            uniform float uTransStrength;
            uniform float uTransPower;
            uniform float uTransTip;
            uniform float uTransShadow;\n` + shader.fragmentShader;

        shader.fragmentShader = shader.fragmentShader
            .replace(
                'vec4 diffuseColor = vec4( diffuse, opacity );',
                `float _gT = clamp( ( vBH - uGradStart ) / max( uGradEnd - uGradStart, 0.001 ), 0.0, 1.0 );
                _gT = pow( _gT, uGradPower );
                vec3 _bladeCol = mix( uGrassBottom, uGrassTop, _gT );
                float _pt = pow( clamp( vPatch, 0.0, 1.0 ), uPatchBias );
                _bladeCol = mix( _bladeCol, mix( uPatchLush, uPatchDry, _pt ), uPatchStrength );
                vec4 diffuseColor = vec4( _bladeCol * uBrightness, opacity );`
            )
            .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a=0.5;')
            .replace('( gl_FrontFacing ) ? vLightFront : vLightBack', 'vLightFront')
            .replace('( gl_FrontFacing ) ? vIndirectFront : vIndirectBack', 'vIndirectFront')
            .replace(
                '#include <tonemapping_fragment>',
                `{
                  float _shadow = 1.0;
                  #ifdef USE_SHADOWMAP
                    _shadow = getShadowMask();
                  #endif
                  vec3  _L    = normalize( uSunDir );
                  vec3  _V    = normalize( uCamPos - vWorldPos );
                  float _back = pow( max( dot( _V, -_L ), 0.0 ), uTransPower );
                  float _thin = mix( 1.0, vBH, uTransTip );
                  float _edge = 1.0 - abs( dot( normalize( vBladeN ), _L ) );
                  float _sh   = mix( 1.0, _shadow, uTransShadow );
                  gl_FragColor.rgb += uTransColor * uSunColor * uTransStrength * _back * _thin * _edge * _sh;
                }
                #include <tonemapping_fragment>`
            );
    };
    return mat;
}

function createUniforms() {
    return {
        uTime: { value: 0 },
        uWindStrength: { value: 0.22 },
        uWindSpeed: { value: 1.2 },
        uWindFreq: { value: 0.4 },
        uWindTurb: { value: 0.3 },
        uWindLean: { value: 0.35 },
        uWindDir: { value: new T.Vector2(1, 0.35).normalize() },
        uGrassBottom: { value: srgb(LANDSCAPE_PALETTE.root) },
        uGrassTop: { value: srgb(LANDSCAPE_PALETTE.tip) },
        uBrightness: { value: 1.0 },
        uGradStart: { value: 0.15 },
        uGradEnd: { value: 1.0 },
        uGradPower: { value: 1.6 },
        uPatchLush: { value: srgb(LANDSCAPE_PALETTE.lush) },
        uPatchDry: { value: srgb(LANDSCAPE_PALETTE.dry) },
        uPatchStrength: { value: 0.28 },
        uPatchScale: { value: 0.06 },
        uPatchBias: { value: 1.6 },
        uShadowSampleY: { value: 0.4 },
        uFadeStart: { value: FULL_DENSITY_RADIUS },
        uFadeEnd: { value: RADIUS - 2 },
        uCamPos: { value: new T.Vector3() },
        uTramplers: { value: Array.from({ length: MAX_TRAMPLERS }, () => new T.Vector4()) },
        uTramplerCount: { value: 0 },
        uTrampleFalloff: { value: 0.35 },
        uTrampleFlatten: { value: 0.8 },
        uTrampleBend: { value: 0.25 },
        uSunDir: { value: new T.Vector3(0, 1, 0) },
        uSunColor: { value: new T.Color(1, 1, 1) },
        uTransColor: { value: srgb(LANDSCAPE_PALETTE.tip) },
        uTransStrength: { value: 0.18 },
        uTransPower: { value: 3.0 },
        uTransTip: { value: 0.6 },
        uTransShadow: { value: 1.0 }
    };
}

function triangles(mesh, visit) {
    mesh.updateWorldMatrix(true, false);
    const pos = mesh.geometry.attributes.position;
    const index = mesh.geometry.index;
    const count = index ? index.count : pos.count;
    const m = mesh.matrixWorld;
    const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3();
    for (let i = 0; i + 2 < count; i += 3) {
        a.fromBufferAttribute(pos, index ? index.getX(i) : i).applyMatrix4(m);
        b.fromBufferAttribute(pos, index ? index.getX(i + 1) : i + 1).applyMatrix4(m);
        c.fromBufferAttribute(pos, index ? index.getX(i + 2) : i + 2).applyMatrix4(m);
        visit(a, b, c);
    }
}

function createGrid(bounds, cell) {
    const x0 = bounds.min.x, z0 = bounds.min.z;
    return { x0, z0, cell, nx: Math.ceil((bounds.max.x - x0) / cell) + 1, nz: Math.ceil((bounds.max.z - z0) / cell) + 1 };
}

function raster(g, a, b, c, onCell) {
    const { x0, z0, cell, nx, nz } = g;
    const minX = Math.max(0, Math.floor((Math.min(a.x, b.x, c.x) - x0) / cell));
    const maxX = Math.min(nx - 1, Math.ceil((Math.max(a.x, b.x, c.x) - x0) / cell));
    const minZ = Math.max(0, Math.floor((Math.min(a.z, b.z, c.z) - z0) / cell));
    const maxZ = Math.min(nz - 1, Math.ceil((Math.max(a.z, b.z, c.z) - z0) / cell));
    const det = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z);
    if (Math.abs(det) < 1e-9 || maxX < minX || maxZ < minZ) return 0;
    for (let j = minZ; j <= maxZ; j++) {
        const pz = z0 + j * cell;
        for (let i = minX; i <= maxX; i++) {
            const px = x0 + i * cell;
            const w0 = ((b.z - c.z) * (px - c.x) + (c.x - b.x) * (pz - c.z)) / det;
            const w1 = ((c.z - a.z) * (px - c.x) + (a.x - c.x) * (pz - c.z)) / det;
            const w2 = 1 - w0 - w1;
            if (w0 >= -1e-6 && w1 >= -1e-6 && w2 >= -1e-6) onCell(j * nx + i, w0 * a.y + w1 * b.y + w2 * c.y);
        }
    }
    return (maxX - minX + 1) * (maxZ - minZ + 1);
}

function fillTriangle(g, bits, a, b, c, padding = 0) {
    const { x0, z0, cell, nx, nz } = g;
    const minZ = Math.max(0, Math.ceil((Math.min(a.z, b.z, c.z) - padding - z0) / cell - 1e-6));
    const maxZ = Math.min(nz - 1, Math.floor((Math.max(a.z, b.z, c.z) + padding - z0) / cell + 1e-6));
    const edges = [[a, b], [b, c], [c, a]];
    let work = 0;
    for (let j = minZ; j <= maxZ; j++) {
        const pz = z0 + j * cell;
        let lo = Infinity, hi = -Infinity;
        for (const [p, q] of edges) {
            const lowZ = Math.max(pz - padding, Math.min(p.z, q.z));
            const highZ = Math.min(pz + padding, Math.max(p.z, q.z));
            if (lowZ > highZ + 1e-9) continue;
            const dz = q.z - p.z;
            if (Math.abs(dz) < 1e-12) {
                lo = Math.min(lo, p.x, q.x);
                hi = Math.max(hi, p.x, q.x);
            } else {
                const slope = (q.x - p.x) / dz;
                const x1 = p.x + (lowZ - p.z) * slope, x2 = p.x + (highZ - p.z) * slope;
                lo = Math.min(lo, x1, x2);
                hi = Math.max(hi, x1, x2);
            }
        }
        const i0 = Math.max(0, Math.ceil((lo - padding - x0) / cell - 1e-6));
        const i1 = Math.min(nx - 1, Math.floor((hi + padding - x0) / cell + 1e-6));
        work++;
        for (let k = j * nx + i0, end = j * nx + i1; k <= end; ) {
            if ((k & 7) === 0 && k + 7 <= end) {
                bits[k >> 3] = 0xff;
                k += 8;
                work++;
            } else bits[k >> 3] |= 1 << (k++ & 7);
        }
    }
    return work;
}

export function createGrassMask(bounds) {
    const edge = createGrid(bounds, EDGE);
    const coarse = createGrid(bounds, CELL);
    const size = edge.nx * edge.nz;
    const lawn = new Uint8Array((size + 7) >> 3);
    const blocked = new Uint8Array((size + 7) >> 3);
    const height = new Float32Array(coarse.nx * coarse.nz).fill(NaN);
    return {
        edge,
        addLawn: (a, b, c) => fillTriangle(edge, lawn, a, b, c) + raster(coarse, a, b, c, (k, y) => { if (!Number.isFinite(height[k]) || y > height[k]) height[k] = y; }),
        // at() rounds blade roots to the nearest grid sample. Exclude every cell
        // touched by a road or slab, including narrow corners between samples.
        addBlocker: (a, b, c) => fillTriangle(edge, blocked, a, b, c, EDGE / 2),
        indexLawn() {
            const { nx, nz } = coarse;
            const sums = new Int32Array((nx + 1) * (nz + 1));
            for (let j = 0; j < nz; j++)
                for (let i = 0, row = 0; i < nx; i++) {
                    row += Number.isNaN(height[j * nx + i]) ? 0 : 1;
                    sums[(j + 1) * (nx + 1) + i + 1] = sums[j * (nx + 1) + i + 1] + row;
                }
            this.lawnNear = box => {
                const clampI = x => Math.max(0, Math.min(nx, Math.floor((x - coarse.x0) / CELL)));
                const clampJ = z => Math.max(0, Math.min(nz, Math.floor((z - coarse.z0) / CELL)));
                const i0 = clampI(box.min.x - 1), i1 = clampI(box.max.x + 1) + 1;
                const j0 = clampJ(box.min.z - 1), j1 = clampJ(box.max.z + 1) + 1;
                const at = (i, j) => sums[Math.min(nz, j) * (nx + 1) + Math.min(nx, i)];
                return at(i1, j1) - at(i0, j1) - at(i1, j0) + at(i0, j0) > 0;
            };
        },
        lawnNear: () => true,
        finish() {
            const { nx, nz } = coarse;
            for (let pass = 0; pass < 2; pass++) {
                const known = height.slice();
                for (let j = 0; j < nz; j++)
                    for (let i = 0; i < nx; i++) {
                        const k = j * nx + i;
                        if (!Number.isNaN(known[k])) continue;
                        for (let n = 0; n < 8 && Number.isNaN(height[k]); n++) {
                            const ii = i + [1, -1, 0, 0, 1, 1, -1, -1][n], jj = j + [0, 0, 1, -1, 1, -1, 1, -1][n];
                            if (ii >= 0 && jj >= 0 && ii < nx && jj < nz) height[k] = known[jj * nx + ii];
                        }
                    }
            }
        },
        at(x, z) {
            const i = Math.round((x - edge.x0) / EDGE), j = Math.round((z - edge.z0) / EDGE);
            if (i < 0 || j < 0 || i >= edge.nx || j >= edge.nz) return null;
            const k = j * edge.nx + i;
            if (!((lawn[k >> 3] >> (k & 7)) & 1) || (blocked[k >> 3] >> (k & 7)) & 1) return null;
            const gx = (x - coarse.x0) / CELL, gz = (z - coarse.z0) / CELL;
            const ci = Math.floor(gx), cj = Math.floor(gz), tx = gx - ci, tz = gz - cj;
            let sum = 0, weight = 0;
            for (let dz = 0; dz <= 1; dz++) for (let dx = 0; dx <= 1; dx++) {
                const ii = Math.max(0, Math.min(coarse.nx - 1, ci + dx));
                const jj = Math.max(0, Math.min(coarse.nz - 1, cj + dz));
                const y = height[jj * coarse.nx + ii];
                const w = (dx ? tx : 1 - tx) * (dz ? tz : 1 - tz);
                if (Number.isFinite(y)) { sum += y * w; weight += w; }
            }
            return weight > 0 ? sum / weight : null;
        },
        forEachGrassRun(visit) {
            for (let byte = 0; byte < lawn.length; byte++) {
                const live = lawn[byte] & ~blocked[byte];
                if (!live) continue;
                visit((byte << 3) + 31 - Math.clz32(live & -live));
                visit((byte << 3) + 31 - Math.clz32(live));
            }
        }
    };
}

export function createGrassField({ campus, sunLight, allowBlade = () => true, after = Promise.resolve() }) {
    const uniforms = createUniforms();
    const material = makeBladeMaterial(uniforms);
    const bladeGeometry = makeBladeGeometry(BLADE.segments);
    // Retain full bends close to Tony. Reuse the same roots, tips and
    // instance matrices farther out, skipping intermediate blade segments.
    const near = bladeGeometry.index;
    const tip = bladeGeometry.attributes.position.count-1;
    const middle = new T.Uint16BufferAttribute([0,2,1,1,2,3,2,tip,3],1);
    const distant = new T.Uint16BufferAttribute([0,tip,1],1);
    const capacity = Math.ceil(TILE * TILE * DENSITY);

    const group = new T.Group();
    group.name = 'Stylized grass';
    campus.context.add(group);

    let mask = null;
    let buildMs = null;
    const grassTiles = new Map();
    const nearby = [];
    const missing = [];
    let lastCellX = NaN, lastCellZ = NaN, frame = 0;
    const pool = [];
    const active = new Map();

    // Only what is actually shown blocks grass: the barn variant that is switched
    // off (EVA or praktijkstal) must not leave a bare patch where it would stand.
    const shown = o => {
        for (let p = o; p && p !== campus.root; p = p.parent) if (!p.visible) return false;
        return true;
    };
    const SLAB = /foundation|walkways|platforms|pit base/;
    async function buildMask() {
        const ground = [];
        const blockers = [];
        const siteFloor = o => {
            for (let p = o; p && p !== campus.root; p = p.parent) if (p.name.startsWith('Campus_Floors_')) return campusKind(o);
            return null;
        };
        campus.root.traverse(o => {
            if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || !o.geometry?.attributes.position) return;
            const floor = siteFloor(o);
            if (floor === 'floor_ground' || /^Site_Cover_Parcel_/.test(o.name) || /^Site_Cover_Parcel_/.test(o.parent?.name)) ground.push(o);
            else if (!shown(o)) return;
            else if (SLAB.test(o.userData.assembly || '')) blockers.push({ mesh: o, roofOnly: false });
            else if (floor) blockers.push({ mesh: o, roofOnly: false });
            else {
                for (let p = o; p; p = p.parent) {
                    if (p === campus.shell) {
                        blockers.push({ mesh: o, roofOnly: true });
                        break;
                    }
                }
            }
        });
        if (!ground.length) return;
        const bounds = new T.Box3();
        ground.forEach(g => bounds.expandByObject(g));
        let busySince = performance.now();
        const building = createGrassMask(bounds);
        const slice = () => new Promise(r => setTimeout(r, 0));
        let budget = 0;
        buildMs = 0;
        const spend = async points => {
            if ((budget += points) < 5e5) return;
            budget = 0;
            buildMs += performance.now() - busySince;
            await slice();
            busySince = performance.now();
        };
        for (const g of ground) {
            let points = 0;
            triangles(g, (a, b, c) => (points += building.addLawn(a, b, c)));
            await spend(points);
        }
        building.indexLawn();
        const n = new T.Vector3(), e1 = new T.Vector3(), e2 = new T.Vector3();
        const reach = new T.Box3();
        for (const { mesh, roofOnly } of blockers) {
            if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
            mesh.updateWorldMatrix(true, false);
            if (!building.lawnNear(reach.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld))) continue;
            let points = 0;
            triangles(mesh, (a, b, c) => {
                if (roofOnly) {
                    n.crossVectors(e1.subVectors(b, a), e2.subVectors(c, a)).normalize();
                    if (Math.abs(n.y) < 0.3 || Math.min(a.y, b.y, c.y) < 0.8) return;
                }
                points += building.addBlocker(a, b, c);
            });
            await spend(points);
        }
        building.finish();
        const { x0, z0, nx } = building.edge;
        let lastI = NaN, lastJ = NaN;
        grassTiles.clear();
        lastCellX = NaN;
        building.forEachGrassRun(k => {
            const ti = Math.floor((x0 + (k % nx) * EDGE) / TILE), tj = Math.floor((z0 + Math.floor(k / nx) * EDGE) / TILE);
            if (ti === lastI && tj === lastJ) return;
            lastI = ti;
            lastJ = tj;
            const key = ti + ',' + tj;
            if (!grassTiles.has(key)) grassTiles.set(key, { ti, tj, x: (ti + .5) * TILE, z: (tj + .5) * TILE, distance: 0, wantedFrame: 0 });
        });
        mask = building;
        buildMs = Math.round(buildMs + performance.now() - busySince);
        for (const entry of active.values()) {
            entry.key = null;
            entry.mesh.visible = false;
        }
        active.clear();
    }
    const ready = Promise.all([campus.ready, after]).then(buildMask);
    let rebuilding = null;
    campus.onBarnVariant?.(() => {
        rebuilding = (rebuilding || ready).then(buildMask).finally(() => (rebuilding = null));
    });

    const grassAt = (x, z) => mask.at(x, z);

    function rng(seed) {
        let s = seed >>> 0 || 1;
        return () => {
            s = (s * 1664525 + 1013904223) >>> 0;
            return s / 4294967296;
        };
    }

    const dummy = new T.Object3D();
    function fillTile(entry, ti, tj) {
        const random = rng((ti * 73856093) ^ (tj * 19349663));
        const arr = entry.mesh.instanceMatrix.array;
        let n = 0, minY = Infinity, maxY = -Infinity;
        for (let k = 0; k < capacity; k++) {
            const x = (ti + random()) * TILE;
            const z = (tj + random()) * TILE;
            const rx = (random() - 0.5) * 2 * BLADE.tiltMax;
            const ry = random() * Math.PI * 2;
            const rz = (random() - 0.5) * BLADE.tiltMax * 0.5;
            const w = BLADE.minWidth + random() * (BLADE.maxWidth - BLADE.minWidth);
            const h = BLADE.minLength + random() * (BLADE.maxLength - BLADE.minLength);
            // Broad patches cross tile boundaries; no extra grass or per-frame work.
            const patch = .5 + .25 * Math.sin(x * .23 + Math.sin(z * .17)) + .25 * Math.sin(z * .31 + x * .09);
            const keep = random();
            if (keep > .66 + .30 * patch) continue;
            const y = grassAt(x, z);
            if (y === null || !allowBlade(x, z)) continue;
            // Thin the final metre of grass inside a field or verge without spilling onto paving.
            const reach = .25 + 1.15 * random();
            const dx = Math.cos(ry) * reach, dz = Math.sin(ry) * reach;
            const onEdge = grassAt(x + dx, z + dz) === null || grassAt(x - dx, z - dz) === null
                || !allowBlade(x + dx, z + dz) || !allowBlade(x - dx, z - dz);
            const footing = x < -211.82 && x > -212.82 && z > -134.6 && z < -45;
            if (footing && x > -212.56 - patch*.21) continue;
            const mown = x > -190 && x < -124 && z < -55 && z > -136;
            const edgeScale = onEdge || footing ? .21 + .43 * patch : 1;
            minY = Math.min(minY, y);
            maxY = Math.max(maxY, y);
            dummy.position.set(x, y, z);
            dummy.rotation.set(rx, ry, rz);
            dummy.scale.set(w * edgeScale, h * edgeScale * (mown ? .49 + .24*patch : .62 + .38 * patch), 1);
            dummy.updateMatrix();
            dummy.matrix.toArray(arr, n * 16);
            n++;
        }
        entry.filled = n;
        entry.mesh.instanceMatrix.needsUpdate = true;
        const sphere = entry.mesh.geometry.boundingSphere;
        sphere.center.set((ti + .5) * TILE, n ? (minY + maxY) / 2 : 0, (tj + .5) * TILE);
        // Include the tip's full reach in wind and under trampling.
        sphere.radius = n ? Math.hypot(TILE / 2, TILE / 2, (maxY - minY) / 2) + 2 * BLADE.maxLength : 0;
    }

    function takeEntry() {
        let entry = pool.find(p => !p.key);
        if (!entry) {
            const geometry = bladeGeometry.clone();
            geometry.boundingSphere = new T.Sphere();
            const mesh = new T.InstancedMesh(geometry, material, capacity);
            mesh.name = 'Grass tile';
            mesh.frustumCulled = true;
            mesh.receiveShadow = true;
            mesh.castShadow = false;
            group.add(mesh);
            entry = { mesh, key: null, filled: 0 };
            pool.push(entry);
        }
        return entry;
    }

    const sunDir = new T.Vector3();
    function update(time, camera, tramplers = []) {
        uniforms.uTime.value = time;
        uniforms.uCamPos.value.copy(camera.position);
        if (sunLight) {
            sunDir.copy(sunLight.position).sub(sunLight.target.position).normalize();
            uniforms.uSunDir.value.copy(sunDir);
            uniforms.uSunColor.value.copy(sunLight.color).multiplyScalar(sunLight.intensity);
        }
        const count = Math.min(tramplers.length, MAX_TRAMPLERS);
        for (let i = 0; i < count; i++) uniforms.uTramplers.value[i].set(tramplers[i].x, tramplers[i].y || 0, tramplers[i].z, 0.45);
        uniforms.uTramplerCount.value = count;

        if (!mask || !group.parent?.visible || !campus.root.visible) return;
        const cx = camera.position.x;
        const cz = camera.position.z;
        const ci = Math.floor(cx / TILE), cj = Math.floor(cz / TILE);
        if (ci !== lastCellX || cj !== lastCellZ) {
            lastCellX = ci;
            lastCellZ = cj;
            nearby.length = 0;
            const r = Math.ceil(RADIUS / TILE);
            for (let tj = cj - r; tj <= cj + r; tj++) {
                for (let ti = ci - r; ti <= ci + r; ti++) {
                    const tile = grassTiles.get(ti + ',' + tj);
                    if (tile) nearby.push(tile);
                }
            }
        }
        missing.length = 0;
        frame++;
        if (camera.position.y < 60) {
            for (const tile of nearby) {
                tile.distance = Math.hypot(tile.x - cx, tile.z - cz);
                if (tile.distance >= RADIUS + TILE * .71) continue;
                tile.wantedFrame = frame;
                if (!active.has(tile)) missing.push(tile);
            }
        }
        for (const [tile, entry] of active) {
            if (tile.wantedFrame !== frame) {
                entry.key = null;
                entry.mesh.visible = false;
                active.delete(tile);
            }
        }
        missing.sort((a, b) => a.distance - b.distance);
        for (let i = 0; i < Math.min(missing.length, BUILD_PER_FRAME); i++) {
            const tile = missing[i], entry = takeEntry();
            entry.key = tile;
            entry.created = time;
            fillTile(entry, tile.ti, tile.tj);
            active.set(tile, entry);
        }
        for (const [tile, entry] of active) {
            const d = tile.distance;
            const t = Math.min(1, Math.max(0, (d - FULL_DENSITY_RADIUS) / (RADIUS - FULL_DENSITY_RADIUS)));
            const arrival = T.MathUtils.smoothstep(time - entry.created, 0, .8);
            entry.mesh.geometry.setIndex(d < 17 ? near : d < 31 ? middle : distant);
            entry.mesh.count = Math.round(entry.filled * (1 - 0.78 * t) * arrival);
            entry.mesh.visible = entry.mesh.count > 0;
        }
    }

    return {
        group,
        ready,
        uniforms,
        update,
        stats: () => ({
            tiles: active.size,
            pool: pool.length,
            blades: [...active.values()].reduce((s, e) => s + (e.mesh.visible ? e.mesh.count : 0), 0),
            masked: !!mask,
            maskMs: buildMs
        })
    };
}
