import * as T from 'three';
import { ParametricGeometry } from 'three/addons/geometries/ParametricGeometry.js';

// Each profile describes a closed garment between joints. The optional third
// coordinate is the fold height, with the fourth darkening recessed stitches.
// Moving whole courses of fabric keeps the folds continuous around the limb.
export function pressureFabric(rows, sides) {
  const geometry = new T.LatheGeometry(rows.map(([r, y]) => new T.Vector2(r, y)), sides);
  const { position } = geometry.attributes;
  const color = new T.BufferAttribute(new Float32Array(3 * position.count), 3);
  const count = rows.length;
  for (let c = 0; c <= sides; c++) {
    const a = 2 * Math.PI * (c % sides) / sides;
    for (let row = 0; row < count; row++) {
      const [r, y, fold = 0, shade = 1] = rows[row];
      const i = c * count + row;
      const bias = a + y * 9;
      const slope = Math.sin(bias) * 0.68 + Math.cos(2 * bias + 0.7) * 0.32;
      const radius = r + fold * 0.23 * Math.sin(3 * a - y * 12);
      position.setXYZ(i, radius * Math.sin(a), y + fold * slope, radius * Math.cos(a));
      color.setXYZ(i, shade, shade, shade);
    }
  }
  geometry.setAttribute('color', color);
  // Drop the collapsed half of each quad at the two closed ends.
  const indices = [];
  for (let c = 0; c < sides; c++) {
    for (let i = 0; i < count - 1; i++) {
      const a = c * count + i, b = a + count;
      if (rows[i][0]) indices.push(a, b, a + 1);
      if (rows[i + 1][0]) indices.push(b, b + 1, a + 1);
    }
  }
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  // The duplicated UV seam shares a normal. The end poles have no UV seam
  // but some of their degenerate lathe triangles have no normal at all.
  const normal = geometry.attributes.normal;
  const a = new T.Vector3(), b = new T.Vector3();
  for (let i = 0; i < count; i++) {
    if (!rows[i][0]) {
      for (let c = 0; c <= sides; c++) normal.setXYZ(c * count + i, 0, i ? 1 : -1, 0);
      continue;
    }
    const end = sides * count + i;
    a.fromBufferAttribute(normal, i).add(b.fromBufferAttribute(normal, end)).normalize();
    normal.setXYZ(i, a.x, a.y, a.z);
    normal.setXYZ(end, a.x, a.y, a.z);
  }
  return geometry;
}

// Wrap embroidered tabs and load straps over the actual faceted chest. The
// projection runs once for the shared garment, before the joints start moving.
export function chestPanel(chest, width, height, project) {
  const tab = new T.PlaneGeometry(1, 1, width, height);
  const { position, uv } = tab.attributes;
  const probe = new T.Raycaster(new T.Vector3(), new T.Vector3(0, 0, -1));
  const surface = new T.Mesh(chest.geometry, chest.material);
  surface.position.copy(chest.position);
  surface.rotation.copy(chest.rotation);
  surface.scale.copy(chest.scale);
  surface.updateMatrixWorld();
  for (let i = 0; i < position.count; i++) {
    const [px, py] = project(uv.getX(i), uv.getY(i));
    probe.ray.origin.set(px, py, 1);
    const hit = probe.intersectObject(surface, false)[0];
    position.setXYZ(i, px, py, hit.point.z + 0.002);
  }
  tab.computeVertexNormals();
  return tab;
}

// The crew's dye runs in one tapered panel from the brow down to the nape.
export function crownPanel() {
  return new ParametricGeometry((u, v, out) => {
    const a = (u - 0.5) * (0.32 + 0.44 * v);
    const b = 0.696 - 2.595 * v + 0.09 * (2 * u - 1) ** 4;
    out.set(0.145 * Math.sin(a), 0.165 + 0.168 * Math.cos(a) * Math.cos(b),
      -0.006 + 0.148 * Math.cos(a) * Math.sin(b));
  }, 4, 16);
}

// The gold film is lighter at the brow and darker at the chin. The scene
// environment and clearcoat still supply the moving reflection and sun glint.
export function visorFilm() {
  const w = 128, h = 64, pixels = new Uint8Array(w * h * 4);
  const bronze = new T.Color(0x7d3e21), gold = new T.Color(0xefab54);
  const sky = new T.Color(0xaeccd3), glint = new T.Color(0xfff3ce);
  const tint = new T.Color();
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const u = i / (w - 1), v = j / (h - 1);
      const x = u * 2 - 1, arc = v + x * x * 0.17;
      const band = Math.exp(-(((arc - 0.76) / 0.067) ** 2));
      const flash = Math.exp(-(((u - 0.30) / 0.185) ** 2 + ((arc - 0.83) / 0.026) ** 2));
      tint.copy(bronze).lerp(gold, T.MathUtils.smoothstep(arc, 0.16, 0.7))
        .lerp(sky, T.MathUtils.smoothstep(arc, 0.74, 1.08))
        .lerp(glint, 0.22 * band + 0.68 * flash)
        .multiplyScalar(1 - 0.46 * x ** 4).convertLinearToSRGB();
      pixels.set([255 * tint.r, 255 * tint.g, 255 * tint.b, 255], 4 * (j * w + i));
    }
  }
  const texture = new T.DataTexture(pixels, w, h);
  texture.colorSpace = T.SRGBColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.magFilter = T.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
