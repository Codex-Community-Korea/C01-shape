import { G } from '../core/state.js';
import { B } from '../data/blocks.js';
import { waterDepth } from '../game/immersion.js';

const interval = {
  step: .1, jump: .11, land: .14, mine_hit: .115, block_break: .145,
  pickup: .1, place: .09, craft: .17, build: .22, typewriter: .09, ui_click: .055,
  whoosh: .14, explosion: .25, meteor_impact: .25, comet_impact: .5, pod_land: .22, thunder: .6,
  pickup_rare: .28, notify: .3, heal: .4, levelup: .45, quest_complete: .6, chapter_complete: .9
};
// Short answers to the score's E–B motif. These are action confirmations,
// so the effects fader owns them even when background music is muted.
// Rows give delay, recorded piano key, played key and gain.
const signals = {
  pickup_rare: [[0, 67, 71, .31], [.107, 76, 76, .38]],
  notify: [[0, 67, 69, .37], [.033, 76, 76, .18]],
  heal: [[0, 60, 62, .29], [.164, 67, 66, .38]],
  levelup: [[0, 60, 64, .35], [.091, 67, 71, .32], [.235, 76, 78, .37]],
  quest_complete: [[0, 55, 57, .32], [.046, 67, 64, .38], [.254, 67, 71, .43]],
  chapter_complete: [[0, 48, 50, .39], [.059, 60, 62, .36], [.238, 67, 69, .41], [.524, 76, 76, .45]]
};
const dust = ['dust1', 'dust2', 'dust3'];
const clamp = (v, a, b) => Math.max(a, Math.min(b, Number.isFinite(v) ? v : a));
const metal = id => id === B.PANEL || id === B.SCRAP || id === B.BARRIER || id === B.LAMP;
const brittle = id => id === B.ICE || id === B.GLASS || id === B.CRYSTAL || id === B.CRYSTAL_LAMP;
const loose = id => id === B.SAND || id === B.DARKSAND || id === B.REGOLITH || id === B.GRASS || !id;

// Only the source itself is single-use. Keep the filter, gain and stereo path
// for the next contact, with no open connection to a previous suit's bus.
class Voice {
  constructor(ctx, highpass = 0) {
    this.ctx = ctx;
    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.Q.value = -.5;
    this.level = ctx.createGain();
    this.pan = ctx.createStereoPanner();
    this.filter.connect(this.level);
    this.level.connect(this.pan);
    if (highpass) {
      this.high = ctx.createBiquadFilter();
      this.high.type = 'highpass';
      this.high.frequency.value = highpass;
      this.high.connect(this.filter);
    }
    this.ended = e => { if (e.target === this.source) this.clear(true); };
  }

  open(buffer, bus, pan, cutoff) {
    const src = this.source = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.onended = this.ended;
    this.filter.frequency.value = Math.min(cutoff, this.ctx.sampleRate * .45);
    this.pan.pan.value = clamp(pan, -1, 1);
    this.level.gain.cancelScheduledValues(this.ctx.currentTime);
    src.connect(this.high ?? this.filter);
    this.pan.connect(bus);
    return src;
  }

  clear(ended = false) {
    const src = this.source;
    if (!src) return;
    this.source = null;
    src.onended = null;
    if (!ended) { try { src.stop(); } catch {} }
    src.disconnect();
    this.pan.disconnect();
  }
}

export class FieldFoley {
  constructor(audio, bank) {
    this.audio = audio;
    this.ctx = audio.ctx;
    this.bank = bank;
    this.voices = [];
    this.motors = new Map();
    this.paths = new Map();
    this.until = Object.create(null);
    this.stride = this.strike = this.dust = 0;
    this.seed = 1917;
    this.player = G.player;
    this.time = G.t;
    this.onState = () => { if (this.ctx.state !== 'running') this.quiet(); };
    this.ctx.addEventListener?.('statechange', this.onState);
  }

