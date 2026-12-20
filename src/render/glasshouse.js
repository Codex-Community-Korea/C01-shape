// A pressure garden and its companion spore nursery. Build once in model space
// so the settlement pass can share the rigid parts across repeated buildings.
import * as T from 'three';
import { hash2 } from '../core/noise.js';

const chalk = 0xeee7d5, basalt = 0x273039, clay = 0xc65a37, alloy = 0x899797;
const seal = 0x18262b, soil = 0x54372b, moss = 0x607d39;
const paint = new T.MeshStandardMaterial({ vertexColors: true, roughness: .46, metalness: .19 });
const TAU = 2 * Math.PI;
const rgb = new T.Color();
const fruitReach = .25; // signed offset range about a stalk tip, in metres

// Indexed strips share normals along curved profiles. Independent strips
// keep folded edges sharp, including the join down the centre of a leaf.
class Surface {
  constructor(low) { this.low=low; }
  position = [];
  color = [];
  index = [];

  point([x,y,z], tint, u=0, v=-1) {
    const i = this.position.length / 3;
    this.position.push(x,y,z);
    if (tint !== undefined) rgb.set(tint).toArray(this.color, 3*i);
    if (this.uv) this.uv.push(Math.round(u*127),Math.round(v*127));
    return i;
  }

  quad(a,b,c,d) { this.index.push(a,b,d, b,c,d); }

  strip(a,b,tint) {
    let p = this.point(a[0],tint), q = this.point(b[0],tint);
    for (let i=1; i<a.length; i++) {
      const r = this.point(a[i],tint), s = this.point(b[i],tint);
      this.quad(p,r,s,q);
      p=r; q=s;
    }
  }

  cap(path,tint) {
    const row = path.map(p => this.point(p,tint));
    for (let i=2; i<row.length; i++) this.index.push(row[0],row[i-1],row[i]);
  }

  // Chamfer a slab in plan or, for a hatch, in elevation.
  slab(tint,x,y,z,w,h,d,cut=0,upright=false) {
    const a=w/2, b=(upright?h:d)/2, c=(upright?d:h)/2;
    const profile = cut && !this.low ? [[a,-b+cut],[a,b-cut],[a-cut,b],[-a+cut,b],
      [-a,b-cut],[-a,-b+cut],[-a+cut,-b],[a-cut,-b]] : [[a,-b],[a,b],[-a,b],[-a,-b]];
    const face = t => profile.map(([u,v]) => upright ? [x+u,y+v,z+t] : [x+u,y+t,z-v]);
    const f=face(c), r=face(-c);
    for (let i=0; i<f.length; i++) {
      const j=(i+1)%f.length;
      this.quad(...[r[i],r[j],f[j],f[i]].map(p => this.point(p,tint)));
    }
    this.cap(f,tint);
    this.cap(r.reverse(),tint);
  }

  finish() {
    const g = new T.BufferGeometry();
    g.setIndex(this.index);
    g.setAttribute('position', new T.Float32BufferAttribute(this.position,3));
    if (this.uv) g.setAttribute('uv', new T.Int8BufferAttribute(this.uv,2,true));
    if (this.fruit) {
      // Scale the skin and sepals together about the last point of their
      // stalk. Store local offsets so the same mesh serves every garden.
      const offset=new Int8Array(this.position.length);
      for (const {first,last,stem} of this.fruit) {
        for (let i=first;i<last;i++) offset[i]=Math.round((this.position[i]-stem[i%3])*127/fruitReach);
      }
      g.setAttribute('fruitOffset',new T.BufferAttribute(offset,3,true));
    }
    if (this.color.length) {
      const channels = this.color.length / g.attributes.position.count;
      g.setAttribute('color', new T.Float32BufferAttribute(this.color,channels));
    }
    g.computeVertexNormals();
    g.computeBoundingBox();
    const { x:width, y:height, z:depth } = g.boundingBox.getSize(new T.Vector3());
    g.parameters = { width, height, depth };
    return g;
  }
}

// Both the pressure skin and the five hoops follow the same barrel section.
function arch(z,offset=0,steps=20) {
  const a=2.04+offset, b=1.37+offset, spring=1.43;
  const points = [[a,.26,z]];
  for (let i=0; i<=steps; i++) {
    const t=i*Math.PI/steps;
    points.push([a*Math.cos(t),spring+b*Math.sin(t),z]);
  }
  points.push([-a,.26,z]);
  return points;
}

const stations = [-2.94,-1.47,0,1.47,2.94];
const planting = [-2.30,-1.41,-.51,.51,1.41,2.30];
function eachPlant(visit) {
  const sizes = [.94,1.23,.90,1.18,1.025,.84];
  for (const side of [-1,1]) for (let j=0; j<planting.length; j++) {
    const i = side > 0 ? j : 5-j, angle = 1.93*i+side, z = planting[j];
    const crop = [side*1.01+.109*Math.sin(angle),.649,z];
    const sprout = [side*(1.536+.067*Math.cos(angle)),.66,z-.14*Math.sign(z)];
    visit(crop,sprout,angle,sizes[i],i);
  }
}

