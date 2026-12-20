// Keep the loose hull parts and their collision samples on the same support.
// Props are appended to each terrain buffer. Sample only the original ground
// prefix, otherwise a tilted plate can end up resting on its own top face.
import { Vector3 } from 'three';
import { CS, NC, wrapi } from '../core/constants.js';
import { ContactGrid } from '../game/contact-grid.js';
import { surfaceY } from '../render/scatter.js';
import { TERRAIN } from './smooth.js';

export function bindSalvage(c,props,groundCount) {
  const attr=c.meshes.terrain?.geometry.attributes.position;
  c.groundView=attr&&groundCount ? {attributes:{position:{array:attr.array.subarray(0,3*groundCount)}}} : null;
  c.salvage=null;
  if(!props.scrap.length)return;
  const cells=new Map(), a=new Vector3(), b=new Vector3(), d=new Vector3();
  // Parts are emitted bottom-to-top within each column. Keep the separate
  // undersides of the bent plate and pipe even though they are mined together.
  for(const {x,y,z,key,start,end} of props.scrap){
    if(!cells.has(key))cells.set(key,{x,y,z,grid:props.contacts.get(key).grid,parts:[]});
    const cell=cells.get(key);
    const grid=new ContactGrid(1,1,cell.grid.rate);
    const offset=new Vector3(x-c.cx*CS+.5,y,z-c.cz*CS+.5);
    const read=(v,i)=>v.fromArray(attr.array,(groundCount+i)*3).sub(offset);
    for(let i=start;i<end;i+=3)grid.triangle(read(a,i),read(b,i+1),read(d,i+2));
    cell.parts.push({grid,start:start+groundCount,end:end+groundCount,shift:0});
  }
  c.salvage={cells,sources:[]};
}

// Reuse the terrain triangle bins; deformation changes only vertex Y. Check
// adjacent chunks as the smoothed surface extends past a chunk's last column.
function groundSources(renderer,c,scatter){
  const state=c.salvage, entries=state.sources;
  let changed=false,i=0;
  for(let z=c.cz-1;z<=c.cz+1;z++)for(let x=c.cx-1;x<=c.cx+1;x++){
    const ox=x*CS,oz=z*CS;
    const other=renderer.chunks[wrapi(oz)/CS*NC+wrapi(ox)/CS];
    const view=other.groundView;
    const position=other.meshes.terrain?.geometry.attributes.position;
    const last=entries[i];
    if(!last||last.position!==position||last.version!==position?.version){
      changed=true;
      entries[i]={position,version:position?.version,chunk:view&&scatter.surfaceChunk(view,ox,oz)};
    }
    i++;
  }
  return changed?entries.map(e=>e.chunk).filter(Boolean):null;
}

function support(cell,part,below,ground,natural){
  const {x,y,z}=cell, {grid}=part;
  let shift=-Infinity;
  for(let i=0;i<grid.low.length;i++){
    if(!Number.isFinite(grid.low[i]))continue;
    let surface=0;
    if(below)surface=below.high[i]-1;
    else if(natural){
      const px=x+.5+((i%grid.w)+.5-grid.w/2)/grid.rate;
      const pz=z+.5+(Math.floor(i/grid.w)+.5-grid.d/2)/grid.rate;
      // A steep bank can rise by more than the usual 92 cm across a
      // voxel. A second ray catches its uphill edge without pulling a
      // piece through the ceiling of a cave.
      surface=surfaceY(ground,px,pz,y)-y;
      if(!Number.isFinite(surface))surface=surfaceY(ground,px,pz,y+.73)-y;
    }
    shift=Math.max(shift,surface-grid.low[i]);
  }
  // A centimetre of overlap avoids a light leak where two curved faces meet.
  return Number.isFinite(shift)?shift-.01:0;
}

export function seatSalvage(renderer,c,scatter){
  if(!c.salvage||!scatter)return;
  const ground=groundSources(renderer,c,scatter);
  if(!ground)return;
  const attr=c.meshes.terrain.geometry.attributes.position;
  const {world}=renderer;
  let moved=false;
  for(const cell of c.salvage.cells.values()){
    const {x,y,z,grid}=cell;
    // Legacy saves may have a lamp in the gap under an original part.
    // Its prism has a narrower footprint and a different top at each ray.
    const below=c.contacts.get(world.idx(x,y-1,z))?.grid;
    const natural=TERRAIN[world.get(x,y-1,z)];
    grid.clear();
    for(const part of cell.parts){
      const shift=support(cell,part,below,ground,natural);
      const delta=shift-part.shift;
      if(Math.abs(delta)>1e-5){
        for(let i=part.start*3+1;i<part.end*3;i+=3)attr.array[i]+=delta;
        part.shift=shift;
        moved=true;
      }
      const src=part.grid;
      for(let i=0;i<src.low.length;i++){
        grid.low[i]=Math.min(grid.low[i],src.low[i]+part.shift);
        grid.high[i]=Math.max(grid.high[i],src.high[i]+part.shift);
      }
      grid.bottom=Math.min(grid.bottom,src.bottom+part.shift);
      grid.top=Math.max(grid.top,src.top+part.shift);
    }
  }
  if(moved){
    attr.needsUpdate=true;
    // Entry four is this chunk; our own Y adjustment is already accounted for.
    c.salvage.sources[4].version=attr.version;
  }
}
