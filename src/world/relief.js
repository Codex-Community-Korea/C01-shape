// Geological fields for new expedition worlds. All noise is sampled in metres
// and repeats only after a full lap. Size changes add terrain, not larger rocks.
import { W, SEED, clamp, lerp, smooth, wdelta } from '../core/constants.js';
import { hash2, mulberry32 } from '../core/noise.js';
import { planet } from '../core/world-size.js';
import { marsColumn, iceLayers } from './mars.js';
import { B } from '../data/blocks.js';

const ramp = t => smooth(clamp(t,0,1));
const sq = t => t*t;

// A duplicate last row/column keeps the hot loop free of wrap branches.
// Non-power-of-two counts and offset lattices avoid aligned cell boundaries.
function field(pitch,key) {
  const n=Math.round(W/pitch), step=n/W, stride=n+1;
  const table=new Float32Array(stride*stride);
  for(let j=0;j<=n;j++) for(let i=0;i<=n;i++)
    table[j*stride+i]=2*hash2(i%n,j%n,key+SEED)-1;
  const sample=(x,z)=>{
    const a=x*step+.311*key, b=z*step+.173*key;
    const i=Math.floor(a), j=Math.floor(b);
    const k=(i-n*Math.floor(i/n))+(j-n*Math.floor(j/n))*stride;
    const s=smooth(a-i), t=smooth(b-j);
    return lerp(lerp(table[k],table[k+1],s),lerp(table[k+stride],table[k+stride+1],s),t);
  };
  // During the generation scan each column shares its lattice offsets
  // across all rows. Preserve the exact weights, including the key offset.
  const indices=new Uint16Array(W), weights=new Float64Array(W);
  for(let x=0;x<W;x++) {
    const a=x*step+.311*key, i=Math.floor(a);
    indices[x]=i-n*Math.floor(i/n);
    weights[x]=smooth(a-i);
  }
  const values=new Float64Array(W);
  sample.row=z=>{
    const b=z*step+.173*key, j=Math.floor(b), t=smooth(b-j);
    const start=(j-n*Math.floor(j/n))*stride;
    for(let x=0;x<W;x++){
      const k=start+indices[x], s=weights[x];
      values[x]=lerp(lerp(table[k],table[k+1],s),lerp(table[k+stride],table[k+stride+1],s),t);
    }
    return values;
  };
  return sample;
}
const continent=field(147,11), uplift=field(66,17), fold=field(41,31);
const basin=field(27,32), rubble=field(9,57), grit=field(4,65);

// The same offset shorelines and fault belts also drive atmospheric tint.
// Distort the falloff, not the local origin of the mission landmarks.
const stretch={polar:-.22,sea:.16,basalt:.28,red:-.17,storm:.23,volcano:-.12};
export function districtWeight(x,z,site) {
  const dx=wdelta(x,site.x), dz=wdelta(z,site.z), r=site.r;
  if (dx*dx+dz*dz>sq(1.7*r)) return 0;
  return districtFalloff(dx,dz,site,fold(x,z),uplift(x,z),continent(x,z),basin(x,z),rubble(x,z));
}

// Reuse the exact same field samples as the terrain below each district.
function districtFalloff(dx,dz,site,bend,terrain,drift,low,chips) {
  const r=site.r;
  if (planet.pioneer) {
    const ratio=stretch[site.id]??0;
    const u=(dx+ratio*dz)/r+.14*bend+.066*drift;
    const v=(dz-.32*ratio*dx)/r+.17*terrain-.11*drift;
    // Satellite lobes and torn margins blend beyond a single circular zone.
    const coast=.19*drift+.13*bend+.08*low+.047*chips;
    const range=Math.sqrt(sq(u*(1-.54*ratio))+sq(v*(1+.46*ratio)));
    const limit=ramp((sq(1.7)-(dx*dx+dz*dz)/sq(r))/.96);
    return limit*ramp((1.37+coast-range)/.99);
  }
  const skew=stretch[site.id]??0;
  const u=dx+skew*dz, v=dz-skew*.62*dx;
  const coast=.21*terrain+.11*low+.038*chips;
  return ramp((1.21+coast-Math.sqrt(sq(u*(1-skew*.58))+sq(v*(1+skew*.55)))/r)/.59);
}