// A little dished soil under the stalk anchors the plants even on devices
// without screen-space occlusion. Keep its edge inside the reservoir rim.
function rootBed(s,[x,,z],r) {
  const centre = s.point([x,.675,z],0x201310);
  const row = circle(r,.665,8).map(([u,v,w]) => s.point([x+.84*u,v,z+w],soil));
  for (let i=1; i<row.length; i++) s.index.push(centre,row[i-1],row[i]);
}

function vault(s) {
  const front=arch(2.94), rear=arch(-2.94);
  s.strip(rear,front);
  s.cap(front);
  s.cap(rear.reverse());
}

// Recess a pressure hose in the outer lip. A bent clip feeds each seedling.
function irrigation(s,side,z) {
  const x=side*1.79;
  const hose=t=>circle(.032,0,8).slice(2,7).map(([u,,v])=>[x+u,.65-v,t]);
  const a=hose(z-1.27), b=hose(z+1.27);
  s.strip(a,b,seal);
  s.cap(a.reverse(),seal);
  s.cap(b,seal);
  for (const d of [-.91,0,.91]) {
    const clip=t=>[[1.645,.666,.46],[1.685,.696,.5],[1.755,.698,.55],[1.78,.699,1],
      [1.824,.699,1],[1.854,.644,1],[1.854,.609,1]].map(([u,v,k])=>[side*u,v,z+d+side*t*k]);
    s.strip(clip(.042),clip(-.042),0x54909b);
  }
}

function greenhouse(s,low) {
  s.slab(basalt,0,.10,0,4.50,.20,6.5,.19);
  s.slab(alloy,0,.22,0,4.39,.09,6.29,.17);
  s.slab(seal,0,.27,0,4.21,.05,6.03,.09);
  for (const z of stations) {
    const end = Math.abs(z)>2, w = end ? .106 : .056;
    const path = (side,r) => arch(z+side*w,r,low?10:20);
    const a=path(-1,.072), b=path(1,.072), c=path(1,-.074), d=path(-1,-.074);
    s.strip(a,b,end || !z ? chalk : alloy);
    s.strip(b,c,end && z>0 ? chalk : basalt);
    s.strip(c,d,basalt);
    s.strip(d,a,end && z<0 ? chalk : basalt);
    for (const side of [-1,1]) {
      s.slab(basalt,side*2.075,.45,z,.28,.48,.27);
      s.slab(end ? clay : chalk,side*2.105,.70,z,.21,.19,.234);
    }
  }
  for (const side of [-1,1]) {
    s.slab(chalk,side*2.05,.415,0,.19,.28,5.9);
    // Four independent reservoirs and a clear aisle between the rows.
    for (const z of [-1.41,1.41]) {
      const x=side*1.13;
      s.slab(clay,x,.448,z,1.37,.31,2.63,.09);
      s.slab(chalk,x,.607,z,1.435,.085,2.69,.10);
      s.slab(soil,x,.646,z,1.294,.04,2.56,.08);
      s.slab(alloy,side*.336,.313,z,.044,.05,2.66);
      if (!low) irrigation(s,side,z);
    }
    // The reflectors hang from the arches, just inside the glass.
    s.slab(basalt,side*1.04,2.512,0,.184,.074,5.74);
    for (const z of [-2.885,-1.47,0,1.47,2.885]) {
      s.slab(alloy,side*1.04,2.50,z,.062,.144,.087);
    }
  }
  if (!low) eachPlant((crop,sprout) => {
    rootBed(s,crop,.254);
    rootBed(s,sprout,.149);
  });
  s.slab(basalt,0,2.818,0,.31,.109,6.03);
  for (const z of [-1.67,1.67]) s.slab(chalk,0,2.893,z,.237,.067,2.65,.043);
  s.slab(clay,0,2.902,0,.38,.145,.72,.065);

  // Recessed, dogged pressure door at the head of the aisle. A smaller
  // air exchanger closes the other end without obscuring the crop tops.
  const hatch = (c,y,z,w,h,d,cut) => s.slab(c,0,y,z,w,h,d,cut,true);
  hatch(basalt,1.34,2.969,1.4,2.24,.238,.23);
  hatch(chalk,1.34,3.069,1.31,2.14,.144,.2);
  hatch(clay,1.31,3.141,1.046,1.905,.057,.175);
  hatch(seal,1.31,3.17,.95,1.814,.029,.144);
  hatch(alloy,1.31,3.183,.847,1.723,.03,.113);
  hatch(seal,1.697,3.201,.68,.582,.024,.096);
  hatch(0x265052,1.697,3.215,.561,.461,.013,.07);
  if (!low) {
    for (const y of [.861,1.852]) {
      s.slab(basalt,-.477,y,3.18,.163,.199,.053);
      s.slab(alloy,-.481,y,3.207,.078,.221,.046);
    }
    s.slab(basalt,0,.542,3.204,.572,.086,.021,.018,true);
  }
  s.slab(basalt,.262,1.147,3.211,.119,.289,.056);
  s.slab(clay,.262,1.147,3.24,.058,.196,.018);
  s.slab(basalt,0,.296,3.113,1.21,.167,.27,.041);
  hatch(basalt,1.1,-2.974,1.42,1.716,.289,.177);
  hatch(chalk,1.1,-3.119,1.296,1.56,.146,.144);
  hatch(seal,1.2,-3.195,1.016,.718,.028,.067);
  for (let j=0; j<4; j++) s.slab(alloy,0,.96+.156*j,-3.214,.94,.058,.051);
}

