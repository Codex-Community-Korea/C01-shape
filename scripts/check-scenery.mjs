import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { badlands } from '../src/render/badlands.js';
import { SurfaceProbe } from '../src/render/surface-probe.js';

test('cliff culling retains every potentially visible triangle across the seam and steep views', () => {
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(68, 16/9, .1, 2600);
  const place = badlands(scene, {uEntry:{value:0}}, '');
  const cliff = scene.children[0], geo = cliff.geometry, full = geo.drawRange;
  const {array} = geo.index;
  const frustum = new T.Frustum(), matrix = new T.Matrix4();
  const vertices = Array.from({length:geo.attributes.position.count}, (_,i) =>
    new T.Vector3().fromBufferAttribute(geo.attributes.position, i));
  const render = () => cliff.onBeforeRender(null,scene,camera,geo,cliff.material);
  camera.position.set(113,37,89);
  place(camera.position);
  scene.updateMatrixWorld();
  for (const [pitch,yaw] of [[0,0],[-.48,.04],[.3,-.75],[-1.52,1],[1.51,0],[0,3.14]]) {
    camera.rotation.set(pitch,yaw,0,'YXZ');
    camera.updateMatrixWorld();
    matrix.multiplyMatrices(camera.matrixWorldInverse,cliff.matrixWorld).premultiply(camera.projectionMatrix);
    frustum.setFromProjectionMatrix(matrix);
    render();
    const {start,count} = geo.drawRange;
    assert.ok(count < full.count);
    let kept = start;
    for (let i=0; i<full.count; i+=3) {
      const a=array[i], b=array[i+1], c=array[i+2];
      if (kept < start+count && array[kept]===a && array[kept+1]===b && array[kept+2]===c) {
        kept+=3;
        continue;
      }
      assert.ok(frustum.planes.some(p => p.distanceToPoint(vertices[a])<0 &&
        p.distanceToPoint(vertices[b])<0 && p.distanceToPoint(vertices[c])<0));
    }
    assert.equal(kept,start+count);
    const version=geo.index.version;
    render();
    assert.equal(geo.index.version,version);
    cliff.onAfterRender();
    assert.equal(geo.drawRange,full);
  }
  cliff.onBeforeRender(null,scene,camera.clone(),geo,cliff.material);
  assert.equal(geo.drawRange,full);
});

test('low reflection probes retain all mip levels with fewer finite samples', () => {
  for (const low of [true,false]) {
    const probe = new SurfaceProbe(low);
    assert.equal(probe.out.texture.mipmaps.length,probe.taps.length+1);
    const original = probe.taps, version = probe.box.material.version;
    assert.equal(probe.uniforms.sampleCount.value,low?12:48);
    for (const taps of probe.taps) {
      assert.equal(taps.length,probe.box.material.defines.TAPS);
      assert.ok(taps.every(v=>v.toArray().every(Number.isFinite)));
    }
    probe.setLow(!low);
    assert.equal(probe.uniforms.sampleCount.value,low?48:12);
    assert.notEqual(probe.taps,original);
    probe.setLow(low);
    assert.equal(probe.taps,original);
    assert.equal(probe.box.material.version,version);
    probe.dispose();
  }
});
