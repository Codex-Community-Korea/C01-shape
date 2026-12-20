// Mono cues are generated once, outside the simulation RNG. This cut has its
// own exhaust bed instead of stacking a second roar over the rocket loop.
const cache=new WeakMap();
const smooth=x=>x<0?0:x>=1?1:x*x*(3-2*x);
function sound(ctx,id,low){
  let bank=cache.get(ctx);
  if(!bank)cache.set(ctx,bank=new Map());
  const key=id+low;
  if(bank.has(key))return bank.get(key);
  const rate=low?12000:24000;
  const length={step:.105,lock:.32,burn:4.25}[id];
  const buffer=ctx.createBuffer(1,Math.ceil(rate*length),rate);
  const pcm=buffer.getChannelData(0),r=2*Math.PI/rate;
  let seed=34157,flow=0,rumble=0,core=0,rotor=0;
  for(let i=0;i<pcm.length;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const noise=seed/2147483648-1,t=i/rate;
    if(id==='burn'){
      // Match the vertical lift, rotation and accelerating chase camera.
      const fuel=smooth((t-.12)/1.06),rise=smooth((t-1.02)/1.61);
      const power=fuel*(.28+.72*rise),speed=smooth((t-.48)/3.2);
      const hit=smooth(t/.032)*Math.exp(-t*5.4);
      core+=r*(39+36*power+58*hit);
      rotor+=r*(94+146*fuel+235*rise+136*speed);
      flow+=(.2+.37*speed)*(24000/rate)*(noise-flow);
      rumble+=(.048+.083*power)*(24000/rate)*(flow-rumble);
      const exhaust=rumble*(.06+.36*power+.42*hit);
      const spool=(.011+.019*fuel)*(1-.57*speed)*Math.sin(rotor+.22*Math.sin(rotor*.5));
      const air=(flow-rumble)*(.09*speed+.07*rise*(1-speed));
      const bass=Math.sin(core)*(.026+.08*power+.136*hit);
      pcm[i]=(bass+spool+exhaust+air)*smooth(t/.018)*smooth((length-t)/.35);
    }else{
      // Rubber footfalls already come from the live suit. Add only the
      // tread's short metallic resonance and the latch's two closing pins.
      const lock=id==='lock',u=lock&&t>.074?t-.074:t;
      const w=2*Math.PI*u;
      const body=lock?(t>.074?128:264):398;
      const tail=Math.exp(-u*(lock?23:52));
      pcm[i]=smooth(u/.002)*tail*(lock?.079:.029)*(
        Math.sin(w*body)+.46*Math.sin(w*body*2.73)+noise*1.48*Math.exp(-u*134));
    }
  }
  bank.set(key,buffer);
  return buffer;
}

export function launchEngine(G){
  const audio=G.audio,ctx=audio?.ctx,bus=audio?.sfxBus;
  if(!ctx||!bus)return null;
  const low=G.renderBudget?.tier==='low';
  let voice,foot=0,locked=false,done=false,origin;
  function quiet(){
    if(!voice)return;
    voice.onended=null;
    try{voice.stop()}catch{}
    voice.disconnect();
    voice=null;
  }
  function play(id,offset=0,pitch=1){
    quiet();
    try{
      const source=voice=ctx.createBufferSource();
      source.buffer=sound(ctx,id,low);
      source.playbackRate.value=pitch;
      source.connect(bus);
      source.onended=()=>{source.disconnect();if(voice===source)voice=null;};
      source.start(0,offset);
      origin=id==='burn'?ctx.currentTime-offset:null;
    }catch{engine.stop();}
  }
  const muted=()=>done||G.mode!=='cinematic'||G.paused||G.menu||G.testDeck?.paused||
    globalThis.__sfLab?.paused||globalThis.document?.hidden||ctx.state!=='running'||
    audio.ctx!==ctx||!audio.volumes?.master||!audio.volumes?.sfx;
  const engine={
    gate(){if(muted())quiet();},
    board(b,remaining){
      const strike=b.foot>foot&&b.phase==='stairs';
      foot=b.foot;
      const latch=!locked&&remaining<.19;
      if(latch)locked=true;
      if(muted())return quiet();
      if(latch)play('lock');
      else if(strike&&!low)play('step',0,foot%2?.97:1.04);
    },
    climb(t){
      if(muted())return quiet();
      // Resume at the current shot, never replay ignition after unmuting.
      if(voice&&origin!=null&&Math.abs(ctx.currentTime-origin-t)<.18)return;
      if(t<4.24)play('burn',Math.max(0,t));
    },
    stop(){
      done=true;
      quiet();
      audio.loops?.delete(engine);
    }
  };
  audio.loops?.add(engine);
  return engine;
}
