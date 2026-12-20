import test from 'node:test';
import assert from 'node:assert/strict';
import { BoxGeometry, Group, Matrix4, Mesh, MeshStandardMaterial, Scene, Vector3 } from 'three';
import { B } from '../src/data/blocks.js';
import { createLaunchSite } from '../src/orbit/launch-site.js';
import { createBuildingModel } from '../src/render/models.js';

test('low tier skips unused columns but preserves off-grid blocks and pad lights', () => {
  const scene = new Scene();
  const wreck = {cx:64.5, cz:64.5, y:21};
  const buildings = {get:()=>wreck, list:[wreck]};
  let reads = 0;
  const world = {
    surface(x,z) { reads++; return x===65 && z===57 ? 22 : 20; },
    get(x,y,z) { return y===22 ? B.LAMP : y===21 ? B.BRICK : B.SAND; },
    isSolidId:()=>true,
  };
  const site = createLaunchSite(scene,{renderTier:'low',buildings,world});
  assert.ok(reads < 11000);
  const terrace = scene.getObjectByName('Launch terrace');
  const {index,attributes:{position}} = terrace.geometry;
  assert.equal(position.count,65*65);
  assert.equal(index.count,64*64*6);
  assert.deepEqual([...index.array.slice(-6)],[4158,4223,4159,4159,4223,4224]);
  const batches = terrace.parent.children.filter(o=>o.isInstancedMesh);
  assert.equal(batches.length,2);
  const pose = new Matrix4();
  for (const batch of batches) {
    assert.equal(batch.count,59);
    batch.getMatrixAt(0,pose);
    assert.deepEqual([pose.elements[12],pose.elements[14]],[7,1]);
    // First straight marker after the block and 40 perimeter fixtures.
    batch.getMatrixAt(41,pose);
    const offset = batch.material.isMeshBasicMaterial ? .2 : -.06;
    assert.ok(Math.abs(pose.elements[13]-position.getY(28*65+30)-offset)<1e-5);
  }
  site.dispose();
  assert.equal(scene.getObjectByName('Launch site'),undefined);
});

test('Blue Mars keeps its empty gantry, terrain, reservoir and colony after liftoff', () => {
  const scene = new Scene();
  const pad = {type:'launchpad',cx:100.5,cz:59.5,y:28,model:createBuildingModel('launchpad')};
  const rocket = new Group();
  const hull = new Mesh(new BoxGeometry(),new MeshStandardMaterial());
  hull.name = 'parked-hull';
  rocket.add(hull);
  pad.rocket = {group:rocket};
  pad.model.group.add(rocket);
  const neighbour = {type:'house',cx:108.5,cz:73.5,y:28,model:{group:new Group()}};
  const house = new Mesh(new BoxGeometry(),new MeshStandardMaterial());
  house.name = 'shore-house';
  neighbour.model.group.add(house);
  const list = [pad,neighbour];
  const buildings = {list,get:type=>list.find(b=>b.type===type)};
  const world = {
    surface:(x,z)=>Math.hypot(x-124,z-72)<5 ? 20 : 27,
    get:(_,y)=>y===27?B.GRASS:B.SAND,
    isSolidId:()=>true,
  };
  let released = 0;
  const slab = pad.model.group.getObjectByName('launchpad-slab');
  for(const asset of [slab.geometry,slab.material,hull.geometry,hull.material])
    asset.addEventListener('dispose',()=>released++);
  for(const tier of ['high','low']){
    const site = createLaunchSite(scene,{renderTier:tier,buildings,world,water:{level:25}});
    const deck = scene.getObjectByName('launchpad-slab');
    assert.equal(deck.geometry,slab.geometry);
    assert.notEqual(deck.material,slab.material);
    assert.deepEqual(deck.getWorldPosition(new Vector3()).toArray(),[0,-76.5,0]);
    assert.ok(scene.getObjectByName('gantry-leg'));
    assert.equal(scene.getObjectByName('parked-hull'),undefined);
    assert.deepEqual(scene.getObjectByName('shore-house').getWorldPosition(new Vector3()).toArray(),[-14,-77,8]);
    const pos = scene.getObjectByName('Launch terrace').geometry.attributes.position;
    const stride = tier==='low'?2:1;
    const lake = (64+24)/stride*(128/stride+1)+(64-12)/stride;
    assert.equal(pos.getY(lake),-3);
    site.dispose();
    assert.equal(scene.getObjectByName('Launch site'),undefined);
    assert.equal(released,0);
    if(tier==='high'){
      assert.equal(rocket.parent,pad.model.group);
      pad.model.group.remove(rocket);
    }
  }
});
