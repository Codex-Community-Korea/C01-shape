// New terrain starts outside the intact landing survey. Each landmark is at
// a pass where a rover can stop, with the geological feature just off-road.
import { W, H, SEED, wrapi, wdelta, clamp, smooth, lerp } from '../core/constants.js';
import { PLANET_WIDTH, planet } from '../core/world-size.js';
import { hash2 } from '../core/noise.js';
import { B } from '../data/blocks.js';
import { roadAt, wildDistricts } from './trails.js';
import { wildColumn, wildRows } from './relief.js';
import { finishSteps } from './terrain-work.js';

const origin = 96;
const spacing = W / 3;
const sites = [
  ['polar', '극지 빙원'], ['sea', '고대 바다'], ['volcano', '화산 칼데라'],
  ['basalt', '현무암 산맥'], null, ['lava', '용암 동굴'],
  ['shelf', null], ['red', '붉은 황무지'], ['storm', '모래폭풍 회랑'],
];
const districts = W <= PLANET_WIDTH ? [] : planet.wild ? wildDistricts : sites.map((site,i) => site && ({
  id: site[0], name: site[1], r: Math.round(W / 7),
  x: wrapi(origin + (i%3-1) * spacing), z: wrapi(origin + (Math.floor(i/3)-1) * spacing),
})).filter(Boolean);

// Keep existing terrain and route coordinates under old terrain edits.
export const FRONTIER=districts.filter(s=>s.name);
const shelf=districts.find(s=>s.id==='shelf');
const flowSite=FRONTIER.find(s=>s.id==='lava');

// Wrapped separable value noise. The pitches divide every expansion size.
// Computing a few samples per column avoids 3-D noise over 151M cells.
function relief(x, z, pitch, key) {
  const n = W / pitch;
  const a = Math.floor(x/pitch), b = Math.floor(z/pitch);
  const c = (a+1)%n, d = (b+1)%n;
  const u = smooth(x/pitch-a), v = smooth(z/pitch-b);
  return 2*lerp(lerp(hash2(a,b,key),hash2(c,b,key),u),
                lerp(hash2(a,d,key),hash2(c,d,key),u),v)-1;
}
// During generation z advances one metre at a time. Reuse each noise
// strip between lattice rows, keeping double precision at every sample.
function reliefRows(pitch,key) {
  const n=W/pitch, values=new Float64Array(W);
  let lo=new Float64Array(W), hi=new Float64Array(W);
  function fill(row,b) {
    for(let a=0;a<n;a++) {
      const start=hash2(a,b,key), end=hash2((a+1)%n,b,key);
      for(let x=a*pitch;x<(a+1)*pitch;x++) row[x]=lerp(start,end,smooth(x/pitch-a));
    }
  }
  fill(hi,0);
  return z=>{
    const b=Math.floor(z/pitch);
    if(z%pitch===0) {
      const swap=lo;lo=hi;hi=swap;
      fill(hi,(b+1)%n);
    }
    const v=smooth(z/pitch-b);
    for(let x=0;x<W;x++) values[x]=2*lerp(lo[x],hi[x],v)-1;
    return values;
  };
}

const ramp = t => smooth(clamp(t,0,1));

// One potential impact per 48 m square. Rim + offset fit within the cell,
// so sampling neighbours or scanning a world-sized crater list is unnecessary.
function impact(x,z) {
  const i=Math.floor(x/48), j=Math.floor(z/48);
  const c=hash2(i,j,SEED+770);
  if (c<.42) return 0;
  const dx=x%48-18-12*hash2(i,j,SEED+771), dz=z%48-18-12*hash2(i,j,SEED+772);
  const d=Math.sqrt(dx*dx+dz*dz)/(4+8*c);
  return d<1 ? -8*c*(1-d*d) : d<1.5 ? 3*c*Math.sin((d-1)*2*Math.PI) : 0;
}

