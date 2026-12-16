import { THREE as T } from '../lib/three.js';
import { propBatch } from './forecourt.js';
import { visitorSolarRoof } from './solar-roof.js';

const zinc = 0xb5c2c9, graphite = 0x303b45;

function auditorium(buildings) {
    const {box,part,batch} = propBatch(buildings);
    // Stair coordinates follow the 15 degree rotation of the office block.
    const yaw = -Math.PI/12, c = Math.cos(yaw), s = Math.sin(yaw);
    function block(u,y,v,w,h,d,color) {
        part(box(w,h,d).rotateY(yaw),color,-35.64453+c*u+s*v,y,58.05333-s*u+c*v);
    }
    const rise = 3.5/18;
    for (let step=0; step<18; step++) {
        const u = step*.45, y = (step+1)*rise;
        // Slim nosings and inset anti-slip tabs on the walking half.
        block(u-.007,y-.016,0,.022,.032,5.3,0xe8cda2);
        for (const v of [.18,2.38]) block(u+.059,y+.002,v,.105,.006,.045,graphite);
        for (const v of [-2.57,2.57]) {
            for (let j=0; j<4; j++) {
                const x = u+(j+.5)*.1125, h = 1+x*rise/.45-y;
                block(x,y+h/2,v,.021,h,.031,zinc);
            }
        }
        if (step%3===1) block(u+.225,y+.008,0,.125,.016,.115,zinc);
    }
    // Cream vertical boards and a ribbon window over the lower office bay.
    for(let i=0;i<28;i++) block(2.9+(i+.5)*.126,5.965,4.117,.123,.67,.06,i%3?0xe1d6be:0xd9ccb5);
    block(4.66,4.91,4.036,3.54,1.36,.063,graphite);
    for(let i=0;i<3;i++) {
        const x=3.54+i*1.12;
        block(x,4.91,3.995,1.056,1.21,.035,[0x65818b,0x59707b,0x79909a][i]);
        block(x,4.36,3.971,1.05,.05,.024,0xc3c6bf);
    }
    block(4.66,4.211,3.998,3.64,.065,.222,0xb8b4aa);
    for (const x of [-.4,2.45,5.87]) {
        block(x,2.94,4.045,.35,.098,.225,graphite);
        block(x,2.914,3.926,.294,.051,.021,0xffe6ac);
    }
    batch('Visitor hall · stair balustrades and office trim',false);
}

function eastWall(buildings) {
    // Exterior diffuser over the recessed inner glazing. The inner panes
    // and their view into the court stay in place from the room side.
    const mat = new T.MeshStandardMaterial({color:new T.Color('#d1e1e3').convertSRGBToLinear(),
        roughness:.39,metalness:.1,transparent:true,opacity:.957,depthWrite:true});
    mat.userData.keepStandard = mat.userData.authoredSurface = true;
    mat.extensions = { derivatives:true };
    mat.onBeforeCompile = shader => {
        shader.vertexShader = 'varying vec2 wallUV;\n'+shader.vertexShader.replace(
            '#include <begin_vertex>','#include <begin_vertex>\nwallUV=uv;');
        shader.fragmentShader = 'varying vec2 wallUV;\n'+shader.fragmentShader.replace(
            '#include <color_fragment>',`#include <color_fragment>
            float x = wallUV.x * 26.;
            float edge = abs(fract(x+.5)-.5);
            float aa = max(.001,fwidth(x));
            float joint = (1.-smoothstep(.006,.006+aa,edge))*min(1.,.04/aa);
            float rib = cos(x*50.2655)*(1.-smoothstep(.02,.09,aa));
            float y = wallUV.y;
            diffuseColor.rgb *= .72+.29*smoothstep(.15,.55,y)+.027*rib+.14*joint;
            diffuseColor.rgb -= .14*exp(-pow(abs(y-.42)*18.,2.));
            diffuseColor.rgb += .045*cos(x*.43+y*4.);`);
    };
    const screen = new T.Mesh(new T.PlaneGeometry(12.74,8.94),mat);
    screen.name = 'Visitor hall · ribbed daylight screen';
    screen.rotation.y = Math.PI/2;
    screen.position.set(-7.281,4.37,66.68);
    buildings.add(screen);
    const {box,part,batch}=propBatch(buildings);
    for(const z of [60.31,73.05]) part(box(.16,8.96,.14),zinc,-7.26,4.38,z);
    for(const h of [.015,8.79]) part(box(.16,.095,12.76),zinc,-7.26,h,66.68);
    const timber = [0x94867b,0xafa294,0xa2968b,0xb4a69a,0x998e86];
    for(let i=0;i<116;i++) part(box(.039,1.32,.196),timber[(i*13+Math.floor(i/7))%5],-5.954,9.16,51.46+i*.2);
    // Continue the exported 310 mm fin spacing round the glazed corner.
    for(let i=0;i<21;i++) {
        const x=-13.62+i*.31, top=8.82+(-7.43-x)*.444;
        const depth=.35+.095*Math.sin(i*2.39);
        part(box(.073,top+.11,depth),timber[i%5],x,(top-.11)/2,73.07+depth/2);
    }
    for(const h of [3.23,6.42]) part(box(6.51,.072,.054),graphite,-10.65,h,73.109);
    // Standing seams and short silver ridge covers on the two unequal gables.
    for(const [x,y,leftSlope] of [[-32.75,15.09,.287],[-15.54,14.1,.444]]) {
        for(const side of [-1,1]) {
            const slope=side<0?leftSlope:.444;
            const pitch=-side*Math.atan(slope);
            part(box(.57,.064,17.1).rotateZ(pitch),zinc,x+side*.25,y+.089-.25*slope,63.15);
            for(let i=0;i<=9;i++) {
                part(box(.57,.018,.032).rotateZ(pitch),0x7d8c93,x+side*.25,y+.13-.25*slope,54.61+i*1.897);
            }
        }
    }
    batch('Visitor hall · silvered timber fascia and glazing beads',true);
}

export function fitHallDetails(buildings, lawn) {
    // Chamfered turf return between the cycle stands and the canal lawn.
    const verge = new T.BufferGeometry();
    verge.setAttribute('position',new T.Float32BufferAttribute([
        -7.24,-.064,72.32, 1.94,-.064,72.32, 2.71,-.064,73.11,
        2.71,-.064,74.55, -7.24,-.064,74.55, 2.71,-.14,74.93, -7.24,-.14,74.93
    ],3));
    verge.setIndex([0,2,1, 0,3,2, 0,4,3, 4,5,3, 4,6,5]);
    verge.computeVertexNormals();
    const grass = new T.Mesh(verge,lawn);
    grass.name = 'Visitor hall · cycle court verge';
    grass.receiveShadow = true;
    buildings.add(grass);
    visitorSolarRoof(buildings);
    eastWall(buildings);
    auditorium(buildings);
}
