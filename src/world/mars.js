// Regional landforms for new campaigns only. Dimensions are compressed to
// fit the walkable torus; these are procedural analogues, not MOLA samples.
// HRSC Candor Chasma: parallel downfaulted troughs, spur gullies and fans.
// HRSC western Hellas: terraced rim surrounding a lower sedimentary plain.
// Mars Global Surveyor northern cap: curved troughs exposing darker layers.
import { W, clamp, lerp, smooth, wdelta } from '../core/constants.js';
import { B } from '../data/blocks.js';
import { wildDistricts } from './trails.js';

const ramp=t=>smooth(clamp(t,0,1));
const sq=t=>t*t;
const {red,shelf,polar,sea,basalt}=Object.fromEntries(wildDistricts.map(s=>[s.id,s]));
const scale=(W-384)/1152;
const arcLength= .485*W, depth=lerp(141,204,scale);
const halfWidth=lerp(12,54,scale);
const radius=lerp(54,311,scale);
const grade=red ? wdelta(red.x,96)/(red.z-209) : 0;

// Crossing a phase wrap changes the angle by a whole number of turns.
export function iceLayers(u,v,warp,rock,chips) {
  const x=u-9, z=v+13;
  const d=Math.sqrt(x*x+z*z);
  const theta=Math.atan2(z,x);
  const swirl=theta*5-d*(.103+.017*Math.cos(theta*2+.24))+.85*warp+.34*rock+.16*chips;
  const fractured=ramp((1.12+warp+.56*rock+.33*chips)/.9);
  const trough=1-fractured*ramp((Math.cos(swirl)-.14-.11*chips)/.84)*ramp((d-8)/44);
  return trough;
}

// Cross-section transitions from dark sediment to talus, steeper scarps
// and a stepped cap. Three linked chasmata cut through several districts.
// Both tips vanish before the half-world branch of wdelta flips.
function trough(dx,dz,warp,tilt,rock,chips) {
  if(Math.abs(dx)>=arcLength || Math.abs(dz+depth)>halfWidth*3.6)return 0;
  const t=dx/arcLength;
  const axis=-depth+halfWidth*(.4*Math.sin(4.7*t)+.21*Math.sin(11*t)+.23*t);
  const fan=(dz-axis)/halfWidth;
  const wid=.63+.19*Math.sin(11*t+.2)+.1*Math.sin(20*t-.75);
  const gorge=fan+.16*warp+.12*rock+.06*chips;
  const branch=ramp((.53-Math.abs(t+.23))/.27);
  const offset=branch*(1.61+.29*Math.cos(6*t));
  const split=ramp((.34-Math.abs(t-.49))/.18);
  const channel=Math.min(Math.abs(gorge)/wid,Math.abs(gorge+offset)/(.27+.19*branch),
    Math.abs(gorge-1.09*split-.24*split*tilt)/(.18+.15*split));
  const gully=ramp((.27-Math.abs(rock+.52*tilt+.19*chips))/.27);
  const wall=channel-(.46*gully+.17*tilt+.12*rock+.05*chips)*ramp(channel);
  const reach=ramp((1-Math.abs(t))/.19);
  const cut=.44*ramp((1.17-wall)/.91)+.42*ramp((1.34-wall)/.4)+.14*ramp((1.52-wall)/.21);
  const rim=ramp((2.28-channel)/.87);
  return reach*rim*(1-2.78*cut);
}