// Returns an integer height and surface material packed into one number.
// dx,dz are offsets from the crash. u,v are offsets from the nearest pass.
function landscape(x,z,dx,dz,row) {
  const i=Math.round(dx/spacing), j=Math.round(dz/spacing);
  const u=dx-i*spacing, v=dz-j*spacing;
  const zone=sites[4+i+j*3]?.[0];
  const broad=row ? row.broad[x] : relief(x,z,64,SEED+701);
  const hills=row ? row.hills[x] : relief(x,z,24,SEED+702);
  const grit=row ? row.grit[x] : relief(x,z,8,SEED+703);
  const plain=31+6*broad+4*hills+1.4*grit+impact(x,z);
  const dust=hills<-.38?B.SAND:grit>.6?B.DARKSAND:B.REGOLITH;
  let h=plain, soil=dust;
  const radius=Math.sqrt(u*u+v*v);
  const weight=ramp((spacing*.5-radius)/(spacing*.12));
  if (weight>0) {
    switch(zone) {
      case 'polar': {
        const fold=Math.abs(Math.sin(.19*u+.056*v+1.7*hills));
        h=36+4*broad+3*grit+8*fold*fold-7*ramp((.19-fold)*6);
        soil=fold<.12?B.BASALT:B.ICE;
        break;
      }
      case 'sea':
        // Receding strandlines above a basin that fills during terraforming.
        h=17+Math.floor((radius/spacing*24+2*hills+grit)/2)*2;
        soil=h<23 && grit>.35?B.ICE:h<25?B.DARKSAND:B.SAND;
        break;
      case 'volcano': {
        const a=u-25, b=v+23;
        const d=Math.sqrt(a*a+b*b)+1.7*grit;
        const flank=Math.max(0,1-Math.abs(d-9)/30);
        h=plain*.3+22+25*flank*flank-22*ramp((9-d)/5)+2*hills;
        soil=d<6?B.IRON_ORE:flank>.23?B.BASALT:B.DARKSAND;
        break;
      }
      case 'basalt': {
        const ridge=Math.abs(Math.sin(.095*u+.04*v+1.9*broad+.5*hills));
        h=30+Math.floor((21*ridge*ridge+5*hills+4*grit)/3)*3;
        soil=h>35?B.BASALT:B.DARKSAND;
        break;
      }
      case 'lava': {
        // A raised flow on the eastern shoulder, bored out after solid fill.
        const bank=ramp((15-Math.abs(u-19))/8)*ramp((24-Math.abs(v-26))/8);
        h=lerp(plain,45+2*hills+grit,bank);
        soil=bank>.15||hills>0?B.BASALT:B.DARKSAND;
        break;
      }
      case 'shelf': {
        const pad=Math.max(Math.abs(u+21),Math.abs(v-19));
        h=lerp(plain,31,ramp((21-pad)/9));
        soil=pad<12?B.DARKSAND:B.REGOLITH;
        break;
      }
      case 'red':
        h=plain+14*ramp((hills+.18*grit-.28)*4);
        soil=h>39?B.BASALT:B.REGOLITH;
        break;
      case 'storm': {
        const crest=.5+.5*Math.sin(.3*u-.12*v+2.8*hills+1.3*broad);
        h=28+4*broad+10*crest*crest+grit;
        soil=crest<.12?B.DARKSAND:B.SAND;
        break;
      }
    }
    h=lerp(plain,h,weight);
    if (weight<.48+.31*grit+.2*hills) soil=dust;
  }

  // Two meridians, two parallels and the return through the landing pass.
  // Smooth banks merge with the terrain. Keep the central nine metres clear.
  const road=Math.min(Math.abs(u),j===0?Infinity:Math.abs(v));
  const shoulder=ramp((road-4)/(9+3*hills));
  // A long grade gives the suspension time to settle before the next climb.
  // W is a multiple of 192, so the grade also closes at both seams.
  const grade=31-1.6*Math.sin((dx+dz)*Math.PI/96);
  h=lerp(grade,h,shoulder);
  if (road<=5+1.5*grit) soil=B.REGOLITH;
  return (Math.round(clamp(h,8,57))<<8)|soil;
}

