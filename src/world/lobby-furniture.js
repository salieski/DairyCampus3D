import { THREE as T } from '../lib/three.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

// The exported primitives share materials with the floor, frames and furniture.
// Filter the old pieces in reception coordinates before folding and BVH creation.
export function prepareLobbyFurniture(node, plan) {
    node.updateWorldMatrix(true,true);
    const point = new T.Vector3();
    for (const mesh of [...node.children]) {
        const name = mesh.material.name;
        if (['DC_Receptie_Green','DC_Receptie_Leaf','DC_Receptie_WindvangGrass'].includes(name)) {
            node.remove(mesh);
            continue;
        }
        const white = name === 'DC_Receptie_White';
        const coat = ['DC_Receptie_Dark','DC_Receptie_Navy'].includes(name);
        if (!white && !coat) continue;
        const g = mesh.geometry;
        const remove = Array.from({length:g.attributes.position.count}, (_,i)=>{
            point.fromBufferAttribute(g.attributes.position,i).applyMatrix4(mesh.matrixWorld);
            const [u,v] = plan.local(point.x,point.z);
            if (name==='DC_Receptie_Dark' && u<1 && v>7.9) return true;
            if (coat) return u>3.4 && u<3.52 && v<2 && point.y>.4;
            const arms = (u<1.2 && v>6 && v<6.73 || u>1.85 && u<2.5 && v>7.4 && v<8) && point.y>.2 && point.y<.9;
            const glazing = Math.abs(v-8.3)<.05;
            // Keep the service opening clear of both the centre post and transom.
            return arms || (glazing && (Math.abs(u-4.65)<.03 || Math.abs(point.y-1.935)<.03));
        });
        const keep = [];
        const indices = g.index.array;
        for (let i=0;i<indices.length;i+=3) {
            const a=indices[i], b=indices[i+1], c=indices[i+2];
            if (!(remove[a] && remove[b] && remove[c])) keep.push(a,b,c);
        }
        g.setIndex(keep);
    }
}

function turf(root,bench) {
    // Mottled pile across the rounded edges, with enough variation to read
    // at a distance without drawing thousands of individual grass blades.
    const size=128, pixels=new Uint8Array(size*size*4);
    let seed=41;
    for(let i=0;i<pixels.length;i+=4) {
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        const shade=.55+.65*seed/4294967296;
        pixels.set([97*shade,134*shade,51*shade,255],i);
    }
    const map=new T.DataTexture(pixels,size,size,T.RGBAFormat);
    map.encoding=T.sRGBEncoding;
    map.wrapS=map.wrapT=T.RepeatWrapping;
    map.repeat.set(3,1);
    map.generateMipmaps=true;
    map.minFilter=T.LinearMipmapLinearFilter;
    map.needsUpdate=true;
    const material=new T.MeshStandardMaterial({map,roughness:1});
    material.userData.keepStandard=material.userData.authoredSurface=true;
    for (const [w,h,d,x,y,z,angle,tilt] of [
        [1.71,.155,.67,bench.u+.027,.446,-bench.v+.027,bench.angle,0],
        [1.71,.655,.16,bench.u-.185,.8,-bench.v-.185,bench.angle,-.13],
        [3.18,.065,1.99,5.35,2.857,-1.05,0,0]
    ]) {
        const panel=new T.Mesh(new RoundedBoxGeometry(w,h,d,2,.053),material);
        panel.position.set(x,y,z);
        panel.rotation.set(tilt,angle,0,'YXZ');
        panel.castShadow=panel.receiveShadow=true;
        panel.name='Reception · artificial turf';
        root.add(panel);
    }
}

function coats({part,tube}) {
    // Gather the fabric around the hanger, splitting below the waist.
    for(const [v,color,length] of [[.42,0x102956,.94],[.59,0x222836,.87],[1.14,0x144278,1.02],
        [1.32,0x192f65,.93],[1.48,0x162554,.85],[1.64,0x102047,.89],[1.79,0x213566,.9]]) {
        const x=3.423+.025*Math.cos(v*37);
        tube([3.46,1.262,-v],[x,1.165,-v],.009,0xb7af98);
        const body=new T.CylinderGeometry(.085,.108,.48,18,8);
        const p=body.attributes.position;
        for(let i=0;i<p.count;i++) {
            const y=p.getY(i), a=Math.atan2(p.getX(i),p.getZ(i));
            const width=1+.09*Math.sin(7*a+2*y)-.42*Math.max(0,20*(y-.18));
            p.setXYZ(i,p.getX(i)*width,y,p.getZ(i)*width*.9);
        }
        body.computeVertexNormals();
        part(body,color,x,.936,-v);
        part(new T.TorusGeometry(.049,.016,6,14).rotateX(1.35),color,x,1.177,-v);
        for(const s of [-1,1]) {
            const side=-v+s*.047;
            tube([x,.739,side],[x-.03,1.19-length,side+s*.015],.058,color);
            tube([x-.018,1.119,side],[x-.075,.897,side+s*.034],.054,color);
            tube([x-.075,.91,side+s*.034],[x-.086,.628+.038*s,side+s*.043],.046,color);
        }
        tube([x-.091,1.127,-v],[x-.107,.705,-v],.003,0x797e88);
    }
}

