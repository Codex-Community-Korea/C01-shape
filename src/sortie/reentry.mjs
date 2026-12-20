import * as T from 'three'
import { createDescent } from '../race/descent.mjs'
import { createHomecoming } from '../race/homecoming.mjs'
import { createObstacle } from './obstacles.mjs'

// The rail clock and the ship's XY position both belong to the mission.
const duration = 16
const radiusX = 3.65, radiusY = 2.72
const rings = [
  { x: 5.4, y: 2.5, time: 3.65 },
  { x:-5.4, y:-2.3, time: 7.45 },
  { x: 6.0, y:-2.7, time:11.30 },
  { x:-4.8, y: 2.3, time:15.45 }
].map(Object.freeze)
const clamp = T.MathUtils.clamp
const smooth = T.MathUtils.smoothstep
const distance = (ship,gate) => Math.hypot((ship.x-gate.x)/radiusX,(ship.y-gate.y)/radiusY)

function initial() {
  return { target:rings[0], passed:0, missed:0, heat:22, speed:7600, aligned:false,
    flash:0, feedback:'', warned:false, result:null }
}

export function stepReentry(g, dt, emit = () => {}) {
  if (g.chapter !== 7 || g.mode !== 'play' || !Number.isFinite(dt) || dt <= 0) return null
  const s = g.reentry ??= initial()
  if (s.result) return null
  const now = g.t, p = g.ship, gate = s.target
  const air = smooth(now,1,8) * (1-smooth(now,11,16))
  const aligned = gate && distance(p,gate) <= 1
  const boost = g.dash > 0
  const speed = 170 + 7430*(1 - smooth(now,0,duration)) + (boost ? 540 : 0)
  s.speed += (speed - s.speed) * (1-Math.exp(-5*dt))
  // Aim early to brake in the cool lane. Repeated dashes in plasma build heat.
  const rate = 4.5 + air*5 + (boost ? 41 : 0) - (aligned || !gate ? 9.5 : 0)
  s.heat = clamp(s.heat + rate * dt,0,100)
  s.flash = Math.max(0, s.flash - dt)
  if (gate && !s.warned && now >= gate.time - .95 && !aligned) {
    s.warned = true
    emit('alert')
  }
  if (s.heat >= 100) {
    emit('hurt',{ x:p.x, y:p.y, z:0 })
    return s.result = '기체 과열 · 고리 안에서 냉각하세요'
  }
  if (gate && now + 1e-8 >= gate.time) {
    const at = { x:p.x, y:p.y, z:0 }
    s.flash = .66
    if (aligned) {
      s.passed++
      s.heat = Math.max(0,s.heat-15)
      s.feedback = '통과 · 냉각'
      emit('pass',at)
    } else {
      s.missed++
      s.heat = Math.min(100,s.heat+16)
      s.feedback = '이탈 · 열 상승'
      emit('hurt',at)
      if (s.missed > 1) return s.result = '고리 2개 이탈 · 4개 중 3개를 통과하세요'
      if (s.heat >= 100) return s.result = '기체 과열 · 고리 안에서 냉각하세요'
    }
    s.warned = false
    s.target = rings[s.passed+s.missed] ?? null
  }
  s.aligned = !!s.target && distance(p,s.target) <= 1
  if (now + 1e-8 >= duration && s.passed >= 3) return s.result = 'clear'
  return null
}

