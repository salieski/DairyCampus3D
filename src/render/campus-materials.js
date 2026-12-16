import { createArchitecturalFinishes } from './architectural-finishes.js';
import { siteLandscapeMaterial } from './landscape-materials.js';
export function createCampusMaterials({ T } = {}) {
    const materialCache = new Map();
    const pbrLoader = new T.TextureLoader();
    const architecture = createArchitecturalFinishes(pbrLoader);
    const PBR = {
        roof: {
            map: 'corrugated_iron_grey',
            normal: 'corrugated_iron_nor',
            roughMap: 'corrugated_iron_rough',
            metalMap: 'corrugated_iron_metal',
            repeat: 1.8,
            color: '#667d84',
            scale: 0.9,
            rough: 0.6,
            metal: 0.2
        },
        door: {
            map: 'corrugated_iron_grey',
            normal: 'corrugated_iron_nor',
            roughMap: 'corrugated_iron_rough',
            repeat: 3,
            color: '#4b6663',
            scale: 0.7
        }
    };
    function pbrTexture(name, repeat, color) {
        const tex = pbrLoader.load('/pbr_' + name + '.jpg');
        if (color) tex.encoding = T.sRGBEncoding;
        tex.wrapS = tex.wrapT = T.RepeatWrapping;
        tex.repeat.set(repeat, repeat);
        tex.anisotropy = 8;
        return tex;
    }
    function claddingMaterial() {
        const color = document.createElement('canvas');
        const bump = document.createElement('canvas');
        color.width = color.height = bump.width = bump.height = 256;
        const c = color.getContext('2d');
        const n = bump.getContext('2d');
        c.fillStyle = '#3a4246';
        c.fillRect(0, 0, 256, 256);
        n.fillStyle = 'rgb(128,128,255)';
        n.fillRect(0, 0, 256, 256);
        let seed = 91;
        const rand = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
        for (let y = 0; y < 256; y += 21.33) {
            const top = Math.round(y);
            c.fillStyle = 'rgba(12,18,22,.75)';
            c.fillRect(0, top, 256, 2);
            c.fillStyle = 'rgba(160,172,176,.16)';
            c.fillRect(0, top + 2, 256, 1);
            c.fillStyle = `rgba(255,255,255,${0.015 + rand() * 0.03})`;
            c.fillRect(0, top + 3, 256, 18);
            n.fillStyle = 'rgb(128,40,215)';
            n.fillRect(0, top - 1, 256, 2);
            n.fillStyle = 'rgb(128,215,215)';
            n.fillRect(0, top + 1, 256, 2);
            n.fillStyle = 'rgb(128,150,250)';
            n.fillRect(0, top + 9, 256, 3);
        }
        const map = new T.CanvasTexture(color);
        map.encoding = T.sRGBEncoding;
        const normalMap = new T.CanvasTexture(bump);
        for (const t of [map, normalMap]) {
            t.wrapS = t.wrapT = T.RepeatWrapping;
            t.anisotropy = 8;
        }
        const material = new T.MeshStandardMaterial({
            map,
            normalMap,
            roughness: 0.7,
            metalness: 0.15,
            side: T.DoubleSide
        });
        material.normalScale.set(0.8, 0.8);
        return material;
    }
    function finish(kind) {
        if (materialCache.has(kind)) return materialCache.get(kind);
        if (kind === 'barn') {
            const material = claddingMaterial();
            materialCache.set(kind, material);
            return material;
        }
        const spec = PBR[kind];
        if (spec) {
            const material = new T.MeshStandardMaterial({
                color: new T.Color(spec.color).convertSRGBToLinear(),
                map: pbrTexture(spec.map, spec.repeat, true),
                normalMap: pbrTexture(spec.normal, spec.repeat, false),
                roughnessMap: spec.roughMap ? pbrTexture(spec.roughMap, spec.repeat, false) : null,
                metalnessMap: spec.metalMap ? pbrTexture(spec.metalMap, spec.repeat, false) : null,
                roughness: spec.rough ?? 0.9,
                metalness: spec.metal ?? 0,
                side: T.DoubleSide
            });
            material.normalScale.set(spec.scale, spec.scale);
            materialCache.set(kind, material);
            return material;
        }

        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 256;
        const c = canvas.getContext('2d');
        c.fillStyle = '#b9ad91';
        c.fillRect(0, 0, 256, 256);
        c.strokeStyle = 'rgba(42,56,47,.16)';
        c.lineWidth = 1.5;
        for (let y = 0; y <= 256; y += 48) {
            c.beginPath();
            c.moveTo(0, y);
            c.lineTo(256, y);
            c.stroke();
            for (let x = (y / 48) % 2 ? -64 : 0; x < 256; x += 128) {
                c.beginPath();
                c.moveTo(x, y);
                c.lineTo(x, y + 48);
                c.stroke();
            }
        }
        const tex = new T.CanvasTexture(canvas);
        tex.encoding = T.sRGBEncoding;
        tex.wrapS = tex.wrapT = T.RepeatWrapping;
        tex.anisotropy = 8;
        const material = new T.MeshStandardMaterial({ map: tex, roughness: 0.92, metalness: 0, side: T.DoubleSide });
        materialCache.set(kind, material);
        return material;
    }

    let skyReflection = null;
    function reflectionMap() {
        if (skyReflection) return skyReflection;
        const canvas = document.createElement('canvas');
        canvas.width = 512;
        canvas.height = 256;
        const c = canvas.getContext('2d');
        const sky = c.createLinearGradient(0, 0, 0, 128);
        sky.addColorStop(0, '#6f9fcb');
        sky.addColorStop(0.75, '#b9d3e4');
        sky.addColorStop(1, '#e6eef0');
        c.fillStyle = sky;
        c.fillRect(0, 0, 512, 128);
        let seed = 17;
        const rand = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
        c.fillStyle = 'rgba(255,255,255,.75)';
        for (let i = 0; i < 26; i++) {
            const x = rand() * 512,
                y = 30 + rand() * 70;
            for (let k = 0; k < 4; k++) {
                c.beginPath();
                c.ellipse(x + k * 11 - 16, y + rand() * 5, 14 + rand() * 16, 6 + rand() * 7, 0, 0, Math.PI * 2);
                c.fill();
            }
        }
        c.fillStyle = '#51683f';
        for (let x = 0; x < 512; x += 6) c.fillRect(x, 116 - rand() * 12, 7, 20);
        const ground = c.createLinearGradient(0, 128, 0, 256);
        ground.addColorStop(0, '#b3b9a4');
        ground.addColorStop(1, '#9aa38a');
        c.fillStyle = ground;
        c.fillRect(0, 128, 512, 128);
        skyReflection = new T.CanvasTexture(canvas);
        skyReflection.encoding = T.sRGBEncoding;
        skyReflection.mapping = T.EquirectangularReflectionMapping;
        return skyReflection;
    }

    let ribNormal = null;
    function ribs() {
        if (ribNormal) return ribNormal;
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 8;
        const c = canvas.getContext('2d');
        for (let x = 0; x < 256; x++) {
            const joint = x % 51 < 3;
            const nx = joint ? (x % 51 === 0 ? -0.8 : x % 51 === 2 ? 0.8 : 0) : Math.sin((x / 8) * Math.PI * 2) * 0.3;
            c.fillStyle = `rgb(${Math.round((nx * 0.5 + 0.5) * 255)},128,${Math.round(Math.sqrt(1 - nx * nx) * 127 + 128)})`;
            c.fillRect(x, 0, 1, 8);
        }
        ribNormal = new T.CanvasTexture(canvas);
        ribNormal.wrapS = ribNormal.wrapT = T.RepeatWrapping;
        return ribNormal;
    }

    const glassCache = {};
    function reflectiveGlass(name) {
        if (!/^DC_ReflectiveGlass(_SeeThrough|_Flat)?$/.test(name || '')) return null;
        if (glassCache[name]) return glassCache[name];
        const seeThrough = name === 'DC_ReflectiveGlass_SeeThrough';
        const material = new T.MeshStandardMaterial({
            color: new T.Color(seeThrough ? '#a9bdbf' : '#d2dcdc').convertSRGBToLinear(),
            envMap: reflectionMap(),
            envMapIntensity: seeThrough ? 1.25 : 1.05,
            normalMap: ribs(),
            roughness: 0.14,
            metalness: seeThrough ? 0.7 : 0.38,
            transparent: seeThrough,
            opacity: seeThrough ? 0.62 : 1,
            depthWrite: !seeThrough,
            side: T.DoubleSide
        });
        material.normalScale.set(0.35, 0.35);
        if (name === 'DC_ReflectiveGlass_Flat') {
            material.normalMap = null;
            material.color.set('#829a9d').convertSRGBToLinear();
            material.roughness = 0.22;
            material.metalness = 0.35;
            material.envMapIntensity = 1.2;
        }
        material.userData.keepStandard = true;
        material.userData.interiorGlass = true;
        glassCache[name] = material;
        return material;
    }

    function textureBuilding(mesh, wallKind = 'wall') {
        mesh.updateWorldMatrix(true, false);
        const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
        const pos = g.attributes.position;
        const buckets = [[], []];
        const uvs = [[], []];
        const a = new T.Vector3();
        const b = new T.Vector3();
        const c = new T.Vector3();
        const normal = new T.Vector3();

        for (let i = 0; i < pos.count; i += 3) {
            a.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
            b.fromBufferAttribute(pos, i + 1).applyMatrix4(mesh.matrixWorld);
            c.fromBufferAttribute(pos, i + 2).applyMatrix4(mesh.matrixWorld);
            normal.crossVectors(b.clone().sub(a), c.clone().sub(a)).normalize();
            const slope = Math.abs(normal.y) > 0.35;
            const kind = slope ? 1 : 0;
            for (let j = 0; j < 3; j++) {
                const v = new T.Vector3().fromBufferAttribute(pos, i + j);
                const w = v.clone().applyMatrix4(mesh.matrixWorld);
                buckets[kind].push(v.x, v.y, v.z);
                uvs[kind].push(slope ? w.x / 3 : (Math.abs(normal.x) > 0.5 ? w.z : w.x) / 3, slope ? w.z / 3 : w.y / 3);
            }
        }

        const geometry = new T.BufferGeometry();
        geometry.setAttribute('position', new T.Float32BufferAttribute(buckets.flat(), 3));
        geometry.setAttribute('uv', new T.Float32BufferAttribute(uvs.flat(), 2));
        let start = 0;
        buckets.forEach((bucket, i) => {
            geometry.addGroup(start, bucket.length / 3, i);
            start += bucket.length / 3;
        });
        geometry.computeVertexNormals();
        mesh.geometry = geometry;
        mesh.material = [finish(wallKind), finish('roof')];
        g.dispose();
    }
    const groundTextures = new Map();
    function groundTexture(kind) {
        if (!groundTextures.has(kind)) {
            const tex = pbrLoader.load(`/ground_${kind}_diff.jpg`);
            tex.encoding = T.sRGBEncoding;
            tex.wrapS = tex.wrapT = T.RepeatWrapping;
            tex.anisotropy = 8;
            groundTextures.set(kind, tex);
        }
        return groundTextures.get(kind);
    }
    function floorFallback(material) {
        if (!material || material.map) return material;
        const name = material.name.toLowerCase();
        const kind = /asphalt|asfalt/.test(name) ? 'asphalt' : /brick|klinker|paver/.test(name) ? 'klinker' : 'concrete';
        material.map = groundTexture(kind);
        material.color.setRGB(1, 1, 1);
        material.needsUpdate = true;
        return material;
    }

    function importedMaterial(material) {
        if (!material) return material;
        material = architecture.apply(material);
        const landscape = siteLandscapeMaterial(material);
        if (landscape !== material) return landscape;
        for (const tex of [material.map, material.normalMap]) {
            if (tex && tex.anisotropy < 8) { tex.anisotropy = 8; tex.needsUpdate = true; }
        }
        const reflective = reflectiveGlass(material.name);
        if (reflective) return reflective;
        if (/^(DC_BarnGlass|SF_Glass|DC_DoorGlazing|Window glass)(\.\d+)?$/.test(material.name) || /^DC_InteriorGlass/.test(material.name)) {
            material.userData.keepStandard = true;
            material.userData.interiorGlass = true;
            material.envMap = reflectionMap();
            material.envMapIntensity = 0.65;
            material.depthWrite = false;
        }
        if (/^DC_VentilationMesh_|^Curtain mesh(?:\.\d+)?$/.test(material.name)) {
            material.userData.keepStandard = true;
            material.userData.ventilationMesh = true;
            material.depthWrite = false;
            material.envMap = null;
        }
        if (material.name === 'DC_MelkMeet_Concrete') material.userData.keepStandard = true;
        if (/^DC_Rotary_(BrushedSteel|Couplings)$/.test(material.name)) {
            material.userData.keepStandard = true;
            material.envMap = reflectionMap();
            material.envMapIntensity = 0.6;
        }
        return material;
    }
    return {
        floorFallback,
        finish,
        reflectiveGlass,
        importedMaterial,
        textureBuilding
    };
}
