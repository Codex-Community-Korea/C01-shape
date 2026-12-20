import * as T from 'three'

import {caveProfile} from './cave-passage.mjs'

// Sweep nested contours along the exposed boundary of each bore. Both halves
// of the junction meet at the same coordinates, including the vaulted roof.
function tunnel({height,quad,triangle}){
  const {north,south,branch,width,west,outer,axis,ceiling,roof}=caveProfile
  const stone=[0x41334e,0x514662,0x493959,0x382d43,0x685070]
  const lerp=(a,b,t)=>a+(b-a)*t
  function point(x,z,y){
    return [x,height(x,z)+y,z]
  }
  function strip(line,count,start,end){
    const band=(r,h)=>Array.from({length:count+1},(_,i)=>{
      const [x,z]=line(r,i/count)
      return point(x,z,h)
    })
    const inner=[],outerSkin=[]
    const steps=9
    for(let i=0;i<=steps;i++){
      const f=Math.sin(Math.PI*i/(2*steps))
      inner.push(band(f*width,ceiling(f*width)))
      outerSkin.push(band(f*outer,roof(f*outer)))
    }
    for(const level of [3.2,1.12,.97,-.55]){
      inner.push(band(width,level))
      outerSkin.push(band(outer,level))
    }
    for(let k=1;k<inner.length;k++){
      const a=inner[k-1],b=inner[k],c=outerSkin[k-1],d=outerSkin[k]
      for(let j=0;j<count;j++){
        const tone=(j*7+k*3)%stone.length
        const seam=k===steps+3&&tone!==1
        quad(a[j],a[j+1],b[j+1],b[j],seam?0x67cfd4:stone[tone],seam?.47:0)
        quad(c[j],c[j+1],d[j+1],d[j],stone[(tone+2)%5])
        // A sparse band of downward-facing crystals catches the pulse.
        const [x,y,z]=a[j]
        if(k>steps-2||Math.sin(23*x+41*z+k*127)<.968)continue
        const tip=[x+.06,y-.42,z+.11]
        const left=[x-.15,y+.17,z-.04],right=[x+.16,y+.15,z-.08],back=[x,y+.08,z+.18]
        triangle(left,right,tip,0xaaf3f4,.8)
        triangle(right,back,tip,0x44a8cb,.58)
        triangle(back,left,tip,0x866bcb,.42)
      }
      if(start)quad(a[0],b[0],d[0],c[0],stone[k%5])
      if(end)quad(a[count],b[count],d[count],c[count],stone[(k+1)%5])
    }
  }
  for(const sign of [-1,1]){
    const end=sign<0?north:south
    for(const side of [-1,1]){
      strip((r,t)=>{
        const z=lerp(end,branch+(side<0?sign*r:0),t)
        return [axis(z)+side*r,z]
      },Math.abs(end-branch),true,false)
    }
    strip((r,t)=>{
      const z=branch+sign*r
      return [lerp(west,axis(z)-r,t),z]
    },15,true,false)
  }
}

// Tapered rings form exposed rock beds, hexagonal columns and tilted ice.
function landforms(id,{height,quad,triangle}){
  function spire(x,z,w,d,h,lean,colours,glow=0){
    const base=height(x,z),ice=id==='polar'
    function ring(fraction,scale){
      return Array.from({length:6},(_,j)=>{
        const a=j*Math.PI/3+.19+.16*Math.sin(x+z)
        const warp=id==='basalt'?0:Math.sin(j*3.68+x*1.4-z)
        const radius=scale*(1+.13*warp)
        const u=x+lean*Math.max(fraction,0)+w*radius*Math.cos(a),v=z+d*radius*Math.sin(a)
        return [u,fraction<0?height(u,v)-1:base+h*fraction*(1+warp*.09),v]
      })
    }
    const line=.42+.14*Math.sin(x+.87*z)
    const bands=[ring(-1,1.07),ring(line,.94),ring(line+.045,.95),
      ring(ice?.69:.94,ice?.63:.84),ring(1,ice?.05:.72)]
    for(let j=0;j<6;j++){
      const next=(j+1)%6
      for(let k=0;k<4;k++){
        const a=bands[k],b=bands[k+1]
        quad(a[j],a[next],b[next],b[j],colours[k],k===1?glow:0)
      }
      triangle(bands[4][j],bands[4][next],[x+lean,base+h,z],colours[3])
    }
  }
  if(id==='lava'){
    tunnel({height,quad,triangle})
  }else if(id==='polar'){
    // The drill at (-7,-13) and its approach from the south stay open.
    for(let i=0;i<19;i++){
      const x=-7+(i-9)*1.85,z=-22-2*Math.cos(i*.47)
      spire(x,z,1.58,1.5,4.8+2.6*Math.sin(i*2.15),1.4*Math.sin(i*.78),[0x579cc8,0xa7ffff,0x8ed4ec,0xe9ffff],.34)
    }
  }else if(id==='basalt'){
    for(let i=0;i<24;i++){
      const x=(i%12-5.5)*1.98+Math.floor(i/12)*.88,z=-16+Math.floor(i/12)*1.8
      spire(x,z,1.18,1.2,6.8+2.4*Math.sin(i*.58)+(i<12?3:0),0,[0x302f43,0xb1865a,0x454963,0x91838d])
    }
  }else if(id==='volcano'){
    // Leave both northward travel and the line to the eastern transmitter clear.
    for(let i=0;i<16;i++){
      const a=.21+i*.225
      spire(20*Math.cos(a),20*Math.sin(a),3.6,3,4+2.5*Math.cos(i*1.9),.2,[0x331e2b,0xff5924,0x583033,0x261d29],1.7)
    }
  }else if(id==='red'){
    for(const side of [-1,1])for(let i=0;i<5;i++){
      spire(6*i-11,side*(16+2*Math.sin(i)),4,3.5,5+3*Math.cos(i*1.26+side),0,[0x873b30,0xffbe79,0xbd5736,0xe98b4c])
    }
  }else if(id==='storm'||id==='sea'){
    const dry=id==='storm'
    const colours=dry?[0xc87432,0xf2b460,0xffdf97,0xaf5d34]:[0x296575,0x438580,0xbef9e8,0x31536a]
    for(const side of [-1,1]){
      if(!dry)for(let j=0;j<7;j++){
        spire(4*j-12,side*(11.8+2.5*Math.sin(j)),1.68,1.17,1.2+.85*Math.cos(2*j),.24,
          [0x355d62,0xbff2e4,0x6ba5a2,0x8bb3a9])
      }
      let previous
      for(let i=-12;i<=12;i++){
        const x=i*1.85,z=side*(13+2.4*Math.sin(.32*i))
        const crest=(dry?3.75:1.6)*(1-(i/13)**2)
        const ridge=[[-4,0],[-.5,.8],[0,1],[.36,.97],[2.6,0]].map(([v,h])=>{
          const u=z+side*v
          return [x,height(x,u)+(h?crest*h:-.7),u]
        })
        if(previous)for(let j=0;j<4;j++)quad(previous[j],ridge[j],ridge[j+1],previous[j+1],colours[j])
        previous=ridge
      }
    }
  }
}

