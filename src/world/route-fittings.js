import { THREE as T } from '../lib/three.js';
import { fitLobby } from './lobby-furniture.js';
import { propBatch } from './forecourt.js';
import { barnFinish } from '../render/barn-wear.js';

// Parts are in metres, either in the reception plan or in campus coordinates.
// Only substantial obstacles get a footprint. Fixtures are batched by room.
function fittings(root, name) {
    const {part,batch,box:shape} = propBatch(root);
    const box = (x,y,z,w,h,d,color) => part(shape(w,h,d),color,x,y,z);
    function tube(a,b,r,color) {
        const d=new T.Vector3(...b).sub(new T.Vector3(...a));
        const q=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),d.clone().normalize());
        const g=new T.CylinderGeometry(r,r,d.length(),10).applyMatrix4(new T.Matrix4().makeRotationFromQuaternion(q));
        part(g,color,...a.map((v,i)=>(v+b[i])/2));
    }
    function sign(x,y,z,w,h,yaw,lines,background='#e8e4d7',ink='#213038') {
        const canvas=document.createElement('canvas');
        canvas.width=512;
        canvas.height=Math.round(512*h/w);
        const ctx=canvas.getContext('2d');
        ctx.fillStyle=background;
        ctx.fillRect(0,0,512,canvas.height);
        ctx.textAlign='center';
        ctx.textBaseline='middle';
        ctx.fillStyle=ink;
        const line=canvas.height/lines.length;
        lines.forEach((s,i)=>{
            ctx.font=(i?'':'bold ')+Math.round(line*(i ? .54 : .64))+'px Arial';
            ctx.fillText(s,256,(i+.5)*line,457);
        });
        const map=new T.CanvasTexture(canvas);
        map.encoding=T.sRGBEncoding;
        map.anisotropy=4;
        const m=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map}));
        m.name=name+' · '+lines[0];
        m.position.set(x,y,z);
        m.rotation.y=yaw;
        root.add(m);
    }
    return {box,tube,sign,part,finish:()=>batch(name,true)};
}

