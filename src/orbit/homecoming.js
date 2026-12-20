import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { makeLumi } from './lumi-flight.js';
import { orbitPass } from './orbit-pass.js';
import { entryTime } from './earth-arrival-time.js';
import { createEarthArrival, ARRIVAL_TIME, arrivalAltitude } from './earth-arrival.js';
import { ships } from './ships.js';

const { smoothstep }=T.MathUtils;
const CUT=3.7, PROLOGUE=10, ARRIVAL=PROLOGUE+ARRIVAL_TIME;


// The camera looks at the western Pacific. A small local chart of the visible
// hemisphere keeps the return shot available offline, including the first frame.
// Red = land, green = city lights, blue = repeatable noise for weather and coasts.
function chart(){
  const w=1024,h=512,pixels=new Uint8Array(w*h*4);
  let seed=396;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(let i=0;i<pixels.length;i+=4){pixels[i+2]=random()*256;pixels[i+3]=255;}
  const px=lon=>(lon-40)*w/360,py=lat=>(lat+90)*h/180;
  function coast(...points){
    const shape=[];
    for(let i=0;i<points.length;i+=2)shape.push([px(points[i]),py(points[i+1])]);
    for(let y=0;y<h;y++){
      const cuts=[];
      let [a,b]=shape.at(-1);
      for(const [x1,y1] of shape){
        if((b>y)!==(y1>y))cuts.push(a+(x1-a)*(y-b)/(y1-b));
        a=x1;b=y1;
      }
      cuts.sort((a,b)=>a-b);
      for(let i=0;i<cuts.length;i+=2){
        for(let x=Math.max(0,Math.ceil(cuts[i]));x<cuts[i+1];x++)pixels[4*(y*w+x)]=255;
      }
    }
  }
  coast(38,68,65,73,83,71,105,78,120,73,141,72,166,69,191,66,179,62,164,60,162,55,156,51,158,60,141,59,136,54,141,48,131,42,129,35,126,34,125,39,121,41,118,38,122,36,120,34,122,30,119,25,110,21,107,22,109,12,105,9,100,14,104,2,100,5,97,15,94,21,89,22,81,16,77,8,73,16,68,23,57,25,51,16,43,12,38,15);
  coast(129,32,132,34,135,34,139,36,141,41,142,38,140,35,134,33,131,31);
  coast(140,42,141,45,145,44,143,42);
  coast(120,22,121,25,122,24,121,22);
  coast(120,18,123,18,122,14,126,9,125,6,121,8,123,11,120,14);
  coast(108,2,117,7,119,3,116,-4,111,-4);
  coast(95,6,101,3,106,-6,115,-8,105,-7,98,0);
  coast(131,0,139,-2,145,-5,151,-10,142,-9,138,-5,134,-4);
  coast(113,-22,122,-18,130,-12,136,-12,140,-17,143,-11,146,-18,153,-27,150,-36,145,-39,137,-35,133,-32,125,-33,116,-35);
  coast(166,-46,173,-41,174,-35,178,-39,175,-41,170,-47);
  coast(190,65,204,71,218,70,235,66,235,49,226,53,213,61,196,56,202,61);
  for(const [lon,lat] of [[127,37.5],[129,35],[139,36],[135,35],[121,31],[116,40],[114,23],[121,15],[103,1],[151,-34],[145,-38]]){
    for(let i=0;i<48;i++){
      const x=Math.round(px(lon)+(random()-.5)*10),y=Math.round(py(lat)+(random()-.5)*8);
      pixels[4*(y*w+x)+1]=80+random()*175;
    }
  }
  const map=new T.DataTexture(pixels,w,h);
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter;
  map.generateMipmaps=true;map.needsUpdate=true;
  return map;
}

