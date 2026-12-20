import { G } from '../core/state.js';
import { wrapf, wdelta, wdist2 } from '../core/constants.js';
import { B } from '../data/blocks.js';
import { FRONTIER } from '../world/frontier.js';
import { SITES } from '../world/worldgen.js';
import { collides } from './physics.js';
import { groundContact } from './ground-contact.js';

// Offsets are in metres from the actual survey marker on the selected planet.
// Stay clear of the drill pad, on the side of the pass facing the formation.
const ranges = {
  polar:   ['frost', -2,  1],
  sea:     ['tide',  -7,  3],
  volcano: ['coal',   8, -7],
  basalt:  ['horn',  -6,  4],
  lava:    ['whisker', 17, 25],
  red:     ['red',    6,  5],
  storm:   ['sand',   7, -5],
};

function site(id, key, region, origin, dx, dz) {
  return {id, key, region, x:wrapf(origin.x + dx + .5), z:wrapf(origin.z + dz + .5)};
}

function landmarks() {
  const landing = site('crash', 'red', '불시착 평원', SITES.crash, -4, 7);
  if (FRONTIER.length) return [landing, ...FRONTIER.map(place => {
    const [key, dx, dz] = ranges[place.id];
    return site(place.id, key, place.name, place, dx, dz);
  })];

  // The 192 m and 288 m saves predate the frontier. Follow the old landmarks.
  return [
    landing,
    site('polar', 'frost', '북극 오로라', SITES.probe, -12, 7),
    site('sea', 'tide', '분화구 호숫가', SITES.crater, 3, 11),
    site('volcano', 'coal', '철의 분화구', SITES.crater, -10, -6),
    site('basalt', 'horn', '부유 대지', SITES.mesa, -3, 3),
    site('lava', 'whisker', '결정 동굴 입구', SITES.cave, -15, 0),
    site('storm', 'sand', '바람 사구', SITES.dunes, 4, -3),
  ];
}

// The southbound landing apron, the wreck hatch and the rover must stay clear.
// Keep two young animals visible on the northeast approach to the repair camp.
const crash = [[0,0], [11,-1], [10,-8], [-2,5], [-11,-1], [-11,5], [21,-3], [25,1], [24,-8]];
// The western arm meets the main tunnel at (17,25). Follow its bends rather
// than offsetting a herd across the rock above the side passages.
const tube = [[0,0], [4,-3], [-5,0], [4,-8], [1,5], [3,-13], [0,13], [1,18], [2,23]];
const flow = FRONTIER.find(f => f.id === 'lava');
const group = [[0,0], [5,-2], [-3,5], [3,6], [-6,-2], [-1,-6]];
const outliers = [[0,0], [4,4], [-5,2]];
const approach = {
  polar:[28,18], sea:[12,-28], volcano:[-22,20],
  basalt:[34,7], red:[12,-32], storm:[-20,-30],
};
const local = {
  lava:[[0,0], [-4,-4], [-4,3], [-9,1]],
  basalt:[[0,0], [6,0], [1,-6], [6,-6]],
};
const scales = [1, .86, .74, .94, .79, .88, .96, .72, .83];

function offset(id, index) {
  if (id === 'crash') return crash[index];
  if (!FRONTIER.length) return (local[id] || group)[index];
  if (id === 'lava') return tube[index];
  if (index < group.length) return group[index];
  const [x, z] = approach[id], [dx, dz] = outliers[index - group.length];
  return [x + dx, z + dz];
}

export function wildlifeSites() {
  const homes = landmarks(), animals = [];
  // Spawn in layers so every original leader gets first choice of its ground.
  for (let i = 0; i < (FRONTIER.length ? 9 : 4); i++) {
    for (const home of homes) {
      const [dx, dz] = offset(home.id, i);
      animals.push({...home, uid:home.id + '-' + i, lead:i === 0, scale:scales[i],
        x:wrapf(home.x + dx), z:wrapf(home.z + dz)});
    }
  }
  const ridge = homes.find(home => home.id === 'basalt');
  // 2.90 m from feet to crown at unit scale, before the shared fauna scale.
  animals.push({...ridge, key:'titan', uid:'basalt-titan', lead:true, scale:8 / (2.9 * .82),
    x:wrapf(ridge.x - 14), z:wrapf(ridge.z + 9)});
  return animals;
}

const natural = new Set([B.REGOLITH, B.SAND, B.DARKSAND, B.BASALT, B.GRASS,
  B.ICE, B.IRON_ORE, B.TI_ORE, B.SILICA, B.CRYSTAL]);