export function calfNursery(buildings,collision,loader=new T.GLTFLoader()) {
    const {box,tube,part,finish}=fittings(buildings,'Meetstal · mobile calf pens');
    const zinc=0x9ca29f, grey=0x838991, tyre=0x242125;
    const solid=(x,z,w,d,top)=>collision.addBox({x,z,halfWidth:w/2,halfDepth:d/2,top},'calf nursery');
    // Keep the resting animal independent of the adult herd simulation.
    loader.load('/cow_lying-lod.glb', ({scene}) => {
        scene.scale.set(.493,.48,.54);
        scene.rotation.y=Math.PI-.2;
        scene.position.set(-194.448,.371,-17.644);
        scene.name='Resting calf';
        buildings.add(scene);
    });
    const litter = [];
    for(let i=0;i<4;i++) {
        const x=-194.41-i*1.13, z=-17.73;
        solid(x,z+.03,1.1,2.04,1.45);
        box(x,.218,z,1.08,.085,1.94,grey);
        litter.push([x,.32,z]);
        for(let j=0;j<28;j++) {
            const a=j*2.39+i;
            part(new T.BoxGeometry(.111,.004,.008).rotateY(a),j%2?0xb59150:0xd9b46b,
                x+.45*Math.sin(a),.009,z+.96+.22*Math.cos(a*1.3));
        }
        for(const s of [-1,1]) {
            const side=x+s*.528;
            box(side,.835,z,.04,1.17,1.98,grey);
            tube([side,1.42,z-.99],[side,1.42,z+.99],.022,zinc);
            for(const end of [-1,1]) {
                const px=x+s*.45,pz=z+end*.88;
                tube([px-.026,.078,pz],[px+.026,.078,pz],.077,i%2===0&&s===1?0xb54722:tyre);
                // Forks straddle the tyre and meet the swivel plate under the tray.
                box(px,.167,pz,.092,.03,.107,zinc);
                for(const dir of [-1,1]) {
                    box(px+.034*dir,.12,pz,.012,.09,.04,zinc);
                    tube([px+dir*.027,.078,pz],[px+dir*.044,.078,pz],.025,zinc);
                }
                tube([side,.18,z+end*.973],[side,1.44,z+end*.973],.021,zinc);
            }
        }
        box(x,.82,z-.96,1.04,1.13,.028,grey);
        box(x,.395,z+.98,1.03,.313,.03,zinc);
        for(const h of [.235,.55,1.414]) tube([x-.53,h,z+.99],[x+.53,h,z+.99],.019,zinc);
        // Mobile pen fronts have two unequal leaves with a spring bolt at the join.
        for(const offset of [-.358,-.056,.086,.228,.37]) {
            tube([x+offset,.54,z+.99],[x+offset,1.42,z+.99],.013,zinc);
            tube([x+offset,.55,z+1.005],[x+offset,.55,z+1.02],.011,0x535756);
        }
        for(const offset of [-.217,-.18]) box(x+offset,.822,z+1.007,.028,1.21,.04,zinc);
        box(x-.204,.93,z+1.043,.125,.068,.025,0x68706d);
        tube([x-.19,.93,z+1.052],[x-.19,1.47,z+1.052],.011,zinc);
        part(new T.SphereGeometry(.027,10,6),tyre,x-.19,1.47,z+1.052);
        for(const s of [-1,1]) {
            for(const h of [.265,1.355]) {
                box(x+s*.494,h,z+1.012,.077,.068,.043,grey);
                tube([x+s*.512,h-.05,z+1.032],[x+s*.512,h+.05,z+1.032],.016,zinc);
            }
            // The silver return caps wrap the edges of the grey dividers.
            box(x+s*.526,.831,z+.998,.048,1.197,.02,0xc0c4c6);
        }
        for(let j=0;j<90;j++) {
            const a=j*2.39+i;
            part(new T.BoxGeometry(.152,.007,.012).rotateY(a).rotateZ(.31*Math.sin(a)),
                j%3?0xc79950:0xe1c082,x+.428*Math.cos(a),.418+.023*Math.sin(j),z+.846*Math.sin(j*4.2));
        }
    }
    const bed = new T.InstancedMesh(new T.BoxGeometry(1,.17,1.88),barnFinish('litter'),4);
    litter.forEach((p,i)=>bed.setMatrixAt(i,new T.Matrix4().makeTranslation(...p)));
    bed.name='Calf bedding';
    buildings.add(bed);
    // Keep the rubber-matted gate accessible beside the last trolley.
    for(let j=0;j<3;j++) box(-199.03,.013,-18.48+j*.81,1.22,.025,.79,0x263e50);
    // The existing upper and lower rails stay in place across the gate.
    for(const x of [-199.66,-199.03,-198.4]) tube([x,.11,-18.89],[x,1.31,-18.89],.027,zinc);
    for(const y of [.47,.85]) tube([-199.68,y,-18.89],[-198.37,y,-18.89],.026,zinc);
    for(const y of [.22,1.12]) box(-198.4,y,-18.89,.114,.09,.106,grey);
    // Wall mounted scale beam over the mat with suspended readout, cables and cleats.
    const beamZ = -16.84;
    box(-193.665,2.78,beamZ,.07,.29,.26,0x596062);
    tube([-199.74,2.78,beamZ],[-193.68,2.78,beamZ],.044,zinc);
    tube([-199.74,2.78,-18.83],[-199.74,2.78,beamZ],.04,zinc);
    tube([-199.74,2.78,beamZ],[-199.74,1.16,beamZ],.032,zinc);
    for(const x of [-199.14,-198.89]) tube([x,2.78,beamZ],[x,2.53,beamZ],.009,tyre);
    box(-199.015,2.47,beamZ,.394,.174,.133,0xc4c6bb);
    box(-199.052,2.47,beamZ+.069,.279,.116,.01,0x18272d);
    for(let i=0;i<3;i++) box(-198.862,2.43+i*.039,beamZ+.069,.043,.023,.011,0x526266);
    for(const x of [-197.62,-196.57,-195.41,-194.32]) {
        tube([x,2.79,beamZ],[x,2.55,beamZ],.006,tyre);
        tube([x,2.55,beamZ],[x+.075,2.58,beamZ],.006,tyre);
    }
    const lead = new T.CatmullRomCurve3([
        [-199.2,2.47,beamZ],[-199.36,2.37,beamZ],[-199.57,2.71,beamZ],
        [-199.74,2.83,beamZ],[-199.74,2.48,-17.67],[-199.74,2.82,-18.83]
    ].map(a=>new T.Vector3(...a)));
    part(new T.TubeGeometry(lead,28,.009,5),tyre,0,0,0);
    const cement = barnFinish('precast');
    for (const [x,z,w,d] of [[-202.56,-16.31,5.72,.18],[-199.79,-17.65,.18,2.52],[-205.33,-17.65,.18,2.52]]) {
        const wall = new T.Mesh(new T.BoxGeometry(w,1.19,d),cement);
        wall.position.set(x,.595,z);
        wall.name='Calving box';
        buildings.add(wall);
    }
    solid(-202.56,-17.55,5.72,2.67,1.19);
    const base=new T.Mesh(new T.BoxGeometry(5.4,.09,2.43),barnFinish('litter'));
    base.position.set(-202.56,.082,-17.65);
    buildings.add(base);
    // Hose doubles back into the side of the precast wall instead of ending in midair.
    const hose = [[-199.73,1.27,-16.17],[-199.73,.29,-16.17],[-199.68,.083,-16.22],
        [-199.66,.08,-16.48],[-199.66,.3,-16.63],[-199.7,.42,-16.63]];
    part(new T.TubeGeometry(new T.CatmullRomCurve3(hose.map(a=>new T.Vector3(...a))),26,.016,8),0xe9bd25,0,0,0);
    box(-199.682,.42,-16.63,.067,.07,.07,0x514d45);
    box(-199.73,1.19,-16.21,.063,.165,.075,0x514d45);
    box(-199.73,1.26,-16.17,.056,.058,.07,0x922617);
    for(const x of [-199.74,-194.21]) tube([x,.02,-18.83],[x,3.37,-18.83],.04,zinc);
    tube([-199.74,3.34,-18.83],[-194.21,3.34,-18.83],.047,zinc);
    for (const x of [-199.74,-194.21]) {
        box(x,.049,-18.83,.14,.098,.142,0x60666a);
        tube([x,3.34,-18.83],[x,3.34,-17.95],.031,zinc);
        tube([x,3.34,-17.95],[x,2.78,beamZ],.031,zinc);
    }
    finish();
}

