import { fitKitchenPen } from './feed-hall.js';
import { MEET_PENS } from './meet-pens.js';
import { fitMeetFeeders, FEEDER_Z } from './meet-feeders.js';
import { THREE as T } from '../lib/three.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { barnFinish } from '../render/barn-wear.js';

// All dimensions in campus metres. Batch the fixed parts by finish.
function batch(parent, name, geometry, material, parts) {
    const mesh = new T.InstancedMesh(geometry, material, parts.length);
    mesh.name = name;
    const matrix = new T.Matrix4();
    parts.forEach(([x,y,z,w,h,d],i) => mesh.setMatrixAt(i,matrix.makeScale(w,h,d).setPosition(x,y,z)));
    mesh.receiveShadow = mesh.castShadow = true;
    parent.add(mesh);
}

export function fitBarnHardware(buildings, colliders) {
    const steel = barnFinish('zinc');
    steel.color.setRGB(.395,.441,.454);
    const cube = new T.BoxGeometry();
    function solid(name,x,z,w,d,h) {
        const node = new T.Object3D();
        node.name = 'Collider_' + name;
        node.scale.set(w/2,h/2,d/2);
        node.position.set(x,h/2,z);
        colliders.add(node);
    }

    for (const x of [-154.4,-150.14,-145.86,-141.58,-137.3,-133.02,-128.76])
        solid('Melk_Canopy',x,21.75,.15,.13,4.4);
    for (const x of [-154.54,-128.62]) solid('Melk_Canopy',x,16,.14,.14,4.1);

    // Reface both sides of the old 920 mm retaining wall. Stop at the
    // building corners, clear of the tracks on the roll-up doors.
    const left = -128.53, right = -113.43, mid = (left+right)/2;
    const concrete = [[mid,.55,-23.645,right-left,1.26,.258]];
    const metal = [[mid,1.203,-23.645,right-left,.05,.30]];
    for (let i=0;i<=6;i++) {
        const x = left+.06+(right-left-.12)*i/6;
        metal.push([x,.565,-23.645,.04,1.21,.273]);
        for (const y of [.23,.93]) metal.push([x,y,-23.645,.067,.067,.29]);
    }
    solid('Link_Base',mid,-23.645,right-left,.27,1.23);
    solid('Link_Railing',mid,-29.03,right-left,.095,1.33);

    // Match the endpoints of the 32 individual weighing platforms per side.
    for (const [x,rail] of [[-95.73,-96.49],[-90.72,-89.92]]) {
        concrete.push([x,.067,-49.24,1.25,.25,40.31]);
        solid('Stal_Voeding_Weighers',x,-49.24,1.23,40.31,1.23);
        for (const [z,end] of [[-28.68,-29.3],[-70.03,-69.15]]) {
            metal.push([rail,.65,z,.1,1.31,.1],[rail,.65,end,.09,1.31,.09]);
            for (const y of [.22,.74,1.24]) metal.push([rail,y,(z+end)/2,.063,.064,Math.abs(z-end)]);
            solid('Stal_Voeding_Return',rail,(z+end)/2,.1,Math.abs(z-end),1.31);
        }
    }
    fitMeetFeeders(buildings);
    concrete.push([-207.15,.048,-97.225,1.26,.205,4.65]);
    for (const z of FEEDER_Z) {
        metal.push([-207.33,.21,z,.39,.122,.29],[-207.005,1.99,z,.165,.18,.115]);
        // Ferrules join each drop tube to the weighing head and the manifold.
        for (const y of [1.245,2.4]) metal.push([-206.92,y,z,.135,.105,.135]);
    }
    for (const z of [-94.9,-99.49]) {
        metal.push([-207.49,1.23,z,.077,2.46,.077],[-207.19,2.45,z,.68,.076,.08]);
    }
    fitNurseryFeeders(buildings, solid, metal, concrete);

    fitKitchenPen(buildings,solid,metal);
    solid('Stal_Voeding_Guide',-80.38,-39.78,14.5,.1,1.1);
    solid('Stal_Voeding_Station',-74.72,-31.1,.2,2.52,1.6);
    fitFeedStore(buildings,solid,metal);
    solid('Stal_Voeding_ControlFront',-98.67,-72.83,5.2,.16,3);
    for (const x of [-101.13,-96.13]) solid('Stal_Voeding_ControlSide',x,-71.58,.16,2.5,3);
    // Stand the emergency box clear of the panel and add a window reveal.
    // Prefabricated panels around the inspection window.
    for (const [x,w] of [[-100.48,1.30],[-96.73,1.20]])
        concrete.push([x,1.5,-72.924,w,3,.023]);
    concrete.push([-98.58,.60,-72.924,2.5,1.2,.023],[-98.58,2.62,-72.924,2.5,.76,.023]);
    metal.push([-98.63,.18,-72.958,5.02,.16,.038],[-98.63,2.96,-72.958,5.02,.08,.038]);
    const trim = [[-100.98,1.05,-72.93,.27,.39,.048]];
    for (const x of [-99.83,-99,-98.16,-97.33]) trim.push([x,1.72,-72.92,.053,1.14,.085]);
    for (const y of [1.2,2.24]) trim.push([-98.58,y,-72.92,2.55,.055,.1]);
    batch(buildings,'Alarm switch',cube,new T.MeshStandardMaterial({color:0x9b160b}),
        [[-100.98,1.05,-72.973,.21,.32,.052]]);
    batch(buildings,'Barn precast bases',cube,barnFinish('precast'),concrete);
    batch(buildings,'Galvanized returns and coping',cube,steel,metal);
    batch(buildings,'Feed control room reveals',cube,new T.MeshStandardMaterial({color:0xd9d3bb}),trim);
}

