import test from 'node:test';
import assert from 'node:assert/strict';
import {routes, order} from '../src/orbit/circuits.mjs';
import {initPilot,axis} from '../src/orbit/flight.mjs';
import {normalizeKit,standardKit} from '../src/orbit/kite-config.mjs';
import {hullRadius} from '../src/orbit/kite-barrier.mjs';
import {MODULES} from '../src/orbit/breakout.mjs';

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