function hoseReel(parts,x,y,z,side) {
    const {box,tube}=parts;
    box(x,y,z,.095,.64,.65,0x443b33);
    for(const [offset,r,color] of [[.06,.285,0x80201c],[.112,.248,0x4f3126],[.164,.292,0xb03024],[.188,.107,0x423e38]]) {
        tube([x+side*offset,y,z],[x+side*(offset+.035),y,z],r,color);
    }
    tube([x,y+.26,z+.2],[x,y+1.15,z+.2],.013,0x38332d);
    box(x+side*.048,y+1.12,z,.026,.23,.21,0xc41c1b);
    box(x+side*.064,y+1.12,z,.012,.135,.062,0xf2eee5);
}

export function praktijkDetails(node) {
    // Match the placement of the imported model. All the added geometry
    // stays with its variant, including collision via addPraktijkstalCollision.
    const root=new T.Group();
    root.name='Praktijkstal · west feed lane';
    root.applyMatrix4(node.matrixWorld.clone().invert());
    node.add(root);
    const parts=fittings(root,'West parlour and service fittings');
    const {box,tube,sign,finish}=parts;
    const steel=0x676863, trim=0xc9c3aa, blue=0x204160;
    const half=Math.PI/2;
    // South utility room seen from the terrace. Closed fixed pair, separate
    // from the moving overhead door to the east. Keep all hardware flush.
    for(const [x,w] of [[-19.83,3.82],[-14.28,3.54]]) {
        box(x,.49,32.835,w,1.10,.038,0xa59f94);
    }
    for(const dx of [-.475,.475]) {
        const x=-17+dx;
        box(x,1.08,32.858,.94,2.25,.075,0x939b9c);
        box(x,1.68,32.902,.81,.85,.025,0x40484b);
        box(x,1.68,32.922,.74,.78,.018,0x354147);
        box(x,.58,32.902,.82,1.03,.024,0x858e91);
        for(const y of [.24,1.12,2.05]) tube([x+dx*.94,y,32.925],[x+dx*.94,y+.095,32.925],.016,steel);
    }
    for(const x of [-17.98,-16.02]) box(x,1.10,32.86,.07,2.34,.15,steel);
    box(-17,2.26,32.88,2.09,.085,.22,steel);
    box(-17,2.43,32.856,.20,.115,.14,trim);
    box(-17.13,1.07,32.963,.155,.03,.046,steel);
    const plaster=barnFinish('parlour');
    function wall(x,y,z,w,h,d) {
        const panel=new T.Mesh(new T.BoxGeometry(w,h,d),plaster);
        panel.position.set(x,y,z);
        panel.name='Cow 5 concrete';
        root.add(panel);
    }
    // The existing horizontal rails bound the old milking pit. Leave the
    // return gates on either side accessible and enclose only the central bay.
    wall(-6.82,1.43,1.9,.16,2.86,7.56);
    for (const z of [-1.83,5.63]) wall(-5.78,1.43,z,2.02,2.86,.14);
    wall(-5.71,2.93,1.9,2.55,.18,7.76);
    for(let i=0;i<6;i++) {
        const z=-1.87+i*1.508;
        box(-6.91,3.54,z,.07,1.16,.07,steel);
        box(-6.91,3,z,.14,.075,.16,steel);
    }
    for(const y of [3.42,4.07]) tube([-6.91,y,-1.89],[-6.91,y,5.7],.034,steel);
    for(const z of [.32,3.71]) {
        box(-6.94,1.46,z,.098,2.92,.1,steel);
        box(-6.97,2.31,z,.14,.25,.32,0x484742);
        tube([-6.99,2.34,z],[-6.99,2.94,z],.021,steel);
    }
    box(-6.93,1.15,1.89,.07,2.3,1.15,trim);
    box(-6.975,1.115,1.89,.033,2.23,1.04,blue);
    box(-7.013,1.01,2.31,.064,.04,.16,steel);
    sign(-6.998,1.67,1.89,.48,.209,-half,['Cow 5','Tracing Room']);
    hoseReel(parts,-6.96,.79,3.04,-1);
    for(const y of [2.41,2.5]) tube([-6.965,y,-1.86],[-6.965,y,5.56],.019,steel);
    sign(-6.99,2.66,5.32,.21,.17,-half,['13']);
    // Shaded gated opening beside the tracing room.
    box(-6.919,1.14,4.68,.04,2.28,1.59,0x211f1a);
    for(const z of [3.91,5.45]) tube([-7,0,z],[-7,1.42,z],.043,steel);
    for(const y of [.36,.79,1.22]) tube([-7,y,3.91],[-7,y,5.45],.029,steel);
    tube([-6.97,.28,2.66],[-6.97,2.46,2.66],.014,steel);
    box(-6.986,1.33,2.66,.08,.14,.08,0xb24334);
    shedFittings(parts);
    livestockReturn(parts);
    // Room fronts at the other end of the lane.
    // The exported frames, lever handles and ladder are already modelled.
    // Seat the infill in each opening instead of covering the frames.
    for(const z of [14.52,20.72,28.12]) {
        box(-11.621,.585,z,.023,.898,.77,0xe4ddca);
        box(-11.621,1.655,z,.025,.902,.77,0x354549);
    }
    sign(-11.604,1.65,28.12,.62,.22,half,['Cow 1','Tracing Room']);
    sign(-11.622,2.57,20.72,1.54,.22,half,['REMON WATERBEHANDELING'],'#274461','#faf3dc');
    sign(-11.621,2.365,20.72,.60,.14,half,['Techniek']);
    for (const y of [1.32,3.98]) for(const z of [21.96,22.47])
        tube([-11.85,y,z],[-11.59,y,z],.019,steel);
    // Yellow stop line at the double doors, leaving the overhead door track clear.
    box(-11.05,.011,30.52,.052,.006,2.21,0xc3a344);
    box(-11.29,.011,29.415,.43,.006,.052,0xc3a344);
    for (const z of [21.2,26.56]) {
        tube([-14.1,4.32,z-1.42],[-14.1,4.32,z+1.42],1.18,0x454441);
        for(const dz of [-1.09,1.09])tube([-14.1,4.32,z+dz],[-14.1,4.32,z+dz+.064],1.201,steel);
        tube([-14.1,5.47,z],[-14.1,5.63,z],.23,0x425668);
    }
    finish();
    const rails = barnFinish('zinc'), curb = barnFinish('precast');
    rails.color.setRGB(.34,.369,.365);
    root.getObjectByName('West parlour and service fittings').material=barnFinish('hardware');
    node.traverse(m=>{
        const assembly=m.userData.assembly;
        if(!m.isMesh || !assembly) return;
        if (/headlocks|barriers|gates?|rails?|guardrail/.test(assembly)) {
            if (/^(Galvanized steel|Praktijk aged rail)$/.test(m.material.name)) m.material=rails;
            if (m.material.name==='Concrete') m.material=curb;
        }
        if(assembly==='Long / side closure curtains') {
            m.material=new T.MeshStandardMaterial({color:0x151514,transparent:true,opacity:.8,depthWrite:false,side:T.DoubleSide});
            m.material.userData.keepStandard=true;
        }
        if(assembly==='Red / service facade') m.material=barnFinish('service');
        if(assembly==='Red / corrugated gables') m.material=barnFinish('ribbed');
        if(assembly==='Red / service doors' || assembly==='Red / blue door frames')
            m.material=new T.MeshStandardMaterial({color:new T.Color(blue).convertSRGBToLinear(),roughness:.72});
    });
    root.updateWorldMatrix(true,true);
    return root;
}

