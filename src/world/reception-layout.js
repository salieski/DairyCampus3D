export const RECEPTION = Object.freeze({
    publicRight: 7.7, lobbyEnd: 8.3, officeEnd: 10.65, officeRight: 7.7,
    ceiling: 5.25, officeDoor: 6.8,
    notch: Object.freeze({ u0: 3.75, u1: 6.95, end: 2.1, height: 2.75 }),
    exteriorDoorV: 4.35,
    slideDoorV: 6.95,
    coat: Object.freeze({ u: 3.69, v: 1.1, angle: -Math.PI / 2 }),
    coffee: Object.freeze({ u: 7.31, v: 3.92, angle: -Math.PI / 2, width: 1.55 }),
    cabinet: Object.freeze({ u: 7.31, v: 2.7, angle: -Math.PI / 2, width: .8 }),
    bin: Object.freeze({ u: 7.22, v: 5.45 }),
    bench: Object.freeze({ u: 1.55, v: 7.05, angle: Math.PI / 4 }),
    staffWall: .25, staffV: 2.3, staffFacing: 1,
});

export const RECEPTION_REFERENCES = Object.freeze({
    topology: 'Screenshot 2026-09-21 at 09.54.08.png',
    reception: ['IMG_1680.jpeg', 'IMG_1683.jpeg', 'IMG_1684.jpeg', 'Screenshot 2026-09-20 at 21.07.12.png', 'Screenshot 2026-09-20 at 21.07.16.png'],
    notchCoatAndTV: ['IMG_1684.jpeg', 'Screenshot 2026-09-20 at 21.38.43.png'],
    entranceReturn: ['IMG_1858.HEIC', 'IMG_1859.HEIC', 'IMG_1860.HEIC'],
    leftExteriorDoor: ['IMG_1671.jpeg', 'Screenshot 2026-09-20 at 21.39.49.png'],
    rightSlidingDoor: ['IMG_1683.jpeg', 'IMG_1684.jpeg'],
    shellOnly: ['B120358-81-R10.pdf', 'B120358-81-R11.pdf', 'IMG_1650.jpeg', 'IMG_1652.jpeg', 'Screenshot 2026-09-20 at 21.07.03.png'],
});

/** The reception's closed rooms, [u0, v0, u1, v1] in its own frame (staff side, office, the notch). */
export function receptionClosedRects(width, depth) {
    const lo = .2, uMax = width - .2, vMax = depth - .2;
    return [
        [RECEPTION.publicRight - .2, lo, uMax, vMax],
        [lo, RECEPTION.officeEnd - .2, uMax, vMax],
        [RECEPTION.notch.u1, lo, uMax, RECEPTION.notch.end],
        [lo, RECEPTION.lobbyEnd - .2, RECEPTION.officeRight + .2, vMax]
    ];
}

/** Whether (u, v) lies in one of the closed rooms. */
export function receptionAreaClosed(u, v, width, depth) {
    return receptionClosedRects(width, depth).some(([u0, v0, u1, v1]) => u > u0 && u < u1 && v > v0 && v < v1);
}
