import { clipPolygon } from './mesh-clipping.js';
import { hedgeGeometry } from './campus-hedges.js';
import { THREE as T } from '../lib/three.js';
import { BufferGeometryUtils } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// The vehicle origins, collision boxes and stripes share the same bay grid.
export const visitorRows = [88.75,76.75];
export const bayX = i => 18.75+(i+.5)*2.55;

// Leave the middle of the approach open for the bike arrival and race start.
export const planters = [[11.7,57.5],[10.45,61.0],[7.5,69.0],[6.35,72.2]];

export function dressForecourt(buildings, collision) {
    const { part, batch, box } = propBatch(buildings);
    plantReception(part, batch, box, collision);
    visitorBikes(buildings,collision);
}

export function propBatch(buildings) {
    const pieces = [];
    function part(g, hex, x, y, z) {
        const color = new T.Color(hex).convertSRGBToLinear();
        // Merge indexed parts without expanding each triangle into three
        // new vertices. Preserve sharp edges and per-face normals.
        const plain = g.clone();
        if (!plain.index) plain.setIndex(Array.from({length:plain.attributes.position.count},(_,i)=>i));
        const colors = new T.BufferAttribute(new Float32Array(plain.attributes.position.count*3),3);
        for (let i=0;i<colors.count;i++) colors.setXYZ(i,color.r,color.g,color.b);
        plain.setAttribute('color',colors);
        plain.deleteAttribute('uv');
        pieces.push(plain.translate(x,y,z));
    }
    function batch(name, casts) {
        const material = new T.MeshStandardMaterial({vertexColors:true,roughness:.88,side:T.DoubleSide});
        material.userData.keepStandard = material.userData.authoredSurface = true;
        const mesh = new T.Mesh(BufferGeometryUtils.mergeBufferGeometries(pieces),material);
        mesh.name = name;
        mesh.castShadow = casts;
        mesh.receiveShadow = true;
        buildings.add(mesh);
        pieces.length = 0;
    }
    const box = (w,h,d) => new T.BoxGeometry(w,h,d);
    return { part, batch, box };
}

function plantReception(part, batch, box, collision) {
    for (const [x,z] of planters) {
        part(box(.89,.54,.89),0x8e887e,x,.19,z);
        part(box(.92,.065,.92),0xa7a090,x,.46,z);
        // Washed aggregate on the four exposed faces.
        for(let i=0;i<96;i++) {
            const u=.85*Math.sin(i*37+x)*.5, v=.19+.25*Math.sin(i*17.27);
            const chip = i%3 ? 0x645f56 : 0xbfb8ab;
            for (const sign of [-1,1]) {
                part(new T.OctahedronGeometry(.012),chip,x+sign*.444,v,z+u);
                part(new T.OctahedronGeometry(.012),chip,x+u,v,z+sign*.444);
            }
        }
        part(box(.8,.05,.8),0x393423,x,.5,z);
        for (let i=0;i<34;i++) {
            const a = i*2.4+x, r = .083*Math.sqrt(i);
            const px = x+r*Math.sin(a), pz = z+r*Math.cos(a);
            const h = .78-.34*r+.047*Math.sin(i*9);
            part(new T.IcosahedronGeometry(.155,0).scale(1,1.3,1), i%2 ? 0x485c26 : 0x607435,px,h-.085,pz);
            for(let j=0;j<5;j++) {
                const b=a+j*2.4;
                const yellow = Math.sin(a*2+x)>.53;
                const petals = yellow ? [0xf8c626,0xf6a90a] : [0x553880,0x8e50ac,0x622998];
                part(new T.OctahedronGeometry(.046,0).scale(1.35,.8,1),
                    petals[j%petals.length],px+.09*Math.sin(b),h+.063-.011*j,pz+.09*Math.cos(b));
            }
        }
        collision.addBox({x,z,halfWidth:.46,halfDepth:.46,bottom:-.1,top:.84},'forecourt');
    }
    // Three fabric banners on the lawn overlooking the visitor spaces.
    for (const x of [25,29,33]) {
        const z=55.8;
        part(new T.CylinderGeometry(.032,.057,6.9,8),0xe0ded3,x,3.25,z);
        const cloth = new T.PlaneGeometry(1.05,3,14,6);
        const p = cloth.attributes.position;
        for(let i=0;i<p.count;i++) {
            const u=p.getX(i)+.525, v=p.getY(i);
            p.setXYZ(i,u,v-.17*u*u,u*.14*Math.sin(8*u+.64*v+x));
        }
        cloth.computeVertexNormals();
        part(cloth,x===29?0xd9e2d6:0x426e67,x,5.08,z);
        collision.addBox({x,z,halfWidth:.055,halfDepth:.055,bottom:-.2,top:6.7},'forecourt');
    }
    batch('Reception planting and flags',true);
    // Opposing banks of visitor bays, leaving a clear 7 m through lane.
    for(const z of visitorRows) {
        const end=z<82?-2.45:2.45;
        for(let i=0;i<=6;i++) {
            part(new T.PlaneGeometry(.083,4.95).rotateX(-Math.PI/2),0xd6cdb7,bayX(i-.5),-.075,z);
        }
        part(new T.PlaneGeometry(15.3,.082).rotateX(-Math.PI/2),0xd6cdb7,26.4,-.075,z+end);
    }
    batch('Visitor bay paint',false);
}