// Reception plan coordinates, with -Z into the building.
export function receptionDetails({root,plan},collision) {
    const {box,tube,sign,part,finish}=fittings(root,'Reception · hospitality and coats');
    const paper=0xeee9d9, graphite=0x212324, birch=0xc6a37b, inox=0xb3b4ac, facing=-Math.PI/2;
    box(7.548,1.688,-3.93,.032,.315,1.54,birch);
    sign(7.524,1.679,-4.01,1.016,.226,facing,['Wat eten dieren op de boerderij?','Gras     •     Maïs     •     Krachtvoer'],'#ebeadd','#314e40');
    // Coffee machine, dispensing recess and paper cup stacks.
    box(7.307,1.247,-4.348,.482,.614,.48,graphite);
    box(7.05,1.37,-4.348,.038,.251,.46,0x15191c);
    box(7.028,1.369,-4.365,.012,.143,.286,0x677e91);
    box(7.032,.969,-4.348,.22,.035,.465,graphite);
    box(7.027,.995,-4.348,.183,.012,.343,inox);
    tube([7.03,1.254,-4.348],[7.03,1.189,-4.348],.019,inox);
    for(const [x,z,n,y] of [[7.028,-4.35,1,1],[7.357,-3.99,13,.943],[7.328,-3.85,9,.943]]) {
        part(new T.CylinderGeometry(.047,.036,.105,16),0xb58654,x,y+.052,z);
        for(let i=0;i<n;i++) {
            const h=y+.109+i*.015;
            tube([x,h-.015,z],[x,h,z],.046,0xb6895c);
            tube([x,h,z],[x,h+.004,z],.049,paper);
        }
    }
    for(const v of [3.51,3.69]) {
        part(new T.CylinderGeometry(.072,.048,.077,12),paper,7.303,.984,-v);
        for(let j=0;j<4;j++) part(new T.BoxGeometry(.046,.048,.014).rotateX(j*.77),j%2?paper:0x394b60,7.3,1.034,-v+j*.012);
    }
    box(7.429,1.149,-3.27,.158,.416,.239,graphite);
    const packs=[0xb99132,0x83a44c,0x394c5e,0x974745];
    for(let i=0;i<8;i++){
        const z=-3.323+i%2*.106,y=1.003+Math.floor(i/2)*.097;
        box(7.339,y,z,.045,.086,.093,packs[i%4]);
        box(7.314,y,z,.009,.038,.049,paper);
    }
    for(const z of [-3.853,-3.975]) tube([6.938,.596,z],[6.938,.754,z],.01,inox);
    box(6.947,.707,-4.429,.019,.182,.237,0x484e52);
    sign(6.934,.84,-4.426,.244,.08,facing,['Afval  /  Garbage']);
    // Brochure display in the adjacent open cabinet.
    for(const [z,y,w,title,color] of [[-2.903,1.193,.231,'DAIRY CAMPUS','#387661'],[-2.63,1.193,.21,'V-focus','#415169'],[-2.414,1.156,.147,'V-focus','#904836']]) {
        box(7.195,y,z,.114,.346,w,paper);
        sign(7.135,y+.089,z,w,.113,facing,[title],color,'#f3eee4');
        box(7.128,y-.054,z,.012,.149,w,0x809559);
        box(7.122,y-.091,z,.009,.049,w*.93,0xd4e7c2);
    }
    for(const y of [.07,.522]) for(const z of [-2.91,-2.61]) {
        box(7.252,y,z,.303,.041,.217,paper);
        box(7.252,y+.024,z,.303,.007,.217,y>.4?0xc38642:0x733738);
    }
    // Pair of painted cow ornaments on the top shelf.
    for(const [z,color] of [[-2.91,paper],[-2.63,0x214878]]) {
        box(7.23,1.581,z,.087,.089,.142,color);
        box(7.183,1.62,z+.055,.07,.07,.078,color);
        box(7.142,1.604,z+.055,.022,.035,.059,0xbb9678);
        for(const side of [-1,1]) {
            box(7.18,1.65,z+.055+side*.046,.026,.021,.027,graphite);
            for(const x of [7.2,7.26]) box(x,1.517,z+side*.046,.015,.05,.016,graphite);
        }
        box(7.184,1.59,z-.035,.008,.044,.047,graphite);
    }
    // Upright leaves in the narrow gap between the cup bin and the counter.
    part(new T.CylinderGeometry(.151,.109,.302,16),graphite,7.23,.155,-4.952);
    for(let i=0;i<14;i++) {
        const a=i*2.4, h=.59+.28*Math.sin(i*1.76);
        const leaf=new T.SphereGeometry(1,6,6).scale(.034,h/2,.011).rotateZ(.33).rotateY(a);
        part(leaf,i%2?0x32583b:0x507747,7.23-.12*Math.cos(a),.261+h*.46,-4.952+.12*Math.sin(a));
    }
    const [px,pz]=plan.world(7.23,4.952);
    collision.addBox({x:px,z:pz,halfWidth:.15,halfDepth:.15,yaw:plan.angle,top:.31},'lobby planter');
    fitLobby({root,plan,box,tube,sign,part},collision);
    box(3.503,2.085,-1.1,.044,.648,1.118,graphite);
    box(3.476,2.085,-1.1,.012,.604,1.074,0x303743);
    for(const x of [2.77,3.091]) {
        part(new T.CylinderGeometry(.142,.102,.321,14),0x876349,x,.167,-.469);
        for(let j=0;j<3;j++) tube([x,.19,-.469],[x+.059*j-.06,.72+.06*j,-.49],.022,graphite);
    }
    const [x,z]=plan.world(2.94,.468);
    collision.addBox({x,z,halfWidth:.335,halfDepth:.158,yaw:plan.angle,top:.84},'umbrella baskets');
    tube([2.933,1.097,-.267],[2.933,1.097,-.367],.246,0xad251d);
    tube([2.933,1.097,-.367],[2.933,1.097,-.391],.071,graphite);
    sign(2.933,1.835,-.252,.216,.15,Math.PI,['F'],'#b02522','#ffffff');
    finish();
}

