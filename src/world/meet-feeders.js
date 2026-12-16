// The clear run between the steel fence and the glazed partition is 4.65 m.
// Keep the four supplier bins full size and shorten only the spacing.
export const FEEDER_Z = [-95.49, -96.64, -97.79, -98.94];

export function fitMeetFeeders(buildings) {
    FEEDER_Z.forEach((z,i) => {
        const bin = buildings.getObjectByName('Campus_Interior_Stal_Meet_RIC_' + i);
        if (bin) bin.position.z = z;
    });
    for (const part of ['Control','FeedPipe']) {
        const mesh = buildings.getObjectByName('Campus_Interior_Stal_Meet_Photo' + part);
        if (!mesh) continue;
        const p = mesh.geometry.attributes.position;
        for (let i=0;i<p.count;i++) {
            const z = p.getZ(i);
            const station = Math.round((-95.6-z)/1.35);
            // The common pipe ends just inside the partition.
            p.setZ(i,Math.max(-99.51,FEEDER_Z[station] + (z+95.6+station*1.35)));
        }
        p.needsUpdate = true;
        mesh.geometry.computeBoundingSphere();
        mesh.geometry.computeBoundingBox();
    }
}
