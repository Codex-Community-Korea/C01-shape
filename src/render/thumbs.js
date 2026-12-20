// Building icons drawn from the real models: one small offscreen renderer, every building framed from the same
// three-quarter angle against a transparent background, cached as data URLs (made lazily the first time a menu asks).
import * as THREE from 'three';
import { BUILDING_TYPES, createBuildingModel, createWreckModel } from './models.js';

const cache = new Map(), paints = new Map();
let R = null, scene = null, cam = null;

function setup() {
  R = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  R.setPixelRatio(1); R.setSize(160, 160);
  R.outputColorSpace = THREE.SRGBColorSpace; R.toneMapping = THREE.AgXToneMapping; R.toneMappingExposure = 1.5;
  scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffe6d0, 0x3a2420, 1.6));
  const sun = new THREE.DirectionalLight(0xfff0de, 2.6); sun.position.set(-4, 7, 5); scene.add(sun);
  const rim = new THREE.DirectionalLight(0x9fd8ff, .75); rim.position.set(1, -4, -7); scene.add(rim);
  cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  cam.position.set(50, 50, 75);
  cam.lookAt(0, 0, 0);
  cam.updateMatrixWorld();
}

// Keep the renderer's dispose listeners off shared world materials. Preserve
// paint shaders, but give any planet bend a thumbnail-only zero uniform.
function thumbnailPaint(source) {
  if (!paints.has(source)) {
    const copy = source.clone(), compile = source.onBeforeCompile.bind(source);
    const key = source.customProgramCacheKey();
    copy.customProgramCacheKey = () => key;
    copy.onBeforeCompile = (shader, renderer) => {
      compile(shader, renderer);
      if (shader.uniforms.uCurve) shader.uniforms.uCurve = { value: 0 };
    };
    paints.set(source, copy);
  }
  return paints.get(source);
}

// World-axis dimensions miss diagonal corners in a three-quarter view.
// Project the visible vertices once to centre even asymmetric silhouettes.
function frame(group) {
  const bounds = new THREE.Box2(), vertex = new THREE.Vector3(), view = new THREE.Matrix4();
  group.updateMatrixWorld(true);
  group.traverseVisible(mesh => {
    if (!mesh.isMesh || !mesh.material.visible) return;
    mesh.material = thumbnailPaint(mesh.material);
    const positions = mesh.geometry.attributes.position;
    view.multiplyMatrices(cam.matrixWorldInverse, mesh.matrixWorld);
    for (let i = 0; i < positions.count; i++) {
      bounds.expandByPoint(vertex.fromBufferAttribute(positions, i).applyMatrix4(view));
    }
  });
  const center = bounds.getCenter(new THREE.Vector2()), size = bounds.getSize(new THREE.Vector2());
  const half = Math.max(size.x, size.y) / (2 * .94); // ~2px on each side of a 64px icon
  cam.left = center.x - half; cam.right = center.x + half;
  cam.top = center.y + half; cam.bottom = center.y - half;
  cam.updateProjectionMatrix();
}

export function buildingThumb(type) {
  if (cache.has(type)) return cache.get(type);
  let url;
  try {
    const model = type === 'wreck' ? createWreckModel() : createBuildingModel(type);
    const g = model.group || model;
    if (model.update) { try { model.update(0, { t: 1, dt: 0, power: 1, active: true, damaged: false }); } catch { /* static is fine */ } }
    if (!R) setup();
    frame(g);
    scene.add(g);
    try {
      R.render(scene, cam);
      url = R.domElement.toDataURL('image/png');
    } finally {
      scene.remove(g);
      R.renderLists.dispose();
    }
  } catch {
    releaseThumbs();
    return '';
  }
  cache.set(type, url);
  if (BUILDING_TYPES.every(key => cache.has(key))) releaseThumbs();
  return url;
}

// Keep the PNGs. Geometry and texture maps still belong to the world.
export function releaseThumbs() {
  if (!R) return;
  for (const paint of paints.values()) paint.dispose();
  paints.clear();
  R.dispose(); R.forceContextLoss();
  R = scene = cam = null;
}

export function thumbImg(type, cls = 'bthumb') {
  const u = buildingThumb(type);
  return u ? `<img class="${cls}" src="${u}" alt="">` : `<span class="${cls} none"></span>`;
}