  // Audio variation must not consume any gameplay random draws.
  _random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  silent() {
    return this.ctx.state !== 'running' || globalThis.document?.hidden || !this.audio.volumes.master ||
      !this.audio.volumes.sfx || G.paused || G.testDeck?.paused || G.player?.dead || G.player?.hidden;
  }

  // A missing primary sample returns false to select the existing synth.
  // A busy pool drops a layer instead of spawning extra fallback voices.
  _hit(id, level, rate, pan, cutoff, delay = 0, limit = 0, bus = this.audio.sfxBus) {
    const buffer = this.bank.sample(id);
    if (!buffer) return false;
    let i = 0;
    while (this.voices[i]?.source) i++;
    if (i >= 10) return true;
    const voice = this.voices[i] ??= new Voice(this.ctx);
    const src = voice.open(buffer, bus, pan, G.player?.submerged ? Math.min(cutoff, 1100) : cutoff);
    const at = this.ctx.currentTime + delay;
    rate = clamp(rate, .52, 1.8);
    // Only continuous textures can start mid-recording. A shortened impact
    // still needs its original attack, even during a fast series of taps.
    const texture = id === 'gravel' || id === 'bubbles' || id === 'air';
    const len = Math.min(limit || (id === 'explosion' ? 1.92 : .65), buffer.duration / rate);
    const offset = texture ? this._random() * Math.max(0, buffer.duration - len * rate) : 0;
    const gain = voice.level.gain;
    gain.setValueAtTime(0, at);
    gain.linearRampToValueAtTime(level, at + Math.min(texture ? .012 : .0015, len * .2));
    gain.setValueAtTime(level, at + len * (limit ? .58 : .8));
    gain.linearRampToValueAtTime(0, at + len);
    src.playbackRate.value = rate;
    this.active = true;
    src.start(at, offset);
    src.stop(at + len);
    return true;
  }

  _boot(name, level, pitch, pan, cutoff) {
    const p = G.player, feet = p?.p;
    const step = name === 'step', jump = name === 'jump';
    // Movement has already advanced a fraction of a block on takeoff.
    const id = feet && G.world?.get?.(Math.floor(feet.x), Math.floor(feet.y - (jump ? .55 : .12)), Math.floor(feet.z));
    const wet = feet && waterDepth(feet.y, G.water?.level) > .025;
    const left = ++this.stride % 2;
    this.dust = (this.dust + 1 + (this._random() < .5 ? 1 : 0)) % 3;
    const key = wet ? (left ? 'wet1' : 'wet2') : metal(id) ? (left ? 'plate1' : 'plate2') :
      brittle(id) ? 'ice' : loose(id) ? dust[this.dust] : (left ? 'crunch1' : 'crunch2');
    const speed = clamp(p?.speed, 0, 10);
    const rate = pitch * (step ? .83 + .016 * speed : jump ? 1.13 : .75) * (.97 + this._random() * .06);
    const weight = step ? .73 + speed * .027 : jump ? .41 : .61;
    const side = pan + (step ? (left ? -.075 : .075) : 0);
    const ice = key === 'ice' && step;
    const air = ice ? 3400 : wet || !loose(id) ? 6500 : id === B.SAND || id === B.DARKSAND ? 2900 : 4400;
    const limit = step && speed > 5 ? Math.min(.33, 2.1 / speed) : 0;
    // A boot presses a thin crust. Reserve the full fracture for the drill.
    const gain = ice ? .41 : 1;
    if (!this._hit(key, level * weight * gain, ice ? rate * .89 : rate, side, Math.min(cutoff, air), 0, limit)) return false;
    if (ice) this._hit(dust[this.dust], level * weight * .55, .96 * rate, side, Math.min(cutoff, 1900), .014, limit);
    // Buckle movement follows the foot. Landings also compress the boot sole.
    if (name === 'land') this._hit(key === 'plate2' ? 'plate1' : 'plate2', level * .34, .64, pan, 540, .012);
    if (!step || (speed > 5 && this.stride % 5 === 0)) {
      this._hit('latch', level * .23, .89 + this._random() * .2, pan - .08, 3500, .047 + this._random() * .03);
    }
    return true;
  }

