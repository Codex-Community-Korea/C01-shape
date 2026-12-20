import * as T from 'three';

const {sin,cos,PI}=Math;
const gold=0xffbc38, apricot=0xff8342, cream=0xffedaa, plum=0x471b44;
const aqua=0x34e9ff, blue=0x1761ad, ink=0x081938, pearl=0xcaffff;

function joint(parent,x=0,y=0,z=0) {
  const node=new T.Object3D();
  parent.add(node);
  node.position.set(x,y,z);
  return node;
}

// Closed rings along each surface, keeping a smooth normal across the seam.
function sweep(rows,n,point,reverse=false) {
  const xyz=[],indices=[];
  for(let i=0;i<=rows;i++) for(let j=0;j<n;j++) {
    const a=j*2*PI/n;
    xyz.push(...point(i/rows,cos(a),sin(a),a));
    if(!i)continue;
    const k=(i-1)*n+j,l=(i-1)*n+(j+1)%n;
    indices.push(k,l,k+n,l,l+n,k+n);
  }
  if(reverse)indices.reverse();
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// The bell folds under itself at the rim. Eight lobes repeat into the skirt.
const hood=sweep(24,64,(u,c,s,a)=>{
  const v=u*PI, wave=cos(8*a), skirt=sin(v)**3;
  const r=sin(v)*(.55+.024*wave*skirt);
  return [r*c,.48*cos(v)*(.65+.35*cos(v))-.04*wave*skirt,r*s];
});

function eyes(parent,oval,x,y,z,r,color) {
  for(const s of [-1,1]) {
    const eye=joint(parent,s*x,y,z);
    eye.rotation.set(0,s*.31,s*.19);
    oval(eye,ink,0,0,0,r,r*1.13,r*.6);
    oval(eye,color,0,0,r*.32,r*.76,r*.88,r*.43,true);
    oval(eye,ink,-s*r*.1,0,r*.6,r*.49,r*.73,r*.26);
    oval(eye,0xffffff,-r*.26,r*.32,r*.82,r*.19,r*.22,r*.1,true);
  }
}

export function bell({body,part,oval,ring}) {
  const cap=joint(body,0,.19), strands=[];
  part(cap,hood,gold,0,0,0,1,1,.91);
  part(cap,hood,apricot,0,-.083,0,1.04,.76,.93);
  part(cap,hood,cream,0,-.11,0,1.01,.66,.92,true);
  oval(cap,plum,0,-.123,.036,.399,.224,.391);
  eyes(cap,oval,.165,-.158,.378,.088,gold);
  const heart=oval(cap,cream,0,-.248,.335,.055,.06,.046,true);
  for(let i=0;i<8;i++) {
    const petal=joint(cap);
    petal.rotation.y=i*PI/4;
    oval(petal,apricot,0,.293,.263,.075,.054,.202).rotation.x=.77;
    oval(petal,cream,0,.188,.408,.032,.051,.026,true).rotation.x=.62;
    oval(petal,cream,0,-.078,.492,.043,.038,.03,true);
  }
  const halo=ring(cap,gold,.176);
  halo.rotation.x=PI/2;
  for(let i=-3;i<=3;i++) {
    const links=[],length=.102-.005*Math.abs(i);
    let node=joint(body,i*.116,.018,i%2?-.155:.096);
    for(let j=0;j<8;j++) {
      links.push(node);
      const r=.034-j*.0026;
      oval(node,j%3===1?cream:apricot,0,-length*.5,0,r,length*.73,r,j%3===1);
      node=joint(node,0,-length,0);
    }
    oval(node,gold,0,0,0,.036,.065,.036,true);
    strands.push({links,i});
  }
  return (t,attack)=>{
    const beat=sin(3.3*t), swell=.065*beat+.06*attack;
    cap.scale.set(1+swell,1-swell,1+swell);
    cap.position.y=.19+.028*beat;
    halo.position.y=.535+.034*sin(t*3.3-.7);
    heart.scale.setScalar(.052+.025*attack+.006*beat);
    for(const {links,i} of strands) for(let j=0;j<links.length;j++) {
      const phase=3.3*t-.86*j+.73*i;
      links[j].rotation.set((j?0:.22-attack*.58)+.12*cos(phase),
        0,(j?0:i*.117)+.19*sin(phase));
    }
  };
}

// The trailing edge sweeps aft, then curls back up at the tip.
function wingPoint(u,c,s) {
  const chord=(1-u)**.58*(.38+.1*sin(PI*u));
  return [.89*u,.074*sin(PI*u)+.154*u**4+chord*.162*c,
    .039-.49*u**1.6+chord*s];
}
const wings=[-1,1].map(side=>({
  side,geo:sweep(32,16,(u,c,s)=>{
    const [x,y,z]=wingPoint(u,c,s);
    return [side*x,y,z];
  },side<0)
}));

export function ray({body,part,oval,fin}) {
  const fins=[],tails=[];
  oval(body,ink,0,0,.013,.25,.135,.47);
  oval(body,blue,0,.043,.018,.211,.113,.446);
  oval(body,pearl,0,-.056,.108,.202,.086,.36);
  eyes(body,oval,.134,.036,.363,.066,aqua);
  oval(body,aqua,0,.087,.264,.039,.055,.111,true);
  for(const {side,geo} of wings) {
    const wing=joint(body,side*.093);
    fins.push({side,wing});
    part(wing,geo,ink,0,0,0,1,1,1);
    part(wing,geo,aqua,0,.009,.027,.994,1,.99,true);
    part(wing,geo,blue,0,.018,.012,.98,1.04,.97);
    for(let k=0;k<9;k++) {
      const u=.12+.085*k,[x,y,z]=wingPoint(u,.92,.39);
      const r=.024-.0016*k;
      oval(wing,k%3?aqua:pearl,side*x,y+.019,z+.013,r,.012,r*1.44,true);
    }
    // Paired feeding lobes frame the mouth as it charges.
    const lip=joint(body,side*.122,-.038,.296);
    lip.rotation.y=-side*1.29;
    fin(lip,side,blue,0,0,0,.249,.046,.071,-.24);
    fin(lip,side,aqua,0,.008,.021,.245,.042,.058,-.21,true);
    const tail=[];
    let link=joint(body,side*.113,0,-.205);
    for(let j=0;j<7;j++) {
      tail.push(link);
      const r=.035-.003*j;
      oval(link,j%2?blue:aqua,0,0,-.052,r,r*.7,.068,j%2===0);
      link=joint(link,0,0,-.104);
    }
    oval(link,pearl,0,0,0,.024,.02,.075,true);
    tails.push({side,tail,lip});
  }
  return (t,attack)=>{
    const beat=sin(t*2.85);
    body.rotation.x=.132+.07*beat-.15*attack;
    for(const {side,wing} of fins) {
      wing.rotation.z=side*(.32*beat-.13+attack*.36);
      wing.rotation.x=.14*cos(t*2.85)-.04;
    }
    for(const {side,tail,lip} of tails) {
      lip.rotation.x=.19*sin(3*t)-.38*attack;
      for(let j=0;j<tail.length;j++) {
        const phase=t*4-.86*j;
        tail[j].rotation.set(.2*sin(phase+side),-side*((j?0:.38)+.12*cos(phase)),0);
      }
    }
  };
}