// The six legs can straddle a one-block step. A flat eight-metre cylinder
// would reject almost every basalt terrace, so check the feet separately
// from the chest and crown. Never bridge a ravine or bury the uphill flank.
const stance = [[3,0],[-3,0],[0,3],[0,-3],[2,2],[-2,2],[2,-2],[-2,-2]];
function titanFloor(world, x, z, floor) {
  let sum = 0;
  for (const [dx,dz] of stance) {
    const a = Math.floor(x + dx), b = Math.floor(z + dz);
    const top = world.groundY(a,b);
    if (Math.abs(top - floor) > 1 || top + 1 <= G.water.level ||
        !natural.has(world.get(a,top,b))) return null;
    sum += top - floor;
  }
  const y = floor + 1;
  if (collides(world,x,y + 1,z,3.45,7.4)) return null;
  const surface = groundContact(world,x,y + .6,z) ?? y;
  return surface + (y + sum / stance.length - surface) * .55;
}

function footing(site, x, z, occupied) {
  const world = G.world;
  const ix = Math.floor(x), iz = Math.floor(z);
  let floor;
  if (site.id === 'lava' && flow) {
    // Use the same bore as world/frontier.js, including its rising portals.
    // A broad relocation search must not escape onto a nearby exposed bank.
    const u = wdelta(ix, flow.x), v = wdelta(iz, flow.z);
    const axis = 19 + 2 * Math.sin(v * .12);
    if (v < 0 || v > 52 || u < 5 || (Math.abs(u - axis) > 3 && (u > axis || Math.abs(v - 25) > 3))) return null;
    floor = 33;
    while (floor >= 25 && !world.solidAt(ix, floor, iz)) --floor;
    if (floor < 25 || floor === 33) return null;
  } else {
    floor = world.groundY(ix, iz);
  }
  const y = floor + 1;
  if (!natural.has(world.get(ix, floor, iz)) || y <= G.water.level) return null;
  // The same X/Z may be occupied on the roof and inside the lava tunnel.
  const titan = site.key === 'titan';
  const gap = titan ? 5 : site.key === 'horn' ? 3.15 : 2.7;
  for (const other of occupied) {
    if (other && Math.abs(other.y - y) < 2.5 && wdist2(x, z, other.x, other.z) < gap * gap) return null;
  }
  const clearance = titan ? 5 * 5 : 4;
  if (G.routeAtlas?.survey?.posts.some(p => wdist2(x, z, p.x, p.z) < clearance) ||
      G.expedition?.relays?.some(p => wdist2(x, z, p.x, p.z) < clearance)) return null;
  if (titan) {
    const rover = G.expedition?.p;
    if (rover && occupied.length && wdist2(x,z,rover.x,rover.z) < 6 * 6) return null;
    const surface = titanFloor(world,x,z,floor);
    return surface != null && surface > G.water.level + .15 ? {x,y:surface,z} : null;
  }
  // All four feet need support. Exclude construction, overhangs and cliff
  // edges before asking the renderer for the triangle under the animal.
  const reach = site.key === 'horn' ? .84 : .65;
  for (const dx of [-reach, reach]) for (const dz of [-reach, reach]) {
    const a = Math.floor(x + dx), b = Math.floor(z + dz);
    if (!natural.has(world.get(a, floor, b)) && !natural.has(world.get(a, floor - 1, b))) return null;
  }
  if (collides(world, x, y, z, reach + .2, 2.25)) return null;
  const surface = groundContact(world, x, y + .6, z) ?? y;
  return surface > G.water.level + .15 ? {x, y:surface, z} : null;
}

// Search outward only on initial placement or when flooding or construction
// dislodges an animal. Patrol steps use radius zero and never jump to a ring.
const bearings = Array.from({length:12}, (_, i) => [Math.cos(i*Math.PI/6), Math.sin(i*Math.PI/6)]);
const ridgeBearings = Array.from({length:32}, (_, i) => [Math.cos(i*Math.PI/16), Math.sin(i*Math.PI/16)]);
export function findFooting(site, x = site.x, z = site.z, radius = 10, occupied = []) {
  const here = footing(site, wrapf(x), wrapf(z), occupied);
  if (here || radius <= 0) return here;
  const titan = site.key === 'titan';
  const rings = Math.min(titan ? 18 : 8, Math.ceil(radius));
  for (let i = 1; i <= rings; ++i) {
    const distance = radius * i / rings;
    for (const [dx, dz] of titan ? ridgeBearings : bearings) {
      const spot = footing(site, wrapf(x + dx * distance), wrapf(z + dz * distance), occupied);
      if (spot) return spot;
    }
  }
  return null;
}
