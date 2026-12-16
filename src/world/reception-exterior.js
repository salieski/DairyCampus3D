import { fitCanopy } from './reception-canopy.js';
import { THREE as T } from '../lib/three.js';
import { BufferGeometryUtils } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

function finish(color, options = {}) {
    const m = new T.MeshStandardMaterial({ color: new T.Color(color).convertSRGBToLinear(), ...options });
    m.userData.keepStandard = m.userData.authoredSurface = true;
    return m;
}

// The original geometry draws individual blocks, each sampling a whole brick
// pattern. Map one continuous running bond onto the backing walls instead.
function fitBrickwork(buildings, court) {
    const walls = buildings.getObjectByName('Receptie_Walls');
    const courses = buildings.getObjectByName('Receptie_BrickCourses');
    if (!walls || !courses) return;
    const texture = file => {
        const map = new T.TextureLoader().load('/pbr_red_brick_' + file + '.jpg');
        map.wrapS = map.wrapT = T.RepeatWrapping;
        map.anisotropy = 4;
        if (file === 'diff') map.encoding = T.sRGBEncoding;
        return map;
    };
    const brick = finish(0xfff5e5, { map: texture('diff'), normalMap: texture('nor'),
        normalScale: new T.Vector2(.35, .35), roughness: .93, side: T.DoubleSide });
    courses.visible = false;
    walls.updateWorldMatrix(true, true);
    walls.traverse(mesh => {
        if (!mesh.isMesh) return;
        const g = mesh.geometry;
        const { position, normal, uv } = g.attributes;
        const matrix = court.matrix.clone().invert().multiply(mesh.matrixWorld);
        const point = new T.Vector3(), direction = new T.Vector3();
        const assign = (material, index) => {
            if (material.name !== 'DC_ReceptieMortar') return material;
            const ranges = g.groups.length ? g.groups.filter(r => r.materialIndex === index)
                : [{ start: 0, count: g.index?.count ?? position.count }];
            for (const range of ranges) for (let k = range.start; k < range.start + range.count; k++) {
                const i = g.index ? g.index.getX(k) : k;
                point.fromBufferAttribute(position, i).applyMatrix4(matrix);
                direction.fromBufferAttribute(normal, i).transformDirection(matrix);
                uv.setXY(i, (Math.abs(direction.x) > .7 ? point.z : point.x) / 1.32, point.y / 1.46);
            }
            uv.needsUpdate = true;
            return brick;
        };
        mesh.material = Array.isArray(mesh.material) ? mesh.material.map(assign) : assign(mesh.material, 0);
    });
}

