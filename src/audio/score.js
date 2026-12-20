// First light on the rim. Six eighths to a bar. Each bar has its own time
// in seconds. The fractional attacks include the pianist's rolls and rests.
function phrase(bars) {
  const notes = [], entries = [];
  let seconds = 0;
  for (const [i, [duration, ...attacks]] of bars.entries()) {
    if (i % 8 === 0) entries.push(notes.length);
    for (const note of attacks) {
      note.time = seconds + note.eighth * duration / 6;
      notes.push(note);
    }
    seconds += duration;
  }
  return { seconds, entries, notes: notes.sort((a, b) => a.time - b.time) };
}

const key = (eighth, pitch, gain = .58, part = 'lead') => ({ eighth, pitch, gain, part, instrument: 'piano' });
const home = (at, pitch, gain = .32) => key(at, pitch, gain, 'home');
const green = (at, pitch, gain = .29) => key(at, pitch, gain, 'green');
const bow = (eighth, pitch, gain = .36, length = 3.6) => ({ eighth, pitch, gain, length, instrument: 'cello' });
const bass = (eighth, pitch, gain = .32) => ({ eighth, pitch, gain, instrument: 'bass' });
const drum = (eighth, pitch, gain = .28, part) => ({ eighth, pitch, gain, part, instrument: 'timpani' });

// The melody opens out a fifth (E–B) and folds back through A and F#.
// Indoors a second hand settles under it. As the planet greens, the upper
// register answers the spaces left by the first player.
const WALK = phrase([
  [2.86, key(0, 50, .42), key(.38, 64, .65), key(2.42, 71, .71), key(3.55, 69, .54),
    home(.12, 57), bow(.86, 45, .29), green(5.14, 78, .22)],
  [2.81, bow(0, 47), key(.06, 66, .62), key(2.94, 62, .46), key(4.13, 64, .52),
    home(.22, 54), home(3.07, 59, .23)],
  [2.77, key(0, 43, .42), bow(.44, 50, .31), home(1.14, 59), green(2.08, 74), green(3.47, 71, .23)],
  [3.14, key(.5, 57, .36), key(.66, 62, .49), key(2.31, 61, .43), home(0, 45, .34)],
  [2.62, bass(0, 35, .27), key(.06, 61, .56), key(1.7, 69, .62), key(2.68, 66, .57),
    bow(2.96, 50, .31), home(.18, 54), green(4.71, 76)],
  [2.78, key(.14, 64), key(1.04, 67, .49), key(3.56, 71, .61), home(.03, 43, .41), home(3.42, 55)],
  [2.91, bow(0, 54, .41), key(.25, 69, .47), key(3.24, 64, .45), green(3.34, 73), home(.48, 57)],
  [3.37, bow(.23, 52, .28), key(.36, 62, .4), home(0, 50)],

  // The bow takes the opening interval. Leave it the full middle register.
  [2.92, bow(0, 50, .48), bass(.1, 31, .3), home(1.86, 59), green(3.05, 74)],
  [2.72, bow(0, 57, .44, 1.9), bow(3.07, 55, .41, 2.01), key(.5, 48, .35), green(1, 76, .22)],
  [2.8, bow(.08, 52, .44), key(1.62, 59, .4), home(0, 45), home(3.04, 60, .26)],
  [3.2, bow(.33, 47, .38), key(.52, 62, .42), key(2.1, 64, .48), green(3.48, 71)],
  [2.68, key(.15, 66, .56), key(2.9, 57, .37), home(0, 50, .36), bow(2.31, 50, .32)],
  [2.63, key(1.08, 59, .48), key(2.1, 62, .51), key(4.89, 66, .55), green(.14, 71), home(.02, 43)],
  [2.92, bass(0, 33, .28), key(.28, 64, .52), key(3.24, 61, .39), home(2.45, 52)],
  [3.46],

  // Return an octave apart, opening out into C natural over the G pedal.
  [2.87, key(.03, 52, .43), key(.18, 64, .57), key(2.75, 71, .68), key(3.73, 69, .57),
    bass(0, 31), home(.35, 59), green(4.86, 76, .24)],
  [2.71, key(0, 66, .62), key(3.11, 67, .59), bow(.13, 50, .36), home(.06, 57), green(3.23, 74)],
  [2.66, key(.19, 72, .61), key(1.86, 71, .59), key(2.98, 67, .46), bow(0, 52, .32), home(.29, 60)],
  [3.07, key(.28, 64, .48), bow(.08, 45, .4), home(2.14, 55), green(3.22, 72), green(4.66, 71)],
  [2.71, bass(0, 38), key(.1, 57, .46), key(.29, 62, .57), bow(2.43, 54, .4), home(4.03, 64, .27)],
  [2.85, key(1.03, 59, .48), key(3.12, 66), home(.08, 43), bow(2.86, 55, .34)],
  [2.99, key(.04, 64, .54), key(2.73, 62, .53), key(3.86, 59, .42), green(.28, 71), home(.19, 52)],
  [3.32, bow(0, 45, .3), key(.17, 57, .35), home(.35, 52, .24)],

  // A quiet last statement, then a few seconds of the landscape alone.
  [2.97, key(0, 50, .45), key(.21, 57, .41), key(1.08, 64, .62), green(2.45, 73), home(.36, 61)],
  [2.84, bow(.03, 47, .37), key(.58, 71, .59), key(2.96, 69, .55), home(1.4, 54), green(4.32, 74)],
  [2.87, key(.04, 66, .53), key(3.45, 64, .47), bow(.18, 50, .33), home(.17, 43, .35)],
  [3.06, key(.3, 62, .4), bow(.98, 52, .28), green(.46, 71, .24)],
  [2.92, key(0, 43, .34), key(.24, 59, .41), key(2.97, 57, .36), home(1.4, 50)],
  [3.14, bow(.06, 45, .3), key(.3, 64, .42), green(2.14, 69, .25)],
  [3.22, key(0, 50, .31), key(.34, 62, .37), home(.15, 54, .22), green(1.08, 76, .19)],
  [3.65],
]);