function growLights(s) {
  for (const side of [-1,1]) {
    for (let j=0; j<4; j++) s.slab(undefined,1.04*side,2.447,stations[j]+.735,.121,.064,1.299);
    s.slab(undefined,side*.429,.54,0,.052,.033,5.42);
  }
  s.slab(undefined,0,2.353,3.153,.505,.06,.043);
}

// The seeder is a specimen cloche. A fluted exhaust above the blossom
// distributes spores, with three load-bearing ribs clear of the hero view.
function circle(r,y,n) {
  return Array.from({length:n+1},(_,i) => [r*Math.sin(i*TAU/n),y,r*Math.cos(i*TAU/n)]);
}

function drum(s,n,tint,path) {
  let prev;
  for (const [r,y] of path) {
    const row=circle(r,y,n);
    if (prev) s.strip(prev,row,tint);
    prev=row;
  }
}

const cloche = [[1.095,.843],[1.095,2.602],[1.068,2.865],[.991,3.069],[.851,3.232],[.65,3.356],[.462,3.398]];
function glazing(s,seed) {
  if (seed) {
    let last;
    for (const [r,y] of cloche) {
      const row = circle(r,y,24).slice(0,24).map(p => s.point(p));
      if (last) for (let i=0; i<row.length; i++) {
        const j=(i+1)%row.length;
        s.quad(last[i],last[j],row[j],row[i]);
      }
      last=row;
    }
  } else vault(s);

  // Amber dust at the sill gives way to clear, cooler skylights. The shell
  // itself stays solid to ContactGrid, even between the roof supports.
  const base = seed ? .843 : .26, roof = seed ? 3.398 : 2.8;
  const sky = new T.Color(seed ? 0xabc8c3 : 0x8ecbd8);
  for (let j=1; j<s.position.length; j+=3) {
    const t=(s.position[j]-base)/(roof-base);
    rgb.set(0xe2b986).lerp(sky,t).toArray(s.color,s.color.length);
    s.color.push(seed ? .378-.155*t : .339-.18*t+.168*Math.max(0,(t-.65)/.35));
  }
}

function seeder(s,low) {
  const n=low?16:24;
  drum(s,n,basalt,[[1.16,0],[1.257,.1],[1.257,.245],[1.08,.328]]);
  s.cap(circle(1.16,0,n).slice(0,n).reverse(),basalt);
  drum(s,n,chalk,[[1.08,.328],[1.095,.579],[1.159,.642]]);
  drum(s,n,clay,[[1.159,.642],[1.159,.737]]);
  drum(s,n,basalt,[[1.159,.737],[1.169,.837],[1.121,.924],[.928,.924]]);
  s.cap(circle(.928,.924,n).slice(0,n),soil);
  for (let i=0; i<3; i++) {
    const t=i*TAU/3+Math.PI*1.25, u=Math.sin(t), v=Math.cos(t);
    const rail = (r,w) => cloche.map(([a,y]) => [(a+r)*u+w*v,y,(a+r)*v-w*u]);
    const a=rail(.053,-.068), b=rail(.053,.068), c=rail(-.071,.068), d=rail(-.071,-.068);
    s.strip(b,a,chalk);
    s.strip(c,b,basalt);
    s.strip(d,c,basalt);
    s.strip(a,d,basalt);
    if (!low) {
      // A keeper secures each arch to the lower sill. The inlet beneath
      // it follows the taper of the skirt instead of floating off the wall.
      const arc = (r,y,w) => [-w,w].map(k => [r*u+k*v,y,r*v-k*u]);
      s.strip(arc(1.176,.76,.112),arc(1.166,.966,.112),alloy);
      s.strip(arc(1.167,.91,.065),arc(1.165,.962,.065),seal);
      for (const y of [.387,.448,.509]) {
        const r = 1.083+(y-.328)*.06;
        s.strip(arc(r,y,.18),arc(r+.003,y+.032,.18),basalt);
      }
    }
  }
  drum(s,n,basalt,[[.368,3.306],[.535,3.37],[.537,3.485],[.421,3.524]]);
  s.cap(circle(.368,3.306,n).slice(0,n).reverse(),basalt);
  drum(s,n,chalk,[[.421,3.524],[.392,3.65],[.308,3.688],[.228,3.688]]);
  drum(s,n,seal,[[.228,3.688],[.228,3.546]]);
  s.cap(circle(.228,3.546,n).slice(0,n),seal);
  for (const x of [-.107,0,.107]) s.slab(alloy,x,3.61,0,.032,.066,x ? .439 : .48);
  for (let i=0; i<4; i++) {
    const x=Math.sin(i*TAU/4), z=Math.cos(i*TAU/4);
    s.slab(basalt,1.11*x,.379,1.11*z,.36+.112*Math.abs(x),.51,.36+.112*Math.abs(z),.071);
    s.slab(clay,1.153*x,.613,1.153*z,.26+.16*Math.abs(x),.123,.26+.16*Math.abs(z),.045);
    s.slab(chalk,1.345*x,.384,1.345*z,.21-.18*Math.abs(x),.227,.21-.18*Math.abs(z));
    if (!low) {
      // Paired green cotyledons on the four nutrient access plates.
      const bud = (u,v) => s.point([1.362*x+u*z,.384+v,1.362*z-u*x],0x24664c);
      s.quad(bud(-.01,-.083),bud(.01,-.083),bud(.01,.026),bud(-.01,.026));
      s.quad(bud(-.01,-.014),bud(-.027,.05),bud(-.082,.062),bud(-.071,0));
      s.quad(bud(.01,.003),bud(.064,.023),bud(.076,.076),bud(.024,.061));
    }
  }
}

