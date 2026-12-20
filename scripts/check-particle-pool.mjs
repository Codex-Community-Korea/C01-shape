import test from 'node:test';
import assert from 'node:assert/strict';
import * as module from 'node:module';
import { Scene } from 'three';
import { WebGLAttributes } from 'three/src/renderers/webgl/WebGLAttributes.js';

async function loadParticles() {
  const hooks = module.registerHooks({
    load(url, context, next) {
      if (url.endsWith('/render/dust.js')) return {format:'module',shortCircuit:true,source:'export class GroundDust {update(){}}'};
      if (url.endsWith('/render/sky.js')) return {format:'module',shortCircuit:true,source:'import {BoxGeometry} from "three"; export function rockGeometry(){return new BoxGeometry()} '};
      return next(url, context);
    }
  });
  try { return (await import('../src/render/particles.js')).Particles; }
  finally { hooks.deregister(); }
}

// Run Three's real range merging, version checks and onUpload callbacks on CPU.
function recorder() {
  const calls = [];
  const attributes = WebGLAttributes({
    FLOAT: 5126,
    createBuffer() { return {}; },
    bindBuffer(type, target) { this.target = target; },
    bufferData(type, data) { this.target.data = data.slice(); },
    bufferSubData(type, offset, data, start = 0, size = data.length - start) {
      this.target.data.set(data.subarray(start, start + size), offset / 4);
      calls.push([offset, size * 4]);
    },
  });
  return pool => {
    calls.length = 0;
    if (pool.points.visible) {
      for (const attr of Object.values(pool.points.geometry.attributes)) attributes.update(attr, 34962);
      for (const buffer of [pool.motion, pool.look]) {
        const count = pool.n * buffer.stride;
        assert.deepEqual(attributes.get(buffer).buffer.data.subarray(0, count), buffer.array.subarray(0, count));
      }
    }
    return calls;
  };
}

test('particle appearance stays on GPU across frames and survives skipped uploads', {
  skip: !module.registerHooks && 'Node 22.15+',
}, async () => {
  const Particles = await loadParticles();
  const fx = new Particles(new Scene());
  const draw = recorder();
  for (const pool of [fx.add, fx.norm]) {
    const emit = (x, life = 10) => pool.emit({
      x, y: 2, z: 3, vx: 2, gravity: 4, life, color: [x, 0, 1],
      color1: [0, x, 1], size: 2, size1: 0, alpha: 0.5,
    });
    emit(1, 0.5); emit(2); emit(3);
    pool.update(0.25);
    draw(pool);
    assert.equal(pool.look.updateRanges.length, 0);
    pool.update(0.125);
    assert.deepEqual(draw(pool), [[0, 48]]);
    const { position, aAge, aStart, aEnd, aFade } = pool.points.geometry.attributes;
    assert.equal(position.getX(0), 1.75);
    assert.equal(aAge.getX(0), 0.375);
    assert.equal(aStart.getW(0), 2);
    assert.equal(aEnd.getW(0), 0);
    assert.equal(aFade.getX(0), 0.5);
    assert.equal(aFade.getY(0), 0.5);

    // Hidden during both a swap and a later append. Slot 1 never changes.
    pool.update(0.125);
    emit(4); emit(5);
    pool.update(0.25);
    pool.shift(10, -4);
    pool.update(0.25);
    assert.equal(pool.points.geometry.drawRange.count, 4);
    assert.equal(aStart.getX(0), 3);
    assert.equal(aEnd.getY(0), 3);
    assert.equal(position.getX(0), 15);
    assert.equal(position.getZ(0), -1);
    assert.equal(aAge.getX(0), 1);
    assert.deepEqual(draw(pool), [[0, 64], [0, 40], [80, 80]]);
    pool.update(0.25);
    assert.deepEqual(draw(pool), [[0, 64]]);

    emit(6);
    pool.update(0.25);
    pool.update(20);
    assert.equal(pool.n, 0);
    assert.deepEqual(draw(pool), []);
    emit(7, 0.125); emit(8); emit(9, 0.125);
    pool.update(0.125);
    assert.deepEqual(draw(pool), [[0, 16], [0, 40]]);
    assert.equal(aStart.getX(0), 8);
    assert.equal(aAge.getX(0), 0.125);
  }
});

test('scattered particle replacements are capped at eight appearance uploads', {
  skip: !module.registerHooks && 'Node 22.15+',
}, async () => {
  const Particles = await loadParticles();
  const pool = new Particles(new Scene()).add;
  const draw = recorder();
  for (let x = 0; x < pool.max; x++) {
    const expired = x < 300 ? x % 2 === 0 : x % 7 === 0;
    pool.emit({x, y: 0, z: 0, color: [x, 0, 0], life: expired ? 0.25 : 1});
  }
  pool.update(0.125);
  draw(pool);
  pool.update(0.125);
  const calls = draw(pool);
  assert.equal(calls.length, 9);
  assert.deepEqual(calls[0], [0, pool.n * 16]);
  assert.ok(calls.slice(1).every(([offset, bytes]) => bytes > 0 && offset + bytes <= pool.n * 40));
  pool.update(0.125);
  assert.deepEqual(draw(pool), [[0, pool.n * 16]]);
});