// Keep the viewing floor level at 4.30 m and the sight line into the
// feeding stations clear. Trim is inside the raised level's safety margin.
export function fitObservationRoom(buildings) {
    const room=buildings.getObjectByName('Voedingstal_SF_Kijkruimte');
    if (!room) return;
    const {box,sign,finish}=fittings(buildings,'Voedingstal · kijkruimte');
    const slate=0x465659;
    box(-93.175,4.355,-30.945,7.70,.11,.037,slate);
    for(const x of [-97.01,-89.34]) box(x,4.355,-27.3,.035,.11,7.26,slate);
    box(-93.175,5.095,-30.92,7.68,.041,.14,0xb7a58d);
    for (const [x,label] of [[-95.5,'Voeropname'],[-93.175,'Voedingstal'],[-90.85,'Weegbakken']]) {
        box(x,4.87,-30.939,1.22,.215,.035,slate);
        sign(x,4.87,-30.916,1.18,.19,0,[label],'#244858','#f7f5eb');
    }
    // Seams between the non-slip square floor tiles.
    for(let i=1;i<13;i++) {
        box(-97.03+i*.6,4.301,-27.30,.006,.002,7.34,0x939995);
        if(i<12) box(-93.175,4.301,-30.97+i*.6,7.71,.002,.006,0x939995);
    }
    finish();
}

