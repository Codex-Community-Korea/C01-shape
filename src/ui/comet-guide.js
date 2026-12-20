import { Vector3 } from 'three';
import { clamp } from '../core/constants.js';
import { G } from '../core/state.js';
import { curveU } from '../render/curve.js';
import { IC } from './icons.js';

const point = new Vector3();
const forward = new Vector3();

// The event has already placed the nearest copy for the pilot. Rewrapping it
// around the shoulder camera can pick the opposite copy at a world seam.
export function cometCue(camera, position, width, height, banner, digging = false, touch = false) {
  const { x, z } = camera.position;
  point.copy(position);
  point.y -= curveU.uCurve.value * ((point.x - x) ** 2 + (point.z - z) ** 2);
  const dx = point.x - x, dy = point.y - camera.position.y, dz = point.z - z;
  camera.getWorldDirection(forward); // also brings matrixWorldInverse up to date
  point.applyMatrix4(camera.matrixWorldInverse);
  const depth = -point.z;
  if (depth > camera.near) point.applyMatrix4(camera.projectionMatrix);
  const visible = depth > camera.near && Math.abs(point.x) <= 1 && Math.abs(point.y) <= 1;

  // Stay in the clear strip between the alert, side panels and reticle.
  const side = clamp(width * .18 - 76, 48, 230);
  const top = Math.min(-56, banner ? 110 - height * .28 : 160 - height * .5);
  const right = digging ? (width > 700 ? 0 : -width * .27) : side;
  let cx, cy, angle;
  if (visible) {
    const sx = point.x * width / 2, sy = -point.y * height / 2;
    // Leave the head and its glow exposed even on a close pass.
    const radius = Math.min(height * .14, 1.5 * height * camera.projectionMatrix.elements[5] / depth);
    const gap = radius + 60;
    cy = clamp(sy - gap, top, -56);
    // As the comet climbs, ease the tag to one side of the head instead
    // of covering it. The objective stack occupies the right edge.
    const left = Math.min(right, -Math.min(230, width * .26));
    const shift = (radius + 98) * Math.sqrt(Math.max(0, 1 - ((sy - cy) / gap) ** 2));
    cx = clamp(sx + (sx < (left + right) / 2 ? shift : -shift), left, right);
  } else {
    // Perspective divides by a negative depth behind the lens. Use actual
    // turn and tilt here, so a high target behind us never sends us over
    // the pitch stop or points in the mirrored direction.
    const flat = Math.hypot(dx, dz);
    const yaw = flat ? Math.atan2(dz * forward.x - dx * forward.z, dx * forward.x + dz * forward.z)
      * flat / Math.hypot(flat, dy) : 0;
    const pitch = Math.asin(clamp(forward.y, -1, 1)) - Math.atan2(dy, flat);
    angle = Math.atan2(pitch, yaw);
    cx = Math.min(right, Math.cos(angle) * side);
    cy = top + (1 + Math.sin(angle)) * (-56 - top) / 2;
  }
  // Short phones have a clear lane above the hotbar, between both thumbs.
  // In portrait share the status row with Lumi instead of covering her text.
  if (touch && height < 460) {
    cx = width >= 428 ? clamp(cx, 196 - width / 2, width / 2 - 232) : -18;
    cy = width >= 400 ? Math.min(62, height / 2 - 102) : height / 2 - 138;
  } else if (touch && width < 500) {
    if (height < 700) {
      cx = width / 2 - 80;
      cy = 233 - height / 2;
    } else {
      cx = Math.max(cx, 80 - width / 2);
      cy = Math.max(cy, 290 - height / 2);
    }
  }
  // Aim from the final label position. Off-screen turns still use camera yaw.
  if (visible) angle = Math.atan2(-point.y * height / 2 - cy, point.x * width / 2 - cx);
  // Slide the pointer around the outside of the label, on the exact sightline.
  const u = Math.cos(angle), v = Math.sin(angle);
  const offset = 1 / Math.max(Math.abs(u) / 65, Math.abs(v) / 29);
  return { cx, cy, ax: u * offset, ay: v * offset, angle };
}

export function updateCometGuide(ui) {
  const comet = G.events?.comet;
  if (!comet || G.mode !== 'play' || G.menu || G.paused || G.player.dead || G.filmMode || G.photoCam) {
    if (ui.cometGuide && !ui.cometGuide.el.hidden) ui.cometGuide.el.hidden = true;
    return;
  }
  if (!ui.cometGuide) {
    const el = document.createElement('div');
    el.className = 'cometGuide';
    el.innerHTML = `${IC.comet}혜성<span class="cometTimer" role="timer" aria-label="혜성 충돌까지"><b></b>초</span>
      <svg class="cometArrow" viewBox="-10 -11 20 22" aria-hidden="true">
        <path d="M9 0 -7 -9 -3 0 -7 9Z"/>
      </svg>`;
    ui.hudEl.append(el);
    ui.cometGuide = { el, timer: el.querySelector('b'), arrow: el.querySelector('.cometArrow') };
  }
  const { el, timer, arrow } = ui.cometGuide;
  const seconds = Math.ceil(comet.T - comet.t);
  if (timer.textContent !== String(seconds)) {
    timer.textContent = seconds;
    el.classList.toggle('imminent', seconds <= 3);
  }
  const banner = !!G.fate?.crisis || !ui.alertEl.classList.contains('hidden') || !ui.q('#cd').classList.contains('hidden')
    || ui.q('#toasts').childElementCount > 0;
  const { cx, cy, ax, ay, angle } = cometCue(G.camera, comet.mesh.position, innerWidth, innerHeight,
    banner, !ui.q('#digFocus').hidden, ui.hudEl.classList.contains('touchField'));
  if (el.hidden) el.hidden = false;
  el.style.transform = `translate(${cx}px, ${cy}px) translate(-50%, -50%)`;
  arrow.style.transform = `translate(${ax}px, ${ay}px) rotate(${angle}rad)`;
}
