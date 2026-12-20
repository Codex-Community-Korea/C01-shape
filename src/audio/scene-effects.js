// Short, event-driven layers. The original score, long loops and fallback
// synthesizers keep their own clocks and volume controls.
import { G } from '../core/state.js';
import { Recordings } from './recordings.js';
import * as pack from './effect-samples.js';

const layers={
  ui_click:['switch4',.065,1.09], ui_open:['computerNoise',.045,1.34],
  mine_hit:['impactMining',.145,1.15], block_break:['impactPlate_heavy',.16,.81],
  pickup_rare:['impactGlass_light',.14,1.19], place:['metalLatch',.13,1.17],
  build:['doorClose',.17,.88], craft:['impactMetal_medium',.14,1.4],
  land:['impactSoft_medium',.2,.75], jump:['cloth1',.065,1.3],
  laser:['laserLarge',.14,1.32], laser_turret:['laserSmall',.115,1.25],
  shield_hit:['forceField',.165,.92], explosion:['explosionCrunch',.23,.87],
  meteor_impact:['lowFrequency_explosion',.26,.8], comet_impact:['spaceEngineLarge',.18,.8],
  pod_land:['impactMetal',.19,.72], rocket_launch:['thrusterFire',.32,.73],
  power_down:['engineCircular',.135,.69], chapter_complete:['impactBell_heavy',.08,1.13],
  sow:['footstep_grass',.25,.72], irrigate:['splash',.28,1.34], harvest:['cloth1',.23,1.18],
};

// Time here is the same remapped clock the Earth renderer uses, in seconds.
const arrival=[
  [1,'spaceEngineLow',.19,.83,-.16], [3.2,'thrusterFire',.16,.82,.19],
  [6.6,'spaceEngineLarge',.22,.94,.07], [10.5,'engineCircular',.16,.81,-.26],
  [12,'thrusterFire',.12,1.24,.34], [16,'doorOpen',.2,.78,-.38],
  [16.4,'metalLatch',.15,.8,.39], [18.6,'spaceEngineLow',.19,1.15,.09],
  [21,'impactPlate_heavy',.34,.72,-.33], [21.12,'impactMetal',.26,.81,.3],
  [21.18,'engineCircular',.24,.62], [24.2,'spaceEngineLow',.18,.91],
  [25.5,'doorOpen',.12,.77,-.53], [27.5,'doorClose',.2,.8],
  [28.1,'metalLatch',.16,.83,.24], [29,'impactBell_heavy',.075,1.1],
];

export class SceneEffects {
  constructor(audio) {
    this.audio=audio;
    this.bank=new Recordings(audio.ctx,pack);
    this.live=new Set();
    this.last=new Map();
    this.sequence=0;
  }
  stop() {
    for(const source of this.live) {
      source.stop();
      source.onended();
    }
    this.last.clear();
  }
  dispose() {
    this.stop();
    this.bank.dispose();
  }
  hit(id,gain,rate=1,pan=0,gap=.08) {
    const {ctx,volumes,sfxBus}=this.audio;
    if(!ctx || ctx.state!=='running' || !volumes.master || !volumes.sfx ||
       G.paused || G.testDeck?.paused || globalThis.document?.hidden || !(gain>0)) return false;
    const buffer=this.bank.sample(id) ?? this.audio.bank.sample(id);
    if(!buffer) return false;
    const now=ctx.currentTime;
    if(this.live.size>=8 || now-(this.last.get(id)??-Infinity)<gap) return true;
    const source=ctx.createBufferSource(), level=ctx.createGain(), stereo=ctx.createStereoPanner();
    source.buffer=buffer;
    source.playbackRate.value=Math.min(2,Math.max(.5,rate));
    level.gain.value=Math.min(.45,gain);
    stereo.pan.value=Math.max(-1,Math.min(1,pan));
    source.connect(level);level.connect(stereo);stereo.connect(sfxBus);
    source.onended=()=>{
      source.onended=null;
      this.live.delete(source);
      source.disconnect();level.disconnect();stereo.disconnect();
    };
    this.last.set(id,now);
    this.live.add(source);
    source.start();
    return true;
  }
  action(name,volume,pitch,pan,distance) {
    const cue=layers[name];
    if(!cue || (G.mode==='play' && G.player?.hidden)) return false;
    const [id,gain,rate]=cue;
    const variation=1+((++this.sequence*7)%11-5)*.009;
    return this.hit(id,gain*volume/(1+.08*Math.max(0,distance)),rate*pitch*variation,pan,
      name==='build' ? .27 : name==='mine_hit' ? .13 : .075);
  }
  update() {
    const scene=G.cine?.cur?.kind==='orbit'?'earth':G.mode;
    if(scene!==this.scene) {
      this.stop();
      this.scene=scene;
      this.rover=this.board=false;
      this.cursor=0;
    }
    if(G.paused && this.live.size)this.stop();
    if(scene==='earth') {
      const t=G.cover?.arrivalTime;
      if(!Number.isFinite(t) || t>=34) {
        if(this.live.size)this.stop();
        this.cursor=34;
        return;
      }
      // No backlog on skip, reduced motion, or recovery from a stalled frame.
      if(t>this.cursor && t-this.cursor<.6) {
        for(const [at,id,gain,rate,pan] of arrival)
          if(this.cursor<at && t>=at)this.hit(id,gain,rate,pan);
      }
      this.cursor=t;
    }
    if(scene!=='play' || G.menu || G.player?.hidden || G.player?.dead)return;
    const rover=!!G.expedition?.riding, board=!!G.player?.boarding;
    if(rover!==this.rover) {
      this.hit(rover?'doorClose':'doorOpen',.22,1.03,-.22);
      if(rover)this.hit('engineCircular',.115,1.17,.14);
      this.rover=rover;
    }
    if(board!==this.board) {
      this.hit('splash',.32,board ? .89 : 1.22);
      this.board=board;
    }
    if(board && G.player.speed>2)
      this.hit('surface',.095,1+Math.min(.4,G.player.speed*.02),.3*Math.sin(G.t*4),.41);
  }
}
