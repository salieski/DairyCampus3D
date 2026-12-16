import { THREE as T } from '../lib/three.js';

// [z, original meadow edge, new edge] in campus metres. Keep the existing
// junctions fixed. Leave a 4.5 m track outside the covered race at x=-190.19.
const edge = [
    [-81.386,-179.107,-179.107],
    [-99.204,-188.927,-185.65],
    [-125.958,-189.812,-185.65],
    [-131.485,-186.053,-183.52],
    [-135.244,-178.978,-178.978]
];

// Move the adjoining top surfaces AND their skirts, including intermediate
// points on the finely subdivided lawn. Taper the displacement into the field.
export function fitBarnRoads(root) {
    const point = new T.Vector3(), inverse = new T.Matrix4();
    root.updateWorldMatrix(true,true);
    for (const name of ['Campus_Floors_Paving','Campus_Banks_Paving','Campus_Floors_Grass','Campus_Banks_Lawn']) {
        const mesh = root.getObjectByName(name);
        if (!mesh?.isMesh) continue;
        const g = mesh.geometry, p = g.attributes.position;
        if (g.userData.barnRoadFitted) continue;
        inverse.copy(mesh.matrixWorld).invert();
        for (let i=0;i<p.count;i++) {
            point.fromBufferAttribute(p,i).applyMatrix4(mesh.matrixWorld);
            // Open the narrow end of the bunker lane to five metres.
            // Keep the eastern silo pad fixed, moving the opposite verge
            // and easing back to the existing junctions beyond both ends.
            if (point.x > -43 && point.x < -33 && point.z > -155 && point.z < -90) {
                const f=T.MathUtils.clamp((-point.z-94.8)/52.7,0,1);
                const west=-33.145-.32*f;
                const ease=T.MathUtils.smoothstep(point.z,-155,-147.45)
                    *(1-T.MathUtils.smoothstep(point.z,-94.8,-90));
                const dx=(.43+.58*f)*ease*T.MathUtils.clamp((point.x+43)/(west+43),0,1);
                point.x-=dx;
                point.applyMatrix4(inverse);
                p.setXYZ(i,point.x,point.y,point.z);
                continue;
            }
            if (point.x < -190 || point.x > -169 || point.z > edge[0][0] || point.z < edge[4][0]) continue;
            const j=edge.findIndex(([z])=>z<=point.z);
            if (j<=0) continue;
            const [z0,x0,to0]=edge[j-1], [z1,x1,to1]=edge[j];
            const f=(point.z-z0)/(z1-z0);
            const from=T.MathUtils.lerp(x0,x1,f);
            if (point.x<from-.01) continue;
            const influence=1-T.MathUtils.smoothstep(point.x-from,0,10);
            point.x+=(T.MathUtils.lerp(to0,to1,f)-from)*influence;
            point.applyMatrix4(inverse);
            p.setXYZ(i,point.x,point.y,point.z);
        }
        g.userData.barnRoadFitted=true;
        p.needsUpdate=true;
        g.computeBoundingBox();
        g.computeBoundingSphere();
    }
}

// Blue in the existing verge atlas separates loose aggregate from poured
// concrete. Leave the cross road and the silo bases clean.
export function drawGravel(ctx,x0,z0,scale) {
    ctx.save();
    ctx.scale(scale,scale);
    ctx.translate(-x0,-z0);
    ctx.strokeStyle='#00f';
    ctx.lineWidth=4.65;
    ctx.beginPath();
    ctx.moveTo(-187.9,-51);
    ctx.lineTo(-187.9,-70.25);
    ctx.moveTo(-187.9,-76);
    ctx.lineTo(-187.9,-125.9);
    ctx.bezierCurveTo(-187.9,-132,-184.1,-137.5,-176.5,-137.5);
    ctx.stroke();
    // Short gravel landing at the sectional door beside the twin silos.
    ctx.fillStyle='#00f';
    ctx.fillRect(-212,-142.7,4.6,8.1);
    ctx.restore();
}