function earth(scene,map){
  const vertexShader=`varying vec3 n,v;varying vec2 st;
    void main(){
      vec4 p=modelViewMatrix*vec4(position,1.);
      n=normalMatrix*normal;v=-p.xyz;st=uv;
      gl_Position=projectionMatrix*p;
    }`;
  const globe=new T.Mesh(new T.SphereGeometry(96,128,80),new T.ShaderMaterial({
    uniforms:{atlas:{value:map},clock:{value:0}},vertexShader,
    fragmentShader:`varying vec3 n,v;varying vec2 st;
      uniform sampler2D atlas;uniform float clock;
      float noiseAt(vec2 p){return texture2D(atlas,p/vec2(1024.,512.)).b;}
      float weather(vec2 p){
        return .45*noiseAt(p)+.28*noiseAt(p*2.07)+.16*noiseAt(p*4.12)+.08*noiseAt(p*8.43)+.03*noiseAt(p*17.);
      }
      void main(){
        vec3 N=normalize(n),E=normalize(v),L=normalize(vec3(-.89,.49,.14));
        float sun=dot(N,L),day=smoothstep(-.12,.23,sun);
        float rim=clamp(1.-dot(N,E),0.,1.);
        vec2 p=st*vec2(2.,1.);
        float terrain=weather(p*115.);
        vec2 edge=(vec2(terrain,weather(p*80.+6.))-.5)*vec2(.008,.016);
        vec2 chart=texture2D(atlas,st+edge).rg;
        float land=chart.r;
        vec3 ocean=vec3(.006,.044,.119)+vec3(.005,.04,.067)*terrain;
        vec3 soil=mix(vec3(.055,.142,.092),vec3(.50,.31,.157),smoothstep(.36,.61,terrain-.18*step(.45,st.y)));
        vec3 base=mix(ocean,soil,land);
        float ice=smoothstep(.39,.435,abs(st.y-.5)+.045*(terrain-.5));
        base=mix(base,vec3(.84,.92,1.),ice);
        vec2 cyclone=p-vec2(.602,.618);
        float spin=3.7*exp(-length(cyclone)*26.);
        vec2 wind=mat2(cos(spin),-sin(spin),sin(spin),cos(spin))*cyclone;
        wind.x+=.016*sin(54.*p.y)+.00062*clock;
        float cloud=smoothstep(.53,.76,weather(wind*31.+weather(p*9.))+.115*(terrain-.5));
        float glint=pow(max(dot(reflect(-L,N),E),0.),37.)*(1.-land);
        vec3 light=mix(base+vec3(.27,.31,.30)*glint,vec3(.88,.92,.98),cloud);
        vec3 color=light*(.047+1.45*sqrt(max(sun,0.)))+vec3(.003,.007,.019);
        color+=vec3(1.,.53,.16)*chart.g*(1.-day)*(1.-cloud);
        color+=vec3(.14,.51,1.)*(.045*day+pow(rim,3.)*(.27+day));
        gl_FragColor=vec4(color,1.);
        #include <colorspace_fragment>
      }`
  }));
  globe.name='Earth';
  const air=new T.Mesh(new T.SphereGeometry(98.1,128,80),new T.ShaderMaterial({
    side:T.BackSide,transparent:true,depthWrite:false,blending:T.AdditiveBlending,vertexShader,
    fragmentShader:`varying vec3 n,v;
      void main(){
        float path=abs(dot(normalize(n),normalize(v)));
        float day=smoothstep(-.5,.6,dot(normalize(n),vec3(-.89,.49,.14)));
        gl_FragColor=vec4(.18,.59,1.,smoothstep(.01,.206,path)*(.2+.75*day));
      }`
  }));
  globe.add(air);scene.add(globe);
  return globe;
}

