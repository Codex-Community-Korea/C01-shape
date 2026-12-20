import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { hardware } from './cinema.js'
import { finishHull } from './detail.js'
import jets from './engines.json'
import { bin } from './binary.js'
import { fitHull } from './vector-hull.js'
import { fitCanopy } from './vector-canopy.js'
import { fitEngines } from './vector-engines.js'

import { ships } from './ships.js';
export { ships };
export function raster(w,h,draw){
 const can=document.createElement('canvas');can.width=w;can.height=h;draw(can.getContext('2d'),w,h)
 const tex=new T.CanvasTexture(can);tex.colorSpace=T.SRGBColorSpace;return tex
}

export const nameOf = i => ships[i][0] + ' ' + ships[i][1];
export async function loadHull(index) {
  const source = await new GLTFLoader().parseAsync(bin('ABCDEF'[index]), '');
  const hull = finishHull(source.scene, index, ships[index], raster);
  hardware(hull, index, jets[index], raster);
  if (index === 1) {
    fitHull(hull);
    fitCanopy(hull);
    fitEngines(hull);
  }
  return hull;
}
