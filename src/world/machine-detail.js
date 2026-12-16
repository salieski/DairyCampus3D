import { THREE as T } from '../lib/three.js';
import { propBatch } from './forecourt.js';

// Preserve the original interactive model up close. The feeding robots have
// hundreds of thousands of triangles, even when only a few pixels across.
export function robotDetail(parent,model,juno=false) {
    const far=new T.Group(), batch=propBatch(far);
    const [w,h,d]=model.userData.dimensions;
    if(juno) {
        const r=Math.max(w,d)/2;
        batch.part(new T.CylinderGeometry(r*.93,r,.36,12),0xd6d5ca,0,.18,0);
        batch.part(new T.CylinderGeometry(r*.7,r*.9,.59,12),0x38414a,0,.65,0);
        batch.part(batch.box(.065,h-.86,.065),0x272d32,0,(h+.86)/2,0);
    } else {
        batch.part(batch.box(w*.99,h*.59,d*.98),0x447377,0,h*.45,0);
        batch.part(batch.box(w,h*.16,d),0x36383a,0,h*.14,0);
        batch.part(batch.box(w*.83,h*.2,d*.9),0x929999,0,h*.83,0);
    }
    batch.batch('Distant feed robot',false);
    parent.add(far);
    far.visible=false;
    return eye=>{
        const cut=far.visible?58:65;
        far.visible=parent.position.distanceToSquared(eye)>cut*cut;
        model.visible=!far.visible;
    };
}

// Exos has no driver's cab. Add a rear standing station and swing gates.
export function exosStation(root) {
    const doors={}, deck=propBatch(root), steel=0x9ca5a6, dark=0x30363c;
    const bar=(x,y,z,w,h,d,color=steel)=>deck.part(deck.box(w,h,d),color,x,y,z);
    bar(-2.77,.41,0,.76,.12,1.66,dark);
    bar(-3.11,1.46,0,.052,.052,1.65);
    bar(-3.11,.96,0,.046,.046,1.65);
    bar(-2.49,.97,0,.09,1,.09);
    bar(-2.51,1.5,0,.26,.12,.58,dark);
    bar(-2.54,1.568,0,.16,.02,.34,0x63bbaf);
    for(const side of [-1,1]){
        bar(-3.11,.95,.8*side,.052,1.05,.052);
        bar(-2.79,.215,.96*side,.55,.055,.26);
        const gate=new T.Group(), leaf=propBatch(gate);
        gate.position.set(-3.11,0,side*.8);
        for(const y of [.96,1.46]) leaf.part(leaf.box(.69,.055,.055),0xd52f31,.345,y,0);
        leaf.part(leaf.box(.05,.55,.05),steel,.68,1.21,0);
        leaf.batch('Exos gate',true);
        root.add(gate);
        doors[side]=gate;
    }
    deck.batch('Exos operator station',true);
    return doors;
}
