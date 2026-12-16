import { THREE as T } from '../lib/three.js';
import { segmentCandidates } from '../physics/camera-raycast.js';
import { vehicleMotor } from '../audio/vehicle-motor.js';
import { driverPose } from './driver-pose.js';
import { inputHints } from '../input/input-hints.js';

const {clamp,smoothstep}=T.MathUtils;

const approach=(a,b,d)=>a+clamp(b-a,-d,d);
function local(out,root,u,y,v) {
    const c=Math.cos(root.rotation.y),s=Math.sin(root.rotation.y);
    return out.set(c*u+s*v,y,c*v-s*u).add(root.position);
}

export function createDriving(game) {
    const {player,campus,bootstrap,keyboard,storyWorld}=game;
    const {avatarPos:p,robloxAvatar:avatar,localCharacterRig:rig}=player;
    const {camera}=bootstrap, target=game.cameraControls.controls.target;
    const motor=vehicleMotor(game.feel.engine);
    const pose=driverPose(avatar), ray=new T.Raycaster();
    const foot=new T.Vector3(), start=new T.Vector3(), eye=new T.Vector3(), aim=new T.Vector3();
    const chaseEye=new T.Vector3(),chaseTarget=new T.Vector3();
    let vehicle=null, side=1, phase='walk', t=0, speed=0, steer=0;
    let clicked=false, braking=false, message='', notice=0, startYaw=0, rear=false;
    // Capture short taps between rendered frames, even on slower devices.
    window.addEventListener('keydown',e=>{
        if(e.code==='KeyF' && !e.repeat && !e.defaultPrevented && !/INPUT|TEXTAREA/.test(e.target.tagName))
            clicked=true;
    });
    const panel=document.createElement('div'), label=document.createElement('span');
    panel.className='vehicle-controls';
    panel.hidden=true;
    label.setAttribute('role','status');
    panel.append(label);
    function button(icon) {
        const b=document.createElement('button');
        b.type='button';
        b.className='touch-btn';
        b.innerHTML=`<svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg><span></span>`;
        panel.append(b);
        return b;
    }
    const brake=button('<circle cx="12" cy="12" r="7"/><path d="M4 5a11 11 0 0 0 0 14M20 5a11 11 0 0 1 0 14M12 9v3m0 3v.1"/>');
    const action=button('<path/>');
    brake.setAttribute('aria-label','Rem');
    brake.onpointerdown=e=>{braking=true;brake.setPointerCapture(e.pointerId);};
    brake.onpointerup=brake.onpointercancel=brake.onlostpointercapture=()=>braking=false;
    window.addEventListener('blur',()=>{braking=false;clicked=false;});
    action.onclick=()=>{clicked=true;action.blur();};
    document.body.append(panel);
    let lastHud;
    function hud(text,verb='') {
        const device=inputHints.device;
        const state=[phase,device,text,verb].join('|');
        if(lastHud===state) return;
        lastHud=state;
        document.body.classList.toggle('in-vehicle',!!vehicle);
        panel.hidden=!text&&!verb;
        if(panel.hidden || device!=="touch") braking=false;
        label.textContent=text;
        label.hidden=!text;
        const key=device==='gamepad'?'R3 · ':device==='touch'?'':'F · ';
        action.hidden=!verb;
        action.setAttribute('aria-label',key+verb);
        action.lastElementChild.textContent=key+verb;
        action.querySelector('path').setAttribute('d',phase==='walk'
            ? 'M14 4h6v16h-6M3 12h12m-5-5 5 5-5 5'
            : 'M10 4H4v16h6M8 12h13m-5-5 5 5-5 5');
        brake.hidden=phase!=='drive'||device!=='touch';
    }
    function clearSide(v,sign) {
        local(foot,v.root,v.exos?-2.73:-.18,0,sign*1.76);
        foot.y=game.groundHeight(foot.x,foot.z);
        return Math.abs(foot.y-v.root.position.y)<.46 && !campus.blocked(foot.x,foot.y,foot.z)
            && !campus.gate?.(v.root.position.x,v.root.position.z,foot.x,foot.z)
            && !campus.movers?.(foot.x,foot.z,foot.y);
    }
    function nearby(v) {
        if(!v?.doors || !v.root.visible || p.distanceToSquared(v.root.position)>18) return false;
        const a=v.root.rotation.y,dx=p.x-v.root.position.x,dz=p.z-v.root.position.z;
        const u=dx*Math.cos(a)-dz*Math.sin(a),z=dx*Math.sin(a)+dz*Math.cos(a);
        side=Math.sign(z);
        return Math.abs(u+(v.exos?2.73:.18))<1.6 && Math.abs(z)>.95 && Math.abs(z)<3.05
            && Math.abs(p.y-v.root.position.y)<.55 && clearSide(v,side);
    }
    function board(v) {
        vehicle=v;
        phase='enter'; t=0; speed=steer=0; rear=false; notice=0;
        chaseEye.copy(camera.position);chaseTarget.copy(target);
        start.copy(p); startYaw=avatar.rotation.y;
        v.collider.leave();
        player.avatarVelocity.set(0,0,0);
        player.avatarShadow.visible=false;
        game.thirdPerson.release();
        game.cameraControls.controls.enabled=false;
        player.nameSprite.visible=false;
        game.mouseLook.release();
        game.feel.sfx.play('tok',{at:p});
    }
    function exit() {
        if(Math.abs(speed)>.25) {message='Rem eerst tot stilstand';notice=1.6;return;}
        if(!clearSide(vehicle,side)) {
            if(!clearSide(vehicle,-side)){message='Geen ruimte · parkeer verderop';notice=2;return;}
            side=-side;
        }
        for(const w of vehicle.wheels) w.axle.rotation.y=0;
        speed=steer=0;phase='exit';t=1;rear=false;
        start.copy(foot);startYaw=vehicle.root.rotation.y+(side<0?0:Math.PI);
        game.feel.sfx.play('tok',{at:p});
    }
    function park() {
        const {root,offset=0,collider}=vehicle;
        local(foot,root,offset,0,0);
        collider.park(foot.x,foot.y,foot.z,root.rotation.y);
        pose.clear();
        p.copy(start);avatar.position.copy(p);
        player.avatarShadow.visible=true;player.nameSprite.visible=true;
        player.isGrounded=true;
        game.thirdPerson.snapBehind(avatar.rotation.y);
        game.feel.sfx.play('tok',{at:p});
        motor(null);
        vehicle=null;phase='walk';braking=false;
        hud('');
    }
    // Oriented Rapier body against walls, fences and parked vehicles. The
    // terrain and visitor boundaries have no height, so sample the perimeter.
    function canMove(x,y,z,a) {
        const {root,length,width,offset=0,collider}=vehicle;
        const c=Math.cos(a),s=Math.sin(a),cx=x+c*offset,cz=z-s*offset;
        if(collider.blocked(cx,y,cz,a)) return false;
        if(game.campusNpcs.inVehiclePath(cx,cz,c,s,length*.5+.35,width*.5+.35)) return false;
        for(const cow of game.cows.all()) {
            const dx=cow.x-cx,dz=cow.z-cz;
            if(Math.abs(dx*c-dz*s)<length*.5+.75 && Math.abs(dx*s+dz*c)<width*.5+.75) return false;
        }
        for(let i=-1;i<=1;i++) for(let j=-1;j<=1;j++){
            const u=i*length*.5,v=j*width*.5,px=cx+c*u+s*v,pz=cz-s*u+c*v;
            if(campus.vehicleBoundary(px,pz)||campus.gate?.(root.position.x,root.position.z,px,pz)||campus.movers?.(px,pz,y)) return false;
        }
        return true;
    }
    function drive(dt,pad) {
        const k=keyboard.keyState,joy=player.touchInput,{root,exos,wheels}=vehicle;
        const power=clamp(Number(!!(k.KeyW||k.ArrowUp))-Number(!!(k.KeyS||k.ArrowDown))+
            (pad?.rt||0)-(pad?.lt||0)-(pad?.moveZ||0)-joy.moveZ,-1,1);
        const turn=clamp(Number(!!(k.KeyA||k.ArrowLeft))-Number(!!(k.KeyD||k.ArrowRight))-
            (pad?.moveX||0)-joy.moveX,-1,1);
        const stop=k.Space||pad?.held?.a||braking;
        const goal=stop?0:power*(power<0?3:exos?5.5:9);
        // Consume this frame fully so the chassis and chase camera share a clock.
        // Keep collision samples at most 15 cm apart even on a slow frame.
        const count=Math.ceil(dt*60);
        if(!count) return;
        const step=dt/count;
        for(let i=0;i<count;i++) {
            steer=approach(steer,turn,step*2.9);
            speed=approach(speed,goal,step*(stop?11:speed*goal<0?7:!power?2:exos?2.4:3.6));
            if(!speed) continue;
            const d=speed*step, a=root.rotation.y+d*Math.tan(steer*.57)/(exos?2.95:2.41);
            // Pivot about the rear axle. The front swings out when leaving a bay.
            const rearAxle=exos?1.26:1.16, old=root.rotation.y;
            const x=root.position.x+d*Math.cos(old)+rearAxle*(Math.cos(a)-Math.cos(old));
            const z=root.position.z-d*Math.sin(old)-rearAxle*(Math.sin(a)-Math.sin(old));
            const y=game.groundHeight(x,z);
            if(Math.abs(y-root.position.y)>.32 || !canMove(x,y,z,a)){
                speed=0; message='Doorgang geblokkeerd';notice=.65;break;
            }
            root.position.set(x,y,z);root.rotation.y=a;
            for(const w of wheels) w.spin.rotation.z-=d/w.r;
        }
        for(const w of wheels) if(w.front) w.axle.rotation.y=steer*.57;
        rear=!!k.KeyC;
    }
    function animate(dt) {
        const {root,doors,exos}=vehicle, yaw=root.rotation.y;
        const walk=smoothstep(t,0,.26),climb=smoothstep(t,.39,.78),sit=smoothstep(t,.68,.94);
        const open=smoothstep(t,.22,.46)*(1-smoothstep(t,.78,1));
        doors[side].rotation.y=-side*1.36*open;
        const reach=smoothstep(t,.16,.32)*(1-smoothstep(t,.56,.77));
        const lift=climb+.029*Math.sin(climb*6*Math.PI);
        local(p,root,exos?-2.73:-.18-.69*sit,exos?.47*lift:1.415*lift-.73*sit,
            side*(1.76-(exos?1.76:1.21)*climb-(exos?0:.55)*sit));
        p.lerp(start,1-walk);
        const face=yaw+(side>0?Math.PI:0);
        avatar.rotation.y=face+(1-walk)*Math.atan2(Math.sin(startYaw-face),Math.cos(startYaw-face))-side*sit*Math.PI/2;
        avatar.position.copy(p);
        pose.clear();
        rig.update(dt,{moving:walk<1||climb>0&&climb<1,grounded:true,speed:1.8});
        pose.apply(exos?0:sit,Math.max(reach,exos?sit:0),Math.sin(climb*6*Math.PI),steer);
        const chase=smoothstep(t,.64,1);
        local(eye,root,exos?-3:-.7,2.4,side*5.2);
        local(foot,root,rear?8.6:exos?-10:-8,5.2,0);
        eye.lerp(foot,chase);
        local(aim,root,(exos?-2.6:-.6)*(1-chase)+(rear?-1:1)*chase,1.58,0);
        const k=chaseTarget.distanceToSquared(aim)>225?1:1-Math.exp(-dt*8);
        camera.position.copy(chaseEye.lerp(eye,k));
        target.copy(chaseTarget.lerp(aim,k));
        ray.ray.origin.copy(target);
        ray.ray.direction.subVectors(camera.position,target);
        ray.far=ray.ray.direction.length();ray.ray.direction.normalize();
        const hit=ray.intersectObjects(segmentCandidates(campus.cameraCollidables,target,camera.position),false)[0];
        if(hit && hit.distance>1.5) {
            // Lift the view when reversing close to a wall instead of looking into the cab.
            const distance=hit.distance-.22;
            camera.position.copy(target).addScaledVector(ray.ray.direction,distance);
            camera.position.y+=Math.max(0,7-distance)*chase;
        }
        camera.lookAt(target);
    }
    function update(dt) {
        const pad=game.gamepad.controllerInput;
        const use=clicked||pad?.recenter;
        clicked=false;
        const free=game.freePlay;
        if(!vehicle) {
            if(!free.active||!game.gates.canInteract()||free.busy||free.carrying||game.play.inputLocked||
                game.tour?.active||game.emoteWheel.isOpen()||game.arrival.staffBook.state().open||!player.isGrounded){
                hud('');return false;
            }
            const v=campus.tractors?.find(nearby)||(nearby(storyWorld.machine)?storyWorld.machine:null);
            if(!v){hud('');return false;}
            hud('','Instappen');
            if(!use) return false;
            board(v);
        }
        if(!game.gates.inPlay()||game.gates.controllerPaused()||!keyboard.inputFocused||game.arrival.staffBook.state().open) {
            speed=0;motor(null);hud('');return true;
        }
        notice-=dt;
        storyWorld.outline('exos',false);
        if(phase==='drive'&&use) exit();
        if(phase==='drive') {
            drive(dt,pad);
            motor(vehicle,speed);
            hud(notice>0?message:'','Uitstappen');
        } else {
            t=clamp(t+(phase==='enter'?1:-1)*dt/2.2,0,1);
            hud('');
            if(t===1){phase='drive';game.feel.sfx.play('tok',{at:p});}
        }
        animate(dt);
        if(t===0) park();
        return true;
    }
    return {update,get active(){return !!vehicle;},get state(){return {phase,speed,steer,t};}};
}
