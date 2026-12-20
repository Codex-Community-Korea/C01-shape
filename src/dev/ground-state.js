// In-memory anchors for a single lab session. Never call campaign save/load here.
import { W, H, CS } from '../core/constants.js'
import { B } from '../data/blocks.js'
import { fieldAt, REGIONS } from '../game/regions.js'
import { Pioneer } from '../game/pioneer.js'
import { saveTrees, restoreTrees } from '../world/trees.js'

const ids = new WeakMap(), journals = new WeakMap()
function freeze(data) {
  if (data && typeof data === 'object' && !Object.isFrozen(data)) {
    for (const value of Object.values(data)) freeze(value)
    Object.freeze(data)
  }
  return data
}
let nextId = 0
function identity(object) {
  if (!object) return null
  if (!ids.has(object)) ids.set(object, ++nextId)
  return ids.get(object)
}

function checkGround(G) {
  if (!globalThis.__sfLab?.storage && G.noSave !== true)
    throw Error('저장 기록과 분리된 개발 모드에서만 재생할 수 있습니다.')
  if (G.mode !== 'play' || G.player.dead || G.expedition?.riding || G.buildings?.ghost || !G.world.recordEdits)
    throw Error('지상에서 조종사가 직접 움직일 수 있을 때 다시 녹화하세요.')
}

// These actions have effects outside the pilot and terrain. Reject before
// changing anything, even if an object was replaced by one of the same type.
function boundary(G) {
  const r = G.rally, e = G.expedition, q = G.quests
  return JSON.stringify([
    ...[G, G.player, G.inv, G.world, G.world.blocks, G.world.edits, G.world.trees, G.entities, G.camera, G.fate, G.play, r, e, G.routeAtlas, G.wildlife, G.buildings?.farm].map(identity),
    G.buildings?.list.map(identity), G.entities?.crates?.map(identity),
    G.stats.startTime, G.stats.built, G.stats.deaths, G.stats.kills, G.stats.crafted, G.stats.pets,
    G.play?.got?.size, G.play?.cleared,
    q?.active, q?.ci, q?.si, r?.tries, r?.repaired, r?.levels, r?.track,
    e?.delivered, e?.cargo, e?.upgraded, e?.relays?.length, e?.p?.x, e?.p?.z,
    G.fate?.crisis?.kind, G.fate?.doom?.kind
  ])
}

// World.listeners runs *after* a supporting voxel has dropped a pile of
// scrap. Its setRaw writes never notify listeners. Record the first value
// before either entry point writes, once per touched voxel per world.
function journal(world, inv) {
  const previous = journals.get(world)
  if (previous?.bag === identity(inv) && previous.blocks === identity(world.blocks) &&
      previous.edits === identity(world.edits) && previous.forest === identity(world.trees)) return previous
  // Checkpoint selection can reuse the world with a fresh inventory.
  const log = {
    bag:identity(inv), blocks:identity(world.blocks), edits:identity(world.edits), forest:identity(world.trees),
    base:new Map(), expected:new Map(world.edits), anchors:new WeakSet(),
    changed:new Set(), rows:new Map(), view:Object.freeze([])
  }
  journals.set(world, log)
  if (previous) return log
  for (const name of ['set','setRaw']) {
    const write = world[name]
    world[name] = function(x,y,z,id,...args) {
      if (y < 0 || y >= H) return write.call(this,x,y,z,id,...args)
      const log = journals.get(this)
      const i = this.idx(Math.floor(x), Math.floor(y), Math.floor(z))
      if (this.blocks[i] === id) return write.call(this,x,y,z,id,...args)
      if (!this.recordEdits) {
        log.bag = null
        return write.call(this,x,y,z,id,...args)
      }
      // A stage can change blocks with recording disabled. The visible block
      // and the prior saved edit then legitimately differ at a fresh anchor.
      if (!log.base.has(i)) log.base.set(i, [this.blocks[i], this.edits.get(i) ?? null])
      // Growing and felling both write logs, including a cut via the soil.
      if (id === B.LOG || this.blocks[i] === B.LOG) log.trees = null
      log.changed.add(i)
      const result = write.call(this,x,y,z,id,...args)
      log.base.get(i)[2] = this.blocks[i]
      if (this.edits.has(i)) log.expected.set(i,this.edits.get(i))
      return result
    }
  }
  return log
}

