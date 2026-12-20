import test from 'node:test';
import assert from 'node:assert/strict';
import { RenderBudget, bufferSize } from '../src/core/render-budget.js';
import { G } from '../src/core/state.js';
import { loadTerrainTextures, NLAYERS } from '../src/render/terrainmat.js';

test('automatic fallback works during landing without promoting or contaminating flight and gameplay FPS', () => {
  const b = new RenderBudget({ hardwareConcurrency:4 });
  const initial = b.scale;
  let now = 1;
  const frames = (n, dt, auto=true, fallback=true) => {
    for (let i=0; i<n; ++i) b.frame(now+=dt,auto,fallback);
  };
  frames(400, 34); // capped title
  frames(600, 16); // quick descent
  frames(1, 1300); // isolated upload
  frames(100, 16);
  assert.equal(b.scale, initial);
  frames(16, 250);
  assert.equal(b.tier, 'low');
  assert.equal(b.profile.fps, undefined);
  const size = bufferSize(1280,720,2,b.tier,b.scale);
  assert.equal(size.width, 480);
  assert.equal(size.height, 270);
  b.select('orbit');
  assert.equal(b.scale, initial);
  frames(50, 200, false, false);
  assert.equal(b.scale, initial);
  assert.equal(b.profile.fps, 5);
  b.select('surface');
  frames(3000, 16, true, false);
  assert.ok(b.scale > .5);
});

test('low tier packs all 16 source layers into 24 MiB and keeps height and normals aligned', async t => {
  const before = G.settings.quality;
  const saved = {Image:globalThis.Image,document:globalThis.document};
  t.after(() => {
    G.settings.quality = before;
    for (const [name, value] of Object.entries(saved))
      if (value === undefined) delete globalThis[name]; else globalThis[name] = value;
  });
  G.settings.quality = 'low';
  globalThis.Image = class { async decode() {} };
  let layer, relief;
  const ctx = {
    drawImage(image, x, y, w, h, dx, dy, dw, dh) {
      assert.deepEqual([x,w,h,dx,dy,dw,dh],[0,1024,1024,0,0,512,512]);
      layer = y / 1024;
      relief = image.src.includes('nrh');
    },
    getImageData() {
      const data = new Uint8Array(512*512*4);
      data.set(relief ? [21,22,layer+42,255] : [layer,2,3,255]);
      return {data};
    },
  };
  globalThis.document = { createElement: () => ({getContext: () => ctx}) };
  const {alb,nrh} = await loadTerrainTextures();
  assert.equal(alb.image.data.byteLength + nrh.image.data.byteLength, 24*1024*1024);
  assert.equal(alb.image.depth, NLAYERS);
  assert.equal(nrh.image.depth, NLAYERS);
  for (let i=0; i<NLAYERS; ++i) {
    const at = i*512*512;
    assert.deepEqual([...alb.image.data.slice(at*4,at*4+4)],[i,2,3,i+42]);
    assert.deepEqual([...nrh.image.data.slice(at*2,at*2+2)],[21,22]);
  }
});

test('bitmap packing releases each sheet before the next decode, even on readback failure', async t => {
  const before = G.settings.quality;
  const saved = {createImageBitmap:globalThis.createImageBitmap, fetch:globalThis.fetch, document:globalThis.document};
  t.after(() => {
    G.settings.quality = before;
    for (const [name, value] of Object.entries(saved))
      if (value === undefined) delete globalThis[name]; else globalThis[name] = value;
  });
  G.settings.quality = 'low';
  const events = [], progress = [];
  let reads = 0, fail = false;
  globalThis.fetch = async url => ({blob:async () => url.includes('nrh') ? 'normal' : 'color'});
  globalThis.createImageBitmap = async (name, options) => {
    events.push('load '+name);
    assert.deepEqual(options, {resizeWidth:512, resizeHeight:8192, resizeQuality:'medium'});
    return {width:512, close:() => events.push('close '+name)};
  };
  const data = new Uint8Array(512*512*4);
  const ctx = {
    drawImage(image, x, y, w, h) {
      assert.deepEqual([x,y,w,h],[0,(reads++ % NLAYERS)*512,512,512]);
      if (fail) throw new Error('readback');
    },
    getImageData:() => ({data}),
  };
  globalThis.document = {createElement:() => ({getContext:() => ctx})};
  await loadTerrainTextures(p => progress.push(p));
  assert.deepEqual(events,['load color','close color','load normal','close normal']);
  assert.equal(reads,2*NLAYERS);
  assert.equal(progress[0],0);
  assert.equal(progress.at(-1),1);
  assert.ok(progress.every((p, i) => !i || progress[i-1]<=p));
  fail = true;
  events.length = 0;
  await assert.rejects(loadTerrainTextures(),/readback/);
  assert.deepEqual(events,['load color','close color']);
});

test('software rendering starts small on both profiles without overriding manual quality', t => {
  const previous = G.renderBudget, quality = G.settings.quality;
  t.after(() => { G.renderBudget = previous; G.settings.quality = quality; });
  const initialize = adapter => {
    const b = G.renderBudget = new RenderBudget({hardwareConcurrency:16,deviceMemory:8});
    b.configureRenderer({
      extensions:{has:() => true},
      getContext:() => ({
        getExtension:() => {
          if (adapter === null) throw new Error('blocked');
          return adapter && { UNMASKED_RENDERER_WEBGL: 0x9246 };
        },
        getParameter:key => {assert.equal(key,0x9246); return adapter;},
      }),
    });
    return b;
  };
  for (const name of ['ANGLE (Google, Vulkan SwiftShader Device)', 'llvmpipe (LLVM)',
    'ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11)', 'Microsoft WARP', 'Apple Software Renderer']) {
    const b = initialize(name);
    G.settings.quality = 'auto';
    for (const profile of ['orbit','surface']) {
      b.select(profile);
      assert.equal(G.renderTier,'low');
      assert.equal(G.renderScale,.5);
    }
    G.settings.quality = 'high';
    assert.equal(G.renderTier,'high');
    assert.equal(G.renderScale,1);
    for(let i=1;i<=600;i++)b.frame(16*i);
    assert.ok(b.scale>.5);
  }
  for (const name of ['ANGLE Metal Renderer: Apple M3', 'ANGLE (Intel, Intel UHD Graphics Direct3D11)',
    'NVIDIA GeForce RTX', undefined, null]) {
    const b = initialize(name);
    assert.equal(b.tier,'medium');
    assert.equal(b.scale,1);
  }
});
