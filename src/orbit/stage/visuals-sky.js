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
        float stripe=abs(d.y+d.x*.40+.01+noise(.037*q)*.09);
        float nebula=.35*noise(.077*q)+.45*noise(.34*q)+.2*noise(1.29*q);
        vec3 gas=vec3(.008,.021,.061)*nebula+vec3(.055,.037,.089)*nebula*exp(-stripe*14.);
        vec3 space=vec3(.002,.002,.011)+gas;
        float horizon=smoothstep(-.05,.32,d.y);
        vec3 low=mix(vec3(1.,.41,.20),vec3(1.,.71,.38),home);
        vec3 high=mix(vec3(.24,.12,.22),vec3(.08,.33,.60),home);
        vec3 atmosphere=mix(low,high,sqrt(max(horizon,0.)));
        vec2 layer=q*vec2(.04,.21)+vec2(.00008*time,.46);
        float cloud=.55*noise(layer)+.28*noise(layer*2.7)+.17*noise(layer*6.7);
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
    positions.push(x*570,y*570,-570)
    const l = .11 + Math.pow(random(),8)*.89
    colors.push(l*.79,l*.9,l)
  }
  stars.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  stars.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  const field = new T.Points(stars,new T.PointsMaterial({
    size:1.35,sizeAttenuation:false,transparent:true,depthWrite:false,
    blending:T.AdditiveBlending,vertexColors:true,fog:false,toneMapped:false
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
        red+=pow(max(0.,rim),4.)*mix(vec3(.1,.123,.19),vec3(1.12,.59,.32),day);
        gl_FragColor=vec4(red,1.);
        #include <colorspace_fragment>
      }`
  }))
  scene.add(planet)
  const earth = new T.Mesh(new T.SphereGeometry(2.1,12,8),
    new T.MeshBasicMaterial({color:0xcdf7ff,fog:false,toneMapped:false}))
  const glow = new T.Mesh(new T.SphereGeometry(3.9,12,8),
    new T.MeshBasicMaterial({color:0x548cff,fog:false,transparent:true,opacity:.31,depthWrite:false}))
  earth.add(glow)
  earth.position.set(79,4,-452)
  scene.add(earth)
  return {
    update(g,camera,orbit) {
      const t = g.t, ending = g.phase==='ending' || g.phase==='complete'
      shell.position.copy(camera.position)
      uniforms.time.value = t
      uniforms.home.value = +ending
      const air = uniforms.air.value = ending ? 1 : g.stage===1 ? 1-smooth(t,97,142) : 0
      field.visible = air<1
      field.material.opacity = 1-air
      earth.visible = !ending && g.stage===2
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