function seedLights(s) {
  drum(s,20,undefined,[[.986,.924],[.996,.974],[.927,.974],[.927,.924]]);
  drum(s,24,undefined,[[.546,3.399],[.546,3.461]]);
  s.cap(circle(.309,3.298,24).slice(0,-1).reverse());
}

// One short stroke, then a long refill. Offset neighbouring pumps by site,
// independent of frame rate, save state and the terrain's random stream.
export function releaseSpores(b,dt,state) {
  if (state.mode!=='play' || state.paused || state.menu) return;
  const {t,world,sky,env,particles,camera}=state;
  // Send 3, 2 and 1 seeds, a tenth of a second apart, every 2.7 seconds.
  const delay = .5 + 26*hash2(b.x0,b.z0);
  const beat = Math.floor(10*t-delay), stroke = beat%27;
  if (beat<0 || stroke>2 || beat===Math.floor(10*(t-dt)-delay)) return;
  const origin=b.model.group.position, {x,y,z}=origin;
  if (!particles?.emit || !sky.sun || !sky.hemi || world.groundY(x,z)>=y+b.def.h ||
      (camera?.position && origin.distanceToSquared(camera.position)>22*22)) return;

  // The soft point pool uses linear colours. Sample the actual sky fill and
  // sun (or moon) here, so a pale tuft never shines like a spark at night.
  const {sun,hemi} = sky;
  const light = c => .25*sun.color[c]*sun.intensity + .28*hemi.color[c]*hemi.intensity;
  const r=light('r'), g=light('g'), blue=light('b');
  const silk=[.9*r,.86*g,.55*blue], shade=[.56*r,.56*g,.32*blue], husk=[.14*r,.086*g,.027*blue];
  const launch=(beat+delay)/10;
  const wind = 1.42+.3*Math.sin(launch*.94)+.15*Math.sin(launch*2.21)+.94*env.storm;
  const angle=TAU*hash2(b.x0,b.z0,beat);
  for (let i=0; i<3-stroke; i++) {
    const a=angle+2.4*i, u=Math.sin(a), v=Math.cos(a);
    const size=.085+.032*hash2(beat,i,b.x0);
    const flight = {
      additive:false, vx:wind+.78*u, vz:.22*wind+.78*v,
      vy:(2.84+.4*v-.28*stroke)*(.75+.25*b.eff),
      gravity:2.46, drag:.68, life:1.53+.18*v,
    };
    // The two lobes of the tuft and its hanging seed share a single arc.
    // All three points start within the 46 cm fluted lip.
    const px=x+.104*u, py=y+3.69, pz=z+.104*v;
    const tx=px+size*(.12+.11*u), ty=py+.31*size, tz=pz+.13*size*v;
    const span=.18*size, roll=.06*size*u;
    particles.emit({...flight,x:tx+span*v,y:ty+roll,z:tz-span*u,size,color:silk});
    particles.emit({...flight,x:tx-span*v,y:ty-roll,z:tz+span*u,size:.91*size,color:shade});
    particles.emit({...flight,x:px,y:py,z:pz,size:.89*size,color:husk});
  }
}

