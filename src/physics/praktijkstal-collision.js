// The praktijkstal's walls, gates and barriers as triangle-mesh colliders in the
// physics world (physics-world.js), straight from its model.

/** Parts of the barn that never stop anyone: overhead structure, floors, and curtains. */
export function praktijkstalPartCollides(mesh) {
    if (mesh.userData.runtimeDoorReplaced) return false;
    // Ventilation fabric is a visual layer across bays; structural walls and gates own collision.
    if (mesh.userData.recovered_from && /curtain/i.test(mesh.userData.source_object || '')) return false;
    const name = mesh.userData.assembly || mesh.name;
    return !/roof|foundation|walkways|slat lips|purlins|truss|lattice|ridge|gutters|bargeboards|membrane/.test(name);
}

/** Adds the barn under `root` (world matrices current) with `tag`. */
export function addPraktijkstalCollision(physics, root, tag = 'praktijkstal') {
    // Triangles between 0.15 m (kerbs and slats pass under) and 4 m (nothing higher matters).
    physics.meshes(root, tag, { low: 0.15, high: 4, skip: mesh => !praktijkstalPartCollides(mesh) });
}
