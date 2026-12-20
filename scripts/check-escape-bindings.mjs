import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { flightCode, initPilot, pilotInput } from '../src/orbit/flight.mjs';
import { armRace, intercept, weaponNotice } from '../src/orbit/breakout.mjs';
import { decodePlan } from '../src/dev/tape.mjs';

const key = event => flightCode(event, 'escape');
const dt = 1 / 60;
function ship(salvo) {
  const g = { mission:'escape', time:0, surveyStarted:true, trial:{levels:{salvo}},
    p:new Vector3(), v:new Vector3(), movers:[] };
  initPilot(g);
  armRace(g,[250,75,1,1]);
  return g;
}

test('escape rebinds F/Y at the input boundary only, including Korean keys', () => {
  for (const event of [{code:'KeyF'}, {key:'f'}, {code:'Unidentified',key:'ㄹ'}]) {
    assert.equal(key(event),'KeyK');
    assert.equal(flightCode(event,'survey'),'KeyF');
    assert.equal(flightCode(event),'KeyF');
  }
  for (const event of [{code:'KeyY'}, {key:'Y'}, {key:'ㅛ'}])assert.equal(key(event),'KeyF');
  assert.equal(key({code:'KeyV'}),'KeyV');
  assert.equal(key({code:'KeyK'}),null);
  assert.equal(key({key:'ㅏ'}),null);
  assert.equal(flightCode({code:'KeyK'}),'KeyK');
});

test('a short F tap and a legacy K tape both fire one missile', () => {
  const tap = pilotInput();
  tap.press(key({code:'KeyF'}));
  tap.release(key({key:'ㄹ'}));
  const [frame] = decodePlan({version:1,hz:60,steps:[[1,{keys:['KeyK']}]]});
  for (const input of [tap,new Set(frame.keys)]) {
    const g = ship(1);
    g.movers.push({pos:new Vector3(0,0,-140),rad:3});
    intercept(g,input,dt);
    assert.equal(g.ammo,4);
    assert.equal(g.shots[0].m,g.movers[0]);
    assert.equal(g.flip,null);
  }
  tap.advance(dt);
  assert.equal(tap.has('KeyK'),false);
});

test('escape distinguishes missing loadout, empty magazine, no lock and pre-launch', () => {
  const fire = new Set([key({code:'KeyF'})]);
  for (const [level,ammo,pattern] of [[0,0,/미장착/],[1,0,/소진/],[1,5,/표적 없음/]]) {
    const g = ship(level);
    g.ammo = ammo;
    intercept(g,fire,dt);
    assert.match(g.alarm,pattern);
    assert.equal(g.ammo,ammo);
    assert.ok(g.noticeUntil>g.time);
  }
  const g = ship(1);
  g.surveyStarted = false;
  weaponNotice(g);
  assert.match(g.alarm,/이륙/);
});
