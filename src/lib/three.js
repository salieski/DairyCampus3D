import * as THREE_NS from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { GLTFLoader as ThreeGLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { computeBoundsTree, disposeBoundsTree, acceleratedRaycast } from 'three-mesh-bvh';

// Rays are cast at big merged meshes every frame (ground height, camera collision,
// clicks). A mesh of a few hundred triangles or more gets a bounds tree the first time
// a ray reaches it (prepareRaycasts does it ahead for what a level loads), after which
// a ray costs microseconds instead of a walk over every triangle. Skinned and morphed
// meshes keep three's own raycast; their vertices move.
const BVH_MIN_TRIANGLES = 256;
THREE_NS.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE_NS.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;
const plainRaycast = THREE_NS.Mesh.prototype.raycast;

function ensureBoundsTree(mesh) {
    const g = mesh.geometry;
    if (!g || g.boundsTree || g.userData.noBoundsTree) return;
    const triangles = (g.index ? g.index.count : g.attributes.position?.count || 0) / 3;
    if (mesh.isSkinnedMesh || g.morphAttributes?.position?.length || triangles < BVH_MIN_TRIANGLES) g.userData.noBoundsTree = true;
    else g.computeBoundsTree();
}

const sphere = new THREE_NS.Sphere();
THREE_NS.Mesh.prototype.raycast = function (raycaster, intersects) {
    ensureBoundsTree(this);
    const g = this.geometry;
    if (!g.boundsTree) return plainRaycast.call(this, raycaster, intersects);
    // The cheap reject three's own raycast starts with: most meshes a ray is tested
    // against are nowhere near it, and the tree needs the inverse matrix first.
    if (g.boundingSphere === null) g.computeBoundingSphere();
    sphere.copy(g.boundingSphere).applyMatrix4(this.matrixWorld);
    if (!raycaster.ray.intersectsSphere(sphere)) return;
    return acceleratedRaycast.call(this, raycaster, intersects);
};

/** Builds the bounds trees of `meshes` now (while loading) rather than on their first ray. */
export function prepareRaycasts(meshes) {
    for (const mesh of meshes) if (mesh.isMesh && mesh.raycast === THREE_NS.Mesh.prototype.raycast) ensureBoundsTree(mesh);
}

// Production campus copies use EXT_meshopt_compression. The same loader
// accepts uncompressed Blender exports during development.
class GLTFLoader extends ThreeGLTFLoader {
    constructor(manager) {
        super(manager);
        this.setMeshoptDecoder(MeshoptDecoder);
    }
}

export const THREE = { ...THREE_NS, OrbitControls, GLTFLoader };

// Hosted under a sub-path (/dcdt/, see deploy/build.sh): the game asks for its
// models as '/name.glb' or 'name.glb', so every loader's URL gets the base in front.
const BASE = (import.meta.env?.BASE_URL ?? '/');
if (BASE !== '/') {
    THREE_NS.DefaultLoadingManager.setURLModifier(url =>
        /^([a-z][a-z0-9+.-]*:|\/\/|\.)/i.test(url) || url.startsWith(BASE) ? url : BASE + url.replace(/^\//, ''));
}
