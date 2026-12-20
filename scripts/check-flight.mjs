import test from 'node:test';
import assert from 'node:assert/strict';
import {routes, order} from '../src/orbit/circuits.mjs';
import {initPilot,axis,impact,dragStick} from '../src/orbit/flight.mjs';
import {initSystems,hullReinforcement} from '../src/orbit/damage.mjs';
import {Vector3} from 'three';
import {ships} from '../src/orbit/ships.js';
import {normalizeKit,standardKit} from '../src/orbit/kite-config.mjs';
import {hullRadius} from '../src/orbit/kite-barrier.mjs';
import {MODULES,armRace} from '../src/orbit/breakout.mjs';

test('escape steering softens small mouse motions and retains full travel',()=>{
  const normal={fine:true}, returning={fine:true,returnMouse:true};
  for(const stick of [normal,returning])dragStick(stick,60,0,118,{sens:1});
  assert.ok(returning.x > normal.x*.7 && returning.x < normal.x*.8);
  dragStick(returning,150,0,118,{sens:1});
  assert.equal(returning.x,1);
  dragStick(returning,0,2,118,{sens:1});
  assert.equal(returning.y,0);
});

test('escape hull reinforcement takes two upgrades, shields absorb the first hits',()=>{
  function afterHits(levels,count,speed=60){
    const g={shipIndex:0,trial:{levels},mission:'escape',story:false,movers:[],
      p:new Vector3(),v:new Vector3(),time:0,penalty:0,hit:0,pass:0,bonus:0};
    initPilot(g); initSystems(g); armRace(g,ships[0][5]);
    for(let i=0;i<count;i++){
      g.time+=2;
      g.protection=0;
      g.v.set(-speed,0,0);
      impact(g,new Vector3(1,0,0),.1,'rock');
    }
    return g;
  }
  assert.equal(hullReinforcement({drive:1,trim:1}),2);
  assert.equal(hullReinforcement({drive:-1,unknown:9}),0);
  assert.ok(afterHits({},3).wreck);
  const one=afterHits({drive:1},3),two=afterHits({drive:2},3);
  assert.ok(one.damage.hull>.60 && one.damage.hull<.75);
  assert.ok(two.damage.hull<.40);
  const shield=afterHits({guard:1},2);
  assert.equal(shield.shields,0);
  assert.equal(shield.damage.hull,0);
  assert.equal(afterHits({},1,11).damage.hull,0);
  assert.ok(!afterHits({},1,200).wreck);
});

test('the hangar exposes every route once and a fresh pilot starts facing forward',()=>{
  assert.equal(routes.length,10);
  assert.deepEqual([...order].sort((a,b)=>a-b),routes.map((_,i)=>i));
  const pilot={mission:true};
  initPilot(pilot);
  assert.deepEqual(axis(pilot,0,0,-1).toArray(),[0,0,-1]);
  assert.equal(pilot.boostCooldown,0);
});
test('only unlocked equipment changes the flight hull',()=>{
  const request={frame:'compact',weapon:'laser',barrier:'reflect'};
  assert.deepEqual(normalizeKit(request),standardKit);
  const kit = normalizeKit(request,Object.fromEntries(MODULES.map(m=>[m.id,m.cost.length])));
  assert.deepEqual(kit,request);
  const craft={shipIndex:0,story:false,trial:{kit}};
  assert.equal(hullRadius(craft,2),1.6);
  assert.equal(hullRadius({...craft,story:true},2),2);
});
