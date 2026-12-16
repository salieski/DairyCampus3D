import { THREE } from '../lib/three.js';

// The campus look: sky, clouds, fog and the painterly light balance. There is only
// one environment now (the old technical-barn view is gone); the argument is kept so
// callers can say what they mean, but every view uses the campus light.
export function createEnvironmentMode({ scene, skyHorizonColor, skyMesh, cloudsGroup, renderer, ambientLight, sunLight, hemiLight, campus } = {}) {
    function updateEnvironment() {
        scene.background = skyHorizonColor;
        scene.fog = new THREE.Fog(0xe0e7eb, 540, 1600);
        if (skyMesh) skyMesh.visible = true;
        if (cloudsGroup) cloudsGroup.visible = true;
        campus.setVisible(true);
        renderer.outputEncoding = THREE.sRGBEncoding;
        renderer.toneMapping = THREE.NoToneMapping;
        renderer.toneMappingExposure = 1;
        ambientLight.intensity = 0.235;
        sunLight.intensity = 0.91;
        hemiLight.intensity = 0.35;
    }
    updateEnvironment();
    return { updateEnvironment };
}
