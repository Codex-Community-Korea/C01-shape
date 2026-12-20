import { carveSkyline } from './chapter-vista.js';
// The chapter picker generates a fresh world, never a campaign save. Every
// addition here uses normal, mineable voxels. Facilities and their objectives
// still belong to Buildings and Quests.
import { B } from '../data/blocks.js';
import { growTree, treeAt, isLeaf } from '../world/trees.js';

const soil = new Set([B.REGOLITH,B.SAND,B.DARKSAND,B.BASALT,B.GRASS]);
const foliage = new Set([B.TALLGRASS,B.ROSE,B.FLOWER,B.MUSHROOM]);

export function stageSettlement(world, buildings, chapter) {
  const occupied = (x,z) => buildings.some(b =>
    x>=b.x0 && x<b.x0+b.w && z>=b.z0 && z<b.z0+b.d);
  const lamp = chapter >= 3 ? B.CRYSTAL_LAMP : B.LAMP;
  const put = (x,y,z,id) => world.setRaw(x,y,z,id);

  // Never bury a pickup, alter a foundation or cut through an ore seam.
  // The flat approach sits at y=31 in all surveyed planet sizes.
  function terrace(x,z,y,id) {
    if (occupied(x,z)) return false;
    const tree = treeAt(world,x,z);
    const ground = tree ? tree.base-1 : world.groundY(x,z);
    if (ground < y-5 || ground > y+2) return false;
    for(let k=ground;k>=Math.min(ground,y);k--)
      if(!soil.has(world.get(x,k,z))) return false;
    if(tree) put(x,tree.base,z,B.AIR);
    for(let k=ground+1;k<=y+2;k++) {
      const old=world.get(x,k,z);
      if(foliage.has(old)||isLeaf(old)) put(x,k,z,B.AIR);
    }
    for(let k=ground;k>y;k--) put(x,k,z,B.AIR);
    for(let k=ground+1;k<y;k++) put(x,k,z,B.BRICK);
    put(x,y,z,id);
    return true;
  }

  carveSkyline(world,chapter,buildings);
  // The arch ends at z=58. Even the nearest tree crown starts at z=88,
  // so the two 14-cell lighting margins are disjoint and can reuse one buffer.
  world.relightArea(86,48,132,58);
  if (chapter===1) {
    // Two gouges behind the wreck, scattered heat shields and rescue lights.
    // Keep the path between the pilot and the hatch level.
    for(const side of [-1,1]) for(let i=0;i<6;i++) {
      const x=97+side*4+Math.floor(i/4), z=100+i;
      terrace(x,z,30,B.DARKSAND);
      if(i%3===0 && terrace(x+side,z,31,B.BASALT)) {
        put(x+side,32,z,B.LAMP);
      }
    }
    for (const [x,z] of [[91,102],[103,104],[104,101]]) {
      if(terrace(x,z,31,B.BASALT)) put(x,32,z,B.PANEL);
    }
    world.relightArea(89,98,106,107);
    return;
  }

  // An expanding, walkable stair from the habitat door to the overlook.
  // The centre stays three blocks wide. Side strips become flower beds.
  const height = chapter-2;
  for(let z=90;z<=101;z++) {
    const rise=Math.min(height,Math.max(0,Math.floor((z-91)/2)));
    const y=31+rise;
    for(let x=104;x<=109;x++) {
      const rim=x===104||x===109, garden=rim && chapter>=4 && z%3!==0;
      const tile=garden ? B.GRASS : rim && z%3===0 ? lamp :
        rim || z===100 ? B.BRICK : B.PANEL;
      if(!terrace(x,z,y,tile)) continue;
      if(garden) put(x,y+1,z,(x+z)%2 ? B.FLOWER : B.ROSE);
    }
  }

  if(chapter===3) {
    // Branching service road on the industrial side of the dome.
    for(let x=110;x<=121;x++) for(let z=91;z<=92;z++)
      terrace(x,z,31,x%4===0 && z===91 ? lamp : B.PANEL);
  }
  if (chapter>=4) {
    // Grass, paired flowering trees and a lit crosswalk flank the plaza.
    for(let x=94;x<122;x++) for(let z=90;z<=96;z++) {
      if(x>=104 && x<=109) continue;
      const path=Math.abs(z-92-1.65*Math.sin(Math.abs(x-106.5)*.36))<1.15;
      if(!terrace(x,z,31,path ? (x%4===0 ? lamp : B.PANEL) : B.GRASS)) continue;
      if(!path && (x+z)%3===0) put(x,32,z,x%2 ? B.ROSE : B.FLOWER);
    }
    for(const [x,z,leaf] of [[101,90,B.LEAVES],[115,90,B.LEAVES2],[110,94,B.LEAVES],[96,90,B.LEAVES2]]) {
      if(!occupied(x,z) && world.get(x,31,z)===B.GRASS) {
        if(foliage.has(world.get(x,32,z))) put(x,32,z,B.AIR);
        growTree(world,x,32,z,leaf);
      }
    }
  }
  // Include the two-cell crowns of trees removed by terrace().
  world.relightArea(chapter>=4 ? 92 : 102,88,chapter===2 ? 111 : 123,103);
}
