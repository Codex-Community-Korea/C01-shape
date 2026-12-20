import { clips, marker, mp3, sourceRate } from './field-recordings.js';

function encodedBytes(mp3) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(mp3);
  const raw = atob(mp3);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

// Some decoders keep the MP3 encoder delay or the silent header frame.
// Locate the packer's reference pulse in the guard region before all clips.
function leadingFrames(data, rate) {
  let peak = 0;
  for (let i = 1; i < rate * .11; i++) {
    if (Math.abs(data[i]) > Math.abs(data[peak])) peak = i;
  }
  if (!(Math.abs(data[peak]) > .2)) return null;
  return peak - Math.round(marker * rate / sourceRate);
}

function matchLoopEdges(data, rate) {
  // Distribute the remaining codec / fractional-frame error across 0.5 ms.
  // The loop keeps its exact duration and its original level.
  const last = data.length - 1;
  const error = (data[0] - data[last]) * .5;
  const n = Math.round(rate * .0005);
  for (let i = 0; i < n; i++) {
    const correction = error * (.5 + .5 * Math.cos(Math.PI * i / n));
    data[i] -= correction;
    data[last - i] += correction;
  }
}

export class Recordings {
  constructor(ctx, pack={clips,mp3}) {
    this.pack=pack;
    this.ctx = ctx;
    this.buffers = new Map();
  }

  // Called by the audio engine on user activation. Repeated gestures share
  // the same decode, including when the codec or Web Audio is unavailable.
  load() {
    return this.pending ??= this._decode().catch(() => false).then(ok => {
      this.failed = !ok;
      return ok;
    });
  }

  async _decode() {
    const ctx = this.ctx;
    if (!ctx?.decodeAudioData || !ctx.createBuffer) return false;
    const decoded = await ctx.decodeAudioData(encodedBytes(this.pack.mp3).buffer);
    if (!this.ctx || !decoded?.getChannelData) return false;
    const rate = decoded.sampleRate;
    if (!Number.isFinite(rate) || rate <= 0) return false;
    const source = decoded.getChannelData(0);
    const shift = leadingFrames(source, rate);
    if (shift === null) return false;
    const ready = new Map();
    for (const [id, offset, count, loop] of this.pack.clips) {
      const start = shift + Math.round(offset * rate / sourceRate);
      const length = Math.round(count * rate / sourceRate);
      if (start < 0 || start + length > source.length) return false;
      const buffer = ctx.createBuffer(1, length, rate);
      const data = buffer.getChannelData(0);
      data.set(source.subarray(start, start + length));
      if (loop) matchLoopEdges(data, rate);
      ready.set(id, buffer);
    }
    this.buffers = ready;
    return true;
  }

  sample(id) {
    return this.buffers.get(id) ?? null;
  }

  dispose() {
    this.ctx = null;
    this.buffers.clear();
    this.pending = null;
  }
}
