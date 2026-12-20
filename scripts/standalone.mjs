// Make a file:// build next to the normal static site. No server or network required.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import assert from 'node:assert/strict';

export function standalone(staging, offlineB) {
const dir = join(staging,offlineB ? 'lab' : 'main');
const output = join(staging,offlineB ? 'STARFALL-B.html' : 'STARFALL.html');
const read = path => readFileSync(join(dir, path), 'utf8');
const data = (path, mime) => 'data:' + mime + ';base64,' + readFileSync(join(dir, path)).toString('base64');
const images = new Set(['tex', 'journey'].flatMap(folder =>
  readdirSync(join(dir, folder)).filter(f => f.endsWith('.jpg')).map(f => folder + '/' + f)));

let moduleTag;
const shell = read('index.html')
  .replace(/<script [^>]*src="([^"]+\.js)"[^>]*><\/script>/, (_, src) => {
    const js = read(src)
      .replace(/licenses\/(?:three|Barlow|mars-sound|scene-effects|fflate)\.txt/g, path => data(path,'text/plain'))
      .replace(/(["'`])(?:\.\/)?((?:tex|journey)\/[\w-]+\.jpg)\1/g, (_, q, path) => {
      images.delete(path);
      return q + data(path, 'image/jpeg') + q;
    });
    moduleTag = '<script type="module">' + js.replace(/<\/script/gi, '<\\/script') + '</script>';
    return '';
  })
  .replace(/<link rel="stylesheet" [^>]*href="([^"]+\.css)"[^>]*>/, (_, src) => {
    // Desktop Chrome uses WOFF2. Retain every weight, style and Unicode range.
    const css = read(src)
      .replace(/(format\("woff2"\)),url\([^)]*\.woff\)format\("woff"\)/g, '$1')
      .replace(/url\(["']?([^"')]+\.(woff2?|webp))["']?\)/g,
      (_, file, ext) => 'url(' + data(join(dirname(src), file), ext === 'webp' ? 'image/webp' : 'font/' + ext) + ')');
    assert(!css.includes('url(./'), 'Unexpected external stylesheet asset');
    return '<style>' + css + '</style>';
  });
// Parse the visible shell and its styles before the large offline payload.
// Concatenation keeps dollar sequences in the game module completely literal.
const end = shell.lastIndexOf('</body>');
assert(moduleTag && end > shell.indexOf('id="loading"') && shell.includes('id="loading"'));
const html = shell.slice(0,end) + moduleTag + '\n' + shell.slice(end);
assert.equal(images.size, 0, 'Missing inline images: ' + [...images].join(', '));
assert(html.includes('<style>') && html.includes('<script type="module">'), 'Unexpected Vite output');
if (offlineB) {
  assert(html.includes('starfall-offline-b') && html.includes('__sfLab'), 'Missing B entry');
  assert(!shell.includes('name="lab-revision"'), 'Offline build should never poll a server');
}
writeFileSync(output, html);
}
