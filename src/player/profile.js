// The player's name and look for this browser session (kept in sessionStorage).
export const NAME_KEY = 'dc_player_name';
export const GENDER_KEY = 'dc_player_gender';

export function createProfile() {
    let localPlayerName = sessionStorage.getItem(NAME_KEY) || '';
    let localPlayerGender = sessionStorage.getItem(GENDER_KEY) || 'boy';
    return {
        get localPlayerName() {
            return localPlayerName;
        },
        set localPlayerName(value) {
            localPlayerName = value;
        },
        get localPlayerGender() {
            return localPlayerGender;
        },
        set localPlayerGender(value) {
            localPlayerGender = value;
        }
    };
}
