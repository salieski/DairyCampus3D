import { barnFinish } from '../render/barn-wear.js';
import { THREE as T } from '../lib/three.js';

// Inside the exported rail lines. Solid screens divide the rear cubicle rows.
export const MEET_PENS = [
    { left: -205.445, right: -190.04, start: -39.93, end: -18.93, height: .08, bays: 12, meters: 2 },
    { left: -205.845, right: -195.84, start: -63.93, end: -46.93, height: 0, bays: 10 },
    { left: -205.845, right: -195.97, start: -87.43, end: -75.43, height: 0, bays: 7 },
    ...[[-99.63,-87.63], [-109.93,-99.63], [-123.63,-111.63], [-131.93,-123.63]]
        .map(([start,end]) => ({ left: -207.49, right: -195.05, start, end, height: 0, cubicles: true }))
];

export function meetZones(zones) {
    const result = [];
    for (const pen of MEET_PENS) {
        const { left, right, start, end, height } = pen;
        const z = (start + end) / 2;
        if (pen.cubicles) {
            for (const bed of zones) {
                if (bed.kind !== 'bed' || !Number.isFinite(bed.yaw)) continue;
                const a = Math.max(start + .15, bed.z - bed.d/2), b = Math.min(end - .15, bed.z + bed.d/2);
                if (b - a >= 1.15) result.push({ ...bed, pen, z: (a+b)/2, d: b-a });
            }
        } else {
            result.push({ kind: 'bed', x: (left+right)/2, z, w: right-left, d: end-start, height, yaw: null, pen });
        }
        // The GLB has a silage windrow in front of the cubicles already.
        const pitch = pen.bays && (end-start)/(pen.bays*2);
        // The last two feeding places beside the nursery use individual intake bins.
        // Leave the service bay at each end free, as on the continuous fences.
        const metered = pen.meters ? pen.meters * pitch : 0;
        const feed = { kind: 'feed', x: left+.2, w: .4, pitch, yaw: -Math.PI/2, height, pen };
        result.push({ ...feed, z: z-metered/2, d: end-start-(pitch ? pitch*2 : 1.6)-metered, bakedFeed: !!pen.cubicles });
        if (metered) result.push({ ...feed, z: end-pitch-metered/2, d: metered, bakedFeed: true });
    }
    return result;
}

// Remove only the 44 mm vertical pickets between the continuous rails.
const picketLevel = y => Math.abs(y-.12)<.002 || Math.abs(y-1.25)<.002;
export function isFeedPicket(p, i) {
    // Keep the frame of the nursery gate but remove its feed pickets.
    if (Math.abs(p.getZ(i)+18.93)<.04 && p.getX(i)>-199.69 && p.getX(i)<-198.37 &&
        Math.abs(p.getZ(i+1)+18.93)<.04 && Math.abs(p.getZ(i+2)+18.93)<.04 &&
        Math.max(p.getY(i),p.getY(i+1),p.getY(i+2))<1.27 &&
        Math.min(p.getY(i),p.getY(i+1),p.getY(i+2))>.11) return true;
    // A second run of fencing down the middle of the feed lane
    // separates the feed from the trolley. Retain the cubicle fence
    // starting at the first white partition and its end post.
    if (Math.max(p.getZ(i),p.getZ(i+1),p.getZ(i+2))>-87.58 && p.getY(i)<1.36 && Math.abs(p.getX(i)+207.495)<.07 &&
        Math.abs(p.getX(i+1)+207.495)<.07 && Math.abs(p.getX(i+2)+207.495)<.07) return true;
    if (!picketLevel(p.getY(i)) || !picketLevel(p.getY(i+1)) || !picketLevel(p.getY(i+2))) return false;
    return MEET_PENS.some(({ left, start, end, cubicles }) => !cubicles &&
        p.getZ(i)>start+.09 && p.getZ(i)<end-.09 &&
        Math.abs(p.getX(i)-left)<.03 && Math.abs(p.getX(i+1)-left)<.03 && Math.abs(p.getX(i+2)-left)<.03);
}

