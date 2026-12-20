import {Color, PlaneGeometry} from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

// The hangar has one factory finish. Frame and equipment choices do not
// unlock additional paint jobs or change the campaign save.
const factory=Object.freeze({id:'kite-01',name:'KITE 01',color:'#ffa656'})
export const skinOptions=Object.freeze([factory])
const preference='starfall.kite.skin.v1'
const supported=id=>skinOptions.find(s=>s.id===id)?.id??factory.id

export function currentSkin() {
  try { return supported(globalThis.localStorage?.getItem(preference)) }
  catch { return factory.id }
}

export function rememberSkin(id) {
  const selected=supported(id)
  try { globalThis.localStorage?.setItem(preference,selected) }
  catch { /* The single factory finish also works in a storage-free preview. */ }
  return selected
}

// The starboard wing has a flat ceramic inspection bay. Cut the number and
// witness bars from flat strips so the mark does not depend on an installed font.
function deckNumber(geometry) {
  const pieces=[geometry]
  function strip(x,z,w,h,angle=0,ink=0x212125) {
    const plane=new PlaneGeometry(w,h).rotateZ(angle).rotateX(-Math.PI/2).translate(x,.054,z)
    const g=plane.toNonIndexed()
    plane.dispose()
    g.deleteAttribute('uv')
    const tint=new Color(ink)
    const colors=g.attributes.normal.clone()
    for(let i=0;i<colors.count;i++) colors.setXYZ(i,tint.r,tint.g,tint.b)
    g.setAttribute('color',colors)
    pieces.push(g)
  }
  for(const x of [1.01,1.17]) strip(x,-.685,.046,.318)
  for(const z of [-.822,-.548]) strip(1.09,z,.117,.044)
  strip(1.336,-.685,.048,.318)
  strip(1.29,-.798,.083,.045,.55)
  strip(1.332,-.548,.145,.044)
  strip(1.193,-.458,.43,.023)
  for(const x of [1.04,1.13,1.22]) strip(x,-.386,.041,.078,-.37,0xf45a18)
  const result=mergeGeometries(pieces)
  for(const part of pieces) part.dispose()
  return result
}

// Mount after addAirframeDetail and before adding the removable equipment.
// The existing detail disposer owns both the merged buffer and paint reset.
export function applySkin(craft,id=currentSkin()) {
  const selected=supported(id)
  const root=craft?.root
  if(root?.name!=='KITE 01') return selected
  const skin=root.getObjectByName('airframe-skin')
  if(!skin || skin.userData.skinId===selected) return selected
  const paint=new Color()
  const {color,position}=skin.geometry.attributes
  for(let i=0;i<color.count;i++) {
    const tone=paint.fromBufferAttribute(color,i).getHex()
    if(tone===0xf7f8f6) paint.setHex(0xf8efe0)
    else if(tone===0xff651a) paint.setHex(Math.abs(position.getX(i))>2.54 ? 0xf45a18 : 0xf56825)
    else if(tone===0x090f18) paint.setHex(0x131624)
    else continue
    color.setXYZ(i,paint.r,paint.g,paint.b)
  }
  skin.geometry=deckNumber(skin.geometry)
  root.getObjectByName('bank').traverse(({material:m})=>{
    if(!m?.isMeshStandardMaterial) return
    const base=m.color.getHex()
    if(base===0xf3f5f7) {
      m.color.setHex(0xf8efe0)
      m.roughness=.48
    } else if(base===0xff661c) m.color.setHex(0xf56825)
  })
  skin.userData.skinId=selected
  return selected
}
