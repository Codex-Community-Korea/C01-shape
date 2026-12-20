import test from 'node:test';
import assert from 'node:assert/strict';

test('a regolith block produces complete terrain triangles and finite normals', async () => {
  process.env.STARFALL_WIDTH = '288';
  const {W, H} = await import('../src/core/constants.js');
  const {B} = await import('../src/data/blocks.js');
  const {meshSmooth} = await import('../src/world/smooth.js');
  const blocks = new Uint8Array(W * W * H);
  const light = new Uint8Array(blocks.length);
  const top = new Int16Array(W * W).fill(-1);
  const column = 2 * W + 2;
  blocks[2 * W * W + column] = B.REGOLITH;
  top[column] = 2;
  const mesh = meshSmooth({blocks, light, top}, 0, 0);
  assert.ok(mesh?.count > 0);
  assert.equal(mesh.count % 3, 0);
  for (const array of [mesh.pos, mesh.nor]) {
    assert.equal(array.length, mesh.count * 3);
    assert.ok(array.every(Number.isFinite));
  }
});
