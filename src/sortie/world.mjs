import * as T from 'three'

// Stage coordinates are metres, -Z is forward. All scenery is generated here.
const TAU = Math.PI * 2
const smooth = (a, b, x) => T.MathUtils.smoothstep(x, a, b)
function randomSource(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

// A tiny periodic field shared by clouds, planetary albedo and sea reflections.
function makeGrain(rand) {
  const data = new Uint8Array(256 * 256 * 4)
  for (let i = 0; i < data.length; i++) data[i] = rand() * 256
  const map = new T.DataTexture(data, 256, 256, T.RGBAFormat)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.magFilter = map.minFilter = T.LinearFilter
  map.needsUpdate = true
  return map
}

const atmosphere = `
  uniform sampler2D grain;
  uniform float clock, orbit, sea, coarse;
  uniform vec3 sun;
  varying vec3 v;
  vec2 noiseLayers(vec2 p) {
    vec2 n = texture2D(grain, p).rg * .52;
    n += texture2D(grain, p*2.03+.33).ba * .27;
    n += texture2D(grain, p*4.12-.17).rg * .14;
    if (coarse<.5) n += texture2D(grain,p*8.25).ba * .07;
    else n += .035;
    return n;
  }
`

const skyShader = atmosphere + `
  uniform float region;
  // Several pinpoints sit in a single diffuse halo. Their angular size is
  // fixed, so an approaching meteor cannot be mistaken for one of them.
  float glint(vec2 p) {
    float r2 = dot(p,p);
    float inner = .75/(1.+r2*34000.) + .93*(1.-smoothstep(.000001,.000007,r2));
    float rays = max(0.,1.-min(abs(p.x),abs(p.y))*1400.);
    return inner+.5*rays*max(0.,1.-r2*5400.);
  }
  vec3 stardust(vec2 p, vec2 seed, vec3 hue) {
    vec2 q = p-seed;
    float glow = .24/(1.+dot(q,q)*232.);
    if (dot(q,q)>.015) return hue*glow;
    float cluster = glint(q)+.52*glint(q+vec2(.029,.017))+.35*glint(q-vec2(.043,.01));
    return (hue+.24)*cluster+hue*glow;
  }
  void main() {
    vec3 d = normalize(v);
    float h = d.y + orbit*.48;
    float r = length(d-sun);
    vec3 edge = mix(vec3(1.,.66,.38),vec3(1.,.87,.64),sea);
    vec3 middle = mix(vec3(.85,.32,.24),vec3(.39,.69,.84),sea);
    vec3 high = mix(vec3(.25,.12,.31),vec3(.085,.24,.51),sea);
    vec3 col = mix(edge,middle,smoothstep(-.065,.16,h));
    col = mix(col,high,smoothstep(.06,.38,h));
    if (orbit < 1.) {
      vec2 p = vec2(d.x*.061-clock*.00022, d.y*.30+.31)/(abs(d.y)+.28);
      vec2 cloud = noiseLayers(p);
      float mist = smoothstep(.47,.69,cloud.x*.74+cloud.y*.26);
      col = mix(col, mix(vec3(1.,.68,.49),vec3(1.,.98,.9),sea),
        mist*(.42+.47*sea)*smoothstep(-.035,.085,d.y));
      col += vec3(1.,.62,.27) * (.4*exp(-r*6.)+.42*exp(-r*24.));
      col = mix(col,vec3(1.,.985,.83),1.-smoothstep(.042,.044,r));
    }
    if (orbit > 0.) {
      vec2 p = d.xy/max(.1,-d.z);
      // Preserve low contrast behind the reticle and shield projectiles.
      float wings = smoothstep(.115,.45,length((p+vec2(0.,.09))*vec2(1.,1.45)));
      vec3 broad = vec3(.33,.125,.61), filament = vec3(.91,.29,.57);
      vec2 knot = vec2(.428,.089);
      if (region>3.5) {
        broad = vec3(.055,.21,.52); filament = vec3(.19,.86,.94);
        knot = vec2(-.414,.065);
      }
      if (region>4.5) {
        broad = vec3(.23,.083,.45); filament = vec3(.99,.40,.33);
        knot = vec2(-.43,-.247);
      }
      if (region>5.5) {
        broad = vec3(.083,.17,.45); filament = vec3(.34,.57,.97);
        knot = vec2(-.363,.064);
      }
      vec2 q = p-knot;
      float slope = region>3.5 && region<5.5 ? -.31 : .38;
      q.y -= slope*q.x+.04*sin(q.x*6.3);
      vec2 drift = vec2(clock*.00008,0.);
      vec2 wisps = noiseLayers(q*vec2(.026,.047)+vec2(.184,.772)+drift);
      vec2 clouds = noiseLayers(q*vec2(.091,.21)+wisps*.022+.33);
      float ridge = q.y + .245*(wisps.y-.5) + .048*(clouds.x-.5);
      float band = exp(-abs(ridge)*6.);
      float veil = smoothstep(.25,.83,.68*wisps.x+.32*clouds.x);
      float strands = smoothstep(.46,.79,.66*clouds.y+.34*wisps.y);
      vec3 space = vec3(.013,.023,.064);
      space += (.14+.86*wings)*((.08+.79*band)*broad*veil
        + (.12+.65*band)*filament*strands*max(.10,veil));
      space += wings*stardust(p,knot,vec3(.48,.73,1.));
      if(coarse<.5)
        space += wings*stardust(p,vec2(-knot.x*.95,-.273),vec3(.98,.61,.43))*.63;
      float limb = smoothstep(-.08,.16,d.y+(orbit-.38)*.94);
      col = mix(col,space,smoothstep(0.,.82,orbit)*limb);
      col += vec3(.1,.28,.42)*exp(-abs(h-.05)*22.)*(1.-orbit);
    }
    gl_FragColor = vec4(pow(max(col,vec3(0.)),vec3(2.2)),1.);
    #include <colorspace_fragment>
  }
`

const planetShader = atmosphere + `
  uniform float earth;
  varying vec3 face, viewer;
  float coast(vec2 p, vec2 center, vec2 axes) {
    vec2 q = (p-center)/axes;
    return 1.-dot(q,q);
  }
  void main() {
    vec3 n = normalize(v);
    vec3 facing = normalize(face);
    float rim = 1. - clamp(dot(normalize(viewer),facing),0.,1.);
    vec3 glow, surface;
    if (earth>.5) {
      // Angular coordinates keep a coherent coast from limb to limb. Large
      // landforms, ragged shores and cloud bands move at independent scales.
      vec2 a = vec2(atan(n.x,n.z)+.14,asin(clamp(n.y,-1.,1.)));
      vec2 shelf = noiseLayers(a*.018+vec2(.31,.21));
      vec2 shore = noiseLayers(a*.086+vec2(.77,.23));
      vec2 p = a+.24*(shelf-.5)+.066*(shore-.5);
      float mass = coast(p,vec2(.24,.275),vec2(.52,.34));
      mass = max(mass,coast(p,vec2(.44-.14*p.y,-.14),vec2(.244,.466)));
      mass = max(mass,coast(p,vec2(.709,.012),vec2(.15,.17)));
      mass = max(mass,coast(p,vec2(.801,-.36),vec2(.045,.133)));
      mass = max(mass,coast(p,vec2(.83,.338),vec2(.188,.182)));
      mass = max(mass,coast(p,vec2(1.41,.917),vec2(1.23,.445)));
      mass = max(mass,coast(p,vec2(.144,.86),vec2(.248,.145)));
      mass = max(mass,coast(p,vec2(-1.05-.44*p.y,-.28),vec2(.29,.62)));
      vec3 seaBlue = mix(vec3(.018,.094,.32),vec3(.025,.32,.69),shelf.y);
      vec3 basin = mix(seaBlue,vec3(.052,.62,.76),smoothstep(-.23,.018,mass));
      float desert = smoothstep(.02,.30,p.y+shore.x*.071)*(1.-smoothstep(.56,.8,p.y));
      vec3 land = mix(vec3(.054,.23,.14),vec3(.68,.49,.294),desert);
      land *= .68+.63*shelf.x+.21*shore.y;
      surface = mix(basin,land,smoothstep(-.007,.026,mass));
      vec2 air = a+vec2(.003*clock,.13*sin(a.x*4.7+a.y*1.7));
      vec2 whirl = air-vec2(-.39,-.32);
      float spin = 4.3*exp(-dot(whirl,whirl)*12.);
      air += mat2(cos(spin)-1.,sin(spin),-sin(spin),cos(spin)-1.)*whirl;
      vec2 front = noiseLayers(air*vec2(.012,.049)+.72);
      vec2 vapor = noiseLayers(air*vec2(.07,.16)+front*.011);
      float cover = smoothstep(.519,.71,front.r*.6+vapor.g*.4);
      float polar = smoothstep(1.1,1.39,abs(p.y));
      surface = mix(surface,vec3(.87,.925,1.),max(cover*.94,polar));
      surface += vec3(.019,.071,.144)*(1.-cover);
      glow = vec3(.15,.55,1.);
    } else {
      vec2 p = n.xy*.073+n.z*vec2(.021,.043)+.62;
      vec2 land = noiseLayers(p);
      vec2 detail = noiseLayers(p*3.3+.003*land);
      float lat = abs(n.y+.035*detail.y);
      float dune = land.x*.55+land.y*.22+detail.x*.23;
      surface = mix(vec3(.31,.096,.074),vec3(1.,.57,.255),smoothstep(.24,.72,dune));
      float rift = abs(n.y+.13+.14*sin(n.x*3.6)+.065*(detail.y-.5));
      surface *= .69+.31*smoothstep(.003,.038,rift);
      surface = mix(surface,vec3(.96,.78,.57),smoothstep(.84,.93,lat));
      glow = vec3(1.,.42,.17);
    }
    float day = dot(facing,normalize(vec3(mix(.8,-.79,earth),.49,.27)));
    float light = smoothstep(-.32,.45,day);
    vec3 col = surface*(.075+light*.94)+vec3(.018,.026,.065)*(1.-light);
    col += glow*(.018+.23*rim*rim+pow(rim,8.)*.67)*(.25+.75*light);
    gl_FragColor = vec4(pow(col,vec3(2.2)),1.);
    #include <colorspace_fragment>
  }
`

const waterShader = atmosphere + `
  uniform vec2 splash;
  void main() {
    vec3 eye = normalize(cameraPosition - v);
    vec2 p = vec2(v.x*.004,v.z*.013);
    vec2 swell = noiseLayers(p+vec2(.006,.023)*clock);
    vec2 chop = texture2D(grain,p*4.2-vec2(.011,.021)*clock).rg;
    vec3 normal = normalize(vec3((swell.x-.5)*.38,1.,(swell.y-.5)*.29+(chop.y-.5)*.09));
    vec3 ray = reflect(-eye,normal);
    float shine = max(0.,dot(ray,sun));
    vec3 col = mix(vec3(.022,.17,.26),vec3(.035,.59,.61),swell.x);
    col += vec3(.09,.105,.15)*pow(1.-max(0.,eye.y),4.);
    col += vec3(1.,.82,.53)*(.43*pow(shine,38.)+1.5*pow(shine,360.));
    col += .31*smoothstep(.73,.87,swell.y*.7+chop.x*.3);
    col = mix(col,vec3(.86,.82,.72),smoothstep(55.,410.,-v.z)*.88);
    vec2 local = v.xz-vec2(splash.x,0.);
    float shadow = exp(-dot(local,local)*.17)*smoothstep(0.,4.,splash.y);
    col *= 1.-.52*shadow;
    if (splash.y>3.55) {
      float t = splash.y-3.55;
      float foam = swell.x*.65+chop.x*.35;
      float width = 1.3+max(0.,local.y)*.51;
      float trail = (1.-smoothstep(.12,1.7,abs(abs(local.x)-width+foam*.78)))
        * smoothstep(-1.,2.,local.y)*(1.-smoothstep(8.,15.,local.y));
      float r = length(local*vec2(1.,.84))+foam*.93;
      float ripple = 1.-smoothstep(.09,.8,abs(r-1.2-t*3.2));
      float bubbles = smoothstep(.0,.64,t)*(trail+ripple*(1.-smoothstep(1.2,2.55,t)));
      col = mix(col,vec3(.84,1.,.98),clamp(bubbles*(.4+foam),0.,.95));
    }
    gl_FragColor = vec4(pow(col,vec3(2.2)),1.);
    #include <colorspace_fragment>
  }
`

function skyAndSea(scene, grain, rand) {
  const sun = new T.Vector3(-.32,.119,-1).normalize()
  const uniforms = { grain:{value:grain}, clock:{value:0}, orbit:{value:0}, sea:{value:0},
    coarse:{value:0}, sun:{value:sun}, earth:{value:0}, region:{value:0}, splash:{value:new T.Vector2()} }
  const mesh = (geo, vertex, fragmentShader, side = T.FrontSide) => {
    const m = new T.Mesh(geo, new T.ShaderMaterial({ uniforms, side, depthWrite: side !== T.BackSide,
      vertexShader: 'varying vec3 v;\n'+vertex, fragmentShader }))
    scene.add(m)
    return m
  }
  const sky = mesh(new T.SphereGeometry(780,32,18), `
    void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
  `, skyShader, T.BackSide)
  // Render distant sky last among opaque meshes to let closer surfaces reject pixels.
  sky.renderOrder = 20
  const globe = mesh(new T.SphereGeometry(1,72,44), `
    varying vec3 face, viewer;
    void main() {
      v=normal; face=mat3(modelMatrix)*normal;
      viewer = cameraPosition-(modelMatrix*vec4(position,1.)).xyz;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }
  `, planetShader)
  const sea = mesh(new T.PlaneGeometry(950,740,116,126).rotateX(-Math.PI/2), `
    uniform float clock;
    void main() {
      vec3 p = position;
      p.y += sin(p.z*.37+clock*2.)*.092+sin(p.x*.52+p.z*.33-clock)*.07;
      v = (modelMatrix * vec4(p,1.)).xyz;
      gl_Position = projectionMatrix * viewMatrix * vec4(v,1.);
    }
  `, waterShader)
  sea.position.set(0,-4,-330)

  const points = [], colors = []
  for (let i=0;i<2200;i++) {
    const x = rand()*2.7-1.35
    const y = i%4 ? rand()*1.28-.68 : -.42*x+(rand()-.5)*.24
    const p = new T.Vector3(x,y,-1).setLength(715)
    points.push(p.x,p.y,p.z)
    const luminosity = .07+.91*rand()**5
    colors.push(luminosity*(.6+rand()*.42),luminosity,luminosity*(.8+rand()*.8))
  }
  const starsGeo = new T.BufferGeometry()
  starsGeo.setAttribute('position',new T.Float32BufferAttribute(points,3))
  starsGeo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  const stars = new T.Points(starsGeo,new T.PointsMaterial({size:1.45,sizeAttenuation:false,
    fog:false, depthWrite:false, transparent:true, vertexColors:true, blending:T.AdditiveBlending}))
  scene.add(stars)
  return (camera, chapter, t, elapsed, ending, low, orbit) => {
    const ocean = ending >= 0, earth = chapter >= 4
    uniforms.clock.value = elapsed
    uniforms.splash.value.set(camera.position.x/.64,ending)
    uniforms.sea.value = Number(ocean)
    uniforms.earth.value = Number(earth)
    uniforms.region.value = chapter
    uniforms.orbit.value = orbit
    uniforms.coarse.value = Number(low)
    sky.position.copy(camera.position)
    stars.position.copy(camera.position)
    stars.rotation.z = elapsed*.0016
    stars.visible = orbit > .02
    stars.material.opacity = orbit
    starsGeo.setDrawRange(0,low ? 1150 : 2200)
    sea.visible = ocean
    globe.visible = !ocean && (chapter >= 3 || (chapter===2 && t>8))
    if (!globe.visible) return
    globe.rotation.set(.08, earth ? -.35+.0027*elapsed : elapsed*.009, earth ? .32 : -.23)
    if (earth) {
      const approach = chapter === 4 ? smooth(0,14,t)*.28 :
        chapter === 5 ? .28+smooth(0,12,t)*.29 : .57+smooth(0,24,t)*.43
      globe.position.set(153-approach*46,16-approach*100,-446)
      globe.scale.setScalar(43+approach*105)
    } else {
      globe.position.set(-188-(chapter===3?t*.79:0),chapter===2 ? -388+320*smooth(8,12,t) : -68,-435)
      globe.scale.setScalar(133)
    }
  }
}

// Baked bands of volcanic rock. Each ridge joins its neighbour at the
// same cross-section, and the two halves share geometry across the wrap.
function stone() {
  const positions = [], colors = []
  const tint = new T.Color()
  function tri(a,b,c,color,shade) {
    positions.push(...a,...b,...c)
    tint.set(color).multiplyScalar(shade)
    for (let i=0;i<3;i++) colors.push(tint.r,tint.g,tint.b)
  }
  function quad(a,b,c,d,color,shade=1) {
    tri(a,b,c,color,shade)
    tri(c,d,a,color,shade*.94)
  }
  function build() {
    const g = new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    return new T.Mesh(g,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}))
  }
  return { tri, quad, build }
}

