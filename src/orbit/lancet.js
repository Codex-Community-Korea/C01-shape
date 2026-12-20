import * as T from 'three';

const {PI, sin, cos} = Math;
const spike = new T.ConeGeometry(1, 1, 8);
const facet = new T.IcosahedronGeometry(1, 0);
const axis = new T.Vector3(0, 1, 0);
const wine = 0x521431, carbon = 0x200f29, orange = 0xff5b12, scarlet = 0xeb2519;
const honey = 0xffb527, blush = 0xff7950;

function joint(parent, x=0, y=0, z=0) {
  const p = new T.Group();
  p.position.set(x,y,z);
  parent.add(p);
  return p;
}

// An airfoil with a narrow root, a broad distal lobe and a swept, pointed tip.
// Trace both faces of the same surface so the veins survive a full bank.
function point(u, v, side, raised=0) {
  const lobe = Math.sin(PI*u);
  const chord = (.096 + .105*u)*Math.pow(Math.max(0,lobe),.68) + .007*(1-u);
  return new T.Vector3(u, .05*sin(u*PI) + .054*u*u + chord*v,
    side*(raised + .018*(.15+.85*lobe)*Math.sqrt(Math.max(0, 1-v*v))));
}
function airfoil() {
  const xyz=[], index=[], rows=28, n=16;
  for(let i=0;i<=rows;i++){
    for(let j=0;j<n;j++){
      const a=2*PI*j/n;
      xyz.push(...point(i/rows,cos(a),sin(a)<0?-1:1).toArray());
      if(!i)continue;
      const k=(i-1)*n+j,l=(i-1)*n+(j+1)%n;
      index.push(k,l,k+n,l,l+n,k+n);
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
function veins(){
  const xyz=[], idx=[];
  function stroke(a,b,c,d,width,side,bow=0){
    const line=[];
    for(let i=0;i<=12;i++){
      const t=i/12;
      line.push(point(a+(c-a)*t,b+(d-b)*t+bow*sin(PI*t),side,.003));
    }
    const tube=new T.TubeGeometry(new T.CatmullRomCurve3(line),12,width,5,false);
    const offset=xyz.length/3;
    xyz.push(...tube.attributes.position.array);
    for(const i of tube.index.array)idx.push(i+offset);
    tube.dispose();
  }
  for(const side of [-1,1]){
    stroke(.015,.77,.989,.66,.009,side,.11);
    stroke(.025,-.26,.974,.64,.006,side,-.12);
    for(let i=0;i<4;i++){
      const u=.17+.16*i;
      stroke(u,-.23+.73*u,u+.17,-.93,.0048,side,.13);
      stroke(u+.03,-.18+.73*u,u+.23,.82,.0042,side,-.08);
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
const foil=airfoil(), lace=veins();

export function dart(rig){
  const {body,oval,part}=rig;
  const arms=[], wings=[], plates=[], jets=[];
  function needle(parent,color,a,b,r,glow=false){
    const d=new T.Vector3(...b).sub(new T.Vector3(...a));
    const mid=new T.Vector3(...a).addScaledVector(d,.5);
    const n=part(parent,spike,color,mid.x,mid.y,mid.z,r,d.length(),r,glow);
    n.quaternion.setFromUnitVectors(axis,d.normalize());
    return n;
  }

  oval(body,wine,0,0,.068,.185,.164,.252);
  oval(body,scarlet,0,.05,.074,.193,.164,.221);
  oval(body,orange,0,.169,.096,.079,.062,.168);
  oval(body,carbon,0,.002,.222,.155,.133,.117);
  const skull=joint(body,0,.02,.373);
  oval(skull,scarlet,0,.018,0,.228,.185,.187);
  oval(skull,wine,0,-.057,.076,.176,.115,.13);
  oval(skull,orange,0,.061,.119,.066,.128,.091);
  part(skull,facet,honey,0,.115,.192,.033,.054,.021,true);
  oval(skull,carbon,0,-.061,.175,.053,.02,.026);
  for(const s of [-1,1]){
    const eye=joint(skull,s*.128,.012,.131);
    eye.rotation.set(0,s*.42,s*.235);
    oval(eye,0x6d1424,0,0,-.012,.121,.138,.071);
    oval(eye,0x150e29,0,0,.004,.108,.127,.069);
    oval(eye,0xa32a27,0,-.012,.018,.094,.104,.06);
    oval(eye,0x230e26,-s*.014,.002,.043,.075,.094,.043);
    // Faceted amber ommatidia wrap around a larger, dark pupil.
    for(let i=0;i<6;i++){
      const a=i*PI/3+.26;
      part(eye,facet,i%2?honey:orange,.068*cos(a),.081*sin(a),.061,.017,.018,.014,true);
    }
    oval(eye,0xfff3cf,-.022,.033,.085,.025,.032,.01,true);
    oval(eye,0xffc050,.024,-.024,.084,.011,.012,.008,true);
    oval(skull,blush,s*.092,-.1,.134,.073,.027,.047).rotation.z=s*.25;
    needle(skull,honey,[s*.051,-.087,.173],[s*.025,-.144,.223],.026);
    const horn=joint(skull,s*.083,.147,-.02);
    needle(horn,carbon,[0,0,0],[s*.095,.155,-.143],.025);
    part(horn,facet,honey,s*.091,.145,-.133,.023,.033,.03,true);

    for(let k=0;k<2;k++){
      const a=joint(body,s*.125,.091-.091*k,.117-.139*k);
      const blade=joint(a);
      if(s<0)blade.rotation.y=PI;
      const scale=k?[.719,.82,.91]:[.832,1,1];
      part(blade,foil,k?0xf34b10:0xff8719,0,0,0,...scale);
      part(blade,lace,k?0xff9b1a:0xffc349,0,0,0,...scale,true);
      const cell=joint(blade);
      cell.scale.set(...scale);
      oval(cell,0xaf2216,.807,.11,0,.085,.036,.024).rotation.z=-.2;
      oval(cell,0xffe59b,.833,.102,0,.029,.015,.027,true);
      oval(a,carbon,0,0,0,.07,.069,.081);
      oval(a,honey,0,0,.055,.047,.043,.03,true);
      wings.push({s,a,k});
    }
    const arm=joint(body,s*.105,-.093,.144);
    oval(arm,wine,s*.061,-.044,.012,.095,.047,.064).rotation.z=-s*.59;
    const elbow=joint(arm,s*.122,-.097,.039);
    oval(elbow,scarlet,0,0,0,.054,.06,.061);
    oval(elbow,orange,s*.017,-.033,.092,.044,.052,.131).rotation.x=.27;
    needle(elbow,honey,[s*.02,-.064,.16],[-s*.068,-.042,.33],.04);
    needle(elbow,0xff5322,[s*.02,-.068,.16],[s*.07,-.089,.27],.028);
    arms.push({s,arm,elbow,horn});

    // Rear nacelles have separate exhaust pulses, outboard of the sting.
    const pod=joint(body,s*.124,.026,-.091);
    pod.rotation.y=-s*.18;
    oval(pod,scarlet,0,0,0,.086,.082,.151);
    oval(pod,carbon,0,0,-.09,.077,.076,.094);
    oval(pod,honey,0,0,-.162,.055,.054,.043,true);
    const jet=joint(pod,0,0,-.17);
    needle(jet,0xff5711,[0,0,0],[0,0,-.277],.043,true);
    needle(jet,0xffd248,[0,0,0],[0,0,-.166],.046,true);
    jets.push(jet);
  }

  let abdomen=joint(body,0,-.017,-.092);
  for(let i=0;i<5;i++){
    const r=[.097,.12,.131,.107,.077][i];
    const p=joint(abdomen,0,0,-.115);
    oval(p,carbon,0,0,.057,r*.78,r*.78,.087);
    oval(p,i%2?0xb3162b:scarlet,0,.005,0,r,r*.96,.107);
    oval(p,i===4?honey:orange,0,.006,-.041,r*.978,r*.946,.044,i===4);
    part(p,facet,honey,0,r*.98,0,.022,.012,.041,true);
    plates.push(p);
    abdomen=p;
  }
  needle(abdomen,honey,[0,0,-.067],[0,0,-.355],.05);
  needle(abdomen,0xffac15,[0,0,-.178],[0,0,-.399],.033,true);
  return (t,attack)=>{
    const phase=t*16+.25*sin(t*2);
    body.rotation.x=.047*sin(t*4)+.172*attack;
    skull.rotation.x=.052*sin(t*3)-.139*attack;
    for(const {s,a,k} of wings){
      const flap=phase-k*1.52;
      a.rotation.set(.51+.29*cos(flap)+.2*attack,s*(.17+.19*k+.17*sin(flap)+.34*attack),
        s*((k?-.365:.435)+.26*sin(flap)+.08*attack),'ZXY');
    }
    for(const {s,arm,elbow,horn} of arms){
      arm.rotation.y=s*(.148+.057*sin(t*5)-.66*attack);
      arm.rotation.x=.06*sin(t*4)-.22*attack;
      elbow.rotation.x=.21-.41*attack;
      horn.rotation.x=.086*sin(t*8)-.3*attack;
    }
    plates.forEach((p,i)=>{
      p.rotation.x=.038+.059*sin(t*4-i*.58)-attack*.147;
      p.rotation.y=.059*sin(t*3-i*.68)*(1-attack);
    });
    jets.forEach((p,i)=>p.scale.z=.65+.16*sin(t*39+i*2.6)+.77*attack);
  };
}