// Coordinates on the original 288 m torus. The negative side of the survey
// includes the hive spires and must map to the old far edge, not the new one.
const inset=112; // -16 .. 208
// Only underground noise is restricted to the inset. One extra column
// determines whether a cave wall is exposed along the original boundary.
export function surveyBand(i) {
  if (W <= PLANET_WIDTH) return true;
  const d = Math.abs(i - origin);
  return Math.min(d, PLANET_WIDTH - d) <= inset + 1;
}
function originalCoord(delta) {
  const coord=origin+delta;
  return coord<0?coord+PLANET_WIDTH:coord;
}
function column(x,z,dx,dz,distance,originalHeight,survey,row) {
  if (distance<=inset) return originalHeight(originalCoord(dx),originalCoord(dz))<<8;
  // Only the worn inner path changes mineral cover. Derive it by shrinking
  // the actual road mask so forks and shoulders follow the same spline.
  const road=planet.wild && !planet.pioneer ? roadAt(x,z) : 0;
  const track=road>.84 ? Math.min(roadAt(x-3,z),roadAt(x+3,z),roadAt(x,z-3),roadAt(x,z+3)) : 0;
  const sample=planet.wild
    ? wildColumn(x,z,districts,road,track,shelf,flowSite,row)
    : landscape(x,z,dx,dz,row);
  if(distance>=inset+(planet.wild?30:11)) return sample;
  // The original landing site has a square footprint. Vary the blend
  // distance and weathered surface across its boundary without editing it.
  const sx=originalCoord(dx), sz=originalCoord(dz), before=originalHeight(sx,sz);
  const fade=planet.wild ? 20+7*relief(x,z,17,801)+3*relief(x,z,6,802) : 11;
  const width=planet.wild ? lerp(fade,11,road) : fade;
  const wash=planet.pioneer && dz>112 ? ramp((24-Math.abs(dx))/13) : 0;
  const blend=ramp((distance-inset)/lerp(width,11,wash));
  let id=sample&255;
  if(planet.wild && survey && blend<.56+.27*relief(x,z,8,807)) {
    const old=survey[(before*PLANET_WIDTH+sz)*PLANET_WIDTH+sx];
    if(old===B.REGOLITH || old===B.SAND || old===B.DARKSAND || old===B.BASALT) id=old;
  }
  return (Math.round(lerp(before,sample>>8,blend))<<8)|id;
}
function ground(x,z,originalHeight) {
  const dx=wdelta(x,origin), dz=wdelta(z,origin);
  return column(x,z,dx,dz,Math.max(Math.abs(dx),Math.abs(dz)),originalHeight)>>8;
}

function tunnel(u,v,sample) {
  if(v<0||v>52||u<5||u>26) return;
  const axis=19+2*Math.sin(v*.12);
  const r=Math.min(Math.abs(u-axis),u<=axis?Math.abs(v-25):Infinity);
  if(r>4) return;
  const approach=lerp(sample(u,v<25?-1:53),28,ramp(Math.min(v,52-v)/16));
  const floor=Math.round(lerp(sample(4,v),approach,ramp((u-5)/11)));
  return { floor, ceiling:floor+Math.round(5+3*Math.sqrt(1-r*r/16)) };
}

export function frontierHeight(x,z,originalHeight) {
  const height=ground(x,z,originalHeight);
  if (!planet.wild) return height;
  // The bore lowers the surface wherever a thin roof opens into a portal.
  const u=wdelta(x,flowSite.x), v=wdelta(z,flowSite.z);
  const tube=tunnel(u,v,(a,b)=>ground(wrapi(flowSite.x+a),wrapi(flowSite.z+b),originalHeight));
  return tube && height<tube.ceiling+3 ? tube.floor : height;
}

export function expandSurvey(blocks,survey,heights) {
  return finishSteps(expandSurveyRows(blocks,survey,heights));
}

