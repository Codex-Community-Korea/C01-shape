import test from 'node:test';
import assert from 'node:assert/strict';
import { Matrix4, Scene } from 'three';
import { B } from '../src/data/blocks.js';
import { createLaunchSite } from '../src/orbit/launch-site.js';

test('low tier skips unused columns but preserves off-grid blocks and pad lights', () => {
  const scene = new Scene();
  const wreck = {cx:64.5, cz:64.5, y:21};
  const buildings = {get:()=>wreck, list:[wreck]};
  let reads = 0;
  const world = {
    surface(x,z) { reads++; return x===65 && z===57 ? 22 : 20; },
    get(x,y,z) { return y===22 ? B.LAMP : y===21 ? B.BRICK : B.SAND; },
    isSolidId:()=>true,
  };
  const site = createLaunchSite(scene,{renderTier:'low',buildings,world});
  assert.ok(reads < 11000);
  const terrace = scene.getObjectByName('Launch terrace');
  const {index,attributes:{position}} = terrace.geometry;
  assert.equal(position.count,65*65);
  assert.equal(index.count,64*64*6);
  assert.deepEqual([...index.array.slice(-6)],[4158,4223,4159,4159,4223,4224]);
  const batches = terrace.parent.children.filter(o=>o.isInstancedMesh);
  assert.equal(batches.length,2);
  const pose = new Matrix4();
  for (const batch of batches) {
    assert.equal(batch.count,59);
    batch.getMatrixAt(0,pose);
    assert.deepEqual([pose.elements[12],pose.elements[14]],[7,1]);
    // First straight marker after the block and 40 perimeter fixtures.
    batch.getMatrixAt(41,pose);
    const offset = batch.material.isMeshBasicMaterial ? .2 : -.06;
    assert.ok(Math.abs(pose.elements[13]-position.getY(28*65+30)-offset)<1e-5);
  }
  site.dispose();
  assert.equal(scene.getObjectByName('Launch site'),undefined);
});
