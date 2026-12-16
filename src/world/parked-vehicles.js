import { THREE as T } from '../lib/three.js';
import { propBatch, visitorRows, bayX } from './forecourt.js';

const rubber=0x232628, trim=0x323c41, steel=0x9ca5a6, glass=0x233541;
const white=0xe6e6db, amber=0xff9f28, red=0xb82823, plate=0xe9b829;

// Metres relative to the axle centreline. +X points towards the bonnet.
function chassis(out,x,z,yaw) {
    const c=Math.cos(yaw), s=Math.sin(yaw);
    function put(shape,color,u,y,v) {
        out.part(shape.rotateY(yaw),color,x+c*u+s*v,y-.08,z-s*u+c*v);
    }
    function box(color,u,y,v,w,h,d,angle=0) {
        put(out.box(w,h,d).rotateZ(angle),color,u,y,v);
    }
    function wheel(u,v,r,width,hub,tread=false) {
        const side=Math.sign(v), face=v+side*width/2;
        const disc=(radius,d,p,color)=>put(new T.CylinderGeometry(radius,radius,d,16).rotateX(Math.PI/2),color,u,r,p);
        disc(r,width,v,rubber);
        disc(.61*r,.025,face,hub);
        disc(.37*r,.04,face+.014*side,trim);
        disc(.19*r,.06,face+.025*side,hub);
        if(!tread) for(let i=0;i<3;i++) {
            box(steel,u,r,face+.036*side,.31,.026,.014,i*Math.PI/3);
        }
        if(tread) for(let i=0;i<16;i++) {
            const a=i*Math.PI/8;
            box(0x363739,u+.99*r*Math.cos(a),r+.99*r*Math.sin(a),v,.083,.101,width*1.04,a);
        }
    }
    // Eight-sided body sections with clipped corners and sloped pillars.
    function shell(color,levels) {
        const vertices=[], indices=[];
        for(const [y,back,front,w,cut] of levels) {
            const k=vertices.length/3;
            for(const sign of [-1,1]) {
                const a=sign<0?back:front, b=sign<0?front:back;
                vertices.push(a,y,sign*(w-cut),a-sign*cut,y,sign*w,b+sign*cut,y,sign*w,b,y,sign*(w-cut));
            }
            if(k) for(let i=0;i<8;i++) {
                const a=k+i,b=k+(i+1)%8;
                indices.push(a-8,a,b,b,b-8,a-8);
            }
        }
        const top=vertices.length/3-8;
        for(let i=1;i<7;i++) indices.push(top,top+i+1,top+i);
        const g=new T.BufferGeometry();
        g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
        g.setIndex(indices);
        const flat=g.toNonIndexed();
        flat.computeVertexNormals();
        put(flat,color,0,0,0);
    }
    return {box,wheel,shell,put};
}

function car(out,x,z,yaw,paint,wagon) {
    const {box,wheel,shell,put}=chassis(out,x,z,yaw);
    const rear=wagon?-2.23:-1.98, height=wagon?1.54:1.43;
    shell(paint,[[.25,rear+.12,2,.81,.19],[.48,rear,2.1,.88,.18],
        [.79,rear,2.05,.88,.14],[.92,rear+.085,1.31,.84,.13]]);
    shell(glass,[[.92,rear+.1,1.3,.823,.11],[height-.055,rear+.39,.58,.68,.11]]);
    shell(paint,[[height-.055,rear+.34,.61,.702,.1],[height,rear+.47,.53,.645,.13]]);
    box(trim,0,.225,0,3.8,.12,1.55);
    for(const side of [-1,1]) {
        for(const axle of [1.32,-1.29]) wheel(axle,side*.831,.327,.205,steel);
        // Pillars follow both the rake of the glass and the cabin taper.
        for(const [low,high,width,color] of [[1.207,.494,.085,paint],[-.32,-.32,.082,trim],
            [rear+.2,rear+.48,.145,paint]]) {
            const direction=new T.Vector3(high-low,height-.97,-side*.143);
            const pillar=out.box(width,direction.length(),.052);
            pillar.applyMatrix4(new T.Matrix4().makeRotationFromQuaternion(new T.Quaternion().setFromUnitVectors(
                new T.Vector3(0,1,0),direction.normalize())));
            put(pillar,color,(low+high)/2,(height+.864)/2,side*.753);
        }
        box(trim,(rear+1.4)/2,.921,side*.832,1.15-rear,.042,.032);
        box(trim,-.32,.57,side*.872,.013,.586,.018);
        box(trim,0,.257,side*.836,1.94,.072,.062);
        box(trim,2.067,.425,side*.62,.05,.083,.281);
        for(const u of [-1.22,-.13]) box(steel,u,.824,side*.875,.16,.03,.024);
        box(paint,.79,.999,side*.91,.165,.1,.24);
        box(white,2.053,.706,side*.508,.067,.135,.412);
        box(red,rear+.008,.758,side*.637,.069,.19,.235);
        if(wagon) box(trim,-.75,height+.035,side*.56,2.19,.047,.044);
    }
    box(trim,2.079,.565,0,.06,.24,1.19);
    for(const y of [.51,.603,.661]) box(steel,2.111,y,0,.012,.014,1.17);
    box(trim,2.057,.325,0,.065,.09,1.36);
    for(const u of [2.132,rear-.019]) box(plate,u,.56,0,.026,.119,.486);
    box(trim,rear-.016,.324,0,.045,.086,1.34);
}