// Open feeding shed. The steel frames are at five metre centres starting
// on the last bay of the passage. Keep the outside of the curb clear for Juno.
function shedFittings({box,tube}) {
    const zinc = 0x92918a, iron = 0x49453f, dark = 0x35312b;
    const end = -27.58;
    for (let i=0; i<=10; i++) {
        const z = end - 5*i;
        tube([-9.7,3.37,z],[-10.89,3.10,z],.032,iron);
        // Cantilever bracket from column to the extended gutter.
        tube([-9.3,2.80,z],[-10.86,3.17,z],.026,iron);
        tube([-9.3,2.8,z],[-9.84,3.38,z],.017,iron);
        tube([-9.84,3.38,z],[-10.22,3.02,z],.017,iron);
        tube([-10.22,3.02,z],[-10.5,3.23,z],.017,iron);
        if (i===0 || i===10) {
            tube([-10.89,3.13,z],[-9.3,3.02,z],.046,zinc);
        }
        if (i===10) break;
        // X tension cables beneath the translucent roof and a pendant light.
        for (const s of [0,5])
            tube([-6.3,4.36,z-s],[0,5.74,z-5+s],.009,iron);
        tube([-6.3,4.39,z],[-6.3,3.97,z],.014,dark);
        box(-6.3,3.93,z,.31,.095,.17,iron);
        box(-6.3,3.872,z,.275,.024,.145,0xece2c5);
        if(i%2===0) {
            box(-9.44,2.1,z,.1,.19,.18,0xa99f8b);
            tube([-9.43,2.19,z],[-9.43,3.47,z],.012,dark);
        }
    }
    box(-9.46,3.22,-52.58,.075,.49,50.06,0x645e54);
    // Galvanised joining plate, hinge barrels and drop latch on the return gates.
    for(const x of [-6.98,6.97]) {
        for(const z of [-27.58,-25.125]) {
            for(const y of [.46,1.30]) tube([x,y-.07,z],[x,y+.07,z],.055,zinc);
            box(x,1.35,z,.085,.032,.085,iron);
        }
        box(x,1.29,-26.33,.092,.084,.25,zinc);
        tube([x,1.07,-26.33],[x,1.43,-26.33],.016,iron);
    }
    // Equipment alongside the screened wall, beside the harvester.
    for(const z of [-38.4,-37.4]) {
        box(7.23,-.055,z,.34,.05,.34,dark);
        for(let i=0;i<3;i++) tube([7.23,-.03+i*.134,z],[7.23,.104+i*.134,z],
            .134-.034*i,i===1?0xe8e5db:0xd75421);
    }
    for (const z of [-40.1,-40.54,-40.98]) {
        box(6.91,.145,z,.56,.45,.43,0x77736a);
        for(const dz of [-.10,.10]) box(7.192,.18,z+dz,.006,.13,.115,0x393834);
    }
}

