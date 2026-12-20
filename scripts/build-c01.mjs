// Both offline entry points keep their independent game state. Share only
// large, immutable data literals so both modes fit into a single local HTML.
import { readFileSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { parseSync, Visitor } from 'rolldown/utils';
import assert from 'node:assert/strict';

import {join} from 'node:path';
export function assemble(staging) {
const resources = new Map();
function entry(name) {
  const html = readFileSync(join(staging,name+'.html'), 'utf8');
  const tag = '<script type="module">';
  const pos = html.indexOf(tag);
  assert.ok(pos > 0 && pos === html.lastIndexOf(tag));
  const shell = html.slice(0, pos);
  const js = html.slice(pos + tag.length, html.lastIndexOf('</script>'));
  const ast = parseSync(name + '.js', js);
  assert.equal(ast.errors.length, 0);
  assert(!ast.program.body.some(node => /^(Export|Import)/.test(node.type)), 'Non-standalone module');
  const patches = [];
  function collect(node) {
    if (node.end - node.start < 1024) return;
    const raw = js.slice(node.start, node.end);
    if (!/^[\x22\x27\x60]/.test(raw) || raw.at(-1) !== raw[0]) return;
    const value = raw.slice(1, -1);
    if (!value.startsWith('data:') && /[^A-Za-z\d+/=]/.test(value)) return;
    if (!resources.has(raw)) resources.set(raw, resources.size);
    patches.push({ start:node.start, end:node.end, idx:resources.get(raw) });
  }
  new Visitor({
    Literal(node) { if (typeof node.value === 'string') collect(node); },
    TemplateLiteral(node) { if (!node.expressions.length) collect(node); }
  }).visit(ast.program);
  let start = 0;
  const chunks = [];
  for (const p of patches.sort((a,b)=>a.start-b.start)) {
    assert(p.start >= start);
    chunks.push(js.slice(start,p.start), '__shapeMedia[' + p.idx + ']');
    start = p.end;
  }
  chunks.push(js.slice(start));
  return { shell, module:chunks.join('') };
}

const main = entry('STARFALL'), lab = entry('STARFALL-B');
assert.equal(main.shell.slice(main.shell.indexOf('<body>')),lab.shell.slice(lab.shell.indexOf('<body>')));
const css = [...lab.shell.matchAll(/<style>([\s\S]*?)<\/style>/g)].map(m=>m[1]).join('\n');
assert(css && resources.size > 20);
const shell = main.shell.replace('<style>','<style id="mainStyle">')
  .replace('</head>', () => '<style id="labStyle" media="not all">' + css + '</style>\n</head>');
const boot = readFileSync(new URL('./edition-entry.js',import.meta.url), 'utf8');
const body = [
  boot,
  'const __shapeMedia = [', [...resources.keys()].join(',\n'), '];',
  'if (shapeEdition.lab) { await (async()=>{', lab.module, '})(); }',
  'else { await (async()=>{', main.module, '})(); }'
].join('\n');
assert(!/<\/script/i.test(body));
const assembled = shell + '<script type="module">\n' + body + '\n</script>\n</body>\n</html>\n';
assert(Buffer.byteLength(assembled) < 50000000, 'Unexpected media duplication');
mkdirSync('dist',{recursive:true});
writeFileSync(join(staging,'assembled.html'), assembled);
renameSync(join(staging,'assembled.html'),'dist/STARFALL.html');
console.log('C01 offline game', Buffer.byteLength(assembled), 'bytes,',resources.size,'shared resources');
}