// On the concrete apron beside the twin silos, clear of the section door.
export function dressMeetApron(buildings, collision) {
    const { part, batch, box } = propBatch(buildings);
    const x=-198.36, z=-1.73, ground=-.08;
    for (const dx of [-.51,.51]) for (const dz of [-.28,.28])
        part(new T.CylinderGeometry(.095,.095,.07,10).rotateZ(Math.PI/2),0x262625,x+dx,ground+.095,z+dz);
    part(box(1.23,.84,.83),0x24539a,x,ground+.605,z);
    part(box(1.31,.084,.9),0x163573,x,ground+1.02,z);
    part(box(1.33,.092,.92),0x282e38,x,ground+1.1,z);
    for (const dx of [-.56,-.44,.44,.56])
        part(box(.033,.74,.042),0x1e4581,x+dx,ground+.63,z+.42);
    part(box(.38,.17,.02),0xd6d5bd,x,ground+.73,z+.42);
    collision.addBox({x,z,halfWidth:.665,halfDepth:.46,bottom:ground,top:ground+1.15},'meet-apron');
    const stack=-196.52;
    for(let i=0;i<3;i++){
        const y=ground+.15*i, shift=.032*Math.sin(i*9);
        for(const dz of [-.34,0,.34])
            part(box(1.2,.026,.12),0x876846,stack+shift,y+.013,z+dz);
        for(const dx of [-.52,0,.52])
            part(box(.12,.098,.8),0x977150,stack+dx+shift,y+.075,z);
        for(let j=0;j<6;j++)
            part(box(1.2,.026,.113),j%2?0xb59772:0xa3805a,stack+shift,y+.137,z-.336+j*.1344);
    }
    collision.addBox({x:stack,z,halfWidth:.635,halfDepth:.4,bottom:ground,top:ground+.45},'meet-apron');
    batch('Meet apron bin and pallets',true);

}

// Read each square seat from the export before its material groups are merged.
// Both triangles share the diagonal, including on rotated auditorium chairs.
export function hallSeats(node, collision, registerSeat) {
    node.updateWorldMatrix(true,true);
    const seen = new Set();
    node.traverse(mesh => {
        if (mesh.material?.name !== 'DC_Hall_Seat') return;
        const {index,attributes:{position}} = mesh.geometry;
        const vertices = [new T.Vector3(), new T.Vector3(), new T.Vector3()];
        for (let i=0; i<(index?.count ?? position.count); i+=3) {
            vertices.forEach((v,j) => v.fromBufferAttribute(position,index ? index.getX(i+j) : i+j).applyMatrix4(mesh.matrixWorld));
            if (vertices.some(v => v.y < .48 || v.y > .5)) continue;
            const diagonal = vertices.findIndex((v,j) => v.distanceToSquared(vertices[(j+1)%3]) > .3);
            if (diagonal < 0) continue;
            const a = vertices[diagonal], b = vertices[(diagonal+1)%3], c = vertices[(diagonal+2)%3];
            const x = (a.x+b.x)/2, z = (a.z+b.z)/2;
            const key = x.toFixed(3)+','+z.toFixed(3);
            if (seen.has(key)) continue;
            seen.add(key);
            const seat = {x,z,yaw:Math.atan2(a.z-c.z,c.x-a.x),halfWidth:.22,halfDepth:.22,top:a.y};
            collision.addBox(seat,'hall-seat');
            registerSeat?.(seat);
        }
    });
}

