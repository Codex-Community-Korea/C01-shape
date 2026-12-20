import * as T from 'three';

const {sin,cos,PI,pow} = Math;
const {smoothstep} = T.MathUtils;

function joint(parent,x=0,y=0,z=0) {
  const node=new T.Object3D();
  parent.add(node);
  node.position.set(x,y,z);
  return node;
}

// Sweep closed cross-sections. Mirror the index winding as well, so every
// instance can use positive scales and the same front-facing shell material.
function loft(side, sample, rows=32) {
  const xyz=[], indices=[], n=12;
  for(let i=0;i<=rows;i++) {
    for(let j=0;j<n;j++) {
      const a=j*2*PI/n;
      const [x,y,z]=sample(i/rows,cos(a),sin(a));
      xyz.push(side*x,y,z);
      if(!i) continue;
      const k=(i-1)*n+j, l=(i-1)*n+(j+1)%n;
      indices.push(k,l,k+n, l,l+n,k+n);
    }
  }
  if(side<0) indices.reverse();
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// The double sweep gives the ray a deep trailing skirt at the shoulders
// and a recurved point beyond the outer flight muscles.
function mantle(s) {
  return loft(s,(u,c,v)=>{
    const width=pow(sin(PI*pow(u,.6)),.65);
    return [.88*u,.13*sin(PI*u)+.106*u**4+.073*width*c,
      -.265*u*u + width*(.324*v-.046)];
  });
}

// The blade's spine and cutting edge have different radii. The thin insert
// sits just inside the concave edge on both faces of the blade.
function sickle(s,edge) {
  return loft(s,(u,c,v)=>{
    const a=.45+3.32*u, w=pow(sin(PI*u),.72)*(1-.54*u);
    const r=.292+w*(edge ? -.078+.019*c : .102*c);
    return [r*sin(a)-.127,r*cos(a)-.263,.227*u+w*(edge?.045:.056)*v];
  });
}
const kits=[-1,1].map(s=>({s,sail:mantle(s),hook:sickle(s,false),inlay:sickle(s,true)}));

// Keel and mask share this low, forward-pointing shield.
const shield=loft(1,(u,c,v)=>{
  const x=2*u-1, w=pow(sin(PI*u),.68);
  return [x,c*w-.28*w*w,v*w-.77*x*x];
},18);

export function mantis({body,oval,fin,part}) {
  const ink=0x091638, blue=0x123962, jade=0x11898b, mint=0x4afbdc;
  const limbs=[], spine=[];
  const mask=joint(body,0,.035,.286);
  body.scale.setScalar(.95);
  oval(body,ink,0,0,-.064,.25,.141,.456);
  part(body,shield,jade,0,.109,-.074,.297,.089,.29);
  part(mask,shield,blue,0,0,0,.294,.142,.194);
  part(mask,shield,0x21bfab,0,.089,.01,.282,.08,.16);
  part(mask,shield,ink,0,-.091,.113,.104,.067,.105);
  oval(mask,0xffda74,0,.108,.154,.021,.032,.023,true);
  for(let i=0;i<5;i++) {
    const node=joint(body,0,0,-.184-i*.105), r=1-i*.16;
    part(node,shield,i%2?blue:jade,0,.056*r,0,.211*r,.131*r,.127);
    oval(node,mint,0,.173*r,.015,.025*r,.013,.048,true);
    spine.push(node);
  }

  for(const {s,sail,hook,inlay} of kits) {
    const eye=joint(mask,s*.126,.015,.124);
    eye.rotation.set(0,s*.61,s*.35,'YXZ');
    oval(eye,ink,0,0,0,.132,.065,.054);
    oval(eye,0xcaff62,0,0,.028,.106,.041,.038,true);
    const pupil=oval(eye,ink,-s*.017,.001,.061,.019,.038,.012);
    oval(eye,0xf9fff1,-s*.028,.016,.072,.008,.009,.006,true);
    oval(eye,mint,s*.106,-.053,-.007,.021,.014,.014,true);
    const jaw=joint(mask,s*.069,-.071,.113);
    fin(jaw,s,0x36debe,0,0,0,.122,.027,.031,-1.97);
    const feeler=joint(mask,s*.134,.113,-.068);
    fin(feeler,s,blue,0,0,0,.293,.022,.032,.81);
    fin(feeler,s,mint,.012,.008,.018,.271,.007,.012,.83,true);

    const wing=joint(body,s*.106,.023,-.087);
    part(wing,sail,blue,0,0,0,1,1,1);
    part(wing,sail,jade,0,.029,.037,1,.98,.84);
    part(wing,sail,mint,0,.059,.056,.98,.882,.76,true);
    part(wing,sail,0x14566f,0,.073,.045,.977,.868,.71);
    const fingers=[];
    for(let i=0;i<4;i++) {
      const rib=joint(wing,s*(.055+i*.166),.063+.07*sin(i*.87),-.133-.023*i);
      const length=.48-i*.058;
      fin(rib,s,i%2?blue:ink,0,0,0,length,.062,.117,.055);
      fin(rib,s,jade,0,.031,0,length*.96,.048,.098,.062);
      fin(rib,s,mint,.023,.072,0,length*.78,.013,.022,.074,true);
      fingers.push(rib);
    }

    const arm=joint(body,s*.165,-.069,.097);
    oval(arm,ink,s*.178,0,0,.234,.071,.081);
    part(arm,shield,jade,s*.167,.032,.032,.194,.076,.085);
    oval(arm,mint,s*.172,-.016,.079,.115,.013,.012,true);
    const wrist=joint(arm,s*.369,0,.03);
    oval(wrist,blue,0,0,0,.105,.115,.094);
    oval(wrist,jade,0,0,.048,.086,.095,.067);
    oval(wrist,ink,0,0,.107,.061,.062,.021);
    oval(wrist,0xfcff9d,0,0,.125,.038,.039,.012,true);
    part(wrist,hook,0x20c7ae,0,0,0,1,1,1);
    part(wrist,inlay,0xe2ff94,0,0,0,1,1,1,true);
    for(let i=0;i<4;i++) {
      const a=1.46+i*.373;
      oval(wrist,ink,s*(.292*sin(a)-.127),.292*cos(a)-.263,.111+i*.022,.013,.028,.012).rotation.z=s*(PI/2-a);
    }
    limbs.push({s,pupil,jaw,feeler,wing,fingers,arm,wrist});
  }

  return (t,attack)=>{
    const draw=sin(PI*attack), snap=smoothstep(attack,.63,.98);
    body.rotation.x=.039*sin(3*t)+.24*draw-.21*snap;
    mask.rotation.x=-.085+.064*sin(3*t+.5)+.14*snap;
    spine.forEach((node,i)=>node.position.y=.025*sin(4*t-.65*i)-.019*i*draw);
    for(const {s,pupil,jaw,feeler,wing,fingers,arm,wrist} of limbs) {
      const wave=4.2*t+s*.13;
      wing.rotation.z=s*(.135+.222*sin(wave)+.48*draw-.23*snap);
      wing.rotation.y=s*(.107*cos(wave)+.29*snap);
      fingers.forEach((rib,i)=>{
        rib.rotation.set(.15*sin(wave-i*.73),s*(1.34-.12*i+.19*snap),
          s*(.16*sin(wave-i*.64-.91)-.12*draw),'YZX');
      });
      pupil.scale.x=.019-.011*attack;
      jaw.rotation.z=s*(.12*sin(6*t)+.57*draw-.23*snap);
      feeler.rotation.z=s*(.081*sin(wave)+.35*attack);
      arm.rotation.set(-.13*snap,-s*(.28+.12*draw+.66*snap),
        s*(.17+.105*sin(3*t)+.48*draw-.32*snap),'ZYX');
      wrist.rotation.set(-.25-.33*draw+.23*snap,s*(.31+.43*snap),
        s*(.075*sin(3*t-.52)-.18*draw-.28*snap),'YXZ');
    }
  };
}
