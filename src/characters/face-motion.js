import { THREE as T } from '../lib/three.js';

// Face landmarks in bind-pose millimetres. Each artist baked different eye
// spacing, eyewear and lip lines into a single painted body texture.
// [centre X, eye Y, half separation, lid half width, lid height, mouth Y, half width]
const landmarks = {
    tony: [-5,1344,30,17,9,1288,21],
    'martin-de-bree': [-7,1500,29,14,6,1438,25],
    'aebe-aalberts': [-6,1508,29,16,8,1446,24],
    'bert-klandermans': [-7,1557,34,16,9,1490,21],
    'anna-klaver': [-1,1539,39,23,16,1471,35],
    'tiny-van-der-wal': [-8,1520,40,18,10,1448,27],
    'toos-lettinga': [-4,1493,42,22,16,1421,31],
    'renske-de-jong': [-4,1537,35,17,7,1471,29],
    'fokke-alma': [-6,1602,33,16,7,1531,31]
};

export function faceMotion(model,id) {
    const points = landmarks[id];
    if (!points) return null;
    let skin;
    model.traverse(o => {
        if (o.isSkinnedMesh && o.material.map && (!skin || o.geometry.attributes.position.count > skin.geometry.attributes.position.count)) skin=o;
    });
    if (!skin) return null;
    const [x,y,gap,w,h,lip,width]=points;
    const motion=new T.Vector2();
    // NPC clones share their source material. Keep expression uniforms per actor.
    const mat=skin.material.isMeshToonMaterial ? skin.material : skin.material.clone();
    skin.material=mat;
    mat.customProgramCacheKey=()=> 'campus-expression-v1';
    mat.onBeforeCompile=shader=>{
        shader.uniforms.lids={value:new T.Vector4(x,y,gap,w)};
        shader.uniforms.lips={value:new T.Vector3(h,lip,width)};
        shader.uniforms.expression={value:motion};
        shader.vertexShader='varying vec3 bindPoint;\n'+shader.vertexShader.replace(
            '#include <begin_vertex>', '#include <begin_vertex>\n bindPoint=position*1000.;');
        shader.fragmentShader='varying vec3 bindPoint; uniform vec4 lids; uniform vec3 lips; uniform vec2 expression;\n'+
            shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
            if(bindPoint.z>0. && abs(bindPoint.x-lids.x)<80. && bindPoint.y>lips.y-25.) {
                float dx=abs(bindPoint.x-lids.x);
                vec2 eye=vec2((dx-lids.z)/lids.w,(bindPoint.y-lids.y)/lips.x);
                float curve=.19*eye.x*eye.x;
                float lid=1.-1.28*expression.x+curve;
                float edge=length(vec2(eye.x,eye.y*.89));
                float shut=smoothstep(.60,.97,expression.x);
                float mask=(1.-smoothstep(.98,1.24,edge))*mix(smoothstep(lid-.22,lid+.01,eye.y),1.,shut);
                vec3 skinTint=vec3(.97,.53,.307);
                float lash=1.-smoothstep(.06,.27,abs(eye.y-lid));
                diffuseColor.rgb=mix(diffuseColor.rgb,mix(skinTint,vec3(.045,.021,.014),lash),
                    mask*smoothstep(0.,.24,expression.x));
                float u=dx/lips.z;
                float opening=abs(bindPoint.y-lips.y-3.*u*u+2.*expression.y);
                float mouth=1.-smoothstep(0.,1.4,opening-3.7*expression.y*(1.-u*u));
                diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.075,.019,.016),
                    mouth*(1.-smoothstep(.55,.93,u))*smoothstep(.04,.4,expression.y));
            }`);
    };
    return motion;
}
