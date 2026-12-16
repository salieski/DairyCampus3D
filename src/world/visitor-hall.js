import { THREE as T } from '../lib/three.js';
import { hallSeats, propBatch } from './forecourt.js';

// The mezzanine has its own axes, rotated 15 degrees from the court.
// Turn both seating blocks and the lectern about the same point, keeping
// the column between rows. Rotate in mesh space before physics is built.
export function reverseAuditorium(node) {
    const c=Math.cos(Math.PI/12), s=Math.sin(Math.PI/12);
    node.traverse(mesh=>{
        const material=mesh.material?.name;
        if(!['DC_Hall_Teal','DC_Hall_Galv','DC_Hall_Dark','DC_Hall_Green'].includes(material)) return;
        const g=mesh.geometry;
        if(g.userData.auditoriumTurned) return;
        const {position:p,normal}=g.attributes;
        for(let i=0;i<p.count;i++) {
            const x=p.getX(i)+35.64453, z=p.getZ(i)-58.05333;
            const u=c*x+s*z, v=c*z-s*x, y=p.getY(i);
            const seat=u>12.4 && u<22.2 && v>-2.3 && v<6.95 && y>3.48 && y<4.55;
            const lectern=u>9.2 && u<9.4 && v>5.1 && v<5.8 && y>3.48 && y<4.71;
            if (!(material==='DC_Hall_Teal'||material==='DC_Hall_Galv' ? seat : lectern)) continue;
            p.setXYZ(i,-35.64453+c*(32.89-u)-s*(4.62-v),y,58.05333+s*(32.89-u)+c*(4.62-v));
            if(normal) normal.setXYZ(i,-normal.getX(i),normal.getY(i),-normal.getZ(i));
        }
        p.needsUpdate=true;
        if(normal) normal.needsUpdate=true;
        g.computeBoundingSphere();
        g.computeBoundingBox();
        g.userData.auditoriumTurned=true;
    });
}

// The two window tables are pushed together, with two chairs per side.
// Keep their separate slabs, edge joints and support colliders in sync.
const X = -15.75, Z = 55.24, half = .79;

export function alignHallTable(node) {
    const m = /^Collider_Ontvangst_Table\.?00([12])$/.exec(node.name);
    if (!m) return;
    const side = m[1] === '1' ? 1 : -1;
    node.position.set(X + side * half / 2, .74, Z);
    node.scale.set(half / 2, .02, half);
}

function arrangeWindows(node) {
    node.traverse(mesh => {
        if (!/^DC_Hall_(Table|Seat|Birch)$/.test(mesh.material?.name)) return;
        const { position: p, normal } = mesh.geometry.attributes;
        for (let i=0; i<p.count; i++) {
            const x=p.getX(i), z=p.getZ(i);
            if (x < -22 || x > -12 || z > 56 || p.getY(i)>1.2) continue;
            const side=x>-17 ? 1 : -1;
            const center=side>0 ? -14.21 : -19.65;
            if (mesh.material.name==='DC_Hall_Table') {
                p.setX(i,X+side*half/2+Math.sign(x-center)*(half/2-.001));
                p.setZ(i,Z+Math.sign(z-54.9)*half);
                continue;
            }
            const end=Math.sign(z-54.9);
            const dx=x-center-Math.sign(x-center)*1.2, dz=z-54.9-end*.75;
            if (Math.sign(x-center)===side) {
                const turn=side*end;
                p.setX(i,X+side*1.1+turn*dz);
                p.setZ(i,Z+end*.36-turn*dx);
                if (normal) normal.setXYZ(i,turn*normal.getZ(i),normal.getY(i),-turn*normal.getX(i));
            } else {
                p.setX(i,X+side*.36+dx);
                p.setZ(i,Z+end*1.1+dz);
            }
        }
        mesh.geometry.computeBoundingSphere();
        mesh.geometry.computeBoundingBox();
    });
}

// One instanced sled frame per chair. Seat diagonals give the slab axes,
// so matching the two side rails to the back needs no per-chair metadata.
function chairFrames(buildings, seats) {
    const material=new T.MeshStandardMaterial({color:0x9b9e9c,roughness:.43,metalness:.27});
    material.userData.keepStandard=true;
    const legs=new T.InstancedMesh(new T.BoxGeometry(1,1,1),material,seats.length*8);
    legs.name='Visitor hall · chair frames';
    const matrix=new T.Matrix4(), scale=new T.Vector3(), local=new T.Matrix4();
    let n=0;
    for (const {x,z,yaw} of seats) {
        matrix.makeRotationY(yaw).setPosition(x,0,z);
        const bar=(u,y,v,w,h,d)=>{
            local.makeTranslation(u,y,v).scale(scale.set(w,h,d)).premultiply(matrix);
            legs.setMatrixAt(n++,local);
        };
        for (const u of [-.186,.186]) {
            for (const v of [-.17,.17]) bar(u,.23,v,.019,.439,.019);
            bar(u,.014,0,.019,.021,.36);
            bar(0,.429,Math.sign(u)*.17,.39,.024,.021);
        }
    }
    legs.frustumCulled=false;
    buildings.add(legs);
}

