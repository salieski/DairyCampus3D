// Barrier tape along the edge of a no-go zone (places.js CALVES), where the
// edge crosses open ground: red-and-white posts with a tape between them, so a
// closed way reads as closed from a distance, before Isabel is stopped at it.
// The tape of zone `<id>` is the Blender object `NoGo_<id>` (campus-playable.blend,
// Dressing / No-go tape); here it is only shown while that zone is closed.

export const tapeName = id => 'NoGo_' + id.replace(/[^A-Za-z0-9]+/g, '_');

export function createNoGoTape({ zones, byName = () => null }) {
    return {
        /** Shows the tape of the zones in `active` (a list of NO_GO entries), hides the rest. */
        update(active) {
            const ids = new Set(active.map(z => z.id));
            for (const zone of zones) {
                const tape = byName(tapeName(zone.id));
                if (tape) tape.visible = ids.has(zone.id);
            }
        }
    };
}
