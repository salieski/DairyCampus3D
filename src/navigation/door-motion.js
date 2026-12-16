export function doorLeafPoses(d, progress) {
    const w = d.width;
    const h = d.height;

    if (d.motion === 'lift') {
        const count = d.sections || Math.ceil(h / .55);
        const size = h / count;
        const radius = Math.min(.35, size / 2);
        return Array.from({ length: count }, (_, i) => {
            const travel = (i + .5) * size + progress * (h + .45);
            const bend = Math.max(0, travel - (h - radius));
            const angle = Math.min(Math.PI / 2, bend / radius);
            const beyond = Math.max(0, bend - radius * Math.PI / 2);
            return {
                x: 0, y: Math.min(travel, h - radius) + radius * Math.sin(angle),
                z: -radius * (1 - Math.cos(angle)) - beyond,
                rx: angle, ry: 0, w: w - .04, h: d.family ? size : size - .015
            };
        });
    }

    if (d.motion === 'hinged') {
        const count = d.doubleLeaf || w > 1.8 ? 2 : 1;
        const leaf = w / count;
        return Array.from({ length: count }, (_, i) => {
            const side = count === 1 && d.hingeSide === 1 ? 1 : i === 0 ? -1 : 1;
            const angle = -side * progress * Math.PI / 2 * (d.swing || 1);
            const pivot = side * w / 2;
            const offset = -side * leaf / 2;
            return {
                x: pivot + offset * Math.cos(angle), y: h / 2,
                z: -offset * Math.sin(angle), rx: 0, ry: angle, w: leaf - .025, h
            };
        });
    }

    if (d.singleLeaf) return [{ x: (d.slideDirection || 1) * progress * (w + .10), y: h / 2, z: d.slideOffset ?? .02, rx: 0, ry: 0, w: w - .025, h }];

    return [-1, 1].map(side => ({
        x: side * (w / 4 + progress * (w / 2 + .10)),
        y: h / 2, z: .02, rx: 0, ry: 0, w: w / 2 - .025, h
    }));
}

export function leafBlocks(pose, x, z, feetY) {
    const verticalHalf = Math.cos(pose.rx) * pose.h / 2 + Math.sin(pose.rx) * .06;
    if (feetY + 1.7 < pose.y - verticalHalf || feetY > pose.y + verticalHalf) return false;

    const dx = x - pose.x;
    const dz = z - pose.z;
    const c = Math.cos(pose.ry);
    const s = Math.sin(pose.ry);
    const localX = dx * c - dz * s;
    const localZ = dx * s + dz * c;
    const depth = Math.sin(pose.rx) * pose.h / 2 + Math.cos(pose.rx) * .06;
    return Math.abs(localX) < pose.w / 2 + .24 && Math.abs(localZ) < depth + .24;
}

export function updateAutomaticDoor(d, dt, positions) {
    const present = positions.some(p => {
        const dx = p.x - d.center[0], dz = p.z - d.center[1];
        const along = dx * d.tangent[0] + dz * d.tangent[1];
        const across = dx * d.normal[0] + dz * d.normal[1];
        return Math.abs(along) < d.width / 2 + .5 && Math.abs(across) < 3
            && Math.abs((p.y || 0) - (d.elevation || 0)) < 1.6;
    });
    d.presenceHold = present ? 1.2 : Math.max(0, (d.presenceHold || 0) - dt);
    d.target = d.presenceHold > 0 ? 1 : 0;
}
