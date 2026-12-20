import { G } from '../core/state.js';
import { SceneEffects } from './scene-effects.js';
import { Recordings } from './recordings.js';
import { FieldFoley } from './field-foley.js';
import { MarsScore } from './score.js';

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, Number.isFinite(n) ? n : lo));
const rand = (a, b) => a + Math.random() * (b - a);
const choose = (a) => a[Math.floor(Math.random() * a.length)];
const farmFallback={sow:'place',irrigate:'build',harvest:'quest_complete'};
const SFX_NAMES = [
  ...Object.keys(farmFallback),
  'ui_click', 'ui_open', 'ui_close', 'ui_error', 'mine_hit', 'block_break', 'pickup',
  'pickup_rare', 'place', 'craft', 'build', 'step', 'jump', 'land', 'hurt', 'death',
  'laser', 'laser_turret', 'hit', 'alien_die', 'alien_screech', 'alien_spit', 'explosion',
  'meteor_impact', 'whoosh', 'shield_hit', 'quest_complete', 'chapter_complete', 'notify',
  'warning', 'o2_low', 'power_down', 'typewriter', 'pod_land', 'thunder', 'comet_impact',
  'rocket_launch', 'boss_roar', 'heal', 'levelup', 'jelly_hop', 'jelly_coo'
];
const LOOP_NAMES = ['reentry', 'jetpack', 'drill', 'rocket', 'fire', 'heartbeat', 'rain', 'engine_hum'];
const MOODS = ['title', 'explore', 'night', 'danger', 'boss', 'terraform', 'city', 'finale', 'ending'];
const SCALES = {
  major: [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24],
  pentatonic: [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24],
  minorPentatonic: [0, 3, 5, 7, 10, 12, 15, 17, 19, 22, 24],
  minor: [0, 2, 3, 5, 7, 10, 12, 14, 15, 17, 19, 22, 24]
};
const CHORDS = {
  title: [[0, 4, 7, 11], [9, 12, 16, 19, 23], [5, 9, 12, 16], [7, 12, 14, 19]],
  explore: [[0, 4, 7, 11], [9, 12, 16, 19, 23], [5, 9, 12, 16], [7, 12, 14, 19]],
  night: [[0, 3, 7, 10], [8, 12, 15, 19], [5, 8, 12, 15], [10, 14, 17, 21]],
  danger: [[0, 3, 7, 10], [5, 8, 12, 15], [2, 5, 9, 12], [7, 10, 14, 17]],
  boss: [[0, 3, 7, 10], [1, 5, 8, 12], [5, 8, 12, 15], [-2, 2, 5, 9]],
  terraform: [[0, 4, 7, 11], [5, 9, 12, 16], [2, 6, 9, 14], [7, 11, 14, 19]],
  city: [[0, 4, 7, 11], [2, 7, 11, 14], [5, 9, 12, 16], [7, 11, 14, 19]],
  finale: [[0, 4, 7, 11], [9, 12, 16, 19], [5, 9, 12, 16], [7, 11, 14, 19]],
  ending: [[0, 4, 7, 11], [9, 12, 16, 19], [5, 9, 12, 16], [0, 4, 7, 12]]
};

