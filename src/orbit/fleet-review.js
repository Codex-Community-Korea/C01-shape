// A repaint (purchase, retry, or selecting the same hull) isn't a new comparison.
const selections = new WeakMap()
const strengths = ['안정성 1위', '가속과 선회 균형', '가속력 1위', '선회력 1위', '안정적인 장거리 비행', '최고 속도 1위']

export function reviewFleet(root, ships, ix, specFor = stats => stats) {
  const el = id => root.getElementById(id)
  const deck = el('deck')
  const story = deck.classList.contains('story')
  const last = selections.get(root)
  const previous = last?.story !== story ? null : last.ix === ix ? last.previous : last.ix
  selections.set(root, { story, ix, previous })
  deck.classList.add('fleetReview')

  const name = index => ships[index][0] + ' ' + ships[index][1]
  const summary = el('fleetSummary')
  summary.hidden = false
  summary.querySelector('strong').textContent = strengths[ix]
  summary.querySelector('span').textContent = previous == null ? '다른 기체를 골라 비교' : name(previous) + ' 대비'
  const spec = el('spec')
  spec.classList.toggle('comparing', previous != null)
  Array.from(spec.children).forEach((row, i) => {
    row.querySelector('.fleetDelta')?.remove()
    if (previous == null) return
    const delta = specFor(ships[ix][5])[i] - specFor(ships[previous][5])[i]
    const label = document.createElement('span')
    label.className = 'fleetDelta'
    label.dataset.trend = delta > 0 ? 'up' : delta < 0 ? 'down' : 'same'
    label.textContent = delta > 0 ? '+' + delta : String(delta)
    row.append(label)
  })

  const rack = el('rack')
  Array.from(rack.children).forEach((button, i) => {
    button.classList.toggle('fleetPrevious', i === previous)
    button.title = name(i) + ' · ' + strengths[i]
  })
  const drive = el('drive')
  drive.querySelector('.fleetName')?.remove()
  const active = document.createElement('span')
  active.className = 'fleetName'
  active.setAttribute('aria-hidden', 'true')
  active.textContent = name(ix)
  drive.prepend(active)
}