export function fitLobby(tools,collision) {
    const {root,plan,part,box,tube,sign}=tools;
    const white=0xeeeae0,metal=0xa9aaa4;
    const bench=plan.layout.bench;
    turf(root,bench);
    coats(tools);
    box(3.645,2.085,-1.1,.11,.25,.38,0x272b2c);
    for(const s of [-1,1]) {
        const x=bench.u+s*.625,z=-bench.v-s*.625;
        for(const offset of [-.138,.138]) {
            tube([x+offset,.381,z+offset],[x+offset,.696,z+offset],.017,metal);
        }
        part(new RoundedBoxGeometry(.068,.044,.52,2,.018).rotateY(bench.angle),metal,x,.7,z);
    }
    // Branching dracaena in the existing white planter.
    for(const [x,y,z] of [[.55,2.22,-7.96],[.88,1.68,-7.93],[.48,1.36,-7.79]]) {
        tube([.65,.355,-8],[x,y,z],.019,0x806449);
        for(let i=0;i<24;i++) {
            const a=i*2.4, r=.14+.17*Math.sin(i*.68)**2;
            const leaf=new T.PlaneGeometry(.035,1,1,7), p=leaf.attributes.position;
            for(let j=0;j<p.count;j++) {
                const t=p.getY(j)+.5;
                p.setXYZ(j,p.getX(j)*(1-t*t),t*(.45-r)-t*t*r*1.6,r*t);
            }
            leaf.computeVertexNormals();
            part(leaf.rotateY(a),i%3?0x355423:0x718748,x,y,z);
        }
    }
    // Continuous office glazing above the hatch and the counter's layered edge.
    box(3.2875,2.16,-8.3,6.075,.068,.103,white);
    box(7.4875,2.16,-8.3,.425,.068,.103,white);
    box(4.65,3.686,-8.3,.055,3.062,.095,white);
    for(const y of [1.022,1.041]) box(4.4,y,-7.943,1.926,.004,.005,0xa47853);
    for(let i=0;i<3;i++) {
        box(5.14,1.064+i*.012,-8.08,.182,.012,.232,white);
    }
    box(5.14,1.097,-8.08,.182,.004,.232,0x438671);
    // Infill flush with the existing T-grid. Joints and recessed lights remain visible.
    for(let i=0;i<12;i++) for(let j=0;j<17;j++) {
        box(.5+i*.6,5.24,-.5-j*.6,.584,.03,.584,(i*13+j*23)%29===1?0xd4d0c7:white);
    }
    // Battened upper wall, leaving both borrowed-light windows unobstructed.
    for(let i=2;i<81;i++) {
        const v=(i+.5)*.13;
        if(Math.abs(v-3.5)<.47 || Math.abs(v-7.7)<.47) continue;
        box(7.628,4.125,-v,.028,2.18,.119,i%3?white:0xe9e5db);
    }
    // Freestanding aluminium A-frame beside the tall window.
    for(const s of [-1,1]) {
        const z=-5.51+s*.295;
        for(const side of [-1,1]) tube([1.086+side*.185,.005,z],[1.086,1.105,z],.014,metal);
        tube([.97,.45,z],[1.202,.45,z],.008,metal);
    }
    box(1.13,.685,-5.51,.072,.85,.59,metal);
    sign(1.17,.943,-5.51,.556,.128,Math.PI/2,['Welkom bij Dairy Campus'],'#315842','#ffffff');
    sign(1.17,.59,-5.51,.556,.576,Math.PI/2,['Bezoekers','Meld je bij de receptie','voor je bezoek aan','Dairy Campus.','','Visitors','Please check in','at reception.'],'#e2ebcb','#284938');
    const [x,z]=plan.world(1.086,5.51);
    collision.addBox({x,z,yaw:plan.angle,halfWidth:.19,halfDepth:.31,top:1.12},'lobby stand');
}
