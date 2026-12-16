import { THREE as T } from '../lib/three.js';
import { propBatch } from './forecourt.js';

// Local x follows the diagonal cattle lane. The service road crosses it
// between two hinged steel decks. Keep both road approaches free.
const angle = -Math.atan2(14.2, 14.42);
const c = Math.cos(angle), s = Math.sin(angle);
export const crossing = (u, v) => [-175.04 + u*c + v*s, -38.77 - u*s + v*c];
const zinc = 0x9ca5a5, dark = 0x60676b;
export function fitCattleRoad(root, collision) {
    // Replace the six leaning picket runs including the short return.
    for (const mesh of [...root.children]) {
        if (/^Campus_Interior_Stal_Meet\.?0(08|09|10|11|12|16)$/.test(mesh.name)) root.remove(mesh);
    }
    const { part, box, batch } = propBatch(root);
    const block = ([x,z], y, w,h,d, color, yaw=0) => part(box(w,h,d).rotateY(yaw), color,x,y,z);
    function tube([x,z], y, [a,b], top, radius, color=zinc) {
        const axis = new T.Vector3(a-x,top-y,b-z);
        const geo = new T.CylinderGeometry(radius,radius,axis.length(),8);
        geo.applyMatrix4(new T.Matrix4().makeRotationFromQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),axis.normalize())));
        part(geo,color,(x+a)/2,(y+top)/2,(z+b)/2);
    }
    function solid([x,z], w,d,top,yaw=0) {
        collision.addBox({x,z,halfWidth:w/2,halfDepth:d/2,yaw,bottom:-.1,top},'meet-rail');
    }
    const posts = new Set();
    function rail(a,b,bays,gate=false) {
        const dx=b[0]-a[0], dz=b[1]-a[1], length=Math.hypot(dx,dz), yaw=Math.atan2(-dz,dx);
        const at = f => [a[0]+dx*f,a[1]+dz*f];
        solid(at(.5),length,.084,1.22,yaw);
        for (let i=0;i<=bays;i++) {
            const p=at(i/bays), key=p.map(x=>x.toFixed(4)).join();
            if(posts.has(key)) continue;
            posts.add(key);
            if (gate && bays===2) continue; // tall portal uprights below
            tube(p,-.08,p,1.27,.039);
            block(p,-.025,.135,.11,.135,dark,yaw);
            for(const h of [.31,.72,1.12]) tube(p,h-.04,p,h+.04,.048);
        }
        for(const y of gate?[.13,.46,.79,1.12]:[.31,.72,1.12]) tube(a,y,b,y,.028);
        if(gate) {
            if (bays===1) tube(at(.5),.13,at(.5),1.12,.021);
            for (const y of [.22,1.01]) block(at(.028),y,.162,.09,.11,dark,yaw);
            tube(at(.95),.12,at(.95),1.21,.022);
        }
    }
    // Closed cattle gates on each side of the road, clear across the deck.
    for (const side of [-1,1]) {
        const u=side*2.3;
        const p = v=>crossing(u,v);
        rail(p(0),p(3.84),2,true);
        for (const v of [0,1.92,3.84]) {
            tube(p(v),-.08,p(v),2.87,.05);
            block(p(v),.105,.24,.37,.48,dark,angle);
            block(p(v),2.75,.143,.13,.14,zinc,angle);
        }
        tube(p(0),2.75,p(3.84),2.75,.036);
        if(side===1) {
            block(p(1.92),2.86,.34,.25,.68,0x354e6b,angle);
            block(p(1.92),1.27,.17,.22,.209,dark,angle);
        }
    }
    for (const v of [.96,2.88]) block(crossing(0,v),.006,4.59,.055,1.908,0x797e81,angle);
    for(const side of [-1,1]) {
        const ramp=box(4.59,.019,1.22).rotateX(side*.087).rotateY(angle);
        const [x,z]=crossing(0,1.92+2.53*side);
        part(ramp,0x81868a,x,-.029,z);
    }
    rail(crossing(2.3,0),[-165.93,-29.8],5);
    rail(crossing(2.3,3.84),[-166.06,-25.08],6);
    rail(crossing(-2.3,3.84),[-186.42,-42.77],5);
    rail(crossing(-2.3,0),[-183.94,-47.55],5);
    rail([-183.94,-47.55],[-188.74,-49.27],2);
    rail([-188.74,-49.27],[-190.19,-50.43],1);
    // Flush parallel drainage channels along the grass edge.
    for (const dx of [-.135,.135]) {
        const a=[-180.09+dx,-8.32], b=[-180.49+dx,-34.54];
        block([(a[0]+b[0])/2,-21.43],-.079,.036,.012,26.22,0x72594d,.01525);
    }
    batch('Meetstal · livestock crossing', true);

    // Independent sections on either side of the transverse service road.
    for(const [a,b,n] of [[-50.43,-70.34,8],[-75.93,-134.57,24]]) {
        const mid=(a+b)/2;
        rail([-190.19,a],[-190.19,b],n);
        rail([-192.52,a],[-192.52,b],n);
        block([-192.52,mid],.051,.15,.15,a-b,0x989489);
        // Gutter at the drip edge and a timber purlin between the rafters.
        block([-190.09,mid],2.985,.14,.12,a-b,0x69767b);
        block([-191.82,mid],3.50,.105,.13,a-b,0x85694d);
        for (const z of [a-.19,b+.19]) {
            tube([-190.09,z],-.08,[-190.09,z],2.985,.052);
        }
    }
    rail([-190.19,-134.57],[-192.52,-134.57],1,true);
    batch('Meetstal · covered cattle races',true);

    // Gable pair on one pad, between the return lane and the sectional door.
    const z=-136.52;
    block([-202.68,z],-.055,6.12,.13,3.55,0xafa99c);
    for (const x of [-201.21,-204.15]) {
        const profile = [new T.Vector2(.13,.41),new T.Vector2(1.19,2.38)];
        for (let i=0;i<60;i++) {
            profile.push(new T.Vector2(1.22,2.40+i*.1),new T.Vector2(1.19,2.45+i*.1));
        }
        profile.push(new T.Vector2(.32,8.65),new T.Vector2(.32,8.75),new T.Vector2(0,8.75));
        part(new T.LatheGeometry(profile,32),0xafbbbf,x,0,z);
        tube([x,z],.24,[x,z],.45,.14,dark);
        for (const side of [-1,1]) {
            const front=[x+side*.86,z-.86], back=[front[0],z+.86];
            for (const foot of [front,back]) {
                block(foot,.045,.23,.07,.23,dark);
                tube(foot,.08,foot,2.91,.062);
            }
            tube(front,.34,back,1.97,.024);
            tube(front,1.97,back,.34,.024);
            tube(front,.34,[x-side*.86,z-.86],1.97,.024);
        }
        const fill=[x-.45,z-1.23];
        tube(fill,.28,fill,8.68,.068);
        tube(fill,8.68,[x,z],8.68,.068);
        for(const y of [.34,2.6,5.3,8.23]) tube(fill,y,fill,y+.09,.092,dark);
        solid([x,z],2.43,2.54,8.75);
    }
    block([-204.9,-138.04],.035,.39,.05,.39,0xd39818);
    part(new T.CylinderGeometry(.032,.16,.56,12),0xffbd20,-204.9,.34,-138.04);
    batch('Meetstal · twin feed silos',true);
}