const span = 540
function makeCanyon(scene,rand) {
  const soil = stone()
  soil.quad([-250,0,0],[250,0,0],[250,0,-span],[-250,0,-span],0xa7492d)
  const layers = [
    [14,0,.08,0x913728], [21,1,.21,0xcc6740], [26,5,.42,0xb3482f],
    [29,6,.53,0x842d26], [31,12,.84,0xb4442b], [35,13,1,0xf68a49],
    [36,16,.9,0x61232a], [38,26,1.4,0x92342a], [39,27,1.4,0xd36a35],
    [40,34,1.4,0xb44225], [45,35,1.4,0xee7643], [56,36,1.4,0x9b3330],
    [66,15,1,0x71302d], [87,34,2.3,0x99362d], [94,39,2.3,0xbb4732],
    [130,8,.1,0x782734], [202,44,2.8,0x983f37], [216,50,2.9,0xda643a]
  ]
  for (const side of [-1,1]) {
    const sections = []
    for (let i=0;i<90;i++) {
      const u = TAU*i/90
      const shoulder = 11*Math.sin(u*3+side)+5*Math.cos(u*7-side)+rand()*3
      const height = Math.cos(4*u+side)*5+Math.sin(9*u)*3+rand()*3
      sections.push(layers.map(([x,y,spread],j)=>[
        side*Math.max(14,x+shoulder*Math.min(1,spread)+rand()*(j>10?8:1.4)),
        Math.max(.02,y+height*spread+rand()*(j>10?9:.7)),
        -i*span/90
      ]))
    }
    sections.push(sections[0].map(([x,y])=>[x,y,-span]))
    for (let i=0;i<90;i++) {
      const a=sections[i],b=sections[i+1]
      const shade = (.76+rand()*.21)*(side<0 ? .71 : 1.3)
      for (let j=0;j<layers.length-1;j++)
        soil.quad(a[j],b[j],b[j+1],a[j+1],layers[j+1][3],shade)
    }

    // Flat-topped buttes with eroded vertical seams and bright cap rock.
    for (let j=0;j<27;j++) {
      const z = -12-j*(span-24)/27
      const x = side*(36+rand()*38), radius = 4+rand()*10
      const peak = 18 + rand()*44, sides = 7+Math.floor(rand()*5)
      let foot
      const profile = [[0,1.45,0x80342f],[.29,1.1,0xaf422a],[.31,.86,0xf67940],
        [.66,.78,0x8b2921],[.69,.79,0xdf6630],[.89,.7,0x9c3526],[.965,.71,0xcb5630],[1,.59,0xf98c45]]
      const offset = rand()
      const rough = Array.from({length:sides},()=>.87+rand()*.21)
      for (const [h,width,hue] of profile) {
        const top = rough.map((s,k)=>{
          const a=TAU*k/sides+offset
          return [x+radius*width*Math.cos(a)*s,peak*h*(.96+.04*s),z+radius*.7*width*Math.sin(a)*s]
        })
        if (foot) for (let k=0;k<sides;k++) {
          const b=(k+1)%sides
          const light = Math.max(.26,.72-.49*Math.cos(TAU*(k+.5)/sides+offset))
          soil.quad(foot[k],foot[b],top[b],top[k],hue,light)
        }
        foot=top
      }
      for (let k=0;k<sides;k++)
        soil.tri(foot[k],foot[(k+1)%sides],[x,peak,z],0xe87d3d,.94)
    }
    for (let j=0;j<250;j++) {
      const x=side*(3+rand()*22), z=-rand()*span, r=.16+rand()*1.4
      const a=[x-r,0,z], b=[x,0,z+r], c=[x+r,0,z], tip=[x-.18*r,.56*r,z]
      soil.tri(a,b,tip,0xd06b39,.97)
      soil.tri(b,c,tip,0x652b2c,.92)
    }
  }
  const group = new T.Group()
  const cliff = soil.build()
  const far = cliff.clone()
  far.position.z = -span
  group.add(cliff,far)
  scene.add(group)
  return group
}

