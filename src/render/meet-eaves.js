import { THREE as T } from '../lib/three.js';

// Keep the surveyed ridges, wall heads and gaps in the canopy. Continue
// the east roof's 22° pitch to a drip edge 18 cm past the steel posts.
// A 14 cm vertical sandwich panel section matches the existing ridge.
const canopyTop = x => 4.94 - (x + 194.57) * .405;

export function fitMeetEaves(root) {
    const point = new T.Vector3();
    let canopy = false;
    root.updateWorldMatrix(true, true);
    root.traverse(mesh => {
        if (!mesh.isMesh) return;
        const name = mesh.userData.name || mesh.name;
        const long = name === 'Campus_Building_Sheds_Campus.007';
        const short = name === 'Campus_Building_Sheds_Campus.004';
        const trim = /^Campus_Depth_(Trims|Fascias)$/.test(name);
        if (!long && !short && !trim) return;
        const geometry = mesh.geometry;
        const p = geometry.attributes.position;
        const inverse = mesh.matrixWorld.clone().invert();
        let changed = false;
        for (let i=0; i<p.count; i++) {
            point.fromBufferAttribute(p,i).applyMatrix4(mesh.matrixWorld);
            const {x,y,z} = point;
            if (long && x > -190.5 && y > 2 && y < 2.4) {
                point.x = -190.12;
                point.y = canopyTop(point.x) - (y < 2.3 ? .14 : 0);
                if (z > -51) point.z = -50.53;
                canopy = true;
            } else if (trim && x > -190.65 && x < -190 && z >= -135 && z <= -50.25 && y > 2.35 && y < 2.6) {
                // Both the upright caps and the raking verge terminate here.
                point.y = canopyTop(x) - .14 + (y - 2.53);
            } else if (short && y > 4 && y < 4.1 && (x < -212.6 || x > -186.5)) {
                point.x = x < -200 ? -212.74 : -186.37;
                point.y = 4.12;
            } else if (long && x < -212.55 && y > 3.8 && y < 3.9) {
                point.x = -212.69;
                point.y = 3.94;
            } else continue;
            point.applyMatrix4(inverse);
            p.setXYZ(i, point.x, point.y, point.z);
            changed = true;
        }
        if (!changed) return;
        p.needsUpdate = true;
        geometry.computeVertexNormals();
        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();
    });
    if (!canopy) return;

    // Tie the projecting panels back to the wall on the exported column
    // centres. The two runs stop at the crossing between the barns.
    const bays = [-55.43,-60.43,-65.43,-81.71,-87.59,-93.47,-99.35,-105.23,-111.11,-116.99,-122.87,-128.75];
    const span = 3.07, x = -193.41 + span/2;
    const beam = new T.BoxGeometry(Math.hypot(span,span*.405),.115,.078);
    const beams = new T.InstancedMesh(beam,new T.MeshLambertMaterial({color:0x59636a}),bays.length);
    beams.name = 'Meet canopy rafters';
    const matrix = new T.Matrix4().makeRotationZ(-Math.atan(.405));
    bays.forEach((z,i) => beams.setMatrixAt(i,matrix.setPosition(x,canopyTop(x)-.208,z)));
    beams.receiveShadow = true;
    // End columns are part of Campus_Depth_Trims. Fill the intervening bays.
    const height = canopyTop(-190.34) - .25;
    const posts = new T.InstancedMesh(new T.BoxGeometry(.115,height,.115),beams.material,bays.length);
    posts.name = 'Meet canopy posts';
    bays.forEach((z,i) => posts.setMatrixAt(i,matrix.makeTranslation(-190.34,height/2-.02,z)));
    posts.receiveShadow = posts.castShadow = true;
    root.add(beams, posts);
}
