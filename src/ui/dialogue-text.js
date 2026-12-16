// Line wrapping and paging for the dialogue banner, kept free of DOM so it can be tested.

export const MAX_LINES = 3;

export function wrapLines(text, measure, maxWidth) {
    const lines = [];
    for (const paragraph of String(text).split('\n')) {
        let line = '';
        for (const word of paragraph.split(/\s+/).filter(Boolean)) {
            const next = line ? line + ' ' + word : word;
            if (line && measure(next) > maxWidth) {
                lines.push(line);
                line = word;
            } else line = next;
        }
        lines.push(line);
    }
    return lines;
}

export function paginate(lines, perPage = MAX_LINES) {
    const pages = [];
    for (let i = 0; i < lines.length; i += perPage) pages.push(lines.slice(i, i + perPage));
    return pages.length ? pages : [['']];
}