// Static hangars, tank farms, beacons and landing lights use one draw per primitive type.
function base(scene,rand) {
  const group = new T.Group()
  const batches = [[],[],[]]
  const matrix = new T.Matrix4(), rot = new T.Quaternion(), pos = new T.Vector3(), scale = new T.Vector3()
  const angle = new T.Euler()
  function item(type, color, x,y,z,w,h,d,pitch=0,yaw=0,roll=0) {
    rot.setFromEuler(angle.set(pitch,yaw,roll))
    batches[type].push([matrix.compose(pos.set(x,y,z),rot,scale.set(w,h,d)).clone(),new T.Color(color)])
  }
  const box = (...a)=>item(0,...a)
  const lamp = (...a)=>item(1,...a)
  const tube = (c,x,y,z,r,h)=>item(2,c,x,y,z,r,h,r)
  const pale=0xf4cf9f, orange=0xe75b28, dark=0x253044, alloy=0x696877, mint=0x98ffff
  box(0x51434a,0,0,-184,24,.44,454)
  box(0x45404a,0,.214,-184,16,.04,454)
  for (const s of [-1,1]) {
    box(0x8a6357,15*s,-.05,-184,6,.26,454)
    box(orange,10*s,.25,-184,.44,.04,454)
    box(pale,9.4*s,.25,-184,.18,.05,454)
    lamp(mint,11.55*s,.26,-184,.094,.06,454)
  }
  for (let i=0;i<56;i++) {
    const z = 35-i*8
    box(0x282633,0,.245,z,23,.025,.072)
    box(pale,0,.29,z,.28,.06,3.8)
    for (const s of [-1,1]) {
      lamp(mint,s*10.75,.36,z,.42,.14,1.36)
      if (i%6 === 0 || i%6===1)
        box(pale,s*3,.31,z,5.7,.05,.64,0,-s*.41)
      if (i%2) continue
      box(dark,s*13.1,.62,z,1.32,1.42,3.4)
      box(orange,s*13.1,1.38,z,1.4,.15,3.45)
      lamp(0xffefad,s*13.1,1.58,z,1.1,.34,.77)
    }
  }
  for (const s of [-1,1]) {
    for (let i=0;i<9;i++) {
      const z = 15-47*i
      const x = s*(25+rand()*3)
      // Stepped blast doors and ribs on the inner face of each hangar.
      box(alloy,x,2.7,z,15,5.6,23)
      box(pale,x,5.6,z,15.6,.7,24)
      box(orange,x,5,z,15.4,.53,23.6)
      box(dark,x-7.51*s,2.3,z,.2,4.65,17)
      for (let j=-2;j<=2;j++) box(pale,x-7.8*s,2.6,z+j*5.2,.94,5.4,.53)
      for (let j=-1;j<=1;j++) {
        lamp(mint,x-7.73*s,4.27,z+j*5.4,.4,.18,3.3)
        box(dark,x+j*3.1,6.5,z+6,2.4,1,3)
      }
      // Fuel cells with bands, catwalks, uplink masts and aircraft warning beacons.
      for (const shift of [15,21]) {
        const r = 2.4, h = 7+rand()*7
        tube(pale,x,h/2,z+shift,r,h)
        tube(orange,x,h*.7,z+shift,r+.05,.94)
        tube(alloy,x,h,z+shift,r+.1,.5)
        tube(dark,x,h+.42,z+shift,1.5,.58)
      }
      const pole = 13+rand()*15
      const ax = s*(17.6+rand()*2), az = z-15
      for (const delta of [-.8,.8]) box(pale,ax+delta,pole/2,az,.3,pole,.52)
      for (let h=1;h<pole-1;h+=2.5) {
        box(orange,ax,h,az,2.45,.29,.52)
        box(alloy,ax,h+1.25,az,.22,2.89,.26,0,0,Math.sin(h)>0?.56:-.56)
      }
      box(dark,ax,pole,az,3.6,1.14,1.28)
      lamp(0xff5735,ax,pole+.91,az,.58,.79,.58)
      for (let j=-1;j<=1;j++) lamp(pale,ax+j,pole,az+.68,.84,.6,.12)
      if (i%3===1) {
        const height = 13+rand()*9
        tube(alloy,x,height/2,z,2.9,height)
        tube(dark,x,height,z,5.2,1.4)
        tube(0x30536a,x,height+1.8,z,4.6,2.5)
        tube(pale,x,height+3.3,z,5.4,.58)
        tube(orange,x,height+3.81,z,3.4,.56)
        tube(dark,x,height+6,z,.15,6)
        lamp(0xff6252,x,height+9,z,.42,.52,.42)
        for(let j=0;j<8;j++) {
          const a=j*TAU/8
          lamp(mint,x+Math.cos(a)*4.61,height+2.45,z+Math.sin(a)*4.61,.16,.14,2.6,0,-a)
        }
      }
    }
  }
  const shell = new T.MeshLambertMaterial()
  const lit = new T.MeshBasicMaterial()
  for (const [i,objects] of batches.entries()) {
    const g = i===2 ? new T.CylinderGeometry(1,1,1,12) : new T.BoxGeometry()
    const mesh = new T.InstancedMesh(g,i===1?lit:shell,objects.length)
    objects.forEach(([m,c],j)=>{mesh.setMatrixAt(j,m);mesh.setColorAt(j,c)})
    group.add(mesh)
  }
  scene.add(group)
  return group
}

