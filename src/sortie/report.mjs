// Display-only snapshot. Never replay the finish callback or derive a campaign
// reward from this record. Only the live mission owns the end of a sortie.
const fields = ['version','kind','status','practice','entry','chapter','mode',
  'score','kills','index','elapsed','ammo','shield','retries']
const count = (value, max = Number.MAX_SAFE_INTEGER) =>
  Number.isSafeInteger(value) && value >= 0 && value <= max

function valid(r) {
  if (r.kind !== 'sortie-review' || r.version !== 1 ||
      ![null,0,3,4,6,7].includes(r.entry) || r.practice !== (r.entry !== 0) ||
      !count(r.chapter,7) || r.chapter < (r.entry ?? 0) ||
      !count(r.score) || !count(r.kills) || !count(r.retries) ||
      !count(r.index,5) || !count(r.ammo,8) || !count(r.shield,4) ||
      !Number.isFinite(r.elapsed) || r.elapsed < 0 || r.elapsed > Number.MAX_SAFE_INTEGER) return false
  if (r.entry === null) {
    return r.status === 'abort' && r.mode === 'ready' && r.chapter === 0 &&
      r.elapsed === 0 && r.score === 0 && r.kills === 0 && r.retries === 0
  }
  // A direct atmospheric run has no enemies. A run through the asteroid
  // must still have destroyed at least its core, even if retried at entry.
  if (r.entry === 7) {
    if (r.kills !== 0) return false
    // Only the three- or four-ring landing bonus is possible in this practice mode.
    if (r.status === 'clear' ? ![875,1000].includes(r.score) : r.score !== 0) return false
  }
  if (r.status === 'clear') {
    return r.chapter === 7 && (r.mode === 'ending' || r.mode === 'complete') &&
      r.elapsed >= 16 - 1e-8 && r.score > 0 && (r.entry === 7 || r.kills > 0)
  }
  if (r.status !== 'abort') return false
  if (r.mode === 'service' || r.mode === 'victory') return r.chapter === 3
  return (['play','paused','lost'].includes(r.mode)||r.mode==='armory'&&r.chapter<7)
}

export function readReport(input) {
  try {
    const source = typeof input === 'string' ? JSON.parse(input) : input
    if (!source || typeof source !== 'object' || ![Object.prototype,null].includes(Object.getPrototypeOf(source)) ||
        Reflect.ownKeys(source).length !== fields.length) return null
    const result = {}
    for (const key of fields) {
      const field = Object.getOwnPropertyDescriptor(source,key)
      if (!field?.enumerable || !Object.hasOwn(field,'value')) return null
      result[key] = field.value
    }
    return valid(result) ? result : null
  } catch {
    return null
  }
}

export function createReport(g,status) {
  if (!g?.ship) return null
  if (status === 'clear' && (g.reentry?.result !== 'clear' || ![3,4].includes(g.reentry.passed))) return null
  return readReport({
    version: 1, kind: 'sortie-review', status, practice: g.practice ?? true,
    entry: g.entry ?? null, chapter: g.chapter, mode: g.mode,
    score: g.points, kills: g.kills, index: g.ship.index, elapsed: g.elapsed,
    ammo: g.ship.ammo, shield: g.ship.shield, retries: g.retries
  })
}
