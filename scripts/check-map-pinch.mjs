import test from 'node:test';
import assert from 'node:assert/strict';
import {G} from '../src/core/state.js';
import {mapView} from '../src/ui/cartography.js';

test('pinch paints the latest midpoint and scale once per frame and keeps tap targets current', t=>{
  const player=G.player, frames=new Map(), poses=[], selected=[];
  let nextFrame=0;
  G.player={p:{x:96,z:96},yaw:0};
  globalThis.requestAnimationFrame=fn=>{frames.set(++nextFrame,fn);return nextFrame;};
  globalThis.cancelAnimationFrame=id=>frames.delete(id);
  t.after(()=>{
    G.player=player;
    delete globalThis.requestAnimationFrame;
    delete globalThis.cancelAnimationFrame;
  });
  const noop=()=>{}, bar={style:{}};
  const ctx={setTransform:noop,drawImage:noop,fillRect:noop,measureText:()=>({width:40}),
    beginPath:noop,roundRect:noop,fill:noop,fillText:noop,save:noop,restore:noop,
    translate:(x,y)=>poses.push([x,y]),rotate:noop,moveTo:noop,lineTo:noop,
    closePath:noop,stroke:noop};
  const captured=new Set();
  const canvas={getContext:()=>ctx,parentNode:{querySelector:()=>bar},isConnected:true,
    getBoundingClientRect:()=>({left:0,top:0,width:512,height:512}),
    setPointerCapture:id=>captured.add(id),hasPointerCapture:id=>captured.has(id)};
  const home={id:'home',x:96,z:96};
  mapView(canvas,{home,points:[home],fields:[],stops:[]},{},p=>selected.push(p),noop)(null);
  const touch=(pointerId,clientX,clientY=256)=>({pointerId,clientX,clientY,pointerType:'touch',button:0});
  canvas.onpointerdown(touch(1,156));
  canvas.onpointerdown(touch(2,356));
  canvas.onpointermove(touch(1,86));
  canvas.onpointermove(touch(2,486));
  assert.equal(frames.size,1);
  for(const [id,fn] of frames){frames.delete(id);fn();}
  assert.deepEqual(poses,[[256,256],[286,256]]);
  assert.equal(bar.textContent,'100 m');

  canvas.onpointermove(touch(1,66));
  canvas.onpointerup(touch(2,486));
  canvas.onpointermove(touch(1,76));
  canvas.onpointerup(touch(1,76));
  assert.equal(frames.size,0);
  assert.deepEqual(poses.at(-1),[286,256]);

  // End a two-finger pan before paint, then tap the label, outside the marker.
  canvas.onpointerdown(touch(3,186));
  canvas.onpointerdown(touch(4,386));
  canvas.onpointermove(touch(3,226));
  canvas.onpointermove(touch(4,426));
  canvas.onpointerup(touch(3,226));
  canvas.onpointerup(touch(4,426));
  assert.equal(frames.size,0);
  assert.deepEqual(selected,[]);
  canvas.onpointerdown(touch(5,326,281));
  canvas.onpointerup(touch(5,326,281));
  assert.deepEqual(selected,[home]);

  // Detaching the map to show controls can drop capture at the document,
  // without sending a pointerup/cancel to the removed canvas.
  canvas.onpointerdown(touch(6,128));
  captured.clear();
  canvas.onpointerdown(touch(7,326,281));
  canvas.onpointerup(touch(7,326,281));
  assert.deepEqual(selected,[home,home]);
});