  play(name, volume = 1, pitch = 1, pan = 0, distance = 0) {
    if (this.disposed || G.mode !== 'play' || !Object.hasOwn(interval, name)) return false;
    const button = name === 'ui_click' || name === 'typewriter';
    if (button && G.paused) return false;
    const notes = signals[name];
    const inMenu = name === 'craft' || name === 'build' || button || notes;
    if (this.update() || (G.menu && !inMenu) || !volume) return true;
    const t = this.ctx.currentTime;
    if (t < this.until[name]) return true;
    const player = G.player;
    // A wide cut can emit nine breaks. Do not also tap on its final frame.
    if (name === 'mine_hit' && player?.mine?.prog >= 1) return true;
    this.until[name] = t + interval[name];
    if (name === 'land') this.until.step = t + .14;
    const d = clamp(distance, 0, 1000);
    const level = clamp(volume, 0, 1) / (1 + d * .08);
    const cutoff = Math.max(550, 8300 / (1 + d * .18));
    pitch = clamp(pitch, .5, 1.7);
    if (notes) {
      if (!this.bank.sample('piano-' + notes[0][1])) return false;
      if (t < this.until.signal && name !== 'chapter_complete') return true;
      this.until.signal = t + .12;
      for (const [at, root, key, gain] of notes) {
        this._hit('piano-' + root, level * gain, pitch * 2 ** ((key - root) / 12),
          pan, Math.min(cutoff, 6200), at, name === 'chapter_complete' ? 1.16 : .71);
      }
      return true;
    }
    if (name === 'step' || name === 'jump' || name === 'land') return this._boot(name, level, pitch, pan, cutoff);

    const id = player?.target?.id;
    const rate = pitch * (.955 + this._random() * .09);
    if (button) {
      const typing = name === 'typewriter';
      return this._hit('switch', level * (typing ? .17 : .38), rate * (typing ? .83 : 1.06), pan, typing ? 2900 : 7200);
    }
    if (name === 'whoosh') return this._hit('air', level * .27, rate, pan, Math.min(cutoff, 4600), 0, .43);
    if (name === 'pod_land') return this._hit('metal', level * .56, rate * .62, pan, Math.min(cutoff, 1950));
    if (name === 'explosion' || name === 'meteor_impact' || name === 'comet_impact' || name === 'thunder') {
      const close = name === 'explosion', distant = name === 'thunder';
      return this._hit('explosion', level * (distant ? .32 : .48), rate * (close ? 1.08 : distant ? .84 : .94),
        pan, Math.min(cutoff, close ? 6800 : distant ? 910 : 3300));
    }
    if (name === 'mine_hit' || name === 'block_break') {
      const breaking = name === 'block_break', odd = ++this.strike % 2;
      const key = brittle(id) ? 'ice' : metal(id) ? 'metal' :
        breaking || loose(id) ? (odd ? 'crunch1' : 'crunch2') : (odd ? 'pick1' : 'pick2');
      const force = breaking ? .7 : brittle(id) || metal(id) ? .26 : .39;
      if (!this._hit(key, level * force, rate * (breaking ? .89 : 1.04), pan,
          Math.min(cutoff, breaking ? 7200 : 4400), 0, breaking ? 0 : .132)) return false;
      if (breaking) this._hit('gravel', level * .39, rate, pan + .1, Math.min(cutoff, 4200), .029, .26);
      return true;
    }
    if (name === 'pickup') return this._hit('latch', level * .53, rate * 1.22, pan, Math.min(cutoff, 6200));
    if (name === 'place') return this._hit('plate1', level * .64, rate * .78, pan, Math.min(cutoff, 2900));
    const build = name === 'build';
    if (!this._hit(build ? 'metal' : 'wrench', level * (build ? .34 : .41), rate * (build ? .78 : 1), pan, Math.min(cutoff, 5300))) return false;
    if (build) this._hit('wrench', level * .31, rate * .93, pan + .07, cutoff, .109);
    this._hit('latch', level * .4, rate * 1.15, pan, cutoff, build ? .405 : .278);
    return true;
  }

