import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
const directory = new URL('../dist/', import.meta.url);
const html = readFileSync(new URL('STARFALL.html', directory), 'utf8');
test('release folder contains one self-contained player for both modes', () => {
  assert.deepEqual(readdirSync(directory).filter(f=>!f.startsWith('.')), ['STARFALL.html']);
  assert.equal((html.match(/<script type="module">/g)||[]).length, 1);
  assert(!/<script\s+[^>]*\bsrc\s*=|<link\s+[^>]*rel="stylesheet"/i.test(html));
  for (const term of ['shapeEdition.lab', 'data-terra=', 'data-demo=', 'shape.c01.', 'starfall-offline-b'])
    assert.ok(html.includes(term), 'missing entry point '+term);
  for (const term of ['shape.onsite.save.', 'starfall.save.', '/__lab/revision', 'sourceMappingURL=', 'import.meta.env.'])
    assert.ok(!html.includes(term), 'unexpected runtime dependency');
  assert.ok(Buffer.byteLength(html)<50000000);
});
test('license notices are bundled and the player has no local paths, team docs or environment files', () => {
  for (const name of ['three','Barlow','mars-sound','scene-effects','fflate']) {
    const data=readFileSync(new URL('../public/licenses/'+name+'.txt',import.meta.url));
    assert.ok(html.includes(data.toString('base64')),name);
  }
  for(const term of ['creativecommons.org/licenses/by/4.0/','solarsystemscope.com/textures/','polyhaven.com/','OrbitGrid'])
    assert.ok(html.includes(term),term);
  const code=html.replace(/\\u([a-f0-9]{4})/gi,(_,hex)=>String.fromCharCode(parseInt(hex,16)));
  for (const term of ['/Users/','/private/tmp/','/home/','docs/work/','review/', '.env.local','-----BEGIN PRIVATE KEY-----','OPENAI_API_KEY','GITHUB_TOKEN','github_pat_'])
    assert.ok(!code.includes(term), 'private build material in player');
});
