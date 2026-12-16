import { THREE as T } from '../lib/three.js';

// Rounded shoulders, a shaded narrow base and a clipped crown. Sweep this section
// along the lawn side of each paving edge, leaving the gate between runs open.
const SECTION = [[-.69,0],[-.96,.29],[-1,.68],[-.83,.9],[-.4,.98],[.14,1],[.69,.94],[.96,.77],[1,.34],[.72,0]];
const RADIUS = .27;
const SETBACK = RADIUS + .025;

export function hedgeGeometry(runs) {
    const positions = [], colors = [], indices = [];
    const n = SECTION.length;
    for (const [x,z,endX,endZ] of runs) {
        const length = Math.hypot(endX-x,endZ-z);
        const dx = (endX-x)/length, dz = (endZ-z)/length;
        const steps = Math.ceil(length/.19);
        const first = positions.length/3;
        for (let i=0; i<=steps; i++) {
            const s = i*length/steps;
            const tip = Math.max(0, 1-Math.min(s,length-s)/.33);
            const tuft = .5*Math.sin(5.8*s) + .3*Math.sin(8.7*s) + .2*Math.sin(17*s);
            const height = .76 + .056*tuft - .087*tip;
            const ring = first + i*n;
            for (let j=0; j<n; j++) {
                const [side,t] = SECTION[j];
                const leaf = Math.sin(i*42.3 + j*25.7 + Math.sin(i*j)*11);
                const r = side*RADIUS*(.95+.035*leaf+.015*tuft-.32*tip);
                positions.push(x+s*dx-r*dz, -.16+t*(height+.022*leaf), z+s*dz+r*dx);
                const light = .58+.58*t+.15*leaf+.11*tuft;
                colors.push(light*(.9+.2*t),light,light*.87);
                if (i<steps) {
                    const a=ring+j, b=ring+(j+1)%n;
                    indices.push(a,b,a+n, b,b+n,a+n);
                }
            }
        }
        // Face each end outward, opposite the winding of its shared side edges.
        const last = first + steps*n;
        for (let j=1; j<n-1; j++)
            indices.push(first,first+j+1,first+j, last,last+j,last+j+1);
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
}

function replace(mesh, runs) {
    // Preserve the imported node, so generated collision uses the same profile.
    mesh.geometry.dispose();
    mesh.geometry = hedgeGeometry(runs).applyMatrix4(mesh.matrixWorld.clone().invert());
    mesh.material.vertexColors = true;
}

export function bindCampusHedges(buildings) {
    const lane = buildings.children.find(o => /^grasswall\.?001$/.test(o.name));
    const corner = buildings.children.find(o => /^grasswall\.?002$/.test(o.name));
    // Surveyed edge of Campus_Floors_Paving.002, ending at the reception gate.
    const x = -44.559;
    if (lane?.isMesh) {
        const slope = (42.622-26.391)/(x+126.765);
        const offset = SETBACK*Math.hypot(1,slope);
        replace(lane, [[-126.765,26.391+offset,x-.06,42.622+offset-.06*slope]]);
    }
    // The pond-side lawn is continuous. The old L also generated a
    // collision barrier across both the lawn and the end of the footpath.
    if (corner) buildings.remove(corner);
}