  water(kind, bus) {
    if (this.disposed || G.mode !== 'play' || kind === 'air') return false;
    if (this.update() || G.menu) return true;
    const rate = .89 + this._random() * .19;
    if (kind === 'stroke') {
      if (G.player?.submerged) return this._hit('bubbles', .25, rate, 0, 1100, 0, .29, bus);
      return this._hit(this._random() < .5 ? 'wet1' : 'wet2', .21, rate, 0, 2400, 0, 0, bus);
    }
    const dive = kind === 'dive';
    if (!this._hit(dive ? 'splash' : 'surface', .4, rate, 0, 5100, 0, 0, bus)) return false;
    if (dive) this._hit('bubbles', .23, rate, .085, 1100, .19, .34, bus);
    return true;
  }

  loop(name, volume, pitch, pan) {
    if (this.disposed || G.mode !== 'play') return null;
    if (name === 'drill') return this.drill(volume, pitch, pan);
    const rover = name === 'engine_hum';
    if (!rover && name !== 'jetpack') return null;
    const body = this.bank.sample(rover ? 'motor' : 'engine');
    const detail = this.bank.sample(rover ? 'gravel' : 'air');
    if (!body || !detail) return null;
    const silent = this.update();
    this.motors.get(name)?.handle.stop(0);
    const ctx = this.ctx;
    if (!this.paths.has(name)) this.paths.set(name, [new Voice(ctx, 74), new Voice(ctx, 98)]);
    const paths = this.paths.get(name);
    for (const voice of paths) voice.clear();
    const pilot = G.player, owner = rover ? G.expedition : pilot;
    let level = clamp(volume, 0, 1), speed = clamp(pitch, .5, 2), lastLoad, lastLevel, lastContact;
    const tick = () => {
      const t = ctx.currentTime;
      // Airborne tyres lose their rolling texture. The motor still turns.
      const contact = !rover || owner?.body?.grounded !== false;
      const load = rover ? clamp((speed - .7) / 1.1, 0, 1) : speed;
      const fresh = !paths[0].source;
      if (!fresh && Math.abs(lastLoad - load) < .003 && Math.abs(lastLevel - level) < .0005 &&
          !!lastLevel === !!level && lastContact === contact) return;
      lastLoad = load; lastLevel = level; lastContact = contact;
      for (const [i, voice] of paths.entries()) {
        const buffer = i ? detail : body;
        const rate = rover ? (i ? .64 + .81 * load : .82 + .6 * load) : (i ? 1.17 : .94) * load;
        const weight = rover ? (i ? (contact ? .44 * Math.sqrt(load) : 0) : .57) : (i ? .44 : .21);
        if (!voice.source) {
          const src = voice.open(buffer, this.audio.sfxBus, pan + (i ? .06 : -.06), i ? 4300 : 2360);
          src.loop = true;
          src.playbackRate.value = rate;
          voice.level.gain.setValueAtTime(0, t);
          src.start(t, this._random() * buffer.duration);
          this.active = true;
        } else {
          voice.source.playbackRate.setTargetAtTime(rate, t, .07);
        }
        voice.level.gain.setTargetAtTime(level * weight, t, .034);
      }
    };
    const handle = {
      setVolume: v => { level = clamp(v, 0, 1); },
      setPitch: v => { speed = clamp(v, .5, 2); },
      stop: (fade = .16) => {
        if (!this.audio.loops.delete(handle)) return;
        this.motors.delete(name);
        const t = ctx.currentTime, d = clamp(fade, 0, .36);
        for (const voice of paths) {
          if (!d || this.silent()) voice.clear();
          else if (voice.source) {
            voice.level.gain.setTargetAtTime(0, t, d / 6);
            voice.source.stop(t + d);
          }
        }
      }
    };
    const held = () => pilot === G.player && (rover ? owner === G.expedition && owner?.riding : pilot?.jetting);
    this.motors.set(name, { handle, tick, held });
    this.audio.loops.add(handle);
    if (!silent && !G.menu) tick();
    return handle;
  }

