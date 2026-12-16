import { THREE as T } from '../lib/three.js';
import { propBatch } from './forecourt.js';

// Stretch the short inner inlet along the same axis as the northern reed
// bed. Pin the footbridge, outer roads and the pool at the southern end.
export function inletOffset(x,z) {
    const along = Math.max(0,Math.min((z+21)/11,(16-z)/26));
    const across = Math.max(0,Math.min(1,(x+68)/12,(-25-x)/14));
    return 19*along*across;
}

export function fitWetland(terrain) {
    const point = new T.Vector3();
    for (const name of ['Campus_Floors_Waters','Campus_Floors_Grass']) {
        const mesh=terrain.getObjectByName(name);
        if (!mesh || mesh.geometry.userData.inletFitted) continue;
        mesh.updateWorldMatrix(true,false);
        const inverse=mesh.matrixWorld.clone().invert();
        const g=mesh.geometry, p=g.attributes.position;
        for(let i=0;i<p.count;i++) {
            point.fromBufferAttribute(p,i).applyMatrix4(mesh.matrixWorld);
            const offset=inletOffset(point.x,point.z);
            // Long water edges interpolate between far fewer samples than
            // the turf. Tuck them under the bank to cover the chord error.
            const {x,z}=point;
            const margin=name==='Campus_Floors_Waters' && z>-22 && z<19 && x>-63 && x<-31
                ? (x<-58 ? -.45 : x>-36 ? .34 : x<-39 && x>-42 ? -.24 : x>-46 && x<=-42 ? .27 : 0)
                : 0;
            if(!offset && !margin) continue;
            point.x+=margin;
            point.z+=offset;
            point.applyMatrix4(inverse);
            p.setXYZ(i,point.x,point.y,point.z);
        }
        g.userData.inletFitted=true;
        p.needsUpdate=true;
        g.computeBoundingSphere();
        g.computeBoundingBox();
    }
}

// Surveyed ridge centres in metres. A pair of sloping faces sits above each
// existing ridge vent, keeping the open ends and the changes of pitch.
export function fitBarnRoofs(buildings) {
    const {box,part,batch}=propBatch(buildings);
    const zinc=0x9ca8af, milk=0xe1e7e9;
    function strip(x,y,z,start,end,half,slope,across=false) {
        const pitch=Math.atan(slope), length=end-start, mid=(start+end)/2;
        for(const sign of [-1,1]) {
            function cover(offset,w,h,d,at,color) {
                const shape=box(w,h,d).rotateZ(-sign*pitch);
                if(across) shape.rotateY(-Math.PI/2);
                part(shape,color,across?at:x+sign*offset,y+.13-slope*offset,across?z+sign*offset:at);
            }
            cover(half/2,half/Math.cos(pitch),.075,length,mid,milk);
            cover(half,.09,.157,length,mid,zinc);
            const bays=Math.ceil(length/5);
            for(let i=0;i<=bays;i++) cover(half/2,half/Math.cos(pitch),.095,.055,start+i*length/bays,zinc);
        }
    }
    strip(-199.56,9.70,0,-41.9,-4,2.25,.408);
    strip(-202.77,8.42,0,-133.7,-44.3,2.32,.405);
    strip(-141.58,9.78,0,-1,18.3,1.58,.405);
    strip(0,10.1,-15.75,-164,-130.4,1.45,.405,true);
    strip(-93.18,12.73,0,-65.7,-24.4,4.35,.325);
    for(const x of [-201.31,-196.03]) strip(x,7.59,0,-217.8,-154.9,2.59,.41);
    // The eastern service shed has a slightly skewed ridge. Lay out the
    // roof lights in the plane of the sheets, with the same skew.
    const shed=buildings.getObjectByName('Campus_Building_Shed_Practical');
    if(shed) {
        shed.traverse(m=>{
            if(!m.isMesh) return;
            function oxide(material) {
                if(material.name!=='DC_Roof') return material;
                const red=material.clone();
                red.color.set('#b76250').convertSRGBToLinear();
                red.userData.keepStandard=red.userData.authoredSurface=true;
                return red;
            }
            m.material=Array.isArray(m.material)?m.material.map(oxide):oxide(m.material);
        });
        for(let row=0; row<8; row++) {
            const z=6.9+row*6.43, ridge=45.97-(z-3)*.0041;
            for(const sign of [-1,1]) for(const u of [1.73,4.34]) {
                part(box(1.48,.055,2.03).rotateZ(-sign*.21).rotateY(-.0041),
                    milk,ridge+sign*u,7.14-u*.213,z);
            }
        }
    }
    batch('Campus · roof lights',false);
    // Reuse the four circular foundations. The two large covers have
    // different rises in the aerials, while the two smaller vessels match.
    // Tint only the digester shells on the shared silo mesh. A second
    // overlapping cylinder would flicker at the overview camera distance.
    const shells = buildings.getObjectByName('Campus_Silos');
    if (shells?.isMesh && !Array.isArray(shells.material)) {
        const material = shells.material.clone();
        material.userData.keepStandard = material.userData.authoredSurface = true;
        material.onBeforeCompile = shader => {
            shader.vertexShader = 'varying float digester;\n'+shader.vertexShader.replace(
                '#include <begin_vertex>', '#include <begin_vertex>\ndigester=step(72.,(modelMatrix*vec4(position,1.)).x);');
            shader.fragmentShader = 'varying float digester;\n'+shader.fragmentShader.replace(
                '#include <color_fragment>','#include <color_fragment>\ndiffuseColor.rgb=mix(diffuseColor.rgb,vec3(.049,.085,.081),digester);');
        };
        shells.material=material;
    }
    for(const [x,z,r,h] of [[85.24,-76.4,8.88,3.8],[86.38,-98.2,8.88,3.8],
        [107.82,-72.91,12,5.3],[108.42,-101.85,12,1.1]]) {
        part(new T.SphereGeometry(1,48,8,0,Math.PI*2,0,Math.PI/2).scale(r+.06,h,r+.06),milk,x,3.34,z);
        part(new T.CylinderGeometry(r+.09,r+.09,.15,48,1,true),zinc,x,3.32,z);
    }
    batch('Campus · digester membranes',true);
}

