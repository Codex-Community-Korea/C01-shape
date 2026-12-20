// A picker-only epilogue. Keep this outside the five campaign objectives and
// the save validator. Normal world edits, building contacts and power apply.
import { G, flag } from '../core/state.js';
import { B } from '../data/blocks.js';
import { SHIP_FUEL, SHIP_PARTS } from '../data/content.js';
import { growTree } from '../world/trees.js';

export const blueMars = {
  key:'blue_mars', name:'푸른 화성', mood:'city',
  steps:[{get text() {
    const engine=G.quests?.climate;
    if(G.input?.touchMode) return engine?.paving
      ? '포장 중 '+engine.meters+' m · 더보기에서 도로 포장 끄기'
      : '더보기에서 기후 코어 가동 · 도로 포장 · 수상 보드';
    return engine?.paving ? '포장 중 '+engine.meters+' m · 마침표(.)로 끄기 · Enter 기후 코어'
      : 'Enter 기후 코어 · 마침표(.) 도로 포장 · R 수상 보드';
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
  return Math.max(25,Math.min(30,Math.floor((z-79)/2)+25,119-z));
}

export function landscapeLake(world,buildings) {
  const put=(x,y,z,id)=>world.setRaw(x,y,z,id);
  for(let z=41;z<=105;z++) for(let x=89;x<=159;x++) {
    const old=world.groundY(x,z);
    const d=Math.hypot(x-124,z-72);
    const edge=Math.min(1,(x-89)/5,(159-x)/5,(z-41)/5,(105-z)/5);
    const target=Math.min(27,Math.max(20,Math.floor(d+14)));
    const y=Math.round(old+(target-old)*edge);
    for(let k=old;k>y;k--) put(x,k,z,B.AIR);
    for(let k=old+1;k<y;k++) put(x,k,z,B.REGOLITH);
    const walk=(x>=123 && x<=125) || z===81 || z===82 || (z>=88 && z<=89);
    put(x,y,z,y<26 ? B.SAND : walk ? (x%5===0 && z%4===1 ? B.CRYSTAL_LAMP : B.BRICK) : B.GRASS);
  }
  // Elevated lakeside promenade, descending to a floating dock.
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
  // Two stepped glass arcades frame the rocket. Their upper decks connect
  // above an open path, leaving room to fly or walk underneath.
  for(const [x0,levels] of [[111,3],[118,5],[126,4],[133,3]]) {
    for(let i=0;i<6;i++) for(let j=0;j<6;j++) {
      const x=x0+i,z=49+j,corner=(i===0||i===5)&&(j===0||j===5);
      for(let f=0;f<levels;f++) {
        const y=28+4*f;
        if((i===0||j===0||i===5||j===5) && !(f===0 && j===5 && (i===2||i===3))) {
          put(x,y,z,B.PANEL);
          put(x,y+1,z,corner ? B.BRICK : B.GLASS);
          put(x,y+2,z,corner ? B.CRYSTAL_LAMP : B.GLASS);
        }
        if(i!==1||j!==1) put(x,y+3,z,i===3&&j===3 ? B.LAMP : B.PANEL);
      }
      if(i>=2&&i<=4&&j>=2&&j<=4) {
        put(x,28+levels*4,z,B.GRASS);
        put(x,29+levels*4,z,B.FLOWER);
      }
    }
  }
  for(let x=111;x<=138;x++) {
    for(let z=55;z<=56;z++) put(x,35,z,B.PANEL);
    put(x,36,56,x%5===0 ? B.LAMP : B.GLASS);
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
  G.dayTime=.485;
}
