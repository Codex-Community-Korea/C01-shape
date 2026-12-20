import { Box3, DynamicDrawUsage, MathUtils } from 'three';
import { habitatSections } from './habitat-shell.js';

const { smoothstep } = MathUtils;
const inProgress = new WeakMap();

// The contact grid and world wrap use the original root transform. Move just
// the visible parts, keeping one draw per material and the shared kit intact.
function unpack(group) {
  const parts = [];
  for (const mesh of group.children) {
    const source = mesh.geometry, sections = habitatSections(source);
    if (!sections && mesh.name !== 'inflatable-vault') continue;
    const g = mesh.geometry = source.clone();
    g.attributes.position.setUsage(DynamicDrawUsage);
    g.attributes.normal.setUsage(DynamicDrawUsage);
    // Conservative through the whole lift, including the folded whip.
    g.boundingBox = new Box3().setFromBufferAttribute(source.attributes.position);
    g.boundingBox.expandByScalar(.85);
    g.boundingBox.min.y = -2.2;
    parts.push({ mesh, source, sections });
  }
  inProgress.set(group, parts);
  return parts;
}

// The pressure blanket is packed like a bellows between the sill and crown.
// Bake that shape once. The shared final normals close the lathe seam and
// keep the degenerate triangles at the centre of the floor well defined.
let folded;
function fold(source) {
  const g = source.clone(), p = g.attributes.position;
  const rows = source.parameters.points.length;
  for (let i = 0; i < p.count; ++i) {
    const y = p.getY(i);
    if (y < .6 || y > 3.7 || (i % rows) % 2 === 0) continue;
    p.setXYZ(i, p.getX(i) * .86, y, p.getZ(i) * .86);
  }
  g.computeVertexNormals();
  for (let i = 0; i < p.count; ++i) {
    if (i < rows || i >= p.count-rows || p.getY(i) < .3)
      g.attributes.normal.copyAt(i, source.attributes.normal, i);
  }
  return g.attributes;
}

function inflate(g, source, e) {
  folded ??= fold(source);
  const { position, normal } = g.attributes;
  const p = source.attributes.position, n = source.attributes.normal;
  for (let i = 0; i < p.count; ++i) {
    const tension = smoothstep(e, .015, .2 + .05 * p.getY(i));
    for (let j = i*3; j < i*3 + 3; ++j) {
      position.array[j] = MathUtils.lerp(folded.position.array[j], p.array[j], tension);
      normal.array[j] = MathUtils.lerp(folded.normal.array[j], n.array[j], tension);
    }
  }
  position.needsUpdate = normal.needsUpdate = true;
}

// Both ends of the whip follow the roof until the last latch seats.
function antenna(g, source, start, end, e, height) {
  const angle = 1.46 * (1 - smoothstep(e, .58, .92)) -
    .04 * (smoothstep(e, .8, .92) - smoothstep(e, .92, 1));
  const s = Math.sin(angle), c = Math.cos(angle);
  const { position, normal } = g.attributes;
  const p = source.attributes.position, n = source.attributes.normal;
  for (let i = start; i < end; ++i) {
    const x = p.getX(i) - 1.68, y = p.getY(i) - 3.505;
    position.setXYZ(i, 1.68 + c*x + s*y, 3.505*height + c*y - s*x, p.getZ(i));
    normal.setXYZ(i, c*n.getX(i) + s*n.getY(i), c*n.getY(i) - s*n.getX(i), n.getZ(i));
  }
  normal.clearUpdateRanges();
  normal.addUpdateRange(start * 3, (end - start) * 3);
  normal.needsUpdate = true;
}

function lift({ mesh, sections, source }, e, height) {
  mesh.scale.y = 1 / height;
  const g = mesh.geometry;
  const dst = g.attributes.position, src = source.attributes.position;
  for (const { name, start, end, centre } of sections) {
    if (name === 'sill') continue;
    let y = 0, z = 0, scale = 1;
    if (name === 'antenna') {
      antenna(g, source, start, end, e, height);
      continue;
    } else if (name === 'bay') {
      // Open the gasket around its own centre. Sliding radially through the
      // curved blanket would slice into the glass as the wall fills.
      scale = height * (.09 + .91 * smoothstep(e, .1, .38));
      y = centre * (height - scale);
    } else if (name === 'cap') y = (height - 1) * 4.06;
    else if (name === 'collar') y = (height - 1) * 3.44;
    else if (name === 'tanks') {
      y = -1.6 * (1 - smoothstep(e, .19, .64));
      z = .085 * (1 - smoothstep(e, .55, .81));
    } else {
      // Raise each rigid lock from its well before sliding it up to the
      // fixed threshold. The stripe, panes and task light travel as a unit.
      const t = e - (name === 'right' ? .12 : 0);
      y = -2.19 * (1 - smoothstep(t, .045, .48));
      z = -.33 * (1 - smoothstep(t, .44, .74));
    }
    for (let i = start; i < end; ++i)
      dst.setXYZ(i, src.getX(i), src.getY(i)*scale + y, src.getZ(i) + z);
  }
  dst.needsUpdate = true;
}

export function deployHabitat(group, e) {
  const parts = inProgress.get(group);
  if (e >= 1 && !parts) return;
  const deck = group.getObjectByName('plinth');
  const height = group.scale.y;
  if (deck) deck.scale.y = e >= 1 ? 1 : 1 / height;
  for (const part of parts ?? unpack(group)) {
    const { mesh, source, sections } = part;
    if (mesh.geometry === source) continue;
    if (e >= 1 || (!sections && e >= .41)) {
      mesh.geometry.dispose();
      mesh.geometry = source;
      mesh.scale.y = 1;
    } else if (sections) lift(part, e, height);
    else inflate(mesh.geometry, source, e);
  }
  if (e >= 1) inProgress.delete(group);
}
