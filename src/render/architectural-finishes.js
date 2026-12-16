import { THREE as T } from '../lib/three.js';

/** Metre-based UVs survive retriangulation and stay continuous across floor pieces. */
export function planarPavingUV(mesh) {
    mesh.updateWorldMatrix(true, false);
    const geometry = mesh.geometry.clone();
    const positions = geometry.attributes.position;
    const uv = new Float32Array(positions.count * 2), p = new T.Vector3();
    for (let i = 0; i < positions.count; i++) {
        p.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld);
        // Six 22 cm pavers across, twelve 10 cm courses in the supplied image.
        uv[i * 2] = p.x / 1.32;
        uv[i * 2 + 1] = p.z / 1.2;
    }
    geometry.setAttribute('uv', new T.BufferAttribute(uv, 2));
    mesh.geometry = geometry;
}

export function createArchitecturalFinishes(loader = new T.TextureLoader()) {
    const textures = new Map(), completed = new WeakSet();
    function texture(file, color = false) {
        if (!textures.has(file)) {
            const tex = loader.load('/' + file + '.jpg');
            // The campus can become playable while these JPEGs are still streaming.
            if (!tex.image && typeof document !== 'undefined') {
                const swatch = document.createElement('canvas');
                swatch.width = swatch.height = 1;
                const paint = swatch.getContext('2d');
                paint.fillStyle = color ? (file.startsWith('ground_') ? '#97938b' : '#886551') : '#8080ff';
                paint.fillRect(0, 0, 1, 1);
                tex.image = swatch;
                tex.needsUpdate = true;
            }
            tex.encoding = color ? T.sRGBEncoding : T.LinearEncoding;
            tex.wrapS = tex.wrapT = T.RepeatWrapping;
            tex.anisotropy = 8;
            textures.set(file, tex);
        }
        return textures.get(file);
    }
    function apply(material) {
        if (!material || completed.has(material)) return material;
        const name = material.name;
        const brick = name === 'DC_ReceptieBrick';
        const paving = /^DC_Floor_Klinker/.test(name);
        const roof = /^(DC_Roof|Dark roof membrane|Weathered red fibre cement|Red roof faded sheets|Light transmitting roof sheets)$/.test(name);
        const steel = /^(DC_(Steel|Stal_Steel|Hall_Steel|MelkMeet_InteriorSteel|Depth_Metal)|Mat_GalvSteel|Galvanized steel|Gate_Steel)$/.test(name);
        const wood = /^(DC_Wood|DC_Timber|DC_Receptie_WhiteOak)$/.test(name);
        const concrete = /^(DC_Stal_Concrete|DC_BarnBase|Concrete|DC_Roof_Underside|Cream roof underside)$/.test(name);
        if (!(brick || paving || roof || steel || wood || concrete)) return material;
        completed.add(material);
        material.userData.keepStandard = true;
        material.userData.authoredSurface = true;
        if (brick || paving) {
            const file = brick ? 'pbr_receptie_brick' : 'ground_klinker';
            material.map = texture(file + '_diff', true);
            material.normalMap = texture(file + '_nor');
            material.normalScale.set(brick ? .18 : .22, brick ? .18 : .22);
            material.color.setRGB(1, 1, 1);
            material.roughness = .92;
            material.metalness = 0;
        }
        if (roof) {
            material.roughness = .82;
            material.metalness = name === 'DC_Roof' ? .08 : 0;
            material.normalScale?.set(.25, .25);
        }
        if (steel) { material.roughness = .48; material.metalness = .18; }
        if (wood) { material.roughness = .9; material.metalness = 0; material.normalScale?.set(.28, .28); }
        if (concrete) { material.roughness = 1; material.metalness = 0; }
        if (name === 'Red roof faded sheets') material.color.set('#a36b5b').convertSRGBToLinear();
        const corrugated = /^(Weathered red fibre cement|Red roof faded sheets|Light transmitting roof sheets)$/.test(name);
        const roofBase = new T.Color(name === 'DC_Roof' ? '#66777e' : name === 'Dark roof membrane' ? '#535751' : '#935b50').convertSRGBToLinear();
        const previous = material.onBeforeCompile;
        material.onBeforeCompile = shader => {
            previous?.call(material, shader);
            if (corrugated) {
                // Four-centimetre roof strips otherwise alias into large wavy bands.
                // Retain the authored pitch and silhouette; average only the rib normal at distance.
                shader.vertexShader = shader.vertexShader.replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
                    float ribDistance=length((modelViewMatrix*vec4(position,1.)).xyz);
                    objectNormal.z*=mix(.45,0.,smoothstep(18.,80.,ribDistance));
                    objectNormal=normalize(objectNormal);`);
            }
            if (roof && material.map) {
                shader.uniforms.roofBase = { value: roofBase };
                shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 roofBase;')
                    .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb=mix(roofBase,diffuseColor.rgb,.32);');
            }
            if (name === 'DC_Roof') {
                // Align sheet joints with the ridge, even on rotated sheds.
                shader.vertexShader = 'varying float vRoofPanel;\n' + shader.vertexShader.replace(
                    '#include <begin_vertex>', '#include <begin_vertex>\nvec3 roofNormal=inverseTransformDirection(normalMatrix*normal,viewMatrix);\nvec2 ridge=normalize(vec2(-roofNormal.z,roofNormal.x)+vec2(.0000001,0.));\nvRoofPanel=dot(ridge,(modelMatrix*vec4(transformed,1.)).xz)/1.07;');
                shader.fragmentShader = 'varying float vRoofPanel;\n' + shader.fragmentShader.replace(
                    '#include <color_fragment>', `#include <color_fragment>
                    float panel = vRoofPanel;
                    float px = max(.001,fwidth(panel));
                    float join = (1.-smoothstep(.007,.014+.5*px,abs(fract(panel+.5)-.5))) * min(1.,.04/px);
                    float fade = 1.-smoothstep(.09,.42,px);
                    diffuseColor.rgb *= 1.+fade*(.033*sin(floor(panel)*7.52)-.21*join);
                    `);
            }
            // Opaque intermediate-buffer tag: architectural detail gets lighter ink.
            shader.fragmentShader = shader.fragmentShader.replace('#include <dithering_fragment>',
                `#include <dithering_fragment>\ngl_FragColor.a=${paving ? '.75' : '.875'};`);
        };
        material.customProgramCacheKey = () => 'architectural-finish-v3-' + name;
        material.needsUpdate = true;
        return material;
    }
    return { apply };
}
