import { Vector3 } from 'three'

export const bindings = ['KeyW','KeyS','KeyA','KeyD','ShiftLeft','ShiftRight','KeyG','KeyK',
  'Space','Escape','KeyF','KeyC','Enter','KeyR','Digit1','Digit2','Digit3','Digit4','Digit5','Digit6']
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi,x))

// The host consumes one-shot commands on a fixed step, never on OS key repeat.
export function connect(canvas, onPause, codes = bindings) {
  const cleanup = new AbortController()
  const held = new Set(), queue = new Set()
  let drag = null, dx = 0, dy = 0, paused = false
  const on = (el, name, fn) => el.addEventListener(name, fn, {signal:cleanup.signal})
  const typing = el => el?.isContentEditable || el?.closest?.('input,select,textarea,[contenteditable=true]')
  const button = el => el?.closest?.('button')
  function clear() {
    held.clear()
    queue.clear()
    if (drag && canvas.hasPointerCapture(drag.pointerId)) canvas.releasePointerCapture(drag.pointerId)
    drag = null
    dx = dy = 0
  }
  function pause(value) {
    clear()
    if (paused !== value) {
      paused = value
      onPause?.(paused)
    }
  }
  on(window,'keydown', e => {
    // macOS can omit keyup for keys released while Command is held.
    if (e.metaKey) { held.clear(); queue.clear(); return }
    if (e.ctrlKey || e.altKey || typing(e.target) || !codes.includes(e.code)) return
    if (button(e.target) && (paused || e.code !== 'Escape')) return
    e.preventDefault()
    if (e.repeat) return
    if (e.code === 'Escape') return pause(!paused)
    if (!paused && !held.has(e.code)) {
      held.add(e.code)
      queue.add(e.code)
    }
  })
  on(window,'keyup', e => held.delete(e.code))
  on(window,'focusin', e => { if (typing(e.target) || button(e.target)) clear() })
  on(window,'blur', () => pause(true))
  on(document,'visibilitychange', () => { if (document.hidden) pause(true) })
  on(canvas,'pointerdown', e => {
    // The first finger may already be on the stick. One canvas drag owns the camera.
    if (paused || drag || e.button !== 0 || (!e.isPrimary && e.pointerType !== 'touch')) return
    canvas.setPointerCapture(e.pointerId)
    drag = e
  })
  on(canvas,'pointermove', e => {
    if (paused || !drag || e.pointerId !== drag.pointerId) return
    dx += e.clientX - drag.clientX
    dy += e.clientY - drag.clientY
    drag = e
  })
  for (const name of ['pointerup','pointercancel','lostpointercapture'])
    on(canvas,name,e => { if (drag?.pointerId === e.pointerId) drag = null })
  const down = code => held.has(code)
  function read() {
    const frame = { x:Number(down('KeyD'))-Number(down('KeyA')), z:Number(down('KeyW'))-Number(down('KeyS')),
      boost:down('ShiftLeft') || down('ShiftRight'), align:down('KeyG'), fire:down('KeyK') || queue.has('KeyK'),
      dx,dy,pressed:new Set(queue),held:new Set(held) }
    queue.clear()
    dx = dy = 0
    return frame
  }
  return { read, clear, pause, get paused(){return paused}, destroy(){cleanup.abort(); clear()} }
}

export function fitView(renderer, camera, w, h, low = false, dpr = window.devicePixelRatio) {
  if (!(w>0 && h>0)) return
  camera.aspect = w/h
  camera.updateProjectionMatrix()
  renderer.setPixelRatio(Math.min(dpr,low ? 1 : 1.75))
  renderer.setSize(w,h,false)
}

// Right turn is positive. Forward at zero heading is -Z, altitude is +Y.
export function chase(camera) {
  const at = new Vector3(), desired = new Vector3()
  let heading = 0, tilt = 0, ready = false
  return {
    reset(){ ready = false; tilt = 0 },
    face(angle){heading=angle;tilt=.18;ready=true},
    get heading(){return heading},
    update(target, bearing, input, dt, response, flight = false, floor) {
      const gain = 1 - Math.exp(-response*dt)
      if (!ready) heading = bearing
      const delta = bearing-heading
      heading += flight ? Math.atan2(Math.sin(delta),Math.cos(delta))*gain : input.dx*.005
      tilt = flight ? 0 : clamp(tilt + input.dy*.004, -.32, .96)
      const distance = flight ? 12 : 5.6
      const back = distance*Math.cos(tilt)
      desired.set(target.x - back*Math.sin(heading), target.y + (flight ? 4.1 : 2.55) + distance*Math.sin(tilt),
        target.z + back*Math.cos(heading))
      // Smooth the flight heading only. Smoothing world translation too would
      // leave the camera tens of metres behind the ship at boost speed.
      if (flight || !ready) camera.position.copy(desired)
      else camera.position.lerp(desired, gain)
      if (floor) camera.position.y = Math.max(camera.position.y, floor(camera.position.x,camera.position.z)+.45)
      at.set(target.x, target.y + (flight ? .8 : 1.25), target.z)
      camera.lookAt(at)
      ready = true
    }
  }
}
