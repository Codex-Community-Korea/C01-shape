import {line} from '../orbit/circuits.mjs'
import {bands, surveyStarts} from './values.js'

// Only move a freshly created lab ship. A zone entry is a station along the
// route, with no pickups, bonus, damage or flight result from the skipped leg.
function placeShip(g, distance, speed) {
  // Observation stations face down the -Z axis. Only the escape winds
  // through the canyon and follows the centre of the climbing corridor.
  const nose = g.v.clone().set(0, 0, -1)
  const survey = g.mission === 'survey'
  if (survey) g.p.set(0, 0, -distance)
  else g.p.copy(line(1, distance))
  const heading = survey ? nose : line(1, distance + 50).sub(g.p).normalize()
  g.attitude.setFromUnitVectors(nose, heading)
  g.v.copy(heading).multiplyScalar(speed)
  g.speed = speed
  g.next = 0
  while (g.next < g.gates.length - 1 && -g.gates[g.next].position.z <= distance)
    g.gates[g.next++].visible = false
  if (g.mission === 'escape') g.pass = g.next
  g.expedition?.seek?.()
}

// A request belongs to one launch only. Retries, returning to the hangar
// and ordinary campaign play must keep their normal briefings and controls.
export function installSkip(lab) {
  let opening = false, pending = null
  const isolated = () => globalThis.__sfLab === lab && !!lab.storage

  lab.skip = {
    title(G, start) {
      if (!isolated() || !surveyStarts.includes(lab.stage) || G.mode !== 'title' || G.testMode) return
      if (lab.demo === true) lab.ship = 0
      else if (!Number.isInteger(lab.ship) || lab.ship < 0 || lab.ship > 5) lab.ship = 1
      opening = true
      try { start() } finally { opening = false }
    },

    hangar(campaign) {
      if (!opening || !campaign) return
      opening = false
      pending = { id: lab.stage, ship: lab.ship }
      return lab.ship
    },

    surface(G, { sourceId: id, ship }) {
      pending = null
      if (id !== 'trial' && id !== 'breakout' && !Object.hasOwn(bands, id)) {
        if (lab.captureReady && isolated() && G.testMode && G.noSave) lab.captureReady()
        return
      }
      if (!isolated() || !G.testMode || !G.noSave || G.mode !== 'play' ||
          G.flight?.shipIndex !== ship || G.cine.active || !G.rally?.canFly ||
          Boolean(G.rally.tries) !== (id === 'breakout')) return

      // Rally owns launch eligibility, the selected hull and its installed kit.
      // Finish Departure normally so the rig, player and camera are restored.
      G.rally.launch()
      if (G.cine.cur?.kind !== 'liftoff') return
      pending = { id, ship }
      G.cine.skip()
      G.cine.update(0)
    },

    ready(game, go, depart) {
      const request = pending
      pending = null
      if (!request || !isolated() || request.ship !== game.shipIndex) return
      const {id} = request
      if (game.lesson || !['ready', 'run'].includes(game.state)) return
      if (surveyStarts.includes(id)) {
        if (!game.story || game.trial) return
        if (id === 'briefing') {
          lab.captureReady?.()
          return
        }
      } else if (!game.trial || (game.story && id !== 'trial')) return
      game.sortie?.skip()
      if (game.state === 'ready') (game.trial ? go : depart)()
      if (game.state !== 'run') return
      if (id === 'preimpact' && game.mission === 'survey') {
        Object.assign(game, {time:27, protection:3, surveyStarted:true, cockpit:true})
        placeShip(game, 3700, 150)
      } else if (Object.hasOwn(bands, id) && game.mission === 'escape') {
        game.surveyStarted = false
        placeShip(game, bands[id], 0)
      }
      // ready() runs in the camera warm-up pass, after the original pose
      // was drawn. Hold the first frame rendered with the new pose.
      queueMicrotask(() => lab.captureReady?.())
    },

    cancel() { pending = null }
  }
}
