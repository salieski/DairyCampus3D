import { bindFarmDetail } from './farm-detail.js';
import { pavingMask, pavingTransform } from './paving-verges.js';
import { THREE as T } from '../lib/three.js';

// One palette for the imported ground, instanced grass and wetland planting.
export const LANDSCAPE_PALETTE = Object.freeze({
    yard: '#aaa79f', klinker: '#97938b', apron: '#aaa79f', bank: '#58753b', soil: '#796647', cover: '#505653', concrete: '#aaa79f', lawn: '#648448', meadowLight: '#728d4e', meadowDark: '#608046', ploughed: '#795c43', plot: '#86704f', castConcrete: '#aaa69c', canopy0: '#496e40', canopy1: '#587e47', canopy2: '#6b894f', root: '#4c6935', tip: '#819b53',
    lush: '#62813c', dry: '#8d9453', reedRoot: '#737948', reedTip: '#bdab75',
});
const linear = hex => new T.Color(hex).convertSRGBToLinear();
const materials = new Map();
const noiseHeader = `
varying vec3 vSurfaceWorld;
float surfaceHash(vec2 p) { return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
`;
export const NOISE = noiseHeader + `
float surfaceNoise(vec2 p) {
    vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
    return mix(mix(surfaceHash(i),surfaceHash(i+vec2(1.,0.)),f.x),
               mix(surfaceHash(i+vec2(0.,1.)),surfaceHash(i+vec2(1.,1.)),f.x),f.y);
}
`;

// Floors already bind the tile. Bilinear interpolation of its random alpha
// channel replaces four trigonometric hashes for each octave of wear.
export const FLOOR_NOISE = noiseHeader + `
float surfaceNoise(vec2 p) {
    vec2 f=fract(p);
    return texture2D(farmDetail,(floor(p)+f*f*(3.-2.*f)+.5)/256.).a;
}
`;

