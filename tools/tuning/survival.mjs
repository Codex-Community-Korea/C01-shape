// Applied after surface and balance, in the development server only.
export default function survival(file, code) {
  if (file !== 'src/game/player.js') return code;
  function swap(anchor, replacement) {
    const parts = code.split(anchor);
    if (parts.length !== 2) throw Error(`[survival] ${file} expected 1 match, got ${parts.length - 1} for ${anchor}`);
    code = parts.join(replacement);
  }

  // The panel's test shortcut uses the real spawn search. No death counter,
  // inventory, checkpoint, ship or quest edits. Never interrupt playback.
  swap('export class Player {', `
const labSurvival = () => globalThis.__sfLab?.v?.survival === true;
if (globalThis.__sfLab) globalThis.__sfLab.respawn = () => {
  const p = G.player;
  if (!labSurvival() || !p || p.dead || G.mode !== 'play' || G.menu || G.paused ||
      G.testDeck?.paused || G.expedition?.riding || G.buildings?.ghost ||
      globalThis.__sfLab.record?.playing) return false;
  p.stopDrill();
  p.respawn(true);
  return true;
};

export class Player {
  // Use simulation seconds so pause, slow motion and single-step all agree.
  get labRecovery() {
    const left = this.labRecoveryUntil - G.t;
    return labSurvival() && !this.dead && left > 1e-8 && left <= 8 + 1e-8 ? Math.min(8, left) : 0;
  }`);
  swap('  respawn() {', '  respawn(labPenalty = false) {');
  const restored = 'this.hp = this.maxHp; this.o2 = this.maxO2; this.dead = false; this.iframes = 2;';
  swap(restored, restored + `
    this.labRecoveryUntil = 0;
    this.labO2Rate = 0;
    if (labPenalty && labSurvival()) {
      this.labRecoveryUntil = G.t + 8;
      this.lowO2 = false;
      this.speed = 0;
      this.target = null;
      this.survival(0); // Refresh the suit's air source at the new position.
      G.ui.toast('슈트 재가동 · 8초간 채굴 속도 50%', 'warn');
    }`);
  swap('if (this.p.y < -20) { this.respawn(); }', 'if (this.p.y < -20) { this.respawn(true); }');
  swap('this.mine.prog += dt * speed *', 'this.mine.prog += dt * speed * (this.labRecovery > 0 ? .5 : 1) *');

  // Test checkpoints also carry G.flight. Preserve story loss and the stock
  // non-story callback. A late rescue must not move a newly loaded pilot.
  swap("if(G.flight) G.mode='dead';", `const labRescue = labSurvival() && (!G.flight || G.testMode === true);
    if (G.flight && !labRescue) G.mode='dead';`);
  const wait = "if(G.mode!=='dead') setTimeout(() => { this.respawn(); G.ui.hideDeath(); }, 4200);";
  swap(wait, `if (labRescue) {
      const bag = G.inv;
      setTimeout(() => {
        if (G.player !== this || !this.dead || G.inv !== bag) return;
        this.respawn(true);
        G.ui.hideDeath();
      }, 4200);
    } else ${wait}`);

  // Keep life support, breathable air, rover, god mode and suffocation in
  // their existing paths. Only the exposed suit uses the activity factor.
  swap('this.iframes = Math.max(0, this.iframes - dt);', `this.iframes = Math.max(0, this.iframes - dt);
    this.labO2Rate = 0;
    const labActive = labSurvival();
    if (!labActive) this.labRecoveryUntil = 0;`);
  swap("const breathable = this.airSource === 'air';", `const breathable = this.airSource === 'air';
      const labDemand = !labActive ? 1 : this.jetting ? 4 :
        (this.speed > .5 || this.mine?.key || this.jumpHeld) ? 3 : 2;`);
  swap('this.o2/STORM_DRAIN+this.hp/SUFFOCATION<5*labDifficulty) this.recoverSuit();',
    `this.o2/STORM_DRAIN/labDemand+this.hp/SUFFOCATION<5*labDifficulty) {
        this.recoverSuit();
        if (labActive) this.o2 = Math.max(this.o2, Math.min(this.maxO2, 5 * STORM_DRAIN * labDemand * labDifficulty));
      }`);
  const drain = '(!this.submerged && G.env.storm > 0.5 ? STORM_DRAIN : 1)';
  swap(`else if (!labGod) this.o2 = Math.max(0, this.o2 - ${drain} * dt * labDifficulty);`,
    `else if (!labGod) {
        const labDrain = ${drain} * labDemand;
        this.labO2Rate = labDrain * labDifficulty;
        this.o2 = Math.max(0, this.o2 - labDrain * dt * labDifficulty);
      }`);
  return code;
}
