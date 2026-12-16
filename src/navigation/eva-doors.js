// Measured openings in the authored EVA service rooms, in game metres:
// id, centre x, z, width, normal, and how deep the walkable passage reaches either
// side. Side openings must span the full 0.99 m navigation cutout plus clearance.
// (the cross doors sit 1.15 m behind the face of the barn's rear wall strip).
export const EVA_INTERNAL_DOORS = [
    ['west-1', -15.67, -127.8015, 4.853, 1, 0],
    ['west-2', -15.67, -122.8015, 4.853, 1, 0],
    ['west-3', -15.67, -117.8015, 4.853, 1, 0],
    ['west-4', -15.67, -113.7015, 3.053, 1, 0],
    ['east-1', 15.33, -122.7985, 4.853, -1, 0],
    ['east-2', 15.33, -117.7985, 4.853, -1, 0],
    ['cross-west', -19.6435, -110.81, 4.553, 0, 1, 1.3],
    ['cross-east', 19.6015, -110.81, 4.453, 0, 1, 1.3],
].map(([id,x,z,width,nx,nz,depth=1.45]) => ({
    id: 'eva-internal-'+id, barn:'research', name:'EVA · werkruimte '+id,
    center:[x,z], normal:[-nx,-nz], tangent:[-nz,nx], width,height:4.02,
    motion:'lift',style:'glazed',family:'vehicle',sections:7,solidSections:2,glassColumns:4,passageDepth:depth
}));
export function addEvaDoors(nav) {
    const passages=EVA_INTERNAL_DOORS.map(d=>{
        const [x,z]=d.center,[nx,nz]=d.normal,[tx,tz]=d.tangent;
        const outer=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>[x+tx*a*(d.width/2-.27)+nx*b*d.passageDepth,z+tz*a*(d.width/2-.27)+nz*b*d.passageDepth]);
        return {outer,holes:[],bounds:[Math.min(...outer.map(p=>p[0])),Math.min(...outer.map(p=>p[1])),Math.max(...outer.map(p=>p[0])),Math.max(...outer.map(p=>p[1]))]};
    });
    return {...nav,doors:[...nav.doors,...EVA_INTERNAL_DOORS],walkable:[...nav.walkable,...passages]};
}
