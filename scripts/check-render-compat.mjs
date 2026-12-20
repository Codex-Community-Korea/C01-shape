import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { G } from '../src/core/state.js';
import { RenderBudget } from '../src/core/render-budget.js';
import { Post } from '../src/render/post.js';
import { SurfaceProbe } from '../src/render/surface-probe.js';

for (const extension of [null,'EXT_color_buffer_float','EXT_color_buffer_half_float']) {
  test(`surface render targets with ${extension ?? 'no float color attachment support'}`, t => {
    const renderer = {
      extensions:{has: name => name === extension},
      getSize: out => out.set(640,360),
    };
    const previous = G.renderBudget, quality = G.settings.quality;
    t.after(() => { G.renderBudget = previous; G.settings.quality = quality; });
    const budget = G.renderBudget = new RenderBudget({hardwareConcurrency:12,deviceMemory:8});
    budget.configureRenderer(renderer);

    // A previously saved high setting must not force an incomplete framebuffer.
    G.settings.quality = 'high';
    assert.equal(G.renderTier,extension ? 'high' : 'low');
    const post = new Post(renderer,new T.Scene(),new T.PerspectiveCamera());
    const probe = new SurfaceProbe(G.renderTier === 'low');
    for (const target of [post.beauty, post.mapped, post.shaded, probe.source, probe.out])
      assert.equal(target.texture.type,extension ? T.HalfFloatType : T.UnsignedByteType);
    assert.equal(post.beauty.samples,extension ? 4 : 0);
    assert.equal(post.bloom.enabled,!!extension);
    assert.equal(post.gtao.enabled,!!extension);
    assert.equal(G.settings.quality,'high');
    probe.dispose();

    // Both scene profiles may adjust resolution, but must respect the feature cap.
    G.settings.quality = 'auto';
    let now=0;
    for (const scene of ['surface','orbit']) {
      budget.select(scene);
      for (let n=0;n<1500;n++) budget.frame(now+=16);
      assert.equal(budget.tier,extension ? 'high' : 'low');
      if(scene==='surface')assert.equal(budget.surfaceTier,budget.tier);
      for (let n=0;n<20;n++) budget.frame(now+=250);
      assert.ok(budget.scale < 1);
    }
  });
}

test('low grade uses RGBA8 after tone mapping and releases same-size attachments on promotion', t => {
  const previous = G.renderBudget, quality = G.settings.quality;
  t.after(() => { G.renderBudget = previous; G.settings.quality = quality; });
  G.renderBudget = new RenderBudget();
  G.settings.quality = 'low';
  const post = new Post({getSize:out => out.set(960,540)},new T.Scene(),new T.PerspectiveCamera());
  let releases = 0;
  post.mapped.addEventListener('dispose', () => releases++);
  for (const tier of ['low','medium','high','low','low']) {
    G.settings.quality = tier;
    post.setSize(960,540);
    assert.equal(post.beauty.texture.type,T.HalfFloatType);
    assert.equal(post.mapped.texture.type,tier === 'low' ? T.UnsignedByteType : T.HalfFloatType);
  }
  assert.equal(releases,2);
  post.setSize(480,270);
  assert.equal(releases,3);
});
