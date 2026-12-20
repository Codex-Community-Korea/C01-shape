// The cut terrain slopes away beside each foundation. Span that narrow gap
// with a buried skirt and a flush removable service deck. A footprint shares
// one indexed, vertex-coloured mesh between placements, including rotations.
import { BufferGeometry, Color, Float32BufferAttribute, Mesh } from 'three';
import { pbr } from './pbr.js';

const decks = new Map();

// Shared by deck plates and utility covers. The border and its inset
// meet edge to edge, including the beveled ends of each retaining panel.
export function servicePanels() {
  const positions = [], colors = [], indices = [], tint = new Color();
  function face(points, paint, upper = paint) {
    const i = positions.length/3;
    tint.setHex(paint);
    for (let k = 0; k < points.length; k++) {
      if (k === 2 && upper !== paint) tint.setHex(upper);
      positions.push(...points[k]);
      colors.push(tint.r, tint.g, tint.b);
    }
    indices.push(i,i+1,i+2);
    if (points.length === 4) indices.push(i,i+2,i+3);
  }
  function frame(border, panel, paints) {
    for (let k = 0; k < 4; k++) {
      const j = (k+1)%4;
      face([border[k],border[j],panel[j],panel[k]], paints[k]);
    }
  }

  function finish() {
    const geo = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }
  return { face, frame, finish };
}

function geometry(w, d) {
  const key = w + 'x' + d;
  if (decks.has(key)) return decks.get(key);
  const { face, frame, finish } = servicePanels();
  const small = Math.min(w,d) <= 1, panelled = Math.min(w,d) >= 5;
  const cut = small ? .11 : .24;
  const x = w/2 - .004, z = d/2 - .004, u = x-cut, v = z-cut;
  // Curvature is applied at vertices. On the tightest planet, a 2.3 m
  // square loses at most 11.2 mm at its centre. Keep the rims on that grid.
  const nx = Math.ceil(2*u / 2.3), nz = Math.ceil(2*v / 2.3);
  // Work around each straight side and the mitre that follows it. The
  // buried footing, reveal, rail and deck share edges even at the clips.
  for (const sign of [-1,1]) for (const cross of [false,true]) {
    const span = cross ? v : u, side = cross ? x : z, n = cross ? nz : nx;
    const p = (a,b,y) => cross ? [sign*b,y,-sign*a] : [sign*a,y,sign*b];
    for (let i = 0; i <= n; i++) {
      const corner = i === n;
      const a = span*(2*i/n-1), b = span*(2*(i+1)/n-1);
      const latch = !small && !corner && (i === 0 || i === n-1);
      const centre = n === 1 ? 0 : i === 0 ? a+.256 : b-.256;
      const pair = (inset,y) => [p(a,side-inset,y), corner ?
        p(span+cut-inset,side-cut,y) : p(b,side-inset,y)];
      let [left,right] = pair(.066,-2.97);
      face([[0,-2.97,0],right,left],0x58473d);
      function band(inset,y,paint,upper = paint) {
        const [l,r] = pair(inset,y);
        if (corner && inset === cut) face([left,right,l],paint);
        else face([left,right,r,l],paint,upper);
        left = l;
        right = r;
      }
      // Large slabs expose precast panels on hillsides. Small equipment
      // has a single footing, stained with regolith at the bottom.
      if (panelled) band(.066,-1.12,0x503d37,0x795748);
      if (!panelled || corner) band(.066,-.215,0x594036,corner ? 0x51463e : 0x896c59);
      else {
        const [l,r] = pair(.066,-.215);
        const panel = [p(a+.034,side-.043,-1.09),p(b-.034,side-.043,-1.09),
          p(b-.034,side-.043,-.262),p(a+.034,side-.043,-.262)];
        frame([left,right,r,l],panel,[0x694836,0x524039,0x413634,0x725b4c]);
        if (latch) {
          // Cast lifting sockets directly below the outer deck locks.
          const slot = (w,h,inset) => [p(centre-w,side-inset,-.38-h),p(centre+w,side-inset,-.38-h),
            p(centre+w,side-inset,-.38+h),p(centre-w,side-inset,-.38+h)];
          const border = slot(.112,.036,.043), hole = slot(.092,.018,.069);
          frame(panel,border,Array(4).fill(i%2 ? 0x8f7460 : 0x89705e));
          frame(border,hole,[0xa68d78,0x5c514a,0x433933,0x67534b]);
          face(hole,0x433735,0x2b2929);
        } else face(panel,0x805744,i%2 ? 0x9a8571 : 0x94816e);
        left = l;
        right = r;
      }
      band(.066,-.146,0x342e2d);
      band(0,-.102,0x584d44);
      band(0,-.014,corner ? 0x9d4e31 : 0x565451);
      band(.036,.024,corner ? 0xd7894a : 0xaaa394);
      const rail = small ? .069 : .137;
      if (latch) {
        // Recess the cam latches directly into the curved shoulder.
        const [l,r] = pair(rail,.024);
        const tab = [p(centre-.102,side-.057,.021),p(centre+.102,side-.057,.021),
          p(centre+.102,side-.116,.021),p(centre-.102,side-.116,.021)];
        frame([left,right,r,l],tab,[0x655b53,0x6c6259,0x63574e,0x6e645a]);
        face(tab,0x88562e,0xdb9a53);
        left = l;
        right = r;
      } else band(rail,.024,corner ? 0xa65b36 : 0x766c60);
      band(rail+.018,.017,0x343135);
      band(cut,.021,corner ? 0x736250 : 0x83776a);
    }
  }
  // Narrow bevels form real expansion joints. Keep the bed under the
  // machines simple, with just a slight change of finish between panels.
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const panel = (inset,y) => {
      const a = u*(2*i/nx-1)+inset, b = u*(2*(i+1)/nx-1)-inset;
      const c = v*(2*j/nz-1)+inset, d = v*(2*(j+1)/nz-1)-inset;
      return [[a,y,d],[b,y,d],[b,y,c],[a,y,c]];
    };
    const plate = panel(.013,.029);
    frame(panel(0,.021),plate,[0x574f46,0x6e6258,0x9e907e,0x403b38]);
    face(plate,(i+j)%3 === 0 ? 0x82786c : 0x8a7d70);
  }
  const geo = finish();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  decks.set(key, geo);
  return geo;
}

export function foundation([width, depth]) {
  const mat = pbr(0xffffff, 'paint', { vertexColors: true, roughness: .81, metalness: .15 });
  const deck = new Mesh(geometry(width, depth), mat);
  deck.name = 'plinth';
  deck.receiveShadow = true;
  deck.userData.noContact = true;
  return deck;
}