// The tape retains 61 anchors. Unchanged terrain shares one frozen view,
// and even after an edit only the changed rows need new copies.
function terrainView(w,log) {
  if (!log.changed.size) return log.view
  for (const i of log.changed) {
    const [original,edit] = log.base.get(i)
    const current = w.edits.get(i) ?? null
    if (original === w.blocks[i] && edit === current) log.rows.delete(i)
    else log.rows.set(i,freeze([i,[w.blocks[i],current]]))
  }
  log.changed.clear()
  log.view = Object.freeze([...log.rows.values()])
  return log.view
}

function restoreTerrain(G, log, edits, trees) {
  const w = G.world
  function unknownChange() {
    log.bag = null
    throw Error('기록하지 않은 지형 변경이 있습니다. 현재 위치에서 새로 녹화하세요.')
  }
  if (log.expected.size !== w.edits.size) unknownChange()
  for (const [i,id] of log.expected) if (w.edits.get(i) !== id) unknownChange()
  for (const [i,[,,current]] of log.base) if (w.blocks[i] !== current) unknownChange()
  const target = new Map(edits), regions = new Map()
  // setRaw normally fells unsupported trees and drops scrap. The journal
  // already includes those writes, so detach roots until all voxels agree.
  const previous = log.trees !== trees ? new Map(w.trees) : null
  if (previous) w.trees.clear()
  for (const [i,base] of log.base) {
    const [id,edit] = target.get(i) ?? base
    if (w.blocks[i] === id && (w.edits.get(i) ?? null) === edit) continue
    log.changed.add(i)
    const x = i % W, z = Math.floor(i/W) % W
    if (w.blocks[i] !== id) {
      w.setRaw(x,Math.floor(i/(W*W)),z,id)
      w.propContacts.delete(i)
      const key = Math.floor(z/CS)*W + Math.floor(x/CS)
      const area = regions.get(key)
      if (!area) regions.set(key,[x,z,x,z])
      else {
        area[0] = Math.min(area[0],x); area[1] = Math.min(area[1],z)
        area[2] = Math.max(area[2],x); area[3] = Math.max(area[3],z)
      }
    }
    if (edit === null) { w.edits.delete(i); log.expected.delete(i) }
    else { w.edits.set(i,edit); log.expected.set(i,edit) }
  }
  if (previous) {
    restoreTrees(w, trees)
    log.trees = trees
    // A stump and player-placed logs can have identical voxel IDs.
    for (const [key,t] of w.trees) {
      const old = previous.get(key)
      if (old?.base !== t.base || old.top !== t.top || old.leaf !== t.leaf) w.markDirty(t.x,t.z,0)
      previous.delete(key)
    }
    for (const t of previous.values()) w.markDirty(t.x,t.z,0)
  }
  for (const bounds of regions.values()) w.relightArea(...bounds)
  if (regions.size || previous) G.chunks?.flush(G.player.p.x,G.player.p.z,Infinity)
}

