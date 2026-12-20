// CPU-only checkpoint exercise. All gameplay clocks, placement, production,
// terrain, collision, crew and weather systems below are the actual game.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as module from 'node:module';
import { readFileSync } from 'node:fs';
import { Scene, Group, Vector3, PerspectiveCamera } from 'three';

test('C01 five terra links use the live no-save settlement', {
  skip: !module.registerHooks && 'Node 22.15+ for loading Vite resources'
}, async t => {
  process.env.STARFALL_WIDTH ??= '288';
  const hooks = module.registerHooks({load(url, context, next) {
    if (url.endsWith('/orbit/binary.js')) return { format:'module', shortCircuit:true, source:'export const data={}, bin=()=>{};' };
    if (url.endsWith('.json')) return { format:'module', shortCircuit:true, source:'export default ' + readFileSync(new URL(url), 'utf8') };
    return next(url, context);
  }});
  t.after(() => hooks.deregister());
  const { G, has } = await import('../src/core/state.js');
  const { World } = await import('../src/world/world.js');
  const { generate, SITES } = await import('../src/world/worldgen.js');
  const { BuildingSystem, WRECK } = await import('../src/game/buildings.js');
  const { Events } = await import('../src/game/events.js');
  const { Entities } = await import('../src/game/entities.js');
  const { Inventory } = await import('../src/game/inventory.js');
  const { Terraform } = await import('../src/game/terraform.js');
  const { Player } = await import('../src/game/player.js');
  const { collides } = await import('../src/game/physics.js');
  const { mulberry32 } = await import('../src/core/noise.js');
  const { terraIndex, positionTerra } = await import('../src/campaign/terra-links.mjs');
  const { installSettlement } = await import('../src/game/test-settlement.js');
  const noop = () => {};
  const gradient = () => ({addColorStop:noop});
  const context = new Proxy({createRadialGradient:gradient, createLinearGradient:gradient,
    createImageData:(w,h) => ({data:new Uint8ClampedArray(w*h*4)}),
    measureText:text => ({width:text.length*10})}, { get:(o,k) => o[k] ?? noop });
  globalThis.document = {createElement:() => ({getContext:() => context})};
  t.after(() => { delete globalThis.document; });
  t.mock.method(Math, 'random', mulberry32(43));
  G.testMode = G.noSave = true;
  assert.equal(terraIndex('repair', 1), 0);
  for (const bad of [0, 6, '1', undefined, 2.5]) assert.equal(terraIndex('upgrade', bad), 0);
  for (const name of ['testMode','noSave','filmMode']) {
    const prior = G[name];
    G[name] = !prior;
    assert.equal(terraIndex('upgrade', 3), 0);
    G[name] = prior;
  }
  for (const n of [1,2,3,4,5]) {
    const scene = new Scene(), world = new World();
    generate(world,noop,true);
    world.finishTerrain();
    world.recordEdits = true;
    const player = Object.assign(Object.create(Player.prototype), {
      p:new Vector3(98.5,32,104.5), v:new Vector3(), body:{}, hp:100, o2:100,
    });
    let breaths = 0;
    Object.assign(G,{
      scene,world,player,mode:'play',t:0,dayTime:.265,flags:new Set(['field_repair','ch2']),
      env:{terra:0,storm:0,rain:0,flare:0,aurora:0},sky:{night:0,sunDir:new Vector3(0,1,0)},
      inv:new Inventory(),terraform:new Terraform(),events:new Events(scene),water:{level:-10,target:-10},
      camera:new PerspectiveCamera(),chunks:{flush:noop,place:noop,seatScrap:noop},
      ui:{toast:noop,alert:noop,say:noop,floatText:noop,countdown:noop},
      audio:{play:noop},fx:{sparks:noop,puff:noop,ring:noop,burst:noop,shake:0,explosion:noop},
      post:{u:{uFlash:{value:0}}},particles:{emit:noop},cine:{helmetOff:() => breaths++},
      quests:{event:noop},rally:{tries:1,repaired:true,flying:false},
    });
    G.buildings = new BuildingSystem(scene);
    G.entities = new Entities(scene);
    const { x,z } = SITES.crash;
    G.buildings.list.push({type:'wreck',def:WRECK,x0:x-7,z0:z-3,w:15,d:7,cx:x+.5,cz:z+.5,
      y:world.groundY(x,z)+1,build:1,model:{group:new Group(),parts:{}}});
    G.testSettlement = installSettlement('upgrade',terraIndex('upgrade',n));
    positionTerra(n);
    assert.ok(!collides(world,player.p.x,player.p.y,player.p.z,.3,1.75));
    if (n===1) assert.equal(G.inv.count('food'),1);
    if (n===2) {
      assert.equal(G.buildings.count('seeder'),0);
      Object.assign(player, { camMode:0, camPos:new Vector3(), camDist:5.2, camD:5.2 });
      G.input = { hit:noop,down:noop,mouse:{} };
      G.ui.ghostStatus = G.ui.ghostHint = noop;
      player.updateCamera(0);
      G.buildings.startGhost('seeder');
      G.buildings.updateGhost(0,player);
      assert.equal(G.buildings.ghost.res.ok,true);
      G.input.mouse.leftDown = true;
      G.buildings.updateGhost(0,player);
      assert.equal(G.buildings.count('seeder'),1);
      assert.equal(G.inv.count('food'),0);
    }
    if (n===3) assert.ok(G.events.comet);
    if (n===4) assert.ok(!has('breathable'));
    if (n===5) assert.equal(G.entities.colonists.length,7);
    for (let frame=0; frame<180; frame++) {
      const dt=.05;
      G.t+=dt;
      G.buildings.update(dt);
      G.entities.updatePods(dt);
      G.events.update(dt);
      G.terraform.update(dt);
    }
    if (n===1) assert.ok(G.inv.count('food')>=2);
    if (n===2) assert.ok(G.terraform.s.bio>0);
    if (n===3) assert.ok(G.buildings.get('comet').used && G.env.rain>0);
    if (n===4) assert.ok(has('breathable') && breaths===1);
    if (n===5) assert.equal(G.entities.colonists.length,10);
  }
});
