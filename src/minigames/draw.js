export function roundRect(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
}

export function wrap(g, text, maxWidth) {
    const lines = [];
    let line = '';
    for (const word of text.split(' ')) {
        const next = line ? line + ' ' + word : word;
        if (g.measureText(next).width > maxWidth && line) {
            lines.push(line);
            line = word;
        } else line = next;
    }
    if (line) lines.push(line);
    return lines;
}

export function hitIndex(rects, pointer) {
    if (!pointer?.active) return -1;
    return rects.findIndex(r => pointer.x >= r.x && pointer.x <= r.x + r.w && pointer.y >= r.y && pointer.y <= r.y + r.h);
}

export function gridMove(index, count, cols, input) {
    if (input.left) return (index + count - 1) % count;
    if (input.right) return (index + 1) % count;
    if (input.up) return (index + count - cols) % count;
    if (input.down) return (index + cols) % count;
    return index;
}

export function shuffle(list) {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
}

export const UI = {
    font: 'Inter, -apple-system, "Segoe UI", sans-serif',
    ink: '#06313d',
    soft: 'rgba(6,49,61,0.62)',
    paper: '#f6f8f2',
    teal: '#00536b',
    green: '#78a83e',
    red: '#b0572f'
};
