import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, PerspectiveCamera, Quaternion, Scene, Vector3 } from 'three';
import { createLaunchTransfer } from '../src/orbit/launch-transfer.js';
import { ARRIVAL_TIME, arrivalAltitude, arrivalZ, approachTime, entryTime } from '../src/orbit/earth-arrival-time.js';
import { line } from '../src/orbit/circuits.mjs';

test('the lift levels into the first leg without consuming distance, score or shields', () => {
  const game={attitude:new Quaternion(), p:new Vector3(), time:0, shields:4};
  const transfer=createLaunchTransfer(new Scene(),{},game);
  const rig=new Group(),pilot=new Group(),camera=new PerspectiveCamera(62,16/9,.01,15000);
  transfer.align();
  assert.ok(new Vector3(0,0,-1).applyQuaternion(game.attitude).distanceTo(line(1,270).normalize())<1e-7);
  let y=-Infinity, exterior=0, seat=0;
  for(let i=0;transfer.active;i++){
    assert.ok(i<180);
    transfer.pose(rig,pilot,[],camera);
    assert.notEqual(rig.visible,pilot.visible);
    assert.ok(camera.projectionMatrix.elements.every(Number.isFinite));
    if(rig.visible) {
      assert.ok(rig.position.y>=y);
      y=rig.position.y;exterior++;
    } else seat++;
    transfer.advance(1/60);
  }
  assert.ok(exterior>120 && seat>24);
  assert.deepEqual([game.p.length(),game.time,game.shields],[0,0,4]);
  transfer.dispose();
});

test('a shallow reentry precedes cloud break, roll-out and the welcome shot', () => {
  assert.equal(ARRIVAL_TIME,46);
  assert.ok(arrivalAltitude(5)>200000);
  assert.equal(arrivalAltitude(16),50000);
  assert.equal(arrivalAltitude(21.2),12000);
  assert.equal(arrivalAltitude(24),1350);
  assert.equal(arrivalAltitude(33),0);
  let altitude=Infinity,z=Infinity;
  for(let i=0;i<=ARRIVAL_TIME*60;i++){
    const elapsed=i/60, now=arrivalAltitude(elapsed), track=arrivalZ(approachTime(entryTime(elapsed)));
    assert.ok(now<=altitude+1e-8 && now>=0);
    assert.ok(track<=z+1e-8 && track>=-20);
    altitude=now;z=track;
  }
  assert.equal(z,-20);
});
