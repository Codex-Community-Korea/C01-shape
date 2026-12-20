import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { defineConfig } from 'vite';

// Keep the original GLBs for authoring and dev. Deflate before Base64, then
// inflate just the selected hull, using the same library as the studio map.
export const packedHulls = {
  name: 'starfall-packed-hulls', enforce: 'pre', apply: 'build',
  load(id) {
    const [file, query] = id.split('?');
    if (!file.endsWith('.glb') || !new URLSearchParams(query).has('inline')) return;
    const packed = gzipSync(readFileSync(file), {level: 9});
    return 'export default "data:application/gzip;base64,' + packed.toString('base64') + '"';
  },
};

// Keep the large inline script single-byte. Rolldown escapes Korean text
// without changing the strings seen by the game.
export const output = {charset: 'ascii'};
export default defineConfig({
  base: './', plugins: [packedHulls],
  build: { modulePreload: false, chunkSizeWarningLimit: 46000, rolldownOptions: {output} },
});
