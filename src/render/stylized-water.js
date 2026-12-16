import { THREE as T } from '../lib/three.js';
import { SKY_COLOUR } from './sky-colour.js';

const uniforms = {
    uTime: { value: 0 },
    uShore: { value: null },
    uShoreTransform: { value: new T.Vector3() }
};

const VERT = `
    varying vec3 vWorld;
    void main() {
        vec4 world = modelMatrix * vec4(position, 1.);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
    }
`;

const FRAG = `
    ${SKY_COLOUR}
    varying vec3 vWorld;
    uniform sampler2D uShore;
    uniform vec3 uShoreTransform;
    uniform float uTime;

    void main() {
        vec2 p = vWorld.xz;
        // The same filtered noise as the sky fades distant ripples without shimmer.
        float a = texture2D(cloudNoise, (p*vec2(1.7,6.)+vec2(.31,-.8)*uTime)/128.).r;
        float b = texture2D(cloudNoise, (p*vec2(3.1,-.8)+vec2(.54,.23)*uTime)/128.).r;
        vec3 ray = normalize(vWorld-cameraPosition);
        vec3 normal = normalize(vec3((b-.5)*.045,1.,(a-.5)*.056));
        vec3 reflection = reflect(ray,normal);
        float grazing = 1.-clamp(-ray.y,0.,1.);
        float shore = texture2D(uShore,(p-uShoreTransform.xy)*uShoreTransform.z).r;
        float shallows = smoothstep(.08,.98,shore + (a+b-1.)*.14);
        vec3 bed = mix(vec3(.085,.18,.20),vec3(.21,.245,.15),shallows);
        float light = (.15 + .54*grazing*grazing) * (1.-.64*shallows);
        vec3 colour = mix(bed,skyColour(reflection)*vec3(.84,.9,.95),light);
        colour += vec3(.022,.027,.029)*(a+b-1.);
        gl_FragColor = vec4(colour,1.);
    }
`;

// Trace the actual wet perimeter once, without the triangulation diagonals.
export function shoreline(mesh) {
    mesh.updateWorldMatrix(true, false);
    const {index, attributes: {position}} = mesh.geometry;
    const points = [], edges = new Map();
    for (let i=0; i<position.count; i++)
        points.push(new T.Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld));
    const key = points.map(p => Math.round(p.x*1000) + '/' + Math.round(p.z*1000));
    for (let i=0; i<(index?.count ?? position.count); i++) {
        const j = i%3 === 2 ? i-2 : i+1;
        const a = index ? index.getX(i) : i, b = index ? index.getX(j) : j;
        if (key[a] === key[b]) continue;
        const id = key[a]<key[b] ? key[a]+':'+key[b] : key[b]+':'+key[a];
        if (!edges.delete(id)) edges.set(id, [points[a],points[b]]);
    }
    return [...edges.values()];
}

export function paintShallows(edges) {
    if (!edges.length) return;
    const bounds = new T.Box3().setFromPoints(edges.flat()).expandByScalar(5);
    const extent = Math.max(bounds.max.x-bounds.min.x,bounds.max.z-bounds.min.z);
    const canvas = document.createElement('canvas');
    const scale = 1024/extent;
    canvas.width = canvas.height = 1024;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#000';
    ctx.fillRect(0,0,1024,1024);
    ctx.scale(scale,scale);
    ctx.translate(-bounds.min.x,-bounds.min.z);
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const [a,b] of edges) {
        ctx.moveTo(a.x,a.z);
        ctx.lineTo(b.x,b.z);
    }
    for (let i=8; i>0; i--) {
        ctx.lineWidth = i*.57;
        ctx.strokeStyle = 'rgb('+ (9-i)*31 +',0,0)';
        ctx.stroke();
    }
    const texture = new T.CanvasTexture(canvas);
    texture.flipY = false;
    uniforms.uShoreTransform.value.set(bounds.min.x,bounds.min.z,1/extent);
    uniforms.uShore.value?.dispose();
    uniforms.uShore.value = texture;
}

let material = null;
export function stylizedWaterMaterial() {
    return (material ||= new T.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, side: T.DoubleSide }));
}

export function createStylizedWater(skyMesh) {
    Object.assign(uniforms, skyMesh.material.uniforms);
    return {
        uniforms,
        update(time) {
            uniforms.uTime.value = time;
        }
    };
}