// Lay a continuous dirt shoulder across both sides of each material boundary.
// The green channel also catches flush transitions where there is no verge.
function finishVerge(shader, kind) {
    const grass = ['lawn', 'meadowLight', 'meadowDark'].includes(kind);
    shader.uniforms.pavingMask = pavingMask;
    shader.uniforms.pavingTransform = pavingTransform;
    shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D pavingMask;\nuniform vec4 pavingTransform;')
        .replace('#include <color_fragment>', `
            vec2 pavingUV = (sp - pavingTransform.xy) * pavingTransform.z;
            vec3 coverage = texture2D(pavingMask, pavingUV).rgb;
            // Uneven shoulders of compacted soil, with a narrower band of grit.
            float contact = 1.-abs(2.*coverage.r-1.);
            float widthNoise = surfaceNoise(sp*2.7+medium);
            float fineNoise = surfaceNoise(sp*14.5+widthNoise);
            float closeDetail = 1.-smoothstep(.03,.16,length(fwidth(sp)));
            float grain = (fineNoise-.5)*closeDetail;
            float fringe = surfaceNoise(sp*.83+widthNoise*.42);
            float gravel = smoothstep(.18,.68,coverage.b+.19*grain+.13*(widthNoise-.5));
            ${['concrete','yard','apron'].includes(kind) ? `
            // The dark service road follows the slanted field edge and opens
            // out across the silo apron. Keep the concrete pads at the gables.
            float axis = sp.y+136.84-.204*(sp.x+174.11);
            float road = (1.-smoothstep(1.82,2.62,abs(axis)+.34*grain))
                *smoothstep(-193.,-182.,sp.x)*(1.-smoothstep(-128.,-123.,sp.x));
            float apron = 1.-smoothstep(-.65,.65,max(abs(sp.x+196.3)-10.9,abs(sp.y+142.)-3.98)+.64*grain+.39*fringe);
            float spur = abs(sp.x+31.48-.0166*(sp.y+120.));
            float serviceLane = (1.-smoothstep(2.27,2.83,spur+.28*grain))
                *smoothstep(-152.,-147.,sp.y)*(1.-smoothstep(-96.,-90.,sp.y));
            float asphalt = max(max(road,apron),serviceLane);
            vec3 tar = vec3(.145,.141,.129)*(.79+.28*medium+.49*aggregateGrain+.18*grain);
            diffuseColor.rgb = mix(diffuseColor.rgb,tar,asphalt*.92);
            // Staggered concrete pavers on the angled footpath to the milking barn.
            vec2 pathDir=normalize(vec2(82.206,16.231));
            vec2 delta=sp-vec2(-44.559,41.0585);
            float station=dot(delta,pathDir);
            float crossfall=dot(delta,vec2(-pathDir.y,pathDir.x));
            if(station<0. && station> -83.8 && abs(crossfall)<1.55 && sp.x< -44.559) {
                contact=smoothstep(1.31,1.57,abs(crossfall)+.04*grain);
                vec2 unit=vec2(station/.112,crossfall/.224);
                vec2 footprint=fwidth(unit);
                unit.y+=.5*mod(floor(unit.x),2.);
                vec2 seam=abs(fract(unit)-.5);
                vec2 line=smoothstep(vec2(.471,.485)-footprint*.5,vec2(.5)+footprint*.5,seam);
                float border=smoothstep(1.38,1.42,abs(crossfall));
                float mortar=max(line.x,line.y)*(1.-smoothstep(.3,1.,length(footprint)));
                float tint=surfaceNoise(floor(unit))-.5;
                vec3 paving=vec3(.227,.207,.185)*(.86+.24*medium+.31*tint*closeDetail+.37*aggregateGrain);
                diffuseColor.rgb=mix(paving*(1.-mortar*.52),vec3(.34,.31,.265)*(.95+.22*grain),border);
            }
            // Pale crushed stone with compacted wheel lines around the bend.
            float along = min(0.,sp.y+125.9);
            float offset = length(vec2(sp.x+176.3,along))-11.6;
            float rut = 1.-smoothstep(.10,.39,abs(abs(offset+.15*(medium-.5))-.92));
            float chips = .86*(stone.g-.5)+.68*aggregateGrain+.29*grain;
            vec3 shingle = mix(vec3(.31,.259,.195),vec3(.49,.426,.329),widthNoise);
            shingle *= .88+.23*fringe+chips-.21*rut*(.54+medium);
            diffuseColor.rgb = mix(diffuseColor.rgb,shingle,gravel);
            ` : ''}
            float shoulder = smoothstep(.055,.86,contact*(.31+.8*widthNoise+.66*fringe+.49*grain));
            float lip = smoothstep(.62,1.,contact+.19*grain+.12*(widthNoise-.5));
            float specks = smoothstep(.24,.47,grain)*smoothstep(.12,.48,contact);
            vec3 soil = vec3(.19,.132,.066)*(.69+.64*widthNoise+.67*grain);
            soil = mix(soil,vec3(.32,.255,.168)*(.67+.66*widthNoise+.71*grain),gravel*.68);
            diffuseColor.rgb = mix(diffuseColor.rgb, soil, max(lip*.81,clamp(shoulder*${grass ? '.78' : '.66'} + specks*.32,0.,.94)));
            // Broken edge of fine aggregate and tufts growing into the shoulder.
            float fleck = (widthNoise-.5)*.51 + grain*.68 + (fringe-.5)*.42;
            float vergeBand = smoothstep(.56,1.07,contact+fleck*.55);
            vec3 gritColor=mix(vec3(.135,.094,.051),vec3(.48,.407,.30),fineNoise);
            float chipsAtEdge = smoothstep(.55,.78,fineNoise+.17*widthNoise);
            diffuseColor.rgb=mix(diffuseColor.rgb,gritColor,vergeBand*(.10+.38*chipsAtEdge)*closeDetail);
            float tuftMask=smoothstep(.55,.84,fringe-.37*grain+.21*widthNoise);
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.118,.17,.041)*(.71+.53*widthNoise),tuftMask*vergeBand*.43);
            ${grass ? '' : `
            // Dust settles in the joints of the clinker and spills onto concrete.
            float border = (1.-abs(2.*coverage.g-1.))*smoothstep(.52,.96,coverage.r);
            float gritBand = smoothstep(.13,.96,border*(.78+.38*widthNoise+.37*grain));
            diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.225,.196,.152)*(.86+.26*medium+.37*grain),gritBand*.68);
            `}
            #include <color_fragment>`)
        .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a=0.75;');
}