// A ground replay can toggle Y and deploy or recover a station with U. Share
// unchanged surveys between anchors, including sessions with long trails.
function surveyView(G,log) {
  const atlas = G.routeAtlas, s = atlas?.survey
  if (!s) return
  const {revision,explored,recording,lastScan,range,hint} = s
  const id = identity(s), prev = log.survey?.id === id ? log.survey : null
  if (!prev || prev.revision !== revision || prev.explored !== explored || prev.data.recording !== recording) {
    const data = s.serialize()
    // Trails only append within a survey. Reuse frozen points instead of
    // retaining up to 61 copies of every recorded step in a long session.
    prev?.data.paths.forEach((path,i)=>{
      const next = data.paths[i]
      data.paths[i] = next.length === path.length ? path : path.concat(next.slice(path.length))
    })
    log.survey = {id,revision,explored,data:freeze(data)}
  }
  // A one-point stroke isn't in the saved paths yet. Longer live strokes
  // must resume by appending to the last path, not a detached copy of it.
  return {
    data:log.survey.data, revision,lastScan,range,hint, active:s.posts.map(post=>post.active),
    drawing:!!s.pen, first:s.pen?.length === 1 ? {...s.pen[0]} : null,
    waypoint:atlas.waypoint ? {...atlas.waypoint} : null, target:G.ui.fieldTarget?.id
  }
}

function restoreSurvey(G,state) {
  if (!state) return
  const atlas = G.routeAtlas
  // Replacing the survey invalidates its routing graph and terrain stamps.
  const s = atlas.survey = new Pioneer(state.data)
  const {revision,lastScan,range,hint} = state
  Object.assign(s,{revision,lastScan,range,hint})
  if (state.drawing) s.pen = state.first ? [{...state.first}] : s.paths.at(-1)
  s.posts.forEach((post,i)=>{post.active=state.active[i]})
  atlas.waypoint = state.waypoint && {...state.waypoint}
  atlas.last = atlas.nextTurn = atlas.route = null
  atlas.sync()
  G.ui.fieldTarget = atlas.points.find(p=>p.id===state.target) ?? REGIONS.find(p=>p.id===state.target) ?? null
}

const fields = ('yaw pitch bodyYaw hp maxHp o2 maxO2 jet maxJet lowO2 inLS iframes checkResume ' +
  'camMode camDist camD camRise camDip camClose pivotY speed aimFace stepT footOff squash ' +
  'boarding boardLean swimming submerged climbingOut diveTime airSource jetCeiling ' +
  'jumpT jumpBuf jumpHeld coyote jumps jetting boostTime labRecoveryUntil labO2Rate labWeaponIndex shootCd precise streak lastBreak tierWarn').split(' ')

export function groundState(G) {
  checkGround(G)
  const {player:p, camera, world:w, entities, inv} = G
  const log = journal(w,inv)
  const lens = camera.userData.sfLabLens
  const climate = G.quests?.climate, farm = G.buildings?.farm
  const state = {
    boundary:boundary(G), t:G.t, dayTime:G.dayTime, stats:{...G.stats}, flags:[...G.flags],
    p:p.p.toArray(), v:p.v.toArray(), camPos:p.camPos.toArray(), grounded:p.body.grounded,
    gravity:p.body.gravity, player:Object.fromEntries(fields.map(k=>[k,p[k]])),
    mine:{...p.mine}, target:p.target && {...p.target}, placement:p.placement && {...p.placement}, shake:G.fx.shake,
    camera:{pos:camera.position.toArray(), rot:camera.quaternion.toArray(), fov:camera.fov,
      lens:lens && {base:lens.base,out:lens.out}},
    walk:G.walkCamera && {time:G.walkCamera.time,pos:G.walkCamera.pos.toArray(),rot:G.walkCamera.rot.toArray()},
    play:G.play && {t:G.play.t,launchCd:G.play.launchCd},
    // The campaign stores observations and the companion in flags. Only the
    // lab also needs the live animals' poses and timers at the start of a clip.
    wildlife:structuredClone(G.wildlife?.captureReplay?.()),
    climate:climate && {time:climate.time,elapsed:climate.elapsed,paving:climate.paving,
      meters:climate.meters,bloomed:climate.bloomed,last:climate.last && {...climate.last}},
    // Copy the selection with the beds so a selected plot keeps its identity.
    farm:farm && structuredClone({starter:farm.starter,plots:farm.plots,seed:farm.seed,
      enabled:farm.enabled,target:farm.target}),
    pin:G.rally?.pin && {...G.rally.pin},
    inventory:structuredClone(inv.serialize()), survey:surveyView(G,log), scanCd:entities.scanCd,
    drops:entities.drops.map(({item,n,m,age,vx,vy,vz,bonus})=>({
      item,n,age,vx,vy,vz,bonus,pos:m.position.toArray(),rot:m.quaternion.toArray()
    })),
    fate:G.fate && {p:{...G.fate.p},peak:{...G.fate.peak}},
    edits:terrainView(w,log), trees:log.trees ??= freeze(saveTrees(w))
  }
  log.anchors.add(freeze(state))
  return state
}