// Each leaf has its own arch, roll and tapered midrib. The lower, older
// leaves turn outwards while the smaller new growth reaches for the lamps.
const foliage = [
  [0x095449,0x2b9972,0x90c75c],
  [0x145840,0x52ac54,0xb1d75a],
  [0x0c5354,0x2ca585,0x83ce79],
];
const copper = new T.Color(0xb58148);
function leaf(s,low,base,angle,span,rise,curl,width,roll,palette,vein = !low) {
  const dx=Math.cos(angle), dz=Math.sin(angle);
  const [root,blade,tip] = palette;
  // Keep the full bend near the tip at both detail levels, including
  // the extremal samples used by the settlement's bounding boxes.
  const steps = low ? [0,.375,.75,.875,1] :
    vein ? [0,.125,.25,.375,.5,.625,.75,.875,1] : [0,.188,.375,.562,.75,.875,1];
  let previous;
  for (const t of steps) {
    const u=Math.sin(Math.PI*t);
    const reach=span*Math.sin(1.43*t);
    const y=base[1]+rise*t+curl*4*t*(1-t);
    const w=width*(.011+u**.71)*(.84+.29*t);
    const bend=w*(.35+roll*(t-.4)+.13*Math.sin(14*t+angle));
    const at = side => {
      const offset=w*side+t*t*roll*width;
      return [base[0]+dx*reach-dz*offset,y+bend*Math.abs(side)-w*roll*side,base[2]+dz*reach+dx*offset];
    };
    const green=new T.Color(root).lerp(rgb.set(blade),Math.min(1,t*2.1)).lerp(rgb.set(tip),t*t*.77);
    const rim=green.clone().multiplyScalar(.72);
    const row=[s.point(at(-1),rim)];
    if (!vein) {
      row.push(s.point(at(0),green));
    } else {
      const a=at(-.045), b=at(.045);
      row.push(s.point(a,green), s.point(a,copper), s.point(b,copper), s.point(b,green.multiplyScalar(.88)));
    }
    row.push(s.point(at(1),green.multiplyScalar(.97)));
    if (previous) {
      for (let j=0; j<row.length-1; j += vein ? 2 : 1) s.quad(previous[j],previous[j+1],row[j+1],row[j]);
    }
    previous=row;
  }
}

function starflower(s,[x,y,z],radius,angle) {
  for (let i=0; i<5; i++) {
    const a=angle+i*TAU/5, u=Math.sin(a), v=Math.cos(a);
    const petal=(t,w,h,c) => {
      const dx=t*u+w*v, dz=t*v-w*u;
      return s.point([x+radius*(dx+.267*h),y+radius*(h-.267*dx-.274*dz),z+radius*(dz+.274*h)],c);
    };
    const base=petal(0,0,0,0xd86e26), mid=petal(.48,0,.09,0xfbbd53), tip=petal(1,0,.51,0xffecc6);
    const l=petal(.46,-.281,.22,0xffd592), r=petal(.46,.281,.22,0xffe6be);
    s.quad(base,r,tip,mid);
    s.quad(base,mid,tip,l);
  }
}

function plant(s,low,x,y,z,angle,size,palette,bloom,hero=false) {
  const h = hero ? 2.02 : (bloom ? .971 : .861)*size;
  const stem = t => [x+Math.cos(angle+2.9*t)*size*.116*t,y+h*t,z+Math.sin(angle+2.9*t)*size*.108*t];
  const n=low?2:5;
  let prev;
  for (let j=0; j<=n; j++) {
    const t=j/n, base=stem(t);
    const row=circle(size*(.037-.022*t),base[1],low?3:5).map(([u,v,w])=>[base[0]+u,v,base[2]+w]);
    if (prev) s.strip(prev,row,moss);
    prev=row;
  }
  const leaves = hero ? 14 : size < .6 ? 5 : 8;
  for (let i=0; i<leaves; i++) {
    const t=i/(leaves-1), a=angle+2.4*i;
    const k=hero?1.49:size;
    const rise = bloom ? .108 : .39;
    const colors = i<2 ? foliage[0] : i>=leaves-3 ? foliage[1] : palette;
    leaf(s,low,stem(.113+.735*t),a,k*(.61-.28*t+.08*Math.sin(a*3)),k*(.04+rise*t+.043*Math.sin(a)),
      k*(.23-.117*t),k*(.207+.064*Math.sin(Math.PI*t)-.10*t),.47*Math.sin(a*2),colors);
  }
  if (bloom) starflower(s,stem(1),hero ? .43 : .205*size,angle);
}