export function fitReceptionExterior(buildings, autoCollision) {
    const court = new T.Group();
    court.position.set(-9.9414, 0, 52.827);
    court.rotation.y = -Math.PI / 12;
    court.updateMatrix();
    fitBrickwork(buildings, court);
    fitSign(buildings);
    // The imported planks used one enormous orange texture across the
    // vestibule. Run weathered boards vertically, with fine grain along Y.
    const timber = buildings.getObjectByName('Campus_Walls_Wood_Ontvangst_Oostgevel');
    if (timber?.isMesh) {
        const boards = finish(0x9a9087, { roughness: .96, side: T.DoubleSide });
        boards.onBeforeCompile = shader => {
            shader.vertexShader = 'varying vec3 plankPos;\n' + shader.vertexShader.replace(
                '#include <begin_vertex>', '#include <begin_vertex>\nplankPos = (modelMatrix * vec4(position,1.)).xyz;');
            shader.fragmentShader = 'varying vec3 plankPos;\n' + shader.fragmentShader.replace(
                '#include <color_fragment>', `#include <color_fragment>
                float plank = plankPos.z * 6.5;
                float grain = sin(plank * 52. + 2. * sin(plank * 13. + plankPos.y));
                float edge = min(fract(plank),1. - fract(plank));
                float variation = fract(sin(floor(plank)*23.17)*721.);
                diffuseColor.rgb *= (.7 + .48*variation + .07*grain)
                    * (.45 + .55*smoothstep(.002,.021 + fwidth(plank),edge));`);
        };
        timber.material = boards;
        const fins = buildings.getObjectByName('Campus_Walls_Wood_Ontvangst_Lamellen');
        if (fins?.isMesh) {
            const larch = boards.clone();
            larch.customProgramCacheKey = () => 'south-larch-fins';
            larch.onBeforeCompile = shader => {
                boards.onBeforeCompile(shader);
                shader.fragmentShader = shader.fragmentShader.replace('plankPos.z * 6.5','plankPos.x * 6.5');
            };
            fins.material = larch;
        }
    }

    const charcoal = finish(0x303636), cream = finish(0xe4ddca), white = finish(0xe8ebe6);
    const concrete = finish(0x99978c), steel = finish(0x686f6c, { metalness: .28 });
    const blind = finish(0x404846), panel = finish(0x898e89);
    const east = buildings.getObjectByName('Receptie_EastFacade');
    const glass = [east?.material].flat().find(m => m?.userData?.interiorGlass)
        ?? finish(0x668084, { roughness: .18, metalness: .4 });
    const parts = new Map();
    function add(material, geometry) {
        if (!parts.has(material)) parts.set(material, []);
        parts.get(material).push(geometry);
    }
    function box(m, x, y, z, w, h, d) {
        add(m, new T.BoxGeometry(w, h, d).translate(x, y, z));
    }
    function block(x, z, width, depth, top) {
        autoCollision.addBox({ x, z, halfWidth: width / 2, halfDepth: depth / 2, bottom: -.3, top }, 'reception');
    }
    fitCanopy(buildings, {add, box, block, finish, concrete, steel});

    function condenser(x, base, z, facing) {
        box(white, x, base + .45, z, .42, .73, .94);
        for (const offset of [-.32, .32]) box(steel, x, base + .05, z + offset, .52, .1, .085);
        const face = x + facing * .218;
        add(charcoal, new T.CylinderGeometry(.293, .293, .02, 32).rotateZ(Math.PI / 2).translate(face, base + .45, z - .09));
        for (let i = -7; i <= 7; i++) {
            const dy = i * .037;
            box(panel, face + facing * .016, base + .45 + dy, z - .09, .014, .012, 2 * Math.sqrt(.085 - dy * dy));
        }
        box(steel, face, base + .63, z + .34, .02, .055, .15);
    }
    // Project the two glazed shopfronts independently, including glazed returns.
    for (const [z, width, x, h, count] of [[43.5, 2.50, 10.18, 3.12, 3], [40.39, 1.72, 9.77, 2.58, 2]]) {
        const depth = x - 8.59, center = x - depth / 2;
        block(center, z, depth, width, h);
        box(cream, center, h + .14, z, depth + .12, .29, width + .12);
        box(steel, center, h + .3, z, depth + .17, .055, width + .16);
        box(charcoal, center, .015, z, depth, .19, width);
        box(white, center, .44, z, depth, .68, width);
        box(glass, center, (h + .78) / 2, z, depth, h - .78, width);
        for (const y of [.79, h - .035]) box(charcoal, center, y, z, depth + .06, .085, width + .06);
        for (let i = 0; i <= count; i++) box(charcoal, x, h / 2, z - width / 2 + i * width / count, .105, h, .09);
        for (const side of [-1, 1]) box(charcoal, 9.12, h / 2, z + side * width / 2, .085, h, .08);
    }
    // Recessed corrugated return between the two glazed bays.
    box(cream,9.12,1.78,41.76,.11,3.72,.96);
    block(9.12,41.76,.11,.96,3.64);
    for(let i=0;i<8;i++) box(cream,9.19,1.78,41.34+i*.12,.028,3.72,.025);
    box(cream, 9.16, 3.11, 40.41, 1.24, .39, 1.83);
    for (const z of [39.93, 40.92]) condenser(9.4, 3.3, z, 1);

    // Service wing. Its straight wall meets the rotated brickwork at the north end.
    box(cream, -5.59, 2.21, 36.88, .22, 4.62, 8.36);
    block(-5.59, 36.88, .22, 8.36, 4.5);
    for (let i = 0; i < 46; i++) box(cream, -5.71, 2.21, 32.8 + i * .18, .028, 4.6, .028);
    for (const [z, w, count] of [[34.27, 1.1, 1], [38.32, 3.49, 4]]) {
        box(charcoal, -5.75, 2.11, z, .09, 1.48, w);
        box(glass, -5.81, 2.11, z, .045, 1.34, w - .14);
        for (let i = 1; i < count; i++) box(charcoal, -5.84, 2.11, z - w / 2 + i * w / count, .05, 1.4, .065);
        box(steel, -5.82, 1.35, z, .23, .055, w + .1);
    }
    for (const z of [37.58, 38.74]) {
        condenser(-6.07, -.055, z, -1);
        block(-6.07, z, .52, .94, .78);
    }

    // The door leaves stay attached to their original hinges.
    for (const id of ['00', '01']) buildings.getObjectByName('DoorLeaf_main-reception_' + id)?.traverse(mesh => {
        if (mesh.isMesh && mesh.material.name === 'Door_30363b') mesh.material = steel;
    });
    function localBox(m, u, y, v, w, h, d) {
        add(m, new T.BoxGeometry(w, h, d).translate(u, y, -v).applyMatrix4(court.matrix));
    }
    for (const v of [6.65, 9.53]) {
        localBox(charcoal, -.17, 2.53, v, .12, 5.19, 2.14);
        localBox(panel, -.24, .52, v, .045, .96, 1.98);
        localBox(glass, -.24, 1.47, v, .045, .92, 1.98);
        localBox(blind, -.24, 3.5, v, .045, 3.08, 1.98);
        localBox(charcoal, -.28, 1.95, v, .08, .065, 2.1);
        localBox(charcoal, -.28, 1.04, v, .08, .065, 2.1);
        for (let i = 0; i < 39; i++) localBox(steel, -.268, 2.02 + i * .078, v, .018, .014, 1.96);
        localBox(charcoal, -.28, 2.55, v, .05, 5.1, .07);
        localBox(charcoal, -.28, 2.55, v, .05, .09, 2.06);
    }
    const group = new T.Group();
    group.name = 'Reception exterior';
    for (const [material, pieces] of parts) {
        const mesh = new T.Mesh(BufferGeometryUtils.mergeBufferGeometries(pieces), material);
        mesh.castShadow = mesh.receiveShadow = true;
        group.add(mesh);
    }
    buildings.add(group);
    return group;
}

