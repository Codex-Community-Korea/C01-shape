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
  function terrace(x,z,y,id,preview=false) {
    if (occupied(x,z)) return false;
    const tree = treeAt(world,x,z);
    const ground = tree ? tree.base-1 : world.groundY(x,z);
    if (ground < y-5 || ground > y+2) return false;
    for(let k=ground;k>=Math.min(ground,y);k--)
      if(!soil.has(world.get(x,k,z))) return false;
    if(preview) return true;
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
    world.relightArea(90,99,106,110);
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
        rim || z%4===0 ? B.BRICK : B.PANEL;
      if(!terrace(x,z,y,tile)) continue;
      if(garden) put(x,y+1,z,(x+z)%2 ? B.FLOWER : B.ROSE);
    }
  }

  // Open-sided work sheds on either side of the entry. The standing frame
  // becomes a glass canopy, then a planted arcade around the same walkway.
  for(const [x0,z0] of [[98,85],[110,85]]) {
    for(let x=x0;x<x0+5;x++) for(let z=z0;z<z0+3;z++) {
      if(!terrace(x,z,31,B.BRICK)) continue;
      const end=x===x0||x===x0+4;
      if(end && z!==z0+1) {
        for(let y=32;y<=34;y++) put(x,y,z,y===34 ? lamp : B.PANEL);
      } else if(z===z0) {
        put(x,32,z,B.PANEL);
        if(chapter>=3) for(let y=33;y<=34;y++) put(x,y,z,B.GLASS);
      }
      if(end || z===z0 || chapter>=3) put(x,35,z,end||z!==z0+1 ? B.PANEL : B.GLASS);
    }
  }

  // Existing facilities can shift by several metres between planet sizes.
  // Fit an entire site with a clear door before changing any of its columns.
  function fits(x,z,width) {
    if(x<83 || z<63 || x>119 || z>79) return false;
    for(let i=x;i<x+width;i++) for(let j=z;j<z+width;j++)
      if(!terrace(i,j,31,B.PANEL,true)) return false;
    const door=x+Math.floor(width/2);
    return !occupied(door,z+width) && Math.abs(world.floorY(door,z+width)-31)<=1;
  }
  function tower(cx,cz,floors) {
    for(const width of [4,3]) {
      for(let r=0;r<=10;r++) for(let dx=-r;dx<=r;dx++) for(let dz=-r;dz<=r;dz++) {
        if(Math.max(Math.abs(dx),Math.abs(dz))!==r) continue;
        const x=cx+dx, z=cz+dz;
        if(fits(x,z,width)) {
          buildTower(x,z,width,floors);
          return;
        }
      }
    }
  }
  function buildTower(x,z,width,floors) {
    const end=width-1, mid=Math.floor(width/2);
    for(let i=0;i<width;i++) for(let j=0;j<width;j++) {
      const x1=x+i,z1=z+j;
      terrace(x1,z1,31,B.PANEL);
      const edge=i===0||i===end||j===0||j===end;
      const corner=(i===0||i===end)&&(j===0||j===end);
      for(let f=0;f<floors;f++) {
        const y=32+4*f;
        if(edge && !(j===end && i===mid && f===0)) {
          put(x1,y,z1,corner ? B.PANEL : B.BRICK);
          put(x1,y+1,z1,corner ? B.PANEL : B.GLASS);
          put(x1,y+2,z1,corner ? (f%2 ? B.LAMP : lamp) : B.GLASS);
        }
        if(!edge && i===1 && j===1) continue; // jetpack access between decks
        put(x1,y+3,z1,i===mid&&j===mid ? B.LAMP : edge ? B.PANEL : B.GLASS);
      }
      const roof=32+floors*4;
      if(!edge && j!==1) put(x1,roof,z1,chapter>=4 ? B.GRASS : B.PANEL);
      if(!edge && chapter>=4 && j!==1) put(x1,roof+1,z1,i===mid ? B.ROSE : B.FLOWER);
      if(corner && j===0) {
        for(let k=0;k<floors;k++) put(x1,roof+k,z1,B.PANEL);
        put(x1,roof+floors,z1,lamp);
      }
    }
  }
  // The freight crane in the first workshop grows into a pair of gantries.
  // Leave the doors, approach, and the main objective site clear.
  function gantry(x,z,dir,h) {
    if(z===91) {
      if(occupied(x,z) || ![B.GRASS,B.BRICK].includes(world.get(x,31,z))) return;
      put(x,31,z,B.BASALT);
    } else if(!terrace(x,z,31,B.BASALT)) return;
    for(let i=1;i<=h;i++) put(x,31+i,z,i%4===0 ? lamp : B.PANEL);
    for(let i=-1;i<=4;i++) put(x+dir*i,31+h,z,i===4 ? lamp : B.BRICK);
    put(x+dir*3,30+h,z,B.GLASS);
    put(x+dir*3,29+h,z,B.LAMP);
  }
  if(chapter===2) gantry(115,89,-1,7);
  if(chapter===3 || chapter===5) {
    for(const side of [-1,1]) {
      const x=side<0 ? 104 : 109;
      gantry(x,91,side,chapter===5 ? 10 : 7);
    }
  }
  if(chapter===3) {
    // Branching service road on the industrial side of the dome.
    for(let x=110;x<=121;x++) for(let z=91;z<=92;z++)
      terrace(x,z,31,x%4===0 && z===91 ? lamp : B.PANEL);
  }
  if (chapter>=3) {
    tower(98,74,chapter-1);
    tower(109,74,chapter-1);
  }
  if (chapter>=4) {
    // Grass, paired flowering trees and a lit crosswalk flank the plaza.
    for(let x=94;x<122;x++) for(let z=90;z<=96;z++) {
      if(x>=104 && x<=109) continue;
      const path=z===91||z===92;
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
  if (chapter===5) {
    // Keep two columns open to the sky for colonist routing and jetpacks.
    for(const x of [105,108]) put(x,41,91,B.LAMP);
    tower(104,67,5);
    tower(90,77,3);
  }
  world.relightArea(81,61,126,104);
}
