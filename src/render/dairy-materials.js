export function createDairyMaterials({ T } = {}) {
    let seed = 831;
    function random() {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
    }
    function canvasTexture(draw, w = 512, h = 512) {
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        draw(canvas.getContext('2d'), w, h);
        const tex = new T.CanvasTexture(canvas);
        tex.encoding = T.sRGBEncoding;
        tex.anisotropy = 4;
        return tex;
    }
    function surface(base, kind) {
        const tex = canvasTexture((c, w, h) => {
            c.fillStyle = base;
            c.fillRect(0, 0, w, h);
            for (let i = 0; i < 8500; i++) {
                c.fillStyle = random() > 0.5 ? 'rgba(255,255,255,.045)' : 'rgba(0,0,0,.045)';
                c.fillRect(random() * w, random() * h, 1 + random() * 3, 1 + random() * 3);
            }
            if (kind === 'paving') {
                c.strokeStyle = '#999c94';
                c.lineWidth = 2;
                for (let y = 0; y < h; y += 64) {
                    c.beginPath();
                    c.moveTo(0, y);
                    c.lineTo(w, y);
                    c.stroke();
                    for (let x = y % 128 ? -64 : 0; x < w; x += 128) {
                        c.beginPath();
                        c.moveTo(x, y);
                        c.lineTo(x, y + 64);
                        c.stroke();
                    }
                }
            } else if (kind === 'metal') {
                for (let x = 0; x < w; x += 16) {
                    c.fillStyle = 'rgba(255,255,255,.15)';
                    c.fillRect(x, 0, 3, h);
                    c.fillStyle = 'rgba(0,0,0,.15)';
                    c.fillRect(x + 3, 0, 2, h);
                }
            }
        });
        tex.wrapS = tex.wrapT = T.RepeatWrapping;
        return tex;
    }

    const logo = new T.TextureLoader().load('/dc_logo.png');
    logo.encoding = T.sRGBEncoding;
    logo.anisotropy = 8;
    const logoMat = new T.MeshBasicMaterial({ map: logo, toneMapped: false });
    return {
        random,
        canvasTexture,
        surface,
        logoMat
    };
}