// Match the right console and canopy bows of the flight camera. Keep the chair
// and flight rig independent of each other when cutting to the exterior camera.
function cabin(pilot,ix,signals){
  const shell=new T.MeshStandardMaterial({color:0x26303b,metalness:.53,roughness:.36});
  const trim=new T.MeshStandardMaterial({color:ships[ix][3],metalness:.4,roughness:.34});
  const lamp=new T.MeshBasicMaterial({color:0x84f7ec});
  const glass=new T.MeshStandardMaterial({color:0x07111a,roughness:.23});
  // A continuous shelf supports the sliding cradle even in portrait view.
  const shelf=new T.Mesh(new RoundedBoxGeometry(1.64,.096,.14,2,.02),shell);
  shelf.position.set(0,-.301,-.88);pilot.add(shelf);
  for(const side of [-1,1]){
    const rail=new T.CatmullRomCurve3([[-.52,.91,.91],[.04,.92,1.03],[.44,.69,1.05],[.745,.37,1.05]]
      .map(([y,x,z])=>new T.Vector3(side*x,y,-z)));
    pilot.add(new T.Mesh(new T.TubeGeometry(rail,26,.053,10),shell));
    const pod=new T.Group();
    pod.position.set(side*.577,-.419,-.92);pod.rotation.set(-.32,-side*.36,side*.09);pilot.add(pod);
    const panel=new T.Mesh(new RoundedBoxGeometry(.565,.306,.148,2,.033),shell);
    pod.add(panel);
    const stripe=new T.Mesh(new T.BoxGeometry(.48,.009,.011),trim);
    stripe.position.set(0,.119,.069);pod.add(stripe);
    const screen=new T.Mesh(new RoundedBoxGeometry(.32,.15,.021,2,.009),glass);
    screen.position.set(0,.024,.075);pod.add(screen);
    for(let j=0;j<3;j++){
      const light=new T.Mesh(new T.BoxGeometry(.072,.008,.008),side<0||j<signals?lamp:shell);
      light.position.set((j-1)*.09,.067,.087);pod.add(light);
    }
  }
  const dash=new T.Mesh(new RoundedBoxGeometry(.693,.343,.229,2,.07),shell);
  dash.position.set(0,-.492,-.938);pilot.add(dash);
}

// Approximate atmospheric boundaries in km. The displayed altimeter uses
// physical heights, independent of the compact geometry of the coastal port.
const landing=[
  [0,'열권 · 동아시아','지구 관제','재진입 궤도 확인. 동아시아 상공으로 진입합니다.'],
  [1.55,'열권 · 동아시아','루미','수평선을 따라갈게요. 기체 앞쪽이 달아오르고 있어요.'],
  [3.16,'열권 · 한반도 상공','루미','지상 신호가 끊겼어요. 제가 항로를 지킬게요.'],
  [4,'중간권 · 한반도','루미','선장님, 불빛 너머로 한반도가 보여요!'],
  [6,'성층권 · 대한민국','지구 관제','교신이 돌아왔습니다. 서해안 항로를 따라오세요.'],
  [8.1,'성층권 · 수도권','루미','한강을 찾았어요. 강 끝에 불빛이 보여요.'],
  [9.4,'대류권 · 인천','인천 관제','귀환선 확인. 구름 아래 영종도가 보일 겁니다.'],
  [12,'인천 · 영종도','루미','바다 위 다리 너머예요. 착륙 유도등이 켜졌어요!'],
  [16.5,'해안 우주항 · 01','인천 관제','바퀴 내리고 중앙선을 따라오세요. 착륙을 허가합니다.'],
  [21,'활주로 착륙','루미','바퀴가 닿았어요. 우리, 정말 돌아왔네요.'],
  [25.5,'격납고 진입','화성 관제','군락이 물러갔어요. 도시는 무사합니다.'],
  [27.5,'정지 완료','인천 관제','엔진 정지 확인. 해치를 열어도 좋습니다.'],
  [29,'지구 · 무사 귀환','지상 지원팀','선장님, 루미! 집에 온 걸 환영해요.']
];
export function arrivalCaption(t){
  const phaseTime=entryTime(t);
  const [,phase,who,text]=landing.findLast(row=>phaseTime>=row[0]);
  const height=Math.max(0,arrivalAltitude(t));
  const altitude=height>=10000?(height/1000).toFixed(1)+' km':Math.round(height).toLocaleString('ko-KR')+' m';
  return {who,text,info:phase+'　·　고도 '+altitude};
}