function setParam(param, value, time, duration = 0.02) {
  if (!param) return;
  param.cancelScheduledValues(time);
  param.setTargetAtTime(value, time, Math.max(0.001, duration));
}

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.musicBus = null;
    this.sfxBus = null;
    this.ambienceBus = null;
    this.reverb = null;
    this.reverbGain = null;
    // The title can play a click before a game or chapter has started.
    const {volume, music, sfx} = G.settings;
    this.volumes = { master: volume, music, sfx };
    this.voices = [];
    this.lastPlayed = new Map();
    this.loops = new Set();
    this.ambienceLevels = {};
    this.ambienceNodes = {};
    this.mood = 'none';
    this.musicState = null;
    this.musicClock = 0;
    this.suit = null;
    this.suitBus = null;
  }

  init() {
    if (this.ctx) return;
    try {
      const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!Ctx) return;
      const ctx = this.ctx = new Ctx();
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -18;
      compressor.knee.value = 22;
      compressor.ratio.value = 3.5;
      compressor.attack.value = 0.008;
      compressor.release.value = 0.22;
      this.master = ctx.createGain();
      this.master.gain.value = this.volumes.master;
      this.musicBus = ctx.createGain();
      this.sfxBus = ctx.createGain();
      this.ambienceBus = ctx.createGain();
      this.musicBus.gain.value = this.volumes.music;
      this.sfxBus.gain.value = this.volumes.sfx;
      this.ambienceBus.gain.value = 0.52;
      this.reverb = ctx.createConvolver();
      this.reverb.buffer = this._impulse(ctx, 3.1, 2.4);
      this.reverbGain = ctx.createGain();
      this.reverbGain.gain.value = 0.27;
      // Legacy synth oscillators have a separate send before their note
      // envelopes. Gate that path when leaving flight, including old tails.
      this.synthSend = ctx.createGain();
      this.synthSend.gain.value = this.sendLevel = G.mode === 'play' ? 0 : 1;
      this.synthSend.connect(this.reverb);
      this.musicBus.connect(compressor);
      this.sfxBus.connect(compressor);
      this.ambienceBus.connect(this.sfxBus);
      this.musicBus.connect(this.reverb);
      this.sfxBus.connect(this.reverb);
      this.reverb.connect(this.reverbGain);
      this.reverbGain.connect(compressor);
      compressor.connect(this.master);
      this.master.connect(ctx.destination);
      this.bank = new Recordings(ctx);
      this.effects = new SceneEffects(this);
      this.field = new FieldFoley(this, this.bank);
      this.score = new MarsScore(ctx, this.musicBus, this.bank);
      this.setVolumes(this.volumes);
      this._initAmbienceLayers();
      this.onInterrupt = () => {
        if (ctx.state === 'closed') this.dispose();
        else if (globalThis.document?.hidden || ctx.state !== 'running') this.quietField();
      };
      globalThis.document?.addEventListener?.('visibilitychange', this.onInterrupt);
      ctx.addEventListener?.('statechange', this.onInterrupt);
    } catch {
      this.dispose();
    }
  }

  _loadField() {
    // A flight-only visit never has to unpack a minute of PCM.
    if (G.mode === 'play' && this.volumes.master && (this.volumes.sfx || this.volumes.music)) {
      this.bank.load();
    }
  }

  quietField() {
    this.effects?.stop();
    this._quietSuit();
    this.field?.quiet();
    this.score?.pause();
    if (this.musicState?.ground) this._retireMusic(true);
    this._gateLoops(true);
    this._stopAmbience();
  }

  dispose() {
    const ctx = this.ctx;
    if (!ctx) return;
    globalThis.document?.removeEventListener?.('visibilitychange', this.onInterrupt);
    ctx.removeEventListener?.('statechange', this.onInterrupt);
    this.effects?.dispose();
    this.effects=null;
    this.field?.dispose();
    this.score?.dispose();
    this.bank?.dispose();
    this._stopAmbience();
    this._quietSuit();
    if (this.musicState) this._disposeMusicState(this.musicState);
    for (const handle of this.loops) handle.stop(0);
    for (const voice of this.voices) voice.stop?.(ctx.currentTime);
    this.voices = [];
    this.lastPlayed.clear();
    this.mood = 'none';
    this.ambienceLevels = {};
    this.weatherNoise = this.scorePlayer = null;
    this.musicState = this.field = this.score = this.bank = this.onInterrupt = null;
    this.master?.disconnect?.();
    this.ctx = this.master = this.sfxBus = this.musicBus = null;
    this.ambienceBus = this.reverb = this.reverbGain = this.synthSend = null;
    try { ctx.close?.()?.catch?.(() => {}); } catch {}
  }

  resume() {
    if (!this.ctx) return;
    try {
      if (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted') {
        const resumed = this.ctx.resume();
        if (resumed?.catch) resumed.catch(() => {});
      }
    } catch {}
  }

  setVolumes({ master, music, sfx } = {}) {
    if (master !== undefined) this.volumes.master = clamp(master, 0, 1);
    if (music !== undefined) this.volumes.music = clamp(music, 0, 1);
    if (sfx !== undefined) this.volumes.sfx = clamp(sfx, 0, 1);
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    setParam(this.master?.gain, this.volumes.master, t, 0.04);
    setParam(this.musicBus?.gain, this.volumes.music, t, 0.04);
    setParam(this.sfxBus?.gain, this.volumes.sfx, t, 0.04);
    // Both channels off must also silence the convolver's stored tail.
    setParam(this.reverbGain?.gain, this.volumes.music || this.volumes.sfx ? .27 : 0, t, .02);
    // start() can apply saved mute settings in the same turn as init().
    const bank = this.effects?.bank;
    if (bank && !bank.pending && this.volumes.master && this.volumes.sfx) {
      queueMicrotask(() => {
        if (this.effects?.bank === bank && this.volumes.master && this.volumes.sfx) bank.load();
      });
    }
    if (!this.volumes.master || !this.volumes.sfx) {
      this.effects?.stop();
      this._quietSuit();
      this.field?.quiet();
      this._gateLoops(true);
      this._stopAmbience();
    }
    if (!this.volumes.master || !this.volumes.music) this.score?.pause();
    this._loadField();
  }

  play(name, { volume = 1, pitch = 1, pan = 0, distance = 0 } = {}) {
    const ctx = this.ctx;
    if (!ctx || !SFX_NAMES.includes(name)) return;
    // A failed story run can stop the frame loop immediately.
    if (name === 'death') {
      this.quietField();
      this.field?.endContact();
    }
    if (!this.volumes.master || !this.volumes.sfx) return;
    if (G.mode === 'play' && (globalThis.document?.hidden || ctx.state !== 'running')) return;
    // Solar flares share the old warning cue. Avoid stacking both alarms.
    if (name === 'o2_low' && G.player?.lowO2) return;
    const now = ctx.currentTime;
    if (now - (this.lastPlayed.get(name) ?? -Infinity) < 0.03) return;
    this.lastPlayed.set(name, now);
    const enhanced=this.effects?.action(name,volume,pitch,pan,distance);
    if (farmFallback[name]) {
      if(enhanced)return;
      name=farmFallback[name];
    }
    if (this.field?.play(name, volume, pitch, pan, distance)) return;
    this.voices = this.voices.filter((v) => !v.ended);
    if (this.voices.length >= 24) {
      const oldest = this.voices.shift();
      try { oldest.stop(now); } catch {}
    }
    const voice = { ended: false, stop: null };
    this.voices.push(voice);
    const gain = ctx.createGain();
    gain.gain.value = clamp(volume, 0, 1) / (1 + Math.max(0, distance) * 0.08);
    const panner = ctx.createStereoPanner();
    panner.pan.value = clamp(pan, -1, 1);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = Math.max(500, 18000 / (1 + Math.max(0, distance) * 0.18));
    gain.connect(filter);
    filter.connect(panner);
    panner.connect(this.sfxBus);
    const send = ctx.createGain();
    send.gain.value = name === 'thunder' || name === 'comet_impact' ? 0.48 : 0.2;
    filter.connect(send);
    // The ground bus already feeds the convolver after the effects fader.
    if (G.mode !== 'play') send.connect(this.reverb);
    const stopNodes = [];
    const finish = (at = now + 0.1) => {
      voice.ended = true;
      for (const n of stopNodes) {
        try { n.stop(at); } catch {}
      }
      try { gain.gain.setTargetAtTime(0, at, 0.025); } catch {}
      setTimeout(() => {
        for (const n of [gain, filter, panner, send, ...stopNodes]) {
          try { n.disconnect(); } catch {}
        }
      }, Math.max(50, (at - now + 0.4) * 1000));
    };
    voice.stop = finish;
    const lifetime = name === 'rocket_launch' ? 6.2 : name === 'comet_impact' ? 2.8 : name === 'chapter_complete' ? 2.8 : 2;
    setTimeout(() => {
      voice.ended = true;
      for (const n of [gain, filter, panner, send, ...stopNodes]) {
        try { n.disconnect(); } catch {}
      }
    }, lifetime * 1000 + 500);
    const api = this._voiceApi({
      ctx, out: gain, stopNodes, pitch: clamp(pitch, 0.25, 4), start: now,
      noise: (dur, amp = 1, color = 'white', freq = 4000) => this._noise(ctx, gain, stopNodes, now, dur, amp, color, freq),
      tone: (freq, dur, amp = 0.15, wave = 'sine', opts = {}) =>
        this._tone(ctx, gain, stopNodes, now, freq * clamp(pitch, 0.25, 4), dur, amp, wave, {
          ...opts,
          endFrequency: opts.endFrequency === undefined ? undefined : opts.endFrequency * clamp(pitch, 0.25, 4)
        })
    });
    try {
      this._playEffect(name, api);
    } catch {
      finish(now);
    }
  }

  loop(name, { volume = 1, pitch = 1, pan = 0 } = {}) {
    const empty = { setVolume() {}, setPitch() {}, stop() {} };
    if (!this.ctx || !LOOP_NAMES.includes(name)) return empty;
    const recording = this.field?.loop(name, volume, pitch, pan);
    if (recording) return recording;
    const ctx = this.ctx;
    const out = ctx.createGain();
    out.gain.value = clamp(volume, 0, 1);
    const panner = ctx.createStereoPanner();
    panner.pan.value = clamp(pan, -1, 1);
    out.connect(panner);
    panner.connect(this.sfxBus);
    const send = ctx.createGain();
    send.gain.value = 0.12;
    out.connect(send);
    if (G.mode !== 'play') send.connect(this.reverb);
    const sources = [];
    const baseFrequencies = new Map();
    const filters = [];
    let heartbeatTimer = null;
    let stopped = false;
    const addOsc = (freq, wave, amp, detune = 0) => {
      const osc = ctx.createOscillator(), g = ctx.createGain();
      osc.type = wave;
      osc.frequency.value = freq;
      osc.detune.value = detune;
      baseFrequencies.set(osc, freq);
      g.gain.value = amp;
      osc.connect(g);
      g.connect(out);
      osc.start();
      sources.push(osc);
      return osc;
    };
    const addNoise = (color, cutoff, amp) => {
      const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      src.buffer = this._noiseBuffer(ctx, 2.5);
      src.loop = true;
      f.type = color === 'dark' ? 'lowpass' : 'bandpass';
      f.frequency.value = cutoff;
      f.Q.value = 0.7;
      g.gain.value = amp;
      src.connect(f); f.connect(g); g.connect(out); src.start();
      sources.push(src); filters.push(f);
    };
    switch (name) {
      case 'reentry':
        addNoise('dark',510,.22);addNoise('bright',2200,.11);
        addOsc(38,'triangle',.08);addOsc(40,'sine',.055);break;
      case 'jetpack': addNoise('bright', 2200, 0.13); addOsc(58, 'sawtooth', 0.045); break;
      case 'drill': addOsc(90, 'sawtooth', 0.12); addOsc(184, 'square', 0.025); break;
      case 'rocket': addNoise('dark', 460, 0.18); addOsc(48, 'sawtooth', 0.11); addOsc(73, 'triangle', 0.04); break;
      case 'fire': addNoise('bright', 1100, 0.1); addOsc(41, 'sine', 0.018); break;
      case 'heartbeat': {
        const pulse = ctx.createOscillator(), envelope = ctx.createGain();
        pulse.type = 'sine'; pulse.frequency.value = 52;
        envelope.gain.value = 0.0001;
        pulse.connect(envelope); envelope.connect(out); pulse.start();
        sources.push(pulse); filters.push(envelope);
        let next = ctx.currentTime + 0.06;
        const scheduleBeat = () => {
          if (stopped) return;
          const thump = (at, level, length) => {
            envelope.gain.setValueAtTime(0.0001, at);
            envelope.gain.linearRampToValueAtTime(level, at + 0.025);
            envelope.gain.exponentialRampToValueAtTime(0.0001, at + length);
          };
          thump(next, 0.18, 0.16);
          thump(next + 0.19, 0.11, 0.12);
          next += 60 / 70;
          heartbeatTimer = setTimeout(scheduleBeat, Math.max(100, (next - ctx.currentTime - 0.18) * 1000));
        };
        scheduleBeat();
        break;
      }
      case 'rain': addNoise('bright', 4200, 0.09); break;
      case 'engine_hum': addOsc(55, 'sawtooth', 0.045); addOsc(82.4, 'sine', 0.035); addOsc(110, 'triangle', 0.018); break;
    }
    // Steady rover speed would otherwise cancel and reschedule all three
    // oscillators every frame. Keep the existing ramps on real changes.
    const engine = name === 'engine_hum';
    let currentVolume = out.gain.value, currentPitch = 0, gated = false;
    const handle = {
      setVolume: (v) => {
        if (stopped) return;
        const next = clamp(v, 0, 1);
        if (engine && (next === currentVolume || (next && currentVolume && Math.abs(next-currentVolume) < .0005))) return;
        currentVolume = next;
        if (!gated) setParam(out.gain, next, ctx.currentTime, 0.03);
      },
      setPitch: (v) => {
        if (stopped) return;
        const next = clamp(v, 0.25, 4);
        if (engine && Math.abs(next-currentPitch) < .001) return;
        currentPitch = next;
        for (const src of sources) if (src.frequency && baseFrequencies.has(src)) {
          setParam(src.frequency, baseFrequencies.get(src) * currentPitch, ctx.currentTime, 0.03);
        }
      },
      stop: (fadeSec = 0.3) => {
        if (stopped) return;
        stopped = true;
        const t = ctx.currentTime, d = Math.max(0, clamp(fadeSec, 0, 10));
        out.gain.cancelScheduledValues(t);
        out.gain.setTargetAtTime(0, t, Math.max(0.001, d / 4));
        for (const src of sources) { try { src.stop(t + d); } catch {} }
        if (heartbeatTimer !== null) clearTimeout(heartbeatTimer);
        this.loops.delete(handle);
        setTimeout(() => {
          for (const n of [...sources, ...filters, out, panner, send]) { try { n.disconnect(); } catch {} }
        }, (d + 0.2) * 1000);
      }
    };
    // A loop may begin while decoding, or in a browser without an MP3
    // decoder. Give those fallback oscillators the same pause boundaries.
    if (G.mode === 'play' && this.field) {
      const pilot = G.player;
      handle.gate = quiet => {
        if (pilot !== G.player || pilot?.dead || G.mode !== 'play') return handle.stop(.02);
        if (gated === quiet) return;
        gated = quiet;
        setParam(out.gain, quiet ? 0 : currentVolume, ctx.currentTime, .008);
      };
      handle.gate(this.field.silent() || !!G.menu);
    }
    handle.setPitch(pitch);
    if (!stopped) this.loops.add(handle);
    return handle;
  }

  _gateLoops(quiet) {
    for (const handle of this.loops) handle.gate?.(quiet);
  }

  setMusic(mood) {
    if (!this.ctx || (mood !== 'none' && !MOODS.includes(mood))) return;
    this.mood = mood;
    this._loadField();
    this._syncMusic();
  }

  // A change of scene need not change the mood. In particular both the
  // flight and a surface raid use "danger", with different instrumentation.
  _syncMusic() {
    const ground = G.mode === 'play';
    const recorded = ground && !this.bank.failed;
    if (ground && (this.scorePlayer !== G.player || G.t < this.scoreTime)) {
      this.score.stop();
      if (this.musicState?.ground) this._retireMusic(true);
    }
    this.scorePlayer = ground ? G.player : null;
    this.scoreTime = G.t;
    const sendLevel = ground || !this.volumes.music ? 0 : 1;
    if (this.sendLevel !== sendLevel) {
      setParam(this.synthSend.gain, sendLevel, this.ctx.currentTime, .022);
      this.sendLevel = sendLevel;
    }
    this.score.setMood(recorded ? this.mood : 'none');
    const mood = recorded || (ground && this._scorePaused()) ? 'none' : this.mood;
    if (this.musicState ? this.musicState.ground === ground && this.musicState.mood === mood : mood === 'none') return;
    if (this.musicState) this._retireMusic(ground || this.musicState.ground);
    if (mood === 'none') return;
    const t = this.ctx.currentTime;
    const bus = this.ctx.createGain();
    bus.gain.value = 0;
    bus.connect(this.musicBus);
    const send = this.ctx.createGain();
    send.gain.value = 0.32;
    bus.connect(send);
    send.connect(this.synthSend);
    const state = {
      mood, ground, gain: bus, send, next: t + 0.08, step: 0,
      bpm: ({ title: 68, explore: 84, night: 58, danger: 120, boss: 126, terraform: 88, city: 92, finale: 128, ending: 64 })[mood],
      chord: 0, nodes: new Set()
    };
    this.musicState = state;
    bus.gain.setTargetAtTime(1, t, 0.72);
    this.musicClock = t;
  }

  _scorePaused() {
    return !this.volumes.master || !this.volumes.music || G.paused || G.testDeck?.paused ||
      globalThis.document?.hidden || G.player?.dead || G.player?.hidden || this.ctx.state !== 'running';
  }

  _retireMusic(quick) {
    const old = this.musicState;
    this.musicState = null;
    setParam(old.gain.gain, 0, this.ctx.currentTime, quick ? .055 : .72);
    setTimeout(() => this._disposeMusicState(old), quick ? 360 : 3600);
  }

  setAmbience({ wind, storm, rain, alarm } = {}) {
    if (wind !== undefined) this.ambienceLevels.wind = clamp(wind, 0, 1);
    if (storm !== undefined) this.ambienceLevels.storm = clamp(storm, 0, 1);
    if (rain !== undefined) this.ambienceLevels.rain = clamp(rain, 0, 1);
    if (alarm !== undefined) this.ambienceLevels.alarm = clamp(alarm, 0, 1);
    if (!this.ctx) return;
    this.nextWind = 0;
  }

  _quietSuit() {
    if (this.suitBus) setParam(this.suitBus.gain, 0, this.ctx.currentTime, 0.005);
    this.suitBus = null;
    this.suit = null;
  }

  _suitCue(kind) {
    const ctx = this.ctx, t = ctx.currentTime;
    if (!this.suitBus) {
      this.suitBus = ctx.createGain();
      // Only the effects bus feeds the reverb. No send bypasses the SFX slider.
      this.suitBus.connect(this.sfxBus);
    }
    if (this.field?.water(kind, this.suitBus)) return;
    // Each source schedules its own stop, even when frames are suspended.
    const nodes = [], out = this.suitBus;
    if (kind === 'air') {
      this._tone(ctx, out, nodes, t, 554, .105, .025, 'sine', { attack: .018 });
      this._tone(ctx, out, nodes, t + .155, 415, .13, .023, 'sine', { attack: .018 });
    } else if (kind === 'stroke') {
      this._noise(ctx, out, nodes, t, .24, .042, 'band', rand(490, 740));
    } else {
      const dive = kind === 'dive';
      this._noise(ctx, out, nodes, t, .32, .11, 'low', dive ? 520 : 850);
      this._noise(ctx, out, nodes, t + .04, .18, .055, 'band', dive ? 820 : 1360);
      this._tone(ctx, out, nodes, t + .045, dive ? 240 : 150, .17, .013, 'sine',
        { endFrequency: dive ? 114 : 320, attack: .028, release: .12 });
    }
  }

  _updateSuit() {
    const p = G.player, now = this.ctx.currentTime;
    if (!p || p.dead || p.hidden || G.mode !== 'play' || G.menu || G.paused || G.testDeck?.paused ||
        globalThis.document?.hidden || this.ctx.state !== 'running' || !this.volumes.master || !this.volumes.sfx) {
      if (this.suit) this._quietSuit();
      return;
    }
    const under = !!p.submerged;
    if (this.suit?.player !== p || G.t < this.suit.time) {
      this._quietSuit();
      this.suit = { player: p, under, target: under, since: now, splash: now, stroke: now + .35 };
    }
    const s = this.suit;
    s.time = G.t;
    // Wait for a clean crossing instead of splashing on every surface bob.
    if (s.target !== under) { s.target = under; s.since = now; }
    if (s.under !== under && now - s.since >= .1 && now >= s.splash) {
      s.under = under; s.splash = now + .6; s.stroke = now + .55;
      this._suitCue(under ? 'dive' : 'surface');
    } else if (p.swimming && s.under === under && now >= s.stroke &&
               (p.speed > .8 || Math.abs(p.v?.y) > 1.6)) {
      this._suitCue('stroke');
      s.stroke = now + rand(.87, 1.12);
    }
    // A brief pair replaces the continuous alarm. Keep the cooldown through
    // menus, mute toggles and chattering oxygen thresholds.
    if ((p.lowO2 ?? this.ambienceLevels.alarm) && now - (this.lastPlayed.get('suit_air') ?? -Infinity) >= 5) {
      this.lastPlayed.set('suit_air', now);
      this._suitCue('air');
    }
  }

  update(dt) {
    if (!this.ctx) return;
    if (!this.bank.pending) this._loadField();
    this._syncMusic();
    this.effects?.update();
    const silent = this.field.update();
    this._gateLoops(silent || !!G.menu);
    this._updateAmbience(silent || G.menu);
    this._updateSuit();
    if (this.score.piece) {
      if (this._scorePaused()) {
        this.score.pause();
      } else {
        this.score.update({ sheltered: !!G.player?.inLS, terraform: G.terraform?.overall ?? 0 });
      }
    }
    const state = this.musicState;
    if (!state) return;
    const now = this.ctx.currentTime;
    if (state.next < now - .22) state.next = now + .04;
    const horizon = now + 0.22;
    while (state.next < horizon) {
      this._scheduleMusicStep(state, state.next);
      const beat = 60 / state.bpm;
      const subdivision = state.mood === 'danger' || state.mood === 'boss' ? 0.25 : 0.5;
      state.next += beat * subdivision;
      state.step++;
      if (state.step % 16 === 0) state.chord = (state.chord + 1) % CHORDS[state.mood].length;
    }
    this.musicClock += Math.max(0, Number.isFinite(dt) ? dt : 0);
  }

  _impulse(ctx, seconds, decay) {
    const rate = ctx.sampleRate, length = Math.floor(rate * seconds);
    const buffer = ctx.createBuffer(2, length, rate);
    for (let c = 0; c < 2; c++) {
      const data = buffer.getChannelData(c);
      for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
    }
    return buffer;
  }

  _noiseBuffer(ctx, seconds) {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  _tone(ctx, out, nodes, start, frequency, duration, amplitude, type, opts = {}) {
    const osc = ctx.createOscillator(), env = ctx.createGain();
    const { endFrequency, detune = 0, attack = 0.006, release = 0.08, filter = 0, at = start } = opts;
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(1, frequency), at);
    if (endFrequency) osc.frequency.exponentialRampToValueAtTime(Math.max(1, endFrequency), at + duration);
    osc.detune.value = detune;
    env.gain.setValueAtTime(0.0001, at);
    env.gain.linearRampToValueAtTime(amplitude, at + Math.min(attack, duration * 0.45));
    env.gain.setTargetAtTime(0.0001, at + Math.min(duration, Math.max(attack, duration - release)), Math.max(0.008, release / 3));
    if (filter) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.value = filter;
      osc.connect(f); f.connect(env); nodes.push(f);
    } else osc.connect(env);
    env.connect(out);
    osc.start(at);
    const end = at + duration + 0.12;
    osc.stop(end);
    nodes.push(osc, env);
    return end;
  }

  _noise(ctx, out, nodes, start, duration, amplitude, color, frequency) {
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), env = ctx.createGain();
    src.buffer = this._noiseBuffer(ctx, duration + 0.08);
    f.type = color === 'low' ? 'lowpass' : color === 'band' ? 'bandpass' : 'highpass';
    f.frequency.value = frequency;
    f.Q.value = color === 'band' ? 1.1 : 0.7;
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(amplitude, start + Math.min(0.012, duration * 0.2));
    env.gain.setTargetAtTime(0.0001, start + duration * 0.55, Math.max(0.015, duration * 0.18));
    src.connect(f); f.connect(env); env.connect(out);
    src.start(start); src.stop(start + duration + 0.08);
    nodes.push(src, f, env);
    return start + duration;
  }

  _voiceApi({ ctx, out, stopNodes, pitch, start, tone, noise }) {
    const seq = (notes, spacing, wave = 'sine', duration = 0.18, amp = 0.13) =>
      notes.forEach((n, i) => tone(n, duration, amp, wave, { at: start + i * spacing }));
    const boom = (size = 1) => {
      noise(0.75 * size, 0.34 * size, 'low', 180);
      tone(62, 0.85 * size, 0.25 * size, 'sine', { endFrequency: 25, release: 0.6 });
      noise(0.42 * size, 0.19 * size, 'band', 650);
    };
    return { ctx, out, stopNodes, pitch, start, tone, noise, seq, boom };
  }

  _playEffect(name, a) {
    const { tone: t, noise: n, seq, boom } = a;
    switch (name) {
      case 'ui_click': t(740, 0.055, 0.09, 'sine'); t(1110, 0.04, 0.025, 'triangle', { at: a.start + 0.012 }); break;
      case 'ui_open': seq([440, 660, 880], 0.045, 'sine', 0.13, 0.07); break;
      case 'ui_close': seq([740, 520], 0.04, 'triangle', 0.13, 0.06); break;
      case 'ui_error': seq([220, 185], 0.095, 'triangle', 0.12, 0.085); break;
      case 'mine_hit': n(0.065, 0.12, 'band', 1700); t(rand(105, 180), 0.08, 0.11, 'triangle', { endFrequency: 55, release: 0.06 }); break;
      case 'block_break': n(0.24, 0.23, 'band', 900); n(0.15, 0.12, 'high', 5000); t(115, 0.24, 0.18, 'triangle', { endFrequency: 42, release: 0.2 }); break;
      case 'pickup': seq([620, 880, 1245], 0.055, 'sine', 0.19, 0.1); break;
      case 'jelly_hop': t(rand(300, 380), 0.14, 0.05, 'sine', { endFrequency: rand(520, 640), release: 0.08 }); n(0.05, 0.025, 'band', 1400); break;
      case 'jelly_coo': seq([rand(640, 700), rand(820, 900), rand(1000, 1080)], 0.07, 'sine', 0.16, 0.08); t(1300, 0.2, 0.03, 'triangle', { endFrequency: 1700, release: 0.15 }); break;
      case 'pickup_rare': seq([523, 659, 784, 1047, 1319], 0.075, 'sine', 0.32, 0.09); seq([1568, 1976], 0.12, 'triangle', 0.26, 0.04); break;
      case 'place': n(0.12, 0.14, 'low', 260); t(92, 0.18, 0.19, 'triangle', { endFrequency: 48 }); break;
      case 'craft': t(180, 0.55, 0.08, 'sawtooth', { endFrequency: 640, filter: 1700 }); n(0.42, 0.035, 'band', 1100); t(988, 0.38, 0.12, 'sine', { at: a.start + 0.52 }); break;
      case 'build': [0, 0.24, 0.48].forEach((d, i) => { n(0.12, 0.11, 'band', 600 + i * 280); t(100 + i * 34, 0.18, 0.12, 'triangle', { at: a.start + d }); }); seq([392, 523, 784, 1047], 0.12, 'sine', 0.27, 0.075); break;
      case 'step': n(0.075, 0.045, 'band', 1200); t(83, 0.09, 0.045, 'sine'); break;
      case 'jump': t(210, 0.28, 0.13, 'triangle', { endFrequency: 620 }); n(0.09, 0.05, 'band', 900); break;
      case 'land': t(105, 0.25, 0.2, 'sine', { endFrequency: 42 }); n(0.16, 0.12, 'low', 400); break;
      case 'hurt': t(86, 0.34, 0.19, 'sine', { endFrequency: 38 }); seq([880, 660], 0.13, 'sine', 0.1, 0.035); break;
      case 'death': t(180, 1.25, 0.17, 'sawtooth', { endFrequency: 31, filter: 700, release: 1 }); seq([660, 494, 370], 0.27, 'sine', 0.32, 0.045); break;
      case 'laser': t(1450, 0.24, 0.16, 'sawtooth', { endFrequency: 115, filter: 3200, release: 0.2 }); n(0.09, 0.055, 'high', 4000); break;
      case 'laser_turret': t(2150, 0.15, 0.13, 'square', { endFrequency: 380, filter: 4200, release: 0.12 }); break;
      case 'hit': t(860, 0.16, 0.12, 'sine', { endFrequency: 230, release: 0.14 }); t(1420, 0.13, 0.055, 'triangle', { endFrequency: 550 }); break;
      case 'alien_die': n(0.55, 0.17, 'high', 6000); seq([1480, 990, 740, 392], 0.065, 'sine', 0.36, 0.09); t(220, 0.5, 0.08, 'triangle', { endFrequency: 48 }); break;
      case 'alien_screech': t(510, 0.72, 0.13, 'sawtooth', { endFrequency: 1180, filter: 2400, detune: 19, release: 0.5 }); t(534, 0.68, 0.1, 'sawtooth', { endFrequency: 1250, filter: 1900, detune: -23, release: 0.5 }); break;
      case 'alien_spit': n(0.16, 0.1, 'band', 1500); t(540, 0.19, 0.09, 'sine', { endFrequency: 150 }); break;
      case 'explosion': boom(0.8); break;
      case 'meteor_impact': boom(1.55); n(1.15, 0.16, 'low', 240); break;
      case 'whoosh': n(0.78, 0.16, 'band', 1300); t(190, 0.75, 0.045, 'sine', { endFrequency: 48 }); break;
      case 'shield_hit': t(1700, 0.32, 0.13, 'sawtooth', { endFrequency: 260, filter: 3600 }); t(660, 0.6, 0.08, 'sine', { endFrequency: 1320, release: 0.5 }); break;
      case 'quest_complete': seq([784, 1047], 0.18, 'sine', 0.48, 0.12); break;
      case 'chapter_complete': seq([392, 494, 587, 784, 988, 1175], 0.34, 'triangle', 0.75, 0.085); seq([196, 247, 294, 392], 0.34, 'sawtooth', 0.68, 0.035); break;
      case 'notify': t(880, 0.28, 0.07, 'sine'); t(1320, 0.34, 0.035, 'sine', { at: a.start + 0.05 }); break;
      case 'warning': seq([740, 494, 740, 494], 0.21, 'square', 0.14, 0.065); break;
      case 'o2_low': seq([880, 660, 880], 0.16, 'sine', 0.11, 0.075); break;
      case 'power_down': t(520, 0.82, 0.12, 'sawtooth', { endFrequency: 42, filter: 1100, release: 0.72 }); break;
      case 'typewriter': n(0.018, 0.018, 'high', 3200); t(rand(1400, 2200), 0.018, 0.012, 'sine'); break;
      case 'pod_land': t(72, 0.75, 0.24, 'sine', { endFrequency: 30, release: 0.65 }); n(0.85, 0.14, 'band', 900); break;
      case 'thunder': n(1.8, 0.26, 'low', 130); t(48, 2.1, 0.17, 'sine', { endFrequency: 26, release: 1.7 }); break;
      case 'comet_impact': boom(2.6); t(33, 2.5, 0.34, 'sine', { endFrequency: 19, release: 2 }); break;
      case 'rocket_launch': n(5.8, 0.21, 'low', 360); t(44, 5.9, 0.21, 'sawtooth', { endFrequency: 135, filter: 900, release: 5.4 }); t(61, 5.8, 0.11, 'sine', { endFrequency: 180, release: 5 }); break;
      case 'boss_roar': n(1.5, 0.12, 'band', 560); t(68, 1.8, 0.27, 'sawtooth', { endFrequency: 42, filter: 430, detune: 24, release: 1.5 }); t(72, 1.8, 0.2, 'sawtooth', { endFrequency: 39, filter: 370, detune: -30, release: 1.5 }); break;
      case 'heal': seq([392, 523, 659, 784], 0.12, 'sine', 0.34, 0.07); n(0.6, 0.035, 'high', 5200); break;
      case 'levelup': seq([392, 494, 587, 698, 880, 1175], 0.075, 'triangle', 0.24, 0.08); break;
    }
  }

  _initAmbienceLayers() {
    if (!this.ctx || this.ambienceNodes.wind) return;
    const ctx = this.ctx;
    const air = this.weatherAir = this.bank.sample('air');
    this.weatherNoise ??= {};
    for (const key of ['wind', 'storm', 'rain']) {
      const rain = key === 'rain', wind = key === 'wind';
      const gain = ctx.createGain(), src = ctx.createBufferSource();
      const low = ctx.createBiquadFilter(), high = ctx.createBiquadFilter();
      const panner = ctx.createStereoPanner();
      gain.gain.value = 0;
      high.type = 'highpass';
      high.frequency.value = rain ? 1300 : 102;
      low.type = 'lowpass';
      low.frequency.value = rain ? Math.min(6900, ctx.sampleRate * .45) :
        air ? (wind ? 1690 : 2940) : (wind ? 465 : 630);
      src.loop = true;
      if (air && !rain) {
        src.buffer = air;
        src.playbackRate.value = wind ? .841 : 1.073;
        panner.pan.value = wind ? -.34 : .33;
      } else {
        src.buffer = this.weatherNoise[key] ??= this._noiseBuffer(ctx, 3);
      }
      src.connect(high); high.connect(low); low.connect(panner);
      panner.connect(gain); gain.connect(this.ambienceBus);
      src.onended = () => {
        src.onended = null;
        for (const node of [src, high, low, panner, gain]) node.disconnect();
      };
      src.start(ctx.currentTime, wind || rain ? 0 : 1.79);
      this.ambienceNodes[key] = { gain, src };
    }
    this.nextWind = 0;
  }

  _stopAmbience() {
    if (!this.ambienceNodes.wind) return;
    const t = this.ctx.currentTime, fade = this.ctx.state === 'running';
    for (const { gain, src } of Object.values(this.ambienceNodes)) {
      setParam(gain.gain, 0, t, .008);
      if (!fade) gain.disconnect();
      src.stop(t + (fade ? .06 : 0));
    }
    this.ambienceNodes = {};
    this.weatherAir = null;
  }

  _updateAmbience(silent) {
    const { wind = 0, storm = 0, rain = 0 } = this.ambienceLevels;
    if (silent || G.player?.submerged || !(wind || storm || rain)) return this._stopAmbience();
    if (this.weatherAir !== this.bank.sample('air')) this._stopAmbience();
    this._initAmbienceLayers();
    const t = this.ctx.currentTime;
    if (t < this.nextWind) return;
    this.nextWind = t + .28;
    // Independent gusts break up the four-second recording. A suit in
    // a pressurised rover hears less outside air than a pilot on foot.
    const open = G.expedition?.riding ? .33 : G.player?.inLS ? .72 : 1;
    const swell = .84 + .19 * Math.sin(t * .61) + .12 * Math.sin(t * 1.13);
    const layer = this.ambienceNodes;
    setParam(layer.wind.gain.gain, open * swell * (.16 * wind + .1 * storm), t, .34);
    setParam(layer.storm.gain.gain, open * (1.7 - swell) * (.105 * wind + .25 * storm), t, .43);
    setParam(layer.rain.gain.gain, open * rain * .027, t, .28);
  }

  _scheduleMusicStep(state, at) {
    const ctx = this.ctx;
    const { mood, step } = state;
    const danger = mood === 'danger' || mood === 'boss';
    const beat = 60 / state.bpm;
    const chord = CHORDS[mood][state.chord];
    const root = mood === 'night' || danger ? 110 : 130.81;
    const scale = mood === 'night' || danger ? SCALES.minorPentatonic : SCALES.pentatonic;
    const note = (semitones) => root * Math.pow(2, semitones / 12);
    const add = (freq, dur, amp, wave = 'sine', opts = {}) => {
      const o = ctx.createOscillator(), env = ctx.createGain();
      o.type = wave; o.frequency.setValueAtTime(freq, at);
      if (opts.endFrequency) o.frequency.exponentialRampToValueAtTime(opts.endFrequency, at + dur);
      o.detune.value = opts.detune ?? 0;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = opts.filter ?? 5000;
      env.gain.setValueAtTime(0.0001, at);
      env.gain.linearRampToValueAtTime(amp, at + (opts.attack ?? Math.min(0.08, dur * 0.2)));
      env.gain.setTargetAtTime(0.0001, at + Math.max(0.02, dur * 0.58), Math.max(0.02, dur * 0.3));
      o.connect(f); f.connect(env); env.connect(state.gain);
      const send = ctx.createGain(); send.gain.value = mood === 'night' || mood === 'title' || mood === 'ending' ? 0.4 : 0.24;
      f.connect(send); send.connect(this.synthSend);
      o.start(at); o.stop(at + dur + 0.25);
      state.nodes.add(o);
      o.onended = () => { state.nodes.delete(o); for (const n of [o, f, env, send]) { try { n.disconnect(); } catch {} } };
    };
    if (danger) {
      const idx = (step * 3 + Math.floor(step / 8)) % scale.length;
      add(note(scale[idx] - 12), beat * 0.22, mood === 'boss' ? 0.12 : 0.075, mood === 'boss' ? 'sawtooth' : 'triangle', { filter: 620, endFrequency: note(scale[idx] - 12) * 0.99 });
      if (step % 2 === 0) {
        const hat = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
        hat.buffer = this._noiseBuffer(ctx, 0.075); f.type = 'highpass'; f.frequency.value = 7000;
        g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(mood === 'boss' ? 0.045 : 0.026, at + 0.003);
        g.gain.exponentialRampToValueAtTime(0.0001, at + 0.055);
        hat.connect(f); f.connect(g); g.connect(state.gain); hat.start(at); hat.stop(at + 0.08);
        hat.onended = () => { for (const n of [hat, f, g]) { try { n.disconnect(); } catch {} } };
      }
      if (mood === 'boss' && step % 4 === 0) add(48, beat * 0.6, 0.22, 'sine', { endFrequency: 33, filter: 160 });
      if (step % 8 === 0) chord.forEach((v) => add(note(v), beat * 3.8, 0.025, 'sawtooth', { filter: 900 }));
      return;
    }
    if (step % 4 === 0) {
      const padAmp = mood === 'title' || mood === 'ending' ? 0.025 : 0.019;
      for (const interval of chord) {
        const freq = note(interval);
        add(freq, beat * 7.7, padAmp, mood === 'city' ? 'triangle' : 'sawtooth', { detune: rand(-5, 5), filter: mood === 'terraform' ? 1800 : 950, attack: 0.3 });
        if (mood === 'terraform' || mood === 'ending') add(freq * 2, beat * 7.3, 0.009, 'sine', { detune: rand(-8, 8), filter: 2400, attack: 0.45 });
      }
    }
    if (step % 2 === 0) {
      const idx = (Math.floor(step / 2) + (state.chord * 2)) % scale.length;
      const octave = mood === 'title' || mood === 'ending' ? 2 : 3;
      const freq = note(scale[idx]) * octave;
      const duration = mood === 'ending' ? beat * 0.38 : beat * 0.28;
      const amp = mood === 'title' || mood === 'night' ? 0.047 : mood === 'finale' ? 0.065 : 0.052;
      add(freq, duration, amp, mood === 'city' || mood === 'ending' ? 'triangle' : 'sine', { attack: 0.004, filter: 5200 });
      if (mood === 'title' && Math.random() < 0.45 || mood === 'night' && Math.random() < 0.2) {
        const high = note(choose(SCALES.pentatonic.slice(3, 10))) * 8;
        add(high, beat * 1.5, 0.025, 'sine', { attack: 0.01 });
      }
      if (mood === 'explore' && step % 4 === 2) add(freq * 1.5, beat * 0.24, 0.026, 'triangle', { attack: 0.003 });
      if (mood === 'terraform' && step % 8 === 2) add(note(scale[(idx + 3) % scale.length]) * 4, beat * 0.7, 0.032, 'sine');
      if (mood === 'finale') add(note(scale[(idx + 2) % scale.length]) * 2, beat * 0.42, 0.055, 'triangle');
    }
  }

  _disposeMusicState(state) {
    for (const node of state.nodes) { try { node.stop(); } catch {} }
    for (const node of [state.gain, state.send]) { try { node.disconnect(); } catch {} }
  }
}
