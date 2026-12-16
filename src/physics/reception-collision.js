// The courtyard picture window is exported with the furniture, the front
// glazing with the door frames. Moving door leaves are separate scene nodes.
const RECEPTION = /^Receptie_(Walls|BrickCourses|EastFacade|Interior_Furnishing)$|^Campus_DoorFrames$/;
const HALL = /^Campus_(Building_Main|Glass_Ontvangst_Ramen|Walls_Wood_Ontvangst_(Oostgevel|Raamkozijnen|Lamellen))$/;

export function addReceptionCollision(physics, buildings) {
    // Fill the service opening between the connector jambs, including the
    // clearance formerly left around the lift door.
    physics.box({ x: -5.45, z: 36.7, halfWidth: .075, halfDepth: 1.25, bottom: -.45, top: 3.2 }, 'shell:service-court');
    for (const child of buildings.children) {
        if (!child.visible || !(child.name === 'Reception exterior' || RECEPTION.test(child.name) || HALL.test(child.name))) continue;
        // Keep individual faces so the projecting bays and recessed doorways
        // follow the model even on the angled brick elevation.
        physics.meshes(child, 'shell:' + child.name, { low: .26, high: 1.67 });
    }
}
