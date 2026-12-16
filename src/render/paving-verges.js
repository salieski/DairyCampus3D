import { drawGravel } from './barn-roads.js';
import { THREE as T } from '../lib/three.js';

export const pavingMask = { value: null };
export const pavingTransform = { value: new T.Vector4() };

// Rasterize the combined paving footprint once. Filling all triangles in one
// path leaves a continuous edge around adjoining sections of road and apron.
export function bakePavingVerge(root) {
    const meshes = [], bounds = new T.Box3();
    root.updateWorldMatrix(true, true);
    root.traverse(mesh => {
        if (!mesh.isMesh || !/^(Campus_Floors_Paving|Site_Cover_(Apron|LagoonYard))/.test(mesh.name)) return;
        meshes.push(mesh);
        bounds.expandByObject(mesh);
    });
    if (!meshes.length) return;
    const size = 1024;
    const extent = Math.max(bounds.max.x - bounds.min.x, bounds.max.z - bounds.min.z) + 8;
    const scale = size / extent, x0 = bounds.min.x - 4, z0 = bounds.min.z - 4;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, size, size);
    // Red covers all hardstanding. Green isolates reception brick so its
    // neighbours can pick up the same wear even on a continuous paved area.
    const all = new Path2D(), brick = new Path2D();
    const points = [new T.Vector3(), new T.Vector3(), new T.Vector3()];
    for (const mesh of meshes) {
        const path = mesh.name === 'Campus_Floors_PavingReceptie' ? brick : all;
        const {index, attributes: {position}} = mesh.geometry;
        for (let i = 0; i < (index?.count ?? position.count); i += 3) {
            for (let j = 0; j < 3; j++)
                points[j].fromBufferAttribute(position, index ? index.getX(i+j) : i+j).applyMatrix4(mesh.matrixWorld);
            const [a,b,c] = points;
            const forward = (b.x-a.x)*(c.z-a.z) > (c.x-a.x)*(b.z-a.z);
            const second = forward ? b : c, third = forward ? c : b;
            path.moveTo((a.x-x0)*scale, (a.z-z0)*scale);
            path.lineTo((second.x-x0)*scale, (second.z-z0)*scale);
            path.lineTo((third.x-x0)*scale, (third.z-z0)*scale);
            path.closePath();
        }
    }
    all.addPath(brick);
    ctx.fillStyle = '#f00';
    ctx.fill(all);
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = '#0f0';
    ctx.fill(brick);
    drawGravel(ctx,x0,z0,scale);
    const softened = document.createElement('canvas');
    softened.width = softened.height = size;
    const paint = softened.getContext('2d');
    paint.fillStyle = '#000';
    paint.fillRect(0, 0, size, size);
    paint.filter = 'blur(' + Math.max(.7, scale * .76) + 'px)';
    paint.drawImage(canvas, 0, 0);
    const texture = new T.CanvasTexture(softened);
    texture.flipY = false;
    pavingTransform.value.set(x0,z0,1/extent,0);
    pavingMask.value?.dispose();
    pavingMask.value = texture;
}

// Sample once while instancing the reeds. The CPU copy can be collected after planting.
export function pavingAtReedRoots() {
    const canvas = pavingMask.value?.image;
    if (!canvas) return () => 0;
    const size = canvas.width;
    const pixels = canvas.getContext('2d').getImageData(0, 0, size, size).data;
    const {x, y, z: scale} = pavingTransform.value;
    return (worldX, worldZ) => {
        const u = Math.floor((worldX-x)*scale*size), v = Math.floor((worldZ-y)*scale*size);
        if (u < 0 || u >= size || v < 0 || v >= size) return 0;
        return pixels[(v*size+u)*4]/255;
    };
}

