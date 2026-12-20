import * as T from 'three'

const clamp = value => Math.min(1,Math.max(0,value))
const forward = new T.Vector3(0,0,1)
const capacity = 64

// Nested, tapered shells in a single additive draw. Per-vertex alpha keeps
// the violet falloff soft without a full-screen bloom pass or a texture.
function beamGeometry() {
  const vertices=[], colors=[], indices=[], sides=10
  const tint = new T.Color()
  for (const [width,color,opacity] of [
    [.34,0x7330ff,.07], [.225,0x562cff,.14], [.14,0x603cff,.32],
    [.083,0x897aff,.64], [.038,0xf3faff,.98]
  ]) {
    tint.setHex(color)
    let previous
    for (const [z,scale,a] of [[0,.23,0],[.024,1.19,1],[.1,1,1],[.975,.86,1],[1,.33,0]]) {
      const start=vertices.length/3
      for(let j=0;j<sides;j++) {
        const angle=j*Math.PI*2/sides
        vertices.push(width*scale*Math.cos(angle),width*scale*Math.sin(angle),z)
        colors.push(tint.r,tint.g,tint.b,opacity*a)
        if(previous!==undefined) {
          const next=(j+1)%sides
          indices.push(previous+j,previous+next,start+j,previous+next,start+next,start+j)
        }
      }
      previous=start
    }
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,4))
  geometry.setIndex(indices)
  return geometry
}

// A separate shade on each face keeps the mineral legible against both
// orange terrain and black sky. The mission provides the mineral hue.
function crystalGeometry() {
  const geometry=new T.OctahedronGeometry()
  const colors=[],normal=geometry.attributes.normal
  for(let i=0;i<normal.count;i++){
    const k=.72+.28*normal.getY(i)-.23*normal.getX(i)+.24*normal.getZ(i)
    colors.push(k,k,k)
  }
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  return geometry
}

export function createLaser(scene) {
  const root=new T.Group()
  root.name='laser-and-salvage'
  const base={transparent:true,depthWrite:false,toneMapped:false}
  const beam=new T.Mesh(beamGeometry(),new T.MeshBasicMaterial({
    ...base,vertexColors:true,blending:T.AdditiveBlending
  }))
  const gems=new T.InstancedMesh(crystalGeometry(),
    new T.MeshBasicMaterial({...base,vertexColors:true}),capacity*3)
  const wakes=new T.InstancedMesh(new T.OctahedronGeometry(),
    new T.MeshBasicMaterial({...base,blending:T.AdditiveBlending,opacity:.55}),capacity)
  for(const batch of [gems,wakes]){
    batch.count=0
    batch.frustumCulled=false
    batch.instanceMatrix.setUsage(T.DynamicDrawUsage)
  }
  beam.visible=false
  root.add(beam,gems,wakes)
  scene.add(root)

  const direction=new T.Vector3(), head=new T.Vector3(), tail=new T.Vector3()
  const part=new T.Object3D(), color=new T.Color()
  function set(batch) {
    part.updateMatrix()
    batch.setMatrixAt(batch.count,part.matrix)
    batch.setColorAt(batch.count++,color)
  }

  // The curves peel away from the impact, then accelerate toward the nose.
  // Deriving every pose from life makes pausing and replaying deterministic.
  function path(out,drop,ship,t,angle) {
    const f=t*t
    const spread=Math.sin(Math.PI*t)
    out.set(
      drop.x+(ship.x-drop.x)*f+Math.cos(angle+t*2)*spread*1.85,
      drop.y+(ship.y-drop.y)*f+(.9+Math.sin(angle+t*2)*1.3)*spread,
      drop.z+(ship.z-1.6-drop.z)*f
    )
  }

  function update(g,dt) {
    const ray=g.laser
    beam.visible=false
    if(ray?.life>0) {
      direction.subVectors(ray.to,ray.from)
      const length=direction.length()
      if(length>1e-5) {
        const remaining=clamp(ray.life/.18)
        const width=.52+.48*Math.sqrt(remaining)
        beam.visible=true
        beam.position.copy(ray.from)
        beam.scale.set(width,width,length)
        beam.quaternion.setFromUnitVectors(forward,direction.normalize())
        beam.material.opacity=clamp(remaining*2.7)
      }
    }
    gems.count=wakes.count=0
    for(const drop of g.salvage ?? []) {
      if(wakes.count===capacity) break
      if(!(drop.life>0)) continue
      const t=1-clamp(drop.life/.68)
      const angle=drop.x*1.61+drop.y*3.08+drop.z*.31+(drop.tone%37)*.55
      path(head,drop,g.ship,t,angle)
      const size=(.14+.003*Math.min(90,Math.abs(head.z)))*clamp((1-t)*7)
      color.setHex(drop.tone)
      for(let j=0;j<3;j++){
        const a=angle+2.4*j+t*6
        const s=j===0?size:size*.39
        const offset=j===0?0:size*1.52
        part.position.set(head.x+offset*Math.cos(a),head.y+offset*Math.sin(a),head.z-offset)
        part.rotation.set(.32*Math.sin(a),a*1.4,a)
        part.scale.set(.66*s,1.25*s,.78*s)
        set(gems)
      }
      path(tail,drop,g.ship,Math.max(0,t-.044),angle)
      direction.subVectors(head,tail)
      const length=direction.length()
      part.position.lerpVectors(head,tail,.5)
      if(length>0) part.quaternion.setFromUnitVectors(forward,direction.normalize())
      part.scale.set(size*.44,size*.44,Math.max(size,length*.62))
      set(wakes)
    }
    for(const batch of [gems,wakes]){
      batch.visible=batch.count>0
      if(batch.visible){
        batch.instanceMatrix.needsUpdate=true
        batch.instanceColor.needsUpdate=true
      }
    }
  }

  function dispose() {
    if(!root.children.length)return
    root.removeFromParent()
    for(const mesh of root.children){
      if(mesh.isInstancedMesh)mesh.dispose()
      mesh.geometry.dispose()
      mesh.material.dispose()
    }
    root.clear()
  }
  return {update,dispose}
}
