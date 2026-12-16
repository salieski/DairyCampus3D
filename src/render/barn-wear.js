import { bindFarmDetail } from './farm-detail.js';
import { THREE as T } from '../lib/three.js';
import { FLOOR_NOISE, NOISE } from './landscape-materials.js';

// Both shells have a thin concrete lining which crosses the brickwork on
// tapered faces. Project one continuous finish on the pair, in metres.
const plinth = `
    vec3 n = normalize(cross(dFdx(vSurfaceWorld), dFdy(vSurfaceWorld)));
    float h = vSurfaceWorld.y;
    bool end = abs(n.z)>abs(n.x);
    vec2 wall = vec2(end ? p.x : p.y, h);
    float fleck = surfaceNoise(wall*42.);
    float stain = surfaceNoise(wall*vec2(4.,1.4))*.55 + surfaceNoise(wall*.78)*.45;
    vec3 cement = vec3(.38,.363,.335)*(.65+.48*stain+.18*fleck);
    cement *= 1.-.44*(1.-smoothstep(.0,.44,h+.31*(stain-.52)+.08*fleck));
    bool outside = end ? (p.y > -3. && n.z>0. || p.y < -134. && n.z<0.)
                       : (p.x < -211. && n.x<0. || p.x > -195. && n.x>0.);
    vec2 course = wall / vec2(.218,.073);
    course.x += mod(floor(course.y),2.)*.5;
    vec2 edge = abs(fract(course)-.5);
    vec2 aa = fwidth(wall)/vec2(.218,.073);
    vec2 mortar = smoothstep(vec2(.478,.435)-aa*.5,vec2(.478,.435)+aa*.5,edge);
    vec3 brick = vec3(.31,.135,.087)*(.56+.36*surfaceHash(floor(course))+.28*stain+.18*fleck);
    diffuseColor.rgb = outside ? mix(brick,cement,max(mortar.x,mortar.y)*.71) : cement;
`;

const floorWear = `
    float blotch = surfaceNoise(p*.47);
    float drag = surfaceNoise(p*vec2(6.,.88)+blotch*.44);
    vec4 stone = texture2D(farmDetail,p*.86);
    float grit = texture2D(farmDetail,p*.15).r;
    float micro = 1.-smoothstep(.014,.085,length(fwidth(p)));
    float muck = .37*blotch+.32*drag+.31*surfaceNoise(p*3.4+grit*.38);
    float speckle = stone.r-.5;
    float slurry = smoothstep(.52,.77,muck+.10*(grit-.5)*micro+.17*speckle);
    float wheel = abs(abs(lane+.17*blotch-.09)-.93);
    float track = (1.-smoothstep(.09,.27,wheel))*(.16+.42*drag);
    vec3 cement = vec3(.365,.347,.304)*(.52+.33*blotch+.32*drag+.36*(grit-.5)*micro);
    cement *= 1.-track*.65+.39*speckle+.16*(stone.g-.5);
    // Fine longitudinal broom marks disappear under mip filtering.
    cement *= .94+.12*texture2D(farmDetail,p*vec2(.88,.072)).a;
    cement = mix(cement,vec3(.102,.071,.036),slurry*.64);
    float groove = abs(fract(p.y/.154)-.5);
    float slot = (1.-smoothstep(.055,.108,groove))*(1.-smoothstep(.03,.13,fwidth(p.y)));
    float panelEdge = abs(fract((p.x+.41*mod(floor(p.y/1.85),2.))/.82)-.5);
    slot *= 1.-smoothstep(.404,.462,panelEdge);
    vec3 slats = mix(cement*.67,vec3(.072,.048,.023),.21+.72*slurry)*(1.-slot*.78);
    vec3 straw = mix(vec3(.20,.126,.055),vec3(.62,.44,.177),drag*.57+grit*.43);
    straw *= .91-.53*slurry+.82*stone.b;
    diffuseColor.rgb = bedding ? straw : (pen ? slats : cement);
    float verge = smoothstep(1.13,2.38,abs(lane)+.52*(drag-.5));
    float sweep = (1.-smoothstep(.0,.32,wheel))*.76;
    float crumbs = clamp(stone.b*1.6+.17*(grit-.5),0.,1.);
    if (!pen && !bedding) {
        // Narrow broom grooves and paired tyre marks soften into the slab at distance.
        float lineDist = abs(fract((p.y+.04)/4.)-.5)*4.;
        float joint = (1.-smoothstep(.005,.013+fwidth(p.y),lineDist))*micro;
        float smudge = texture2D(farmDetail,vec2(p.x*1.85,p.y*.16)).a;
        diffuseColor.rgb *= 1.-.26*joint-.14*sweep*smudge;
        float fringe = verge*(1.-sweep);
        diffuseColor.rgb *= 1.-fringe*(.16+.2*slurry);
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.46,.314,.142),crumbs*(.14+.83*fringe));
    }
`;