// Pre-bin impact families so a long chain of secondary pits can straddle
// any tile edge. The bowl and the eroded lip have a continuous outer slope.
const tile=24, count=W/tile;
function impacts() {
  const bins=Array.from({length:count*count},()=>[]);
  const random=mulberry32(SEED+823);
  function add(x,z,r) {
    const range=1.73*r;
    const pit={x,z,r,depth:Math.min(r*.56,12),ratio:.82+.26*random()};
    for(let j=Math.floor((z-range)/tile); j<=Math.floor((z+range)/tile); j++)
      for(let i=Math.floor((x-range)/tile); i<=Math.floor((x+range)/tile); i++)
        bins[((j+count)%count)*count+(i+count)%count].push(pit);
  }
  for(let i=0;i<W*W/5700;i++) {
    const x=W*random(), z=W*random(), r=4+24*random()**4;
    add(x,z,r);
    const wind=random()*2*Math.PI;
    for(let k=0;k<3 && random()<.62;k++){
      const angle=wind+random()-.5, d=(1.4+.73*k)*r;
      add(x+d*Math.cos(angle),z+d*Math.sin(angle),r*(.19+.26*random()));
    }
  }
  return bins;
}
let bins;
function impact(x,z,noise) {
  bins??=impacts();
  const pits=bins[Math.floor(z/tile)*count+Math.floor(x/tile)];
  let delta=0;
  for(const pit of pits) {
    const u=wdelta(x,pit.x), v=wdelta(z,pit.z)*pit.ratio;
    const d=Math.sqrt(u*u+v*v)/pit.r+.07*noise;
    if(d<1.34) delta+=pit.depth*(.37*ramp(1-Math.abs(d-.94)/.4)-ramp((1-d)/.73));
  }
  return delta;
}

// Partially eroded benches keep tilted ledges instead of a staircase.
function strata(h,phase) {
  const t=h/3.65+phase, bed=Math.floor(t);
  return lerp(h,(bed+ramp((t-bed-.19)*2.5)-phase)*3.65,.68);
}

// A tile can only overlap a district within its outer radius plus half
// the tile width on each axis. Preserve the original blending order.
export function wildRows(sites) {
  const groups=Array.from({length:count*count},(_,i)=>{
    const x=(i%count+.5)*tile, z=(Math.floor(i/count)+.5)*tile;
    return sites.filter(site=>Math.max(Math.abs(wdelta(x,site.x)),Math.abs(wdelta(z,site.z)))<=1.7*site.r+tile/2);
  });
  return z=>({
    groups, start:Math.floor(z/tile)*count,
    nodes:sites.filter(site=>site.name && Math.abs(wdelta(z,site.z))<=13),
    base:continent.row(z), warp:fold.row(z), tilt:uplift.row(z),
    chips:rubble.row(z), dust:grit.row(z), low:basin.row(z),
  });
}

