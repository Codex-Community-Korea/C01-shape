// A fluted desert trunk with offset fans. Build a few deterministic forms
// once, then append them to the existing chunk decoration buffer.
import { Color, Vector3 as V } from 'three';
import { mulberry32 } from '../core/noise.js';

const tau = Math.PI*2;
const lateral = (angle,r,y=0) => new V(Math.cos(angle)*r,y,Math.sin(angle)*r);
const mix = (a,b,t) => a.clone().lerp(b,t);
const bark = [0x583d36,0x855343,0xa36c51,0xc48b60,0xf4c886].map(n=>new Color(n));
const species = [
  [0x492d42,0x983744,0xc6523a,0xee9755,0xfbc674],
  [0x19343e,0x1e5e59,0x347d71,0x78b385,0xcde09c],
].map(p=>p.map(n=>new Color(n)));

function mesh() {
  const pos=[], nor=[], col=[], gl=[], sw=[], vein=[];
  // A face and its smoothed corner normals are consumed immediately.
  const face=new V(), edge=new V(), corner=new V();
  const attributes=new WeakMap();
  const vertex = (p,n,c,g) => {
    const attr=attributes.get(p);
    if (attr) n=corner.copy(n).lerp(attr.axis,.69).normalize();
    pos.push(p.x,p.y,p.z); nor.push(n.x,n.y,n.z);
    col.push(c.r,c.g,c.b); gl.push(g); sw.push(attr?.bend ?? 0);
    vein.push(attr?.vein ?? 1);
  };
  const tri = (a,b,c,ca,cb=ca,cc=ca,glow=0) => {
    const n = face.subVectors(b,a).cross(edge.subVectors(c,a)).normalize();
    vertex(a,n,ca,glow); vertex(b,n,cb,glow); vertex(c,n,cc,glow);
  };
  // Irregular cross-sections follow the axis of each limb. Carry the
  // cross-section orientation from ring to ring so a bent limb doesn't twist.
  const branch = (path,radii,count,seed=0,cut=false) => {
    const axis = path.at(-1).clone().sub(path[0]).normalize();
    const u = new V(1,0,0).addScaledVector(axis,-axis.x).normalize();
    const v = axis.clone().cross(u);
    const rings=path.map((p,k)=>radii[k]===0 ? null : Array.from({length:count},(_,i)=>{
      const a=tau*i/count+seed+.065*k;
      const r=radii[k]*(i%2 ? .89 : 1.06);
      const direction = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v,Math.sin(a));
      const point=p.clone().addScaledVector(direction,r);
      attributes.set(point,{axis:direction,bend:-1,vein:1});
      return point;
    }));
    for(let i=0;i<count;i++){
      const j=(i+1)%count;
      for(let k=1;k<path.length;k++){
        const r=rings[k-1], t=rings[k];
        const tone=bark[(i+Math.floor(seed*3))%5===1?2:i%2?0:1];
        const bottom=k===1?mix(tone,bark[0],.65):tone;
        const light=mix(tone,bark[3],.16+k/path.length*.28);
        tri(r[i],r[j],t?t[i]:path[k],bottom,tone,light,.07);
        if(t)tri(t[i],r[j],t[j],light,tone,tone,.07);
      }
      if(cut){
        const p=path.at(-1), r=rings.at(-1);
        const a=mix(p,r[i],.77), b=mix(p,r[j],.77);
        const ri=r[i].clone(), rj=r[j].clone();
        tri(ri,rj,a,bark[1]); tri(a,rj,b,bark[1]);
        tri(a,b,p,bark[4],bark[4],bark[2]);
        tri(rings[0][j].clone(),rings[0][i].clone(),path[0],bark[1]);
      }
    }
  };
  const finish = () => ({
    pos:Float32Array.from(pos), nor:Float32Array.from(nor), col:Float32Array.from(col),
    gl:Float32Array.from(gl), sw:Float32Array.from(sw), vein:Float32Array.from(vein), n:pos.length/3,
  });
  return { tri, branch, finish, attributes };
}

// Cut stems have a continuous cap. A placed log occupies just its own cell.
export function timber(stump) {
  const m=mesh();
  m.branch([new V(0,stump ? -.42 : .003,0),new V(0,.94,0),new V(0,.997,0)],
    stump?[.51,.31,.28]:[.48,.48,.46],12,.09,true);
  return m.finish();
}

