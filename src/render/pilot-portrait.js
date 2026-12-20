import * as T from 'three';

const xScale = .00096;
const lidArc = t => (1.02 - t * t)**.72;
const lidCenter = t => 149 + 1.4 * t;
const cornea = y => ((y - 149) / 17)**2;

// Sculpt in millimetres around the suit's neck pivot, looking along +Z.
// All surfaces share the suit finish and one index buffer, including the eyes.
export function pilotPortrait(skin, hair) {
  const positions = [], colors = [], finishes = [], indices = [];
  const tint = (color, amount) => new T.Color(color).multiplyScalar(amount);
  const mix = (a, b, t) => new T.Color(a).lerp(new T.Color(b), t);
  const { sin, cos, PI, abs, exp } = Math;
  const soft = t => exp(-t * t);
  // Closed rings share the seam. Cap the first ring with a fan where it is
  // exposed. Open strips follow the curved face from left to right.
  function strip(n, rows, sample, shape = 'ring') {
    const loop = shape !== 'open';
    const start = positions.length / 3, width = loop ? n : n + 1;
    for (const [j, row] of rows.entries()) for (let i = 0; i < width; i++) {
      const [x, y, z, dye, roughness = .81] = sample(i / n * (loop ? 2 * PI : 1), row, i);
      // Set the face back inside the tapered coupling as the helmet lifts.
      // The cowl still flares fully into the fixed neck ring below it.
      const inset = T.MathUtils.smoothstep(y, -15, 32);
      positions.push(x * xScale, y * .001, (z - (21 + .18 * z) * inset) * .001);
      new T.Color(dye).toArray(colors, colors.length);
      finishes.push(roughness, 0);
      if (shape === 'cap' && !j && i > 1) indices.push(start, start + i, start + i - 1);
      if (j && i < n) {
        const a = start + j * width + i, b = start + j * width + (i + 1) % width;
        indices.push(a - width, b - width, a, a, b - width, b);
      }
    }
    return start;
  }

  // Folded pressure seal rises at the nape and rolls under the jaw.
  strip(16, [
    [88, -40, 0x243039], [88, -14, 0x374651], [79, -1, 0x455661], [71, 2, 0x1c2630],
    [74, 8, 0x34444e], [71, 12, 0x455867], [68, 13, 0x1c2630], [65, 18, 0x293847],
    [61, 22, 0x4a5c66], [55, 23, 0x19242d], [50, 23, tint(skin, .5)],
    [53, 68, tint(skin, .63)], [61, 99, tint(skin, .7)],
  ], (a, [r, y, color]) => [r * sin(a), y + (1 - cos(a)) * 12, r * .92 * cos(a) - 8, color]);

  // Each course controls the jaw width, ear plane, cheek and nasal bridge.
  const head = [
    [32, 21, 43, 75], [38, 39, 30, 87], [52, 56, 20, 93], [69, 69, 8, 94],
    [82, 78, 2, 96], [97, 84, -4, 95], [105, 87, -7, 94, 4], [110, 89, -9, 95, 14],
    [117, 91, -11, 96, 18], [125, 93, -12, 96, 15], [138, 94, -13, 94, 9],
    [151, 94, -13, 93, 6], [167, 94, -13, 98, 2], [189, 93, -12, 99],
    [209, 83, -11, 92], [235, 52, -10, 57],
  ];
  function depth([y, r, base, front, bridge = 0], x) {
    return base + (front - base) * Math.max(0, 1 - (x / r)**2)**.43 +
      bridge * soft(x / 13) + 4 * soft((abs(x) - 12) / 6) * soft((y - 113) / 6);
  }
  function surface(x, y) {
    const hi = head.findIndex(row => row[0] >= y), lo = hi - 1;
    const t = (y - head[lo][0]) / (head[hi][0] - head[lo][0]);
    return T.MathUtils.lerp(depth(head[lo], x), depth(head[hi], x), t);
  }
  // Concentrate vertices on the bridge and the planes around the eyes.
  const angles = [0, .075, .16, .28, .42, .59, .79, 1.03, 1.3, PI / 2, 1.98, 2.55, PI];
  const sides = 2 * (angles.length - 1);
  strip(sides, head, (_, row, i) => {
    const [y, r, base] = row;
    // Put the base fan behind the jaw so it leaves the chin normals smooth.
    const k = i - sides / 2, a = Math.sign(k) * angles[abs(k)], x = r * sin(a);
    const z = abs(a) < PI / 2 ? depth(row, x) : base + r * cos(a);
    const cheek = soft((abs(x) - 52) / 24) * soft((y - 122) / 20);
    const socket = soft((abs(x) - 38) / 23) * soft((y - 153) / 14);
    const shade = 1 - .3 * socket - .33 * soft((y - 35) / 17) - .26 * soft((y - 212) / 22);
    return [x, y, z, tint(mix(skin, 0xca5d4c, .26 * cheek), shade)];
  }, 'cap');

  const eyes = [];
  for (const side of [-1, 1]) {
    strip(10, [[.22, 96, .49], [.52, 99, .59], [.8, 105, .94], [1, 98, .89], [.95, 82, .64]],
      (a, [r, x, c]) => [side * x + r * 4 * sin(a), 129 + r * 24 * cos(a),
        -5 - r * (side * 15 * sin(a) + 6 * cos(a)), tint(skin, c)], 'cap');
    // Almond-shaped lids and foreshortened irises share a shallow cornea.
    const eye = (x, y, lift, color) => [x, y, surface(x, y) + lift +
      4 * (1 - ((abs(x) - 37) / 23)**2 - cornea(y)), color, .47];
    const lid = (u, [h, c, lift = 1.1]) => {
      const t = side * (u * 2 - 1);
      return eye(side * (37 + 22 * t), lidCenter(t) + h * lidArc(t), lift, c);
    };
    const white = strip(10, [[-7.5, 0xe2bfae], [0, 0xf5e5cf], [9, 0xd0b8a4]], lid, 'open');
    const upper = strip(10, [[9, 0x271b1e, 2.8], [12.7, hair, 1.5]], lid, 'open');
    const lower = strip(10, [[-9.8, 0xad624e], [-7.5, 0x633932]], lid, 'open');
    const iris = strip(12, [[.52, 0x160f12], [.67, 0x834626], [.86, 0x64301d], [1, 0x261a1a]],
      (a, [r, color]) => eye(side * 35 + r * 10.5 * sin(a), 150.5 + r * 9.6 * cos(a), 2.1,
        tint(color, 1 - .56 * cos(a))), 'cap');
    strip(8, [1], a => eye(side * 35 - 3 + 2.3 * sin(a), 153 + 2.5 * cos(a),
      3.3, tint(0xfff6d7, 1.7)), 'cap');
    const brow = strip(7, [-1, 1], (u, v) => {
      const t = side > 0 ? u : 1 - u, x = side * (14 + 48 * t);
      const thickness = .7 + 2.55 * sin(t * PI)**.45 + .4 * sin(2 * t * PI);
      const y = 172 + side + 5.5 * sin(t * PI) - 5 * t + v * thickness;
      return [x, y, surface(x, y) + 1.4, hair];
    }, 'open');
    eyes.push({ white, upper, lower, iris, brow, end:positions.length / 3 });
    strip(8, [1], a => {
      const x = side * 9 + 3.3 * sin(a), y = 109 + 1.45 * cos(a);
      return [x, y, surface(x, y) + 1.2, tint(skin, .34)];
    }, 'cap');
  }

  // A small upward turn at the corners leaves the lips relaxed.
  const lip = strip(12, [[-5, 0xb9715c], [-2, 0xce7961], [-1, 0x763f32], [1, 0x4f2d2c], [3.7, 0xa56050]],
    (u, [h, c]) => {
      const t = u * 2 - 1, x = t * 28;
      const y = 81 + t * t * 4 + .8 * t + h * (1.1 - t * t);
      return [x, y, surface(x, y) + .5 + (2 - .5 * abs(h)) * (1 - t * t), c];
    }, 'open');
  const end = positions.length / 3;

  // Taper from sideburns to crown. Wind the ridges back into the part.
  strip(24, [.98, .84, .66, .48, .28, .12, 0, -.05], (phi, t) => {
    const a = -phi, front = cos(a);
    const edge = 142 + 60 * front + 2 * sin(7 * a) +
      14 * soft((front - .05) / .16) - 35 * soft((front - .29) / .15);
    const y = t < 0 ? edge + 5 : edge + (281 - edge) * sin(t * PI / 2);
    const sweep = cos(a * 8 + 5 * t);
    const width = t < 0 ? 75 : 104 + 5 * soft((y - 111) / 33) * Math.max(0, -front);
    const r = width * Math.sqrt(1 - ((y - 170) / 112)**2) + 2.2 * sweep;
    return [r * sin(a) - t * 5, y, -12 + r * 1.11 * front, tint(hair, .97 + .37 * sweep)];
  }, 'cap');
  function lock(width, points) {
    const path = new T.CatmullRomCurve3(points.map(p => new T.Vector3(...p)));
    strip(7, [.01, .12, .24, .36, .49, .62, .75, .88, .99], (a, t) => {
      const p = path.getPoint(t), d = path.getTangent(t);
      const r = width * sin(t * PI)**.53;
      return [p.x + r * sin(a) * d.y, p.y - r * sin(a) * d.x, p.z + r * cos(a),
        tint(hair, .69 + .95 * cos(a - .64)**2 + .9 * sin(t * PI))];
    });
  }
  lock(25, [[41, 226, 26], [7, 259, 39], [-51, 248, 37], [-92, 182, 10]]);
  lock(23, [[47, 219, 55], [-6, 240, 74], [-59, 219, 67], [-86, 163, 39]]);
  lock(14, [[38, 219, 78], [2, 214, 94], [-45, 201, 88], [-81, 170, 47]]);
  lock(21, [[23, 224, 63], [57, 234, 64], [83, 207, 44], [84, 148, 18]]);

  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('suitFinish', new T.Float32BufferAttribute(finishes, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.userData.portrait = { eyes, lip, end };
  return geometry;
}

// Only the cinematic needs a mutable copy. The helmet and the shared pilot
// mesh stay intact. Retracting the cornea leaves the shaded orbital skin.
export function firstBreathExpression(face) {
  const mesh = face.children.find(o => o.geometry?.userData.portrait);
  if (!mesh) return;
  const original = mesh.geometry, posed = original.clone();
  const { eyes, lip, end } = original.userData.portrait;
  const base = original.attributes.position;
  const pos = posed.attributes.position.setUsage(T.DynamicDrawUsage);
  const start = eyes[0].white;
  let lastBlink, lastSmile;
  mesh.geometry = posed;

  function closeEye({ white, upper, lower, iris, brow, end }, blink) {
    const cover = T.MathUtils.smoothstep(blink, .81, 1);
    for (let i = white; i < brow; i++) {
      const x = Math.abs(base.getX(i) / xScale), y = base.getY(i) * 1000;
      const u = (x - 37) / 22, arc = lidArc(u);
      let h, retreat;
      if (i >= upper && i < iris) {
        // The upper lash travels most of the way and overlaps the lower one.
        h = y + (i < lower ? -15.2 : 2) * arc * blink;
        retreat = (i < lower ? 4.3 : 1.7) * arc * blink;
      } else {
        // Clip the iris and its glint at the lashes. Tuck the last sliver
        // behind the cheek to keep a clean seam when seen from below.
        const seam = lidCenter(u) - 5.5 * arc, opening = (1 - blink) * arc;
        const visible = T.MathUtils.clamp(y, seam - 2 * opening, seam + 14.5 * opening);
        const cut = (y - visible) * Math.min(1, blink * 8);
        h = y - .96 * cut;
        retreat = 2 * blink + .38 * Math.abs(cut) + 8 * cover;
      }
      const curve = 4 * (cornea(y) - cornea(h));
      pos.setY(i, h * .001);
      pos.setZ(i, base.getZ(i) + (curve - retreat) * .00082);
    }
    for (let i = brow; i < end; i++) {
      pos.setY(i, base.getY(i) - blink * .0017);
      pos.setZ(i, base.getZ(i) - blink * .00036);
    }
  }

  return {
    pose(blink, smile) {
      if (blink === lastBlink && smile === lastSmile) return;
      if (blink !== lastBlink) for (const eye of eyes) closeEye(eye, blink);
      for (let i = lip; i < end; i++) {
        const u = base.getX(i) / (28 * xScale);
        pos.setX(i, base.getX(i) + u * smile * .0018);
        pos.setY(i, base.getY(i) + u * u * smile * .003);
        pos.setZ(i, base.getZ(i) - u * u * smile * .00067);
      }
      lastBlink = blink;
      lastSmile = smile;
      if (!pos.updateRanges.length) pos.addUpdateRange(start * 3, (end - start) * 3);
      pos.needsUpdate = true;
    },
    restore() {
      mesh.geometry = original;
      posed.dispose();
    },
  };
}
