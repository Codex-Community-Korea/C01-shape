import * as T from 'three'

// One repeating patch of fine wind ripples, in metres. Mipmaps keep the
// ridges from sparkling as they recede under the flight camera.
export function windScour(){
  const size=256, pixels=new Uint8Array(size*size*4)
  const {sin,cos,PI}=Math
  for(let y=0,i=0;y<size;y++)for(let x=0;x<size;x++){
    const u=x*2*PI/size, v=y*2*PI/size
    const bend=sin(u*2+v)+.32*cos(v*4-u*3)
    const sweep=cos(7*u+3*v+2*bend)
    const ridge=sin(13*v-4*u+4*bend+sweep)
    const grain=((Math.imul(x+331*y,1274126177)>>>16)%47)-23
    const intensity=Math.min(255,211+grain+18*sweep+16*ridge+12*sin(35*v+8*u+bend*6))
    pixels[i++]=intensity
    pixels[i++]=intensity*.97
    pixels[i++]=intensity*.92
    pixels[i++]=255
  }
  const texture=new T.DataTexture(pixels,size,size)
  texture.wrapS=texture.wrapT=T.RepeatWrapping
  texture.magFilter=T.LinearFilter
  texture.minFilter=T.LinearMipmapLinearFilter
  texture.generateMipmaps=true
  texture.needsUpdate=true
  return texture
}

// Bake the silhouettes of the outcrops into the sampled ground's vertex
// colours. This also works without a shadow map on the low graphics preset.
export function shadeFloor(parent,formations,sample){
  const cols=97, rows=385
  const height=new Float32Array(cols*rows).fill(NaN)
  // A strip can receive a shadow from the next strip before its mesh exists.
  function heightAt(x,z){
    const k=z*cols+x
    if(Number.isNaN(height[k]))height[k]=sample?.(x*2-96,48-z*2)??-500
    return height[k]
  }
  const floor=parent.children.filter(o=>o.name.startsWith('mars-surface-'))
  function surface(tile,fn){
    const {position:p,color:c}=tile.geometry.attributes
    for(let i=0;i<p.count;i++){
      const x=(p.getX(i)+96)/2, z=(48-p.getZ(i))/2
      fn(x,z,p.getY(i),c,i)
    }
  }
  for(const tile of floor)surface(tile,(x,z,y)=>{height[z*cols+x]=y})
  const corners=[new T.Vector3(),new T.Vector3(),new T.Vector3()]
  function raster(mesh){
    if(!mesh.isMesh||mesh.isInstancedMesh)return
    const geo=mesh.geometry, p=geo.attributes.position
    for(let i=0;i<(geo.index??p).count;i+=3){
      for(let j=0;j<3;j++){
        const v=corners[j].fromBufferAttribute(p,geo.index?.getX(i+j)??i+j).applyMatrix4(mesh.matrixWorld)
        v.x=(v.x+96)*.5
        v.z=(48-v.z)*.5
      }
      const [a,b,c]=corners
      const bx=b.x-a.x,bz=b.z-a.z,cx=c.x-a.x,cz=c.z-a.z, det=bx*cz-bz*cx
      if(Math.abs(det)<1e-6)continue
      const x0=Math.max(0,Math.ceil(Math.min(a.x,b.x,c.x))),x1=Math.min(cols-1,Math.max(a.x,b.x,c.x))
      const z0=Math.max(0,Math.ceil(Math.min(a.z,b.z,c.z))),z1=Math.min(rows-1,Math.max(a.z,b.z,c.z))
      for(let z=z0;z<=z1;z++)for(let x=x0;x<=x1;x++){
        const u=((x-a.x)*cz-(z-a.z)*cx)/det
        const v=((z-a.z)*bx-(x-a.x)*bz)/det
        if(u<0||v<0||u+v>1)continue
        const k=z*cols+x
        height[k]=Math.max(heightAt(x,z),a.y*(1-u-v)+b.y*u+c.y*v)
      }
    }
  }
  for(const obj of formations){
    obj.updateWorldMatrix(true,true)
    obj.traverse(raster)
  }
  function shade(x,z,y,c,i){
    let shade=0
    for(let n=1;n<=18&&z+n<rows;n++){
      const offset=x-Math.round(.48*n)
      if(offset<0)break
      const rise=heightAt(offset,z+n)-y-n*.96
      shade=Math.max(shade,Math.min(1,rise/(1+n*.17)))
    }
    c.setXYZ(i,c.getX(i)*(1-.69*shade),c.getY(i)*(1-.56*shade),c.getZ(i)*(1-.28*shade))
  }
  for(const tile of floor)surface(tile,shade)
  return shade
}