// Streaks follow gravity on the upright panels and traffic on the floor.
// Project in world metres so the material continues across tile boundaries.
const farmWear = `
    vec3 face = abs(normalize(cross(dFdx(vSurfaceWorld),dFdy(vSurfaceWorld))));
    float height = vSurfaceWorld.y;
    vec2 uv = face.y>.6 ? p : vec2(face.x>face.z ? p.y:p.x,height);
    float broad = surfaceNoise(uv*.74);
    float streak = surfaceNoise(uv*vec2(7.5,1.3)+broad*.5);
    float detail = 1.-smoothstep(.024,.13,length(fwidth(uv)));
    float dust = (surfaceNoise(uv*38.)-.5)*detail;
    float soil = smoothstep(.47,.81,.45*broad+.29*streak+.26*surfaceNoise(uv*3.)+.13*dust);
    float kick = 1.-smoothstep(.02,.58,height+.38*(streak-.5)+.12*dust);
    vec3 aggregate = vec3(.34,.322,.283)*(.71+.31*broad+.21*streak+.34*dust);
    vec3 panel = mix(aggregate,vec3(.112,.076,.042),(.21+.55*soil)*kick+.17*soil);
`;

function finishCode(kind) {
    if (kind === 'oak') return `
        vec2 uv = vec2(p.x+p.y, vSurfaceWorld.y);
        float knot = surfaceNoise(uv*vec2(12.,2.8));
        float grain = surfaceNoise(uv*vec2(121.,6.) + knot*2.7);
        diffuseColor.rgb = mix(originalSlab,vec3(.86,.694,.477),.48)*(.86+.17*grain+.13*knot);
    `;
    if (kind === 'carpet') return `
        float tuft = surfaceNoise(p*235.);
        diffuseColor.rgb *= .76+.38*tuft+.09*surfaceNoise(p*6.);
    `;
    if (kind === 'rotary') return farmWear + `
        float radius = length(p-vec2(-138.05,7.));
        float splash = 1.-smoothstep(8.42,9.21,radius+.42*(broad-.5)+.1*dust);
        vec3 resin = vec3(.24,.277,.32)*(.76+.3*broad+.58*dust);
        diffuseColor.rgb = mix(resin,vec3(.098,.071,.044),clamp(.53*soil+splash*(.36+.4*streak),0.,.9));
    `;
    if (kind === 'parlour' || kind === 'service') return farmWear + `
        float joint = abs(fract(uv.x/1.23)-.5);
        float tide = 1.-smoothstep(.0,.32,height+.18*streak-.1*broad);
        vec3 plaster = ${kind==='service' ? 'vec3(.785,.736,.628)' : 'vec3(.37,.347,.319)'};
        diffuseColor.rgb = plaster*(.84+.24*streak+.19*dust-.16*soil);
        diffuseColor.rgb *= 1.-(.22+.39*soil)*tide-.26*kick*soil-.13*smoothstep(.494,.5,joint)*detail;
    `;
    if (kind === 'ribbed') return farmWear + `
        float ribs = cos(uv.x*46.)*(1.-smoothstep(.025,.11,fwidth(uv.x)));
        diffuseColor.rgb=vec3(.51,.515,.498)*(.81+.16*streak+.11*dust+.18*ribs-.13*soil);
    `;
    if (kind === 'precast') return farmWear + `diffuseColor.rgb = panel;`;
    if (kind === 'zinc' || kind === 'hardware') return `
        float h = vSurfaceWorld.y;
        vec2 uv = vec2(p.x+.71*p.y,h+.37*p.x-.43*p.y);
        vec4 crystal = texture2D(farmDetail,uv*2.15);
        vec4 spots = texture2D(farmDetail,uv*.19);
        float base = 1.-smoothstep(.01,.43,h+.13*(spots.g-.5));
        float splash = smoothstep(.58,.93,spots.g*.56+crystal.r*.23+spots.a*.21);
        float oxide = (.07+.49*base)*splash+.24*base;
        ${kind==='hardware' ? 'oxide *= smoothstep(.03,.17,h);' : ''}
        vec3 zinc = mix(diffuseColor.rgb,vec3(.39,.433,.445),${kind==='hardware'?'.14':'.48'});
        zinc *= .98+.44*(crystal.g-.5)+.20*(crystal.r-.5)+.19*(spots.g-.5);
        zinc = mix(zinc,vec3(.117,.075,.039),oxide);
        ${kind==='hardware' ? `
        // Preserve the rubber tyres, indicators and painted details in mixed batches.
        float chroma = max(abs(diffuseColor.r-diffuseColor.g),abs(diffuseColor.g-diffuseColor.b));
        float bare = smoothstep(.025,.107,diffuseColor.g)*(1.-smoothstep(.07,.17,chroma));
        diffuseColor.rgb = mix(diffuseColor.rgb,zinc,bare);` : 'diffuseColor.rgb = zinc;'}
    `;
    if (kind === 'sacks') return farmWear + `
        diffuseColor.rgb *= .69+.28*streak+.27*dust-.32*kick;
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.19,.132,.071),soil*(.09+.37*kick));
    `;
    if (kind === 'sand' || kind === 'litter') return farmWear + `
        float fibres = surfaceNoise(uv*vec2(45.,9.)+broad*4.);
        diffuseColor.rgb = mix(vec3(.215,.126,.046),vec3(.64,.453,.218),
            clamp(.33*broad+.24*streak+.43*fibres+.32*dust,0.,1.))*(1.-.52*soil);
    `;
    if (kind === 'feed' || kind === 'barnSlab') return farmWear + `
        float lane = p.x+93.2;
        bool pen = abs(lane)>3.36 && p.y> -69.9 && p.y< -28.65;
        bool bedding = false;
        ${floorWear}
        if (p.y < -70.03 && !pen) diffuseColor.rgb = mix(diffuseColor.rgb,aggregate,.36);
        if (face.y<.6 || height>.16) diffuseColor.rgb = panel;
        else {
            float seam = min(abs(fract(p.x/3.5)-.5),abs(fract(p.y/4.)-.5));
            diffuseColor.rgb *= 1.-.24*(1.-smoothstep(.001,.007,seam))*detail;
            diffuseColor.rgb *= 1.-.34*(1.-smoothstep(.03,.54,abs(abs(lane)-1.9)))*(.4+streak);
        }
        // Dry chopped ration builds up against the weighers. The centre
        // is swept by two wheels and flecked with loose chaff.
        if (height<.16 && face.y>.6 && p.y> -69.96 && p.y< -28.65 && abs(lane)<2.57) {
            float chaff = surfaceNoise(vec2(p.x*52.+p.y*19.,p.y*17.)+drag);
            float bed = smoothstep(1.38,2.1,abs(lane)+.27*(grit-.5));
            vec3 meal = mix(vec3(.32,.213,.114),vec3(.62,.472,.279),.46*drag+.54*blotch);
            meal *= 1.+(.74*(chaff-.5)+.46*dust)*micro-.38*track-.24*soil;
            diffuseColor.rgb = meal*(1.-bed*.32);
        }
        ${kind==='barnSlab' ? 'if (p.x< -113.45 || p.x> -72.92 || p.y< -92.6 || p.y> -23.51) diffuseColor.rgb = originalSlab;' : ''}
    `;
}

