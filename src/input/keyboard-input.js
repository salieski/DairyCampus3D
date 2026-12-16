export function createKeyboardInput({ getArrival, state } = {}) {
    const keyState = {};
    let inputFocused = true;
    window.addEventListener('blur', () => {
        inputFocused = false;
        Object.keys(keyState).forEach(k => (keyState[k] = false));
    });
    window.addEventListener('focus', () => {
        inputFocused = true;
    });
    window.addEventListener('keydown', e => {
        if (e.defaultPrevented) return;
        if (/INPUT|TEXTAREA/.test(e.target.tagName)) return;
        if (
            document.querySelector('.staff-book.open') ||
            getArrival().introStage.startsWith('arrival') ||
            getArrival().introStage === 'loading-reception' ||
            getArrival().introStage === 'entering'
        )
            return;
        keyState[e.code] = true;
        if (
            [
                'KeyW',
                'KeyA',
                'KeyS',
                'KeyD',
                'KeyQ',
                'KeyE',
                'ArrowUp',
                'ArrowDown',
                'ArrowLeft',
                'ArrowRight',
                'Space'
            ].includes(e.code)
        ) {
            state.isTransitioning = false;
        }
    });
    window.addEventListener('keyup', e => {
        keyState[e.code] = false;
    });
    return {
        keyState,
        /** Forgets every held key (after a conversation or minigame took the keyboard). */
        release() {
            Object.keys(keyState).forEach(k => (keyState[k] = false));
        },
        get inputFocused() {
            return inputFocused;
        },
        set inputFocused(value) {
            inputFocused = value;
        }
    };
}