function transmission(root,report,skip){
  const el=document.createElement('div');
  el.className='homecoming';
  el.innerHTML=`<style>
    .homecoming~.ending{visibility:hidden}
    .homecoming{position:absolute;inset:0;background:linear-gradient(transparent 62%,#030911c4);color:var(--k-bone);
      display:grid;align-items:end;text-align:center;padding:0 5vw 8vh;pointer-events:auto;text-shadow:0 2px 5px #000}
    .homecoming button{position:absolute;right:3vw;top:4vh;color:inherit;background:#080e15b8;
      font:500 13px var(--font);padding:10px 14px;cursor:pointer;border:1px solid #f8ecda52}
    .homecoming b{font:700 clamp(14px,2vh,21px) var(--disp);color:var(--k-amber);letter-spacing:.1em}
    .homecoming small{position:absolute;left:3vw;top:4vh;background:#071221bf;color:#b6f5fc;
      font:600 clamp(12px,1.7vh,17px) var(--font);font-variant-numeric:tabular-nums;padding:9px 12px;max-width:calc(91vw - 102px);text-align:left;word-break:keep-all}
    .homecoming p{font:600 clamp(17px,3vh,30px)/1.5 var(--font);word-break:keep-all;margin:.32em 0 0}
  </style><button type="button">건너뛰기</button><small hidden aria-hidden="true"></small><div role="status"><b></b><p></p></div>`;
  el.querySelector('button').onclick=skip;
  const label=el.querySelector('b'),line=el.querySelector('p'),info=el.querySelector('small');
  const surveys=report.surveySignals||0;
  const rows=[
    ['루미','선장님, 저 파란 별이 우리 집이에요.'],
    ['지구 관제',surveys?`기체 육안 확인. 위성 신호 ${surveys}건 수신했습니다.`:'기체 육안 확인. 비행 기록도 잘 받았습니다.'],
    ['지구 관제',report.aligned===report.gates&&report.gates>0
      ?'완벽한 항로였어요. 이제 지구로 내려오세요.'
      :'착륙 유도 신호를 보냅니다.']
  ];
  root.append(el);
  let shown;
  return {
    update(t){
      if(t>=PROLOGUE){
        const cue=arrivalCaption(t-PROLOGUE);
        info.hidden=false;
        if(info.textContent!==cue.info)info.textContent=cue.info;
        if(shown===cue.text)return;
        shown=cue.text;
        label.textContent=cue.who;line.textContent=cue.text;
        label.style.color=cue.who==='루미'?'#8df2e8':'';
        return;
      }
      const next=t<.8?-1:t<CUT?0:t<6.8?1:2;
      if(shown===next)return;
      shown=next;
      [label.textContent,line.textContent]=rows[next]||['',''];
      label.style.color=next===0?'#8df2e8':'';
    },
    close(){el.remove();}
  };
}

export function homecoming({rig,ix},environment,root,report){
  const still=!!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let intro=still?null:prologue(rig,ix,environment,report);
  let elapsed=still?ARRIVAL:0,movie;
  let link=still?null:transmission(root,report,skip);
  let idle=0,lastAspect,lastWidth,lastHeight;
  function skip(){
    elapsed=Math.max(elapsed,ARRIVAL);
    link?.close();link=null;
    const result=root.querySelector('.ending');
    if(result)result.style.animation='none';
  }
  return {
    skip,
    get arrivalTime(){return elapsed<PROLOGUE?0:entryTime(elapsed-PROLOGUE);},
    draw(renderer,dt){
      if(!still)elapsed=Math.min(ARRIVAL,elapsed+dt);
      if(link&&elapsed>=ARRIVAL)skip();
      link?.update(elapsed);
      const aspect=innerWidth/innerHeight;
      // Give the two offline terrain images a head start before re-entry.
      if(!movie&&elapsed>=PROLOGUE-2){
        movie=createEarthArrival(rig,ix);
        if(elapsed<PROLOGUE)movie.prepareAtlas();
      }
      if(elapsed<PROLOGUE)return intro.draw(renderer,dt,elapsed,aspect);
      if(intro){
        intro.dispose();
        intro=null;
      }
      // Refresh the frozen shot at 2 Hz, or immediately after a resize
      // or an explicit redraw. The approach and welcome play at full speed.
      if(elapsed===ARRIVAL){
        const {width,height}=renderer.domElement;
        idle+=dt;
        if(dt>0&&idle<.5-1e-8&&aspect===lastAspect&&width===lastWidth&&height===lastHeight)return;
        idle=0;lastAspect=aspect;lastWidth=width;lastHeight=height;
      }
      movie.render(renderer,elapsed-PROLOGUE,aspect);
    },
    dispose(){
      link?.close();intro?.dispose();movie?.dispose();
    }
  };
}

