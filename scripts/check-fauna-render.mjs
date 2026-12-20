import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene } from 'three';
import { G } from '../src/core/state.js';
import { wildlifeView } from '../src/render/fauna/view.js';

for (const key of ['red', 'sand', 'tide']) {
  test(key + ' shares only static shapes within a render tier', t => {
    const quality = G.settings.quality;
    t.after(() => { G.settings.quality = quality; });
    const scene = new Scene();
    const herd = [wildlifeView(scene, key), wildlifeView(scene, key)];
    function draw(tier) {
      G.settings.quality = tier;
      herd.forEach((view, x) => view.show({x, y:0, z:-5}, 0, x, 'walk', 0, 0, 5));
      const [a, b] = scene.children.map(pivot => pivot.getObjectByName(key).children);
      assert.equal(a.length, b.length);
      assert.ok(a.some(part => part.isInstancedMesh));
      for (const [i, part] of a.entries()) {
        assert.equal(part.geometry, b[i].geometry);
        assert.notEqual(part.material, b[i].material);
        if (part.isInstancedMesh) assert.notEqual(part.instanceMatrix.array, b[i].instanceMatrix.array);
      }
      return a.map(part => part.geometry);
    }
    const low = draw('low'), full = draw('medium');
    assert.ok(full.every(g => !low.includes(g)));
    assert.ok(full.some((g, i) => g.attributes.position.count > low[i].attributes.position.count));
    const again = draw('low');
    assert.ok(low.every((g, i) => g === again[i]));
  });
}
