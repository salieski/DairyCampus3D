// Rebuild the index after clipping/tile or joint splits. Compare raw float
// bits, so UV islands, custom normals, colours and even tiny offsets survive.
// Input streams are tightly packed float32 arrays for a static mesh.
export function exactIndex(attributes, source = null) {
    const count = attributes[0].count;
    const streams = attributes.map(({array, itemSize}) => ({
        bits: new Uint32Array(array.buffer, array.byteOffset, array.length), itemSize
    }));
    const slots = new Uint32Array(2 ** Math.ceil(Math.log2(count * 2)));
    const mask = slots.length - 1;
    const originals = new Uint32Array(count);
    const indices = new Uint32Array(source ? source.length : count);
    let used = 0;
    function identical(i, j) {
        for (const {bits, itemSize: w} of streams)
            for (let k = 0; k < w; k++)
                if (bits[i*w+k] !== bits[j*w+k]) return false;
        return true;
    }
    for (let c = 0; c < indices.length; c++) {
        const i = source ? source[c] : c;
        let h = 2166136261;
        for (const {bits, itemSize: w} of streams)
            for (let k = 0; k < w; k++) h = Math.imul(h ^ bits[i*w+k], 16777619);
        let slot = (h ^ (h >>> 16)) & mask;
        while (slots[slot] && !identical(i, originals[slots[slot]-1])) slot = (slot+1) & mask;
        if (!slots[slot]) {
            originals[used] = i;
            slots[slot] = ++used;
        }
        indices[c] = slots[slot]-1;
    }
    const arrays = attributes.map(({array, itemSize: w}) => {
        const out = new Float32Array(used*w);
        for (let i = 0; i < used; i++)
            for (let k = 0; k < w; k++) out[i*w+k] = array[originals[i]*w+k];
        return out;
    });
    return {arrays, indices: used < 65536 ? new Uint16Array(indices) : indices};
}

// Only call on newly created, expanded geometry before GPU upload or BVH creation.
export function indexPieces(g, BufferAttribute) {
    const attrs = Object.values(g.attributes);
    if (g.index || !attrs.length || attrs.some(a => a.isInterleavedBufferAttribute ||
        !(a.array instanceof Float32Array) || a.count !== attrs[0].count)) return;
    const {arrays, indices} = exactIndex(attrs);
    if (arrays.reduce((n,a,i)=>n + attrs[i].array.byteLength-a.byteLength,0) <= indices.byteLength) return;
    Object.keys(g.attributes).forEach((name,i)=>g.setAttribute(name, new BufferAttribute(arrays[i], attrs[i].itemSize, attrs[i].normalized)));
    g.setIndex(new BufferAttribute(indices,1));
}