export function* expandSurveyRows(blocks,survey,heights) {
  const area=W*W, oldArea=PLANET_WIDTH**2;
  const map=new Uint8Array(area); // All generated layers fit in 0..H-1.
  const originalHeight=(x,z)=>heights[z*PLANET_WIDTH+x];
  // Fill contiguous layers up to the landing plain, then carve valleys
  // and add ridges. Striding across every deep layer thrashes the cache.
  const plain=31;
  blocks.fill(B.BEDROCK,0,area);
  for(let y=1;y<plain;y++) {
    blocks.fill(B.BASALT,y*area,(y+1)*area);
    yield .03*y/(plain-1);
  }
  const wild=planet.wild && wildRows(districts);
  const veins=reliefRows(6,SEED+704);
  const broad=!planet.wild && reliefRows(64,SEED+701);
  const hills=!planet.wild && reliefRows(24,SEED+702);
  const grit=!planet.wild && reliefRows(8,SEED+703);
  const fillRow=z=>{
    const row=planet.wild ? wild(z) : {broad:broad(z),hills:hills(z),grit:grit(z)};
    const veinRow=veins(z);
    const dz=wdelta(z,origin);
    for(let x=0;x<W;x++) {
      const dx=wdelta(x,origin), index=z*W+x;
      const distance=Math.max(Math.abs(dx),Math.abs(dz));
      if(distance<=inset) {
        const src=originalCoord(dz)*PLANET_WIDTH+originalCoord(dx);
        map[index]=heights[src];
        for(let y=0;y<H;y++) blocks[index+y*area]=survey[src+y*oldArea];
        continue;
      }
      const sample=column(x,z,dx,dz,distance,originalHeight,survey,row);
      const h=map[index]=sample>>8;
      const top=index+h*area;
      let id=sample&255;
      const vein=veinRow[x];
      if((id===B.SAND||id===B.DARKSAND) && vein>.62) id=B.SILICA;
      else if(id===B.BASALT && vein>.76) id=h>41?B.TI_ORE:B.IRON_ORE;
      const base=index+plain*area;
      for(let p=base;p<top;p+=area) blocks[p]=B.BASALT;
      // Keep the original eight-layer base even at a low survey seam.
      for(let p=index+Math.max(8,h+1)*area;p<base;p+=area) blocks[p]=B.AIR;
      blocks[top]=id;
      blocks[top-area]=id===B.ICE?B.ICE:id===B.SAND?B.SAND:id===B.BASALT?B.BASALT:B.REGOLITH;
      if(id===B.ICE) blocks[top-2*area]=blocks[top-3*area]=B.ICE;
      // Buried lenses, not a bright stripe across every exposed basalt cliff.
      else if(vein<-.59 && h>19) blocks[index+14*area]=blocks[index+15*area]=B.ICE;
      if(vein>.48) blocks[top-4*area]=blocks[top-5*area]=B.IRON_ORE;
      if(vein<-.67 && h>17) blocks[index+(12+Math.floor(vein*3))*area]=B.TI_ORE;
    }
  };
  for(let z=0;z<W;z++) {
    fillRow(z);
    yield .03+.97*(z+1)/W;
  }
  landmarks(blocks,map);
  return map;
}

function landmarks(blocks,map) {
  const at=(site,u,v)=>wrapi(site.z+v)*W+wrapi(site.x+u);
  const set=(k,y,id)=>{ blocks[y*W*W+k]=id; };
  const sample=(u,v)=>map[at(flowSite,u,v)];
  // Enter on foot from the west or through either end of the cooled tube.
  for(let v=0;v<=52;v++) for(let u=5;u<=26;u++) {
    const tube=tunnel(u,v,sample);
    if(!tube) continue;
    const {floor,ceiling}=tube;
    const k=at(flowSite,u,v), old=map[k];
    const open=old<ceiling+3;
    for(let y=old+1;y<floor;y++) set(k,y,B.BASALT);
    set(k,floor,B.DARKSAND);
    for(let y=floor+1;y<= (open?old:ceiling);y++) set(k,y,B.AIR);
    if(open) map[k]=floor;
    else if(hash2(u,v,SEED+779)<.08) set(k,ceiling+1,B.CRYSTAL);
  }
}
