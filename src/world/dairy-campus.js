import { createDairyMaterials } from '../render/dairy-materials.js';
import { createAvatarAppearance } from '../characters/avatar-appearance.js';
import { THREE } from '../lib/three.js';
import { CampusNavigation } from '../navigation/campus-navigation.js';
import { PlannedCampus } from './campus-map.js';

function createDairyCampus() {
    'use strict';
    const T = THREE;
    const layout = Object.freeze({
        barn: { minX: -16.66, maxX: 16.46, minZ: -8.37, maxZ: 10.62, eaves: 5, ridge: 7.9 },
        spawn: CampusNavigation
            ? { x: CampusNavigation.spawn[0], y: CampusNavigation.spawn[1], z: CampusNavigation.spawn[2] }
            : { x: 35, y: 0, z: 8.1 },
        walkable: [
            { minX: -16.35, maxX: 16.6, minZ: -8.15, maxZ: 10.35 },
            { minX: 16.1, maxX: 27.5, minZ: 6.1, maxZ: 10.35 },
            { minX: 26.45, maxX: 53.5, minZ: 1, maxZ: 12.5 }
        ],
        doorway: { minZ: 6.1, maxZ: 10.35 }
    });

    function blocked(x, y, z) {
        return PlannedCampus.blocked(x, y, z);
    }

    const materials = createDairyMaterials({
        T
    });

    function create(scene) {
        return PlannedCampus.create(scene);
    }

    const appearance = createAvatarAppearance({
        T,
        random: materials.random,
        canvasTexture: materials.canvasTexture,
        logoMat: materials.logoMat
    });

    return {
        create,
        dress: appearance.dress,
        setPonytail: appearance.setPonytail,
        layout,
        blocked
    };
}

export const DairyCampus = createDairyCampus();
