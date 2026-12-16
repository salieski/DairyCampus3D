const STICK_RADIUS = 40;

function capture(el, id) {
    try {
        el.setPointerCapture(id);
    } catch {
    }
}

export function bindTouchControls({ touchInput, thirdPerson, getHeading } = {}) {
    const moveZone = document.getElementById('touch-move-zone');
    const lookZone = document.getElementById('touch-look-zone');
    const base = document.getElementById('touch-stick-base');
    const knob = document.getElementById('touch-stick-knob');
    const btnSprint = document.getElementById('btnTouchSprint');
    const barnPrompt = document.getElementById('barn-switch-prompt');
    let interactTap = false;

    barnPrompt?.addEventListener('click', () => (interactTap = true));

    let stickId = null, cx = 0, cy = 0;
    function placeStick(x, y) {
        const r = moveZone.getBoundingClientRect();
        base.style.left = `${x - r.left}px`;
        base.style.top = `${y - r.top}px`;
    }
    function moveStick(x, y) {
        let dx = x - cx, dy = y - cy;
        const d = Math.hypot(dx, dy);
        if (d > STICK_RADIUS) {
            dx *= STICK_RADIUS / d;
            dy *= STICK_RADIUS / d;
        }
        knob.style.transform = `translate(${dx}px, ${dy}px)`;
        touchInput.moveX = dx / STICK_RADIUS;
        touchInput.moveZ = dy / STICK_RADIUS;
    }
    function endStick() {
        stickId = null;
        base.classList.remove('active');
        base.style.left = base.style.top = '';
        knob.style.transform = '';
        touchInput.moveX = touchInput.moveZ = 0;
    }
    moveZone?.addEventListener('pointerdown', e => {
        if (stickId !== null) return;
        stickId = e.pointerId;
        capture(moveZone, stickId);
        cx = e.clientX;
        cy = e.clientY;
        placeStick(cx, cy);
        base.classList.add('active');
        moveStick(cx, cy);
    });
    moveZone?.addEventListener('pointermove', e => e.pointerId === stickId && moveStick(e.clientX, e.clientY));
    moveZone?.addEventListener('pointerup', e => e.pointerId === stickId && endStick());
    moveZone?.addEventListener('pointercancel', e => e.pointerId === stickId && endStick());

    moveZone?.addEventListener('lostpointercapture', e => e.pointerId === stickId && endStick());
    window.addEventListener('blur', endStick);
    const looks = new Map();
    let pinch = 0, lastTap = 0;
    lookZone?.addEventListener('pointerdown', e => {
        capture(lookZone, e.pointerId);
        looks.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (looks.size === 2) {
            const [a, b] = [...looks.values()];
            pinch = Math.hypot(a.x - b.x, a.y - b.y);
        }
        const now = performance.now();
        if (looks.size === 1 && now - lastTap < 300) thirdPerson.recenterBehind(getHeading());
        lastTap = now;
    });
    lookZone?.addEventListener('pointermove', e => {
        const p = looks.get(e.pointerId);
        if (!p) return;
        if (looks.size === 1) thirdPerson.lookTouch(e.clientX - p.x, e.clientY - p.y);
        p.x = e.clientX;
        p.y = e.clientY;
        if (looks.size === 2) {
            const [a, b] = [...looks.values()];
            const d = Math.hypot(a.x - b.x, a.y - b.y);
            if (pinch && Math.abs(d - pinch) > 18) {
                thirdPerson.zoomBy(d < pinch ? 1 : -1);
                pinch = d;
            }
        }
    });
    const endLook = e => {
        looks.delete(e.pointerId);
        if (looks.size < 2) pinch = 0;
    };
    lookZone?.addEventListener('pointerup', endLook);
    lookZone?.addEventListener('pointercancel', endLook);

    btnSprint?.addEventListener('pointerdown', e => {
        e.preventDefault();
        touchInput.isSprinting = !touchInput.isSprinting;
        btnSprint.classList.toggle('on', touchInput.isSprinting);
        btnSprint.setAttribute('aria-pressed', String(touchInput.isSprinting));
    });

    return {
        reset() {
            endStick();
            looks.clear();
            pinch = lastTap = 0;
            interactTap = false;
            touchInput.isJumping = touchInput.isSprinting = false;
            btnSprint?.classList.remove('on');
            btnSprint?.setAttribute('aria-pressed', 'false');
        },
        takeInteract() {
            const tapped = interactTap;
            interactTap = false;
            return tapped;
        }
    };
}
