// Who is talking to whom right now, so everyone in a conversation looks the right
// way: the speaker at the one addressed, everyone else at the speaker. The story
// director sets it per spoken line; campus NPCs and Isabel's rig read it.
export const gaze = {
    speaker: null, // id of the one talking ('isabel', an NPC id, 'juno', 'milker')
    addressee: null, // id of the one being talked to
    positionOf: () => null, // id -> world position (feet) or null
    set(speaker, addressee) {
        this.speaker = speaker;
        this.addressee = addressee;
    },
    clear() {
        this.speaker = this.addressee = null;
    },
    /** Where `id` should look during the current line, or null when not in it. */
    targetFor(id) {
        if (!this.speaker) return null;
        const other = id === this.speaker ? this.addressee : this.speaker;
        if (!other || other === id) return null;
        return this.positionOf(other);
    }
};