const cropGreens = [
  [0x123f31,0x258f52,0x98d85c],
  [0x345932,0x6fb340,0xe8f580],
  [0x0d4544,0x159c86,0x97d99b],
];
// Rotate the cross-section with the tangent so steep leaves keep their
// curled silhouette. Shared midpoints blend the two halves of the blade.
function blade(s,base,a,span,rise,bow,width,roll,palette,stage) {
  const [x,y,z]=base, dx=Math.cos(a), dz=Math.sin(a);
  const young=stage==='seedling';
  // Keep the shoulders of the seedlings and both ends of each blade in
  // the distant mesh. The bounding box must be identical at either tier.
  const steps=s.low ? (stage ? 3 : 4) : (young ? 6 : stage ? 7 : 8);
  const [root,green,tip]=palette;
  let prev;
  for (let i=0;i<=steps;i++) {
    const t=s.low && young ? [0,.5,5/6,1][i] : i/steps, arc=Math.sin(Math.PI*t);
    const radial=span*(1.35-.35*t)*t;
    const lateral=roll*width*t*(t+.39*arc);
    const h=y+rise*t+bow*arc;
    const slope=Math.atan2(rise+Math.PI*bow*Math.cos(Math.PI*t),span*(1.35-.70*t));
    const w=width*arc**(young ? .58 : .72)*(.88+.26*t);
    const c=new T.Color(root).lerp(rgb.set(green),Math.min(1,t*2.2)).lerp(rgb.set(tip),t*t*.85);
    const at=(side,tint)=>{
      const ruffle=Math.sin(13*t+a+side);
      const lift=w*(side*roll*(.1+1.25*t)+(young ? .47 : -.21)+.15*ruffle);
      // The inside of a tight arch has a shorter radius. Limit its offset
      // to keep the margin from folding through the preceding sample.
      const u=radial-(lift<0 ? .5 : 1)*lift*Math.sin(slope)*Math.abs(side);
      const v=lateral+side*w*(1+.083*ruffle);
      return s.point([x+u*dx-v*dz,h+Math.abs(side)*lift*Math.cos(slope),z+u*dz+v*dx],tint,side,t);
    };
    const m=at(0,c);
    if (!i) { prev=[m,m,m]; continue; }
    if (i===steps) {
      s.index.push(prev[0],prev[1],m,prev[1],prev[2],m);
      break;
    }
    const row=[at(-1,c.clone().multiplyScalar(.72)),m,at(1,c.multiplyScalar(.88))];
    if (i===1) s.index.push(prev[1],m,row[0],prev[1],row[2],m);
    else for (let j=0;j<2;j++) s.quad(prev[j],prev[j+1],row[j+1],row[j]);
    prev=row;
  }
}

// A shared stem bears two fruit at different stages. The stalks turn
// down under their weight and disappear into the little green calyx.
function stalk(s,path,radius,rooted=false) {
  const n=s.low||!rooted ? 3 : 4;
  let prev;
  for (let i=0;i<path.length;i++) {
    const p=path[i], t=i/(path.length-1);
    const tangent=rooted && !i ? new T.Vector3(0,1,0) :
      new T.Vector3().fromArray(path[i+1]??p).sub(new T.Vector3().fromArray(path[i-1]??p)).normalize();
    const u=new T.Vector3(tangent.y,-tangent.x,0).normalize();
    const v=tangent.cross(u);
    const row=[], tone=new T.Color(0x335536).lerp(rgb.set(0x9bba53),t*.76);
    for (let k=0;k<n;k++) {
      const a=k*TAU/n, r=radius*(1-.52*t);
      const q=new T.Vector3().fromArray(p).addScaledVector(u,r*Math.cos(a)).addScaledVector(v,r*Math.sin(a));
      row.push(s.point(q.toArray(),tone));
    }
    if (prev) for (let k=0;k<n;k++) {
      const j=(k+1)%n;
      s.quad(prev[k],prev[j],row[j],row[k]);
    }
    prev=row;
  }
  if (rooted) for (let i=2;i<n;i++) s.index.push(prev[0],prev[i-1],prev[i]);
}

function fruit(s,[x,y,z],r,a,amber) {
  const n=s.low?5:10;
  const [base,body,neck]=amber ? [0xa53d0d,0xfd8e26,0xffdf60] : [0x721142,0xec3124,0xff8051];
  // The larger fruit starts turning first. Both detail tiers use the same
  // height from blossom end to shoulder and the same delay for each truss.
  const delay=(amber ? .32 : .22)+.025*Math.sin(2*z+x);
  const skin=(p,c,h)=>s.point(p,c,(h+1.08)/1.9,-delay);
  const end=skin([x,y-1.08*r,z],base,-1.08), top=skin([x,y+.8*r,z],neck,.8);
  const rings=s.low ? [[-.55,.8,base],[.44,.94,body]] :
    [[-.77,.64,base],[-.18,1,body],[.46,.955,body],[.82,.61,neck]];
  let last;
  for (const [h,w,c] of rings) {
    const row=[];
    for (let i=0;i<n;i++) {
      const t=i*TAU/n+a, u=w*r*(i%2 ? 1 : .977);
      row.push(skin([x+u*Math.cos(t),y+r*h,z+u*Math.sin(t)],c,h));
    }
    for (let i=0;i<n;i++) {
      const j=(i+1)%n;
      if (last) s.quad(last[j],last[i],row[i],row[j]);
      else s.index.push(end,row[i],row[j]);
    }
    last=row;
  }
  for (let i=0;i<n;i++) s.index.push(top,last[(i+1)%n],last[i]);
  if (s.low) return;
  const centre=s.point([x,y+1.055*r,z],0x728d32,-delay);
  for (let i=0;i<5;i++) {
    const t=i*TAU/5+a;
    const at=(d,b,h,c)=>s.point([x+r*d*Math.cos(t+b),y+r*h,z+r*d*Math.sin(t+b)],c,-delay);
    s.quad(centre,at(.45,.51,.98,moss),at(.99,0,.72,0xb4cf52),at(.45,-.51,.98,moss));
  }
}

