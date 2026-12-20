// Aurorite grows between occupied cells. A cell owns its link downwards.
// Sample in unwrapped coordinates to keep the loft local across chunk seams.
import { Vector3 } from 'three';
import { CS, wrapi } from '../core/constants.js';
import { B } from '../data/blocks.js';

const steps = [[0,0],[1,0],[-1,0],[0,1],[0,-1],[1,-1],[-1,1],[1,1],[-1,-1]];
const faces = [[0,1,0],[1,0,0],[0,0,1],[-1,0,0],[0,0,-1],[0,-1,0]];
const up = new Vector3(0,1,0);
const n = new Vector3(), edge = new Vector3();
const ringU = new Vector3(), ringV = new Vector3();
const facets = [.75, 1, .64, .89, .58, .94];

function ring(center, radius, axis, phase, light, color, glow) {
  const u = ringU.set(1,0,0);
  if (Math.abs(axis.x) > .9) u.set(0,0,1);
  u.addScaledVector(axis, -u.dot(axis)).normalize();
  const v = ringV.crossVectors(u, axis);
  const points = new Array(facets.length);
  for (let i=0; i<facets.length; i++) {
    const a = i * Math.PI / 3 + phase, r = radius * (.8 + .24 * facets[i]);
    points[i] = center.clone().addScaledVector(u,r * Math.cos(a)).addScaledVector(v,r * Math.sin(a));
  }
  return { points, radius, light, color, glow };
}

function vertex(out, p, {light, color, glow, normals, radius=0}, shade, facet, side) {
  const i = out.n++, j = i * 3;
  const normal = normals ? normals[facet] : n;
  out.pos[j] = p.x; out.pos[j+1] = p.y; out.pos[j+2] = p.z;
  out.nor[j] = normal.x; out.nor[j+1] = normal.y; out.nor[j+2] = normal.z;
  out.col[j] = color[0]*shade; out.col[j+1] = color[1]*shade; out.col[j+2] = color[2]*shade;
  out.lit[j] = light.sky; out.lit[j+1] = light.blk; // Static crystal facets reuse the spare light component and sway slot.
  // Negative marks a crystal, including its zero-radius apex.
  out.lit[j+2] = -radius-.001;
  out.gl[i] = glow; out.sw[i] = side*radius;
}

function loft(out, a, b) {
  out.ensure(36);
  for (let i=0; i<6; i++) {
    const j = (i+1)%6, shade = facets[i];
    const p = a.points[i], q = b.points[i], r = a.points[j], s = b.points[j];
    // Give each quadrilateral one reflection, even when its corners twist.
    n.subVectors(s,p).cross(edge.subVectors(r,q)).normalize();
    if (p !== r) { vertex(out,p,a,shade,i,-1); vertex(out,q,b,shade,i,-1); vertex(out,r,a,shade,i,1); }
    if (s !== q) { vertex(out,r,a,shade,i,1); vertex(out,q,b,shade,i,-1); vertex(out,s,b,shade,i,1); }
  }
}

function apex(p, light, color, glow) {
  return {points:Array(6).fill(p), light, color, glow};
}

