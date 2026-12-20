// Reuse exactly the simulator's transforms. Keep the regular six-ship build intact.
import {build} from 'vite';
import {packedHulls, output} from '../vite.config.js';
import {realpathSync} from 'node:fs';
import {resolve} from 'node:path';
import {normalizePath} from 'vite';
import {applyLab} from '../tools/tuning/transform.mjs';

export async function buildLab(outDir) {
const root = normalizePath(realpathSync(resolve(import.meta.dirname, '..')));
await build({
  root, configFile: false, base: './', logLevel: 'warn',
  plugins: [packedHulls, {
    name: 'starfall-offline-b', enforce: 'pre', transform(code, id) {
      const path = normalizePath(id.split('?')[0]);
      if (!path.startsWith(root+'/src/') || !/[.]m?js$/.test(path)) return;
      const file = path.slice(root.length+1);
      if (file.startsWith('src/dev/')) return;
      const edited = applyLab(file,code);
      if (edited !== code) return {code:edited,map:null};
    },
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        const initial = `<style>
       :where(html,body){margin:0;background:#080e17;color:#e6f1f4;height:100%;overflow:hidden}
       :where(#loading){position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;background:#080e17;color:#edf5fb;gap:16px;font:14px system-ui}
       :where(#loading .logo){font:italic 900 44px system-ui;letter-spacing:.025em}
       :where(#loading .tip){color:#9ee6df}
       body:has(#loading) #sf-lab{visibility:hidden}
      </style>`;
        return html.replace('<head>', '<head>'+initial+'<meta name="starfall-offline-b" content="1">')
          .replace('/src/main.js','/src/dev/boot.js');
      }
    }
  }],
  build: {
    outDir, emptyOutDir: true, chunkSizeWarningLimit: 46000,
    modulePreload: false, cssCodeSplit: false, reportCompressedSize: false,
    rolldownOptions: {output: {...output, codeSplitting: false}}
  }
});
}
