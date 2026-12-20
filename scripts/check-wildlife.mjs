import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import * as module from 'node:module';
import { G } from '../src/core/state.js';
import { createContact } from '../src/game/wildlife-contact.js';
import { adopt, companion, dismiss, friendly } from '../src/game/wildlife-bond.js';
import { observed, record } from '../src/game/wildlife-notes.js';
import { createThreat, hostile } from '../src/game/wildlife-hostile.js';
import { readSlots, writeSlot, atlasKey } from '../src/campaign/slots.mjs';
import { memory } from './storage-fixture.mjs';

function pilot(t) {
  const {player, flags, ui} = G;
  t.after(() => Object.assign(G, {player, flags, ui}));
  G.player = {p:{x:0, y:20, z:1}, body:{grounded:true}};
  G.flags = new Set(['existing']);
  G.ui = {toast() {}};
  return G.player;
}

test('quiet observation and a real departure are required for a single greeting', () => {
  const contact = createContact('red');
  assert.equal(contact.step(3, .5, true, false).pose, 'listen');
  assert.equal(contact.step(3, .4, false, false).pose, 'shelter');
  assert.equal(contact.step(3, .4, true, false).pose, 'listen');
  assert.equal(contact.step(3, .4, true, false).pose, 'reveal');
  contact.step(3, .1, true, true);
  contact.step(Infinity, .1, true, true);
  assert.equal(contact.step(3, 1, true, true).canGreet, false);
  contact.step(8, .1, true, true);
  assert.equal(contact.step(3, 1, true, true).canGreet, true);
  assert.equal(contact.greet(), true);
  assert.ok(contact.step(3, .1, true, true).reply > 0);
  assert.equal(contact.greet(), false);
  contact.reset();
  assert.equal(contact.step(3, 1, true, true).canGreet, false);
});

test('adoption keeps one observed individual across slot saves, replacement and dismissal', t => {
  pilot(t);
  memory(t);
  const a = {key:'red', uid:'crash-0'}, b = {key:'red', uid:'crash-1'};
  const c = {key:'frost', uid:'polar-0'};
  const sites = [a,b,c];
  const reload = () => {
    const key = atlasKey(1536);
    assert.ok(writeSlot(readSlots(key).snapshot, {flags:[...G.flags]}));
    G.flags = new Set(readSlots(key).records[0].state.flags);
    assert.ok(G.flags.has('existing'));
    return companion(sites);
  };
  assert.equal(adopt(b), false);
  assert.equal(record('red'), true);
  assert.equal(record('red'), false);
  assert.equal(adopt(b), true);
  assert.equal(adopt(b), false);
  assert.equal(reload(), b);
  assert.equal(companion([a]), null);
  for (const key of ['horn','coal','sand','titan']) {
    record(key);
    assert.ok(hostile(key) && !friendly(key));
    assert.equal(adopt({uid:key, key}), false);
  }
  assert.equal(companion(sites), b);
  record('frost');
  assert.equal(adopt(c), true);
  assert.equal(reload(), c);
  assert.equal(dismiss(b), false);
  assert.equal(dismiss(c), true);
  assert.equal(reload(), null);
  assert.ok(observed('red') && observed('frost'));
});

function tick(threat, options = {}) {
  const anchor = {x:0, y:20, z:0};
  const {x,y,z} = G.player.p;
  return threat.step({anchor, range:Math.hypot(x, y-anchor.y, z),
    visible:true, riding:false, allowed:true, dt:1/60, ...options});
}

for (const key of ['horn','sand','coal']) {
  test(key + ' warns before damage and cannot hit twice during the same attack', t => {
    pilot(t);
    const threat = createThreat(key);
    const warning = tick(threat);
    assert.ok(warning.warning);
    assert.equal(warning.strike, 0);
    const frames = Array.from({length:120}, () => tick(threat));
    assert.equal(frames.filter(frame => frame.strike > 0).length, 1);
    threat.reset();
    for (const guard of [{riding:true}, {visible:false}, {allowed:false}]) {
      assert.ok(tick(threat).warning);
      const cancelled = tick(threat, guard);
      assert.equal(cancelled.strike, 0);
      assert.equal(cancelled.warning, '');
    }
  });
}

test('a dodged horn charge keeps its heading and a blaster interrupts it', t => {
  const player = pilot(t);
  const threat = createThreat('horn');
  const initial = tick(threat);
  player.p.x = 3;
  for (let i = 0; i < 120; i++) {
    const strike = tick(threat);
    if (strike.mode !== 'attack') continue;
    assert.ok(strike.speed > 0);
    assert.equal(strike.facing, initial.facing);
    assert.equal(strike.strike, 0);
    threat.hit();
    player.p.x = 0;
    const stunned = tick(threat);
    assert.equal(stunned.mode, 'alert');
    assert.equal(stunned.strike, 0);
    return;
  }
  assert.fail('charge did not begin');
});

test('the titan telegraphs its shockwave and checks grounding on impact', t => {
  const player = pilot(t);
  for (const jump of [false, true]) {
    player.body.grounded = true;
    const boss = createThreat('titan');
    const warning = tick(boss);
    assert.match(warning.warning, /충격파|점프/);
    assert.equal(warning.strike, 0);
    if (jump) player.body.grounded = false;
    let impact;
    for (let i = 0; i < 300 && !impact; i++) {
      const frame = tick(boss);
      if (frame.pulse > 0) impact = frame;
    }
    assert.ok(impact);
    if (jump) assert.equal(impact.strike, 0);
    else assert.ok(impact.strike > 0);
  }
});

// World width is fixed at module load. Isolate the two layouts and omit the
// mesh and collision imports, which only run when resolving terrain contact.
for (const [width, count] of [[1536,72],[288,28]]) {
  test(width + 'm has distinct wildlife sites and one basalt titan',
    {skip: !module.registerHooks && 'Node 22.15+ for native import hooks'}, () => {
    const entry = new URL('../src/game/wildlife-sites.js', import.meta.url);
    const script = `
      import {registerHooks} from 'node:module';
      registerHooks({load(url, context, next) {
        if (url.endsWith('/game/ground-contact.js') || url.endsWith('/game/physics.js'))
          return {format:'module', shortCircuit:true, source:'export function groundContact(){} export function collides(){}'};
        return next(url, context);
      }});
      const {wildlifeSites} = await import(${JSON.stringify(entry.href)});
      process.stdout.write(JSON.stringify(wildlifeSites()));
    `;
    const sites = JSON.parse(execFileSync(process.execPath, ['--input-type=module','-e',script],
      {encoding:'utf8', env:{...process.env, STARFALL_WIDTH:String(width), STARFALL_LAYOUT:'pioneer'}}));
    assert.equal(sites.length, count + 1);
    assert.equal(new Set(sites.map(s => s.uid)).size, sites.length);
    assert.deepEqual(sites.filter(s => s.key === 'titan').map(s => s.id), ['basalt']);
    assert.equal(new Set(sites.filter(s => s.key !== 'titan').map(s => s.key)).size, 7);
    for (const s of sites) assert.ok(s.x >= 0 && s.z >= 0 && s.x < width && s.z < width);
  });
}
