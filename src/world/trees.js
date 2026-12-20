// Grown trees and stacked timber share the same wood item. Only a rooted
// stem owns a crown. Keep the index sparse and independent of mesh lifetime.
import { B, BLOCKS } from '../data/blocks.js';
import { W, H, wrapi } from '../core/constants.js';
import { hash2 } from '../core/noise.js';

const height = (x,z) => 4 + Math.floor(hash2(x,z,9) * 3);
export const isLeaf = id => id === B.LEAVES || id === B.LEAVES2;
export function treeAt(world, x, z) {
  return world.trees?.get(wrapi(z) * W + wrapi(x));
}

function crown(tree, visit) {
  for (let dy=-1; dy<=1; dy++) for (let dz=-2; dz<=2; dz++) for (let dx=-2; dx<=2; dx++) {
    if (dx*dx + dz*dz + 1.6*dy*dy <= 6)
      visit(wrapi(tree.x+dx), tree.top+dy, wrapi(tree.z+dz));
  }
}

export function growTree(world, x, base, z, leaf) {
  x = wrapi(x); z = wrapi(z);
  const top = base + height(x,z) - 1;
  if (!isLeaf(leaf) || base < 1 || top+1 >= H || treeAt(world,x,z)) return false;
  if (world.get(x,base-1,z) !== B.GRASS) return false;
  // Never punch through a roof, player-built timber or a cliff overhang.
  for (let y=base; y<=top+1; y++) {
    const id = world.get(x,y,z);
    if (id !== B.AIR && !isLeaf(id)) return false;
  }
  const t = { x, z, base, top, leaf };
  for (let y=base; y<=top; y++) world.setRaw(x,y,z,B.LOG);
  crown(t, (a,b,c) => {
    if (world.get(a,b,c) === B.AIR) world.setRaw(a,b,c,leaf);
  });
  world.trees.set(z*W+x,t);
  return true;
}

// The same crown volume can be shared. Keep a neighbour's leaves even if
// that tree was planted second or grows on the opposite side of the seam.
function clearCrown(world, tree) {
  const neighbours = [];
  for (let dz=-4; dz<=4; dz++) for (let dx=-4; dx<=4; dx++) {
    const other = treeAt(world,tree.x+dx,tree.z+dz);
    if (other?.leaf && other !== tree && other.top+1 >= tree.base && other.top <= tree.top+2)
      neighbours.push({ dx, dz, top:other.top, leaf:other.leaf });
  }
  const resolve = (x,y,z) => {
    const id = world.get(x,y,z);
    if (!isLeaf(id) && !(x===tree.x && z===tree.z && id===B.AIR)) return;
    const dx = wrapi(x-tree.x+2)-2, dz = wrapi(z-tree.z+2)-2;
    const owner = neighbours.find(n => (dx-n.dx)**2 + (dz-n.dz)**2 + 1.6*(y-n.top)**2 <= 6);
    world.setRaw(x,y,z,owner?.leaf ?? B.AIR);
  };
  crown(tree,resolve);
  // A shorter tree's lower canopy may touch only the old trunk.
  if (neighbours.length)
    for (let y=tree.base; y<tree.top-1; y++) resolve(tree.x,y,tree.z);
}

// Called after a voxel change, for drills, foundation clearing and impacts.
// Detach first so the bulk writes cannot recursively fell the same tree.
export function loseSupport(world, column, y, old, id) {
  const t = world.trees.get(column);
  if (!t || y > t.top || y < t.base-1) return;
  if (y === t.base-1 ? BLOCKS[id].solid : old !== B.LOG) return;
  world.trees.delete(column);
  for (let k=t.top; k>y; k--)
    if (world.get(t.x,k,t.z) === B.LOG) world.setRaw(t.x,k,t.z,B.AIR);
  if (t.leaf) clearCrown(world,t);
  if (y > t.base) world.trees.set(column, { ...t, top:y-1, leaf:0 });
  if (world.get(t.x,t.top+1,t.z) === B.SCRAP) world.dropScrap(t.x,t.top+1,t.z);
}

export function saveTrees(world) {
  if (!world.trees) return [];
  return Array.from(world.trees.values(), t => [world.idx(t.x,t.base,t.z),t.top-t.base+1,t.leaf]);
}

export function restoreTrees(world, rows) {
  if (!world.trees) return;
  world.trees.clear();
  // Save the base, remaining height and species, never the mesh. Validate
  // against actual voxels before assigning ownership of any placed wood.
  if (Array.isArray(rows)) {
    for (const row of rows) {
      if (!Array.isArray(row) || row.length !== 3) continue;
      const [idx,h,leaf] = row;
      if (!Number.isInteger(idx) || idx < W*W || idx >= world.blocks.length ||
          !Number.isInteger(h) || h < 1 || h > 6 || (leaf !== 0 && !isLeaf(leaf))) continue;
      const key = idx % (W*W), base = Math.floor(idx/(W*W)), top = base+h-1;
      const x=key%W, z=Math.floor(key/W);
      if (h > height(x,z) || (leaf && h !== height(x,z)) || top >= H || !BLOCKS[world.get(x,base-1,z)].solid) continue;
      let y=base;
      while (y<=top && world.get(x,y,z) === B.LOG) y++;
      if (y>top) world.trees.set(key,{x,z,base,top,leaf});
    }
    return;
  }
  // Pre-index saves have no distinction between placed and grown wood.
  // Recover only columns with the old moss, crown and seeded height. A cut
  // recorded as AIR in that column is an old floating crown, not a new tree.
  const broken = [];
  for (const [idx,id] of world.edits) {
    if (id !== B.GRASS && id !== B.AIR) continue;
    const key=idx%(W*W), x=key%W, z=Math.floor(key/W);
    const base=Math.floor(idx/(W*W))+1, top=base+height(x,z)-1;
    // A neighbour's outer leaves can overhang a player-built post on moss.
    // Only the seeded sites in Terraform.greenChunk could have grown trees.
    if (hash2(x,z,77) <= .985 || (id === B.AIR && world.get(x,base,z) !== B.LOG)) continue;
    if (!isLeaf(world.get(x,top+1,z))) continue;
    // Even a seeded site may have been built on before biomass was high
    // enough. Look for a crown spanning the column, not just a leaf edge.
    const spans = (dx,dz) => isLeaf(world.get(x+dx,top,z+dz)) && isLeaf(world.get(x-dx,top,z-dz));
    if (!spans(1,0) && !spans(0,1) && !spans(1,1) && !spans(1,-1)) continue;
    let y=base;
    while (y<=top && world.get(x,y,z) === B.LOG) y++;
    // The leaf above the stem may belong to an overlapping, taller tree.
    const leaf=hash2(x,z,5)<.55 ? B.LEAVES : B.LEAVES2;
    const t={x,z,base,top,leaf};
    if (id===B.AIR && y>top) broken.push([key,t,base-1]);
    else if (y>top) world.trees.set(key,t);
    else if (world.edits.get(world.idx(x,y,z))===B.AIR && (y===top || world.get(x,top,z)===B.LOG))
      broken.push([key,t,y]);
  }
  if (!broken.length) return;
  const record=world.recordEdits;
  world.recordEdits=true;
  try {
    for (const [key,t,y] of broken) {
      world.trees.set(key,t);
      loseSupport(world,key,y,B.LOG,B.AIR);
    }
  } finally { world.recordEdits=record; }
}