// Split the existing reception slab at grade, so the lawn, pale apron and
// brick path share edges. The bridge mouth spans z=39.495 to 42.622.
export function terraceLawn(paving, buildings, collision, lawn, apron) {
    if (!paving) return [];
    paving.updateWorldMatrix(true,false);
    const {index,attributes:{position}} = paving.geometry;
    const brick = [], grass = [], concrete = [];
    const hedgeZ = 40.55;
    const interpolate = (a,b,t) => a.clone().lerp(b,t);
    function emit(poly, out) {
        for(let i=1;i+1<poly.length;i++) {
            const a=poly[0], b=poly[i], c=poly[i+1];
            if (Math.abs((b.x-a.x)*(c.z-a.z)-(c.x-a.x)*(b.z-a.z))<1e-10) continue;
            out.push(a,b,c);
        }
    }
    function split(poly,distance,out) {
        emit(clipPolygon(poly,distance,interpolate,false),out);
        return clipPolygon(poly,distance,interpolate);
    }
    for(let i=0;i<(index?.count ?? position.count);i+=3) {
        let poly = [0,1,2].map(j=>new T.Vector3().fromBufferAttribute(position,index?index.getX(i+j):i+j).applyMatrix4(paving.matrixWorld));
        poly = split(poly,p=>-18.4-p.x,brick);
        poly = split(poly,p=>53.55-p.z,brick);
        poly = split(poly,p=>-22.1-p.x,concrete);
        poly = split(poly,p=>hedgeZ+.33-p.z,concrete);
        // Keep a short paved connection from the angled bridge, with a
        // narrow return at the hedge end instead of a path across the turf.
        if (poly.length) {
            const west = clipPolygon(poly,p=>p.x+41.8,interpolate,false);
            emit(clipPolygon(poly,p=>p.x+41.8,interpolate),grass);
            emit(split(west,p=>39.495-p.z,concrete),grass);
        }
    }
    function floor(points, transform) {
        const g = new T.BufferGeometry().setFromPoints(points);
        g.setAttribute('uv',new T.Float32BufferAttribute(points.flatMap(p=>[p.x/1.32,p.z/1.2]),2));
        if (transform) g.applyMatrix4(transform);
        g.computeVertexNormals();
        return g;
    }
    const original = paving.geometry;
    paving.geometry = floor(brick,paving.matrixWorld.clone().invert());
    original.dispose();
    const turf = new T.Mesh(floor(grass), lawn);
    turf.name='Terrace verge';
    const pad = new T.Mesh(floor(concrete),apron);
    pad.name='Campus_Floors_Paving_Terrace';
    turf.receiveShadow=pad.receiveShadow=true;
    paving.parent.add(turf,pad);
    const hedge = new T.Mesh(hedgeGeometry([[-41.78,hedgeZ,-22.38,hedgeZ]]),
        new T.MeshStandardMaterial({color:new T.Color(0x53692f).convertSRGBToLinear(),vertexColors:true,roughness:1}));
    hedge.name='Terrace beech hedge';
    hedge.position.y=.08;
    hedge.castShadow=hedge.receiveShadow=true;
    buildings.add(hedge);
    collision.addBox({x:-32.08,z:hedgeZ,halfWidth:9.7,halfDepth:.25,bottom:-.08,top:.68},'terrace-hedge');
    const {part, batch, box}=propBatch(buildings);
    // Drain covers along the terrace and a small litter bin at the path end.
    for(const x of [-25.6,-33.5,-41.4]) {
        part(box(.32,.008,.32),0x57534c,x,-.075,47.55);
        for(let i=0;i<7;i++) part(box(.014,.007,.28),0x878780,x-.12+i*.04,-.069,47.55);
    }
    const bin = (r,h,y,color) => part(new T.CylinderGeometry(r,r,h,16),color,-42.25,y,hedgeZ+.74);
    bin(.24,.81,.325,0x434d4a);
    bin(.265,.055,.756,0xb8b4a1);
    bin(.18,.01,.785,0x202929);
    collision.addBox({x:-42.25,z:hedgeZ+.74,halfWidth:.24,halfDepth:.24,bottom:-.08,top:.79},'terrace-bin');
    // Young pollards in square soil beds on the pond side of the lawn.
    // Share the fixture batch so the crowns don't cost a draw per branch.
    for (const [x,z,height] of [[-40.9,35.6,2.38],[-43.62,35.35,2.06]]) {
        part(box(.93,.02,.93),0x6a5945,x,-.083,z);
        for (const d of [-.47,.47]) {
            part(box(.05,.046,.99),0x8e8778,x+d,-.064,z);
            part(box(.89,.046,.05),0x8e8778,x,-.064,z+d);
        }
        part(new T.CylinderGeometry(.065,.106,height,8),0x62503b,x,height/2-.08,z);
        for (let i=0;i<5;i++) {
            const a = i*2.4+x;
            const r = i===4 ? 0 : .29;
            const dx=r*Math.sin(a), dz=r*Math.cos(a);
            const crown = new T.IcosahedronGeometry(.41+.045*Math.cos(i+x),1);
            crown.scale(1,.93,1);
            part(crown,[0x557638,0x597c3f,0x4c7039,0x658449,0x70904d][i],
                x+dx,height+(i===4 ? .23:-.085+.08*Math.sin(a)),z+dz);
        }
        collision.addBox({x,z,halfWidth:.1,halfDepth:.1,bottom:-.08,top:height},'terrace-tree');
    }
    batch('Terrace drains and bin',true);
    return [turf,pad];
}