export function barnFinish(kind) {
    const m = new T.MeshStandardMaterial({side:T.DoubleSide, roughness:.88});
    m.name = 'Campus barn ' + kind;
    m.userData.keepStandard = m.userData.authoredSurface = true;
    const metal = kind === 'zinc' || kind === 'hardware';
    if (metal) {
        m.roughness=kind==='hardware' ? .67 : .54;
        m.metalness=.19;
        m.vertexColors=kind==='hardware';
    }
    const zones = kind === 'practice' ? `
        float lane = abs(p.x)-9.24;
        bool pen = abs(lane)>2.57;
        bool bedding = false;
    ` : `
        float lane = p.x+209.67;
        bool bedding = p.x>-205.44 && p.x< -190.04 && p.y> -39.93 && p.y< -18.93;
        float fence = p.y < -87.63 ? -207.49 : -205.845;
        bool crossing = p.y > -75.43 && p.y < -63.93;
        if (crossing) fence = -207.49;
        bool pen = p.x>fence && p.x< -194.7 && p.y< -45. && p.y> -132.;
    `;
    const feedStrip = `
        // Diffuse spill on the concrete from the two runs of light fittings.
        float run = p.y < -44.3 ? 1. : 0.;
        float startZ = mix(-41.9,-133.7,run);
        float spacing = mix(37.9/7.,89.4/17.,run);
        vec2 pool = vec2((p.x+209.55)*.46, (fract((p.y-startZ)/spacing)-.5)*spacing*.54);
        float spill = max(0.,1.-dot(pool,pool)*.49)*step(startZ,p.y)*step(p.y,mix(-4.,-44.3,run));
        diffuseColor.rgb *= 1.+vec3(.32,.29,.21)*spill*spill;
        float contact = abs(p.x-(p.y > -42. ? -205.445 : fence));
        diffuseColor.rgb *= .76+.24*smoothstep(.03,.46,contact+.09*drag);
        float carts = max(abs(p.x+196.105)-2.36,abs(p.y+17.73)-1.12);
        diffuseColor.rgb *= .47+.53*smoothstep(-.32,.42,carts+.38*(blotch-.5)+.19*(grit-.5));
        // Worn blue coating just outside the two nursery intake bins.
        float blue = max(abs(p.x+206.67)-1.21,abs(p.y+21.64)-2.64);
        float flake = smoothstep(.3,.55,.44*blotch+.36*drag+.2*grit+.29*speckle);
        float border = 1.-smoothstep(-.05,.05,blue+.055*(grit-.5));
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.29,.393,.447)*(.85+.28*stone.r),
            border*flake*(1.-.72*slurry));
        float distanceToRail = fence-p.x;
        if (!crossing && p.y< -45. && p.y> -132. && distanceToRail>0. && distanceToRail<1.46) {
            float paint = smoothstep(.2,.52,grit*.28+drag*.47+blotch*.25);
            vec3 lime = vec3(.42,.52,.57)*(.76+.28*drag+.32*(grit-.5)*micro);
            diffuseColor.rgb = mix(cement,lime,paint*(1.-.7*slurry)*(.92+.26*speckle));
            diffuseColor.rgb *= .58+.42*smoothstep(.04,.44,distanceToRail);
            diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.235,.144,.063),crumbs*.92);
        }
    `;
    const finish = finishCode(kind) || (kind === 'plinth' ? plinth : zones + floorWear + (kind === 'meet' ? feedStrip : ''));
    const floor = finish.includes(floorWear);
    m.customProgramCacheKey = () => 'barn-wear-' + kind;
    m.onBeforeCompile = shader => {
        shader.vertexShader = 'varying vec3 vSurfaceWorld;\n' + shader.vertexShader.replace('#include <project_vertex>',
            `#include <project_vertex>
            vec4 surfacePosition = vec4(transformed,1.);
            #ifdef USE_INSTANCING
                surfacePosition = instanceMatrix*surfacePosition;
            #endif
            vSurfaceWorld=(modelMatrix*surfacePosition).xyz;`);
        const chunk = metal ? '#include <color_fragment>' : '#include <map_fragment>';
        shader.fragmentShader = (floor ? FLOOR_NOISE : NOISE) + shader.fragmentShader.replace(chunk, (metal ? chunk+'\n' : '') +
            'vec2 p=vSurfaceWorld.xz; vec3 originalSlab=diffuseColor.rgb;\n' + finish);
        if (metal || floor) bindFarmDetail(shader);
        if (metal) shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',
            '#include <roughnessmap_fragment>\nroughnessFactor += .18*oxide+.13*(crystal.g-.5);');
    };
    return m;
}

