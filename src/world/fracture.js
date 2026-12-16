// Splits a triangle along its longest edge at an off-centre point until every
// edge is short, which leaves long, thin, sharp slivers rather than neat squares.
export function fractureTriangle(a, b, c, maxEdge, random = Math.random, out = []) {
    const ab = a.distanceTo(b), bc = b.distanceTo(c), ca = c.distanceTo(a);
    const longest = Math.max(ab, bc, ca);
    if (longest <= maxEdge || out.length > 4096) {
        out.push([a, b, c]);
        return out;
    }
    const t = 0.22 + random() * 0.56;
    if (longest === ab) {
        const m = a.clone().lerp(b, t);
        fractureTriangle(a, m, c, maxEdge, random, out);
        fractureTriangle(m, b, c, maxEdge, random, out);
    } else if (longest === bc) {
        const m = b.clone().lerp(c, t);
        fractureTriangle(a, b, m, maxEdge, random, out);
        fractureTriangle(a, m, c, maxEdge, random, out);
    } else {
        const m = c.clone().lerp(a, t);
        fractureTriangle(a, b, m, maxEdge, random, out);
        fractureTriangle(m, b, c, maxEdge, random, out);
    }
    return out;
}
