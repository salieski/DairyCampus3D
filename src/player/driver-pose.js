import { THREE as T } from '../lib/three.js';

// Aim limbs in avatar space so different skeleton bind axes work alike.
// Restore before the next mixer tick, including bones without animation tracks.
export function driverPose(avatar) {
    const saved=[], frame=new T.Quaternion(), turn=new T.Quaternion();
    const delta=new T.Quaternion();
    const from=new T.Vector3(), to=new T.Vector3();
    const joints=new Map();
    function aim(name,x,y,z,weight) {
        if(!weight) return;
        if(!joints.has(name)) {
            const bone=avatar.getObjectByName(name);
            const child=bone?.children.find(n=>n.isBone);
            joints.set(name,child?{bone,child,rest:new T.Quaternion()}:null);
        }
        const joint=joints.get(name);
        if(!joint) return;
        const {bone,child,rest}=joint;
        frame.identity();
        for(let p=bone.parent;p && p!==avatar;p=p.parent) frame.premultiply(p.quaternion);
        from.copy(child.position).normalize().applyQuaternion(bone.quaternion);
        to.set(x,y,z).normalize().applyQuaternion(frame.invert());
        turn.identity().slerp(delta.setFromUnitVectors(from,to),weight);
        rest.copy(bone.quaternion);
        saved.push(joint);
        bone.quaternion.premultiply(turn);
    }
    return {
        clear(){ for(const {bone,rest} of saved) bone.quaternion.copy(rest); saved.length=0; },
        apply(seat,reach,step,steer) {
            for(const side of [-1,1]){
                const id=side>0?'L':'R', lift=Math.max(0,side*step);
                aim('thigh'+id,side*.12,-.17,1,Math.max(seat,lift*.8));
                aim('shin'+id,0,-1,.29,seat);
                aim('upper_arm'+id,side*.1,-.8,.64,Math.max(seat,reach));
                aim('forearm'+id,-side*.22,.43+side*steer*.48,1,Math.max(seat,reach));
            }
        }
    };
}
