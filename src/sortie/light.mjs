import * as T from 'three'

// Camera-facing light sprites, one draw call. The fourth component selects
// a soft halo, a hot centre or an expanding shock front.
export function createLight(scene) {
  const count=480
  const geo=new T.InstancedBufferGeometry()
  const quad=new T.PlaneGeometry(2,2)
  geo.setIndex(quad.index)
  geo.setAttribute('position',quad.attributes.position)
  const at=new T.InstancedBufferAttribute(new Float32Array(count*4),4)
  const tint=new T.InstancedBufferAttribute(new Float32Array(count*4),4)
  at.setUsage(T.DynamicDrawUsage);tint.setUsage(T.DynamicDrawUsage)
  geo.setAttribute('source',at);geo.setAttribute('tint',tint)
  const mat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
    attribute vec4 source, tint;
    varying vec2 p;
    varying vec4 hue;
    void main(){
      hue=tint;
      p=position.xy;
      vec4 center=modelViewMatrix*vec4(source.xyz,1.);
      center.xy+=p*source.w;
      gl_Position=projectionMatrix*center;
    }`,
    fragmentShader:`
    varying vec2 p;
    varying vec4 hue;
    void main(){
      float r=length(p);
      float falloff=max(0.,1.-r);
      float halo=falloff*falloff*falloff;
      float star=max(0.,1.-abs(p.y)*17.)*.56*falloff;
      float rim=smoothstep(.69,.84,r)*(1.-smoothstep(.84,.88,r));
      float strength=hue.w<.5 ? halo : hue.w<1.5 ? halo+star : rim;
      gl_FragColor=vec4(hue.rgb*strength,1.);
    }`
  })
  const layer=new T.Mesh(geo,mat)
  layer.renderOrder=5
  layer.frustumCulled=false
  scene.add(layer)
  const rings=[]
  const color=new T.Color(),p=new T.Vector3()
  let next=0
  function glow(x,y,z,r,tone,intensity=1,kind=0){
    if(next>=count)return
    color.setHex(tone)
    at.setXYZW(next,x,y,z,r)
    tint.setXYZW(next++,color.r*intensity,color.g*intensity,color.b*intensity,kind)
  }
  function burst(event,pos){
    if(event==='reset')rings.length=0
    if(!pos||['hit','cancel'].includes(event))return
    const large=event==='break'||event==='loss'
    const c=event==='graze'||event==='shield'||event==='nova'?0x47fff4:0xff9756
    rings.push({...pos,t:0,c,large})
  }
  function update(g,engines,dt,landing){
    next=0
    for(const e of engines){
      e.getWorldPosition(p)
      glow(p.x,p.y,p.z+.33,g.dash?1.67:1.15,g.dash?0xffaf64:0x28bfff,landing<0?.96:.43)
    }
    for(const o of g.enemies){
      if(o.kind==='pod'||o.kind==='drone'||o.charge>0||o.flash>0)
        glow(o.x,o.y,o.z+o.radius*1.1,o.radius*(1.55+o.charge*2),o.flash?0xffffff:0xff385b,.32+o.charge+o.flash*5)
    }
    for(const b of g.dangers){
      if(b.warn>0)glow(b.dx,b.dy,.14,.83,0xff3e43,.65,2)
      else glow(b.x,b.y,b.z+.47,1.72,0xff2749,1.22,1)
    }
    for(const b of g.bolts)
      glow(b.x,b.y,b.z+.3,.91,b.spread?0xffb335:0x1dfaff,.91)
    for(const b of g.missiles)glow(b.x,b.y,b.z+1,1.62,0xff922c,1.4,1)
    if(g.nova){
      for(let n=0;n<62;n++){
        const u=n/62
        glow(g.ship.x,g.ship.y,-1.4-n*1.6,3.4+u*2,0x00caff,.95)
      }
      glow(g.ship.x,g.ship.y,-1,4.3,0x23faff,1,1)
    }
    for(let i=rings.length-1;i>=0;i--){
      const r=rings[i]
      r.t+=dt/(r.large?.77:.44)
      if(r.t>1){rings.splice(i,1);continue}
      const s=r.large?12:4.2
      glow(r.x,r.y,r.z,s*.92,r.c,(1-r.t)**3*3.6,1)
      glow(r.x,r.y,r.z,s*Math.sqrt(r.t),r.c,(1-r.t)*.72,2)
    }
    geo.instanceCount=next
    at.needsUpdate=tint.needsUpdate=true
  }
  return {burst,update}
}
