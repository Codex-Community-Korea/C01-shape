import { build } from 'esbuild'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const source = join(root, 'src') + sep
const three = fileURLToPath(new URL('../', import.meta.resolve('three')))
const destination = join(root, 'dist', 'STARFALL.html')
const template = readFileSync(join(root, 'index.html'), 'utf8')
const entry = /<script\s+type=["']module["']\s+src=["']\/?src\/main\.mjs["']\s*>\s*<\/script>/i
if (!entry.test(template) || !/<\/head>/i.test(template)) {
  throw new Error('index.html에 head와 src/main.mjs 모듈이 필요합니다.')
}
const shell = template.replace(entry, '')
if (/<(?:script|base|iframe|object|embed)\b|\s(?:srcset|(?:src|href|poster)\s*=(?!\s*["'](?:data:|#)))/i.test(shell)) {
  throw new Error('HTML에서 외부 파일을 불러올 수 없습니다. 미디어와 CSS는 src에서 import하세요.')
}

// Treat Vite-style relative URLs as imports. esbuild can then bundle, de-duplicate
// and audit these assets just like CSS url() and ordinary JS media imports.
const media = 'png jpg jpeg gif webp avif svg wav mp3 ogg m4a mp4 webm woff woff2 ttf'
const mediaLoaders = Object.fromEntries(media.split(' ').map(ext => ['.' + ext, 'dataurl']))
const assetURLs = {
  name: 'local-media',
  setup(builder) {
    builder.onLoad({ filter: /\.m?js$/ }, ({ path }) => {
      if (!path.startsWith(source)) return
      const code = readFileSync(path, 'utf8')
      if (!code.includes('import.meta.url')) return
      const imports = []
      const contents = code.replace(
        /\bnew\s+URL\(\s*(['"])(\.{1,2}\/[^'"\\\n]+)\1\s*,\s*import\.meta\.url\s*,?\s*\)/g,
        (_, quote, asset) => {
          const id = '__inlineMedia' + imports.length
          imports.push('import ' + id + ' from ' + JSON.stringify(asset))
          return 'new URL(' + id + ')'
        }
      )
      if (contents.includes('import.meta.url')) throw new Error('정적 상대 미디어 경로를 사용하세요. ' + path)
      return { contents: [...imports, contents].join('\n'), loader: 'js' }
    })
  }
}

const { outputFiles, metafile } = await build({
  absWorkingDir: root,
  entryPoints: ['src/main.mjs'],
  bundle: true, format: 'esm', platform: 'browser', target: 'es2022',
  minify: true, charset: 'utf8', legalComments: 'inline',
  write: false, metafile: true, outdir: 'dist',
  define: {
    'import.meta.env.DEV': 'false', 'import.meta.env.PROD': 'true',
    'import.meta.env.MODE': '"production"', 'import.meta.env.BASE_URL': '"./"',
    'import.meta.hot': 'undefined'
  },
  loader: mediaLoaders, plugins: [assetURLs]
})

for (const path of Object.keys(metafile.inputs)) {
  const absolute = resolve(root, path)
  if (absolute.startsWith(three)) continue
  if (!absolute.startsWith(source) || /(?:^|[/\\])(?:tests?|field|team|harness|dev)(?:[/\\]|$)|\.(?:test|spec)\./i.test(path)) {
    throw new Error('배포 대상이 아닌 모듈입니다. ' + path)
  }
}
for (const output of Object.values(metafile.outputs)) {
  for (const ref of output.imports) {
    if (!/^(?:data:|#)/i.test(ref.path)) throw new Error('외부 파일 참조가 남았습니다. ' + ref.path)
  }
}
const js = outputFiles.find(f => f.path.endsWith('.js'))?.text
const css = outputFiles.find(f => f.path.endsWith('.css'))?.text
if (!js || outputFiles.length !== (css == null ? 1 : 2)) throw new Error('외부 출력 파일이 남았습니다.')
const license = readFileSync(join(three, 'LICENSE'), 'utf8')
const policy = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:; connect-src data: blob:; worker-src blob:"
const html = template
  .replace(/<head\b[^>]*>/i, tag => tag + '\n<meta http-equiv="Content-Security-Policy" content="' + policy + '">')
  .replace(/<\/head>/i, () => css ? '<style>' + css + '</style>\n</head>' : '</head>')
  .replace(entry, () => '<!-- Three.js\n' + license + '-->\n<script type="module">' + js + '</script>')
if (/render_game_to_text|tweakbar|lil-gui|xqc:sample|방금 장면 저장|@vite\/client|import\.meta\.env\./i.test(html)) {
  throw new Error('배포 HTML에 개발자 도구가 포함되었습니다.')
}

// Publish only the complete, checked artifact. Keep the last good build on failure.
mkdirSync(join(root, 'dist'), { recursive: true })
const pending = destination + '.' + process.pid
writeFileSync(pending, html, { flag: 'wx' })
renameSync(pending, destination)
console.log('dist/STARFALL.html · ' + Buffer.byteLength(html).toLocaleString('en-US') + ' bytes')