function tractor(out,x,z,yaw,color,loader,rig) {
    const {box,wheel,put}=chassis(out,x,z,yaw);
    const hub=loader?steel:0xe6b641;
    box(trim,0,.69,0,3.69,.55,1.31);
    box(color,.97,1.248,0,2.08,.88,1.19);
    box(trim,2.02,1.24,0,.05,.69,1.09);
    for(let i=0;i<5;i++) box(steel,2.052,1.02+i*.103,0,.017,.024,.98);
    box(trim,-.78,1.36,0,1.75,.41,1.53);
    if (!rig) box(glass,-.78,2.107,0,1.57,1.159,1.45);
    else {
        box(rubber,-.96,1.62,0,.61,.15,.57);
        box(rubber,-1.23,1.91,0,.13,.65,.59,.12);
        box(trim,-.32,1.78,0,.07,.53,.07,.38);
        put(new T.TorusGeometry(.205,.021,6,16).rotateY(1.05),rubber,-.39,2,0);
        for (const u of [-1.56,0]) box(trim,u,1.67,0,.08,.23,1.46);
        for (const side of [-1,1]) {
            const door=new T.Group();
            door.position.set(-1.54,0,side*.742);
            rig.root.add(door);
            rig.doors[side]=door;
            const panels=propBatch(door);
            const leaf=chassis(panels,0,0,0);
            for(const h of [1.565,2.65]) leaf.box(trim,.76,h,0,1.52,.055,.055);
            leaf.box(color,.76,1.66,0,1.48,.16,.048);
            leaf.box(trim,1.49,2.11,0,.045,1.14,.055);
            leaf.box(steel,1.32,1.79,side*.052,.21,.046,.057);
            panels.batch('Cab door',true);
            const window=new T.Mesh(new T.BoxGeometry(1.45,.89,.018),rig.glazing);
            window.position.set(.75,2.1,0);
            door.add(window);
        }
        for(const u of [-1.56,0]) {
            const window=new T.Mesh(new T.BoxGeometry(.016,.89,1.43),rig.glazing);
            window.position.set(u,2.1,0);
            rig.root.add(window);
        }
    }
    box(color,-.78,2.75,0,1.86,.154,1.76);
    box(white,-.78,2.844,0,1.65,.057,1.62);
    put(new T.CylinderGeometry(.076,.09,.157,10),amber,-1.39,2.954,.62);
    box(trim,.27,1.95,-.47,.112,1.49,.112);
    box(trim,.32,2.69,-.47,.22,.11,.112,.29);
    for(const side of [-1,1]) {
        if (rig) {
            for(const front of [false,true]) {
                const axle=new T.Group(), tyre=propBatch(axle), r=front?.574:.838;
                axle.position.set(front?1.251:-1.16,r-.08,side*(front?.866:.881));
                chassis(tyre,0,0,0).wheel(0,side*.001,r,front?.39:.448,hub,true);
                tyre.batch('Agricultural tyre',true);
                const spin=axle.children[0];
                spin.geometry.translate(0,.08-r,0);
                rig.root.add(axle);
                rig.wheels.push({axle,spin,r,front});
            }
        } else {
            wheel(-1.16,side*.881,.733,.448,hub,true);
            wheel(1.251,side*.866,.733,.39,hub,true);
        }
        box(color,-1.165,1.742,side*.885,1.45,.095,.542);
        for(const u of (rig?[-1.56,.005]:[-1.56,-.74,.005])) box(trim,u,2.107,side*.726,.073,1.19,.074);
        box(trim,.005,2.49,side*.924,.043,.039,.41);
        box(trim,.005,2.404,side*1.106,.102,.273,.13);
        box(white,2.064,1.52,side*.39,.051,.145,.243);
        box(red,-1.885,1.74,side*.884,.05,.119,.174);
        for(let i=0;i<3;i++) box(steel,.014,.44+i*.24,side*.82,.432,.052,.25);
        if(loader) {
            box(0x687678,1.427,1.22,side*.694,3.23,.174,.159,-.44);
            box(steel,1.567,1.049,side*.796,1.84,.086,.084,-.43);
            box(trim,3.247,.367,side*1.09,1,.55,.067,-.18);
        }
    }
    if(loader) {
        box(trim,2.865,.436,0,.111,.764,2.246,.21);
        box(0x565c5c,3.294,.096,0,1.14,.135,2.246,-.044);
        box(steel,3.876,.047,0,.135,.062,2.25);
    } else box(trim,2.054,.756,0,.372,.482,1.159);
}