export function crystalGrowth(out, ox, oz, id, lt, hash) {
  const nodes = new Map(), open = [];
  function neighbor(x,y,z,dy) {
    for (const [dx,dz] of steps) {
      if (id(x+dx,y+dy,z+dz) !== B.CRYSTAL) continue;
      // A nearby branch can have its own stem. Only continue into a
      // child that also selects this cell when looking for its parent.
      if (dy === 1 && (dx || dz)) {
        const parent = neighbor(x+dx,y+1,z+dz,-1);
        if (parent[0] !== x || parent[2] !== z) continue;
      }
      return [x+dx,y+dy,z+dz];
    }
  }
  function node(x,y,z) {
    const key = (y*(CS+2)+z-oz+1)*(CS+2)+x-ox+1;
    if (nodes.has(key)) return nodes.get(key);
    const below = neighbor(x,y,z,-1), above = neighbor(x,y,z,1);
    const center = new Vector3(x+.5-ox,y+.5,z+.5-oz);
    // Smooth the staircase over five occupied levels, stopping at any gap.
    let radius = .237;
    for (let dir=-1; dir<=1; dir+=2) {
      const adj = dir < 0 ? below : above;
      if (!adj) continue;
      const far = neighbor(...adj,dir) || adj;
      center.x += .24*(adj[0]-x) + .09*(far[0]-x);
      center.z += .24*(adj[2]-z) + .09*(far[2]-z);
      if (dir>0) radius += far === adj ? .032 : neighbor(...far,1) ? .111 : .069;
    }
    const seed = hash(wrapi(x),y,wrapi(z),47);
    const phase = y*.087 + .098*seed;
    const light = lt(x,y,z);
    const base = ring(center,radius*(.88+.24*seed),up,phase,light,
      above ? [.046+.052*seed,.014+.024*seed,.121+.114*seed] : [.186,.067,.384], .13);
    // Blend along the growing edge while preserving the six distinct facets.
    const [bx,by,bz] = below || [x,y,z], [ax,ay,az] = above || [x,y,z];
    const tangent = new Vector3((ax-bx)*.55, ay-by || 1, (az-bz)*.55);
    base.normals = base.points.map((p,i) => {
      const e = base.points[(i+1)%6].clone().sub(p);
      return new Vector3().crossVectors(tangent,e).normalize();
    });
    const info = {center,base,phase,below,above,light};
    nodes.set(key,info);
    return info;
  }

  return function grow(x,y,z) {
    open.length = 0;
    for (const face of faces) {
      if (id(x+face[0],y+face[1],z+face[2]) === B.AIR) open.push(face);
    }
    if (!open.length) return;
    const rand = s => hash(x,y,z,s);
    const {center,base,phase,below,above,light} = node(x,y,z);
    const prev = below && node(...below);
    if (prev) loft(out,prev.base,base);
    else if (above) loft(out,apex(center.clone().addScaledVector(up,-.46),light,[.02,.009,.05],0),base);

    function finish(start, root, axis, length, radius, angle, seed) {
      const cool = rand(seed);
      const shoulder = root.clone().addScaledVector(axis,length*.72);
      const tip = root.clone().addScaledVector(axis,length);
      const crown = ring(shoulder,radius,axis,angle,light,
        [.404-.176*cool,.139+.042*cool,.57+.205*cool], .52);
      for (let i=0;i<6;i++) crown.points[i].addScaledVector(axis,(rand(seed+i+1)-.5)*radius*1.18);
      loft(out,start,crown);
      loft(out,crown,apex(tip,light,[.72-.24*cool,.37+.15*cool,.91],1.13));
    }

    // A darker blade runs several faces up the core, breaking up long,
    // straight reflections without making a new joint at every level.
    if (above && prev) {
      const a = rand(104)*Math.PI*2;
      const axis = new Vector3(.445*Math.cos(a),1,.445*Math.sin(a)).normalize();
      const root = prev.center.clone().lerp(center,.53);
      const ridge = root.clone().addScaledVector(axis,.83);
      const size = .142+.121*rand(105);
      const middle = ring(ridge,size,axis,a,light,[.135,.05,.313],.17);
      const start = ring(root,size*.68,axis,a+.14,light,[.026,.009,.091],.07);
      const end = root.clone().addScaledVector(axis,1.18+.73*rand(106));
      loft(out,start,middle);
      loft(out,middle,apex(end,light,[.35,.146,.56],.41));
    }

    // Keep a mined one-cell gap clear of tall terminal growth.
    // An open fork has two occupied shoulders. Grow an inner fan from
    // the saddle rather than leaving a rectangular window below the tips.
    const fork = prev && !above && open[0][1] === 1 && [[1,0],[0,1]].find(([dx,dz]) =>
      [-1,1].every(d => id(x+d*dx,y,z+d*dz) === B.CRYSTAL &&
                       id(x+d*dx,y+1,z+d*dz) === B.CRYSTAL));
    const cut = !above && (id(x,y+2,z) === B.CRYSTAL ||
      (neighbor(x,y,z,2) && !steps.some(([dx,dz]) => id(x+dx,y+1,z+dz) === B.CRYSTAL)));
    const nearCut = above && !neighbor(...above,1) && neighbor(...above,2);
    const peak = prev && !above && !cut && open[0][1] === 1;
    if (prev && !above && !peak) loft(out,base,apex(center.clone().addScaledVector(up,.38),light,[.18,.055,.35],.26));
    if (cut || (!below && neighbor(x,y,z,-2))) return;
    if (fork) {
      finish(base,center,up,3.27,.358,phase+.15,51);
      for (const d of [-1,1]) {
        const axis = new Vector3(d*fork[0]*.25,1,d*fork[1]*.25).normalize();
        finish(base,center,axis,2.42+.47*rand(59+d),.314,phase+.13,63+d);
      }
      return;
    }
    if (peak) {
      const axis = center.clone().sub(prev.center).normalize();
      finish(base,center,axis,1.28+rand(14)*1.04,.156+.068*rand(20),phase+.08,51);
    }
    if (!peak && rand(11) > (above ? .72 : .49)) return;
    const side = open[Math.floor(rand(33)*open.length)];
    const count = peak ? 2+Math.floor(rand(34)*3) : 1+Math.floor(rand(34)*3);
    const spin = rand(13)*Math.PI*2;
    for (let i=0;i<count;i++) {
      const a = spin+i*2.4;
      const axis = peak ? up.clone() : new Vector3(...side);
      if (!peak && !side[1]) axis.y = .71+rand(41)*1.23;
      axis.x += Math.cos(a)*.52; axis.z += Math.sin(a)*.52;
      axis.normalize();
      const length = ((i ? .62 : 1.13)+rand(65+i)*.88)*(nearCut ? .68 : 1);
      const radius = length*(.097+.053*rand(70+i));
      const root = center.clone().addScaledVector(axis,.08);
      const start = ring(root,radius,axis,a,light,peak ? [.159,.058,.326] : [.058,.016,.154],.1);
      loft(out,apex(center,light,[.04,.012,.118],.06),start);
      finish(start,root,axis,length,radius*.82,a+.06,80+i*7);
    }
  };
}
