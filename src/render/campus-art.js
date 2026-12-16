import { THREE as T } from '../lib/three.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { addLawnVariation } from './lawn-variation.js';

export function createCampusArt(renderer) {
    const ramp = new T.DataTexture(new Uint8Array([75, 161, 246]), 3, 1, T.LuminanceFormat);
    ramp.minFilter = ramp.magFilter = T.NearestFilter;
    ramp.generateMipmaps = false;
    ramp.needsUpdate = true;

    const records = new WeakMap();
    const materials = new WeakMap();
    const ink = new T.Color('#253c3a').convertSRGBToLinear();
    const viewport = new T.Vector2();
    const lines = [1.35, .75].map(linewidth => new LineMaterial({
        color: ink.getHex(), linewidth, transparent: true, opacity: .70,
        depthWrite: false, fog: true,
    }));

    // Fade architectural linework in the shader, without per-object frame updates.
    for (const material of lines) {
        material.onBeforeCompile = shader => {
            shader.vertexShader = 'varying float vArchitectureDepth;\n' + shader.vertexShader;
            shader.vertexShader = shader.vertexShader.replace('#include <fog_vertex>', 'vArchitectureDepth=-mvPosition.z;\n#include <fog_vertex>');
            shader.fragmentShader = 'varying float vArchitectureDepth;\n' + shader.fragmentShader;
            shader.fragmentShader = shader.fragmentShader.replace('gl_FragColor = vec4( diffuseColor.rgb, alpha );',
                'gl_FragColor = vec4( diffuseColor.rgb, alpha * (1.0-smoothstep(35.,210.,vArchitectureDepth)) );');
        };
        material.customProgramCacheKey = () => 'campus-architectural-lines-v2';
    }

    const hullMaterials = new Map();
    const glassCanvas = document.createElement('canvas');
    glassCanvas.width = glassCanvas.height = 128;
    const glassPaint = glassCanvas.getContext('2d');
    glassPaint.fillStyle = '#aec5ca';
    glassPaint.fillRect(0, 0, 128, 128);
    glassPaint.fillStyle = '#c9dad6';
    glassPaint.beginPath();
    glassPaint.moveTo(0, 20);
    glassPaint.lineTo(128, 85);
    glassPaint.lineTo(128, 102);
    glassPaint.lineTo(0, 37);
    glassPaint.fill();
    const glassMap = new T.CanvasTexture(glassCanvas);
    glassMap.encoding = T.sRGBEncoding;

    function hullMaterial(skinned) {
        if (hullMaterials.has(skinned)) return hullMaterials.get(skinned);
        const material = new T.ShaderMaterial({
            uniforms: { ...T.UniformsUtils.clone(T.UniformsLib.fog), ink: { value: ink }, viewport: { value: viewport }, width: { value: 1.65 } },
            side: T.BackSide, depthWrite: false, fog: true, skinning: skinned,
            vertexShader: `
                uniform vec2 viewport; uniform float width;
                #include <common>
                #include <fog_pars_vertex>
                #include <morphtarget_pars_vertex>
                #include <skinning_pars_vertex>
                void main() {
                    #include <beginnormal_vertex>
                    #include <morphnormal_vertex>
                    #include <skinbase_vertex>
                    #include <skinnormal_vertex>
                    #include <defaultnormal_vertex>
                    #include <begin_vertex>
                    #include <morphtarget_vertex>
                    #include <skinning_vertex>
                    #include <project_vertex>
                    vec2 n = (projectionMatrix * vec4(transformedNormal, 0.0)).xy;
                    #ifdef FLIP_SIDED
                        n = -n;
                    #endif
                    float fade = clamp((440.0 + mvPosition.z) / 230.0, 0.0, 1.0);
                    gl_Position.xy += n / max(length(n), 0.0001) * width * 2.0 / viewport * gl_Position.w * fade;
                    #include <fog_vertex>
                }`,
            fragmentShader: `
                uniform vec3 ink;
                #include <common>
                #include <fog_pars_fragment>
                void main() {
                    gl_FragColor = vec4(ink, 1.0);
                    #include <fog_fragment>
                    #include <encodings_fragment>
                }`,
        });
        hullMaterials.set(skinned, material);
        return material;
    }

    function toon(original, skinned) {
        if (!original || original.isShaderMaterial || original.isMeshBasicMaterial || original.isMeshToonMaterial || original.userData.keepStandard) return original;

        let variants = materials.get(original);
        if (!variants) {
            variants = new Map();
            materials.set(original, variants);
        }
        if (variants.has(skinned)) return variants.get(skinned);

        const material = new T.MeshToonMaterial({
            color: original.color, map: original.map, gradientMap: ramp,
            transparent: original.transparent, opacity: original.opacity,
            alphaTest: original.alphaTest, side: original.side,
            depthWrite: original.depthWrite, vertexColors: original.vertexColors,
            polygonOffset: original.polygonOffset, polygonOffsetFactor: original.polygonOffsetFactor,
            polygonOffsetUnits: original.polygonOffsetUnits,
            skinning: skinned, morphTargets: original.morphTargets,
            emissive: original.emissive || 0x000000,
            normalMap: original.normalMap || null,
        });
        if (original.normalMap) material.normalScale.copy(original.normalScale);
        if (original.userData.lawnVariation) addLawnVariation(material);
        if (original.transparent && !original.map && original.opacity >= .2 && !original.userData.interiorGlass) {
            material.color.set('#88a8b3').convertSRGBToLinear();
            material.map = glassMap;
            material.opacity = Math.max(.58, original.opacity);
            material.depthWrite = false;
        }
        variants.set(skinned, material);
        return material;
    }

    function contour(mesh, curved, medium) {
        let outline;
        if (curved) {
            const material = hullMaterial(!!mesh.isSkinnedMesh);
            if (mesh.isInstancedMesh) {
                outline = new T.InstancedMesh(mesh.geometry, material, mesh.count);
                outline.instanceMatrix = mesh.instanceMatrix;
            } else if (mesh.isSkinnedMesh) {
                outline = new T.SkinnedMesh(mesh.geometry, material);
                outline.bindMode = mesh.bindMode;
                outline.bind(mesh.skeleton, mesh.bindMatrix);
            } else {
                outline = new T.Mesh(mesh.geometry, material);
            }
        } else {
            const edge = new T.EdgesGeometry(mesh.geometry, 38);
            const p = edge.attributes.position;
            const vertices = [];
            const a = new T.Vector3();
            const b = new T.Vector3();
            for (let i = 0; i < p.count; i += 2) {
                a.fromBufferAttribute(p, i);
                b.fromBufferAttribute(p, i + 1);
                if (a.distanceTo(b) < (medium ? .65 : 1.25)) continue;
                vertices.push(a.x, a.y, a.z, b.x, b.y, b.z);
            }
            edge.dispose();
            if (!vertices.length) return null;

            const geometry = new LineSegmentsGeometry();
            geometry.setPositions(vertices);
            outline = new LineSegments2(geometry, lines[medium ? 1 : 0]);
        }
        outline.name = 'Illustrated contour';
        outline.userData.campusInk = true;
        outline.raycast = () => {};
        mesh.add(outline);
        return outline;
    }

    function apply(root, enabled, actor = false) {
        if (!root) return;
        const meshes = [];
        root.traverse(m => { if (m.isMesh && !m.userData.campusInk) meshes.push(m); });

        for (const mesh of meshes) {
            let record = records.get(mesh);
            if (!record) {
                const original = mesh.material;
                const stylized = Array.isArray(original) ? original.map(m => toon(m, !!mesh.isSkinnedMesh)) : toon(original, !!mesh.isSkinnedMesh);
                const name = mesh.name;

                const major = /Building_|Roofs|Silos/.test(name);
                const secondary = /Walls_Connector|Service_Gable|Window_(Jamb|Head)|DoorFrames/.test(name)
                    || (mesh.parent?.name.startsWith('Door ') && !original?.isMeshBasicMaterial);
                const solidActor = (actor || mesh.userData.campusCow) && !(original?.isMeshBasicMaterial) && !(original?.transparent);

                const outline = solidActor || /Silos/.test(name) ? contour(mesh, true, false)
                    : major || secondary ? contour(mesh, false, secondary)
                    : null;
                record = { original, stylized, outline };
                records.set(mesh, record);
            }
            mesh.material = enabled ? record.stylized : record.original;
            if (record.outline) record.outline.visible = enabled;
        }
    }

    let nextScan = 0;
    let lastEnabled = null;

    return {
        update(time, campus, actors, clouds) {
            renderer.getSize(viewport);
            lines.forEach(m => m.resolution.copy(viewport));

            const enabled = campus.root.visible;
            if (time < nextScan && enabled === lastEnabled) return;
            nextScan = time + .4;
            lastEnabled = enabled;

            apply(campus.root, enabled);
            apply(clouds, enabled);
            actors.forEach(actor => apply(actor, enabled, true));
        },
    };
}
