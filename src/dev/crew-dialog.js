import { G } from '../core/state.js'
import { wdelta } from '../core/constants.js'
import { sweepCamera } from '../game/physics.js'
import { clearKeys } from './recorder.js'
import { commandCrew, crewState } from './crew.js'

const choices = [
  ['follow', '같이 가요', '좋아요. 뒤따라갈게요.', '동행 취소'],
  ['home', '기지로 돌아가세요', '알겠어요. 기지로 복귀할게요.', '복귀 취소'],
  ['guide', '고철이 있는 곳으로 안내해 주세요', '제가 앞장설게요. 고철이 있는 곳까지 같이 가요.', '고철 안내 취소']
]
const duties = {
  '정비사': '기지 설비를 살피고 있어요. 쓸 만한 고철이 보이면 챙겨 두세요.',
  '탐사원': '주변을 돌아보고 있어요. 찾는 곳이 있나요?',
  '생명유지 담당': '산소 공급을 점검하고 있어요. 멀리 갈 땐 잔량을 꼭 확인하세요.',
  '통신원': '기지와 연락을 주고받고 있어요. 전할 말이 있나요?'
}

function greeting(s) {
  if (s.oxygen < 25) return s.safe ? '잠시만요. 산소를 채우고 있어요.' : '산소가 얼마 안 남았어요. 먼저 보충하러 가야 해요.'
  if (s.danger) return s.safe ? '위험이 지나갈 때까지 여기서 기다려요.' : '지금은 위험해요. 안전한 곳으로 먼저 이동해요.'
  if (s.action === 'follow') return '옆에 있을게요. 어디로 갈까요?'
  if (s.action === 'guide') return s.status === '채굴 지점 도착' ? '여기예요. 이 근처를 살펴보세요.' : '길을 안내할게요. 너무 멀리 떨어지지 마세요.'
  if (s.action === 'home' || G.sky.night > .65) return '오늘은 기지에서 좀 쉬려고요.'
  if (!s.safe && s.oxygen < 50) return '산소통이 반도 안 남았네요. 곧 돌아가야겠어요.'
  return duties[s.role]
}

// Prefer the resident under the reticle. Within reach, someone beside the
// player can also be addressed, but never talk through a wall or across floors.
function nearby(requested) {
  const residents = G.entities.colonists
  if (!residents.length || (requested && !residents.includes(requested))) return null
  const p = G.player, eye = p.eye, forward = p.forward()
  let best = null, weight = Infinity
  for (const c of requested ? [requested] : residents) {
    const x = wdelta(c.p.x, p.p.x), z = wdelta(c.p.z, p.p.z)
    const distance = Math.hypot(x, c.p.y - p.p.y, z)
    if (distance > 5) continue
    const dir = eye.clone().set(x, c.p.y + 1.35 - eye.y, z)
    const length = dir.length()
    const align = dir.normalize().dot(forward)
    const score = align > .9 ? (1 - align) * 10 + distance * .04 : distance + 2
    if (score >= weight || sweepCamera(G.world, eye, dir, length) < length - .05) continue
    best = c
    weight = score
  }
  return best
}

function node(tag, text, cls) {
  const el = document.createElement(tag)
  if (text) el.textContent = text
  if (cls) el.className = cls
  return el
}

