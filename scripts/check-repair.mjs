// Exercise the repair controls with real ray projection, without a WebGL context.
import test from 'node:test';
import assert from 'node:assert/strict';
import {Group, PerspectiveCamera, Vector3} from 'three';
import {G} from '../src/core/state.js';
import {RepairJig} from '../src/game/repair-jig.js';

test('manual field repair, automatic assistance and cleanup', t => {
  const original = {camera:G.camera,ui:G.ui,audio:G.audio,fx:G.fx,cine:G.cine};
  Object.assign(globalThis, {window:new EventTarget(), innerWidth:1280, innerHeight:720});
  t.after(()=>{
    delete globalThis.window; delete globalThis.innerWidth; delete globalThis.innerHeight;
    Object.assign(G,original);
  });
  const root = new Group();
  root.position.set(5,8,12);
  root.rotation.set(.2,-.3,.37);
  const camera = new PerspectiveCamera(43,innerWidth/innerHeight,.01,100);
  camera.position.copy(root.localToWorld(new Vector3(.2,3,1.2)));
  camera.lookAt(root.position);
  camera.updateMatrixWorld();
  const noop=()=>{};
  Object.assign(G,{camera,ui:{cineText:noop},audio:{play:noop},fx:{sparks:noop},cine:{}});
  const jig = new RepairJig(root,'left','좌현 날개');
  G.cine.cur={jigWork:jig};
  const pointer=(type,x,y,z)=>{
    const point=root.localToWorld(new Vector3(x,y,z)).project(camera);
    window.dispatchEvent(Object.assign(new Event(type),{
      clientX:(1+point.x)*innerWidth/2,clientY:(1-point.y)*innerHeight/2,button:0,pointerId:1
    }));
  };
  jig.update(2.5,.1);
  pointer('pointerdown',-.43,.2,-.19);
  pointer('pointerup',-.43,.2,-.19);
  assert.equal(jig.fasteners[0].at,2.5);
  assert.equal(jig.fasteners[1].at,Infinity);
  jig.update(7,.1);
  assert.ok(jig.fasteners.every(b=>Number.isFinite(b.at)));
  jig.update(8.9,.1);
  pointer('pointerdown',.94,.33,0);
  pointer('pointermove',0,.33,0);
  pointer('pointerup',0,.33,0);
  jig.update(9,.1);
  assert.equal(jig.seated,9);
  jig.update(12,.1);
  pointer('pointerdown',-.5,.2,0);
  for(let i=1;i<=5;i++){
    pointer('pointermove',-.5+i/10,.2,0);
    jig.update(12+i*.18,.18);
  }
  assert.ok(jig.progress>.43);
  jig.update(17,.1);
  assert.equal(jig.progress,1);
  assert.equal(jig.phase,4);
  jig.dispose();
  assert.equal(jig.events.signal.aborted,true);
});
