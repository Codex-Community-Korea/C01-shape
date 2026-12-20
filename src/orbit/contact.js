// A short structural impulse heard inside the hull, with a resonant tail per material.
const materials={
 metal:{tint:0xff9539,tones:[73,174,427,909,1453],tail:.79,grain:1},
 ice:{tint:0x81dfff,tones:[98,483,1250,1722,2760],tail:.57,grain:.76},
 rock:{tint:0xe9a166,tones:[52,115,207,357,618],tail:.48,grain:.54},
 lava:{tint:0xff5123,tones:[59,92,168,203,514],tail:.66,grain:.85}
}
const buffers=new WeakMap()
function synth(audio,kind){
 let bank=buffers.get(audio)
 if(!bank){bank={};buffers.set(audio,bank)}
 if(bank[kind])return bank[kind]
 const {tones,tail,grain}=materials[kind],hz=audio.sampleRate
 const buffer=audio.createBuffer(1,Math.floor(hz*tail*1.4),hz)
 const channel=buffer.getChannelData(0)
 let seed=1534,lo=0,mid=0
 for(let i=0;i<channel.length;i++){
  const t=i/hz,decay=t/tail
  const noise=(seed=Math.imul(seed,16807)>>>0)/2147483648-1
  lo+=.039*(noise-lo);mid+=.41*(noise-mid)
  let y=(lo*2.04+.42*mid)*Math.exp(-decay*8)+grain*(noise-mid)*Math.exp(-decay*39)*.62
  y+=.49*Math.sin(6.283*(44*t+1.9*(1-Math.exp(-t*83))))*Math.exp(-decay*7)
  for(let j=0;j<tones.length;j++){
   y+=(.32/(1+j*.57))*Math.sin(6.283*tones[j]*t)*Math.exp(-decay*(5+j))
  }
  for(let j=0;j<5;j++){
   const u=t-(j+1)**1.43*.025
   if(u>0)y+=grain*.2*(mid+.55*Math.sin(6.283*tones[4-j]*u))*Math.exp(-u*76)/(1+j*.3)
  }
  channel[i]=Math.tanh(y)*Math.min(1,t*1300)*Math.min(1,(1.4-decay)*10)
 }
 bank[kind]=buffer
 return buffer
}
export function soundImpact(audio,kind,strength,pan,target=audio.destination){
 const src=audio.createBufferSource(),stereo=audio.createStereoPanner(),gain=audio.createGain()
 src.buffer=synth(audio,kind)
 src.playbackRate.value=1.18-.36*strength
 gain.gain.value=.042+.36*strength
 stereo.pan.value=Math.max(-.82,Math.min(.82,pan))
 src.connect(stereo).connect(gain).connect(target)
 src.start()
}
export function contactFeedback(g,play){
 let last=-1,force=0,kind='metal',direction
 function hit(point,normal,speed,material,velocity){
  const power=Math.min(1,Math.sqrt(speed/178))
  if(g.time-last<.115&&power<=force*1.18)return
  last=g.time;force=power;kind=material
  direction=normal.clone().applyQuaternion(g.attitude.clone().invert())
  g.impacts.hit(point,normal,speed,kind,velocity)
  play(kind,force,-direction.x)
 }
 function apply(rig,pilot,cam,cp,uniforms){
  const age=g.time-last
  if(age<0||age>.65||!force){uniforms.shock.value=0;return}
  const {x,y,z}=direction
  const recoil=force*Math.exp(-age*7.7)*Math.sin(age*29+.18)
  const flutter=force*Math.exp(-age*12)*Math.sin(139*age)
  rig.rotateZ(-.129*x*recoil);rig.rotateX((y*.074-z*.055)*recoil)
  const amount=cp?.65:1
  cam.rotateX(amount*((.029*y-.017*z)*recoil+.006*flutter))
  cam.rotateY(amount*(.038*x*recoil-.004*flutter))
  cam.rotateZ(amount*(-.056*x*recoil+.005*flutter))
  cam.fov+=amount*force*3.5*Math.exp(-age*11)
  if(cp){pilot.position.z+=.033*z*recoil;pilot.position.x-=.028*x*recoil}
  uniforms.shock.value=force*Math.exp(-age*10.8)
  uniforms.strike.value.set(-x,-y)
  uniforms.flashColor.value.setHex(materials[kind].tint)
 }
 return {hit,apply,reset(){last=-1;force=0;g.impacts.reset()}}
}

// Body resonance, high-frequency debris, then a pressure tail through the cabin.
export function rupture(audio,target=audio.destination){
 const hz=audio.sampleRate,buffer=audio.createBuffer(2,Math.ceil(hz*1.6),hz)
 let seed=14197
 for(let i=0;i<2;i++){
  const wave=buffer.getChannelData(i)
  let low=0,mid=0
  for(let n=0;n<wave.length;n++){
   const t=n/hz,noise=(seed=Math.imul(seed,16807)>>>0)/2147483648-1
   low+=(noise-low)*.014;mid+=(noise-mid)*.12
   const boom=Math.sin(6.283*(32*t+2.8*(1-Math.exp(-t*58))))
   const rumble=low*4.7*Math.exp(-t*3.1)+mid*.67*Math.exp(-t*6)+boom*.42*Math.exp(-t*5)
   wave[n]=.52*Math.tanh(rumble+.46*noise*Math.exp(-t*22))*Math.min(1,t*200)
  }
 }
 const src=audio.createBufferSource()
 src.buffer=buffer;src.connect(target);src.start()
}