export function installCrewDialog(lab) {
  if (lab.openCrewDialog) return
  let prompt, label, current, buttons
  const enabled = () => globalThis.__sfLab === lab && lab.v.crew === true &&
    G.mode === 'play' && !G.player.dead && !G.expedition?.riding && !G.buildings.ghost &&
    !G.testDeck?.paused && !G.filmMode && !lab.record?.playing && G.input.enabled !== false
  const opened = () => G.ui?.overlayName === 'crew'
  Object.defineProperty(lab, 'crewDialogOpen', {get: opened})

  lab.openCrewDialog = requested => {
    if (!enabled() || G.menu || G.paused) return false
    const c = nearby(requested)
    if (!c) return false
    const s = crewState(c)
    const body = node('div')
    body.style.cssText = 'display:grid;gap:9px;width:100%;min-width:0;line-height:1.55;word-break:keep-all'
    const meta = node('div')
    meta.style.cssText = 'color:var(--k-mute);font-size:14px'
    const result = node('div', greeting(s))
    result.id = 'crewResult'
    result.setAttribute('role', 'status')
    result.style.cssText = 'min-height:3.1em;font-size:17px;margin:2px 0 6px'
    body.append(meta, result)
    const panel = G.ui.panel('주민과 대화', body)
    panel.id = 'crewDialog'
    panel.style.width = 'min(430px,94vw)'
    // On narrow screens the lab dock would cover the native close button.
    panel.append(node('style', '@media (max-width:1280px){#sf-lab{visibility:hidden}}'))
    panel.querySelector('h2').textContent = c.name + ' · ' + s.role
    panel.setAttribute('role', 'dialog')
    panel.setAttribute('aria-label', c.name + ' 주민과 대화')
    const render = state => {
      meta.textContent = ['산소 ' + Math.round(state.oxygen) + '%', state.safe ? '산소 공급 중' : '산소통 사용 중',
        state.status, state.destination].filter(Boolean).join(' · ')
      buttons.forEach((button, i) => {
        const selected = state.action === choices[i][0]
        button.className = selected ? 'btn gold' : 'btn'
        button.setAttribute('aria-pressed', String(selected))
        button.textContent = (i + 1) + '　' + (selected ? choices[i][3] + ' · 하던 일로 돌아가세요' : choices[i][1])
      })
    }
    buttons = choices.map(([action, , answer]) => {
      const button = node('button')
      button.type = 'button'
      button.dataset.crew = action
      button.style.textAlign = 'left'
      button.onclick = () => {
        if (!opened() || current !== c || !enabled()) return
        const before = crewState(c)
        if (!before || before.distance > 5) return G.ui.closeAll(false)
        const cancel = before.action === action
        if (!commandCrew(c, cancel ? 'routine' : action)) {
          result.textContent = '지금은 안내할 고철이 없어요.'
          return
        }
        const after = crewState(c)
        result.textContent = cancel ? '알겠어요. 하던 일로 돌아갈게요.' :
          after.danger ? '기억해 둘게요. 안전해지면 움직여요.' : answer
        render(after)
      }
      body.append(button)
      return button
    })
    render(s)
    if (prompt) prompt.hidden = true
    current = c
    clearKeys(G)
    G.player.stopDrill()
    G.ui.open('crew', panel)
    buttons[0].focus({preventScroll: true})
    return true
  }

  function update() {
    if (opened()) {
      if (!enabled() || !G.entities.colonists.includes(current) || crewState(current).distance > 5)
        G.ui.closeAll(false)
      return
    }
    current = buttons = null
    const c = enabled() && !G.menu && !G.paused && nearby()
    if (!c) {
      if (prompt && !prompt.hidden) prompt.hidden = true
      return
    }
    if (!prompt) {
      prompt = node('div', '', 'prompt')
      prompt.id = 'crewPrompt'
      label = node('span')
      prompt.append(node('b', 'N'), label)
      G.ui.hudEl.append(prompt)
    }
    const text = c.name + ' · 대화'
    if (label.textContent !== text) label.textContent = text
    const busy = !document.getElementById('prompt').classList.contains('hidden')
    prompt.style.top = busy ? 'calc(50% + 112px)' : ''
    prompt.hidden = false
  }
  window.setInterval(update, 100)
  window.addEventListener('keydown', e => {
    const target = e.composedPath?.()[0] ?? e.target
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || target.matches?.('input,select,textarea,[contenteditable]')) return
    if (!opened()) {
      if (e.code !== 'KeyN' || e.repeat || !lab.openCrewDialog()) return
    } else {
      // Native ESC handling waits for keyup before re-locking the pointer.
      if (e.code === 'Escape' || /^F\d+$/.test(e.code)) return
      const digit = /^(?:Digit|Numpad)([123])$/.exec(e.code)
      if (!e.repeat && digit) buttons[Number(digit[1]) - 1].click()
      if (!e.repeat && e.code === 'KeyN') G.ui.closeAll(true)
    }
    e.stopImmediatePropagation()
    if (!['Tab', 'Enter', 'Space'].includes(e.code)) e.preventDefault()
  }, true)
}
