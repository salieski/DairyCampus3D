import { DairyCampus } from '../world/dairy-campus.js';
import { NAME_KEY, GENDER_KEY } from '../player/profile.js';

export function createProfileMenu({
    drawNameTagLabel,
    robloxAvatar,
    nameCanvas,
    nctx,
    nameTexture,
    state
} = {}) {
    const nameModal = document.getElementById('name-modal');
    const nameModalInput = document.getElementById('name-modal-input');
    const nameModalSubmit = document.getElementById('name-modal-submit');
    const genderBoyBtn = document.getElementById('genderBoyBtn');
    const genderGirlBtn = document.getElementById('genderGirlBtn');

    function setLocalNameTag(name) {
        drawNameTagLabel(nctx, nameCanvas.width, nameCanvas.height, name || 'Boer Roblox');
        nameTexture.needsUpdate = true;
    }
    if (state.localPlayerName) setLocalNameTag(state.localPlayerName);
    DairyCampus.setPonytail(robloxAvatar, state.localPlayerGender === 'girl');

    function setGenderChoice(g) {
        state.localPlayerGender = g;
        if (genderBoyBtn) genderBoyBtn.classList.toggle('active', g === 'boy');
        if (genderGirlBtn) genderGirlBtn.classList.toggle('active', g === 'girl');
    }
    setGenderChoice(state.localPlayerGender);
    if (genderBoyBtn) genderBoyBtn.addEventListener('click', () => setGenderChoice('boy'));
    if (genderGirlBtn) genderGirlBtn.addEventListener('click', () => setGenderChoice('girl'));

    function submitPlayerName() {
        const val = (nameModalInput.value || '').trim().slice(0, 18);
        if (!val) {
            nameModalInput.focus();
            return;
        }
        state.localPlayerName = val;
        sessionStorage.setItem(NAME_KEY, state.localPlayerName);
        sessionStorage.setItem(GENDER_KEY, state.localPlayerGender);
        setLocalNameTag(state.localPlayerName);
        DairyCampus.setPonytail(robloxAvatar, state.localPlayerGender === 'girl');
        nameModal.classList.remove('visible');
    }
    if (nameModalSubmit) nameModalSubmit.addEventListener('click', submitPlayerName);
    if (nameModalInput)
        nameModalInput.addEventListener('keydown', e => {
            if (e.key === 'Enter') submitPlayerName();
        });

    return {
        nameModal,
        setLocalNameTag
    };
}
