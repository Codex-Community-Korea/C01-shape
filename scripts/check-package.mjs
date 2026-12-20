import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolveCheckpoint} from '../src/core/test-stages.js';
import {savedWidth} from '../src/core/world-size.js';

test('player contains both the game and its F2 preview',()=>{
  const html=readFileSync(new URL('../dist/STARFALL.html',import.meta.url),'utf8');
  assert.ok(html.includes('<script type="module">') && html.includes('id="mainStyle"') && html.includes('id="labStyle"'));
  assert.ok(html.includes('shapeEdition.switchMode') && html.includes('starfall-offline-b'));
});
test('C01 checkpoint names and planet sizes',()=>{
  for(const id of ['egress','repair','upgrade','escape'])assert.equal(resolveCheckpoint(id).id,id);
  for(const w of [192,288,384,768,1536])assert.equal(savedWidth({v:w===192?1:w===288?2:3,worldSize:w}),w);
});
