import test from 'node:test';
import assert from 'node:assert/strict';
import * as module from 'node:module';
import { readFileSync } from 'node:fs';

test('시연만 주거 돔 직전에서 시작하고 본편은 안테나부터 시작한다', {skip:!module.registerHooks && 'Node 22.15+'}, async t => {
  const hook=module.registerHooks({load(url,context,next) {
    if(url.endsWith('/orbit/binary.js')) return {format:'module',shortCircuit:true,source:'export const data={},bin=()=>{};'};
    if(url.endsWith('.json')) return {format:'module',shortCircuit:true,source:'export default '+readFileSync(new URL(url),'utf8')};
    return next(url,context);
  }});
  t.after(()=>hook.deregister());
  const {G}=await import('../src/core/state.js');
  const {CHAPTERS,Quests}=await import('../src/game/quests.js');
  const {blueMars}=await import('../src/game/blue-mars.js');
  const before={ui:G.ui,flags:G.flags,noSave:G.noSave,showcase:G.showcase};
  t.after(()=>Object.assign(G,before));
  G.ui={objective(){}};
  G.flags=new Set();
  const q=new Quests();
  assert.equal(CHAPTERS.length,5);
  G.showcase=2; G.noSave=true;
  q.startChapter(3,{resume:true,keepTime:true});
  assert.match(q.step.text,/주거 돔/);
  G.showcase=0; G.noSave=false;
  q.startChapter(3,{resume:true,keepTime:true});
  assert.match(q.step.text,/통신 안테나/);
  q.ci=5;
  assert.equal(q.chapter,undefined);
  G.noSave=true;
  assert.equal(q.chapter,blueMars);
  assert.equal(q.step.wp({padWp:()=>42}),42);
});
