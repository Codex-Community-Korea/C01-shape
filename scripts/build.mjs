import { build } from 'vite';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { standalone } from './standalone.mjs';
import { buildLab } from './build-offline-b.mjs';
import { assemble } from './build-c01.mjs';

// Only replace the playable file after both variants and all notices are ready.
mkdirSync('node_modules', {recursive:true});
const staging = mkdtempSync(join(process.cwd(),'node_modules','.shape-build-'));
try {
  await build({build:{outDir:join(staging,'main'),emptyOutDir:true,reportCompressedSize:false}});
  standalone(staging, false);
  await buildLab(join(staging,'lab'));
  standalone(staging, true);
  assemble(staging);
} finally {
  rmSync(staging,{recursive:true,force:true});
}