// Short wheel stands along the grass edge, clear of the rideable bike.
function visitorBikes(buildings,collision) {
    const {box,part,batch}=propBatch(buildings);
    const metal=0x9caab1, dark=0x20232b, base=71.95;
    function bar(x,y,z,endY,endZ,r,color) {
        const tube=new T.CylinderGeometry(r,r,Math.hypot(endY-y,endZ-z),6,1,true);
        part(tube.rotateX(Math.atan2(endZ-z,endY-y)),color,x,(y+endY)/2,base+(z+endZ)/2);
    }
    for(const z of [-.26,.26]) part(box(8.15,.064,.057),metal,-2.16,-.042,base+z);
    for(let i=0;i<16;i++) {
        const x=-5.91+i*.5;
        for(const dx of [-.048,.048]) {
            bar(x+dx,-.02,-.26,.28,.05,.014,metal);
            bar(x+dx,.28,.05,.28,.22,.014,metal);
            bar(x+dx,.28,.22,-.02,.26,.014,metal);
        }
    }
    for(const [slot,color] of [[1,0x842439],[7,0x2d5958],[9,0xf6a318],[11,0x274d99],[13,0xc41c35]]) {
        const x=-5.91+slot*.5;
        for(const z of [0,-1.11]) {
            part(new T.TorusGeometry(.322,.023,6,24).rotateY(Math.PI/2),dark,x,.27,base+z);
            part(new T.TorusGeometry(.296,.01,4,24).rotateY(Math.PI/2),metal,x,.27,base+z);
            for(let k=0;k<8;k++) {
                const a=k*Math.PI/8;
                part(box(.004,.594,.004).rotateX(a),metal,x,.27,base+z);
            }
            part(new T.CylinderGeometry(.035,.035,.114,8).rotateZ(Math.PI/2),metal,x,.27,base+z);
        }
        for(const [y,z,h,d] of [[.27,0,.92,-.17],[.24,-.69,.67,-.115],[.24,-.69,.83,-.82],
            [.24,-.69,.27,-1.11],[.27,-1.11,.69,-.79],[.69,-.79,slot%4===1?.44:.75,slot%4===1?-.045:-.125]]) {
            bar(x,y,z,h,d,.021,color);
        }
        part(box(.177,.065,.253),dark,x,.83,base-.82);
        part(box(.57,.029,.03),metal,x,.924,base-.17);
        for(const side of [-1,1]) {
            bar(x+side*.27,.924,-.17,.958,-.33,.019,dark);
            part(box(.103,.024,.061),dark,x+side*.122,.24+side*.12,base-.69);
            bar(x+side*.08,.24,-.69,.24+side*.12,-.69,.012,metal);
        }
        part(new T.CylinderGeometry(.089,.089,.08,14).rotateZ(Math.PI/2),metal,x,.24,base-.69);
        part(box(.13,.023,.47),metal,x,.66,base-1.11);
        bar(x,.27,-1.11,.66,-1.27,.011,metal);
        if(slot===7) part(box(.36,.24,.31),0x935e38,x,.78,base+.075);
        collision.addBox({x,z:base-.55,halfWidth:.24,halfDepth:.895,bottom:-.1,top:1},'parked bicycle');
    }
    collision.addBox({x:-2.16,z:base,halfWidth:4.08,halfDepth:.28,bottom:-.1,top:.29},'wheel stands');
    batch('Visitor cycle parking',true);
}
