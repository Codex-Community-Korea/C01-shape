import * as T from 'three'
import {SIZE,delta,wrap} from './terrain.mjs'

// Each instance projects one tread or sole onto one 1 m terrain square.
// Reuse the terrain diagonal even where a tyre straddles a sharp ridge.
const vertexShader=`
attribute vec4 corners;
attribute vec4 cell;
attribute vec4 tread;
varying vec4 local;
varying float fade;
void main(){
  vec2 uvCell=position.xy;
  vec2 d=cell.zw+uvCell;
  local=vec4(dot(d,tread.xy),dot(d,vec2(-tread.y,tread.x)),tread.zw);
  float y=mix(mix(corners.x,corners.y,uvCell.x),mix(corners.z,corners.w,uvCell.x),uvCell.y);
  vec2 xz=cell.xy+uvCell;
  fade=1.-smoothstep(12.,26.,distance(xz,cameraPosition.xz));
  gl_Position=projectionMatrix*viewMatrix*vec4(xz.x,y,xz.y,1.);
}`

const fragmentShader=`
varying vec4 local;
varying float fade;
void main(){
  float along=local.x;
  float side=abs(local.y);
  float cut;
  float aa=clamp(fwidth(along)+fwidth(side),.004,.08)*.45;
  if(local.z>0.){
    if(along<0. || along>=local.z || side>.22)discard;
    // Four 45 cm radius wheels, each with eighteen paired lugs.
    float lug=cos(40.*(along+local.w-side*.35));
    float depth=.34+.105*lug*(1.-smoothstep(.018,.055,aa));
    cut=depth*(1.-smoothstep(.16-aa,.19+aa,side));
  }else{
    float toe=length(vec2(max(0.,along-.073),side))-.105;
    float heel=max(abs(along+.114)-.057,side-.085);
    float edge=along>-.035?max(toe,-along-.035):heel;
    cut=(.46+.08*cos(114.*along))*(1.-smoothstep(-aa,aa,edge));
  }
  gl_FragColor=vec4(.075,.031,.055,cut*fade);
}`

const stride=.66, axle=.94, capacity=16384
const onGround=p=>p&&!p.air&&p.grounded!==false
function span(a,b){
  if(!onGround(a)||!onGround(b)||b.start||!!a.rover!==!!b.rover)return 0
  const d=Math.hypot(delta(b.x-a.x),delta(b.z-a.z))
  return d>=.01&&d<=(SIZE===1536?12:5)?d:0
}

// Distance along a tyre line to the intersection with its neighbour.
// At a reversal, end both lines at the axle instead of extending them.
function join(previous,u,v){
  if(!previous?.d)return 0
  const {u:x,v:z}=previous
  const dot=x*u+z*v
  return dot>0?axle*(u*z-v*x)/(1+dot):0
}

export function createTracks(scene,ground){
  const geo=new T.InstancedBufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute([0,0,0,1,0,0,0,1,0,1,1,0],3))
  geo.setIndex([0,2,1,2,3,1])
  function attribute(name){
    const a=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4)
    geo.setAttribute(name,a.setUsage(T.DynamicDrawUsage))
    return a
  }
  const cells=attribute('cell'), corners=attribute('corners'), treads=attribute('tread')
  const paint=new T.ShaderMaterial({vertexShader,fragmentShader,transparent:true,depthWrite:false,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1})
  const mesh=new T.Mesh(geo,paint)
  mesh.name='Survey tracks'
  mesh.frustumCulled=false
  mesh.visible=false
  geo.instanceCount=0
  scene.add(mesh)

  const coverage=new Uint8Array(SIZE*SIZE)
  let count=0
  function project(x,z,u,v,length,phase){
    const endX=x+length*u,endZ=z+length*v
    const minX=Math.floor(Math.min(x,endX)-.22),maxX=Math.floor(Math.max(x,endX)+.22)
    const minZ=Math.floor(Math.min(z,endZ)-.22),maxZ=Math.floor(Math.max(z,endZ)+.22)
    for(let i=minX;i<=maxX;i++)for(let j=minZ;j<=maxZ;j++){
      if(count>=capacity)return
      const k=wrap(i)+wrap(j)*SIZE
      // Limit overdraw where the same route has been driven repeatedly.
      if(coverage[k]>=5)continue
      const dx=i+.5-x,dz=j+.5-z, t=dx*u+dz*v
      const reach=.22+.5*(Math.abs(u)+Math.abs(v))
      if(t< -reach||t>length+reach||Math.abs(dx*v-dz*u)>reach)continue
      coverage[k]++
      cells.setXYZW(count,i,j,i-x,j-z)
      corners.setXYZW(count,ground.height(i,j),ground.height(i+1,j),ground.height(i,j+1),ground.height(i+1,j+1))
      treads.setXYZW(count,u,v,length,phase)
      count++
    }
  }

  // Survey samples are immutable. Cache the length, stride phase and corner
  // once per new sample. Do not retain the old head after a 4096-point shift.
  const legs=new WeakMap()
  let lastTrail,head,tail,size,cx,cz,lastHeight
  function update(player,trail){
    const n=trail.length,revision=ground.excavation?.revision
    // A drill can change the ground under a cached sole or tyre while
    // both the player position and the recorded trail stay unchanged.
    if(lastHeight===revision&&lastTrail===trail&&size===n&&head===trail[0]&&tail===trail[n-1]&&
      Math.abs(player.x-cx)<4&&Math.abs(player.z-cz)<4)return
    const resume=lastTrail===trail&&tail?trail.lastIndexOf(tail):-1
    for(let i=Math.max(1,resume+1);i<n;i++){
      const a=trail[i-1],b=trail[i],d=span(a,b)
      if(!d){legs.delete(b);continue}
      const prev=legs.get(a),u=delta(b.x-a.x)/d,v=delta(b.z-a.z)/d
      legs.set(b,{d,u,v,start:prev?prev.start+prev.d:0,bend:join(prev,u,v)})
    }
    lastTrail=trail
    lastHeight=revision
    size=n
    head=trail[0]
    tail=trail[n-1]
    cx=player.x
    cz=player.z
    count=0
    if(n>1){
      coverage.fill(0)
      for(let i=n-1;i>0&&count<capacity;i--){
        const b=trail[i],a=trail[i-1]
        const dx=delta(a.x-cx),dz=delta(a.z-cz)
        if(dx*dx+dz*dz>42*42)continue
        const leg=legs.get(b)
        if(!leg)continue
        const {d,u,v,start}=leg,x=cx+dx,z=cz+dz
        if(b.rover){
          const from=i>1?leg.bend:0,to=-(legs.get(trail[i+1])?.bend??0)
          for(let side=-1;side<=1;side+=2){
            const offset=side*axle, begin=-side*from, length=d-side*to-begin
            if(length>0)project(x+u*begin-v*offset,z+v*begin+u*offset,u,v,length,start+begin)
          }
        }else{
          for(let j=Math.ceil(start/stride-.5);(j+.5)*stride<start+d;j++){
            const at=(j+.5)*stride-start,offset=j%2?.135:-.135
            project(x+u*at-v*offset,z+v*at+u*offset,u,v,0,0)
          }
        }
      }
    }
    mesh.visible=count>0
    geo.instanceCount=count
    if(count)for(const a of [cells,corners,treads]){
      a.clearUpdateRanges()
      a.addUpdateRange(0,count*4)
      a.needsUpdate=true
    }
  }
  function dispose(){
    mesh.removeFromParent()
    geo.dispose()
    paint.dispose()
  }
  return {update,dispose}
}