function truss(s,p,side,i,a) {
  const drift=i===4 ? .265*side : .106*Math.sin(a);
  const [x,y,z]=p, q=[x+.261*side,y+.104,z+drift];
  stalk(s,[p,[x+.131*side,y+.081,z+.45*drift],q],.021);
  for (const sign of [-1,1]) {
    const small=sign*side===(i===2 ? -1 : 1);
    const r=(small ? .079 : .109)+.012*Math.cos(a);
    const segments=s.low?2:4;
    const path=Array.from({length:segments+1},(_,j)=>{
      const t=j/segments, u=Math.sin(t*Math.PI/2);
      return [q[0]+side*u*(small ? .229 : .186),q[1]+.039*t-(small ? .166 : .267)*t*t,q[2]+sign*.136*u];
    });
    const end=path.at(-1);
    stalk(s,path,.015);
    const first=s.position.length;
    fruit(s,[end[0],end[1]-.76*r,end[2]],r,sign,small);
    s.fruit.push({first,last:s.position.length,stem:end});
  }
}

function crops(s) {
  // Reuse the two signed bytes. Leaves have v >= 0, fruit skin has
  // -1 < v < 0. Calyces keep v = -1 and carry the same delay in u.
  s.uv=[];
  s.fruit=[];
  eachPlant(([x,y,z],sprout,a,size,i) => {
    const bloom=i===1||i===3, ripe=i%2===0;
    const height=size*(bloom?1.045:.957), side=Math.sign(x);
    // Attach petioles to the sampled stem, including at the distant tier.
    const path=Array.from({length:5},(_,j)=>{
      const t=j/4;
      return [x+.091*size*t*Math.cos(a+2.3*t),y+height*t,z+.14*size*t*Math.sin(a+2.3*t)];
    });
    const stem=t=>{
      const j=Math.min(3,Math.floor(4*t));
      return path[j].map((u,k)=>T.MathUtils.lerp(u,path[j+1][k],4*t-j));
    };
    stalk(s,path,.032*size,true);
    // Turn the end plants away from the fruit and shorten blades directed
    // at the glazing. Younger leaves emerge closer to the lamps.
    const angle=a-(i===0 ? .72*side+.2 : 0);
    for (let j=0;j<9;j++) {
      const age=j/8, turn=angle+2.4*j;
      const tone=cropGreens[j>6 ? 1 : bloom || j<2 ? 2 : 0];
      const edge=Math.abs(z)>2 && z*Math.sin(turn)>0;
      const span=size*(.64-.34*age+.076*Math.sin(turn))*(edge ? .82 : 1);
      const rise=size*(.058+age*(bloom ? .11 : .34)+.08*Math.sin(turn*2.1));
      const w=size*(bloom ? .176 : .219)*(1-.32*age+.083*Math.sin(turn*1.6));
      blade(s,stem(.13+age*(bloom ? .72 : .87)),turn,span,rise,
        size*(.224-.133*age),w,.54*Math.cos(turn),tone,j>=6 ? 'shoot' : null);
    }
    if (bloom) starflower(s,stem(1),.198*size,a);
    if (ripe) truss(s,stem(.816+.052*Math.cos(a)),side,i,a);
    // Tight, spoon-shaped seedlings sit below the mature, arching leaves.
    const k=(1.03+.16*Math.cos(a+1.5))*(i===2 ? .81 : 1);
    for (let j=0;j<5;j++) {
      const t=j/4;
      blade(s,sprout,a+2.4*j,k*(.31-.18*t),k*(.114+.279*t),k*(.109-.064*t),
        k*(.107+.031*Math.sin(a+j)),.42*Math.sin(a+j),cropGreens[j>2 ? 1 : i%3],'seedling');
    }
  });
}

