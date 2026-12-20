// QA checkpoints build on the surveyed terrace northeast of the wreck. Keep
// the cockpit, service side, scrap trail and rover road to the south open.
import { G } from '../core/state.js';
import { B } from '../data/blocks.js';
import { prepareTerra, terraPlans } from '../campaign/terra-links.mjs';

const phases = [
  [
    ['hab', 112, 94, 1], ['solar', 117, 88], ['battery', 109, 94], ['lamp', 109, 99],
  ],
  [
    ['solar', 94, 81], ['factory', 107, 74], ['extractor', 108, 82],
    ['refinery', 112, 81], ['reactor', 109, 87],
  ],
  [
    // A campaign launchpad removes the grounded hull. Rally needs that
    // hull, so use the lit landing pad and a separate clearance antenna.
    ['pad', 98, 76], ['comms', 94, 77], ['flag', 110, 101],
    ['house', 122, 96, 1], ['greenhouse', 121, 88, 1],
    ['atmos', 105, 68], ['heater', 117, 83], ['lamp', 105, 85], ['seeder', 122, 85],
  ],
];
// Use one approach for all built camps. From the service hatch the
// diagonal clears the scrap pile and passes between reactor and battery.
const approach = { x: 111, z: 92 };
const crew = [[107.5, 86.5], [109.5, 86.5], [111.5, 96.5], [125.5, 94.5]];

// Existing moss keeps the seeder from planting across an airlock or a
// buried utility line. It yields the same regolith when drilled.
function seedWalks(world) {
  const walks = [
    [106, 96, 6, 3], [104, 84, 2, 13], // airlocks to the landing apron
    [110, 91, 2, 5], [116, 91, 2, 3], // battery, reactor and array
    [111, 82, 1, 3], [119, 90, 2, 10], // water line and garden walk
  ];
  for (const [x0, z0, w, d] of walks) {
    for (let z = z0; z < z0 + d; z++) for (let x = x0; x < x0 + w; x++) {
      const y = world.groundY(x, z);
      if (world.get(x, y, z) === B.REGOLITH && world.get(x, y + 1, z) === B.AIR)
        world.setRaw(x, y, z, B.GRASS);
    }
  }
}

// The same work bay grows on the flat terrace. Keep the two-block aisle
// clear from the service hatch through both doors to the industrial yard.
function buildWorkshop(world,level){
  if (!world.setRaw) return;
  const place=(x,y,z,id)=>{
    const old=world.get(x,y,z);
    if(old===B.AIR || (y===31 && old===B.REGOLITH))world.setRaw(x,y,z,id);
  };
  for(let z=86;z<=91;z++)for(let x=102;x<=107;x++){
    const side=x===102||x===107, end=z===86||z===91;
    const aisle=x===104||x===105;
    if(level>=2||side||end)place(x,31,z,aisle?B.PANEL:B.BRICK);
    if((side||end)&&!aisle){
      const post=side&&(end||z===88);
      place(x,32,z,B.BRICK);
      if(level>=2){
        for(const y of [33,34])place(x,y,z,post?B.LOG:B.GLASS);
      }
    }
    // A partly covered bench first, then a glazed roof above the aisle.
    if(level>=2&&(z<=88||end||level===3))
      place(x,35,z,aisle&&!end?B.GLASS:B.PANEL);
  }
  for(const z of [87,88,89])place(103,32,z,B.PANEL);
  place(103,33,87,B.LAMP);
  if(level>=2){
    for(const z of [89,90])place(106,32,z,B.LOG);
    for(const x of [103,106])place(x,35,92,B.PANEL);
    place(103,34,92,B.LAMP);
    for(let z=92;z<=98;z++){
      for(const x of [104,105])place(x,31,z,z%3===0?B.PANEL:B.BRICK);
    }
    for(let x=106;x<=111;x++)place(x,31,97,B.BRICK);
  }
  if(level===3){
    for(let x=102;x<=106;x++)place(x,35,92,B.PANEL);
    for(let z=90;z<=92;z++)place(100,32,z,B.PANEL);
    place(100,33,90,B.CRYSTAL_LAMP);
    place(99,32,92,B.LOG);
    place(99,33,92,B.LOG);
  }
  world.relightArea(99,86,111,98);
}

export function installSettlement(stageId, rehearsal = 0) {
  const level = ['egress', 'repair', 'upgrade', 'escape'].indexOf(stageId);
  const buildings = [], center = level > 0 ? approach : { x: 96.5, z: 96.5 };
  if (!G.testMode || level < 1) return { buildings, center, residents: 0 };

  const base = G.buildings;
  const plans = phases.slice(0, level);
  if (rehearsal) plans.push(terraPlans(rehearsal, phases[2]));
  for (const phase of plans) {
    for (const [type, x, z, rot = 0] of phase) {
      let b = base.list.find(item => item.type === type && item.x0 === x && item.z0 === z);
      if (!b) {
        // Check the real footprint and terrain. The checkpoint supplies
        // already-built equipment independently of the pilot's inventory.
        const site = base.check(type, x, z, rot);
        if (!site.ok && !site.missing) throw Error(`Settlement ${type} at ${x},${z}: ${site.reason}`);
        b = base.place(type, x, z, rot, { y: site.y, instant: true, silent: true });
      }
      buildings.push(b);
    }
  }

  buildWorkshop(G.world, level);

  // The factory requires two living operators. The extractor supplies
  // the refinery with water before its first six-second production cycle.
  let residents = rehearsal >= 4 ? 4 : (level - 1) * 2;
  for (let i = G.entities.colonists.length; i < residents; i++) G.entities.spawnColonist(...crew[i]);
  if (rehearsal) {
    prepareTerra(rehearsal);
    residents = G.entities.colonists.length;
  }
  if (level === 3 || rehearsal >= 3) {
    // Start with an established field. Use the same growth pass as the
    // seeder and keep its ordinary production and further spread running.
    const bio = rehearsal ? G.terraform.s.bio : 62;
    if (!rehearsal) G.terraform.set(66, 54, 40, bio);
    const bed = buildings.find(b => b.type === 'seeder');
    if (G.terraform.patch) {
      seedWalks(G.world);
      G.terraform.patch(bed.cx, bed.cz, 26, .67, bio);
    }
  }
  base.power.stored = buildings.reduce((sum, b) => sum + (b.def.store || 0), 0);
  base.update(0);
  const { x, z } = G.player.p;
  G.chunks.flush(x, z, G.world.dirty.size);
  G.chunks.place(x, z);
  G.chunks.seatScrap(G.scatter);
  return { buildings, center, residents, power: base.power };
}