export function addHeadlocks(group) {
    const pieces = [];
    const up = new T.Vector3(0,1,0);
    for (const { left, start, end, cubicles, bays, meters } of MEET_PENS) {
        if (cubicles) continue;
        const pitch = (end-start)/(bays*2);
        const bar = (base, top) => {
            const delta = new T.Vector3(0,1.13,top-base);
            pieces.push(new T.Matrix4().compose(
                new T.Vector3(left,.685,(base+top)/2),
                new T.Quaternion().setFromUnitVectors(up,delta.clone().normalize()),
                new T.Vector3(1,delta.length(),1)));
        };
        for (let i=0; i<bays*2-(meters ? meters+1 : 0); i++) {
            const a = start + pitch*i;
            if (i%2) bar(a,a);
            bar(a+pitch*.04,a+pitch*.25);
        }
    }
    const steel = barnFinish('zinc');
    steel.color.setRGB(.395,.441,.454);
    const locks = new T.InstancedMesh(new T.CylinderGeometry(.026,.026,1,8),steel,pieces.length);
    pieces.forEach((m,i)=>locks.setMatrixAt(i,m));
    locks.name = 'Meet · verzinkte voerhekken';
    locks.castShadow = locks.receiveShadow = true;
    group.add(locks);
    fitAisle(group,steel);
}

// Repeated portal frames, feed rail collars and suspended strip lights share
// two instance buffers and follow the barn's interior visibility switch.
function fitAisle(group,steel) {
    const frame=[], lamps=[];
    function member(x,y,z,w,h,d,pitch=0) {
        frame.push(new T.Matrix4().makeRotationZ(pitch).scale(new T.Vector3(w,h,d)).setPosition(x,y,z));
    }
    for (const {left,start,end,bays,cubicles} of MEET_PENS) {
        if(cubicles) continue;
        const span=end-start;
        member(left,1.31,start+span/2,.079,.084,span);
        for(let i=0;i<=bays;i++) {
            const z=start+span*i/bays;
            member(left,1.26,z,.11,.21,.115);
            member(left-.059,1.25,z,.023,.042,.043);
            if(i%3===0 || i===bays) {
                member(left,1.89,z,.092,1.22,.092);
                member(left,1.42,z,.14,.12,.135);
            }
        }
        member(left,2.51,start+span/2,.075,.09,span);
    }
    for(const [start,end,eave,ridge] of [[-41.9,-4,4.12,-199.56],[-133.7,-44.3,3.94,-202.77]]) {
        const rise=.405, span=ridge+212.55, count=Math.ceil((end-start)/5.5);
        const mid=(end+start)/2;
        for(let j=1;j<5;j++) {
            const u=span*j/5;
            member(-212.55+u,eave+rise*u-.32,mid,.096,.135,end-start,Math.atan(rise));
        }
        member(-209.55,3.88,mid,.066,.07,end-start);
        for(let i=0;i<count;i++) {
            const z=start+(end-start)*(i+.5)/count;
            member(-212.55,eave/2-.16,z,.145,eave-.32,.145);
            member(-212.55+span/2,eave+rise*span/2-.49,z,span*Math.hypot(1,rise),.22,.115,Math.atan(rise));
            member(-211.75,eave+.8*rise-1.05,z,Math.hypot(1.6,1.76),.115,.104,Math.atan2(1.76,1.6));
            member(-209.55,(eave+rise*3-.56+3.88)/2,z,.033,eave+rise*3-.56-3.88,.033);
            member(-209.55,3.81,z,.28,.10,1.48);
            lamps.push(new T.Matrix4().makeScale(.215,.045,1.39).setPosition(-209.55,3.74,z));
        }
    }
    const box=new T.BoxGeometry();
    for (const [parts,material,name] of [[frame,steel,'Meet · steelwork'],[lamps,new T.MeshBasicMaterial({color:0xfff4d5}),'Meet · aisle lights']]) {
        const mesh=new T.InstancedMesh(box,material,parts.length);
        parts.forEach((m,i)=>mesh.setMatrixAt(i,m));
        mesh.name=name;
        mesh.receiveShadow=parts===frame;
        group.add(mesh);
    }

}
