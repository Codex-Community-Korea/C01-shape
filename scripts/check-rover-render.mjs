import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Scene } from 'three';
import { G } from '../src/core/state.js';
import { ContactGrid } from '../src/game/contact-grid.js';
import { roverModel } from '../src/render/rover.js';
import { SettlementView } from '../src/render/settlement-view.js';

function cost(scene) {
  let draws=0, triangles=0;
  scene.traverseVisible(o=>{
    if(!o.isMesh)return;
    const g=o.geometry;
    triangles+=(g.index?.count ?? g.attributes.position.count)/3 * (o.isInstancedMesh ? o.count : 1);
    draws++;
  });
  return {draws,triangles};
}

test('low rover keeps instanced steering and restores parked contacts across quality changes', t=>{
  const scene=new Scene(), camera=new PerspectiveCamera(64,16/9,.1,1000);
  const model=roverModel(), view=new SettlementView();
  const { expedition,buildings,sky,settings }=G;
  t.after(()=>Object.assign(G,{expedition,buildings,sky,settings}));
  Object.assign(G,{expedition:{model},buildings:{list:[]},sky:{sun:{castShadow:false}},
    settings:{...settings,quality:'medium'}});
  scene.add(model.group);
  camera.position.set(0,2,7);
  camera.lookAt(0,1,0);
  model.wheels[0].roll.rotation.x=.31;
  model.wheels[0].mount.rotation.y=.2;
  const contact=()=>new ContactGrid(4.6,4.6).sample(model.group);
  const parked=contact(), original=cost(scene);
  const draw=quality=>{
    G.settings.quality=quality;
    try {
      view.begin(scene,camera,270);
      return cost(scene);
    } finally { view.end(); }
  };
  const medium=draw('medium'), low=draw('low');
  assert.equal(medium.triangles,original.triangles);
  assert.ok(low.triangles < medium.triangles*.6);
  assert.ok(low.draws < medium.draws);
  assert.deepEqual(cost(scene),original);
  assert.deepEqual(contact(),parked);
  assert.deepEqual(draw('high'),original);
  assert.deepEqual(draw('low'),low);
  assert.deepEqual(draw('medium'),medium);
  // A close inspection restores fine fittings without duplicating wheel batches.
  camera.position.set(0,1.5,2.1);
  camera.lookAt(0,1,0);
  const close=draw('low');
  assert.ok(close.triangles > low.triangles);
  assert.equal(close.draws,medium.draws);
  assert.deepEqual(contact(),parked);
});