export function restoreGround(G,state) {
  checkGround(G)
  const {player:p, camera, entities, inv} = G
  const log = journals.get(G.world)
  if (!log?.anchors.has(state) || log.bag !== identity(inv) || state.boundary !== boundary(G))
    throw Error('세션, 건물, 탑승 상태 또는 임무가 바뀌었습니다. 현재 지점에서 다시 녹화하세요.')
  restoreTerrain(G,log,state.edits,state.trees)
  G.t = state.t
  G.dayTime = state.dayTime
  if (state.play) Object.assign(G.play,state.play)
  if (G.rally) G.rally.pin = state.pin && {...state.pin}
  Object.assign(G.stats,state.stats)
  G.flags.clear()
  for (const flag of state.flags) G.flags.add(flag)
  restoreSurvey(G,state.survey)
  if (state.fate) {
    Object.assign(G.fate.p,state.fate.p)
    Object.assign(G.fate.peak,state.fate.peak)
  }
  // load() normalizes empty selected slots. A replay must keep the exact slot.
  Object.assign(inv,structuredClone(state.inventory))
  if (state.farm) Object.assign(G.buildings.farm,structuredClone(state.farm))
  const climate = G.quests?.climate
  if (climate) {
    // Chapter six creates its projection on the first simulation tick.
    Object.assign(climate,structuredClone(state.climate) ??
      {time:0,elapsed:Infinity,paving:false,meters:0,bloomed:false,last:null})
    climate.paint(Math.min(1,Math.max(0,(climate.elapsed-1)/4)))
  }
  for (const {m} of entities.drops) {
    entities.scene.remove(m)
    m.traverse(o=>o.material?.dispose())
  }
  entities.drops.length = 0
  for (const {item,n,age,vx,vy,vz,bonus,pos,rot} of state.drops) {
    entities.spawnDrop(item,n,...pos,bonus)
    const d = entities.drops.at(-1)
    Object.assign(d,{age,vx,vy,vz})
    d.m.quaternion.fromArray(rot)
  }
  entities.scanCd = state.scanCd
  p.stopDrill()
  p.jetLoop?.stop()
  p.jetLoop = null
  p.p.fromArray(state.p)
  p.v.fromArray(state.v)
  p.camPos.fromArray(state.camPos)
  for (const k of fields) p[k] = state.player[k]
  if (p.boardMesh) p.boardMesh.visible = !!p.boarding
  Object.assign(p.body,{grounded:state.grounded,gravity:state.gravity})
  Object.assign(p.mine,state.mine)
  p.region = fieldAt(p.p)
  p.target = state.target && {...state.target}
  p.placement = state.placement && {...state.placement}
  p.lookBuilding = null
  G.fx.shake = state.shake
  camera.position.fromArray(state.camera.pos)
  camera.quaternion.fromArray(state.camera.rot)
  camera.fov = state.camera.fov
  if (state.camera.lens) camera.userData.sfLabLens = {...state.camera.lens}
  else delete camera.userData.sfLabLens
  G.walkCamera = state.walk && {time:state.walk.time,
    pos:camera.position.clone().fromArray(state.walk.pos),rot:camera.quaternion.clone().fromArray(state.walk.rot)}
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
  // Each A/B pass gets a fresh copy, after restoring flags, terrain and pilot.
  if (state.wildlife !== undefined) G.wildlife?.restoreReplay?.(structuredClone(state.wildlife))
  return true
}