export function finishBarnSurfaces(root) {
    const base = barnFinish('plinth'), floor = barnFinish('meet');
    const hardware = barnFinish('hardware');
    const finishes = new Map();
    function weather(m) {
        const name = m.name;
        const kind = /^DC_Stal_(Concrete|Alley|AlleyTrack|HallFloor|White)$/.test(name) ? 'feed'
            : name === 'DC_Receptie_WhiteOak' ? 'oak'
            : name === 'DC_Receptie_Navy' ? 'carpet'
            : name === 'DC_Stal_Sandbed' ? 'sand'
            : name === 'DC_Stal_Straw' ? 'litter'
            : /^DC_Stal_Bag/.test(name) ? 'sacks'
            : /^(DC_Stal_Steel|DC_MelkMeet_(InteriorSteel|Galvanized))/.test(name) ? 'zinc'
            : name === 'Material_33.003' ? 'barnSlab' : null;
        if (!kind || m.userData.authoredSurface) return m;
        if (!finishes.has(m)) {
            const next = barnFinish(kind);
            next.color.copy(m.color);
            if (kind === 'sacks') next.color.lerp(new T.Color(.26,.205,.135),.27);
            finishes.set(m,next);
        }
        return finishes.get(m);
    }
    root.traverse(mesh => {
        if (!mesh.isMesh) return;
        const name = mesh.name;
        if (/^Meetstal · (livestock crossing|covered cattle races|mobile calf pens|twin feed silos)$/.test(name))
            mesh.material = hardware;
        if (name === 'Campus_Floors_Barns_MelkRotary') mesh.material = barnFinish('rotary');
        if (name === 'Campus_Interior_Melk_HoldingWall') mesh.material = barnFinish('precast');
        if (name === 'Campus_Walls_Meet_InnerConcrete') mesh.material = base;
        if (name === 'Campus_Floors_Barns_MeetConcrete') mesh.material = floor;
        if (name === 'Receptie_Interior_Furnishing' || name === 'Campus_Interior_Receptie_Solid' ||
            /^Campus_(Interior_Stal_(Voeding|Melk|Innovatie|Meet)|Interior_Melk_(HoldingFences|RotaryWall)|Floors_Barns(_Voeding_Hall)?$)/.test(name))
            mesh.material = Array.isArray(mesh.material) ? mesh.material.map(weather) : weather(mesh.material);
        if (!Array.isArray(mesh.material)) return;
        if (/^Campus_Building_Sheds_Campus\.?00[467]$/.test(name))
            mesh.material = mesh.material.map(m => m.name === 'DC_RedBrick' ? base : m);
        if (name === 'Campus_Interior_Stal_Meet' || name === 'Campus_Floors_Barns')
            mesh.material = mesh.material.map(m => /^(DC_MelkMeet_Concrete|DC_Stal_Straw)$/.test(m.name) ? floor : m);
    });
}