// The south bank of the fenced pond crossing followed an older, shallower
// survey line. Tie its boundary vertices to the current concrete edge before
// building the terrain sampler and planting grass.
export function fitPondVerge(lawn, kerb) {
    if (!lawn?.isMesh) return;
    lawn.updateWorldMatrix(true,false);
    const inverse = lawn.matrixWorld.clone().invert();
    const geometry = lawn.geometry, positions = geometry.attributes.position;
    const point = new T.Vector3();
    const start = -68.097, end = -20.939;
    for (let i=0; i<positions.count; i++) {
        point.fromBufferAttribute(positions,i).applyMatrix4(lawn.matrixWorld);
        const dx = point.x-start;
        if (dx < -.002 || point.x > end+.002) continue;
        const oldEdge = -25.108 - dx*.129/(end-start);
        if (Math.abs(point.z-oldEdge) > .003) continue;
        point.z = -25.108 - dx*.344/(-8.579-start) - .005;
        point.y = -.084;
        point.applyMatrix4(inverse);
        positions.setXYZ(i,point.x,point.y,point.z);
    }
    positions.needsUpdate = true;
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();

    // The exported vertical skirt protrudes 5–10 mm above the slab here.
    // Recess its two top corners to avoid a bright dotted line in motion.
    if (!kerb?.isMesh) return;
    kerb.updateWorldMatrix(true,false);
    inverse.copy(kerb.matrixWorld).invert();
    const rim = kerb.geometry.attributes.position;
    for (let i=0; i<rim.count; i++) {
        point.fromBufferAttribute(rim,i).applyMatrix4(kerb.matrixWorld);
        if (point.y < -.08 || (Math.hypot(point.x-start,point.z+25.108)>.003 &&
            Math.hypot(point.x+8.579,point.z+25.452)>.003)) continue;
        point.y = -.085;
        point.applyMatrix4(inverse);
        rim.setXYZ(i,point.x,point.y,point.z);
    }
    rim.needsUpdate = true;
}

// Round off the grass corners at the tractor turns. Include these triangles
// in the paving mask so the dirt and grass follow the new curved edge.
export function fitMeadowTurns(terrain, material) {
    const vertices = [], indices = [];
    for (const [x,z,dx,dz,r] of [
        [-135.55,-55.4,-1,-1,4.2],[-135.64,-103.18,-1,1,3.8],
        [-123.92,-103.18,-1,-1,3.4],[-124.03,-128.17,-1,1,3.9]
    ]) {
        const point = a => [x+dx*r*(1-Math.cos(a)), -.079, z+dz*r*(1-Math.sin(a))];
        const first=vertices.length/3;
        vertices.push(x,-.079,z,...point(0));
        for (let i=1;i<=14;i++) {
            vertices.push(...point(i*Math.PI/28));
            const j=first+i;
            if (dx*dz>0) indices.push(first,j,j+1);
            else indices.push(first,j+1,j);
        }
    }
    // Tie the white silo feet into the service road, stopping exactly at
    // its sloping eastern seam. The three exposed sides return into the turf.
    const edgeX = z => -29.368 + (z+143.379)*.913/54.932;
    const apron = [[edgeX(-112),-112],[-22.3,-112],[-22.3,-100.5],[edgeX(-100.5),-100.5]];
    const base=vertices.length/3;
    for (const [x,z] of apron) vertices.push(x,-.08,z);
    indices.push(base,base+2,base+1,base,base+3,base+2);
    for (let i=0;i<3;i++) {
        const a=apron[i], b=apron[i+1], j=vertices.length/3;
        for (const [x,z] of [a,b]) vertices.push(x,-.08,z,x,-.36,z);
        indices.push(j,j+2,j+1,j+1,j+2,j+3);
    }
    const geometry = new T.BufferGeometry();
    geometry.setIndex(indices);
    geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
    geometry.computeVertexNormals();
    const turns = new T.Mesh(geometry,material);
    turns.name = 'Campus_Floors_Paving_MeadowTurns';
    turns.receiveShadow = true;
    terrain.add(turns);
    return turns;
}