/** Continuous metre-scaled finish: no UV-sized tiles or giant grass photos. */
export function landscapeMaterial(kind = 'lawn') {
    if (materials.has(kind)) return materials.get(kind);
    const concrete = kind === 'concrete' || kind === 'yard' || kind === 'apron';
    const verge = concrete || kind === 'klinker' || ['lawn', 'meadowLight', 'meadowDark'].includes(kind);
    const material = new T.MeshStandardMaterial({
        name: 'Campus landscape ' + kind, color: linear(LANDSCAPE_PALETTE[kind] || LANDSCAPE_PALETTE.lawn),
        roughness: 1, metalness: 0, side: T.DoubleSide,
    });
    material.extensions = { derivatives: true };
    material.userData.keepStandard = true;
    material.userData.landscapeSurface = true;
    material.onBeforeCompile = shader => {
        if (concrete) bindFarmDetail(shader);
        shader.vertexShader = shader.vertexShader.replace('#include <common>', 'varying vec3 vSurfaceWorld;\n#include <common>')
            .replace('#include <project_vertex>', `#include <project_vertex>
                vec4 surfacePosition=vec4(transformed,1.0);
                #ifdef USE_INSTANCING
                    surfacePosition=instanceMatrix*surfacePosition;
                #endif
                vSurfaceWorld=(modelMatrix*surfacePosition).xyz;`);
        shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\n' + (concrete ? FLOOR_NOISE : NOISE))
            .replace('#include <map_fragment>', `#include <map_fragment>
                vec2 sp=vSurfaceWorld.xz;
                float broad=surfaceNoise(sp*.055);
                float medium=surfaceNoise(sp*.37+13.7);
                ${concrete ? `
                // Expansion joints in poured yard panels, filtered at shallow viewing angles.
                vec2 slab=sp/vec2(4.,5.);
                vec2 seam=abs(fract(slab+.5)-.5)*vec2(4.,5.);
                vec2 footprint=max(fwidth(sp),vec2(.001));
                vec2 joint=(1.-smoothstep(vec2(.006),vec2(.012)+footprint,seam))
                    * min(vec2(1.),vec2(.018)/footprint);
                diffuseColor.rgb*=1.-.19*max(joint.x,joint.y);
                // Low contrast weathering across the whole yard, not a repeating tile.
                vec4 stone=texture2D(farmDetail,sp*.92);
                vec4 wear=texture2D(farmDetail,sp*.14);
                float grit=wear.r;
                float aggregateGrain=stone.r-.5;
                diffuseColor.rgb*=.98+.34*aggregateGrain+.145*(stone.g-.5);
                float detailFade=1.0-smoothstep(.25,1.4,length(fwidth(sp*32.0)));
                diffuseColor.rgb*=.95 + .075*broad + .035*medium + (grit-.5)*.035*detailFade;
                // A working farm: damp patches, tractor tyre tracks and grime, all faint
                // and continuous across mesh joins. Dirt is heaviest in the service yard.
                float yardX=smoothstep(25.,31.,sp.x)*(1.-smoothstep(62.,68.,sp.x));
                float yardZ=smoothstep(-254.,-247.,sp.y)*(1.-smoothstep(-90.,-82.,sp.y));
                float dirt=smoothstep(.44,.76,surfaceNoise(sp*.18+5.3))*(.45+.55*surfaceNoise(sp*1.8));
                diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.61,.54,.40),dirt*(.16+.34*yardX*yardZ));
                // Sparse, broken slurry marks on the working aprons. Keep
                // the reception path and visitor parking clear.
                float service = 1.-smoothstep(-86.,-72.,sp.x);
                float flecks = wear.g;
                float mud = surfaceNoise(sp*1.35+.24*flecks);
                float spots = smoothstep(.72,.88,.57*mud+.28*flecks+.15*grit);
                diffuseColor.rgb *= 1.-service*(.14*dirt+.55*spots);
                diffuseColor.rgb *= 1.+(grit-.5)*.24*detailFade;
                // Damp: large soft stains that stay darker after rain.
                float damp=smoothstep(.55,.8,surfaceNoise(sp*.09+31.7))*(.6+.4*medium);
                diffuseColor.rgb*=1.-.18*damp;
                // Tyre tracks: in each 14 m patch of yard a tractor drove one way; a pair of
                // wheel lines 1.9 m apart, wandering slightly and fading in and out.
                vec2 cell=floor(sp/14.);
                float trackAng=surfaceHash(cell)*3.14159;
                vec2 trackDir=vec2(cos(trackAng),sin(trackAng));
                float across=dot(sp,vec2(-trackDir.y,trackDir.x))+surfaceNoise(sp*.12+cell)*1.6;
                float lane=abs(mod(across+surfaceHash(cell+7.)*20.,9.)-4.5);
                float wheels=1.-smoothstep(.16,.36,abs(lane-.95));
                vec2 inCell=fract(sp/14.);
                float cellFade=smoothstep(0.,.15,inCell.x)*(1.-smoothstep(.85,1.,inCell.x))*smoothstep(0.,.15,inCell.y)*(1.-smoothstep(.85,1.,inCell.y));
                // Fades only once a pixel covers much of a 0.4 m wheel line (far away), not with the grit.
                float trackFade=1.0-smoothstep(.12,.45,length(fwidth(sp)));
                float trackWear=wheels*cellFade*smoothstep(.2,.6,surfaceNoise(sp*.25+cell*3.1))*trackFade;
                diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.72,.69,.63),trackWear*.55);
                ${kind === 'apron' ? `
                // The sloped approaches meet the slats at their high edge.
                // Break up the residue with dragged streaks and small dry islands.
                float fall = clamp((.05-vSurfaceWorld.y)/.13,0.,1.);
                vec2 flow = sp + vec2(.15*fall);
                float smear = surfaceNoise(flow*3.1 + medium);
                float speck = surfaceNoise(flow*17. + smear);
                float reach = .11 + .42*smear + .19*medium + .10*speck;
                float wash = 1.-smoothstep(.0,reach,fall);
                float residue = 1.-smoothstep(.04,.31,fall + .23*(.6-speck) + .21*(.5-smear));
                diffuseColor.rgb *= mix(vec3(1.),vec3(.53,.43,.31),wash);
                diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.081,.055,.029),residue*(.45+.49*speck));
                ` : ''}
                ` : kind === 'klinker' ? `
                // Retain the measured paving courses while breaking up the
                // repeating image with larger patches of sun bleaching and damp.
                diffuseColor.rgb *= .89+.28*broad+.12*medium;
                float damp = smoothstep(.52,.86,surfaceNoise(sp*.22+31.7));
                diffuseColor.rgb *= 1.-.17*damp*(.5+.5*medium);
                ` : kind === 'castConcrete' ? `
                // Retaining walls need detail along their height as well as across the top.
                vec2 face = vec2(sp.x + sp.y*.79, vSurfaceWorld.y + sp.y*.37);
                float pores = surfaceNoise(face*28.);
                float fineFade = 1.-smoothstep(.15,1.,length(fwidth(face*28.)));
                diffuseColor.rgb *= .90 + medium*.13 + (pores-.5)*.11*fineFade;
                ` : kind.startsWith('canopy') ? `
                vec2 crown = vec2(sp.x + sp.y*.38, vSurfaceWorld.y + sp.y*.61);
                float cluster = surfaceNoise(crown*2.7);
                float leaf = surfaceNoise(crown*15.);
                float fade = 1.-smoothstep(.02,.15,length(fwidth(crown)));
                diffuseColor.rgb *= .74 + .28*cluster + .14*medium + (leaf-.5)*.22*fade;
                ` : kind === 'bank' ? `
                vec2 wall=vec2(vSurfaceWorld.x+vSurfaceWorld.z*.23,vSurfaceWorld.y+vSurfaceWorld.z*.73);
                float tufts=surfaceNoise(wall*vec2(8.,17.));
                float fibres=surfaceNoise(wall*vec2(75.,9.));
                float fade=1.-smoothstep(.3,2.,length(fwidth(wall*25.)));
                diffuseColor.rgb*=.80+.30*medium+(tufts-.5)*.28*fade+(fibres-.5)*.18*fade;
                float rooted=1.-smoothstep(.02,.55+medium*.25,vSurfaceWorld.y);
                diffuseColor.rgb*=1.-rooted*(.08+.08*medium);
                ` : ['lawn', 'meadowLight', 'meadowDark'].includes(kind) ? `
                float fieldVariation = .55*broad + .45*medium;
                float thatch = surfaceNoise(sp*vec2(12.,23.) + medium*2.);
                float closeUp = 1.-smoothstep(.025,.16,length(fwidth(sp)));
                diffuseColor.rgb *= mix(vec3(.79,.85,.77),vec3(1.13,1.08,.96),fieldVariation);
                diffuseColor.rgb *= 1.+(thatch-.5)*.24*closeUp;
                // Long mowing runs end in a headland along the visitor path.
                // Use ground coordinates across both the lawn and parcel tiles.
                float head = max(max(-228.-sp.x,sp.x+61.),max(34.-sp.y,sp.y-152.));
                float area = 1.-smoothstep(-2.,1.,head+.55*medium);
                float runs = sin(1.09*sp.x+.35*broad);
                float rows = 1.-smoothstep(.65,3.,fwidth(sp.x));
                diffuseColor.rgb *= mix(vec3(1.),vec3(.92,1.12,.87)
                    * (1.+rows*(.056*runs+.035*sin(sp.x*.26))+.08*(broad-.5)),area);
                // The two reed beds have ochre margins along their narrow islands.
                float marsh = max(abs(sp.x+47.)-6.85,max(-82.-sp.y,sp.y-16.));
                float sedge = (1.-smoothstep(-.7,.65,marsh+.74*(medium-.5)))
                    *smoothstep(3.,6.,abs(sp.y+26.6));
                diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.39,.272,.087)*(.68+.65*thatch),.74*sedge);
                // Bare soil against the long outside wall, fading into the mown verge.
                float strip = abs(sp.x+212.29)+.17*thatch+.27*medium;
                float wallFoot = (1.-smoothstep(.39,.89,strip))*smoothstep(-135.,-133.,sp.y)
                    *(1.-smoothstep(-47.,-44.,sp.y));
                diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.18,.129,.072)*(.76+.56*thatch),wallFoot);
                // The long trial meadow has a darker headland, including
                // the inset at the silo apron. Rows turn along the margins.
                if (sp.x> -192. && sp.x< -121. && sp.y> -138. && sp.y< -53.) {
                    float west = sp.x + mix(179.107,185.65,clamp((-sp.y-81.386)/17.818,0.,1.));
                    float east = min(-123.94-sp.x,max(-135.6-sp.x,-103.18-sp.y));
                    float south = sp.y+135.24-max(0.,sp.x+174.1)*.204;
                    vec2 margin = vec2(min(west,east),min(south,-55.4-sp.y));
                    vec2 q = 6.-margin;
                    float edge = 6.-length(max(q,0.))-min(max(q.x,q.y),0.);
                    float bank = 1.-smoothstep(.26,1.3,abs(edge-2.64+.42*(medium-.5)+.28*thatch));
                    float strips = sin(1.42*(sp.x+.08*medium));
                    diffuseColor.rgb *= 1.+.056*strips*smoothstep(2.,5.,edge);
                    diffuseColor.rgb *= mix(vec3(1.),vec3(.46,.61,.53),bank*(.58+.52*thatch));
                }
                ` : kind === 'ploughed' || kind === 'plot' ? `
                float crossRow = dot(sp,vec2(.94,.342)) + medium*.19;
                float ridges = cos(crossRow*13.);
                float visibleRows = 1.-smoothstep(.08,.38,fwidth(crossRow));
                diffuseColor.rgb *= .78 + broad*.24 + medium*.15 + ridges*.14*visibleRows;
                ` : `
                float fine=surfaceNoise(sp*2.3+7.1);
                diffuseColor.rgb*=.88 + broad*.16 + medium*.09 + fine*.025;
                `}`);
        if (verge) finishVerge(shader, kind);
    };
    material.customProgramCacheKey = () => 'campus-landscape-v14-' + kind;
    materials.set(kind, material);
    return material;
}