// A second, shorter score for encounters. Keep the fifth, but close the
// intervals beneath it. The drum follows the bass across the bar lines.
const DANGER = phrase([
  [1.87, bass(0, 38, .45), drum(.13, 45, .36), bow(.35, 50, .44), drum(4.03, 38, .2, 'boss')],
  [1.82, key(.06, 52, .49), key(1.48, 59, .57), key(2.62, 57, .44), drum(4.74, 38)],
  [1.91, bow(0, 53, .43), bass(.16, 35, .38), drum(2.08, 47, .28, 'boss')],
  [1.89, key(.44, 52, .48), drum(2.9, 45), drum(4.44, 45, .21), bass(5.2, 33, .37)],
  [1.83, bow(.12, 45, .43), key(.03, 50, .51), key(2.34, 53, .46), drum(3.75, 41, .24, 'boss')],
  [1.8, bass(0, 36, .39), drum(.16, 43), key(3.24, 60, .42)],
  [1.86, bow(0, 52, .4), drum(2.98, 45, .22, 'boss'), bass(3.1, 33, .35)],
  [2.01, key(.43, 55, .43), key(2.77, 53, .4), drum(4.6, 38, .25)],
  [1.81, bass(0, 38, .46), drum(.12, 38, .32), key(.25, 52, .48), bow(1.96, 57, .39)],
  [1.79, key(.18, 59, .53), drum(1.49, 47, .25, 'boss'), key(2.85, 57, .43), key(4.17, 53, .45)],
  [1.84, bass(.15, 31, .36), bow(0, 50, .42), drum(3.49, 43, .3)],
  [1.9, drum(1.41, 45, .23, 'boss'), key(1.59, 52, .51), key(3.26, 50, .38)],
  [1.87, bass(0, 34, .37), bow(.2, 53, .37), drum(3.3, 41)],
  [1.83, key(.05, 48, .46), key(1.42, 55, .45), bass(2.91, 36, .37), drum(4.07, 43, .22, 'boss')],
  [1.92, bow(0, 52, .44), drum(.8, 45, .31), drum(2.23, 45, .18)],
  [2.11, bass(.02, 33, .41), key(.36, 49, .37)],
]);

const PARTS = {
  // Peak allowances include some headroom above the recorded one-shots.
  piano: { roots: [43, 48, 55, 60, 67, 76], peak: .35, decay: .4, attack: .005, pan: -.14 },
  cello: { roots: [45, 50, 53, 57], peak: .24, decay: Infinity, attack: .036, pan: .19 },
  bass: { roots: [33, 38], peak: .29, decay: 1.1, attack: .009, pan: -.04 },
  timpani: { roots: [41, 47], peak: .4, decay: .4, attack: .005, pan: .08 },
};

function expression(note, mood, sheltered, terraform) {
  if (note.part === 'boss') return mood === 'boss' ? 1 : 0;
  if (mood === 'danger' || mood === 'boss') return mood === 'boss' ? 1.12 : 1;
  const night = mood === 'night';
  if (note.part === 'home') return sheltered ? .96 : mood === 'title' || mood === 'city' ? .55 : 0;
  if (note.part === 'green') {
    const light = mood === 'finale' || mood === 'ending' ? 1 : mood === 'city' ? .8 : mood === 'terraform' ? .35 : 0;
    const growth = Math.max(light, Math.min(1, terraform / 100));
    return (night ? .55 : 1) * (note.pitch > 74 ? Math.max(0, 2 * growth - 1) : growth);
  }
  if (note.instrument === 'bass' && (night || sheltered)) return 0;
  if (note.instrument === 'cello') return sheltered ? .65 : night ? 1.06 : 1;
  return night ? .65 : mood === 'ending' ? .76 : 1;
}

