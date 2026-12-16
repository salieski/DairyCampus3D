import { THREE as T } from '../lib/three.js';
import { propBatch } from './forecourt.js';

// The curved window is eccentric to the carousel. Skirt the inside of
// the glazing with a tapering deck, leaving the station at its foot clear.
export function fitViewingDeck(buildings, collision) {
    const { part, batch, box } = propBatch(buildings);
    const zinc = 0xa2a6a4, stone = 0xbfb698, tread = 0x888d89;
    const rise = .18, run = .32, height = rise*5, width = 1.31;
    const start = Math.PI/12, inner = 8.94, mid = 9.99;
    function point(angle,r,u=0) {
        return [-138.05 + r*Math.sin(angle)+u*Math.cos(angle),7+r*Math.cos(angle)-u*Math.sin(angle)];
    }
    function bar(a,b,size=.039,color=zinc) {
        const d = new T.Vector3(...b).sub(new T.Vector3(...a));
        const shape = box(size,d.length(),size);
        shape.applyMatrix4(new T.Matrix4().makeRotationFromQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),d.normalize())));
        part(shape,color,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2);
    }
    function block([x,z],yaw,w,d,top,tag) {
        collision.addBox({x,z,yaw,halfWidth:w/2,halfDepth:d/2,top},tag);
    }
    function rail(a,b,base) {
        const [x,z]=a, [u,v]=b;
        const span=Math.hypot(u-x,v-z);
        for(const y of [.14,.59,1.04]) bar([x,base+y,z],[u,base+y,v]);
        for(let i=0;i<Math.ceil(span/.16);i++) {
            const t=i/Math.ceil(span/.16);
            const px=x+t*(u-x),pz=z+t*(v-z);
            bar([px,base+(i ? .14 : 0),pz],[px,base+1.04,pz],i ? .014 : .048);
        }
        bar([u,base,v],[u,base+1.04,v],.042);
        block([(x+u)/2,(z+v)/2],Math.atan2(z-v,u-x),span+.03,.055,base+1.05,'viewing-rail');
    }
    const radii = [11.53,11.22,10.89,10.6,10.32,10.02];
    const delta = 7.8*Math.PI/180;
    for(let i=0;i<radii.length-1;i++) {
        const a=start+i*delta,b=a+delta;
        const A=point(a,inner), B=point(b,inner), C=point(b,radii[i+1]), D=point(a,radii[i]);
        const shape=new T.Shape([A,B,C,D].map(([x,z])=>new T.Vector2(x,-z)));
        const plinth=new T.ExtrudeGeometry(shape,{depth:height,bevelEnabled:false}).rotateX(-Math.PI/2);
        part(plinth,stone,0,0,0);
        const plate = new T.ShapeGeometry(shape).rotateX(-Math.PI/2);
        part(plate,0xa5a29b,0,height+.003,0);
        const outer=(radii[i]+radii[i+1])/2;
        block(point((a+b)/2,(outer+inner)/2),(a+b)/2,outer*delta+.02,outer-inner+.18,height,'rotary-deck');
        rail(A,B,height);
        if(i===radii.length-2) rail(B,C,height);
        if(!i) {
            rail(A,point(a,mid-width/2),height);
            rail(point(a,mid+width/2),D,height);
        }
    }
    // Four open treads and the landing form the five rises.
    for(let i=1;i<5;i++) {
        const pos=point(start,mid,(i-4.5)*run), y=i*rise;
        part(box(run,.055,width).rotateY(start),tread,pos[0],y-.0275,pos[1]);
        for(let k=-3;k<=3;k++) {
            const [x,z]=point(start,mid,(i-4.5)*run+k*.039);
            part(box(.014,.004,width-.06).rotateY(start),zinc,x,y+.002,z);
        }
        block(pos,start,run,width,y,'rotary-step');
    }
    for(const side of [-1,1]) {
        const r=mid+side*width/2;
        const [x,z]=point(start,r,-4*run), [u,v]=point(start,r);
        for(const h of [.02,.48,.96]) bar([x,h,z],[u,h+4*rise,v],h===.02?.078:.041);
        bar([x,0,z],[x,.96,z],.05);
        bar([u,0,v],[u,height+1.04,v],.05);
        block(point(start,r,-2*run),start,4*run,.06,1.68,'viewing-rail');
    }
    batch('Rotary visitor gallery and galvanized steps',true);
}