// The shared descent normally drives a cutscene camera and the craft itself.
// Give it a private rig so live steering and the chase camera remain in control.
function approachSky(parent) {
  const origin = {ship:new T.Vector3()}
  const descent = createDescent(parent,origin)
  const ocean = createHomecoming(parent,origin)
  const camera = new T.PerspectiveCamera(44,1,.18,950)
  const standIn = {root:new T.Group(),update(){}}
  const orbit = parent.getObjectByName('descent')
  const earth = orbit.getObjectByName('earth')
  const rim = orbit.getObjectByName('atmosphere')
  const plasma = orbit.getObjectByName('plasma')
  const clouds = orbit.getObjectByName('cloud-bank')
  const stars = orbit.getObjectByName('starfield')
  const space = orbit.getObjectByName('deep-space')
  const sea = parent.getObjectByName('homecoming')
  const projected = {ship:{x:0,y:-15,z:0,bearing:0}, result:{outcome:'success'}}
  // Stay within the sortie camera's 950 m far plane. The cloud bank and
  // plasma remain at real craft scale in front of the distant planet.
  space.scale.setScalar(.18)
  stars.scale.setScalar(.18)
  plasma.scale.setScalar(.65)
  plasma.renderOrder = 2
  clouds.renderOrder = 1
  sea.scale.setScalar(8)
  sea.getObjectByName('contact-spray').visible = false
  let last = 0
  function update(g,s) {
    const t = g.t
    const approach = smooth(t,0,12.8)
    const mist = smooth(t,9.1,12.4)*(1-smooth(t,12.9,15.8))
    const low = t >= 12.6
    const dt = Math.max(0,t-last)
    last = t
    descent.update(1.8+.51*t,standIn,camera)
    space.visible = !low
    stars.visible = !low
    stars.material.opacity = 1-smooth(t,4.9,10.2)
    // Begin with the Earth off the starboard bow, then dive toward the ocean.
    earth.visible = rim.visible = !low
    const radius = 88 + 135*approach
    earth.scale.setScalar(radius/440)
    earth.position.set(94-111*approach,-70+17*approach,-radius-112-132*(1-approach))
    rim.scale.copy(earth.scale)
    rim.position.copy(earth.position)
    const pressure = smooth(t,1.7,5.6)*(1-smooth(t,10.6,13.3))
    plasma.visible = pressure > 0
    plasma.position.set(g.ship.x,g.ship.y,0)
    plasma.rotation.z = clamp(-(g.vx||0)*.024,-.6,.6)
    plasma.material.uniforms.heat.value = pressure*(.38 + s.heat*.008)
    clouds.visible = mist > 0
    clouds.position.z = (t-11.25)*31
    clouds.material.uniforms.air.value = mist
    if (low) {
      projected.ship.y = -31 + 23*smooth(t,12.6,16)
      ocean.update(projected,dt)
    } else ocean.update(origin,0)
  }
  return { update, dispose() { descent.dispose(); ocean.dispose() } }
}

// Both ends of the guide line lie on the coming ring's plane. Parallax
// therefore cannot turn an off-axis miss into a misleading aligned marker.
function guidance(parent) {
  const geometry = new T.BufferGeometry()
  const positions = new T.BufferAttribute(new Float32Array(6),3)
  geometry.setAttribute('position',positions)
  const path = new T.Line(geometry,new T.LineBasicMaterial({
    color:0xffdf8f,transparent:true,opacity:.92,depthWrite:false,fog:false
  }))
  path.frustumCulled = false
  const focus = new T.Group()
  const disc = (inner,outer,col) => {
    const mesh = new T.Mesh(new T.RingGeometry(inner,outer,32),new T.MeshBasicMaterial({
      color:col,transparent:true,depthWrite:false,fog:false
    }))
    focus.add(mesh)
    return mesh
  }
  const border = disc(.47,.85,0x09293c)
  const cross = disc(.55,.76,0xffffff)
  const dot = disc(0,.16,0xffbd40)
  path.renderOrder = 5
  border.renderOrder = 6
  cross.renderOrder = dot.renderOrder = 7
  parent.add(focus,path)
  function update(g,state,z) {
    focus.visible = !!state.target
    path.visible = focus.visible && !state.aligned
    if (!focus.visible) return
    const p = g.ship, gate = state.target
    focus.position.set(p.x,p.y,z+.25)
    focus.scale.setScalar(.68 + Math.max(0,-z)*.016)
    cross.material.color.setHex(state.aligned ? 0x57ffda : 0xffde8b)
    positions.setXYZ(0,p.x,p.y,z+.1)
    positions.setXYZ(1,gate.x,gate.y,z+.1)
    positions.needsUpdate=true
  }
  function dispose() {
    for (const o of [path,border,cross,dot]) {
      o.geometry.dispose()
      o.material.dispose()
    }
  }
  return {update,dispose}
}