export function starwood(teal, form) {
  const rng=mulberry32(823+form*97+teal*57), m=mesh();
  const colors=species[teal], lean=(rng()-.5)*.62;
  const drift=[-.47,.05,.48][form], spread=[1.08,1,.87][form];
  const apex=new V(drift*.77,4.34+form*.08,.05);
  const shoulder=new V(lean,2.21+rng()*.28,.05), fork=new V(lean+.22,2.98,-.12);
  m.branch([new V(0,-.55,0),new V(0,.14,0),new V(-.07,.62,.08),
    new V(.045,1.58,.01),shoulder,fork,apex],
    [.53,.49,.34,.285,.265,.19,.075],11,.16);
  for(let i=0;i<6;i++){
    const a=i*tau/6+rng()*.35;
    m.branch([new V(0,.84+rng()*.43,0),lateral(a,.44,.19),
      lateral(a+.12,.82+rng()*.23,-.16)], [.17,.155,0],4,a);
  }

  // Fold the blades down the midrib. Their bases stay attached while the
  // outer edge flexes in wind. Wide lower fans shade the narrow new growth.
  function fan(o, angle, size) {
    const twist=rng()*tau;
    for(let j=0;j<13;j++){
      const a=twist+j*2.4;
      const age=j/13;
      const l=size*(.88+rng()*.27)*(1-age*.44);
      const along=lateral(a,l), cross=lateral(a+Math.PI/2,l*(teal ? .219 : .284));
      const rise=size*(.07+age*(teal ? .64 : .48)+.12*Math.cos(a-angle));
      const onBlade=(d,y)=>new V(o.x+along.x*d,o.y+y,o.z+along.z*d);
      const base=onBlade(0,-.045), mid=onBlade(.48,rise*.86+.12);
      const a1=onBlade(.46,rise*.86+.035).add(cross), b1=onBlade(.46,rise*.86+.035).sub(cross);
      const end=onBlade(.79,rise-.018);
      const a2=onBlade(.79,rise-.092).addScaledVector(cross,.74);
      const b2=onBlade(.79,rise-.092).addScaledVector(cross,-.74);
      const tip=onBlade(1,rise-(teal ? .48 : .28)*(1-age));
      tip.addScaledVector(cross,.18*(rng()-.5));
      // Width and length travel in the unused part of the decoration's
      // light value and the existing sway attribute. No new GPU buffers.
      function blade(p,d,s) {
        const normal=lateral(a,(d-.42)*1.3-rise/l,1).addScaledVector(cross,s*.8);
        m.attributes.set(p,{axis:normal.normalize(),bend:d,vein:3+s});
      }
      blade(base,0,0); blade(a1,.46,1); blade(b1,.46,-1); blade(mid,.48,0);
      blade(a2,.79,.74); blade(b2,.79,-.74); blade(end,.79,0); blade(tip,1,0);
      const dark=colors[0], main=mix(colors[1],colors[2],rng()*.64+age*.36);
      const edge=mix(main,colors[3],.19+rng()*.52), vein=mix(edge,colors[4],.13);
      m.tri(base,a1,mid,dark,main,vein,.025);
      m.tri(base,mid,b1,dark,vein,main,.025);
      m.tri(a1,a2,mid,main,edge,vein,.04);
      m.tri(mid,a2,end,vein,edge,vein,.04);
      m.tri(b1,mid,b2,main,vein,edge,.04);
      m.tri(b2,mid,end,edge,vein,vein,.04);
      m.tri(a2,tip,end,edge,colors[4],vein,.11);
      m.tri(end,tip,b2,vein,colors[4],edge,.11);
    }
  }
  for(let i=0;i<7;i++){
    const a=i*2.4+rng()*.31;
    const p=i<3?shoulder:fork, r=(i<4?1.43:1.02)+rng()*.24;
    const end=lateral(a,r*spread,2.91+i*(.2+form*.018)+rng()*.28);
    end.x+=drift*(i/7);
    const elbow=lateral(a-.12,r*.66,p.y+.25+rng()*.38);
    const root=mix(p,elbow,.41); root.y-=.07;
    m.branch([p,root,elbow,end],[.19,.148,.097,.05],6,a);
    fan(end,a,1.04+rng()*.19);
  }
  fan(apex,1,1.07);
  return m.finish();
}
