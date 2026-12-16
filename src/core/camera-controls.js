import { THREE } from '../lib/three.js';

export function createCameraControls({ camera, renderer } = {}) {
    const controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = false;
    controls.autoRotate = false;
    controls.dampingFactor = 0.08;
    controls.minDistance = 0.5;
    controls.maxDistance = 260.0;
    controls.zoomSpeed = 1.2;
    controls.panSpeed = 1.2;
    controls.rotateSpeed = 0.9;
    controls.maxPolarAngle = Math.PI / 2 - 0.01;

    let isTransitioning = false;
    controls.addEventListener('start', () => {
        isTransitioning = false;
    });

    let cameraPointer = null;
    renderer.domElement.addEventListener(
        'pointerdown',
        e => {
            if (e.pointerType === 'mouse' || e.pointerType === 'pen') {
                cameraPointer = { id: e.pointerId, type: e.pointerType };
            }
        },
        true
    );

    function releaseCameraDrag() {
        if (!cameraPointer) return;
        const p = cameraPointer;
        cameraPointer = null;
        document.dispatchEvent(
            new PointerEvent('pointerup', { pointerId: p.id, pointerType: p.type, button: 0, buttons: 0 })
        );
    }
    document.addEventListener(
        'pointerup',
        () => {
            cameraPointer = null;
        },
        true
    );
    document.addEventListener(
        'pointermove',
        e => {
            if (cameraPointer && e.buttons === 0) releaseCameraDrag();
        },
        true
    );
    window.addEventListener('blur', releaseCameraDrag);
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) releaseCameraDrag();
    });
    const targetCamPos = new THREE.Vector3(-4.5, 11.5, 25.0);
    const targetLookAt = new THREE.Vector3(-6.5, 2.2, 0);
    camera.position.copy(targetCamPos);
    controls.target.copy(targetLookAt);

    function animateCameraTo(pos, look) {
        targetCamPos.set(pos.x, pos.y, pos.z);
        targetLookAt.set(look.x, look.y, look.z);
        isTransitioning = true;
    }

    return {
        controls,
        get isTransitioning() {
            return isTransitioning;
        },
        set isTransitioning(value) {
            isTransitioning = value;
        },
        targetCamPos,
        targetLookAt,
        animateCameraTo
    };
}

export function updateCameraDepth(camera) {
    const near = Math.max(.1, Math.min(3, camera.position.y * .004));
    if (Math.abs(camera.near - near) < .001) return;
    camera.near = near;
    camera.updateProjectionMatrix();
}