export function createReentry(scene) {
  const root = new T.Group()
  root.name = 'guided-reentry'
  root.visible = false
  let sky,guide,models,disposed=false
  scene.add(root)
  function init() {
    sky = approachSky(root)
    guide = guidance(root)
    models = rings.map((gate,i) => {
      const m = createObstacle('gate')
      m.root.name = 'entry-ring-'+(i+1)
      m.root.position.set(gate.x,gate.y,0)
      m.root.scale.set(radiusX/4.4,radiusY/3.2,1)
      m.root.traverse(o => {
        if (!o.isMesh) return
        o.material.transparent=true
        o.material.fog=false
        o.renderOrder=o.material.depthWrite ? 3 : 4
      })
      root.add(m.root)
      return m
    })
  }
  function update(g) {
    if (disposed) return
    root.visible = g.chapter === 7 && (g.mode === 'play' || g.mode === 'paused' || g.mode === 'lost')
    if (!root.visible) return
    if (!sky) init()
    const s = g.reentry ?? initial()
    sky.update(g,s)
    for (let i=0;i<models.length;i++) {
      const m=models[i], gate=rings[i], time=gate.time-g.t
      m.root.visible = time > -.38 && time < 5
      if (!m.root.visible) continue
      const z = -time*23
      m.root.position.z = z
      m.update(g.t,1,s.aligned ? .8 : 0)
      const fade = smooth(time,-.38,0)*(1-smooth(time,3.85,5))
      m.root.traverse(o => {
        if (!o.isMesh) return
        o.material.opacity = fade * (o.material.depthWrite ? 1 : .65)
      })
    }
    guide.update(g,s,s.target ? (g.t-s.target.time)*23 : 0)
  }
  function dispose() {
    if (disposed) return
    disposed=true
    root.removeFromParent()
    sky?.dispose()
    guide?.dispose()
    models?.forEach(m=>m.dispose())
  }
  return {update,dispose}
}

function steering(g,s) {
  if (!s.target) return '하강 안정 · 착수 준비'
  const remaining = Math.max(0,s.target.time-g.t).toFixed(1)+'초'
  if (s.aligned) return '정렬 완료  ·  유지  '+remaining
  const dx = s.target.x-g.ship.x, dy = s.target.y-g.ship.y
  const x = Math.abs(dx) > 1.4 ? dx > 0 ? '→' : '←' : ''
  const y = Math.abs(dy) > 1 ? dy > 0 ? '↑' : '↓' : ''
  return x+y+'  이동  ·  '+remaining
}

export function drawReentry(ctx,g,w,h) {
  if (g.chapter !== 7 || g.mode !== 'play') return
  const s=g.reentry ?? initial()
  const width = Math.min(w-24,620)
  const cx=w/2, left=cx-width/2, right=cx+width/2
  const cyan='#70ffe7', amber='#ffbb60', red='#ff7b86'
  const hot = s.heat >= 70, heatColor = hot ? red : amber
  const row = 134
  const compact=width<490
  function label(str,x,y,size,tint,maxWidth,align='center') {
    ctx.fillStyle = tint
    ctx.textAlign = align
    ctx.textBaseline = 'middle'
    ctx.font = 'bold '+size+'px Arial,"Malgun Gothic",sans-serif'
    ctx.fillText(str,x,y,maxWidth)
  }
  ctx.save()
  if (s.flash > 0 || hot) {
    const flash = s.flash>0
    const tint = flash && s.feedback.startsWith('통과') ? cyan : red
    const fade = ctx.createLinearGradient(0,0,w,0)
    fade.addColorStop(0,tint)
    fade.addColorStop(.17,tint+'00')
    fade.addColorStop(.83,tint+'00')
    fade.addColorStop(1,tint)
    ctx.globalAlpha = flash ? s.flash*.6 : .14+.05*Math.sin(g.t*8)
    ctx.fillStyle = fade
    ctx.fillRect(0,0,w,h)
    ctx.globalAlpha = 1
  }
  ctx.fillStyle = '#051626e8'
  ctx.fillRect(left,row-18,width,38)
  const flank=width*.245
  label('고리 '+s.passed+' / 4',left+12,row-5,15,cyan,flank-18,'left')
  label('3개 이상 통과',left+12,row+10,11,'#e4efff',flank-18,'left')
  const steer = s.flash>0 ? s.feedback : steering(g,s)
  const tint = s.flash>0 ? s.feedback.startsWith('통과') ? cyan : red : s.aligned ? cyan : '#fff7da'
  label(steer,cx,row+1,compact?15:18,tint,width-2*flank-6)
  const x=right-flank, span=flank-12
  label('열 '+Math.round(s.heat)+'%',x,row-5,13,heatColor,compact?span:span*.44,'left')
  if (!compact) label(Math.round(s.speed)+' m/s',right-12,row-5,12,'#e1f0ff',span*.53,'right')
  ctx.fillStyle='#425161'
  ctx.fillRect(x,row+6,span,5)
  ctx.fillStyle=heatColor
  ctx.fillRect(x,row+6,span*s.heat/100,5)
  ctx.restore()
}
