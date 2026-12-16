import { SKY_COLOUR } from '../render/sky-colour.js';
import { THREE } from '../lib/three.js';
import { createCampusArt } from '../render/campus-art.js';

/** Phones and tablets (or ?lite=1): a lighter renderer; the server sends them lighter models too. */
export const PHONE =
    typeof window !== 'undefined' &&
    (new URLSearchParams(window.location.search).get('lite') === '1' ||
        (window.matchMedia?.('(pointer: coarse)').matches && Math.min(window.screen.width, window.screen.height) < 900));

// Phones run out of memory on this campus (several hundred MB of 2048 px textures)
// and the browser kills the tab. three.js shrinks any texture larger than the GPU's
// MAX_TEXTURE_SIZE when it uploads it, so on phones the context reports 512: every
// texture (models, photos, generated canvases) is capped at 512 px on the GPU
// (885 MB of texture memory becomes about 200 MB).
export const PHONE_MAX_TEXTURE = 512;
function phoneRenderer() {
    const canvas = document.createElement('canvas');
    const attributes = { alpha: false, depth: true, stencil: true, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'default' };
    const gl = canvas.getContext('webgl2', attributes) || canvas.getContext('webgl', attributes);
    if (!gl) return new THREE.WebGLRenderer({ antialias: false });
    const getParameter = gl.getParameter.bind(gl);
    gl.getParameter = name => (name === gl.MAX_TEXTURE_SIZE ? Math.min(PHONE_MAX_TEXTURE, getParameter(name)) : getParameter(name));
    return new THREE.WebGLRenderer({ canvas, context: gl, antialias: false });
}

export function createScene({} = {}) {
    const container = document.getElementById('canvas3d');
    const scene = new THREE.Scene();
    const skyTopColor = new THREE.Color(0x648aa9);
    const skyMidColor = new THREE.Color(0xacc6d5);
    const skyHorizonColor = new THREE.Color(0xe0e7eb);
    scene.background = skyHorizonColor;

    // Filtered tileable noise for both broad cloud banks and their softer edges.
    const samples = new Uint8Array(128 * 128);
    let seed = 9137;
    for (let i = 0; i < samples.length; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        samples[i] = seed >>> 24;
    }
    const noise = new THREE.DataTexture(samples, 128, 128, THREE.LuminanceFormat);
    noise.wrapS = noise.wrapT = THREE.RepeatWrapping;
    noise.magFilter = THREE.LinearFilter;
    noise.minFilter = THREE.LinearMipmapLinearFilter;
    noise.generateMipmaps = noise.needsUpdate = true;

    const skyGeo = new THREE.SphereGeometry(1320, 40, 20);
    const skyMat = new THREE.ShaderMaterial({
        uniforms: {
            topColor: { value: skyTopColor },
            midColor: { value: skyMidColor },
            horizonColor: { value: skyHorizonColor },
            cloudNoise: { value: noise }, wind: { value: 0 }, cloudCover: { value: 0 },
            sunDir: { value: new THREE.Vector3(13, 34, -30).normalize() }
        },
        vertexShader: `
            // The dome is centred on the camera every frame, so the view direction
            // is the vertex's own direction from the dome centre (not from the
            // world origin, which warps the gradient far from the campus centre).
            varying vec3 vDir;
            void main() {
                vDir = position;
                // Camera jumps can occur after the dome position is updated.
                // Discard translation and put the sky at the far plane for every view.
                vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
                gl_Position = clip.xyww;
            }
        `,
        fragmentShader: `
            ${SKY_COLOUR}
            varying vec3 vDir;
            void main() {
                gl_FragColor = vec4(skyColour(normalize(vDir)), 1.0);
            }
        `,
        side: THREE.BackSide,
        depthWrite: false
    });
    const skyMesh = new THREE.Mesh(skyGeo, skyMat);
    skyMesh.frustumCulled = false;
    skyMesh.visible = false;
    scene.add(skyMesh);

    const cloudsGroup = new THREE.Group();
    // Keep the environment visibility switch shared with the intro and player modes.
    cloudsGroup.visible = false;
    scene.add(cloudsGroup);
    skyMesh.onBeforeRender = () => {
        skyMat.uniforms.cloudCover.value = cloudsGroup.visible ? 1 : 0;
    };
    function cloudDrift(dt) {
        skyMat.uniforms.wind.value += dt * .0014;
    }
    const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 1400);
    // Phones: no MSAA and 1.25x pixels instead of 2x (a phone screen is small and
    // its GPU and memory are too). ?lite=1 forces it on a desktop, for testing.
    const renderer = PHONE ? phoneRenderer() : new THREE.WebGLRenderer({ antialias: true });
    const campusArt = createCampusArt(renderer);
    renderer.setSize(window.innerWidth, window.innerHeight);
    // Give retina phones a sharper image while bounding GPU cost on tablets.
    const mobileLimit = Math.sqrt(1800000 / Math.max(1, window.innerWidth * window.innerHeight));
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2, PHONE ? Math.max(1, mobileLimit) : 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const textureLoader = new THREE.TextureLoader();
    return {
        scene,
        skyHorizonColor,
        skyMesh,
        cloudsGroup,
        cloudDrift,
        camera,
        renderer,
        campusArt,
        textureLoader
    };
}

// Snap along the shadow camera's axes so a stationary world point stays at
// the same fractional texel as the player moves. Keep the target on the ground.
const SUN_OFFSET = new THREE.Vector3(28, 26, -52);
const sunHorizontal = new THREE.Vector2(SUN_OFFSET.x, SUN_OFFSET.z).normalize();
const sunRight = new THREE.Vector2(sunHorizontal.y, -sunHorizontal.x);
const sunElevationSin = SUN_OFFSET.y / SUN_OFFSET.length();

export function followSunShadow(light, focus) {
    const { camera, mapSize } = light.shadow;
    const stepX = (camera.right - camera.left) / mapSize.x;
    const stepZ = (camera.top - camera.bottom) / (mapSize.y * sunElevationSin);
    const across = Math.round((focus.x * sunRight.x + focus.z * sunRight.y) / stepX) * stepX;
    const along = Math.round((focus.x * sunHorizontal.x + focus.z * sunHorizontal.y) / stepZ) * stepZ;
    const x = across * sunRight.x + along * sunHorizontal.x;
    const z = across * sunRight.y + along * sunHorizontal.y;
    if (light.target.position.x === x && light.target.position.z === z) return;
    light.target.position.set(x, 0, z);
    light.position.copy(light.target.position).add(SUN_OFFSET);
    light.target.updateMatrixWorld();
}

export function createSceneLights({ scene } = {}) {
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.72);
    scene.add(ambientLight);

    const sunLight = new THREE.DirectionalLight(0xfff8ee, 1.25);
    sunLight.position.copy(SUN_OFFSET);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = PHONE ? 1024 : 2048;
    sunLight.shadow.mapSize.height = PHONE ? 1024 : 2048;
    sunLight.shadow.bias = -0.0003;
    sunLight.shadow.normalBias = 0.04;
    sunLight.shadow.camera.near = 1;
    sunLight.shadow.camera.far = 130;
    sunLight.shadow.camera.left = -65;
    sunLight.shadow.camera.right = 65;
    sunLight.shadow.camera.top = 65;
    sunLight.shadow.camera.bottom = -65;
    scene.add(sunLight);
    scene.add(sunLight.target);

    const hemiLight = new THREE.HemisphereLight(0xe0eafa, 0x66645c, 0.55);
    scene.add(hemiLight);
    return {
        ambientLight,
        sunLight,
        hemiLight
    };
}
