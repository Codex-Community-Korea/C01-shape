import { carveSkyline } from './chapter-vista.js';
// A picker-only epilogue. Keep this outside the five campaign objectives and
// the save validator. Normal world edits, building contacts and power apply.
import { G, flag } from '../core/state.js';
import { B } from '../data/blocks.js';
import { SHIP_FUEL, SHIP_PARTS } from '../data/content.js';
import { growTree } from '../world/trees.js';

export const blueMars = {
  key:'blue_mars', name:'푸른 화성', mood:'city',
  steps:[{wp:q=>q.padWp(), get text() {
    const engine=G.quests?.climate;
    if(G.input?.touchMode) return engine?.paving
      ? '포장 중 '+engine.meters+' m · 더보기에서 도로 포장 끄기'
      : '일시정지 → 지구 귀환 · 더보기에서 기후 코어와 포장';
    return engine?.paving ? '포장 중 '+engine.meters+' m · 마침표(.)로 끄기 · Enter 기후 코어'
      : 'K 지구 귀환 · Enter 기후 코어 · 마침표(.) 포장 · R 보드';
  }}],
};

// The crater is a reservoir. A sloped beach leads to the lake from both
// neighbourhoods. Keep the old rover parking area south of the waterfront.
const facilities = [
  ['launchpad',95,54], ['pad',96,69], ['comms',106,58],
  ['house',106,73], ['house',136,72], ['house',107,84], ['house',135,84],
  ['hab',116,92], ['lab',127,93], ['factory',136,94],
  ['greenhouse',108,61], ['greenhouse',136,61], ['greenhouse',145,79],
  ['medbay',145,69], ['shield',102,81], ['seeder',132,92],
  ['reactor',145,55], ['reactor',151,55], ['reactor',151,62],
  ['solar',145,62], ['solar',145,92], ['solar',150,92], ['battery',144,96],
  ['refinery',150,70], ['atmos',150,77], ['heater',151,85],
  ['oxygen',101,88], ['extractor',95,87], ['turret',96,81], ['turret',144,88],
  ['flag',115,86], ['flag',133,86], ['lamp',119,85], ['lamp',129,85],
];

export function dockHeight(x,z) {
  if(x<121 || x>127 || z<79 || z>92) return null;
  return z<=80 ? 25 : z<=81 ? 26 : 27;
}

export function landscapeLake(world,buildings) {
  const put=(x,y,z,id)=>world.setRaw(x,y,z,id);
  for(let z=41;z<=105;z++) for(let x=89;x<=159;x++) {
    const old=world.groundY(x,z);
    const d=Math.hypot(x-124,z-72);
    const edge=Math.min(1,(x-89)/5,(159-x)/5,(z-41)/5,(105-z)/5);
    const target=Math.min(27,Math.max(20,Math.floor(20+1.75*(d-6))));
    const y=Math.round(old+(target-old)*edge);
    for(let k=old;k>y;k--) put(x,k,z,B.AIR);
    for(let k=old+1;k<y;k++) put(x,k,z,B.REGOLITH);
    // A level loop hugs the shoreline. Two sweeping approaches run from
    // the residential domes to the pier, clear of the central water.
    const side=Math.abs(x-124);
    const loop=d>=10 && d<12.45;
    const avenue=side<=21 && Math.abs(z-(85.5+3*Math.cos(side*.22)))<=1.4;
    const link=side>=8 && side<=11 && z>=78 && z<=83;
    const walk=loop || avenue || link;
    put(x,y,z,y<26 ? B.SAND : walk ? B.PANEL : B.GRASS);
  }
  carveSkyline(world,6);
  // Keep the promenade level through the farm, with two low steps at the water.
  for(let z=79;z<=92;z++) for(let x=121;x<=127;x++) {
    const y=dockHeight(x,z);
    const rim=x===121||x===127;
    const ground=world.groundY(x,z);
    for(let k=ground+1;k<y;k++) if(z>=84 || (rim && z%3===0)) put(x,k,z,B.LOG);
    put(x,y,z,rim && z%3===0 ? B.LAMP : rim ? B.LOG : B.BRICK);
    if(rim && z>83 && z<91) {
      put(x,y+1,z,B.GRASS);
      put(x,y+2,z,z%2 ? B.FLOWER : B.ROSE);
    }
  }
  for(let x=97;x<=151;x+=3) for(let z=58;z<=98;z+=3) {
    if(world.get(x,27,z)!==B.GRASS) continue;
    if(facilities.some(([type,bx,bz])=>{
      const [w,d]=buildings.dims(type,0);
      return x>=bx-1 && x<=bx+w && z>=bz-1 && z<=bz+d;
    })) continue;
    if(Math.abs(x-124)<=4 && z>=80) continue;
    if((x+z)%4<=1) growTree(world,x,28,z,x%2 ? B.LEAVES : B.LEAVES2);
    else put(x,28,z,x%2 ? B.FLOWER : B.ROSE);
  }
}

export function settleBlueMars() {
  const {buildings,world,inv,terraform,entities}=G;
  for(const key of ['blue_mars','ch1','ch2','ch3','ch4','ch5','tut_done','thrusters','jetpack','jet2','drill2','drill3',
    'o2tank','breathable','tf_ui','lab','earth_contact','flare_done','siege_done','crystal_seen','ti_seen','blaster']) flag(key);
  inv.onUpgrade('blaster');
  for(const [key,n] of Object.entries({brick:180,glass:128,panel:96,lamp:48,log:80,regolith:64,clamp:24,
    iron:120,circuit:80,crystal:48,alloy:42,water:120,food:120,fuel:80,cell:36,scrap:50})) inv.add(key,n,{silent:true});
  terraform.set(100,100,100,100);
  const wreck=buildings.get('wreck');
  if(wreck) buildings.remove(wreck);
  landscapeLake(world,buildings);
  for(const part of SHIP_PARTS) buildings.ship[part.id]=true;
  buildings.ship.fuel=SHIP_FUEL;
  // greenAll rebuilds all lighting synchronously before anyone enters the city.
  for(const [type,x,z] of facilities) buildings.place(type,x,z,0,{y:28,instant:true,silent:true,deferLight:true});
  buildings.power.stored=buildings.get('battery').def.store;
  terraform.greenAll(124,72);
  entities.populateBase(16,buildings.get('hab'));
  G.dayTime=.14;
}
