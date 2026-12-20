import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';

const root = new URL('../',import.meta.url);
const read = file => readFileSync(new URL(file,root));
test('six GLB hulls, flight images and ground textures are embedded in the player',()=>{
  const html = read('dist/STARFALL.html').toString();
  const hulls = [...html.matchAll(/data:application\/gzip;base64,([a-z0-9+/=]+)/gi)]
    .map(m => gunzipSync(Buffer.from(m[1],'base64')));
  for (const id of 'ABCDEF') {
    const model = read('src/orbit/assets/'+id+'.glb');
    assert.ok(hulls.some(h=>h.equals(model)),id);
  }
  for (const dir of ['public/tex','public/journey','src/orbit/assets']) {
    const files = readdirSync(new URL('../'+dir,import.meta.url), {recursive:true});
    for (const path of files.filter(f=>/\.(jpg|png|ttf|bin)$/i.test(f))) {
      assert.ok(html.includes(read(dir+'/'+path).toString('base64')), path);
    }
  }
});
