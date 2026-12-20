import * as T from 'three';
import { unzlibSync } from 'three/addons/libs/fflate.module.js';

// Same RGBA16F cube and roughness levels as Three r187. Stored offline
// as RGB half-floats, with the sky's constant alpha restored on upload.
export function studioMap(buffer) {
  const packed = unzlibSync(new Uint8Array(buffer));
  const count = packed.length / 2;
  if (count !== 6 * 3 * (256**2 + 128**2 + 64**2 + 32**2 + 16**2 + 8**2))
    throw Error('Invalid studio texture size');
  const pixels = new Uint16Array(count / 3 * 4);
  let i = 0, j = 0;
  const faces = [];
  for (let face = 0; face < 6; face++) {
    const mipmaps = [];
    for (let size = 256; size >= 8; size >>= 1) {
      const start = j, end = j + size * size * 4;
      while (j < end) {
        for (let c = 0; c < 3; c++, i++, j++) {
          const delta = packed[i] | (packed[count+i] << 8);
          pixels[j] = delta + (j < 4 ? 0 : pixels[j-4]);
        }
        pixels[j++] = 0x3c00; // 1.0
      }
      mipmaps.push({ width:size, height:size, data:pixels.subarray(start,end) });
    }
    faces.push({ width:256, height:256, mipmaps });
  }
  // This cube layout accepts an explicit base level per face. With
  // RGBAFormat Three uploads the unpacked mip chain via texSubImage2D.
  const t = new T.CompressedCubeTexture(faces, T.RGBAFormat, T.HalfFloatType);
  t.colorSpace = T.LinearSRGBColorSpace;
  t.minFilter = T.LinearMipmapLinearFilter;
  t.magFilter = T.LinearFilter;
  t.isPMREMTexture = true;
  t.name = 'Studio PMREM';
  t.needsUpdate = true;
  return t;
}