export function outdoorSurfaceKind(name) {
    if (name === 'Campus_Floors_Barns_MeetRetainingConcrete') return 'castConcrete';
    if (name === 'Campus_Floors_PavingReceptie') return null;
    if (/^Campus_Floors_Paving/.test(name)) return 'concrete';
    if (/^grasswall/i.test(name)) return 'bank';
    if (/^Campus_(Floors_(Grass|Ground)|Banks_Lawn)/.test(name)) return 'lawn';
    return null;
}

export function reedMaterial() {
    if (materials.has('reeds')) return materials.get('reeds');
    const material=new T.MeshLambertMaterial({name:'Campus landscape reeds',side:T.DoubleSide});
    material.userData.keepStandard=true;
    material.userData.landscapeSurface=true;
    material.onBeforeCompile=shader=>{
        shader.uniforms.reedRoot={value:linear(LANDSCAPE_PALETTE.reedRoot)};
        shader.uniforms.reedTip={value:linear(LANDSCAPE_PALETTE.reedTip)};
        shader.vertexShader=shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vReedHeight;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvReedHeight=1.0-uv.y;')
            .replace('#include <defaultnormal_vertex>', '#include <defaultnormal_vertex>\ntransformedNormal=normalize(transformedNormal*.25 + mat3(viewMatrix)*vec3(0.,.75,0.));');
        shader.fragmentShader=shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vReedHeight;\nuniform vec3 reedRoot;\nuniform vec3 reedTip;')
            .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb*=mix(reedRoot,reedTip,smoothstep(.02,.55,vReedHeight));')
            // Thin blades transmit light; viewing the back must not turn them black.
            .replace('( gl_FrontFacing ) ? vLightFront : vLightBack', 'vLightFront')
            .replace('( gl_FrontFacing ) ? vIndirectFront : vIndirectBack', 'vIndirectFront')
            // Opaque draw: alpha carries a vegetation tag to the ink pass, not transparency.
            .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a=0.5;');
    };
    material.customProgramCacheKey=()=> 'campus-reed-palette-v1';
    materials.set('reeds',material);return material;
}

