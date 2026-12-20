import * as T from 'three'
import jets from './engines.json'

// Fixed bearing carriers around VECTOR's four live exhaust bells. +Z is aft.
// Radii and axial distances use each nozzle's own exit radius as their unit.
export function fitEngines(hull){
  const group=new T.Group()
  group.name='VECTOR 27 · split heat shields'
  const steel=0x8997a3,carbon=0x182430,ceramic=0xe8e5d7,oxide=0x982331
  const bronze=0xc37c43,edge=0x536370,teal=0x44f4e7
  const metal={xyz:[],rgb:[]},tile={xyz:[],rgb:[]},light={xyz:[],rgb:[]}
  const color=new T.Color()
  for(const [x,y,z,r] of jets[1]){
    const side=Math.sign(x),outer=Math.abs(x)>1
    const local=(u,v,d)=>[x+side*r*u,y+r*v,z+r*d]
    function triangle(layer,a,b,c){
      if(side<0)[b,c]=[c,b]
      layer.xyz.push(...a,...b,...c)
      for(let i=0;i<3;i++)layer.rgb.push(color.r,color.g,color.b)
    }
    // Sweep a closed chamfered section, including cut faces at the split.
    // The staggered trailing edge clears the twenty moving petals inside.
    function arc(layer,tint,from,to,section,sweep=0){
      color.setHex(tint)
      const count=Math.ceil((to-from)/8)
      let prev
      for(let i=0;i<=count;i++){
        const angle=T.MathUtils.degToRad(from+(to-from)*i/count)
        const c=Math.cos(angle),s=Math.sin(angle)
        const ring=section.map(([d,w])=>local(w*c,w*s,d+sweep*c))
        if(prev)for(let j=0;j<ring.length;j++){
          const k=(j+1)%ring.length
          triangle(layer,prev[j],ring[j],ring[k])
          triangle(layer,prev[j],ring[k],prev[k])
        }
        if(to-from<360&&(i===0||i===count))for(let j=2;j<ring.length;j++){
          if(i===0)triangle(layer,ring[0],ring[j-1],ring[j])
          else triangle(layer,ring[0],ring[j],ring[j-1])
        }
        prev=ring
      }
    }
    // Bearing seat touches the original housing forward of the hinge line.
    arc(metal,carbon,-180,180,[[-.55,.96],[-.54,1.073],[-.32,1.132],[.056,1.132],[.087,1.054],[-.26,.96]])
    arc(metal,bronze,-180,180,[[-.15,1.12],[-.14,1.147],[-.055,1.147],[-.04,1.12]])
    const limit=outer?171:134
    for(const sign of [-1,1]){
      for(const [start,end] of [[7,80],[99,limit]]){
        const a=sign===1?start:-end,b=sign===1?end:-start
        const swept=start===7?.24:.13
        const strip=(layer,tint,margin,section)=>arc(layer,tint,a+margin,b-margin,section,swept)
        // The inboard pair remains open at the centreline. Each shield carries
        // a stepped cooling jacket, a recessed luminous channel and a ceramic lip.
        strip(metal,carbon,0,[[-1.38,1.108],[-1.12,1.31],[-.57,1.388],[.33,1.337],[.52,1.246],[.52,1.139]])
        strip(tile,oxide,1,[[-1.34,1.095],[-1.06,1.375],[-.62,1.43],[-.49,1.399],[-.42,1.341],[-1.1,1.21]])
        strip(metal,steel,1,[[-.49,1.36],[-.45,1.415],[-.37,1.408],[-.32,1.34]])
        for(const d of [-.24,-.065,.11]){
          const radius=1.38-d*.06
          strip(metal,edge,3,[[d-.04,radius-.033],[d,radius+.044],[d+.051,radius+.044],[d+.095,radius-.045]])
        }
        strip(tile,ceramic,1,[[.215,1.329],[.303,1.404],[.472,1.368],[.59,1.297],[.56,1.257],[.31,1.29]])
        strip(metal,bronze,1,[[.482,1.137],[.494,1.19],[.557,1.181],[.566,1.139]])
        strip(light,teal,3,[[.513,1.189],[.519,1.263],[.556,1.255],[.556,1.188]])
      }
    }
    // Outboard clevis with a recessed axial status strip.
    arc(metal,steel,-7,7,[[-1.03,1.11],[-.79,1.38],[.10,1.415],[.39,1.221],[.36,1.139]])
    arc(metal,carbon,-5,5,[[-.72,1.34],[-.64,1.427],[.04,1.45],[.24,1.33]])
    arc(light,teal,-1.7,1.7,[[-.59,1.419],[-.60,1.441],[.012,1.461],[.022,1.431]])
  }
  // One draw call per finish, regardless of the number of vanes and shells.
  function batch({xyz,rgb},material){
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
    geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
    geo.computeVertexNormals()
    group.add(new T.Mesh(geo,material))
  }
  batch(metal,new T.MeshStandardMaterial({vertexColors:true,roughness:.36,metalness:.65}))
  batch(tile,new T.MeshStandardMaterial({vertexColors:true,roughness:.33,metalness:.28}))
  batch(light,new T.MeshBasicMaterial({vertexColors:true,toneMapped:false}))
  hull.add(group)
  return group
}
