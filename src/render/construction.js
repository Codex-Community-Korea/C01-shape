// Keep placement and mining on the metre grid. Render a continuous hull
// across shared faces, including the edges of independently rebuilt chunks.
import { Color,Vector3 } from 'three';
import { B } from '../data/blocks.js';

const templates=new Map();
const panel=id=>id===B.PANEL || id===B.BRICK;
const light=id=>id===B.CRYSTAL_LAMP || id===B.LAMP;
const joins=id=>panel(id)||id===B.GLASS||light(id);
const east=1,south=2,west=4,north=8,up=16,down=32;
const corners=[[1,1,east,south],[-1,1,west,south],[-1,-1,west,north],[1,-1,east,north]];

export function moduleShape(read,x,y,z,id) {
  const a=read(x+1,y,z), b=read(x,y,z+1), c=read(x-1,y,z), d=read(x,y,z-1);
  const above=read(x,y+1,z), below=read(x,y-1,z);
  // Recess lights in the walkway. Freestanding lamps and crystalline
  // ornaments retain their own silhouette and precise contact meshes.
  if(light(id) && !(above===B.AIR && (panel(a)&&panel(c) || panel(b)&&panel(d)))) return null;
  const mask=(joins(a)?east:0)|(joins(b)?south:0)|(joins(c)?west:0)|
    (joins(d)?north:0)|(panel(above)?up:0)|(panel(below)?down:0);
  // Glass and lamps meet the frame flush but cannot seal a wall. Retain
  // the reveal behind them. Only opaque panel joins can omit triangles.
  const closed=(panel(a)?east:0)|(panel(b)?south:0)|(panel(c)?west:0)|(panel(d)?north:0);
  const key=(mask*16+closed)*256+id;
  if(!templates.has(key)) templates.set(key,build(id,mask,closed));
  return templates.get(key);
}

function build(id,mask,closed) {
  const ceramic=id===B.BRICK;
  const deck=!(mask&(up|down)) && (mask&15);
  const wall=deck ? 0x506270 : ceramic?0xb9603a:0xd7e0e0;
  const top=ceramic?0x94614a:0x53697a;
  const rim=0x293d49, seal=0x142836, accent=ceramic?0xffac46:0x67f4ff;
  const pos=[],nor=[],col=[],gl=[];
  const color=new Color(),n=new Vector3(),edge=new Vector3();
  function triangle(a,b,c,tint,glow=0) {
    n.subVectors(b,a).cross(edge.subVectors(c,a)).normalize();
    color.setHex(tint);
    for(const v of [a,b,c]) {
      pos.push(v.x,v.y,v.z);
      nor.push(n.x,n.y,n.z);
      col.push(color.r,color.g,color.b);
      gl.push(glow);
    }
  }
  function quad(a,b,c,d,tint,glow) {
    triangle(a,b,c,tint,glow);
    triangle(a,c,d,tint,glow);
  }
  // Four quarter arcs where both sides meet open air. A touching module
  // instead ends flush at the seam, without a per-block bevel or grout.
  function ring(h,inset) {
    const path=[];
    for(let i=0;i<4;i++) {
      const [sx,sz,xb,zb]=corners[i];
      if(mask&(xb|zb)) {
        path.push(new Vector3(sx*(mask&xb ? .5 : .5-inset),h,sz*(mask&zb ? .5 : .5-inset)));
      } else {
        const r=deck ? .38 : .34;
        for(let j=0;j<=4;j++) {
          const angle=(i+j/4)*Math.PI/2;
          path.push(new Vector3(sx*(.5-r)+Math.cos(angle)*(r-inset),h,sz*(.5-r)+Math.sin(angle)*(r-inset)));
        }
      }
    }
    return path;
  }
  function cap(path,y,tint) {
    const center=new Vector3(0,y,0);
    for(let i=0;i<path.length;i++) {
      const a=path[i], b=path[(i+1)%path.length];
      if(y>0) triangle(center,b,a,tint);
      else triangle(center,a,b,tint);
    }
  }
  let last;
  function band(y,inset,tint,glow=0) {
    const next=ring(y,inset);
    if(last) for(let i=0;i<next.length;i++) {
      const j=(i+1)%next.length;
      const a=last[i],b=last[j];
      if((a.x===b.x && Math.abs(a.x)===.5 && closed&(a.x>0?east:west)) ||
         (a.z===b.z && Math.abs(a.z)===.5 && closed&(a.z>0?south:north))) continue;
      quad(a,next[i],next[j],b,tint,glow);
    }
    last=next;
  }
  if(mask&down) band(-.5,0);
  else {
    band(-.5,.08);
    cap(last,-.5,rim);
    band(-.41,.012,seal);
    band(-.33,0,rim);
  }
  if(mask&up) band(.5,0,wall);
  else {
    band(.27,0,wall);
    band(.34,.012,rim);
    band(.378,.012,accent,.55);
    band(.44,deck ? .026 : .055,rim);
    if(!deck) band(.484,.12,wall);
    band(.5,deck ? .094 : .21,deck ? 0xb5c2c4 : wall);
    if(deck) {
      // Twin luminous edge guides follow the same curve as the fascia.
      band(.5,.145,seal);
      band(.5,.185,accent,.85);
    }
    if(light(id)) band(.49,.20,rim);
    cap(last,light(id) ? .49 : .5,deck ? top : wall);
  }
  if(light(id)) {
    const warm=id===B.LAMP;
    const axis=(mask&5)===5;
    const point=(u,v)=>new Vector3(axis?u:v,.5,axis?v:-u);
    for(const side of [-1,1]) {
      const a=side*.11,b=a+.068;
      quad(point(-.28,a),point(-.28,b),point(.28,b),point(.28,a),warm?0xffbb5a:0x6befff,2);
    }
  }
  return {pos:new Float32Array(pos),nor:new Float32Array(nor),col:new Float32Array(col),
    gl:new Float32Array(gl),sw:new Float32Array(gl.length),n:gl.length};
}
