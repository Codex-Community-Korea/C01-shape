// Display-only snapshot. Never replay the finish callback or derive a campaign
// reward from this record. Only the live mission owns the end of a sortie.
const fields = ['version','kind','status','practice','entry','chapter','mode',
  'score','kills','index','elapsed','ammo','shield','retries']
const count = (value, max = Number.MAX_SAFE_INTEGER) =>
  Number.isSafeInteger(value) && value >= 0 && value <= max

function valid(r) {
  if (r.kind !== 'sortie-review' || r.version !== 1 ||
      ![null,0,3,4,6].includes(r.entry) || r.practice !== (r.entry !== 0) ||
      !count(r.chapter,6) || r.chapter < (r.entry ?? 0) ||
      !count(r.score) || !count(r.kills) || !count(r.retries) ||
      !count(r.index,5) || !count(r.ammo,8) || !count(r.shield,4) ||
      !Number.isFinite(r.elapsed) || r.elapsed < 0 || r.elapsed > Number.MAX_SAFE_INTEGER) return false
  if (r.entry === null) {
    return r.status === 'abort' && r.mode === 'ready' && r.chapter === 0 &&
      r.elapsed === 0 && r.score === 0 && r.kills === 0 && r.retries === 0
  }
  if (r.status === 'clear') {
    return r.chapter === 6 && (r.mode === 'ending' || r.mode === 'complete') &&
      r.elapsed > 0 && r.kills > 0 && r.score > 0
  }
  if (r.status !== 'abort') return false
  if (r.mode === 'service' || r.mode === 'victory') return r.chapter === 3
  return ['play','paused','lost'].includes(r.mode)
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
  return readReport({
    version: 1, kind: 'sortie-review', status, practice: g.practice ?? true,
    entry: g.entry ?? null, chapter: g.chapter, mode: g.mode,
    score: g.points, kills: g.kills, index: g.ship.index, elapsed: g.elapsed,
    ammo: g.ship.ammo, shield: g.ship.shield, retries: g.retries
  })
}
