import { THREE as T } from '../lib/three.js';
import { BufferGeometryUtils } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Use the placed wall, gate and slab faces. The old navigation polygon still
// included a demolished aisle and the west gate stood across a vehicle door.
export function fitPraktijkJunction(root, material) {
    root.updateWorldMatrix(true, true);
    const parts = new Map();
    root.traverse(m => {
        if (m.isMesh && m.userData.assembly) parts.set(m.userData.assembly, m);
    });
    const bounds = name => new T.Box3().setFromObject(parts.get(name));
    const red = bounds('Red / foundation'), long = bounds('Long / foundation');
    const brick = bounds('Red / masonry'), gate = bounds('Red / interbarn separation gate');
    // Cut the post heads to the underside of the corrugated sheets.
    // The lowest trough is at y=3.984 at the eave, 22.17 m from the ridge.
    const pitch = 0.352;
    const underside = x => 3.984 + (22.17 - Math.abs(x)) * pitch;
    function fitSteel(name, fit) {
        const mesh = parts.get(name);
        if (!mesh) return;
        const geometry = mesh.geometry, positions = geometry.attributes.position;
        const inverse = mesh.matrixWorld.clone().invert(), v = new T.Vector3();
        for (let i = 0; i < positions.count; i++) {
            v.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld);
            fit(v);
            v.applyMatrix4(inverse);
            positions.setXYZ(i, v.x, v.y, v.z);
        }
        positions.needsUpdate = true;
        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();
    }
    // Extend only the last roof bay. The columns and headlocks are on
    // the curb, while the membrane and gutter project over the ration.
    for (const part of ['roof outer','roof underside','membrane seams','gutters']) {
        fitSteel('Long / ' + part, v => {
            if (v.x < -9.56) {
                v.x -= 1.2;
                v.y -= .27;
            }
        });
    }
    fitSteel('Red / side columns', v => {
        v.y = Math.min(v.y, underside(v.x));
    });
    // The service rail extended through both slopes at y=5.215.
    fitSteel('Red / overhead service rails', v => {
        v.x *= 17.8 / 20.62;
    });
    // Seat both ends of the ribbed sheet on the brick cap. The old 18 mm
    // ribs floated 10–28 mm outside the plinth and broke into ink speckles
    // at a grazing angle. Keep a shallow relief inside the cap instead.
    const gable = parts.get('Red / corrugated gables');
    const vertices = gable.geometry.attributes.position;
    const point = new T.Vector3(), local = gable.matrixWorld.clone().invert();
    const sheet = bounds('Red / corrugated gables');
    const middle = (red.min.z + red.max.z) / 2;
    for (let i=0; i<vertices.count; i++) {
        point.fromBufferAttribute(vertices,i).applyMatrix4(gable.matrixWorld);
        point.z = point.z < middle
            ? brick.min.z + .002 + (point.z-sheet.min.z)*.25
            : brick.max.z - .002 + (point.z-sheet.max.z)*.25;
        point.applyMatrix4(local);
        vertices.setXYZ(i,point.x,point.y,point.z);
    }
    vertices.needsUpdate = true;
    gable.geometry.computeVertexNormals();
    gable.geometry.computeBoundingBox();
    gable.geometry.computeBoundingSphere();

    const west = gate.min.x + .032, east = gate.max.x - .032; // post axes
    const rear = red.min.z, end = long.max.z, mid = (rear + end) / 2;
    const left = long.min.x, right = long.max.x;
    const outer = [
        [red.min.x, red.max.z], [red.max.x, red.max.z], [red.max.x, rear],
        [east, rear], [east, end], [right, end], [right, long.min.z],
        [left, long.min.z], [left, end], [west, end], [west, rear], [red.min.x, rear]
    ];
    const inverse = root.matrixWorld.clone().invert();
    function attach(name, geometry, finish) {
        const mesh = new T.Mesh(geometry.applyMatrix4(inverse), finish);
        mesh.userData.assembly = mesh.name = name;
        mesh.receiveShadow = true;
        root.add(mesh);
        mesh.updateMatrixWorld(true);
        return mesh;
    }

    // Meet both door sills and the long barn's open feed side on grade.
    const top = red.max.y + .05, yard = -.08, run = rear - mid;
    const positions = [];
    function quad(a,b,c,d) { positions.push(...a,...b,...c, ...c,...d,...a); }
    // Mitre the slopes where two sills meet. Each triangle has one owner,
    // including the short return to the narrower long barn on the east.
    quad([brick.min.x,yard,mid],[brick.min.x,top,rear],[west,top,rear],[west-run,yard,mid]);
    quad([east+run,yard,mid],[east,top,rear],[brick.max.x,top,rear],[brick.max.x,yard,mid]);
    quad([left,top,end],[left,yard,mid],[west-run,yard,mid],[west,top,end]);
    positions.push(west,top,end, west-run,yard,mid, west,top,rear);
    quad([left-run,yard,long.min.z],[left-run,yard,mid],[left,top,end],[left,top,long.min.z]);
    positions.push(left-run,yard,mid, left,yard,mid, left,top,end);
    quad([east,top,end],[east,top,rear],[east+run,yard,mid],[east+run,yard,end-run]);
    quad([right,yard,end-run],[right,top,end],[east,top,end],[east+run,yard,end-run]);
    // The survey has two paving edges meeting at the former EVA corner.
    // In this variant take the concrete under the fence up to the field
    // boundary, clipping the wedge exactly to the new feed-side slope.
    const tip = [-8.667,-29.591], fence = [-14.942035,-30.875467], court = [-20.576,-29.171];
    const edge = (x, [ex,ez]) => [x,yard,tip[1] + (ez-tip[1])*(x-tip[0])/(ex-tip[0])];
    const a = edge(fence[0],fence), b = edge(fence[0],court);
    const c = edge(left-run,court), d = edge(left-run,fence);
    quad(a,b,c,d);
    // Sub-pixel coverage at a T junction can expose the grass below. Tuck
    // short lips under the adjoining panels without coplanar overlap.
    const tuck = ([x,y,z],dz) => [x,y-.002,z+dz];
    quad(b,tuck(b,.01),tuck(c,.01),c);
    quad(tuck(a,-.01),a,d,tuck(d,-.01));

    // Close the two exposed edges of the slab beside the outer corners.
    for (const x of [brick.min.x,brick.max.x]) {
        positions.push(x,yard,mid, x,top,rear, x,yard,rear);
    }
    const concrete = new T.BufferGeometry();
    concrete.setAttribute('position', new T.Float32BufferAttribute(positions,3));
    concrete.computeVertexNormals();
    const apron = attach('Praktijkstal / apron foundation', concrete, material);

    // Rebuild both ends of the passage as one railing. Its corner posts sit
    // directly on the returns and the feed aisles stay clear through the doors.
    const bars = [];
    function bar(x0,z0,x1,z1,y0,y1) {
        bars.push(new T.BoxGeometry(Math.max(.05,Math.abs(x1-x0)), y1-y0, Math.max(.05,Math.abs(z1-z0)))
            .translate((x0+x1)/2, (y0+y1)/2, (z0+z1)/2));
    }
    const post = (x,z) => bar(x,z,x,z,top,1.33);
    const wall = 2*rear - brick.min.z;
    const cattle = bounds('Long / junction cattle gates');
    for (const [x, corner, stop] of [[west,left,cattle.min.x],[east,right,cattle.max.x]]) {
        post(x,end);
        post(x,brick.min.z-.025);
        for (const y of [.44,.86,1.28]) {
            bar(x,end,x,brick.min.z,y,y+.045);
            bar(x === west ? corner : x,end,stop,end,y,y+.045);
        }
    }
    // Return the inside pen rails to the masonry and meet each feed barrier.
    const cross = bounds('Red / central cross gates');
    const central = bounds('Red / central feed barriers'), side = bounds('Red / side feed barriers');
    for (const [x,z] of [[cross.min.x+.032,central.min.z],[cross.max.x-.032,central.min.z],
        [bounds('Red / left pen gates').max.x-.032,side.min.z],[bounds('Red / right pen gates').min.x+.032,side.min.z]]) {
        post(x,wall+.025);
        // Cap all three rail ends against the feed headlock's top tube.
        bar(x,z-.025,x,z-.025,top,1.41);
        for (const y of [.44,.86,1.28]) bar(x,wall,x,z,y,y+.045);
    }
    const rail = attach('Praktijkstal / junction rails',BufferGeometryUtils.mergeBufferGeometries(bars),parts.get('Red / central cross gates').material);
    rail.castShadow = true;
    return {outer, apron, rail};
}
