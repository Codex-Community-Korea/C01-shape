import test from 'node:test';
import assert from 'node:assert/strict';
import * as module from 'node:module';
import { previewRatio } from '../src/ui/kite-preview.js';

test('KITE scales only the 3D preview and keeps regular screens sharp', () => {
  assert.equal(previewRatio(480,320,2,true),1);
  assert.equal(previewRatio(480,320,1,true),1);
  assert.equal(previewRatio(1280,720,3,true),.5);
  assert.equal(previewRatio(480,320,2,false),2);
  assert.equal(previewRatio(480,320,1,false),1.5);
  assert.equal(previewRatio(4096,256,3,false,2048),.5);
});

test('return flight adjusts its own resolution, preserving fixed settings and the campaign', {
  skip:!module.registerHooks && 'Node 22.15+ for native import hooks'
}, async () => {
  const hooks=module.registerHooks({load(url,context,next) {
    if(url.endsWith('/orbit/binary.js'))
      return {format:'module',shortCircuit:true,source:'export const data={},bin=()=>{}'};
    if(url.endsWith('.json'))return next(url,{...context,importAttributes:{type:'json'}});
    return next(url,context);
  }});
  let view;
  try { view=await import('../src/orbit/stage/view.js'); }
  finally { hooks.deregister(); }
  const renderer={capabilities:{maxTextureSize:4096},extensions:{has:()=>true}};
  const auto={renderTier:'medium',renderScale:1,settings:{quality:'auto'}};
  const fixed={...auto,settings:{quality:'medium'}};
  const low={renderTier:'low',renderScale:.5,settings:{quality:'auto'}};
  assert.equal(view.stageContext(auto).powerPreference,'high-performance');
  assert.equal(view.stageContext(low).antialias,false);
  assert.equal(view.stageContext(fixed).antialias,true);
  const manual=view.stageSizing(renderer,fixed);
  assert.equal(manual(1280,720,2,1,true).w,1920);
  for(let i=1;i<40;i++)assert.equal(manual(1280,720,2,i*250,true),null);
  const slow=view.stageSizing(renderer,low);
  const size=slow(3840,2160,2,1,true);
  assert.deepEqual([size.w,size.h],[640,360]);
  const adjust=view.stageSizing(renderer,auto);
  let last=adjust(1280,720,2,1,true);
  assert.ok(last.w<=1280);
  for(let i=1;i<40;i++)last=adjust(1280,720,2,i*250,true)??last;
  assert.deepEqual([last.w,last.h],[512,288]);
  assert.equal(adjust(1280,720,2,15000,false),null);
  assert.equal(auto.renderTier,'medium');
  assert.equal(auto.renderScale,1);
});
