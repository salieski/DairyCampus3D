export function bindMouseLook({ canvas, camera3p, canLook, onLockChange } = {}) {
    let dragging = null;

    const locked = () => document.pointerLockElement === canvas;

    canvas.addEventListener('mousedown', e => {
        if (!canLook()) return;
        if (!locked() && e.button === 0) {
            try {
                const request = canvas.requestPointerLock?.({ unadjustedMovement: true });
                request?.catch?.(() => canvas.requestPointerLock?.());
            } catch {
                canvas.requestPointerLock?.();
            }
        }
        if (!locked()) dragging = { x: e.clientX, y: e.clientY };
    });
    window.addEventListener('mouseup', () => (dragging = null));

    document.addEventListener('mousemove', e => {
        if (!canLook()) {
            dragging = null;
            return;
        }
        if (locked()) {
            if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
            camera3p.lookMouse(e.movementX, e.movementY);
        } else if (dragging) {
            camera3p.lookMouse(e.clientX - dragging.x, e.clientY - dragging.y);
            dragging = { x: e.clientX, y: e.clientY };
        }
    });

    canvas.addEventListener(
        'wheel',
        e => {
            if (!canLook()) return;
            e.preventDefault();
            camera3p.zoomBy(Math.sign(e.deltaY));
        },
        { passive: false }
    );

    document.addEventListener('pointerlockchange', () => onLockChange?.(locked()));

    return {
        get locked() {
            return locked();
        },
        release() {
            dragging = null;
            if (locked()) document.exitPointerLock();
        }
    };
}
