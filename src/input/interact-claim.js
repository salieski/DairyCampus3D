// One press of the action button does one thing. Several systems read that button on
// their own (story prompts, people to talk to, doors, cows), so the first one that acts
// claims the press and the rest, including menus that open this frame, never see it.
let claimed = false;
let offered = false;

export const interactClaim = {
    /** Called once at the top of every frame. */
    beginFrame() {
        claimed = false;
        offered = false;
    },
    /** The press was used. */
    claim() {
        claimed = true;
    },
    get claimed() {
        return claimed;
    },
    /** A prompt is on screen this frame (the cow prompt then stays out of its way). */
    offer() {
        offered = true;
    },
    get offered() {
        return offered;
    }
};

/** A controller frame with the action press removed. */
export function withoutAction(gp) {
    return gp ? { ...gp, interact: false, feed: false } : gp;
}