export function dressMeadow(buildings, collision) {
    const wrap = new T.MeshStandardMaterial({ color:0x101419,roughness:.48 });
    const bales = [], bands = [];
    // Two staggered stacks on the apron between the sheds and the service lane.
    for (const [origin,count] of [[-168.5,10],[-155,8]]) {
        for (let row=0;row<3;row++) for (let i=0;i<count;i++) {
            const x=origin+i*1.25, z=-54.56+row*1.24+.07*Math.sin(i*7);
            const h=1.21+.047*Math.sin(i+row*6);
            bales.push([x,h/2-.085,z,1.22,h,1.22]);
            for (const y of [.14,h-.31]) bands.push([x,y,z,1.235,.055,1.235]);
        }
        collision.addBox({x:origin+(count-1)*.625,z:-53.32,halfWidth:count*.625,halfDepth:1.85,yaw:0,bottom:-.1,top:1.18},'wrapped silage');
    }
    const drum = new T.CylinderGeometry(.5,.5,1,16);
    batch(buildings,'Wrapped silage',drum,wrap,bales);
    batch(buildings,'Silage wrap seams',drum,new T.MeshStandardMaterial({color:0x080b0f}),bands);
    const vents = [], caps = [];
    for (let i=0;i<16;i++) {
        const z=-50-i*5.25;
        vents.push([-204.87,7.44,z,.84,.72,.84]);
        caps.push([-204.87,7.88,z,1.08,.18,1.08]);
    }
    batch(buildings,'Meet roof vents',drum,wrap,vents);
    batch(buildings,'Meet vent cowls',new T.CylinderGeometry(.39,.5,1,16),wrap,caps);
}

