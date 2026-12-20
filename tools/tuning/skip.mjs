import {bands, stages, surveyStarts} from '../../src/dev/values.js'

// Serve-only hooks. Keep the normal checkpoint ids for world size, settlement,
// equipment and recovery, and retain the requested alias on the test URL.
export default function skip(file, code) {
  function replace(anchor, replacement) {
    const parts = code.split(anchor)
    if (parts.length !== 2) throw Error('[lab skip] 연결부 확인 필요 ' + file + ' ' + anchor)
    code = parts.join(replacement)
  }
  function after(anchor, line) { replace(anchor, anchor + '\n' + line) }

  if (file === 'src/core/test-stages.js') {
    after('export function resolveCheckpoint(id) {',
      "  if (id === 'contact') return { ...resolveCheckpoint('descent'), time: 10.45, label: '접지 직전' };\n" +
      "  if (id === 'trial') return { ...resolveCheckpoint('reflight'), label: '수리 후 첫 이륙' };\n" +
      "  if (id === 'breakout') return { ...resolveCheckpoint('escape'), label: '강화 기체 출격' };\n" +
      Object.keys(bands).map(id =>
        `  if (id === '${id}') return { ...resolveCheckpoint('reflight'), label: '${stages[id]}' };`
      ).join('\n'))
  }
  if (file === 'src/main.js') {
    after('    if (planet.pending) start(planet.pending, null, null);',
      "    else globalThis.__sfLab?.skip?.title(G, () => start('new', null, saved));")
  }
  if (file === 'src/ui/test-deck.js') {
    after('  const url = new URL(location.href);',
      `  if (${JSON.stringify(surveyStarts)}.includes(url.searchParams.get('labStart'))) url.searchParams.delete('labStart');`)
    after('      await startCheckpoint(target, placeWreck);',
      '      globalThis.__sfLab?.skip?.surface(G, target);')
  }
  if (file === 'src/orbit/main.js') {
    // Build the real hangar controls for a later abort, without loading a
    // preview mesh or starting a second asynchronous renderer transaction.
    replace('function show(idx=ix,v=tab){', 'function show(idx=ix,v=tab,fly=false){')
    replace(' enter(false)', ' enter(fly)')
    replace(' show(selected??(campaign?0:save.pick),0)',
      ' const direct=globalThis.__sfLab?.skip?.hangar(campaign)\n' +
      ' show(direct??selected??(campaign?0:save.pick),0,direct!=null)')
    after('   game.viewsReady=true', '   globalThis.__sfLab?.skip?.ready(game,go,depart)')
    after('function leave(){', ' globalThis.__sfLab?.skip?.cancel()')
  }
  return code
}