/** Resolve both the baked campus materials and the legacy site extension. */
export function siteLandscapeMaterial(material) {
    const name = material.name;
    if (/^DC_Floor_Klinker/.test(name)) {
        const paving = landscapeMaterial('klinker');
        paving.map = material.map;
        paving.normalMap = material.normalMap;
        paving.normalScale.copy(material.normalScale);
        paving.color.copy(material.color);
        paving.roughness = material.roughness;
        return paving;
    }
    if (/^Site_Ground_Lawn_.*_Light$/.test(name)) return landscapeMaterial('meadowLight');
    if (/^Site_Ground_Lawn_.*_Dark$/.test(name)) return landscapeMaterial('meadowDark');
    if (/^Site_Ground_(Lawn|Dike)/.test(name)) return landscapeMaterial('lawn');
    if (/^Site_Ground_(Apron|LagoonYard)$/.test(name)) return landscapeMaterial('concrete');
    if (name === 'Site_Ground_Concrete' || /^DC_Bank_Paving/.test(name)) return landscapeMaterial('castConcrete');
    const canopy = /^Site_Ground_Leaves_([0-2])$/.exec(name);
    if (canopy) return landscapeMaterial('canopy' + canopy[1]);
    if (/^Site_Ground_Ploughed/.test(name)) return landscapeMaterial('ploughed');
    if (/^Site_Ground_Plot/.test(name)) return landscapeMaterial('plot');
    if (/^Site_Ground_Track/.test(name)) return landscapeMaterial('soil');
    if (name === 'Site_Ground_LagoonCover') return landscapeMaterial('cover');
    if (/^Site_Ground_Reed/.test(name)) return reedMaterial();
    return material;
}