export function fitVisitorHall(node, buildings, collision) {
    arrangeWindows(node);
    const seats=[];
    hallSeats(node,collision,s=>seats.push(s));
    if (seats.length) chairFrames(buildings,seats);
    const {part, box, batch}=propBatch(buildings);
    const steel=0xa9b3b7, trim=0x5d686e, dark=0x283437;
    const V=T.Vector3;
    function pipe(a,b,r,color,sides=10) {
        const dir=b.clone().sub(a);
        const mid=a.clone().lerp(b,.5);
        const geometry=new T.CylinderGeometry(r,r,dir.length(),sides);
        geometry.applyMatrix4(new T.Matrix4().makeRotationFromQuaternion(new T.Quaternion().setFromUnitVectors(new V(0,1,0),dir.normalize())));
        part(geometry,color,mid.x,mid.y,mid.z);
    }
    for (const s of [-1,1]) {
        for (const t of [-1,1]) part(box(.036,.727,.036),steel,X+s*.72,.364,Z+t*.72);
        part(box(1.47,.05,.024),trim,X,.697,Z+s*.72);
        part(box(.024,.05,1.47),trim,X+s*.72,.697,Z);
    }
    // Ribbed vase and small seasonal bouquet on the joined tops.
    part(new T.CylinderGeometry(.067,.093,.237,14),0x35736c,X,.878,Z);
    for(let i=0;i<15;i++) {
        const a=i*2.4,r=.09+.14*Math.sin(i*12)**2;
        const tip=new V(X+Math.cos(a)*r,1.13+.12*Math.sin(i*34),Z+Math.sin(a)*r);
        pipe(new V(X,.967,Z),tip,.004,0x597332,5);
        part(new T.IcosahedronGeometry(.034),[0xe27e5c,0xf5c849,0xffeee0,0x92476e][i%4],tip.x,tip.y,tip.z);
    }
    // Pair of galvanised ducts along the sloping plywood fascia.
    const wall=(x,h)=>new V(x,h,58.42+(x+18.82)*Math.tan(Math.PI/12)-.39);
    for (const [h,r,end] of [[3.52,.244,-22.3],[4.12,.195,-25.5]]) {
        const a=wall(-11.35,h), b=wall(end,h);
        pipe(a,b,r,steel,28);
        for(let i=0;i<a.distanceTo(b);i+=.65) {
            const t=i/a.distanceTo(b);
            pipe(a.clone().lerp(b,t),a.clone().lerp(b,t+.002),r+.009,trim,28);
        }
        for(const x of [-13,-16,-19,-22]) {
            const p=wall(x,h);
            pipe(p,new V(x,h,p.z+.45),.048,trim);
        }
    }
    // Refreshment trolley parallel to the frosted partition near the cow.
    const x=-22.55, z=57.36, yaw=-Math.PI/12;
    const cart=(shape,color,u,y,v)=>{
        part(shape.rotateY(yaw),color,x+Math.cos(yaw)*u+Math.sin(yaw)*v,y,z-Math.sin(yaw)*u+Math.cos(yaw)*v);
    };
    for(const s of [-1,1]) for(const t of [-1,1]) {
        cart(new T.CylinderGeometry(.093,.093,.047,16).rotateX(Math.PI/2),dark,.38*s,.095,.25*t);
        cart(box(.033,.15,.035),steel,.38*s,.183,.21*t);
    }
    cart(box(.96,.074,.57),dark,0,.246,0);
    cart(box(.76,.67,.5),0x357a75,0,.615,0);
    cart(box(.8,.046,.53),steel,0,.964,0);
    cart(box(.56,.45,.43),dark,0,1.208,0);
    cart(box(.31,.145,.024),0xb9c9c5,0,1.301,-.222);
    for(const s of [-1,1]) cart(box(.032,.19,.014),steel,s*.127,1.118,-.219);
    collision.addBox({x,z,yaw,halfWidth:.48,halfDepth:.285,top:1.43},'visitor trolley');
    batch('Visitor hall · meeting room fittings',true);
}