function geometryFor(site,ground){
  const positions=[],colours=[],veins=[],colour=new T.Color()
  const height=(x,z)=>ground.height(site.x+x,site.z+z)
  function triangle(a,b,c,tint,light=0){
    positions.push(...a,...b,...c)
    const {r,g,b:blue}=colour.setHex(tint)
    colours.push(r,g,blue,r,g,blue,r,g,blue)
    veins.push(light,light,light)
  }
  function quad(a,b,c,d,tint,light){
    triangle(a,b,c,tint,light)
    triangle(a,c,d,tint,light)
  }
  landforms(site.id,{height,quad,triangle})
  if(!positions.length)return null
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geometry.setAttribute('color',new T.Float32BufferAttribute(colours,3))
  geometry.setAttribute('vein',new T.Float32BufferAttribute(veins,1))
  geometry.computeBoundingSphere()
  return geometry
}

export function createFieldScenes(scene,ground){
  if(!ground.districts?.length)return {update(){},dispose(){}}
  const root=new T.Group()
  root.name='field-scenes'
  scene.add(root)
  const pilot={value:new T.Vector3()},pulse={value:1}
  const material=new T.MeshStandardMaterial({flatShading:true,vertexColors:true,side:T.DoubleSide})
  // Cut a sightline from the active chase camera to the pilot, including
  // high rover views and sideways looks through a wall at the bend.
  material.onBeforeCompile=shader=>{
    shader.uniforms.fieldPilot=pilot
    shader.uniforms.fieldPulse=pulse
    shader.vertexShader='attribute float vein; varying vec4 fieldRock;\n'+shader.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\nfieldRock=vec4(position,vein);')
    shader.fragmentShader='uniform vec3 fieldPilot; uniform float fieldPulse; varying vec4 fieldRock;\n'+shader.fragmentShader
      .replace('#include <clipping_planes_fragment>',`
        #include <clipping_planes_fragment>
        vec3 aim=-(viewMatrix*vec4(fieldPilot,1.)).xyz;
        float t=clamp(dot(aim,vViewPosition)/max(.001,dot(aim,aim)),0.,1.);
        float radius=length(vViewPosition-t*aim);
        if(radius<2.15){
          float grain=fract(dot(floor(gl_FragCoord.xy),vec2(.754877666,.569840296)));
          if(grain>=smoothstep(1.5,2.15,radius))discard;
        }
      `)
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        float layer=fieldRock.y*13.+dot(fieldRock.xz,vec2(.85,-.42))+sin(fieldRock.x+fieldRock.z);
        float fleck=fract(dot(floor(fieldRock.xyz*28.),vec3(.197,.837,.423)));
        diffuseColor.rgb*=1.+(.08*sin(layer)+.14*(fleck-.5))*(1.-smoothstep(6.,26.,length(vViewPosition)));
        totalEmissiveRadiance+=diffuseColor.rgb*fieldRock.w*fieldPulse;
      `)
  }
  const sites=[]
  for(const site of ground.districts){
    const geometry=geometryFor(site,ground)
    if(!geometry)continue
    const mesh=new T.Mesh(geometry,material)
    mesh.name='field-'+site.id
    mesh.castShadow=mesh.receiveShadow=true
    mesh.visible=false
    sites.push({site,mesh})
    root.add(mesh)
  }
  const delta=d=>d-ground.size*Math.round(d/ground.size)
  function update(player,time=0){
    root.visible=!!player
    if(!player)return
    pilot.value.set(player.x,(player.y??ground.height(player.x,player.z))+1.1,player.z)
    pulse.value=1+.12*Math.sin(time*2.6)
    for(const {site,mesh} of sites){
      const x=delta(site.x-player.x),z=delta(site.z-player.z)
      mesh.visible=x*x+z*z<(site.id==='lava'?184:124)**2
      if(mesh.visible)mesh.position.set(player.x+x,0,player.z+z)
    }
  }
  function dispose(){
    root.removeFromParent()
    for(const {mesh} of sites)mesh.geometry.dispose()
    material.dispose()
    root.clear()
    sites.length=0
  }
  return {update,dispose}
}
