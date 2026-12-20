import { defineConfig, loadEnv } from 'vite'
import { dirname, resolve } from 'node:path'
import { existsSync } from 'node:fs'

// An optional, local-only tuning panel. No sibling checkout required to play.
export default defineConfig(({mode}) => {
  const root = process.cwd()
  const panel = loadEnv(mode, root, 'FIELD_').FIELD_PANEL
  const enabled = !!panel && existsSync(panel) && mode === 'development'
  return {
    publicDir:false,
    resolve:{alias:{'@field-panel':enabled ? resolve(panel) : 'virtual:no-panel'}},
    plugins:[{name:'optional-panel',resolveId(id){if(id==='virtual:no-panel') return id},
      load(id){if(id==='virtual:no-panel') return 'export const mountTweakbar = () => null'}}],
    server:{fs:{allow:enabled ? [root, dirname(panel)] : [root]}},
    optimizeDeps:{include:['three']}
  }
})
