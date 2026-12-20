import assert from 'node:assert/strict';
export function memory(t) {
  const data = new Map(), accesses = [];
  const prior = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {configurable:true, value:{
    getItem(k) { accesses.push(k); return data.get(k) ?? null; },
    setItem(k,v) { accesses.push(k); data.set(k, v); },
    removeItem(k) { accesses.push(k); data.delete(k); },
  }});
  t.after(() => {
    if (prior) Object.defineProperty(globalThis, 'localStorage', prior);
    else delete globalThis.localStorage;
    for (const k of accesses) assert.ok(k.startsWith('shape.c01.'), k);
  });
  return data;
}
