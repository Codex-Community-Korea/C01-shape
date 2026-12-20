import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Scene, Vector3 } from 'three';
import { G } from '../src/core/state.js';
import { W } from '../src/core/constants.js';
import { Input } from '../src/core/input.js';
import { B } from '../src/data/blocks.js';
import { Inventory } from '../src/game/inventory.js';
import { toggleBoard, rideBoard } from '../src/game/water-board.js';
import { ClimateEngine } from '../src/game/climate-engine.js';
import { Farm } from '../src/game/farming.js';
import { recorder } from '../src/dev/recorder.js';
import { decodePlan, encodePlan } from '../src/dev/tape.mjs';

const noop=()=>{};
function surface(t) {
  const env={window:globalThis.window,document:globalThis.document,
    innerWidth:globalThis.innerWidth,innerHeight:globalThis.innerHeight};
  t.after(()=>Object.assign(globalThis,env));
  globalThis.window=Object.assign(new EventTarget(),{G,matchMedia:()=>({matches:true})});
  globalThis.document=Object.assign(new EventTarget(),{documentElement:new EventTarget(),hidden:false});
  globalThis.innerWidth=640;
  globalThis.innerHeight=360;
  const input=new Input(new EventTarget());
  input.canRelock=()=>true;
  const p=new Vector3(124,23.62,72),v=new Vector3();
  const player={p,v,body:{p,v,hw:.3,h:1.8,grounded:true},yaw:0,camPos:p.clone(),
    mine:{},stopDrill:noop,boarding:false,boardMesh:{visible:false}};
  const world={recordEdits:true,edits:new Map(),trees:new Map(),blocks:{},propContacts:new Map(),
    idx:(x,y,z)=>(y*W+z)*W+x,solidAt:(x,y)=>y<15,relightArea:noop,
    get(x,y,z){return this.blocks[this.idx(x,y,z)]??B.AIR},
    setRaw(x,y,z,id){this.blocks[this.idx(x,y,z)]=id},
    set(x,y,z,id){this.setRaw(x,y,z,id);this.edits.set(this.idx(x,y,z),id)}};
  Object.assign(G,{mode:'play',t:0,input,player,world,noSave:true,testDeck:{paused:false},
    inv:new Inventory(),buildings:{list:[]},quests:{},water:{level:25},camera:new PerspectiveCamera(),
    fx:{burst:noop},audio:{play:noop},ui:{toast:noop},entities:{drops:[],crates:[]}});
  const rec=recorder({stage:'repair',ship:0,b:{},set:noop,refresh:noop,notice:noop});
  const tick=run=>{
    const playing=rec.before(G);
    run?.();
    input.endFrame();
    if(playing)rec.after(G);
  };
  return {input,player,world,rec,tick};
}

test('F2 preserves touch taps, key source, combined mouse, and clears live input',t=>{
  const {input:i,rec,tick}=surface(t);
  i.touchKey('KeyW',true);
  tick();
  i.touchKey('KeyW',false);
  i.pressKey(i,{code:'KeyA',timeStamp:0});
  i.releaseKey(i,'KeyA',8);
  i.pressKey(i.touch,{code:'KeyA',timeStamp:0});
  i.releaseKey(i.touch,'KeyA',17);
  i.touchAim(12,-4);
  i.touchButton(0,true);
  i.touchKey('ShiftLeft',true);
  for(const code of ['KeyF','Comma','Slash','ShiftRight','Period','Enter']){
    i.touchKey(code,true);i.touchKey(code,false);
  }
  i.pressKey(i,{code:'NumpadEnter',timeStamp:1});
  tick();
  const saved=JSON.parse(JSON.stringify(rec.save()));
  const frames=decodePlan(saved.input);
  assert.equal(frames.length,2);
  rec.load(saved);
  i.setTouchMode(false);
  rec.play('A');
  i.setTouchMode(true);
  i.touchKey('KeyZ',true);
  tick(()=>{
    assert.ok(i.down('KeyW') && i.hit('KeyW') && i.touchMode && i.fieldKeys);
    assert.ok(!i.down('KeyZ'));
  });
  tick(()=>{
    assert.ok(!i.down('KeyW') && i.down('ShiftLeft') && !i.keys.has('ShiftLeft'));
    assert.deepEqual([i.mouse.dx,i.mouse.dy,i.mouse.left,i.mouse.leftDown],[12,-4,true,true]);
    assert.equal(i.tapFraction('KeyA',1/60),1);
    for(const code of ['KeyF','Comma','Slash','Period','Enter','NumpadEnter'])assert.ok(i.hit(code),code);
    assert.ok(i.touch.pressed.has('ShiftRight'));
  });
  assert.ok(!i.touchMode && !i.touch.keys.size && !i.mouse.left && !i.physical.left);
  assert.deepEqual(encodePlan([{keys:['KeyW']}]),{version:1,hz:60,steps:[[1,{keys:['KeyW']}]]});
  assert.throws(()=>encodePlan([{touchKeys:['bad']}]));
  assert.throws(()=>encodePlan([{touchMode:1}]));
});

test('boarding on R is repeatable across both F2 passes',t=>{
  const {input:i,player:p,world,rec,tick}=surface(t);
  const frame=()=>{
    if(i.hit('KeyR'))toggleBoard(p,world,25);
    if(p.boarding)rideBoard(p,world,i,true,1/60,25);
    p.boardMesh.visible=!!p.boarding;
  };
  i.pressKey(i,{code:'KeyR',timeStamp:0});
  i.pressKey(i,{code:'KeyW',timeStamp:0});
  tick(frame);
  const expected=p.p.toArray();
  assert.ok(p.boarding);
  rec.compare();
  for(let pass=0;pass<2;pass++){
    assert.ok(!p.boarding && !p.boardMesh.visible);
    tick(()=>{frame();assert.ok(p.boarding);assert.deepEqual(p.p.toArray(),expected)});
  }
  assert.deepEqual(rec.info.results.A,rec.info.results.B);
});

test('replay resets the climate timer, pavement, bloom and selected bed with inventory',t=>{
  const {input:i,player:p,world,rec,tick}=surface(t);
  p.p.set(124,26,80);
  const bed={x:127,y:25,z:80,crop:'tomato',progress:.8,wet:true};
  const farm=G.buildings.farm=Object.assign(new Farm(),{plots:[bed],target:bed,starter:false,enabled:true,seed:1});
  const engine=G.quests.climate=new ClimateEngine(new Scene());
  for(let x=123;x<=125;x++)world.setRaw(x,25,80,B.BRICK);
  i.pressed.add('KeyW');
  i.pressed.add('Enter');
  i.pressed.add('Period');
  const frame=()=>{
    engine.update(1/60);
    assert.ok(engine.paving);
    assert.equal(engine.meters,1);
    assert.equal(engine.elapsed,1/60);
    assert.equal(farm.plots[0].progress,.8);
    assert.equal(farm.target,farm.plots[0]);
    assert.equal(G.inv.count('food'),0);
    farm.target.progress=1;
    farm.plots.pop();
    farm.enabled=false;
    farm.seed=2;
    G.inv.add('food',2,{silent:true});
    engine.bloomed=true;
  };
  tick(frame);
  rec.compare();
  for(let pass=0;pass<2;pass++){
    assert.ok(!engine.paving && !engine.bloomed && farm.enabled && farm.seed===1);
    assert.equal(world.get(124,25,80),B.BRICK);
    tick(frame);
  }
});
