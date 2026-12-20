import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

const metal=0x34506a,rail=0x15273a,rubber=0x09101b,rim=0x718498
const white=0xcacdc1,amber=0xff983d,aqua=0x7dfcff

// Bake paint into the vertices to keep all the trim and small fittings in two draws.
function assembly(parent){
  const lots=[[],[]]
  function put(geometry,color,x,y,z,angle=0,lit=false){
    const geo=geometry.index?geometry.toNonIndexed():geometry
    if(geo!==geometry)geometry.dispose()
    geo.deleteAttribute('uv')
    geo.rotateZ(angle)
    geo.translate(x,y,z)
    const tint=new T.Color(color),rgb=new Float32Array(geo.attributes.position.count*3)
    for(let i=0;i<rgb.length;i+=3)tint.toArray(rgb,i)
    geo.setAttribute('color',new T.BufferAttribute(rgb,3))
    lots[Number(lit)].push(geo)
  }
  function box(x,y,z,w,h,d,color,angle=0,lit=false){
    put(new T.BoxGeometry(w,h,d),color,x,y,z,angle,lit)
  }
  function beam(a,b,z,thick,depth,color,lit=false){
    const [x,y]=a,[u,v]=b
    box((x+u)/2,(y+v)/2,z,Math.hypot(x-u,y-v)+.006,thick,depth,color,Math.atan2(v-y,u-x),lit)
  }
  function rivet(x,y,z,r,color){
    put(new T.CylinderGeometry(r,r,.014,8).rotateX(Math.PI/2),color,x,y,z)
  }
  function finish(){
    lots.forEach((parts,i)=>{
      if(!parts.length)return
      const material=i?new T.MeshBasicMaterial({vertexColors:true}):
        new T.MeshStandardMaterial({vertexColors:true,metalness:.23,roughness:.51})
      const mesh=new T.Mesh(mergeGeometries(parts),material)
      parent.add(mesh)
      for(const part of parts)part.dispose()
    })
  }
  return {put,box,beam,rivet,finish}
}

function cockpitFrame(group){
  const {beam,box,rivet,finish}=assembly(group)
  for(const side of [-1,1]){
    const arch=[[1.53,-.82],[1.32,.23],[1.06,.73],[.54,1.02],[0,1.12]]
    for(let j=1;j<arch.length;j++){
      const a=arch[j-1],b=arch[j]
      const offset=(p,d)=>[side*(p[0]+d),p[1]]
      beam(offset(a,.07),offset(b,.07),0,.165,.08,rubber)
      beam(offset(a,.053),offset(b,.053),.023,.101,.071,metal)
      beam(offset(a,.045),offset(b,.045),.061,.036,.013,rail)
      beam(offset(a,-.014),offset(b,-.014),.058,.01,.01,rim)
      rivet(side*(b[0]+.044),b[1],.075,.018,rim)
      if(j===2){
        for(let k=0;k<4;k++){
          const h=.11*k+.28
          box(side*(a[0]+.047+(b[0]-a[0])*h),a[1]+(b[1]-a[1])*h,.075,
            .039,.024,.016,k===3?aqua:amber,.48*side,true)
        }
      }
    }
    // Side coaming and a row of guarded toggles.
    box(1.29*side,-.895,0,1.55,.76,.14,rail,.29*side)
    box(1.42*side,-.74,.073,1.35,.3,.12,rubber,.29*side)
    box(1.42*side,-.566,.14,1.35,.02,.03,metal,.29*side)
    box(1.42*side,-.538,.14,1.35,.009,.03,amber,.29*side,true)
    for(let k=0;k<7;k++){
      const x=.948+k*.105,y=-.851+.032*k
      box(side*x,y,.16,.08,.127,.053,metal,.29*side)
      box(side*x,y+.02,.196,.051,.047,.028,k%4?rail:amber,.29*side,k%4===0)
      box(side*x,y-.037,.196,.051,.012,.027,k%3?aqua:rim,.29*side,true)
    }
    for(let k=0;k<3;k++){
      const x=1.66+.055*k
      box(side*x,.065,.078,.026,.38,.052,metal)
      box(side*x,.068,.116,.02,.153+.045*k,.022,k===1?aqua:amber,0,true)
    }
  }
  finish()
}

