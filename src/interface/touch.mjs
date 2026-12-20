export function createTouch() {
  const stick = document.querySelector('#stick')
  const knob = stick.querySelector('i')
  const keys = document.querySelector('#tapkeys')
  const listeners = new AbortController()
  const { signal } = listeners
  const buttons = new Map()
  const queue = new Set()
  let stickId = null, x = 0, z = 0, stickBoost = false

  function setStick(dx = 0, dz = 0, radius = 0) {
    const distance = Math.hypot(dx, dz)
    const scale = Math.max(radius, distance)
    x = radius ? dx / scale : 0
    z = radius ? dz / scale : 0
    stickBoost = radius > 0 && distance >= radius * 0.9
    knob.style.transform = `translate(-50%,-50%) translate(${x * radius}px,${-z * radius}px)`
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

  keys.addEventListener('pointerdown', e => {
    const button = e.target.closest('button[data-key]')
    if (e.button !== 0 || !button?.dataset.key || button.disabled || !keys.contains(button)) return
    e.preventDefault()
    // The button can be replaced while its pointer is still down.
    keys.setPointerCapture(e.pointerId)
    const press = { code: button.dataset.key }
    buttons.set(e.pointerId, press)
    queue.add(press)
  }, { signal })

  function end(e) {
    if (e.pointerId === stickId) {
      stickId = null
      setStick()
    }
    // Keep completed taps until read(), but discard only the interrupted press.
    if (e.type !== 'pointerup') queue.delete(buttons.get(e.pointerId))
    buttons.delete(e.pointerId)
  }

  function clear() {
    if (stickId !== null && stick.hasPointerCapture(stickId)) stick.releasePointerCapture(stickId)
    for (const id of buttons.keys()) {
      if (keys.hasPointerCapture(id)) keys.releasePointerCapture(id)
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
    for (const { code } of buttons.values()) held.add(code)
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