// Only distant scenery lives here. Destructible rocks and warnings are the mission's.
function asteroidBelt(scene,rand) {
  const geom = new T.IcosahedronGeometry(1,1)
  const pos = geom.getAttribute('position')
  const vec = new T.Vector3()
  for (let i=0;i<pos.count;i++) {
    vec.fromBufferAttribute(pos,i)
    const k = .94+.16*Math.sin(vec.x*7+vec.y*11-vec.z*3)+.09*Math.cos(vec.y*7+vec.z*5)
    pos.setXYZ(i,vec.x*k,vec.y*k,vec.z*k)
  }
  geom.computeVertexNormals()
  const mat = new T.MeshLambertMaterial({emissive:0x0a0d1b})
  const count = 236
  const rocks = new T.InstancedMesh(geom,mat,count)
  rocks.frustumCulled = false
  rocks.instanceMatrix.setUsage(T.DynamicDrawUsage)
  const field = []
  for (let i=0;i<count;i++) {
    const size = .8 + rand()**3*10
    const side = i%2 ? -1 : 1
    const x = side*(24+size+rand()**1.7*164)
    const y = (rand()-.5)*82+x*.24
    field.push({x,y,z:rand()*435,size,speed:.82+rand()*.67,spin:rand()-.5,ratio:.5+rand()*.52})
    const ice = [0x6d7a9b,0x90a3bc,0x849ab1,0x475479,0x716681,0x736c7a]
    rocks.setColorAt(i,new T.Color(ice[i%ice.length]).multiplyScalar(.28+rand()*.66))
  }
  scene.add(rocks)
  const transform = new T.Object3D()
  return (chapter,elapsed,ending,low) => {
    rocks.visible = chapter >= 3 && ending < 0
    if (!rocks.visible) return
    rocks.count = chapter === 3 ? (low?24:52) : (low?104:count)
    for(let i=0;i<rocks.count;i++) {
      const a = field[i]
      const z = (a.z+elapsed*a.speed*27)%435-413
      const scale = a.size*smooth(-413,-279,z)
      transform.position.set(a.x,a.y+Math.sin(elapsed*.3+i)*2,z)
      transform.rotation.set(i+elapsed*a.spin,i*.17+elapsed*.093,i*.21)
      transform.scale.set(scale*a.ratio,scale*.87,scale)
      transform.updateMatrix()
      rocks.setMatrixAt(i,transform.matrix)
    }
    rocks.instanceMatrix.needsUpdate = true
  }
}

