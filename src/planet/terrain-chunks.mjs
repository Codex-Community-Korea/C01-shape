import {Box3,BufferAttribute,BufferGeometry,Frustum,Matrix4,Mesh,Sphere,Vector3} from 'three'

const box=new Box3(), matrix=new Matrix4(), view=new Frustum()

// Every wrapped copy shares the same static buffers. Pick the visible range
// immediately before each draw, independently for the eye and the sunlight.
class TerrainBand extends Mesh {
  intersectsFrustum(frustum){
    return frustum.intersectsBox(box.copy(this.geometry.boundingBox).applyMatrix4(this.matrixWorld))
  }
  clip(camera){
    const g=this.geometry, cells=g.userData.cells
    const m=matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(this.matrixWorld)
    view.setFromProjectionMatrix(m,camera.coordinateSystem,camera.reversedDepth)
    let a=0,b=cells.length-1
    while(a<=b&&!view.intersectsBox(cells[a].box))a++
    while(b>a&&!view.intersectsBox(cells[b].box))b--
    if(a>b)g.setDrawRange(0,0)
    else g.setDrawRange(cells[a].start,cells[b].end-cells[a].start)
  }
  onBeforeRender(renderer,scene,camera){this.clip(camera)}
  onBeforeShadow(renderer,object,camera,shadowCamera){this.clip(shadowCamera)}
  onAfterRender(){this.geometry.setDrawRange(0,Infinity)}
  onAfterShadow(){this.geometry.setDrawRange(0,Infinity)}
}

// Keep the original 1 m grid, including its diagonals and edge normals. Reorder
// triangle indices into bands of 24 m, each holding contiguous 8 m sections.
export function addTerrain(tile,land,material,step=24,width=8){
  const {widthSegments:w,heightSegments:h}=land.parameters
  const source=land.index.array
  const v=new Vector3()
  for(let z=0;z<h;z+=step){
    const g=new BufferGeometry(),dz=Math.min(step,h-z)
    for(const name in land.attributes)g.setAttribute(name,land.attributes[name])
    const indices=new Uint32Array(w*dz*6)
    g.boundingBox=new Box3()
    g.userData.cells=[]
    for(let x=0;x<w;x+=width){
      const dx=Math.min(width,w-x),start=x*dz*6,end=(x+dx)*dz*6
      const box=new Box3()
      for(let j=0;j<=dz;j++){
        const row=(z+j)*(w+1)+x
        for(let i=0;i<=dx;i++)box.expandByPoint(v.fromBufferAttribute(land.attributes.position,row+i))
        if(j===dz)break
        const at=6*((z+j)*w+x)
        indices.set(source.subarray(at,at+6*dx),start+6*j*dx)
      }
      g.boundingBox.union(box)
      g.userData.cells.push({box,start,end})
    }
    g.setIndex(new BufferAttribute(indices,1))
    g.boundingSphere=g.boundingBox.getBoundingSphere(new Sphere())
    tile.add(new TerrainBand(g,material))
  }
}