export function wildColumn(x,z,sites,road,track,shelf,flow,row) {
  const base=row?row.base[x]:continent(x,z), warp=row?row.warp[x]:fold(x,z), tilt=row?row.tilt[x]:uplift(x,z);
  const chips=row?row.chips[x]:rubble(x,z), dust=row?row.dust[x]:grit(x,z);
  if(row) sites=row.groups[row.start+Math.floor(x/tile)];
  const a=x+14*warp+4*chips, b=z+11*tilt-2*chips;
  const rock=basin(a,b);
  const fault=fold(a+87,b+311)+.13*chips;
  const flood=ramp((.17-Math.abs(fault))/.19);
  const plain=30+5.8*base+4.8*tilt+3.6*rock+1.55*chips+.63*dust;
  const cap=ramp((base+.62*rock+.21*chips-.36)*3.5);
  let h=plain+9*cap-flood*(2+3*cap);
  let soil=cap>.65?B.BASALT:flood>.45?B.DARKSAND:rock+chips*.34<-.27?B.SAND:B.REGOLITH;
  let craters=1;
  const impactY=impact(x,z,chips);

  for (let i=0;i<sites.length;i++) {
    const site=sites[i], u=wdelta(x,site.x), v=wdelta(z,site.z);
    if (u*u+v*v>sq(1.7*site.r)) continue;
    const low=row?row.low[x]:basin(x,z);
    const weight=districtFalloff(u,v,site,warp,tilt,base,low,chips);
    if (!weight) continue;
    let level=plain, mineral=soil;
    switch (site.id) {
      case 'polar': {
        // A glacier broken along crossing shear lines, with exposed rock at
        // the bottom of crevasses and broad connected shelves between them.
        const shear=basin(a+.41*v,b-.22*u)+.17*chips;
        const rift=ramp(1-Math.min(Math.abs(fault)*7.8,Math.abs(shear)*9.5));
        level=38+4*tilt+3*warp+1.2*chips+3*ramp(5*shear)-(8+3*tilt)*rift+.5*dust;
        mineral=rift>.91||rock+.28*chips>.85?B.BASALT:B.ICE;
        if (planet.pioneer) {
          const trough=iceLayers(u,v,warp,rock,chips);
          level+=2.4*base+(trough-.6)*9;
          if(trough<.14 && Math.sqrt(u*u+v*v)>40)mineral=B.DARKSAND;
        }
        craters*=1-weight*.88;
        break;
      }
      case 'sea': {
        // A drowned embayment. At full water level the former sandbars
        // become islands while the shallow channels connect to deep water.
        const shelf=18+10*(sq((u-.22*v)/site.r)+sq(v/site.r));
        const shoal=ramp((rock+.31*chips-.22)*3.8);
        level=strata(shelf+5.6*tilt+3*warp+6*shoal-3*flood+chips,.14*base);
        mineral=level<19&&chips>.37?B.ICE:level<24?B.DARKSAND:B.SAND;
        craters*=1-weight*.67;
        break;
      }
      case 'volcano': {
        // Broken ring, side vent and an old outflow down the southeast flank.
        const ox=u-25, oz=v+23;
        const d=Math.sqrt(ox*ox+oz*oz)+1.37*chips+.45*dust;
        const cone=ramp((42-d)/36);
        const breach=ramp((ox+oz)/8)*ramp(1-Math.abs(ox-.69*oz+3*chips)/6);
        const vent=ramp(1-(sq(ox+18)+sq(oz-6))/72);
        level=30+.38*(plain-30)+cone*(25-9*breach-4*flood-21*ramp((10-d)/6))
          -10*vent+5*warp+3*rock+chips;
        mineral=d<5?B.IRON_ORE:breach>.42||rock<-.61?B.DARKSAND:B.BASALT;
        craters*=1-weight*cone;
        break;
      }
      case 'basalt': {
        // Multiple fault blocks drop into incised saddles. Resistive caps
        // are split by cross-cutting joints instead of parallel sine ridges.
        const joint=basin(a+.42*v,b-.31*u)+.14*chips;
        const mass=ramp((rock+.8*tilt+.37*base+.16*chips+.14)*2.3);
        const wall=mass*(.58+.42*ramp(6*joint));
        level=strata(28+5*tilt+22*wall+4*warp-10*flood+2*chips+dust,.44*warp);
        mineral=level>33||chips>.29?B.BASALT:B.DARKSAND;
        break;
      }
      case 'lava': {
        const tongue=ramp((.59-Math.abs(fault))/.42);
        level=plain+8*tongue-4*flood+2*chips;
        mineral=tongue>.4?B.BASALT:B.DARKSAND;
        break;
      }
      case 'shelf': {
        level=plain+7*ramp((tilt+.43*rock-.2)*4)-3*flood;
        mineral=chips<-.49?B.DARKSAND:B.REGOLITH;
        break;
      }
      case 'red': {
        // High red mesas cut by side gullies feeding a shared arroyo.
        const wash=ramp(1-Math.abs(rock+.17*chips)/.14)*ramp(.8-fault);
        const mesa=ramp((warp+.38*tilt+.37*rock+.21*chips-.07)*4.8);
        level=strata(31+4*base+3*rock+15*mesa-(6+6*mesa)*flood-5*wash+chips,.26*tilt);
        mineral=level>44?B.BASALT:level<28?B.SAND:B.REGOLITH;
        break;
      }
      case 'storm': {
        // Windward ramps and short slip faces. Deflect each crest around
        // local relief and let some dune trains fade into bare gravel.
        const turn=.22+.19*base;
        const wind=.22*(u-turn*v)+2.55*warp+1.4*rock+.28*chips+1.8*tilt;
        const ripple=.5+.5*Math.sin(wind+.63*Math.sin(wind+1.55));
        const cover=ramp((.62+tilt+.53*rock+.37*chips)/.86);
        level=29+3.8*base+2.5*tilt+1.7*rock+cover*(7+3.7*warp)*ripple+.64*chips;
        mineral=cover<.18||ripple<.16*chips?B.DARKSAND:B.SAND;
        craters*=1-weight*cover;
        break;
      }
    }
    h=lerp(h,level,weight);
    if(weight>.46+.22*chips+.18*dust) soil=mineral;
  }

  if (planet.pioneer) {
    const value=marsColumn(x,z,h+impactY*craters,soil,base,tilt,warp,rock,chips,dust,row?.nodes);
    h=value>>8; soil=value&255;
  } else {
    h=lerp(h+impactY*craters,31,road);
    if(track>.86+.1*chips+.06*dust) {
      // Fines settle in patches over loose gravel. A trace of the adjacent
      // valley material survives even on the flat carriageway.
      const dark=soil===B.BASALT||soil===B.DARKSAND;
      if (dust+.46*chips<.46) soil=B.REGOLITH;
      else if (dark) soil=B.DARKSAND;
      else if (soil!==B.ICE||dust<.8) soil=B.SAND;
    }
    // Retain the flat shelf so old surface edits keep their ground height.
    const pad=Math.max(Math.abs(wdelta(x,shelf.x-21)),Math.abs(wdelta(z,shelf.z+19)));
    if(pad<25) {
      h=lerp(h,31,ramp((25-pad)/13));
      if(pad<12+chips) soil=B.DARKSAND;
    }
  }
  const u=wdelta(x,flow.x), v=wdelta(z,flow.z);
  if(u>-10&&u<42&&v>-14&&v<67) {
    const apron=ramp(Math.min(u+10,42-u,v+14,67-v)/13);
    const bank=ramp((16-Math.abs(u-19-2*warp))/8)*ramp((24-Math.abs(v-26))/9);
    h=lerp(h,31+bank*(14+1.6*chips+2*rock),apron);
    if(bank>.25) soil=B.BASALT;
  }
  return (Math.round(clamp(h,10,57))<<8)|soil;
}