function islands(scene,rand) {
  const ridge = stone()
  for (const side of [-1,1]) {
    for (let j=0;j<3;j++) {
      const z = -113-j*79
      const hue = [0x224359,0x39617a,0x709598][j]
      let start = 0
      for (let k=0;k<17;k++) {
        const x0 = side*(30+7*k+j*6), x1=x0+side*7
        const h = Math.min(1,k/6)*(rand()*9+k*.66+j*5)
        ridge.quad([x0,-1,z],[x0,start,z],[x1,h,z],[x1,-1,z],hue,.78+.32*rand())
        start=h
      }
    }
  }
  const banks=ridge.build()
  banks.position.y=-4
  scene.add(banks)
  return banks
}

export function createWorld(scene) {
  const root = new T.Group()
  root.name = 'Return corridor'
  scene.add(root)
  const rand=randomSource(1220)
  const grain=makeGrain(rand)
  const sky=skyAndSea(root,grain,rand)
  const valley=makeCanyon(root,rand)
  const launch=base(root,rand)
  const belt=asteroidBelt(root,rand)
  const coast=islands(root,rand)
  const previousFog = scene.fog
  const haze = new T.FogExp2(0xffa36b,.0048)
  scene.fog = haze
  const amber = new T.Color(0xffa36b), blue = new T.Color(0x547199)
  let disposed = false
  function update(camera, chapter, t, elapsed, ending=-1, low=false) {
    if (disposed) return
    const ocean = ending >= 0
    const orbit = ocean || chapter<2 ? 0 : chapter>2 ? 1 : smooth(1,11,t)
    const ascent = chapter===2 ? smooth(0,9,t) : 0
    const takeoff = chapter===0 ? smooth(5,12,t) : 1
    const distance = chapter===0 ? t*(16+1.75*t) : 444+(chapter===1?t:14+t)*58
    launch.visible = !ocean && chapter===0
    valley.visible = !ocean && chapter<=2 && ascent<1
    if (valley.visible) {
      const altitude = -7.35-7*takeoff-245*ascent
      valley.position.set(0,altitude,32+distance%span)
      valley.scale.set(1.55-.55*takeoff,.67+.33*takeoff,1)
      launch.position.set(0,altitude+.22,distance)
    }
    coast.visible = ocean
    if (ocean) {
      coast.position.z = Math.min(6,ending)*4
      haze.color.set(0xffebc3)
      haze.density = .0041
    } else {
      haze.color.lerpColors(amber,blue,orbit)
      haze.density = (.0048+.0007*takeoff)*(1-orbit)+.0015*orbit
    }
    sky(camera,chapter,t,elapsed,ending,low,orbit)
    belt(chapter,elapsed,ending,low)
  }
  function dispose() {
    if (disposed) return
    disposed = true
    if (scene.fog===haze) scene.fog = previousFog
    root.removeFromParent()
    const assets = new Set([grain])
    root.traverse(o=>{
      if (o.isInstancedMesh) o.dispose()
      if (o.geometry) assets.add(o.geometry)
      if (o.material) assets.add(o.material)
    })
    assets.forEach(asset=>asset.dispose())
  }
  return { update, dispose }
}
