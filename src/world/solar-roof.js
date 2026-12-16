import { THREE as T } from '../lib/three.js';

// Fit three runs between the two bands of roof lights on the yard side.
// The extents include the corrugation, so allow clearance above its crests.
export function addSolarRoof(root) {
    const roof = new T.Box3();
    root.traverse(m => {
        if (m.isMesh && m.userData.assembly === 'Red / roof') roof.expandByObject(m);
    });
    if (roof.isEmpty()) return;
    const crest = (roof.max.x + roof.min.x) / 2;
    const pitch = Math.atan2(roof.max.y - roof.min.y, roof.max.x - crest);
    const length = roof.max.z - roof.min.z;
    const columns = Math.floor((length - 4) / 1.1);
    const material = solarMaterial();
    const plates = new T.InstancedMesh(new T.BoxGeometry(1.71,.055,1.08),material,6*columns);
    plates.name = 'Praktijkstal roof solar modules';
    plates.userData.assembly = 'Red / roof solar modules';
    plates.receiveShadow = true;
    // r128 tests instances against the unit box. Keep the one batch together.
    plates.frustumCulled = false;
    const local = root.matrixWorld.clone().invert();
    const transform = new T.Matrix4();
    let index = 0;
    for (const band of [.5,2.5,4.5]) for (const row of [-1,1]) {
        const x = band*(roof.max.x-crest)/6 + row*.87*Math.cos(pitch);
        const y = roof.max.y - x*Math.tan(pitch) + .13;
        for (let i=0; i<columns; i++) {
            const z = (roof.max.z+roof.min.z)/2 + (i-(columns-1)/2)*1.1;
            transform.makeRotationZ(-pitch).setPosition(crest+x,y,z).premultiply(local);
            plates.setMatrixAt(index++,transform);
        }
    }
    root.add(plates);
    return plates;
}

function solarMaterial() {
    const material = new T.MeshStandardMaterial({
        color: new T.Color('#345479').convertSRGBToLinear(), metalness: .19, roughness: .31
    });
    material.userData.keepStandard = material.userData.authoredSurface = true;
    material.extensions = { derivatives: true };
    material.onBeforeCompile = shader => {
        shader.vertexShader = 'varying vec2 vCell;\n' + shader.vertexShader.replace(
            '#include <begin_vertex>', '#include <begin_vertex>\nvCell = uv;');
        shader.fragmentShader = 'varying vec2 vCell;\n' + shader.fragmentShader.replace(
            '#include <color_fragment>', `#include <color_fragment>
            vec2 aa = max(fwidth(vCell),vec2(.0001));
            vec2 edge = min(vCell,1.-vCell);
            vec2 frame = (1.-smoothstep(vec2(0.),aa+vec2(.013),edge))*min(1./aa*.04,vec2(1.));
            vec2 grid = vCell*vec2(10.,6.);
            vec2 cell = abs(fract(grid+.5)-.5);
            vec2 wire = (1.-smoothstep(vec2(.01),vec2(.055),cell))*(1.-smoothstep(vec2(.04),vec2(.5),fwidth(grid)));
            diffuseColor.rgb += vec3(.09,.12,.15)*max(wire.x,wire.y);
            diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.44,.49,.53),max(frame.x,frame.y));`);
    };
    return material;
}

// The east roof plane runs from the smaller hall ridge to the bike court.
export function visitorSolarRoof(buildings) {
    const pitch = Math.atan2(4.25, 9.56);
    const panels = new T.InstancedMesh(new T.BoxGeometry(1.71,.055,1.08),solarMaterial(),5*14);
    panels.name = 'Visitor hall · east solar array';
    panels.frustumCulled = false;
    const transform = new T.Matrix4();
    for (let row=0; row<5; row++) {
        const run = 2.03 + row*1.73;
        for (let col=0; col<14; col++) {
            transform.makeRotationZ(-pitch).setPosition(-15.54+run*Math.cos(pitch),
                14.21-run*Math.sin(pitch),58.85+1.1*col);
            panels.setMatrixAt(row*14+col,transform);
        }
    }
    buildings.add(panels);
}
