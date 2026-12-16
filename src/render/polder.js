import { THREE as T } from '../lib/three.js';
import { landscapeMaterial } from './landscape-materials.js';

// The site export ends about a metre above the backdrop. Give the polder
// a graded shoulder under the outer fields. Keep its surface below every
// triangle it meets, including the water, without moving playable geometry.
export function polderGround(surfaces) {
    const pitch = 3, n = 211, half = (n-1)/2;
    const heights = new Float32Array(n*n).fill(Infinity);
    const v = new T.Vector3();
    const cell = u => u/pitch + half;
    for (const mesh of surfaces) {
        mesh.updateWorldMatrix(true,false);
        const {index, attributes:{position}} = mesh.geometry;
        for (let i=0; i<(index?.count ?? position.count); i+=3) {
            let x0=n, z0=n, x1=0, z1=0, y=Infinity;
            for (let k=i; k<i+3; k++) {
                v.fromBufferAttribute(position,index ? index.getX(k) : k).applyMatrix4(mesh.matrixWorld);
                x0=Math.min(x0,cell(v.x)); z0=Math.min(z0,cell(v.z));
                x1=Math.max(x1,cell(v.x)); z1=Math.max(z1,cell(v.z));
                y=Math.min(y,v.y);
            }
            // Conservative coverage keeps thin winding ditches clear as well.
            for(let z=Math.max(0,Math.floor(z0));z<=Math.min(n-1,Math.ceil(z1));z++)
                for(let x=Math.max(0,Math.floor(x0));x<=Math.min(n-1,Math.ceil(x1));x++)
                    heights[z*n+x]=Math.min(heights[z*n+x],y-.035);
        }
    }

    // Let the first strip meet the lawn without a visible step. Descend
    // gently over the next 30 metres, keeping the channel banks intact.
    const empty = heights.map(h=>Number(!isFinite(h)));
    for(let pass=0;pass<12;pass++) {
        const previous=heights.slice();
        for(let i=n+1;i<heights.length-n-1;i++) {
            const h=Math.min(previous[i-1],previous[i+1],previous[i+n],previous[i-n]);
            if (empty[i] && !isFinite(previous[i])) heights[i]=h-(pass===0 ? 0 : .12);
            else heights[i]=Math.min(previous[i],h+.27);
        }
    }
    const positions=[], indices=[];
    // Collapse neighbouring flat cells into strips. Only the shoulder needs
    // individual samples. The last ring is beyond the camera's far plane.
    const vertex = new Int32Array(n*n).fill(-1);
    const coord = i => (i-half)*(i===0||i===n-1 ? 18 : pitch);
    for(let k=0;k<heights.length;k++)
        if (!isFinite(heights[k]) || heights[k]<-1.028) heights[k]=-1.028;
    function id(k) {
        if(vertex[k]===-1) {
            vertex[k]=positions.length/3;
            positions.push(coord(k%n),heights[k],coord(Math.floor(k/n)));
        }
        return vertex[k];
    }
    for(let j=1;j<n;j++) for(let i=1;i<n;i++) {
        const start=j*n+i-1;
        let k=start+1;
        while(i<n-1 && heights[k]===heights[start] && heights[k-n]===heights[start-n]
                && heights[k+1]===heights[start] && heights[k+1-n]===heights[start-n]) {
            i++; k++;
        }
        indices.push(id(start-n),id(start),id(k),id(k),id(k-n),id(start-n));
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    g.setIndex(indices);
    g.computeVertexNormals();
    return g;
}

// The original backdrop baked two unrelated grids on top of each other.
// These parcels follow the measured north-south runs of the drainage ditches.
// Use one continuous finish on the graded edge, the meadow and its drains.
function polderMaterial() {
    const lawn=landscapeMaterial('lawn');
    const material=lawn.clone();
    material.name='Polder pasture';
    // Keep the backdrop behind the campus when the camera is high above it.
    material.polygonOffset=true;
    material.polygonOffsetUnits=3;
    material.extensions={derivatives:true};
    material.customProgramCacheKey=()=> 'campus-polder-v1';
    material.onBeforeCompile=shader=>{
        lawn.onBeforeCompile(shader);
        shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`
            vec2 field = (sp + vec2(47.3,63.54))/vec2(92.,272.);
            vec2 id = floor(field);
            vec2 boundary = abs(fract(field)-.5);
            vec2 edge = (.5-boundary)*vec2(92.,272.);
            float width = max(.08,.5*fwidth(sp.x));
            float ditch = edge.x + (medium-.5)*.49;
            float seed = surfaceHash(id+5.);
            float distant = smoothstep(.44,1.02,-vSurfaceWorld.y);
            // The graded backdrop is exposed between the measured parcels.
            // End its synthetic ditches at the real southwest watercourse.
            float meadow = max(max(-235.-sp.x,sp.x+54.),max(28.-sp.y,sp.y-152.));
            distant *= smoothstep(0.,6.,meadow);
            // The ditch passes around the southern farmstead.
            float bend = 1.-smoothstep(27.,52.,abs(sp.y-429.));
            ditch = mix(ditch,abs(sp.x + 139.3 + 32.*bend),1.-smoothstep(38.,43.,abs(sp.x+139.3)));
            // Join the long drains along the ends of the cultivated parcels.
            float crossDrain = edge.y + (broad-.5)*.8;
            ditch = min(ditch,crossDrain);
            float stripe = sin(sp.x*.69+seed*3.+.24*broad);
            float filterRows = 1.-smoothstep(.7,4.,width);
            float veil = smoothstep(0.,6.,min(ditch,edge.y)+1.4*medium);
            vec3 crop = mix(vec3(.85,.89,.81),vec3(1.43,1.24,.92),seed);
            crop *= .91+.18*surfaceNoise(sp*.018)+.061*stripe*filterRows;
            vec3 pasture = diffuseColor.rgb*mix(vec3(.77,.85,.66),crop,veil);
            float bank = 1.-smoothstep(1.65-width,3.8+width,ditch);
            pasture = mix(pasture,vec3(.089,.134,.043)*(.82+.41*broad),bank);
            float drain = 1.-smoothstep(1.25-width,1.25+width,ditch);
            pasture = mix(pasture,vec3(.033,.073,.082)*(.91+.3*medium),drain*filterRows);
            diffuseColor.rgb = mix(diffuseColor.rgb,pasture,distant);
            #include <color_fragment>`);
    };
    return material;
}