// Fade subpixel veins at grazing angles. The lamps' existing power response
// lights the coloured blade and ripe skin, preserving their hues at night.
function leafLight(material) {
  const cycle={value:0}, normals={value:false};
  // The high-tier normal pass otherwise draws the unscaled mesh, leaving
  // a full-sized occlusion silhouette behind each young fruit.
  material.allowOverride=false;
  material.onBeforeRender=(_,scene)=>{ normals.value=!!scene.overrideMaterial?.isMeshNormalMaterial; };
  material.customProgramCacheKey=()=>'glasshouse-fruit-growth';
  material.onBeforeCompile=shader=>{
    shader.uniforms.uFoodProgress=cycle;
    shader.uniforms.uCropNormals=normals;
    const varying='varying vec3 vBlade;\n';
    shader.vertexShader=varying+'uniform float uFoodProgress;\nattribute vec3 fruitOffset;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vBlade=vec3(uv,clamp(.67*position.y-.27,0.,1.));
      float delay=uv.y>-.9 ? -uv.y : -uv.x;
      if (delay>0.) {
        // Draw the ripe crop into the stalk at harvest. The next pair
        // fills out at different rates, even on an insulated tray.
        float picked=smoothstep(0.,.07,uFoodProgress);
        float grown=smoothstep(.09,.30+delay,uFoodProgress);
        transformed-=fruitOffset*(${fruitReach}*.67*picked*(1.-grown));
      }
      if (uv.y>-.9 && uv.y<0.) {
        float h=uv.x, age=uFoodProgress+uv.y-.16*h;
        vec3 green=mix(vec3(.02,.16,.04),vec3(.33,.84,.09),h);
        vec3 gold=mix(vec3(.58,.14,.005),vec3(1.,.88,.14),h);
        vec3 skin=mix(green,gold,smoothstep(0.,.16,age));
        // Keep ripe fruit through the harvest tick, then reveal the next
        // crop from the stem down. At both ends the authored colour wins.
        float fresh=smoothstep(0.,.10,uFoodProgress-.035*(1.-h));
        vColor.rgb=mix(vColor.rgb,skin,fresh*(1.-smoothstep(.18,.36,age)));
      }`);
    shader.fragmentShader=varying+'uniform bool uCropNormals;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      if (uCropNormals) {
        // Match the front faces and view-space encoding of MeshNormalMaterial.
        if (!gl_FrontFacing) discard;
        #include <normal_fragment_begin>
        gl_FragColor=vec4(normalize(normal)*.5+.5,1.);
        return;
      }
      float u=abs(vBlade.x), t=vBlade.y;
      float q=6.7*(t-(.095*u+.17*u*u)*(1.-.47*t)+.021*vBlade.x);
      vec2 px=fwidth(vec2(vBlade.x,q));
      float rib=1.-smoothstep(.014,.035+px.x,u);
      float vein=1.-smoothstep(.011,.04+px.y,abs(fract(q)-.5));
      float lines=.41*rib+.28*vein*(1.-u)*(1.-smoothstep(.08,.37,px.y));
      lines*=smoothstep(.02,.2,t)*(1.-smoothstep(.045,.23,px.x));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.85,.95,.27),lines);
      totalEmissiveRadiance*=diffuseColor.rgb*(.62+.57*vBlade.z);`);
  };
  return cycle;
}

function specimen(s,low) {
  // Model the crown relative to its root. The soil overlaps the lower
  // centimetres of stem throughout the air pump's gentle deflection.
  plant(s,low,0,-.016,0,-2.97,1.73,foliage[2],true,true);
  for (let i=0; i<3; i++) {
    const a=1.08+i*TAU/3;
    plant(s,low,.51*Math.sin(a),-.014,.51*Math.cos(a),a,.584,foliage[1],false);
  }
}

export function mountGlasshouse(type,group,geometry,addGlow) {
  const seed = type === 'seeder';
  const mount = (name,shape,material,pitch=0) => {
    const make = low => {
      const s = new Surface(low);
      shape(s,low);
      return s.finish();
    };
    const g = geometry(type+':'+name, () => make(false), pitch, pitch && (() => make(true)));
    const mesh = new T.Mesh(g,material);
    mesh.name=name;
    mesh.receiveShadow=true;
    group.add(mesh);
    return mesh;
  };
  const frame=mount(seed?'pod-base':'greenhouse-foundation',seed?seeder:greenhouse,paint,.027);
  frame.castShadow=true;
  const crop=mount(seed?'sprout-crown':'crop',seed?specimen:crops,new T.MeshStandardMaterial({
    vertexColors:true,side:T.DoubleSide,roughness:seed ? .72 : .54,emissive:seed ? 0x47913c : 0xfff9e3,
  }),.022);
  const cycle=seed ? null : leafLight(crop.material);
  if (seed) crop.position.y=.924;
  const cover=mount(seed?'seed-globe':'glass-vault',s => glazing(s,seed),
    new T.MeshStandardMaterial({ vertexColors:true, transparent:true, opacity:.52, depthWrite:false,
      roughness:seed ? .15 : .252, metalness:seed ? .23 : .086, emissive:0xe49350 }));
  const light=mount('grow-light',seed?seedLights:growLights,new T.MeshStandardMaterial({
    color:0xefad53,emissive:0xffb653,roughness:.41,
  }));
  // Reuse the building's power and damage response. Only these three
  // emissive materials are private to the model. No additional scene lights.
  addGlow(light,1.2);
  addGlow(cover,.05);
  addGlow(crop,.12);
  return ({night,t,active,power,foodProgress}) => {
    if (seed) {
      const flow = active ? Math.min(1,power) : 0;
      crop.rotation.x=.008*flow*Math.sin(t*1.12);
      crop.rotation.z=.013*flow*Math.sin(t*1.63);
    } else cycle.value=foodProgress ?? 0;
    // Keep the powered strips warm through the glass without relying on
    // light from the pilot. Leave the seeder and standby glow unchanged.
    const lit = !seed && active && power>.3;
    light.material.emissiveIntensity*=.66+(lit ? 1.54 : 1.16)*night;
    cover.material.emissiveIntensity*=.84+3.1*night;
    crop.material.emissiveIntensity*=.31+1.64*night;
  };
}
