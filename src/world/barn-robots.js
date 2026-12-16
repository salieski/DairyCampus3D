import { THREE as T } from '../lib/three.js';
import { triomaticGeometry } from './triomatic-colours.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { SkeletonUtils } from 'three/examples/jsm/utils/SkeletonUtils.js';

const decoder = new DRACOLoader().setDecoderPath('/draco/');
const loader = new T.GLTFLoader().setDRACOLoader(decoder);
const cache = new Map();

export function loadBarnRobot(file) {
    if (!cache.has(file)) cache.set(file, loader.loadAsync('/' + file));
    return cache.get(file);
}

export async function robotInstance(file) {
    const asset = await loadBarnRobot(file);
    const model = SkeletonUtils.clone(asset.scene);
    model.updateMatrixWorld(true);

    const bounds = new T.Box3().setFromObject(model);
    const size = bounds.getSize(new T.Vector3());

    const root = new T.Group();
    root.name = file.replace('.glb', '');
    root.add(model);

    model.position.x -= (bounds.min.x + bounds.max.x) / 2;
    model.position.y -= bounds.min.y;
    model.position.z -= (bounds.min.z + bounds.max.z) / 2;

    model.traverse(n => {
        if (n.isMesh) {
            if (!n.geometry.attributes.normal) n.geometry.computeVertexNormals();
            if (file === 'triomatic-hp2-300.glb') {
                n.geometry = triomaticGeometry(n.geometry);
                n.material = new T.MeshStandardMaterial({ color: 0xffffff, vertexColors: !!n.geometry.attributes.color, metalness: 0.05, roughness: 0.75 });
                n.material.userData.keepStandard = true;
            }
            n.castShadow = true;
            n.receiveShadow = true;
        }
    });

    root.userData.dimensions = size.toArray();
    return root;
}
