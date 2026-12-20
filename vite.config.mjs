import { defineConfig, loadEnv } from 'vite'
import { dirname, resolve } from 'node:path'
import { existsSync } from 'node:fs'
import { createHash } from 'node:crypto'

// An optional, local-only tuning panel. No sibling checkout required to play.
export default defineConfig(({mode}) => {
  const root = process.cwd()
  const panel = loadEnv(mode, root, 'FIELD_').FIELD_PANEL
  const enabled = !!panel && existsSync(panel) && mode === 'development'
  return {
    publicDir:false,
    // Parallel previews can share node_modules but resolve different optional tools.
    cacheDir: enabled ? 'node_modules/.vite-field-' + createHash('sha256').update(root).digest('hex').slice(0,12) : undefined,
    resolve:{alias:{'@field-panel':enabled ? resolve(panel) : 'virtual:no-panel'}},
    plugins:[{name:'optional-panel',resolveId(id){if(id==='virtual:no-panel') return id},
      load(id){if(id==='virtual:no-panel') return 'export const mountTweakbar = () => null'}}],
    server:{fs:{allow:enabled ? [root, dirname(panel)] : [root]}},
    optimizeDeps:{include:['three']}
  }
})