function dashboard(parent){
  const {box,rivet,finish}=assembly(parent)
  box(0,-1.40,-.06,1.74,1.29,.1,rubber)
  box(0,-.88,-.035,1.19,.49,.15,rail)
  box(0,-.675,.04,1.17,.038,.04,metal)
  box(0,-.651,.03,1.02,.009,.04,rim)
  box(0,-.846,.055,1.062,.31,.033,rubber)
  for(const sign of [-1,1]){
    box(.604*sign,-.871,.019,.159,.456,.087,rail,.34*sign)
    for(let k=0;k<5;k++){
      const h=.752+.049*k
      box((.546+.017*k)*sign,-h,.086,.063,.029,.01,k<2?amber:aqua,.34*sign,true)
    }
    rivet(.548*sign,-.704,.08,.014,rim)
    rivet(.477*sign,-.675,.064,.009,rubber)
  }
  finish()
  const sheet=document.createElement('canvas')
  sheet.width=768
  sheet.height=192
  const c=sheet.getContext('2d')
  const map=new T.CanvasTexture(sheet)
  map.colorSpace=T.SRGBColorSpace
  map.generateMipmaps=false
  map.minFilter=T.LinearFilter
  const screen=new T.Mesh(new T.PlaneGeometry(.93,.216),new T.MeshBasicMaterial({map}))
  screen.position.set(0,-.775,.17)
  parent.add(screen)
  let last=-1
  function update(state,time){
    const stamp=Math.floor(time*15)
    if(last===stamp)return
    last=stamp
    const {ship,phase}=state
    const fault=phase==='strike'||phase==='done'
    const ink=fault?'#ff824e':'#7cfff5'
    c.fillStyle=fault?'#3d160e':'#061722'
    c.fillRect(0,0,768,192)
    c.strokeStyle=fault?'#942219':'#194253'
    c.lineWidth=2
    for(let x=0;x<=768;x+=24)c.strokeRect(x,0,24,192)
    for(let y=0;y<=192;y+=24)c.strokeRect(0,y,768,24)
    c.fillStyle='#b4d8e6'
    c.font='600 24px monospace'
    c.fillText('M / S',20,36)
    c.fillText('BOOST',560,36)
    c.fillStyle=ink
    c.font='bold 76px monospace'
    c.fillText(String(Math.round(ship.speed)).padStart(3,'0'),19,114)
    c.font='bold 58px monospace'
    c.fillText(fault?'OFF':Math.round(ship.boost)+'%',556,108)
    for(let i=0;i<13;i++){
      c.fillStyle=i<ship.speed/ship.maxSpeed*13?ink:'#294454'
      c.fillRect(20+i*14,133,10,19)
      c.fillStyle=!fault&&i<ship.boost*.13?ink:'#294454'
      c.fillRect(553+i*14,133,10,19)
    }
    c.save()
    c.translate(384,101)
    c.strokeStyle=ink
    c.lineWidth=3
    for(const r of [42,78]){
      c.beginPath()
      c.arc(0,0,r,0,Math.PI*2)
      c.stroke()
    }
    c.rotate(-ship.bank)
    for(const y of [-21,0,21]){
      c.fillStyle=y?'#5e94a9':ink
      c.fillRect(-119,y,92,y?2:5)
      c.fillRect(27,y,92,y?2:5)
    }
    c.restore()
    c.fillStyle='#ffac56'
    c.fillRect(378,94,12,12)
    map.needsUpdate=true
  }
  return {update,dispose:()=>map.dispose()}
}

function yoke(group){
  const {put,box,beam,finish}=assembly(group)
  for(const side of [-1,1]){
    beam([0,-.17],[side*.46,-.12],.042,.071,.066,metal)
    beam([side*.46,-.12],[side*.49,.13],.051,.058,.078,rubber)
    box(side*.49,.14,.061,.131,.092,.078,rail)
    box(side*.493,.164,.108,.07,.028,.026,amber,0,true)
    // Gauntlet, cuff, fingers curled around the two sticks and opposing thumb.
    beam([side*.54,.022],[side*.647,-.13],.105,.15,.112,white)
    box(side*.572,-.025,.151,.154,.064,.058,rubber,.55*side)
    box(side*.572,-.025,.18,.157,.015,.02,amber,.55*side,true)
    put(new T.SphereGeometry(1,10,7).scale(.093,.09,.059),rubber,.52*side,.044,.121)
    for(let i=0;i<4;i++){
      const x=(.528-i*.005)*side
      put(new T.CapsuleGeometry(.02,.045,2,7).rotateZ(Math.PI/2),white,x,.089-i*.035,.153,-side*.18)
    }
    put(new T.CapsuleGeometry(.027,.059,2,7),white,.448*side,.054,.152,-side*.47)
    box(side*.517,.043,.184,.044,.094,.012,metal,-side*.21)
  }
  finish()
}

export function createBridge(camera){
  const root=new T.Group(),frame=new T.Group(),panel=new T.Group(),grips=new T.Group()
  root.position.z=-1
  root.add(frame,panel)
  panel.add(grips)
  camera.add(root)
  cockpitFrame(frame)
  const display=dashboard(panel)
  yoke(grips)
  grips.position.set(0,-.875,0)
  grips.scale.x=1.52
  function update(state,time,shake){
    const a=camera.aspect,half=Math.tan(camera.fov*Math.PI/360)
    root.scale.setScalar(half)
    frame.scale.x=a/1.78
    const small=Math.max(0,1-a/1.23)
    panel.scale.set(Math.min(1,a/1.03),1-small*.6,1)
    panel.position.y=.05-small*.22
    root.position.y=half*(.004*Math.sin(time*2.8)+shake*.016*Math.sin(time*41))
    root.position.x=half*shake*.015*Math.cos(time*37)
    grips.rotation.z=state.ship.bank*.35
    display.update(state,time)
  }
  return {update,dispose:display.dispose}
}