// Rear gable seen from the open feeding shed (photos 45–53). The small
// livestock shutters are closed. Vehicle doors keep their own moving leaves.
function livestockReturn({box,tube,sign}) {
    const zinc=0x9b9e99, post=0x838682, track=0x484c4b;
    for(const [x,width] of [[-15.15,4.14],[14.78,4.55],[19.4,2.1]]) {
        box(x,2.26,-25.23,width+.26,.12,.17,track);
        for (const side of [-1,1]) {
            const cx=x+side*width*.25;
            box(cx,1.08,-25.162,width*.5-.035,2.21,.084,0x343b3c);
            for(const edge of [-1,1])box(cx+edge*(width*.25-.017),1.08,-25.22,.034,2.21,.045,post);
            const handle=x+side*.135;
            tube([handle,.91,-25.28],[handle,1.14,-25.28],.018,zinc);
            for(const h of [.91,1.14])tube([handle,h,-25.28],[handle,h,-25.19],.015,zinc);
        }
    }
    for (const x of [-9.28,9.32]) {
        tube([x-2.23,4.15,-25.26],[x+2.23,4.15,-25.26],.10,track);
        for(const s of [-1,1]) box(x+s*2.2,4.15,-25.18,.08,.28,.34,zinc);
        tube([x,4.75,-25.09],[x,4.85,-25.52],.036,track);
        box(x,4.85,-25.52,.38,.09,.22,track);
        box(x,4.797,-25.52,.33,.017,.19,0xe5e4d9);
        sign(x+2.42,1.68,-25.14,.36,.19,Math.PI,['ATTENTIE','Veeverkeer'],'#f1e9d8','#a03128');
    }
    // Shared post axes. Keep the vehicle opening at x=9.32 clear.
    const corners=[[12.45,-25.15],[12.45,-28.25],[15.22,-28.25],[17.95,-28.25],
        [20.68,-28.25],[20.68,-25.15]];
    for (const [i,[x,z]] of corners.entries()) {
        tube([x,-.09,z],[x,1.37,z],.05,post);
        box(x,-.054,z,.19,.055,.19,post);
        if (!i) continue;
        const [px,pz]=corners[i-1];
        for(const y of [.36,.78,1.2]) {
            tube([px,y,pz],[x,y,z],.029,zinc);
            tube([x,y-.046,z],[x,y+.046,z],.058,post);
        }
    }
    // Inner gate shares the middle stanchion, with its latch against the gable.
    tube([17.95,-.08,-25.26],[17.95,1.39,-25.26],.044,post);
    for(const z of [-25.36,-28.14])tube([17.95,.32,z],[17.95,1.21,z],.033,zinc);
    for(const h of [.33,.61,.90,1.2])tube([17.95,h,-28.25],[17.95,h,-25.26],.026,zinc);
    box(17.95,1.21,-25.44,.084,.085,.31,track);
}
