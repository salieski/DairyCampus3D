import { THREE as T } from '../lib/three.js';

// One wrapping, mip-filtered tile for all the close surfaces. The channels
// store aggregate, zinc crystals, broken straw and mottling respectively.
let tile;
export function farmDetail() {
    if (tile) return tile;
    const size = 256, data = new Uint8Array(size*size*4);
    let seed = 2677;
    const random = () => (seed = Math.imul(seed,1664525)+1013904223 >>> 0) / 4294967296;
    const index = (x,y) => ((x&255)+256*(y&255))*4;
    const cells = Float32Array.from({length:64*64*3}, random);
    // Jittered four-pixel cells give a fractured, hot-dip finish on tubing.
    for (let y=0;y<size;y++) for (let x=0;x<size;x++) {
        const i=index(x,y);
        data[i]=random()*256;
        let best=Infinity;
        for (let b=(y>>2)-1;b<=(y>>2)+1;b++) for (let a=(x>>2)-1;a<=(x>>2)+1;a++) {
            const j=((a&63)+(b&63)*64)*3;
            const d=(x/4-a-cells[j])**2+(y/4-b-cells[j+1])**2;
            if (d<best) {
                best=d;
                data[i+1]=cells[j+2]*255;
            }
        }
        data[i+3]=random()*256;
    }
    for (let i=0;i<1900;i++) {
        const x=random()*size, y=random()*size, angle=random()*Math.PI;
        const length=2+random()**2*13, value=80+random()*175;
        const dx=Math.cos(angle), dy=Math.sin(angle);
        for (let k=0;k<length;k++) data[index(Math.floor(x+k*dx),Math.floor(y+k*dy))+2]=value;
    }
    tile=new T.DataTexture(data,size,size,T.RGBAFormat);
    tile.wrapS=tile.wrapT=T.RepeatWrapping;
    tile.generateMipmaps=true;
    tile.minFilter=T.LinearMipMapLinearFilter;
    tile.magFilter=T.LinearFilter;
    tile.needsUpdate=true;
    return tile;
}

export function bindFarmDetail(shader) {
    shader.uniforms.farmDetail={value:farmDetail()};
    shader.fragmentShader='uniform sampler2D farmDetail;\n'+shader.fragmentShader;
}
