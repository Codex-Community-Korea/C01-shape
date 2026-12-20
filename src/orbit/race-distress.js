import * as T from 'three';
import jets from './engines.json' with { type: 'json' };
import { cutLine } from './damage.mjs';

const {sin,max,abs,exp}=Math;

// This callback runs after flyCam has reconstructed the camera in ship space.
// Sample the same wing imbalance and engine output that pilot() has integrated.
export function distress(g,rig,beep){
  const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  g.raceCamera=(camera,cockpit)=>{
    if(g.result||g.wreck||reduced?.matches)return;
    const {left,right,engine}=g.damage;
    const t=g.time,power=g.power*(cockpit?.48:1);
    const roll=(left-right)*power;
    const stall=engine*(1-g.engineOutput)*power;
    if(!roll&&!stall)return;
    camera.rotateZ(roll*(.079+.009*sin(t*15)));
    camera.translateX(-.26*roll);
    camera.rotateX(stall*(.009*sin(t*24)+.006*sin(t*45)));
    camera.translateY(.038*stall*sin(t*33));
  };

  const sources=[];
  const span=cutLine[g.shipIndex];
  for(const side of [-1,1]){
    sources.push([side<0?'left':'right',side*span,.16,1.66]);
  }
  for(const [x,y,z] of jets[g.shipIndex])sources.push(['engine',x,y,z]);
  sources.push(['hull',0,.68,2.65]);
  const count=14;
  const xyz=new Float32Array(sources.length*count*6),rgb=new Float32Array(xyz.length);
  const geo=new T.BufferGeometry();
  const pos=new T.BufferAttribute(xyz,3).setUsage(T.DynamicDrawUsage);
  const color=new T.BufferAttribute(rgb,3).setUsage(T.DynamicDrawUsage);
  geo.setAttribute('position',pos);geo.setAttribute('color',color);
  const sparks=new T.LineSegments(geo,new T.LineBasicMaterial({
    vertexColors:true,transparent:true,blending:T.AdditiveBlending,depthWrite:false
  }));
  sparks.frustumCulled=false;rig.add(sparks);
  let sounded=-5;
  g.animate.push(()=>{
    const d=g.damage,t=g.time;
    if(g.lastStrike>sounded){
      sounded=g.lastStrike;
      if(!g.result)beep(d.engine>=.75?122:193,.25,.048);
    }
    sparks.visible=!g.result&&max(d.hull,d.left,d.right,d.engine)>.045;
    if(!sparks.visible)return;
    // A strike damages several systems. Only flare at the ship-local contact.
    const hit=g.scar?.direction;
    const part=!hit?null:abs(hit.x)>.48?(hit.x<0?'left':'right'):hit.z>.48?'engine':'hull';
    const flash=.6*exp(-3*max(0,t-g.lastStrike));
    let n=0;
    for(const [key,x,y,z] of sources){
      if(key==='engine'&&abs(x)>=span&&(x<0?d.left:d.right)>=.75)continue;
      const loss=d[key];
      if(loss<.045)continue;
      const intensity=Math.min(1,loss*1.12+(key===part?flash:0));
      const origin=key==='left'||key==='right'?x*(loss>=.75?.98:1.32):x;
      for(let i=0;i<count*intensity;i++){
        const seed=i*17.51+x*23;
        const u=((reduced?.matches?0:t)*(.98+.61*abs(sin(seed)))+abs(seed*.32))%1;
        const heat=(1-u)*intensity;
        const dx=.13*sin(seed)+u*u*.78*sin(seed*1.8);
        const dy=.12*Math.cos(seed)+u*(.35+.42*sin(seed*3.8));
        const tail=z+u*(2.5+2.3*abs(sin(seed))+g.power*1.4);
        pos.setXYZ(n,origin+dx,y+dy,tail);
        color.setXYZ(n++,heat*6,heat*1.45,heat*.18);
        pos.setXYZ(n,origin+dx*1.13,y+dy*1.18,tail+.16+.64*u);
        color.setXYZ(n++,heat*.42,heat*.035,0);
      }
    }
    geo.setDrawRange(0,n);pos.needsUpdate=color.needsUpdate=true;
  });
}

// The original panel already shows all four integrity bars. This inset shows
// their location and the asymmetric load without covering the aiming point.
export function damageReadout(g,ctx,text,w,h){
  const d=g.damage;
  if(!d||max(d.left,d.right,d.engine,d.hull)<.045)return;
  const small=w<830,x=small?w-157:w-230,y=small?146:193,width=small?144:204;
  if(y+58>h-80)return;
  ctx.save();ctx.translate(x,y);
  ctx.fillStyle='#110e16de';ctx.fillRect(0,0,width,57);
  ctx.fillStyle='#ff7241';ctx.fillRect(0,0,2,57);
  const paint=(amount,points)=>{
    ctx.beginPath();
    for(const [x,y] of points)ctx.lineTo(x,y);
    ctx.closePath();
    ctx.fillStyle=amount>=.75?'#ff473e':amount>.1?'#ff913f':amount>.04?'#ffd05a':'#77aabc';
    ctx.fill();
  };
  for(const side of [-1,1]){
    const value=side<0?d.left:d.right;
    const wing=value>=.75?10:23;
    paint(value,[[33+side*6,19],[33+side*wing,33],[33+side*wing,39],[33+side*6,35]]);
  }
  paint(d.hull,[[33,6],[38,21],[38,37],[28,37],[28,21]]);
  paint(d.engine,[[26,39],[40,39],[42,46],[24,46]]);
  const wing=max(d.left,d.right);
  let fault;
  if(d.engine>=.75)fault='엔진 고장';
  else if(wing>=.75||wing>=max(d.engine,d.hull)){
    const both=d.left===d.right||Math.min(d.left,d.right)>=.75;
    const side=both?'양쪽 날개':d.left>d.right?'좌익':'우익';
    fault=side+(wing>=.75?' 이탈':' 손상');
  }else fault=d.engine>d.hull?'엔진 손상':'선체 손상';
  text(fault,61,22,small?11:13,'#ffab76','left','sans-serif');
  text('출력 '+Math.round(g.engineOutput*100)+'%',61,42,small?11:13,'#f2f8ff','left','sans-serif');
  ctx.restore();
}
