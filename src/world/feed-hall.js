// Fixed coordinates of the Voedingstal shell, in campus metres. The west
// personnel jamb is at -72.98. Keep its swing and the vehicle bay clear.
export const kitchenPen = {
    wall: -113.278,
    aisle: -110.778,
    near: -70.33,
    far: -72.73,
    opening: 1.05
};

export function fitKitchenPen(buildings, solid, metal) {
    const { wall, aisle, near, far, opening } = kitchenPen;
    // The exported post retained its buried bottom face and overhead
    // truss but lost its shaft. Match the next upright in the 6 m bay.
    const post = { x: -113.0276, z: -81.6302, side: 0.16, top: 4.08 };
    const slab = 0.072;
    metal.push([post.x, (post.top + slab) / 2, post.z, post.side, post.top - slab, post.side]);
    solid('KitchenUpright', post.x, post.z, post.side, post.side, post.top);
    const end = far + opening;
    const x = (aisle + wall) / 2;
    for (const z of [near, far]) solid('KitchenEnd', x, z, aisle - wall + 0.07, 0.07, 1.23);
    solid('KitchenRail', aisle, (end + near) / 2, 0.07, near - end + 0.07, 1.23);
    for (const z of [end, far, near]) {
        metal.push([aisle, 0.65, z, 0.105, 1.3, 0.105], [aisle, 0.102, z, 0.18, 0.07, 0.18]);
        solid('KitchenPost', aisle, z, 0.11, 0.11, 1.3);
    }
    const mesh = buildings.getObjectByName('Campus_Interior_Stal_Voeding');
    if (!mesh) return;
    const p = mesh.geometry.attributes.position;
    // Keep both end panels rigid. Shorten the connecting rail independently
    // so the person-sized break is retained. The adjoining column is 4 m tall.
    for (let i = 0; i < p.count; i++) {
        const z = p.getZ(i),
            x = p.getX(i);
        if (x < wall - 0.07 || x > aisle + 0.07 || z < -77.8 || z > -71.56 || p.getY(i) > 1.24) continue;
        if (Math.abs(x + 113.028) < 0.09 && Math.abs(z + 75.63) < 0.09) continue;
        const dz = z + 71.6302;
        const target = dz < -6 ? far + dz + 6.1 : dz > -0.07 ? near + dz : near + (dz * (near - end)) / 4.7;
        p.setZ(i, target);
        // Seat the bedding above the raised .072 m hall surface.
        if (Math.abs(p.getY(i) - 0.08) < 0.001) p.setY(i, 0.115);
    }
    p.needsUpdate = true;
    mesh.geometry.computeBoundingBox();
    mesh.geometry.computeBoundingSphere();
}

// Two diagonally cut slab edges stopped up to 228 mm short of the inside
// of the north wall. Extend the original triangles into the wall thickness.
export function fitFeedFloor(geometry) {
    const p = geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
        const x = p.getX(i),
            z = p.getZ(i);
        if (x >= -113.62 && x <= -73 && z >= -23.76 && z <= -23.73) p.setZ(i, -23.48);
    }
    p.needsUpdate = true;
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
}