// Facade coordinates along the brickwork and outward, in campus metres.
function fitSign(buildings) {
    const logo=buildings.getObjectByName('Receptie_Logo');
    const lettering=buildings.getObjectByName('Receptie_Door_Lettering');
    if(!logo || !lettering) return;
    const c=Math.cos(Math.PI/12), s=Math.sin(Math.PI/12), wall=53.741, left=15.12;
    const v=new T.Vector3(), depths=[], colors=[];
    logo.updateWorldMatrix(true,false);
    const inverse=logo.matrixWorld.clone().invert();
    const g=logo.geometry.index?logo.geometry.toNonIndexed():logo.geometry.clone();
    const p=g.attributes.position;
    for(let i=0;i<p.count;i++) {
        v.fromBufferAttribute(p,i).applyMatrix4(logo.matrixWorld);
        const u=c*v.x+s*v.z-15.347+left;
        const relief=(-s*v.x+c*v.z-54.2);
        depths.push(Math.round(relief*1000));
        const d=wall-.001+relief*2.7;
        v.set(c*u-s*d,v.y,s*u+c*d).applyMatrix4(inverse);
        p.setXYZ(i,v.x,v.y,v.z);
    }
    // A single draw for the white faces, green returns and navy base strip.
    const color=new T.Color();
    for(let i=0;i<p.count;i+=3) {
        const d=Math.max(depths[i],depths[i+1],depths[i+2]);
        const face=depths[i]===depths[i+1] && depths[i]===depths[i+2];
        color.setHex(d<=43?0x00536b:face?0xf9fffe:d>55?0x547680:0x00ae69).convertSRGBToLinear();
        for(let j=0;j<3;j++) colors.push(color.r,color.g,color.b);
    }
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    g.computeVertexNormals();
    g.computeBoundingBox();
    g.computeBoundingSphere();
    logo.geometry=g;
    logo.material=finish(0xffffff,{vertexColors:true,side:T.DoubleSide});
    logo.castShadow=true;

    // Retain the separate welcome decal at the door. Replace the two
    // inconsistently padded slogan quads with a single left-aligned decal.
    lettering.updateWorldMatrix(true,false);
    const labels=lettering.geometry, q=labels.attributes.position;
    const welcome=labels.groups.find(group=>{
        const i=labels.index ? labels.index.getX(group.start) : group.start;
        v.fromBufferAttribute(q,i).applyMatrix4(lettering.matrixWorld);
        return c*v.x+s*v.z<13;
    });
    if(welcome) labels.setDrawRange(welcome.start,welcome.count);
    const canvas=document.createElement('canvas');
    canvas.width=1024;canvas.height=192;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='white';ctx.font='80px Arial';
    ctx.fillText('inspire the dairy chain',0,69);
    ctx.fillText('of tomorrow',0,159);
    const map=new T.CanvasTexture(canvas);
    map.anisotropy=4;
    const text=new T.Mesh(new T.PlaneGeometry(3.92,.735),new T.MeshBasicMaterial({map,transparent:true,depthWrite:false}));
    text.name='Dairy Campus motto';
    text.material.userData.keepStandard=true;
    const u=left+1.94,d=wall+.009;
    text.position.set(c*u-s*d,3.257,s*u+c*d);
    text.rotation.y=-Math.PI/12;
    buildings.add(text);
}
