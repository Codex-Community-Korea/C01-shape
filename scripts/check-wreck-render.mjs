import test from 'node:test';
import assert from 'node:assert/strict';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene } from 'three';
import { G } from '../src/core/state.js';
import { curveMaterial } from '../src/render/curve.js';
import { SettlementView } from '../src/render/settlement-view.js';

test('partial wreck culling keeps cabin attachments and seat ranges intact', t => {
  const scene = new Scene(), camera = new PerspectiveCamera(60,1,.1,2600);
  const group = new Group(), body = new Group(), rig = new Group();
  scene.add(group); group.add(body); body.add(rig);
  group.position.set(99,31,98);
  body.scale.setScalar(1.38);
  camera.position.set(99,31,103);
  const mat = curveMaterial(new MeshStandardMaterial());
  function panel(x, parent=rig) {
    const part = new Mesh(new BoxGeometry(1,1,1),mat);
    part.position.x=x;
    parent.add(part);
    return part;
  }
  const wing = panel(8), cabin = panel(0), hinge = panel(-8), pane = panel(8,hinge);
  const pilot = panel(0);
  pilot.geometry.setDrawRange(0,0);
  const view = new SettlementView();
  const model = {group,parts:{body},clip:{frame:rig}};
  const original = {...G};
  const state = {
    scene,camera,settings:{...G.settings,quality:'low'},recovery:{rig},
    buildings:{list:[{type:'wreck',model}]},sky:{sun:{castShadow:false}},
    post:{settlement:view,scenePass:{camera},gtao:{enabled:false},renderer:{}}
  };
  t.after(()=>{for (const key of Object.keys(state)) G[key]=original[key];});
  Object.assign(G,state);
  function draw() {
    view.begin(scene,camera,270);
    try {
      return [group,wing,cabin,hinge,pane,pilot].map(o=>o.visible);
    } finally { view.end(); }
  }
  assert.deepEqual(draw(),[true,false,true,true,true,false]);
  assert.ok([group,wing,cabin,hinge,pane,pilot].every(o=>o.visible));
  assert.equal(pilot.geometry.drawRange.count,0);
  pilot.geometry.setDrawRange(0,12);
  camera.position.x=99+8*1.38;
  assert.deepEqual(draw(),[true,true,false,true,false,false]);
  assert.equal(pilot.geometry.drawRange.count,12);
  camera.position.x=99;
  assert.deepEqual(draw(),[true,false,true,true,true,true]);
  // Dynamic callbacks and other cameras must see every original mesh.
  wing.onBeforeRender=()=>{};
  assert.ok(draw().every(Boolean));
  delete wing.onBeforeRender;
  G.post.scenePass.camera=camera.clone();
  assert.ok(draw().every(Boolean));
  G.post.scenePass.camera=camera;
  rig.removeFromParent();
  assert.ok(draw().every(Boolean));
});