function prologue(rig,ix,environment,report){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(67,1,.025,4000);
  scene.environment=environment;scene.environmentIntensity=.52;
  scene.background=new T.Color(0x030913);
  const sun=new T.DirectionalLight(0xffebd4,3.5),rim=new T.DirectionalLight(0x9bdfff,4.6);
  sun.position.set(-4,6,2);rim.position.set(3,-2,-5);
  const sky=new T.Group(),ship=rig.clone(),pilot=new T.Group();
  scene.add(sun,rim,new T.HemisphereLight(0xc3e4ff,0x635765,1.55),camera,sky,ship);
  const stars=[];
  for(let i=0;i<4600;i++){
    const z=(i+.5)/2300-1,r=Math.sqrt(1-z*z);
    stars.push(1900*r*Math.cos(i*2.39996),1900*z,1900*r*Math.sin(i*2.39996));
  }
  const field=new T.BufferGeometry();
  field.setAttribute('position',new T.Float32BufferAttribute(stars,3));
  sky.add(new T.Points(field,new T.PointsMaterial({size:1.4,sizeAttenuation:false,color:0x9db8d5})));
  const map=chart(),globe=earth(scene,map);
  const pass=orbitPass(scene,sky,ship,ix,false);
  const g={mission:'escape',result:{win:true},lumiReturn:true,reentry:0};
  camera.add(pilot);
  cabin(pilot,ix,report.surveySignals||0);
  const lumi=makeLumi(scene,g,pilot);
  return {
    draw(renderer,dt,elapsed,aspect){
      camera.aspect=aspect;
      const interior=elapsed<CUT;
      const t=Math.max(0,elapsed-CUT);
      pilot.visible=interior;ship.visible=!interior;
      if(interior){
        const turn=smoothstep(elapsed,0,1.65);
        camera.fov=67-20*turn;
        camera.rotation.set(-.092*turn,-.33*turn*Math.min(1,aspect*.55),0,'YXZ');
        // The eye turns towards the right seat. Leave the console fixed in
        // ship space while makeLumi reads the aspect from its parent camera.
        pilot.quaternion.copy(camera.quaternion).invert();
        g.reentry=elapsed;g.lumiTalking=elapsed>=.8;
        lumi.update(dt);
        globe.position.set(-26*aspect,-18,-215);
      }else{
        const arc=smoothstep(t,0,5.9);
        camera.fov=40;
        // Dolly past the engines, then level out on the earthward side.
        camera.position.set(-2.3*(1-arc),.68-1.4*arc,4.1*(1-arc));
        camera.rotation.set(-.11*(1-arc),-.075*(1-arc),-.12*Math.sin(Math.PI*arc),'YXZ');
        // A portrait frame also needs room for the bell and its fading wake.
        pass.draw(t,aspect,Math.max(12.2,(aspect<1.05?17:26)/aspect));
        globe.position.set((-34+51*arc)*aspect,-48-27*arc,-344+124*arc);
      }
      globe.rotation.set(.29,.11+.038*Math.sin(elapsed*.16),.22);
      globe.material.uniforms.clock.value=elapsed;
      camera.updateProjectionMatrix();
      renderer.setRenderTarget(null);
      renderer.render(scene,camera);
    },
    dispose(){
      lumi.dispose();
      pass.dispose();ship.removeFromParent();map.dispose();
      const owned=new Set();
      scene.traverse(o=>{
        if(o.material)owned.add(o.material);
        if(o.geometry)owned.add(o.geometry);
      });
      for(const resource of owned)resource.dispose();
    }
  };
}
