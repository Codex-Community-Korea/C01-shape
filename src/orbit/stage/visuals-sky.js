import * as T from 'three'
import { data } from '../binary.js'

const smooth = T.MathUtils.smoothstep
const shellVS = `
  varying vec3 direction;
  void main() {
    direction=position;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`

// A single sky pass covers the dusty launch, thinning air, deep space and
// the blue sky at splashdown. Angles are in world space, independent of roll.
export function makeSky(scene, random) {
  const grain = new Uint8Array(256*256)
  for (let i=0; i<grain.length; i++) grain[i] = random()*255
  const noise = new T.DataTexture(grain,256,256,T.RedFormat)
  noise.wrapS = noise.wrapT = T.RepeatWrapping
  noise.minFilter = noise.magFilter = T.LinearFilter
  noise.needsUpdate = true
  const uniforms = {
    air: {value:1}, home: {value:0}, time: {value:0}, noiseMap:{value:noise},
  }
  const shell = new T.Mesh(new T.SphereGeometry(900,48,24),new T.ShaderMaterial({
    uniforms,side:T.BackSide,depthWrite:false,vertexShader:shellVS,
    fragmentShader:`
      varying vec3 direction;
      uniform float air,home,time;
      uniform sampler2D noiseMap;
      float noise(vec2 p){return texture2D(noiseMap,p).r;}
      void main(){
        vec3 d=normalize(direction);
        vec2 q=d.xy+vec2(d.z*.12,d.z*.07);
        vec3 space=vec3(.002,.003,.015);
        if(air<1.){
          // Layered dust along the diagonal star belt. Keep the pilot's
          // aiming lane dark enough to distinguish small hostile shots.
          float edge=smoothstep(.06,.39,length(vec2(d.x,1.3*(d.y+.10))));
          float warp=noise(.042*q);
          vec2 cloudUV=q+vec2(.028,-.046)*(warp-.5);
          float haze=noise(cloudUV*.09);
          float grain=.68*noise(cloudUV*.32)+.32*noise(cloudUV*1.15);
          float band=d.y+.4*d.x+.113+.116*(warp-.5)+.052*(grain-.5);
          float dust=exp(-abs(band)*11.)*smoothstep(.22,.78,.56*haze+.44*grain);
          float fold=exp(-abs(band+.029)*47.)*smoothstep(.29,.75,grain);
          vec3 gas=mix(vec3(.028,.102,.19),vec3(.162,.05,.139),smoothstep(.24,.75,warp));
          space+=(.35+.65*edge)*(vec3(.006,.018,.049)*haze+gas*dust+vec3(.046,.054,.084)*fold);
        }
        float horizon=smoothstep(-.05,.32,d.y);
        vec3 low=mix(vec3(1.,.41,.20),vec3(1.,.71,.38),home);
        vec3 high=mix(vec3(.24,.12,.22),vec3(.08,.33,.60),home);
        vec3 atmosphere=mix(low,high,sqrt(max(horizon,0.)));
        vec2 layer=q*vec2(.04,.21)+vec2(.00008*time,.46);
        float cloud=air>0. ? .55*noise(layer)+.28*noise(layer*2.7)+.17*noise(layer*6.7) : 0.;
        atmosphere+=vec3(1.,.76,.63)*smoothstep(.49,.87,cloud)*(.23+home*.26);
        vec3 light=normalize(vec3(-.34,.075,-1.));
        float dist=length(d-light);
        vec3 glare=vec3(1.,.69,.35)*(exp(-dist*8.)*.87+exp(-dist*46.)+3.*(1.-smoothstep(.026,.03,dist)));
        glare+=vec3(1.,.73,.51)*exp(-abs(d.y-light.y)*650.-dist*5.)*.38;
        gl_FragColor=vec4(mix(space,atmosphere,air)+glare*mix(.026,1.,air),1.);
        #include <colorspace_fragment>
      }`
  }))
  shell.renderOrder = -100
  scene.add(shell)
  const stars = new T.BufferGeometry()
  const positions = [], colors = []
  for (let i=0; i<4900; i++) {
    const x = random()*2-1
    const y = i%3 ? random()-.5 : -(x*.4+.12) + (random()-.5)*.14
    const l = .11 + Math.pow(random(),8)*.89
    const depth = 790 - l*260
    positions.push(x*depth,y*depth,-depth)
    if(i%8===0) colors.push(l,l*.79,l*.58)
    else colors.push(l*.69,l*.86,l)
  }
  stars.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  stars.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  const field = new T.Points(stars,new T.ShaderMaterial({
    uniforms:{strength:{value:0},time:uniforms.time},
    transparent:true,depthWrite:false,vertexColors:true,toneMapped:false,blending:T.AdditiveBlending,
    vertexShader:`
      varying vec3 tint;
      uniform float time;
      void main(){
        float power=max(color.r,color.b);
        tint=color*(.89+.11*sin(time*.63+position.x));
        gl_PointSize=1.35+pow(power,3.)*3.6;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec3 tint;
      uniform float strength;
      void main(){
        vec2 xy=gl_PointCoord*2.-1.;
        float r=dot(xy,xy);
        gl_FragColor=vec4(tint,strength*(.7*exp(-7.*r)+.24*(1.-smoothstep(.0,1.,r))));
        #include <colorspace_fragment>
      }`
  }))
  scene.add(field)

  const texture = new T.TextureLoader().load(data['2k_mars.jpg'])
  texture.colorSpace = T.SRGBColorSpace
  const planet = new T.Mesh(new T.SphereGeometry(1,96,48), new T.ShaderMaterial({
    uniforms: {map:{value:texture}},
    vertexShader:`
      varying vec3 n,e;
      varying vec2 st;
      void main(){
        vec4 world=modelMatrix*vec4(position,1.);
        n=mat3(modelMatrix)*normal;
        e=cameraPosition-world.xyz;
        st=uv;
        gl_Position=projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader:`
      varying vec3 n,e;
      varying vec2 st;
      uniform sampler2D map;
      void main(){
        vec3 N=normalize(n);
        float day=max(0.,dot(N,normalize(vec3(-.68,.56,.32))));
        float rim=1.-clamp(dot(N,normalize(e)),0.,1.);
        vec3 soil=texture2D(map,st).rgb;
        vec3 red=soil*(.054+1.42*day)+vec3(.012,.009,.025);
        red+=pow(rim,4.)*mix(vec3(.1,.123,.19),vec3(1.12,.59,.32),day);
        red+=pow(rim,18.)*vec3(.36,.52,.72)*(.16+day);
        gl_FragColor=vec4(red,1.);
        #include <colorspace_fragment>
      }`
  }))
  scene.add(planet)
  // Reuse the existing noise texture on a small distant Earth. Both
  // the ocean glint and outer haze follow the same key as the Mars limb.
  const earth = new T.Mesh(new T.SphereGeometry(1,40,24), new T.ShaderMaterial({
    uniforms:{noiseMap:uniforms.noiseMap},
    vertexShader:planet.material.vertexShader,
    fragmentShader:`
      varying vec3 n,e;
      varying vec2 st;
      uniform sampler2D noiseMap;
      float grain(vec2 p){return texture2D(noiseMap,p).r;}
      void main(){
        vec3 N=normalize(n),V=normalize(e),L=normalize(vec3(-.68,.56,.32));
        float day=smoothstep(-.16,.5,dot(N,L));
        float rim=1.-clamp(dot(N,V),0.,1.);
        vec2 q=st*vec2(.048,.025);
        float land=smoothstep(.53,.61,.65*grain(q)+.35*grain(q*3.7));
        float mist=grain(6.3*q);
        float clouds=smoothstep(.47,.72,.68*grain(q*vec2(2.,6.)+mist*.003)+.32*mist);
        vec3 globe=mix(vec3(.014,.159,.45),vec3(.16,.40,.29),land);
        globe=mix(globe,vec3(.88,.94,1.),max(clouds,smoothstep(.84,.98,abs(N.y))));
        globe*=.042+day*(.31+.77*max(0.,dot(N,L)));
        globe+=vec3(.41,.72,1.)*pow(max(0.,dot(normalize(L+V),N)),42.)*(1.-land);
        globe+=vec3(.14,.57,1.07)*(.20+.80*day)*pow(rim,2.5);
        gl_FragColor=vec4(globe,1.);
        #include <colorspace_fragment>
      }`
  }))
  const glow = new T.Mesh(new T.SphereGeometry(1.24,32,20),new T.ShaderMaterial({
    vertexShader:planet.material.vertexShader,side:T.BackSide,
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    fragmentShader:`
      varying vec3 n,e;
      void main(){
        vec3 N=normalize(n);
        float a=abs(dot(N,normalize(e)));
        float sun=.65+.35*dot(N,normalize(vec3(-.68,.56,.32)));
        gl_FragColor=vec4(.15,.52,1.,sun*.51*smoothstep(.10,.68,a));
      }`
  }))
  earth.add(glow)
  earth.position.set(108,12,-452)
  scene.add(earth)
  return {
    update(g,camera,orbit) {
      const t = g.t, ending = g.phase==='ending' || g.phase==='complete'
      shell.position.copy(camera.position)
      uniforms.time.value = t
      uniforms.home.value = +ending
      const air = uniforms.air.value = ending ? 1 : g.stage===1 ? 1-smooth(t,97,142) : 0
      field.visible = air<1
      field.material.uniforms.strength.value = 1-air
      earth.visible = !ending && g.stage===2
      if(earth.visible){
        earth.scale.setScalar(8+9*smooth(t,0,185))
        earth.rotation.set(.23,.72+t*.003,-.36)
      }
      planet.visible = !ending && g.stage===1 && t>108
      if (planet.visible) {
        const flight = smooth(t,108,160)
        const size = 218 - 135*flight
        planet.scale.setScalar(size)
        planet.position.set(-92,-size-193+225*smooth(t,108,136),-448)
        // Preserve Mars behind the craft through the victory orbit.
        planet.position.applyAxisAngle(T.Object3D.DEFAULT_UP, orbit)
        planet.rotation.set(.18, .7+.003*t, .21)
      }
      return air
    },
    dispose() { texture.dispose(); noise.dispose() }
  }
}