// The pallet row starts beside the control room. Alternate layers lean
// slightly, leaving the pallet boards visible through the gaps.
function fitFeedStore(buildings,solid,metal) {
    const stacks = [
        [8,0x275a42,0xe3c167],[5,0x366045,0xe77e34],[6,0xe8a82c,0xf2da97],
        [4,0xb63832,0xf5ebda],[6,0x3887a2,0xe2c449],[0],[5,0xcdcaba,0x7d9bac]
    ];
    const bags = [], bands = [], labels = [], crates = [];
    for (const [i,[layers,color,stripe]] of stacks.entries()) {
        const x = -101.71-i*1.32;
        solid('FeedStock_'+i,x,-71.18,1.18,1,layers ? .14+layers*.114 : .87);
        if (!layers) {
            crates.push([x,.49,-71.18,1.1,.69,.89],[x,.843,-71.18,1.16,.06,.94]);
            for(const dx of [-.49,-.25,0,.25,.49]) crates.push([x+dx,.51,-71.64,.04,.62,.045]);
            continue;
        }
        for(let j=0;j<layers;j++) for(const side of [-1,1]) {
            const u=x+side*.276+.018*Math.sin(i*37+j*7);
            const y=.20+j*.114, z=-71.18+.022*Math.sin(u*19+j);
            bags.push([u,y,z,color]);
            labels.push([u,y,z-.469,.328,.085,.005]);
            bands.push([u+.108,y,z-.473,stripe]);
        }
    }
    function instances(name,geometry,points) {
        const mesh = new T.InstancedMesh(geometry,barnFinish('sacks'),points.length);
        const matrix = new T.Matrix4();
        points.forEach(([x,y,z,hex],i)=>{
            mesh.setMatrixAt(i,matrix.makeTranslation(x,y,z));
            mesh.setColorAt(i,new T.Color(hex).convertSRGBToLinear());
        });
        mesh.receiveShadow = mesh.castShadow = true;
        mesh.name = name;
        buildings.add(mesh);
    }
    instances('Feed bags',new RoundedBoxGeometry(.545,.122,.94,1,.048),bags);
    instances('Bag labels',new T.BoxGeometry(.062,.077,.006),bands);
    const cube = new T.BoxGeometry();
    batch(buildings,'Paper sleeves',cube,new T.MeshStandardMaterial({color:0xe9e5d6}),labels);
    batch(buildings,'Storage crate',cube,new T.MeshStandardMaterial({color:0xa62c20}),crates);

    const yellow = [[-101.76,.25,-72.14,.36,.41,.29]];
    for (const dz of [-.22,.22]) yellow.push([-102.32,.092,-72.14+dz,1.31,.064,.125]);
    for (const dx of [-.08,.08]) metal.push([-101.76+dx,.83,-72.14,.035,.94,.04]);
    metal.push([-101.76,1.3,-72.14,.2,.04,.04],[-101.76,1.07,-72.14,.2,.04,.04]);
    batch(buildings,'Pallet jack forks',cube,new T.MeshStandardMaterial({color:0xe9ac1c}),yellow);
    solid('PalletJack',-101.76,-72.14,.37,.45,1.31);
    const wheels = new T.CylinderGeometry(1,1,1,12).rotateX(Math.PI/2);
    batch(buildings,'Pallet jack rollers',wheels,new T.MeshStandardMaterial({color:0x202126}),
        [-1,1].flatMap(s=>[[-101.73,.085,-72.14+s*.125,.085,.085,.055],[-102.86,.042,-72.14+s*.22,.042,.042,.09]]));
}

// Two covered stations at the nursery end of the feed alley. The laboratory
// stations in the partitioned section farther down retain their open grilles.
function fitNurseryFeeders(buildings, solid, metal, concrete) {
    const source = buildings.getObjectByName('Campus_Interior_Stal_Meet_RIC_0');
    if (!source) return;
    const { left, start, end, bays, meters } = MEET_PENS[0];
    const pitch = (end-start)/(2*bays);
    const x = left-.23, z = end-pitch/2;
    const frame = new T.Group();
    frame.name = 'Meetstal · nursery intake';
    buildings.add(frame);
    // Back of the weighing frame meets the rail. One position is kept for the controller.
    const length = pitch*(meters+1);
    concrete.push([x-.135,.054,end-length/2,1.055,.192,length]);
    solid('Stal_Meet_Intake', x-.135, end-length/2, 1.055, length, 1.27);
    const steel = barnFinish('zinc');
    const cover = new RoundedBoxGeometry(.417,.023,.63,2,.009);
    for (let i=1;i<=meters;i++) {
        const stationZ = z-pitch*i;
        const bin = source.clone();
        bin.name = 'Nursery intake bin ' + i;
        bin.position.set(x,.15,stationZ);
        bin.scale.x *= pitch/1.15;
        frame.add(bin);
        metal.push([x-.175,.21,stationZ,.38,.122,.265]);
        const lid = new T.Mesh(cover,steel);
        lid.position.set(x-.412,.966,stationZ);
        lid.rotation.z = .65;
        frame.add(lid);
    }
    // Centre on the original 700 mm plinth. Its front projects 470 mm
    // beyond the feed line, so the door must sit ahead of that face.
    const cabinetZ = end-.5;
    const blue = new T.MeshStandardMaterial({color:0x236682,roughness:.65});
    const panel = new T.Mesh(new T.BoxGeometry(.705,1.33,.74),blue);
    panel.position.set(x-.16,.817,cabinetZ);
    frame.add(panel);
    const door = new T.Mesh(new T.BoxGeometry(.035,.956,.71),steel);
    door.position.set(x-.526,.83,cabinetZ);
    frame.add(door);
    metal.push([x-.12,1.77,z,.102,.62,.103],[x-.12,2.1,z-pitch,.115,.09,2*pitch+.1],
        [x-.12,1.65,z-2*pitch,.083,.9,.085],[x-.56,.91,cabinetZ+.29,.046,.208,.026]);
    const control = new T.Mesh(new T.BoxGeometry(.14,.37,.31),steel);
    control.position.set(x-.16,1.85,z-2*pitch);
    frame.add(control);
    const screen = new T.Mesh(new T.BoxGeometry(.013,.18,.241),blue);
    screen.position.set(x-.233,1.86,z-2*pitch);
    frame.add(screen);
}