  drill(volume = 1, pitch = 1, pan = 0) {
    if (this.disposed || G.mode !== 'play') return null;
    this.update();
    const buffer = this.bank.sample('drill');
    if (!buffer) return null;
    this.handle?.stop(0);
    const voice = this.rotor ??= new Voice(this.ctx);
    let speed = 0, level = clamp(volume, 0, 1) * .72;
    const handle = this.handle = {
      setVolume: v => {
        const next = clamp(v, 0, 1) * .72;
        if (this.handle !== handle || Math.abs(level - next) < .0001) return;
        level = next;
        if (voice.source) voice.level.gain.setTargetAtTime(level, this.ctx.currentTime, .022);
      },
      setPitch: v => {
        if (this.handle !== handle || this.silent() || G.menu || G.mode !== 'play') return;
        const next = .83 + .55 * (clamp(v, .6, 1.65) - .9);
        const t = this.ctx.currentTime;
        if (!voice.source) {
          const src = voice.open(buffer, this.audio.sfxBus, pan, G.player?.submerged ? 940 : 4700);
          src.loop = true;
          src.playbackRate.value = .52;
          voice.level.gain.setValueAtTime(0, t);
          voice.level.gain.setTargetAtTime(level, t, .014);
          this.active = true;
          src.start(t, .24 * this._random());
        } else if (Math.abs(speed - next) < .008) return;
        speed = next;
        voice.source.playbackRate.setTargetAtTime(speed, t, .04);
      },
      stop: (fade = .16) => {
        if (this.handle !== handle) return;
        this.audio.loops.delete(handle);
        this.handle = null;
        const t = this.ctx.currentTime, d = clamp(fade, 0, .32);
        if (!voice.source || !d || this.silent()) return voice.clear();
        voice.source.playbackRate.setTargetAtTime(.29, t, .32 * d);
        voice.level.gain.setTargetAtTime(0, t + d * .16, d * .16);
        voice.source.stop(t + d);
      }
    };
    voice.clear();
    this.audio.loops.add(handle);
    handle.setPitch(pitch);
    return handle;
  }

  // Events can arrive before the frame's update, including a successful
  // craft inside an open panel. Silence the old scene before starting them.
  update() {
    if (this.disposed) return true;
    const player = G.mode === 'play' ? G.player : null;
    const reset = player !== this.player || G.t < this.time;
    const silent = G.mode !== 'play' || this.silent();
    if (reset || player?.dead || G.mode !== 'play') this.handle?.stop(0);
    if (reset || silent || (G.menu && !this.menu)) this.quiet();
    for (const motor of this.motors.values()) {
      if (!motor.held() || G.t < this.time || G.player?.dead) motor.handle.stop(0);
      else if (!silent && !G.menu) motor.tick();
    }
    this.player = player;
    this.time = G.t;
    this.menu = G.menu;
    return silent;
  }

  quiet() {
    if (!this.active) return;
    this.active = false;
    this.rotor?.clear();
    for (const voice of this.voices) voice.clear();
    for (const paths of this.paths.values()) for (const voice of paths) voice.clear();
    this.until = Object.create(null);
  }

  endContact() {
    this.handle?.stop(0);
    for (const motor of this.motors.values()) motor.handle.stop(0);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.ctx.removeEventListener?.('statechange', this.onState);
    this.endContact();
    this.quiet();
    this.paths.clear();
    this.voices.length = 0;
    this.rotor = this.player = null;
  }
}
