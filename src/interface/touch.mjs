export function createTouch() {
  const stick = document.querySelector('#stick')
  const knob = stick.querySelector('i')
  const keys = document.querySelector('#tapkeys')
  const listeners = new AbortController()
  const { signal } = listeners
  const buttons = new Map()
  const queue = new Set()
  let stickId = null, x = 0, z = 0, stickBoost = false

  const clock = document.getElementById('clock')
  clock?.addEventListener('pointerdown', e => e.preventDefault(), { signal })
  clock?.addEventListener('click', () => {
    clock.blur()
    if (document.hidden || clock.closest('[hidden]') || document.getElementById('sheet')?.hidden === false) return
    queue.add({ code: 'KeyT' })
  }, { signal })

  function setStick(dx = 0, dz = 0, radius = 0) {
    const distance = Math.hypot(dx, dz)
    // A resting thumb must not interrupt mining or keep the rover creeping.
    const idle = radius * .1
    const magnitude = radius && distance > idle ? Math.min(1, (distance - idle) / (radius - idle)) : 0
    x = magnitude ? dx / distance * magnitude : 0
    z = magnitude ? dz / distance * magnitude : 0
    stickBoost = radius > 0 && distance >= radius * 0.9
    const travel = radius ? Math.max(0, radius - knob.offsetWidth / 2) : 0
    knob.style.transform = `translate(-50%,-50%) translate(${x * travel}px,${-z * travel}px)`
  }

  function move(e) {
    if (e.pointerId !== stickId) return
    const { left, top, width, height } = stick.getBoundingClientRect()
    setStick(e.clientX - (left + width / 2), top + height / 2 - e.clientY,
      Math.min(width, height) / 2)
  }

  stick.addEventListener('pointerdown', e => {
    if (e.button !== 0 || stickId !== null) return
    e.preventDefault()
    stick.setPointerCapture(e.pointerId)
    stickId = e.pointerId
    move(e)
  }, { signal })

  function actionButton(e) {
    const button = e.target.closest('button[data-key]')
    if (button?.dataset.key && !button.disabled && keys.contains(button)) return button
  }

  // Opening a panel on press releases capture. A synthesized tap on release
  // would then activate whichever new panel button appeared under the thumb.
  keys.addEventListener('touchstart', e => {
    if (actionButton(e)) e.preventDefault()
  }, { signal, passive: false })

  keys.addEventListener('pointerdown', e => {
    const button = actionButton(e)
    if (e.button !== 0 || !button) return
    e.preventDefault()
    // The button can be replaced while its pointer is still down.
    keys.setPointerCapture(e.pointerId)
    const press = { code: button.dataset.key, button }
    buttons.set(e.pointerId, press)
    queue.add(press)
    button.classList.add('active')
  }, { signal })

  // A keyboard or assistive activation has no pointerdown. Do not repeat touch taps.
  keys.addEventListener('click', e => {
    if (e.detail !== 0 || e.pointerType) return
    const button = actionButton(e)
    if (!button) return
    button.blur()
    queue.add({ code: button.dataset.key })
  }, { signal })

  function end(e) {
    if (e.pointerId === stickId) {
      stickId = null
      setStick()
    }
    // Keep completed taps until read(), but discard only the interrupted press.
    const press = buttons.get(e.pointerId)
    if (!press) return
    if (e.type !== 'pointerup') queue.delete(press)
    buttons.delete(e.pointerId)
    if (![...buttons.values()].some(p => p.button === press.button)) press.button.classList.remove('active')
  }

  function clear() {
    if (stickId !== null && stick.hasPointerCapture(stickId)) stick.releasePointerCapture(stickId)
    for (const [id, { button }] of buttons) {
      if (keys.hasPointerCapture(id)) keys.releasePointerCapture(id)
      button.classList.remove('active')
    }
    stickId = null
    setStick()
    buttons.clear()
    queue.clear()
  }

  window.addEventListener('pointermove', move, { signal, capture: true })
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    window.addEventListener(type, end, { signal, capture: true })
  }
  window.addEventListener('blur', clear, { signal })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clear()
  }, { signal })

  function read() {
    const pressed = new Set(), held = new Set()
    for (const { code } of queue) pressed.add(code)
    for (const press of buttons.values()) {
      held.add(press.code)
      if (!press.button.isConnected) {
        const replacement = keys.querySelector(`button[data-key="${press.code}"]`)
        if (replacement) {
          press.button = replacement
          replacement.classList.add('active')
        }
      }
    }
    queue.clear()
    return { x, z, boost: stickBoost || held.has('ShiftLeft'), pressed, held }
  }

  function destroy() {
    listeners.abort()
    clear()
  }

  setStick()
  return { read, clear, destroy }
}
