// A small, periodic light map for the terrain pass. The 96 m period divides
// every world width. Centres within 48 m, stamps under 8 m and at most 4 m
// between recentres leave a 35 m view with no missing or repeated lights.
import { DataTexture, LinearFilter, RepeatWrapping, Vector4 } from 'three';
import { near, smooth, MIN_POWER } from '../core/constants.js';

const span = 96, scale = 4, side = span * scale;
const map = { value: null }, bounds = { value: new Vector4() }, gain = { value: -1 };
const templates = new Map(), visible = [];
let anchorX = Infinity, anchorY = Infinity, anchorZ = Infinity;
let dirty = false;

// Local metres from the building centre. The pools are shifted just outside
// the glazing or hood, with a wider penumbra along the direction of throw.
// [x, z, x radius, z radius, warm, amber, extra width along local +Z].
const bays = [
  [0,-3.94,2.32,3.1,.24,.15],
  ...[-1,1].flatMap(s => [
    [s*3.95,0,3.22,2.08,.27,.17],
    [s*3.07,-3.07,2.65,2.65,.17,.11], [s*3.18,2.67,2.6,2.6,.16,.08],
  ]),
];
const fixtures = {
  lamp: [[.287,0,5.26,4.58,.91]],
  hab: [...bays, ...[-1,1].map(s => [s*1.08,3.95,1.35,3.92,.76,.31,1.92])],
  house: [...bays, [0,3.88,1.64,3.91,.79,.31,2.13]],
  greenhouse: [
    [0,3.84,1.32,3.91,.61,.28,2.02],
    // The four strips are centred between the glasshouse ribs.
    ...[-1,1].flatMap(s => [-2.205,-.735,.735,2.205].map(z => [s*3.08,z,2.84,1.43,.34,.16])),
  ],
  seeder: [[0,0,3.56,3.56,.14,.16]],
  factory: [
    // Service hatch, opposite conveyor terminal and the high northlight.
    [1.92,3.57,1.36,3.92,.64,.22,1.78], [-2.03,3.44,1.05,2.75,.34,.15,1.34],
    [-.76,3.4,3.67,3.87,.25,.08],
  ],
  atmos: [[-1.01,2.36,1.7,3.03,.29], [1.01,2.36,1.7,3.03,.29]],
  refinery: [[0,2.12,1.23,2.78,.46,.11,1.48], [1.32,-1.31,4.38,4.16,.1,.32]],
  heater: [-1,1].map(s => [s,2.38,1.36,3.04,.08,.62,1.37]),
  medbay: [[-.74,1.71,1.91,2.74,.2]],
};

// Store only occupied texels. Rotations and power states share this template.
function footprint(b) {
  if (templates.has(b.type)) return templates.get(b.type);
  const lamps = fixtures[b.type] || [];
  const width = (b.rot % 2 ? b.d : b.w) * .5, depth = (b.rot % 2 ? b.w : b.d) * .5;
  let radius = Math.max(width,depth)+1;
  for (const lamp of lamps) {
    const [x,z,w,d] = lamp;
    radius = Math.max(radius,Math.abs(x)+w+(lamp[6] || 0),Math.abs(z)+d);
  }
  const cut = Math.min(width,depth) <= .5 ? .11 : .24;
  const end = Math.ceil(radius * scale), data = new Int16Array(4*end*end*5);
  let n = 0;
  for (let j=-end; j<end; j++) for (let i=-end; i<end; i++) {
    const x = (i+.5)/scale, z = (j+.5)/scale;
    // Match the 4 mm setback and clipped corners of the foundation skirt.
    const dx = Math.abs(x)-width+.004, dz = Math.abs(z)-depth+.004;
    const corner = Math.max(0,dx+dz+cut);
    const d2 = Math.max(.5*corner*corner,Math.max(0,dx)**2+Math.max(0,dz)**2);
    const occlusion = Math.max(0,1-d2/.49);
    const shade = Math.round(255*occlusion*occlusion*occlusion);
    let warm = 0, amber = 0;
    for (let k=0; k<lamps.length; k++) {
      const l = lamps[k];
      const forward = (z-l[1])/l[3];
      if (Math.abs(forward) >= 1) continue;
      // A rectangular hood lights a broad strip at the sill. The edges
      // spread and soften as the two airlock beams meet on the approach.
      const spread = l[6] || 0;
      const across = ((x-l[0])/(l[2] + spread*Math.max(0,forward)))**2;
      const r = forward*forward + (spread ? across*(.25+.75*across) : across);
      if (r >= 1) continue;
      const f = (1-r)*(1-r)/(1+1.35*r);
      warm += f*l[4];
      amber += f*(l[5] || 0);
    }
    if (!shade && warm+amber <= .002) continue;
    data[n++] = i; data[n++] = j;
    data[n++] = Math.round(warm*255); data[n++] = Math.round(amber*255); data[n++] = shade;
  }
  const stamp = { radius, hasLamps: lamps.length > 0, pixels: data.slice(0,n) };
  templates.set(b.type,stamp);
  return stamp;
}

