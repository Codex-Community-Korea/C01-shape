import test from 'node:test';
import assert from 'node:assert/strict';
import { orbitSize } from '../src/orbit/render-budget.mjs';
import { previewRatio } from '../src/ui/kite-preview.js';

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