export function parkVehicles(buildings,collision) {
    const out=propBatch(buildings);
    const footprints=[];
    function block(x,z,halfWidth,halfDepth,top,tag) {
        collision.addBox({x,z,halfWidth,halfDepth,bottom:-.1,top},tag);
        footprints.push({x,z,halfWidth,halfDepth});
    }
    // Opposite rows face the centre aisle, with a few backed-in cars.
    for(const [row,bay,color,wagon,reverse] of [
        [0,0,0x354958,true],[0,1,0x237281,false,true],[0,2,0xd4d8da,false],
        [0,4,0x3e536a,true],[1,1,0xb53530,false],[1,3,0x243241,true,true],[1,5,0xe3e0d1,false]
    ]) {
        const x=bayX(bay),z=visitorRows[row];
        car(out,x,z,!!row!==!!reverse?-Math.PI/2:Math.PI/2,color,wagon);
        block(x,z,.93,2.12,1.48,'visitor car');
    }
    out.batch('Visitor parking · cars',true);
    const glazing=new T.MeshStandardMaterial({color:0x79a7b3,transparent:true,opacity:.27,depthWrite:false,roughness:.26});
    glazing.userData.keepStandard=true;
    const tractors=[[bayX(0),visitorRows[1],0x478050,-Math.PI/2],[-132,-85,0xb53f30,Math.PI]].map(([x,z,color,yaw])=>{
        const root=new T.Group(), body=propBatch(root);
        root.name='Tractor';
        root.position.set(x,-.08,z);
        root.rotation.y=yaw;
        buildings.add(root);
        const rig={root,glazing,doors:{},wheels:[],length:4.48,width:2.26};
        const frame=new T.Group();
        frame.position.y=.08;
        root.add(frame);
        tractor(body,0,0,0,color,false,rig);
        body.batch('Tractor body',true);
        // Chassis parts use the yard datum (-8 cm). Keep the moving origin at tyre level.
        for(const child of [...root.children]) if(child!==frame) frame.add(child);
        rig.collider=collision.vehicle({x,z,yaw,halfWidth:2.24,halfDepth:1.13,bottom:.18,top:2.73},'tractor');
        return rig;
    });

    tractor(out,-131,-94,Math.PI,0x378478,true);
    block(-131.94,-94,2.98,1.145,2.92,'wheel loader');
    // Spare pallets and orange cones against the edge of the service apron.
    for(let i=0;i<4;i++) {
        const y=i*.148-.08;
        for(const dz of [-.42,0,.42]) out.part(out.box(1.2,.11,.094),0x897053,-133.7,y+.055,-88.9+dz);
        for(let k=0;k<6;k++) out.part(out.box(.163,.038,1),k%2?0xb4956c:0xa5885d,-134.2+k*.2,y+.129,-88.9);
    }
    block(-133.7,-88.9,.6,.5,.52,'yard pallets');
    for(const z of [-90.36,-87.77]) {
        out.part(out.box(.36,.043,.36),trim,-133.7,-.058,z);
        out.part(new T.CylinderGeometry(.038,.148,.49,10),0xe76529,-133.7,.207,z);
        out.part(new T.CylinderGeometry(.072,.095,.093,10),white,-133.7,.258,z);
    }
    out.batch('Feeding barn · parked machinery and stores',true);
    // One instanced contact layer also grounds the tyres at low shadow settings.
    const shade=new T.MeshBasicMaterial({transparent:true,depthWrite:false,color:0x15191e});
    shade.userData.keepStandard=true;
    shade.onBeforeCompile=shader=>{
        shader.vertexShader='varying vec2 contactUV;\n'+shader.vertexShader.replace(
            '#include <begin_vertex>','#include <begin_vertex>\ncontactUV=uv*2.-1.;');
        shader.fragmentShader='varying vec2 contactUV;\n'+shader.fragmentShader.replace(
            '#include <color_fragment>',`#include <color_fragment>
            vec2 q=contactUV*contactUV;
            diffuseColor.a*=.52*(1.-smoothstep(.09,.95,dot(q,q)));`);
    };
    const contact=new T.InstancedMesh(new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),shade,footprints.length);
    contact.name='Tyre contact shadows';
    contact.frustumCulled=false;
    contact.raycast=()=>{};
    footprints.forEach(({x,z,halfWidth:w,halfDepth:d},i)=>{
        contact.setMatrixAt(i,new T.Matrix4().makeScale(2.42*w,1,2.68*d).setPosition(x,-.068,z));
    });
    buildings.add(contact);
    for(const {root} of tractors) {
        const shadow=new T.Mesh(contact.geometry,shade);
        shadow.scale.set(5.36,1,3);
        shadow.position.y=.012;
        shadow.raycast=()=>{};
        root.add(shadow);
    }
    return tractors;
}
