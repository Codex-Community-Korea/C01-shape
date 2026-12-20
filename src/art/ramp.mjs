import {Group,Mesh,BoxGeometry,MeshStandardMaterial} from 'three'

// A folding walkway follows the same support plane as the pilot, on either side.
export function createRamp({start,end,side,width}){
  const group=new Group()
  const steel=new MeshStandardMaterial({color:0x526278,metalness:.26})
  const dark=new MeshStandardMaterial({color:0x283441})
  const orange=new MeshStandardMaterial({color:0xff6928})
  const light=new MeshStandardMaterial({color:0xc6ffff,emissive:0x52cdcc})
  const cube=new BoxGeometry()
  function block(parent,m,x,y,z,w,h,d){
    const part=new Mesh(cube,m)
    part.scale.set(w,h,d)
    part.position.set(x,y,z)
    part.castShadow=part.receiveShadow=true
    parent.add(part)
  }
  group.position.set(start.x,start.y,start.z)
  group.rotation.y=side<0?Math.PI:0
  const deck=new Group(), len=Math.hypot(start.x-end.x,start.y-end.y)
  group.add(deck)
  deck.rotation.z=Math.atan2(end.y-start.y,Math.abs(end.x-start.x))
  block(deck,dark,len/2,-.09,0,len,.15,width)
  for(let j=0;j<12;j++){
    block(deck,j===11?orange:steel,len*(j+.5)/12,-.025,0,len/12-.03,.05,width-.14)
  }
  for(const s of [-1,1]){
    block(deck,orange,len/2,-.042,s*width*.47,len,.11,.075)
    for(let i=0;i<3;i++)block(deck,light,.22+i*(len-.44)/2,.025,s*width*.47,.26,.025,.049)
  }
  block(group,steel,-1.04,-.084,0,2.12,.13,width)
  block(group,orange,0,-.05,0,.13,.1,width)
  return group
}