// The distant farmhouses were single-colour blocks. Their gables are in
// the export, so shade the roof facets and brick separately.
function farmFinish(mesh) {
    const geometry=mesh.geometry.toNonIndexed();
    const p=geometry.attributes.position;
    const a=new T.Vector3(), b=new T.Vector3(), c=new T.Vector3();
    const roof=new T.Color('#47515b').convertSRGBToLinear();
    const wall=new T.Color('#986e51').convertSRGBToLinear();
    const colours=[];
    for (let i=0;i<p.count;i+=3) {
        a.fromBufferAttribute(p,i); b.fromBufferAttribute(p,i+1); c.fromBufferAttribute(p,i+2);
        const n=b.sub(a).cross(c.sub(a)).normalize();
        const color=Math.abs(n.y)>.25 ? roof : wall;
        for(let k=0;k<3;k++) colours.push(color.r,color.g,color.b);
    }
    geometry.setAttribute('color',new T.Float32BufferAttribute(colours,3));
    mesh.geometry=geometry;
    mesh.material=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
    mesh.material.userData.keepStandard=true;
}

// Short windbreaks along far field boundaries, with openings between farms.
function windbreaks(root) {
    const runs=[[-187,402,16],[-100,459,10],[110,651,15],[498,106,17],
        [393,-385,14],[-632,-319,13],[25,-529,9],[-723,-170,18],
        [-322,352,10],[-279,-486,20],[244,-474,12],[560,-161,15]];
    const count=runs.reduce((total,row)=>total+row[2],0);
    const trees=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),landscapeMaterial('canopy1'),count);
    trees.name='Polder windbreaks';
    const tree=new T.Object3D();
    let i=0;
    for(const [x,z,n] of runs) for(let j=0;j<n;j++){
        const h=3.1+1.6*Math.sin(i*3.79)+1.2*Math.sin(i*.65);
        tree.position.set(x+j*5.7, h*.68-1,z+Math.sin(i*3.2)*2);
        tree.scale.set(4.5+Math.sin(i),h,4.2);
        tree.rotation.y=i*1.76;
        tree.updateMatrix();
        trees.setMatrixAt(i++,tree.matrix);
    }
    trees.frustumCulled=false;
    trees.raycast=()=>{};
    root.add(trees);
}

// Establish the materials before the illustration pass caches references.
export function preparePolder(root) {
    root.traverse(mesh=>{
        if (!mesh.isMesh) return;
        if (mesh.name==='Polder_Farmsteads') farmFinish(mesh);
        if (mesh.name==='Polder_Polder_floor') mesh.material=polderMaterial();
        if (/^Site_Cover_Parcel/.test(mesh.name)) mesh.material=landscapeMaterial('lawn');
        if (/^Polder_Ditch_(banks|water)$/.test(mesh.name)) mesh.visible=false;
    });
}

export function blendPolder(campus,site) {
    const floor=campus.getObjectByName('Polder_Polder_floor');
    if(!floor?.isMesh) return;
    preparePolder(site);
    windbreaks(site);
    const surfaces = new Set();
    for(const root of [campus,site]) root.traverse(mesh=>{
        if (mesh.isMesh && /^(Campus_Interior_Stal_Melk_CentralBasin|Campus_Floors_(Grass|Waters|Paving)|Site_Cover_(Parcel|Ploughed|LagoonYard))/.test(mesh.name))
            surfaces.add(mesh);
    });
    floor.updateWorldMatrix(true,false);
    floor.geometry.dispose();
    floor.geometry=polderGround(surfaces).applyMatrix4(floor.matrixWorld.clone().invert());
}
