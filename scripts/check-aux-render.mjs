import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { makeEarthCrew } from '../src/orbit/earth-crew.js';
import { orbitSize } from '../src/orbit/render-budget.mjs';
import { previewRatio } from '../src/ui/kite-preview.js';

test('귀환 승무원은 화면 밖이나 정지 중에 행렬을 다시 쓰지 않고 되감기를 지원한다', () => {
  const root=new T.Group(), update=makeEarthCrew(root);
  const crew=root.children.find(o=>o.isGroup);
  const camera=new T.PerspectiveCamera(60,1,.1,100);
  const versions=()=>crew.children.map(m=>m.instanceMatrix.version);
  const matrices=()=>crew.children.map(m=>m.instanceMatrix.array);
  camera.rotation.y=Math.PI;
  camera.updateMatrixWorld();
  const initial=versions();
  update(20,camera);
  assert.equal(crew.visible,false);
  assert.deepEqual(versions(),initial);
  assert.ok(root.children.some(o=>o.isPointLight && o.visible && o.intensity>0));

  camera.rotation.y=0;
  camera.updateMatrixWorld();
  update(20,camera);
  assert.equal(crew.visible,true);
  const end=versions(), pose=matrices().map(a=>a.slice());
  assert.notDeepEqual(end,initial);
  update(20,camera);
  assert.deepEqual(versions(),end);
  update(17,camera);
  assert.notDeepEqual(matrices(),pose);
  update(11,camera);
  assert.equal(crew.visible,false);
  update(20,camera);
  assert.deepEqual(matrices(),pose);
});

test('KITE scales only the 3D preview and keeps regular screens sharp', () => {
  assert.equal(previewRatio(480,320,2,true),1);
  assert.equal(previewRatio(480,320,1,true),1);
  assert.equal(previewRatio(1280,720,3,true),.5);
  assert.equal(previewRatio(480,320,2,false),2);
  assert.equal(previewRatio(480,320,1,false),1.5);
  assert.equal(previewRatio(4096,256,3,false,2048),.5);
});

test('cockpit flight scales its render buffers independently of the aiming HUD', () => {
  const fixed = orbitSize(1280,720,2,'medium',1);
  const reduced = orbitSize(1280,720,2,'medium',.5);
  assert.deepEqual([fixed.w,fixed.h],[1920,1080]);
  assert.deepEqual([reduced.w,reduced.h],[960,540]);
  assert.deepEqual([reduced.hudWidth,reduced.hudHeight],[fixed.hudWidth,fixed.hudHeight]);
  const low = orbitSize(3840,2160,2,'low',.5);
  assert.deepEqual([low.w,low.h],[640,360]);
});
