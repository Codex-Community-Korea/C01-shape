import test from 'node:test';
import assert from 'node:assert/strict';
import { G } from '../src/core/state.js';
import { SceneEffects } from '../src/audio/scene-effects.js';
import { createCombatAudio } from '../src/orbit/escape-audio.js';
import { entryTime } from '../src/orbit/earth-arrival-time.js';
import { clips } from '../src/audio/effect-samples.js';

function setup(t) {
  const before=Object.fromEntries(['mode','audio','player','expedition','orbit','cine','cover'].map(k=>[k,G[k]]));
  t.after(()=>Object.assign(G,before));
  const started=[];
  const node=()=>({connect(){},disconnect(){},gain:{},pan:{},playbackRate:{},
    start(){started.push(this.buffer);},stop(){}});
  const ctx={state:'running',currentTime:0,createBufferSource:node,createGain:node,createStereoPanner:node,
    createBuffer(_,length,sampleRate){
      const data=new Float32Array(length);
      return {sampleRate,getChannelData:()=>data};
    }};
  const audio=G.audio={ctx,sfxBus:node(),volumes:{sfx:1,master:1},bank:{sample:()=>null}};
  const fx=audio.effects=new SceneEffects(audio);
  for(const [name] of clips)fx.bank.buffers.set(name,name);
  return {ctx,fx,started,audio};
}

test('귀환 렌더 시간으로 활주로 접지와 감속을 한 번만 재생하고 건너뛰면 끈다', t=>{
  const {ctx,fx,started}=setup(t);
  G.mode='ending';G.cine={cur:{kind:'orbit'}};G.cover={};
  for(let i=0;i<=333;i++){
    ctx.currentTime=i/10;
    G.cover.arrivalTime=entryTime(ctx.currentTime);
    fx.update();
    for(const source of fx.live)source.onended();
  }
  assert.deepEqual(started.slice(-3),['impactPlate_heavy','impactMetal','engineCircular']);
  const n=started.length;
  G.cover.arrivalTime=34;fx.update();
  assert.equal(started.length,n);
  assert.equal(fx.live.size,0);
});

test('화성에서 재배, 승하차, 반복 타격과 음소거를 구분한다', t=>{
  const {fx,audio,started}=setup(t);
  G.mode='play';G.player={};G.expedition={riding:true};
  fx.update();
  fx.action('sow',1,1,0,0);
  fx.action('mine_hit',1,1,0,0);
  fx.action('mine_hit',1,1,0,0);
  assert.deepEqual(started,['doorClose','engineCircular','footstep_grass','impactMining']);
  audio.volumes.sfx=0;
  fx.stop();
  assert.equal(fx.hit('laserSmall',1),false);
  assert.equal(fx.live.size,0);
});

test('우주 전투는 기존 발음 수와 재발사 간격 안에서만 샘플을 합성한다', t=>{
  const {fx,started,ctx}=setup(t);
  G.mode='orbit';G.orbit={game:{}};
  const play=createCombatAudio(G);
  const sample=ctx.createBuffer(1,4800,48000);
  sample.getChannelData().fill(.4);
  fx.bank.buffers.set('laserSmall',sample);
  play('fire');play('fire');
  assert.equal(started.length,1);
  assert.ok(started[0].getChannelData().some(x=>Math.abs(x)>.035));
  play.stop();
});
