import { G } from '../core/state.js';
import { W, HALF, REACH, wrapi, wdist, wdelta } from '../core/constants.js';
import { EYE_HEIGHT } from './immersion.js';
import { traceStructure } from './contact-grid.js';
import { isLeaf } from '../world/trees.js';
import { B } from '../data/blocks.js';

const ores = {regolith:B.REGOLITH,sand:B.SAND,scrap:B.SCRAP, iron_ore:B.IRON_ORE, silica:B.SILICA, ice:B.ICE,
  crystal:B.CRYSTAL, iridium:B.METEORITE, ti_ore:B.TI_ORE};

// Prefer exposed blocks. Keep the pin on the actual remaining block, even
// across the map seam or when the player excavates an entire deposit.
function locate(key) {
  const world=G.world, p=G.player.p;
  const cx=Math.floor(p.x), cz=Math.floor(p.z);
  let score=Infinity, best=null, order=Infinity;
  function column(dx,dz){
    const x=wrapi(cx+dx), z=wrapi(cz+dz);
    const dist=wdist(p.x,p.z,x+.5,z+.5);
    if(dist>score) return;
    const top=world.groundY(x,z);
    // A short dig in the local ice lens beats a round trip down the crater.
    const localIce=key==='ice' && dist<=14 && Math.abs(top+1-p.y)<=3;
    for(let y=top;y>=1;y--){
      const depth=top-y;
      const weight=dist+(localIce && depth<=3 ? 4 : 24)*depth;
      // Resolve exact ties in the original row-major order, even at a seam.
      if(weight>score || (weight===score && z*W+x>=order)) break;
      const id=world.get(x,y,z);
      if(id===B.BARRIER)break;
      if(id===ores[key]){
        score=weight;
        order=z*W+x;
        best={x:x+.5,z:z+.5,y:y+1,depth:top-y};
        break;
      }
    }
  }
  // A ring r cannot contain a cell centre closer than r - .5 metres.
  // Opposite edges coincide on the last ring of our even-width planets.
  column(0,0);
  for(let r=1;r<=HALF && r-.5<=score;r++){
    for(let i=-r;i<=(r===HALF?r-1:r);i++){
      column(i,-r);
      if(r<HALF)column(i,r);
    }
    for(let i=1-r;i<r;i++){
      column(-r,i);
      if(r<HALF)column(r,i);
    }
  }
  return best;
}

// The highest solid voxel may be a cave roof. Look from the suit instead.
// A visible floor or wall deposit needs no cover removed, even underground.
const opaque=id=>id!==B.AIR && !isLeaf(id);
export function withinDrillReach(x,y,z) {
  const world=G.world, p=G.player.p;
  const eye={x:p.x,y:p.y+EYE_HEIGHT,z:p.z};
  const dx=wdelta(x,eye.x),dy=y-eye.y,dz=wdelta(z,eye.z);
  const d=Math.hypot(dx,dy,dz);
  if(!world.raycast || !d || d>REACH+.6)return false;
  const pitch=Math.atan2(dy,Math.hypot(dx,dz));
  if(pitch < -1.35 || pitch > 1.25)return false;
  const dir={x:dx/d,y:dy/d,z:dz/d};
  const hit=world.raycast(eye.x,eye.y,eye.z,dir.x,dir.y,dir.z,d,opaque);
  return !!hit && wrapi(hit.x)===Math.floor(x) && hit.y===Math.floor(y) && wrapi(hit.z)===Math.floor(z) &&
    (!world.contacts?.size || !traceStructure(world,eye,dir,hit.dist));
}

function exposed(key) {
  const p=G.player.p, radius=Math.ceil(REACH+.6);
  const px=Math.floor(p.x), py=Math.floor(p.y+EYE_HEIGHT), pz=Math.floor(p.z);
  let best, limit=REACH+.6;
  for(let z=pz-radius;z<=pz+radius;z++)for(let x=px-radius;x<=px+radius;x++){
    const horizontal=Math.hypot(x+.5-p.x,z+.5-p.z);
    if(horizontal>limit)continue;
    for(let y=py-radius;y<=py+radius;y++){
      if(G.world.get(x,y,z)!==ores[key])continue;
      const distance=Math.hypot(horizontal,y+.5-p.y-EYE_HEIGHT);
      if(distance>limit || !withinDrillReach(wrapi(x)+.5,y+.5,wrapi(z)+.5))continue;
      limit=distance;
      best={x:wrapi(x)+.5,z:wrapi(z)+.5,y:y+1,depth:0,key};
    }
  }
  return best;
}

// Refresh the local search only when moving to a new cell or mining.
// The fallback search still runs once per pin, never once per HUD frame.
const checked=new WeakMap();
export function findDeposit(key,previous) {
  if(!ores[key])return null;
  const world=G.world,p=G.player.p;
  const local=(key==='crystal'||key==='ice') && Number.isFinite(p.y) && world.raycast;
  let pin=null;
  if(previous?.key===key){
    if(previous.empty && previous.mined===G.stats.mined && G.t<previous.retry)return previous;
    const x=Math.floor(previous.x),z=Math.floor(previous.z);
    if(!previous.empty && world.get(x,previous.y-1,z)===ores[key]){
      const depth=world.groundY(x,z)-previous.y+1;
      if(!local || !depth)return depth===previous.depth?previous:{...previous,depth};
      const last=checked.get(previous);
      if(last && last.x===Math.floor(p.x) && last.y===Math.floor(p.y) && last.z===Math.floor(p.z) &&
         last.mined===G.stats.mined && last.cover===depth)return previous;
      if(previous.depth===0 && withinDrillReach(previous.x,previous.y-.5,previous.z))pin=previous;
      else pin=depth===previous.depth?previous:{...previous,depth};
    }
  }
  if(local && pin?.depth!==0)pin=exposed(key)||pin;
  if(!pin){
    const pos=locate(key);
    if(!pos)return {key,empty:true,mined:G.stats.mined,retry:G.t+5};
    pin={...pos,key};
  }
  if(local)checked.set(pin,{x:Math.floor(p.x),y:Math.floor(p.y),z:Math.floor(p.z),mined:G.stats.mined,
    cover:world.groundY(Math.floor(pin.x),Math.floor(pin.z))-pin.y+1});
  return pin;
}

// Use the same sight line in the last frame of the exit and the first
// playable frame, including the shoulder camera's horizontal offset.
export function scrapView(p,pin) {
  // A failed lookup keeps the key for retries but has no sight line.
  if(!pin?.key||pin.empty||![p?.x,p?.y,p?.z,pin.x,pin.y,pin.z].every(Number.isFinite))return null;
  const dx=wdelta(pin.x,p.x),dz=wdelta(pin.z,p.z);
  const distance=Math.hypot(dx,dz);
  return {yaw:Math.atan2(-dx,-dz)+Math.asin(.62/Math.max(1,distance)),
    pitch:Math.atan2(pin.y-.5-p.y-1.84,distance)};
}