export class MarsScore {
  constructor(ctx, musicBus, bank) {
    this.ctx = ctx;
    this.bus = musicBus;
    this.bank = bank;
    this.voices = new Set();
    this.mood = 'none';
    this.returnIndex = 0;
  }

  setMood(mood) {
    if (this.disposed || this.mood === mood) return;
    if (mood === 'none') return this.stop();
    const piece = mood === 'danger' || mood === 'boss' ? DANGER : WALK;
    if (piece !== this.piece || mood === 'finale') {
      this._release(.29);
      // Return at the next eight-bar entrance after an interruption.
      if (piece === DANGER && this.piece === WALK) {
        this.returnIndex = WALK.entries.find(i => i >= this.index) ?? 0;
      }
      this.index = mood === 'finale' ? WALK.entries[2] : this.piece === DANGER ? this.returnIndex : 0;
      this.piece = piece;
      this.origin = null;
    }
    this.mood = mood;
  }

  // The caller owns the context and gesture-based bank load. Use its clock,
  // including when the game runs at a reduced frame rate or comes back late.
  update({ sheltered = false, terraform = 0 } = {}) {
    const { ctx, piece } = this;
    if (!piece || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    if (this.origin === null) {
      if (!this.bank.sample(piece === WALK ? 'piano-48' : 'bass-38')) return;
      this.origin = now + .06 - piece.notes[this.index].time;
    }
    let next = this.origin + piece.notes[this.index].time;
    // Hold the next attack across a background tab stall. Never play a backlog.
    if (next < now - .04) {
      this.origin += now + .04 - next;
      next = now + .04;
    }
    while (next < now + .23) {
      const note = piece.notes[this.index];
      const level = expression(note, this.mood, sheltered, terraform);
      if (level > 0) this._play(note, note.gain * level, Math.max(now, next));
      if (++this.index === piece.notes.length) {
        this.index = 0;
        this.origin += piece.seconds;
      }
      next = this.origin + piece.notes[this.index].time;
    }
  }

  _play(note, gain, at) {
    if (this.voices.size >= 10) return;
    const { instrument, pitch } = note;
    const { roots, peak, decay, attack, pan } = PARTS[instrument];
    const root = roots.reduce((a, b) => Math.abs(pitch - a) <= Math.abs(pitch - b) ? a : b);
    const buffer = this.bank.sample(instrument + '-' + root);
    if (!buffer) return;
    // The recorded piano, bass and drum tails stay below 45% of their
    // peak allowance after decay. The bowed notes retain full headroom.
    let room = .88;
    for (const v of this.voices) {
      if (v.end > at) room -= v.peak * (at >= v.decayed ? .45 : 1);
    }
    gain = Math.min(gain, room / peak);
    if (!(gain > .025)) return;

    const rate = 2 ** ((pitch - root) / 12);
    const length = Math.min(buffer.duration / rate, note.length ?? 3.6);
    const end = at + length;
    const source = this.ctx.createBufferSource(), env = this.ctx.createGain();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(gain, at + Math.min(attack, length * .15));
    env.gain.setValueAtTime(gain, end - Math.min(length * .3, instrument === 'cello' ? .57 : .12));
    env.gain.linearRampToValueAtTime(0, end);
    source.connect(env);
    const seat = this.ctx.createStereoPanner?.();
    if (seat) {
      seat.pan.value = pan;
      env.connect(seat);
    }
    (seat ?? env).connect(this.bus);
    const voice = { source, env, at, end, peak: peak * gain, decayed: at + decay / rate };
    this.voices.add(voice);
    source.onended = voice.disconnect = () => {
      source.onended = null;
      this.voices.delete(voice);
      source.disconnect();
      env.disconnect();
      seat?.disconnect();
    };
    source.start(at);
    source.stop(end);
  }

  _release(seconds) {
    const t = this.ctx.currentTime;
    for (const v of this.voices) {
      // An interrupted context cannot run a fade until it wakes. Disconnect
      // those notes now so they don't become a stray chord on resume.
      if (this.ctx.state !== 'running' || this.disposed) {
        v.disconnect();
        continue;
      }
      if (v.end <= t + seconds) continue;
      const param = v.env.gain;
      if (v.at <= t && param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(t);
      else {
        const held = v.at <= t ? param.value : 0;
        param.cancelScheduledValues(t);
        param.setValueAtTime(held, t);
      }
      v.end = t + seconds;
      param.linearRampToValueAtTime(0, v.end);
      v.source.stop(v.end);
    }
  }

  pause() {
    if (this.origin === null && this.ctx.state === 'running') return;
    this._release(.065);
    this.origin = null;
  }

  stop() {
    this._release(.08);
    this.piece = null;
    this.mood = 'none';
    this.returnIndex = 0;
  }

  dispose() {
    this.disposed = true;
    this.stop();
  }
}