export function marsColumn(x,z,h,soil,base,tilt,warp,rock,chips,dust,nodes=wildDistricts) {
  const dx=wdelta(x,96), dz=wdelta(z,96);
  // Multi-ring basin spans the south-western plateau; channels breach
  // the rim and deposit sediment fans on the lower terraces.
  const a=wdelta(x,shelf.x), b=wdelta(z,shelf.z);
  if(Math.abs(a)<radius*1.46 && Math.abs(b)<radius*1.39){
    const u=(a+.16*b)/radius, v=(b-.09*a)*1.13/radius;
    const radial=Math.sqrt(u*u+v*v);
    const d=radial+.046*warp+.021*rock+.011*chips;
    const zone=ramp((1.35-d)/.34);
    if(zone>0){
      const breach=ramp((.11-Math.abs(u+.35*v-.25+.052*warp+.02*chips))/.11);
      const fan=ramp((.29-Math.abs(u+.35*v-.25+.052*warp))/.23)*ramp(1-Math.abs(d-.69)/.27);
      const troughs=ramp((.18-Math.abs(rock+.32*warp))/.23);
      const bench=5*ramp((d-.53)/.1)+8*ramp((d-.71)/.12)+9*ramp((d-.87)/.11);
      const floor=16+3.4*base+3.3*tilt+1.5*rock+.71*chips;
      const deposit=3*ramp((rock-.2*chips-.13)*4)+2*ramp((tilt+.27*warp-.31)*4);
      const rim=ramp(1-Math.abs(d-.99)/.16);
      const uplift=bench+rim*(7+4*tilt+2.1*chips)-breach*14*ramp((d-.6)/.39);
      const terrain=floor+deposit+uplift+fan*(5-4*troughs)-5*troughs*ramp((d-.43)/.46)+2*warp*rim;
      h=lerp(h,terrain,zone);
      if(zone>.45+.23*chips+.11*dust)soil=fan>.15+.24*chips||base+.38*rock>.53?B.SAND:h>34?B.BASALT:h<20?B.DARKSAND:B.REGOLITH;
    }
  }

  const relief=trough(dx,dz,warp,tilt,rock,chips);
  if(relief!==0){
    const knoll=ramp((tilt+.47*base+.23*rock-.41)*3.65);
    const floor=16+2.2*base+2.2*warp+1.52*rock+chips+knoll*(10+4*warp);
    const wall=43+4*base+4*tilt+3*warp+1.6*chips;
    const strata=.64*Math.sin(h*1.58+.8*tilt);
    h=relief>0 ? lerp(h,wall+strata,relief) : lerp(h,floor,ramp(-relief*.59));
    if(relief>.37+.17*chips)soil=B.BASALT;
    if(relief<-.78+.16*rock)soil=knoll>.62?B.BASALT:rock+.33*chips<-.35?B.SAND:B.DARKSAND;
  }

  // An arroyo broadens into a distributary fan near the red survey.
  // Uneven banks and metre-scale bars leave free choice of travel line.
  const longitudinal=wdelta(z,209);
  const len=red.z-209;
  if(longitudinal>=-48 && longitudinal<len+61 && Math.abs(dx)<W*.43) {
    const sx=wdelta(x,red.x),sz=wdelta(z,red.z);
    const offset=dx-grade*clamp(longitudinal,0,len);
    const bend=3.1*warp+4*base+1.7*tilt;
    const widen=23+8*tilt+8*ramp(longitudinal/len)+3*rock;
    const range=Math.abs(offset+bend);
    const bank=ramp((widen+21-range)/23)*ramp((len+53-longitudinal)/38)*ramp((longitudinal+45)/29);
    const delta=ramp((1.12-Math.sqrt(sq((sx+16)/59)+sq(sz/32))+.09*warp)/.36);
    const wash=Math.max(bank,delta);
    const channel=ramp((1.13-Math.abs(rock+.45*warp))/.78);
    const level=31+1.22*tilt+.84*base+.34*rock+.19*chips-.72*channel;
    h=lerp(h,level,wash);
    if(wash>.62+.31*dust)soil=channel>.7+.14*chips && base+.25*tilt>-.1?B.SAND:chips<-.54?B.DARKSAND:B.REGOLITH;
  }

  // The survey site sits on a spit of land reaching across the old
  // shoreline. Keep its crest above the high-water mark after terraforming.
  const east=wdelta(x,sea.x), north=-wdelta(z,sea.z);
  if(Math.abs(east)<sea.r*.88 && north> -18 && north<sea.r*.94) {
    const t=north/sea.r;
    const crest=east/sea.r-.22*Math.sin(4.21*t)+.026*rock;
    const spit=ramp((.13+.18*t+.041*tilt-Math.abs(crest))/.12)*ramp((north+15)/13)*ramp((.94-t)/.21);
    h=lerp(h,Math.max(h,29+1.2*warp+.66*chips),spit);
    if(spit>.52)soil=B.SAND;
  }

  // Protect traverse nodes from a chance deep crater at maximum water.
  // Use a soft local slope, not an engineered flat pad or a pre-cut road.
  for(const site of nodes) {
    if(!site.name)continue;
    const u=wdelta(x,site.x), v=wdelta(z,site.z);
    if(Math.abs(u)>13||Math.abs(v)>13)continue;
    const d=Math.sqrt(u*u+v*v);
    const t=ramp((12+.91*chips-d)/8);
    const top=site===basalt ? 38 : 31;
    h=lerp(h,top+.62*tilt+.42*rock+.23*chips+.1*dust,t);
    if(site===polar && d<3)soil=B.ICE;
  }
  return (Math.round(clamp(h,10,57))<<8)|soil;
}
