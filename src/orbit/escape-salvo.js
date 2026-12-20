import * as T from 'three';

const {PI, sin, cos, max, min} = Math;
const bead = new T.IcosahedronGeometry(1, 1);
const white = new T.Color(0xfff4d5);
const palette = {dart:0xff4522, mantis:0x36ff83, sky:0x379bff, space:0xee52ff,
  bell:0xffbc38, ray:0x34e9ff};
const forward = new T.Vector3(0, 0, 1);
const ringSteps = 32, pathSteps = 16, orbitSteps = 16;
export const lockDepth = 85;

// The three darts close on a single lock. Every other projectile has its
// own footprint. The same endpoints drive steering cues, flight and damage.
export function createSalvo(scene, g, m) {
  const dart = m.kind === 'dart', scythe = m.kind === 'mantis', nova = m.kind === 'space';
  const bell = m.kind === 'bell', ray = m.kind === 'ray';
  const shots = bell || ray ? 1 : nova ? 5 : scythe ? 2 : 3;
  const span = ray ? 2.5 * m.radius : 0;
  const end = new T.Vector3();
  function target(i, volley) {
    const r = m.radius, side = i === 1 ? -1 : 1;
    end.set(m.lockX, m.lockY, g.p.z);
    if (ray) return .58 * r;
    if (scythe) {
      end.x += side * .38 * r;
      end.y += side * m.side * .19 * r;
      return .86 * r;
    }
    if (!i || dart) return r;
    if (nova) {
      // The arms finish diagonally, leaving the four axial exits clear.
      const angle = (i - 1) * PI / 2 + PI / 4 + .21 * sin(volley * 2.3);
      end.x += cos(angle) * 1.8 * r;
      end.y += sin(angle) * 1.8 * r;
      return .48 * r;
    }
    end.x += side * 1.43 * r;
    end.y += (volley % 2 ? -.68 : .68) * r;
    return .52 * r;
  }
  // Test all lobes before awarding a near miss. Grazing one arm while
  // inside another is still a direct hit.
  function clearance() {
    let gap = Infinity;
    for (let i = 0; i < (dart ? 1 : shots); i++) {
      const radius = target(i, m.attacks);
      // A horizontal wave hits within a capsule around its central segment.
      const dx = max(0, Math.abs(g.p.x - end.x) - span), dy = g.p.y - end.y;
      gap = min(gap, Math.hypot(dx, dy) - radius);
    }
    return gap;
  }

  // One line buffer for the lock rings and flight paths, one instanced
  // batch for the charge, blades, projectiles and their tapered tails.
  const tint = new T.Color(palette[m.kind]);
  const options = {transparent:true, depthWrite:false, toneMapped:false, fog:false};
  const sparks = new T.InstancedMesh(bead, new T.MeshBasicMaterial({
    ...options, blending:T.AdditiveBlending
  }), 12 * shots + 1);
  sparks.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const lines = new T.BufferGeometry();
  const segments = shots * (ringSteps + pathSteps + (nova ? orbitSteps : 0));
  const positions = new T.BufferAttribute(new Float32Array(6 * segments), 3);
  const outlines = new Uint16Array(dart ? 1 : shots);
  const projected = new T.Vector3();
  // Reuse the exact vertices that outline the lock in 3D, including the
  // capsule ends and every outer lobe. Only the imminent attack is shaded.
  function shade(c, camera, width, height) {
    if (!guides.visible || !m.warning) return;
    c.beginPath();
    for (const first of outlines) {
      for (let j = 0; j < ringSteps; j++) {
        projected.fromBufferAttribute(positions, first + 2 * j).applyMatrix4(camera.matrixWorldInverse);
        if (projected.z >= -camera.near) return;
        projected.applyMatrix4(camera.projectionMatrix);
        const x = width * .5 * (1 + projected.x), y = height * .5 * (1 - projected.y);
        if (j) c.lineTo(x, y);
        else c.moveTo(x, y);
      }
      c.closePath();
    }
    c.fill();
    c.stroke();
  }
  lines.setAttribute('position', positions.setUsage(T.DynamicDrawUsage));
  const guides = new T.LineSegments(lines, new T.LineBasicMaterial({...options, color:tint}));
  guides.frustumCulled = sparks.frustumCulled = false;
  scene.add(guides, sparks);
  function clear() {
    guides.visible = sparks.visible = false;
  }
  clear();

  let points = 0;
  function line(a, b) {
    positions.setXYZ(points++, a.x, a.y, a.z);
    positions.setXYZ(points++, b.x, b.y, b.z);
  }
  const pose = new T.Object3D(), dir = new T.Vector3();
  function spark(a, width, color, b = null) {
    pose.position.copy(a);
    pose.scale.setScalar(width);
    pose.quaternion.identity();
    if (b) {
      dir.subVectors(b, a);
      pose.position.lerp(b, .5);
      pose.scale.z += dir.length() * .5;
      pose.quaternion.setFromUnitVectors(forward, dir.normalize());
    }
    pose.updateMatrix();
    sparks.setMatrixAt(sparks.count, pose.matrix);
    sparks.setColorAt(sparks.count++, color);
  }

  const a = new T.Vector3(), b = new T.Vector3(), head = new T.Vector3();
  function path(out, i, u) {
    out.lerpVectors(m.core, end, u);
    const bend = sin(PI * u) * m.radius;
    if (bell) {
      out.y += bend * .64;
    } else if (scythe) {
      const wing = i ? 1 : -1;
      out.x -= wing * bend * 1.55;
      out.y += wing * bend * (1 - 2 * u) * m.side;
    } else if (dart) {
      out.x += (i - 1) * bend * .32;
      out.y += (i - 1) * bend * .46 * m.side;
    } else if (nova && i) {
      const turn = (1 - u) * PI * 1.22;
      const x = end.x - m.lockX, y = end.y - m.lockY;
      out.x += u * (x * (cos(turn) - 1) - y * sin(turn));
      out.y += u * (y * (cos(turn) - 1) + x * sin(turn));
    } else if (i) {
      out.x += (i === 1 ? -1 : 1) * bend * .36;
    }
    return out;
  }

  function blade(i, size) {
    // A bright hooked edge sweeps across its twin just before impact.
    const side = i ? 1 : -1;
    for (let k = -3; k <= 3; k++) {
      const u = k / 3;
      b.copy(head);
      b.x += side * size * (u * u * 2.7 - 1);
      b.y += size * u * 3.7;
      b.z -= size * u * u * 2;
      if (k > -3) spark(a, size * (.6 - .15 * Math.abs(k - .5)), tint, b);
      a.copy(b);
    }
  }

  function projectile(i, u, size) {
    if (bell) {
      size *= 1.85;
    } else if (ray) {
      // Six links leave room for the charge, two core beads and four tails.
      // The crest flattens onto the warned segment at impact.
      const width = span * (.25 + .75 * u);
      for (let j = -3; j <= 3; j++) {
        b.set(head.x + width * j / 3,
          head.y + m.radius * .34 * (1 - u) * sin(j * 1.45 - u * 7),
          head.z - Math.abs(j) * (1 - u) * size * 1.4);
        if (j > -3) spark(a, size * .74, tint, b);
        a.copy(b);
      }
    } else if (dart) {
      // A white-hot needle with two swept scarlet barbs.
      path(a, i, max(0, u - .085));
      spark(head, .44 * size, white, a);
      for (let side = -1; side <= 1; side += 2) {
        b.copy(a);
        b.x += side * size * 1.75;
        b.y += side * size * m.side;
        spark(head, .33 * size, tint, b);
      }
    } else if (scythe) {
      blade(i, size);
    } else if (nova) {
      // A tilted elliptical orbit makes even the central shell identifiable.
      const tilt = i + u * PI, x = cos(tilt), y = sin(tilt);
      for (let j = 0; j <= orbitSteps; j++) {
        const angle = j * 2 * PI / orbitSteps;
        const major = size * 2.1 * cos(angle), minor = size * .8 * sin(angle);
        b.set(head.x + major * x - minor * y, head.y + major * y + minor * x,
          head.z + size * 1.6 * sin(angle));
        if (j) line(a, b);
        if (j === 0 || j === orbitSteps / 2) spark(b, size * .31, tint);
        a.copy(b);
      }
    } else {
      // Forked lightning on each of the storm fan's three bolts.
      for (let side = -1; side <= 1; side += 2) {
        a.copy(head);
        for (let k = 1; k <= 3; k++) {
          b.set(head.x + side * size * (k === 2 ? .72 : k),
            head.y + side * size * (k === 1 ? -.48 : k === 2 ? 1 : .55),
            head.z - k * size * .55);
          spark(a, size * (.44 - .09 * k), tint, b);
          a.copy(b);
        }
      }
    }
    spark(head, size, tint);
    spark(head, size * .56, white);
  }

  // All animation phases come from the recorded encounter. A flash is
  // rendered after the counter has advanced, using the preceding pattern.
  function render() {
    const flash = min(1, m.flash / .15);
    if (m.stagger > 0 || (!m.warning && !flash)) return clear();
    const t = flash ? 1 : m.warning, volley = m.attacks - (flash ? 1 : 0);
    const charge = min(1, t / .42);
    guides.visible = sparks.visible = true;
    guides.material.opacity = flash ? .76 * flash : .17 + .45 * t;
    sparks.material.opacity = flash || 1;
    sparks.count = points = 0;
    if (!flash) spark(m.core, m.radius * (.04 + .14 * charge) * (1.1 - .8 * t), tint);
    for (let i = 0; i < shots; i++) {
      const radius = target(i, volley);
      if (!dart || i === 0) outlines[i] = points;
      if (ray) {
        // Two straight sides and two semicircles share the usual 32 segments.
        const steps = ringSteps / 2 - 1;
        a.set(end.x - span, end.y - radius, end.z - lockDepth);
        for (let side = 1; side >= -1; side -= 2) {
          for (let j = 0; j <= steps; j++) {
            const angle = PI * j / steps;
            b.set(end.x + side * (span + sin(angle) * radius),
              end.y - side * cos(angle) * radius, a.z);
            line(a, b);
            a.copy(b);
          }
        }
      } else if (!dart || i === 0) {
        // Project the exact XY damage footprint onto the HUD lock plane.
        a.set(end.x + radius, end.y, end.z - lockDepth);
        for (let j = 1; j <= ringSteps; j++) {
          const angle = j * 2 * PI / ringSteps;
          b.set(end.x + cos(angle) * radius, end.y + sin(angle) * radius, a.z);
          line(a, b);
          a.copy(b);
        }
      }
      const launch = .42 + (dart ? i * .11 : 0);
      const u = max(0, (t - launch) / (1 - launch));
      path(head, i, u);
      if (u < 1) {
        a.copy(head);
        for (let j = 1; j <= pathSteps; j++) {
          path(b, i, u + (1 - u) * j / pathSteps);
          line(a, b);
          a.copy(b);
        }
      }
      if (!u) continue;
      const size = radius * (dart ? .105 : .16) * (flash ? 1 + (1 - flash) * 2 : 1);
      projectile(i, u, size);
      a.copy(head);
      for (let j = 1; j <= 4; j++) {
        path(b, i, max(0, u - .055 * j));
        spark(a, size * (5 - j) * .12, tint, b);
        a.copy(b);
        if (u <= .055 * j) break;
      }
    }
    lines.setDrawRange(0, points);
    positions.needsUpdate = sparks.instanceMatrix.needsUpdate = sparks.instanceColor.needsUpdate = true;
  }
  return {render, clearance, clear, shade};
}