// Two staggered rows on the field side of the west approach. Trunks are
// outside the paved apron; retain a break in the row at the field access.
export function plantApproach(buildings,collision) {
    const {part,batch}=propBatch(buildings);
    const leaves=[0x799849,0x829e56,0x6e8c40,0x86a658];
    for(let i=0;i<18;i++) for(let row=0;row<2;row++) {
        if(i===9 || (row && i===17)) continue;
        const x=-216+i*6.28+row*2.9, z=32.4+row*6.7+.51*Math.sin(i*12.3);
        const h=4.2+.65*Math.sin(i*3.76+row);
        part(new T.CylinderGeometry(.055,.107,h,6),0x756453,x,h*.5-.52,z);
        for(let j=0;j<3;j++) {
            const a=i*3.72+j*2.1;
            const size=1.28+.22*Math.sin(a);
            part(new T.IcosahedronGeometry(size,0).scale(1,1.45,.95),
                leaves[(i+row+j)%4],x+.61*Math.cos(a),h-.6+.38*j,z+.61*Math.sin(a));
        }
        collision.addBox({x,z,halfWidth:.1,halfDepth:.1,bottom:-.55,top:h},'approach tree');
    }
    batch('Campus · young trees along west approach',true);

    // Low willow scrub on the teardrop island, well inside the waterline.
    const foliage=[0x697733,0x555f2c,0x939341,0x828334,0x6a792b];
    for(let i=0;i<42;i++) {
        const a=i*2.39996, r=Math.sqrt(i/42), size=1.48-.48*r+.22*Math.cos(i*7);
        const x=-48.33+3.45*r*Math.cos(a), z=109.5+5.9*r*Math.sin(a);
        part(new T.IcosahedronGeometry(size,0).scale(1,1.4,1),foliage[i%5],x,size*.61,z);
    }
    batch('Campus · pond island willows',true);
}

// The west ditch ended in the meadow in the export. Join the two runs at
// a mitred bend, ending at a grass crossing beside the entrance pond.
export function fieldDrain(terrain,lawn) {
    const water=terrain.getObjectByName('Campus_Floors_Waters');
    if (!water) return;
    const sections=[
        [-233.62,70.952,-228.716,72.791],
        [-233.62,151,-228.716,146.1],
        [-61,151,-61,146.1]
    ];
    const sheet=[], banks=[], triangles=[], slopes=[];
    for (const [x,z,u,v] of sections) {
        sheet.push(x,-.45,z,u,-.45,v);
        const west=x<-200, south=z>100;
        for(const [a,b,side] of [[x,z,1],[u,v,-1]]) {
            for(const [d,h] of [[-.08,-.52],[1.9,-.05],[5.2,-1.15]])
                banks.push(a-(west?side*d:0),h,b+(south?side*d:0));
        }
    }
    for(let i=0;i<2;i++) {
        const k=i*2;
        triangles.push(k,k+2,k+1,k+1,k+2,k+3);
        for(const j of [0,1,3,4]) {
            const a=i*6+j;
            if(j>=3) slopes.push(a,a+6,a+1,a+1,a+6,a+7);
            else slopes.push(a,a+1,a+6,a+1,a+7,a+6);
        }
    }
    function surface(name,positions,index,material) {
        const geo=new T.BufferGeometry();
        geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
        geo.setIndex(index);
        geo.computeVertexNormals();
        const mesh=new T.Mesh(geo,material);
        mesh.name=name;
        mesh.receiveShadow=true;
        terrain.add(mesh);
    }
    surface('Campus_Floors_Waters_West',sheet,triangles,water.material);
    surface('Campus_Floors_Grass_WestBanks',banks,slopes,lawn);
}

// Lower the overlapping field cover before building the polder sampler.
export function sinkDrainBed(site) {
    const parcel=site.getObjectByName('Site_Cover_Parcel_5');
    if(!parcel) return;
    const point=new T.Vector3();
    parcel.traverse(m=>{
        if(!m.isMesh) return;
        m.updateWorldMatrix(true,false);
        const inv=m.matrixWorld.clone().invert(), p=m.geometry.attributes.position;
        for(let i=0;i<p.count;i++) {
            point.fromBufferAttribute(p,i).applyMatrix4(m.matrixWorld);
            const d=Math.min(Math.max(Math.abs(point.x+231.17),71-point.z,point.z-149),
                Math.max(Math.abs(point.z-148.55),-231-point.x));
            if(d>=7) continue;
            point.y=Math.min(point.y,-.68+1.12*T.MathUtils.smoothstep(d,3.8,7));
            point.applyMatrix4(inv);
            p.setXYZ(i,point.x,point.y,point.z);
        }
        p.needsUpdate=true;
        m.geometry.computeVertexNormals();
        m.geometry.computeBoundingSphere();
        m.geometry.computeBoundingBox();
    });
}