function stamp(data, { x, z, y, rot, on, shape }) {
  const turn = [0,1,0,-1];
  const s = turn[rot], c = turn[(rot+1)%4];
  // Rotate texel centres about the model origin, including the half-texel.
  const x0 = (x*scale % side) + 2*side + (c-s-1)/2;
  const z0 = (z*scale % side) + 2*side + (c+s-1)/2;
  const h = y * 4, cells = shape.pixels;
  for (let k=0; k<cells.length; k+=5) {
    const r = on ? cells[k+2] : 0, g = on ? cells[k+3] : 0, b = cells[k+4];
    if (!(r+g+b)) continue;
    const u = (x0 + c*cells[k] - s*cells[k+1]) % side;
    const v = (z0 + s*cells[k] + c*cells[k+1]) % side;
    const p = 4*(v*side+u);
    // A bright beam on another terrace must not erase the deck's contact
    // shadow. With equal shade, take the stronger light at its own height.
    if (data[p+3] !== h) {
      if (b < data[p+2] || (b === data[p+2] && r+g < data[p]+data[p+1])) continue;
      data[p]=r; data[p+1]=g; data[p+2]=b; data[p+3]=h;
    } else {
      // Overlapping sources on one terrace approach a ceiling.
      data[p] += Math.round((255-data[p])*r/255);
      data[p+1] += Math.round((255-data[p+1])*g/255);
      data[p+2] = Math.max(data[p+2],b);
    }
  }
}

// The shader fades out at 35 m. Ignore height here to cover all terraces.
function inRange(eye, x0, z0, x1, z1) {
  const dx = Math.max(0,x0-eye.x,eye.x-x1), dz = Math.max(0,z0-eye.z,eye.z-z1);
  return dx*dx + dz*dz < 35*35;
}

function update(list, eye, night) {
  // Keep diagonal movement in a single update, ignoring sub-texel sway.
  const dx = Math.abs(eye.x-anchorX), dy = Math.abs(eye.y-anchorY), dz = Math.abs(eye.z-anchorZ);
  if (Math.max(dx,dy,dz)>4) {
    if (dx>=1/scale) anchorX = eye.x;
    if (dy>=1/scale) anchorY = eye.y;
    if (dz>=1/scale) anchorZ = eye.z;
  }
  let count = 0;
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const b of list) {
    if (b.type === 'wreck' || b.build < 1 || b.hidden || b.model?.group.visible === false) continue;
    const x = near(b.cx,anchorX);
    if (Math.abs(x-anchorX)>48 || Math.abs(b.y-anchorY)>42) continue;
    const z = near(b.cz,anchorZ);
    if (Math.abs(z-anchorZ)>48) continue;
    const entry = visible[count++] ??= {};
    if (entry.type!==b.type || entry.x!==b.cx || entry.z!==b.cz || entry.y!==b.y || entry.rot!==b.rot) {
      Object.assign(entry, {type:b.type,x:b.cx,z:b.cz,y:b.y,rot:b.rot,shape:footprint(b)});
      dirty = true;
    }
    // Match the model's steady power threshold, independent of time steps,
    // charging animation, damaged-lamp flicker or fractional grid changes.
    entry.on = entry.shape.hasLamps && !b.damaged && b.eff > MIN_POWER;
    const radius = entry.shape.radius + .25;
    // Recheck deferred power changes every frame, even between recentres.
    if (!dirty && entry.on!==entry.stampedOn && inRange(eye,x-radius,z-radius,x+radius,z+radius)) dirty = true;
    x0 = Math.min(x0,x-radius); x1 = Math.max(x1,x+radius);
    z0 = Math.min(z0,z-radius); z1 = Math.max(z1,z+radius);
  }
  if (count !== visible.length) { visible.length = count; dirty = true; }
  gain.value = count ? smooth(night) : -1;
  if (!count) return;
  bounds.value.set((x0+x1)*.5,(z0+z1)*.5,(x1-x0)*.5,(z1-z0)*.5);
  if (!dirty) return;
  // Keep the previous texture disabled until the new bounds can contribute.
  if (!inRange(eye,x0,z0,x1,z1)) { gain.value = -1; return; }
  if (!map.value) {
    const tex = map.value = new DataTexture(new Uint8Array(side*side*4),side,side);
    tex.wrapS = tex.wrapT = RepeatWrapping;
    tex.minFilter = tex.magFilter = LinearFilter;
  }
  const data = map.value.image.data;
  data.fill(0);
  for (const entry of visible) {
    stamp(data,entry);
    entry.stampedOn = entry.on;
  }
  dirty = false;
  map.value.needsUpdate = true;
}

export const outpostLight = {
  uniforms: { uOutpost: map, uOutpostBounds: bounds, uOutpostGain: gain },
  update,
  glsl: /* glsl */`
uniform sampler2D uOutpost;
uniform vec4 uOutpostBounds;
uniform float uOutpostGain;
void outpostLight(inout TOut o, vec3 p, vec3 N) {
  if (uOutpostGain < 0. || any(greaterThan(abs(p.xz-uOutpostBounds.xy),uOutpostBounds.zw))) return;
  vec3 v = cameraPosition-p;
  float distance2 = dot(v,v);
  if (distance2 >= 1225. || N.y <= .17) return;
  vec4 pool = textureLod(uOutpost, p.xz / ${span}., 0.);
  float height = abs(p.y - pool.a * (255./4.));
  float weight = (1.-smoothstep(625.,1225.,distance2)) * smoothstep(.17,.79,N.y);
  o.alb *= 1.-.24 * pool.b * weight * (1.-smoothstep(.32,1.14,height));
  vec3 lamps = pool.r * vec3(.94,.71,.45) + pool.g * vec3(.89,.32,.102);
  o.emis += o.alb * lamps * (uOutpostGain * weight * (1.-smoothstep(.51,1.87,height))
      * clamp(o.n.y,.2,1.) / (1.+.36*(pool.r+pool.g)));
}
`,
};
