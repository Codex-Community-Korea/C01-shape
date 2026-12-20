import { planet } from '../core/world-size.js';
import { topography, mapView, mapReading as reading, wildlifeMarks, wildlifeLegend } from './cartography.js';
import { brief } from '../game/fieldwork.js';
import { G } from '../core/state.js';
import { W, wdelta, wrapi, wdist, clamp } from '../core/constants.js';
import { B } from '../data/blocks.js';

const size = 512, half = size/2;
const coord = v => wrapi(v - 96 + W/2)*size/W;
const repeat = n => n<24?[n,n+size]:n>size-24?[n,n-size]:[n];
const ink = '#101b25', amber = '#ffcf93', mint = '#71f6cc';
const number = n => String(n).padStart(2,'0');

// Sample the actual surface at a fixed cost, even on the 1536 m planet.
// Directional shading keeps the two lava fields and the ice ridges legible.
const hues = {
  [B.SAND]:[176,119,76], [B.DARKSAND]:[103,73,65], [B.BASALT]:[72,65,70],
  [B.ICE]:[117,168,183], [B.GRASS]:[95,133,93], [B.CRYSTAL]:[138,114,185]
};
const regolith = [143,79,57], water = [42,91,125];
function relief(ctx) {
  const n = Math.min(W,size);
  const map = document.createElement('canvas');
  map.width = map.height = n;
  const c = map.getContext('2d'), image = c.createImageData(n,n);
  const heights = new Uint8Array(n*n);
  const index = Array.from({length:n},(_,i) => wrapi(Math.floor(96-W/2+i*W/n)));
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
    heights[z*n+x] = G.world.floorY(index[x],index[z]);
  }
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
    const k = z*n+x, y = heights[k];
    const dx = heights[z*n+(x+1)%n] - heights[z*n+(x+n-1)%n];
    const dz = heights[(z+1)%n*n+x] - heights[(z+n-1)%n*n+x];
    const shade = clamp(.91 + (y-30)*.016 + (dx+dz)*.095*n/W, .46,1.61);
    const color = y < G.water.level ? water : hues[G.world.get(index[x],y,index[z])] || regolith;
    for (let i = 0; i < 3; i++) image.data[k*4+i] = color[i]*shade;
    image.data[k*4+3] = 255;
  }
  c.putImageData(image,0,0);
  ctx.drawImage(map,0,0,size,size);
}

function terrain(atlas) {
  const base = document.createElement('canvas');
  base.width = base.height = size;
  const c = base.getContext('2d');
  relief(c);
  // Ring roads continue through the seam. The northern approach ends at
  // the old survey buffer, where rough ground resumes.
  c.strokeStyle = '#f6e5b61a';
  for (let i=1; i<12; i++) {
    const u = Math.round(i*size/12)+.5;
    c.beginPath(); c.moveTo(0,u); c.lineTo(size,u); c.moveTo(u,0); c.lineTo(u,size); c.stroke();
  }
  c.beginPath();
  for (const u of [size/6,size*5/6]) {
    c.moveTo(0,u); c.lineTo(size,u); c.moveTo(u,0); c.lineTo(u,size);
  }
  c.moveTo(half,0); c.lineTo(half,half-112*size/W);
  c.moveTo(half,half+16*size/W); c.lineTo(half,size);
  c.lineWidth=3; c.strokeStyle='#2418197d'; c.stroke();
  c.lineWidth=1.4; c.strokeStyle='#ffe9c899'; c.stroke();
  // The exact 192 m landing survey remains accessible via M.
  const r = 96*size/W;
  c.setLineDash([5,4]); c.strokeStyle='#9adaff';
  c.strokeRect(half-r,half-r,2*r,2*r);
  c.setLineDash([]);
  for (const s of atlas.stops.slice(atlas.fields.length)) {
    for (const x of repeat(coord(s.x))) for (const y of repeat(coord(s.z))) {
      c.fillStyle=ink; c.fillRect(x-6,y-6,12,12);
      c.fillStyle=mint; c.fillRect(x-4,y-1,8,2); c.fillRect(x-1,y-4,2,8);
    }
  }
  return base;
}

function chart(canvas,atlas,base,to) {
  const c = canvas.getContext('2d'), player = G.player;
  const px = coord(player.p.x), pz = coord(player.p.z);
  c.setTransform(2,0,0,2,0,0);
  c.drawImage(base,0,0);
  const ring = (x,y,r,bg,tint) => {
    c.beginPath(); c.arc(x,y,r,0,Math.PI*2);
    c.fillStyle=bg; c.fill(); c.lineWidth=2; c.strokeStyle=tint; c.stroke();
  };
  if (to) {
    const dx = wdelta(to.x,player.p.x)*size/W, dz = wdelta(to.z,player.p.z)*size/W;
    c.beginPath();
    for (const i of [-size,0,size]) for (const j of [-size,0,size]) {
      c.moveTo(px+i,pz+j); c.lineTo(px+i+dx,pz+j+dz);
    }
    c.lineWidth=5; c.strokeStyle='#20111299'; c.stroke();
    c.setLineDash([7,5]); c.lineWidth=2.5; c.strokeStyle='#fff6c7'; c.stroke(); c.setLineDash([]);
    for (const x of repeat(coord(to.x))) for (const y of repeat(coord(to.z))) {
      ring(x,y,21,'#f6b04755','#fff6c7');
    }
  }
  c.textAlign='center'; c.textBaseline='middle'; c.font='bold 15px sans-serif';
  for (const [i,s] of atlas.fields.entries()) {
    const x = coord(s.x), y = coord(s.z), seen = atlas.seen(s);
    const tint = seen ? mint : amber;
    ring(x,y,15,s===to?tint:ink,tint);
    c.fillStyle=s===to?ink:tint;
    c.fillText(number(i+1),x,y+1);
  }
  const hx=coord(atlas.home.x), hz=coord(atlas.home.z);
  ring(hx,hz,9,ink,atlas.home.tint);
  c.fillStyle=atlas.home.tint; c.fillRect(hx-4,hz-4,8,8);
  c.fillStyle=ink; c.fillRect(hx-36,hz+15,72,22);
  c.fillStyle='#cff3ff'; c.font='bold 13px sans-serif'; c.fillText('회수 기지',hx,hz+27);
  const xy=p=>[coord(p.x),coord(p.z)];
  const reserved=atlas.points.map(p=>[...xy(p),p.id.startsWith('post-')?7:16,16]);
  reserved.push([px,pz,14,14],[hx,hz+26,36,12]);
  wildlifeMarks(c,xy,reserved,false);
  // Repeat the arrow when a fraction of it crosses the frame.
  for (const x of repeat(px)) for (const z of repeat(pz)) {
    c.save(); c.translate(x,z); c.rotate(-player.yaw);
    c.beginPath(); c.moveTo(0,-14); c.lineTo(9,9); c.lineTo(0,5); c.lineTo(-9,9); c.closePath();
    c.lineWidth=3; c.strokeStyle=ink; c.stroke(); c.fillStyle='white'; c.fill();
    c.restore();
  }
}

const style = `
.panel.routeMap{width:min(974px,96vw);max-height:96vh}
.routeMap .pb{display:block;padding:18px}
.routeGrid{display:grid;grid-template-columns:minmax(0,1fr) minmax(310px,38%);gap:20px;align-items:center}
.routeChart{position:relative;margin:auto;width:min(100%,max(400px,74vh))}
.routeChart canvas{width:100%;display:block;border-radius:10px;border:1px solid #ffd8ae66}
.routeChart .routeNorth,.routeChart .routeScale{position:absolute;pointer-events:none;top:10px;background:#0a1622dc;padding:6px 10px;font:700 13px var(--font);border-radius:5px;color:#fff}
.routeChart .routeScale{right:10px}
.routeChart .routeNorth{left:10px}
.routeLegend{display:flex;gap:4px 14px;justify-content:center;flex-wrap:wrap;font:600 13px var(--font);margin-top:11px;color:#d7e6f2}
.routeList{display:grid;gap:5px}
.routeList header,.routeList button{display:flex;align-items:center;justify-content:space-between;gap:10px}
.routeList header{padding:0 2px 5px;font-size:17px;font-weight:700}
.routeList header span{color:#71f6cc;font-size:14px}
.routeList button{font:600 15px var(--font);color:#faf4e8;background:#ffffff07;border:1px solid #ffffff18;border-radius:8px;cursor:pointer;padding:6px 12px;min-height:36px}
.routeList button:is(:hover,:focus-visible,[aria-pressed=true]){background:#f8a85421;border-color:#ffbc78}
.routeList button b{font:700 15px var(--font);color:var(--route);min-width:24px}
.routeList button strong{flex:1;text-align:left}
.routeList button span{font-size:14px;color:#d1e1eb;font-variant-numeric:tabular-nums;white-space:pre}
.routeList button[aria-pressed=true] span{color:#ffca86}
.routeList small{color:#c4d5e1;line-height:1.6;font-size:13px;word-break:keep-all;padding:4px}
.routeList hr{margin:4px 0;border:0;border-top:1px solid #ffffff2b}
.routeMap .routeChart canvas{touch-action:none}
.routeChart .rtools{display:flex;position:absolute;bottom:10px;left:10px;gap:4px}
.rtools button{color:#fff;background:#101b25ed;border:1px solid #fff4;border-radius:5px;font:bold 14px var(--font);min-width:28px;height:28px;cursor:pointer}
.rtools button:hover{background:#405762}
.routeChart .routeScale.ruler{border-bottom:3px solid #ffe5b3;padding:4px 0;text-align:center;border-radius:3px;white-space:nowrap}
.routeList .briefing{border-left:2px solid #ffc589;background:#ffc5890a;padding:7px 10px;min-height:76px;line-height:1.5}
.briefing b{color:#ffce94;font-size:14px}
.briefing i{color:#8debc9;font-style:normal}
.routeList button.preview{border-color:#ffca88}
.surveyLedger{display:grid;gap:13px;font:500 14px/1.5 var(--font);color:#cbd7df;word-break:keep-all}
.surveyLedger .coverage{display:flex;justify-content:space-between;align-items:baseline;color:#ecf4fa;font-weight:700}
.surveyLedger .coverage strong{font:700 25px var(--font);color:#80f4d2}
.surveyLedger .coverage small{font-size:14px}
.surveyLedger .scale{height:4px;border-radius:4px;background:#ffffff20;margin:5px 0 10px;overflow:hidden}
.surveyLedger .scale i{display:block;height:100%;border-radius:inherit;background:#80f4d2}
.surveyLedger .summary{display:flex;justify-content:space-between;gap:5px;flex-wrap:wrap;font-size:13px}
.surveyLedger .summary b{color:#f1efdf}
.surveyLedger .signal{padding:9px 12px;background:#feb2690c;border-radius:6px;border:1px solid #ffcb842d}
.surveyLedger .signal b{display:block;color:#ffcf93;font-size:13px;letter-spacing:.045em}
.surveyLedger .operations{padding:10px 12px;border-radius:8px;background:#03121d88;font-size:13px;line-height:1.7}
.surveyLedger .operations button{background:#92edcc14;color:#9bf6d9;border:1px solid #92edcc44;border-radius:5px;padding:4px 7px;cursor:pointer;font:700 13px var(--font)}
.surveyLedger .operations button:hover{border-color:#93e6c4}
.surveyLedger .operations button[aria-pressed=true]{background:#83f8cf;color:#09212b}
.surveyLedger .opsRow{display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:5px;color:#95e3d3}
.surveyLedger .routeList{max-height:clamp(110px,23vh,210px);overflow-y:auto;overscroll-behavior:contain;scrollbar-color:#76acb1 #173340}
.surveyLedger .routeList button{padding:5px 9px;min-height:34px;font-size:14px}
.surveyLedger .briefing{padding:8px 10px;border-left:2px solid #ffc589;min-height:74px;font-size:13px;background:#ffc58908}
.surveyLedger .sectionLabel{margin:0 0 6px;color:#edf5fa;font-weight:700}
@media(max-height:760px){.surveyLedger{gap:8px}.surveyLedger .operations{padding:7px 10px}.surveyLedger .routeList{max-height:17vh}}
@media(max-height:700px){.routeList{gap:3px}.routeList button{padding:4px 8px;min-height:30px}}
@media(max-height:600px) and (min-width:761px){
  .routeMap .pb{padding-block:8px}
  .routeChart{width:min(100%,68vh)}
  .surveyLedger{gap:6px}
  .surveyLedger .signal,.surveyLedger .briefing{padding-block:6px}
  .surveyLedger .routeList{max-height:96px}
  .surveyLedger .routeList button{min-height:30px;padding-block:3px}
}
@media(max-width:760px){
  .routeGrid{grid-template-columns:minmax(0,1fr)}
  .routeChart{max-width:400px}
  .routeChart .rtools{position:relative;inset:auto;display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:6px}
  .routeChart .rtools button{height:42px;touch-action:manipulation}
}
@media(min-width:480px) and (max-width:760px) and (max-height:460px){
  .panel.routeMap .pb{padding:8px 12px}
  .routeGrid>div:first-child{display:flex;align-items:center;gap:10px}
  .routeChart{flex:none;margin:0 70px 0 0;width:min(43vw,calc(100dvh - 144px))}
  .routeChart .rtools{position:absolute;inset:0 auto 0 calc(100% + 7px);grid-template-columns:62px;align-content:center;margin:0}
  .routeChart .routeNorth{top:7px;left:7px;font-size:11px;padding:4px 6px}
  .routeChart .routeScale.ruler{top:7px;right:12px;display:flex;justify-content:center;font-size:11px}
  .routeLegend{flex:1;flex-direction:column;align-items:flex-start;margin:0;line-height:1.3;word-break:keep-all}
}
`;

function switchButton(panel,label,action) {
  const button = document.createElement('button');
  button.className = 'x';
  button.style.color = amber;
  button.textContent = label;
  button.onclick = action;
  panel.querySelector('.ph .x').before(button);
}
function postHint(post){
  const charge=post.active===false?'지반 손상 · 충전 불가':
    G.player.submerged?'잠수 중 산소 충전 불가':'산소·전력 충전 10m 이내';
  return charge+'　회수 4m 이내<br>높이 차가 5m 미만이어야 합니다.';
}
export function linkAtlas(atlas,overlay) {
  switchButton(overlay,'N  원정 지도',() => atlas.open());
  const map=overlay.querySelector('.mapWindow');
  if(map&&atlas.survey)bindTracking(map,atlas.survey);
}

// Both maps pause field input. Start and stop the same survey without
// forwarding Y to the next gameplay frame or changing the map selection.
function bindTracking(panel,survey) {
  const toggle=panel.querySelector('[data-track]');
  function refresh(){
    toggle.textContent=(G.input.touchMode?'':'Y　')+(survey.recording?'기록 중 · 중지':'탐사로 기록 시작');
    toggle.setAttribute('aria-pressed',String(survey.recording));
    if(toggle.classList.contains('btn'))toggle.classList.toggle('gold',survey.recording);
  }
  toggle.onclick=()=>{survey.toggle();refresh();};
  refresh();
  panel.tabIndex=-1;
  panel.onkeydown=e=>{
    if(e.code!=='KeyY'||e.defaultPrevented||e.isComposing||e.altKey||e.metaKey||e.ctrlKey)return;
    e.stopPropagation();e.preventDefault();
    if(!e.repeat)toggle.click();
  };
}

// The surface log is constructed from discovered sites only. No invisible
// buttons or accessible labels leak a name before the crew actually arrives.
function surveyPanel(atlas,body,list) {
  const survey=atlas.survey;
  const known=atlas.fields.filter(s=>atlas.seen(s));
  const done=known.filter(s=>brief(s).done).length;
  const damaged=survey.posts.filter(s=>s.active===false).length;
  const explored=clamp(survey.coverage,0,100);
  const pct=explored>0&&explored<.1?'<0.1':explored<100?Math.min(99.9,explored).toFixed(1):'100';
  body.querySelector('.routeLegend').innerHTML=
    '<span>▲ 내 위치</span><span style="color:#96eace">✚ 보급소　━ 탐사로</span><span style="color:#ffcf93">◌ 미확인 신호</span>';
  const ledger=document.createElement('div');
  ledger.className='surveyLedger';
  ledger.innerHTML=`
    <div>
      <div class="coverage">지표 측량 <strong data-coverage><small>%</small></strong></div>
      <div class="scale"><i></i></div>
      <div class="summary">
        <span>발견 <b>${known.length} / ${atlas.fields.length}</b></span>
        <span>임무 완료 <b>${done} / ${atlas.fields.length}</b></span>
        <span>보급소 <b>${survey.posts.length}곳${damaged?' · 손상 '+damaged:''}</b></span>
      </div>
    </div>
    <div class="signal"><b>루미 · 탐사 단서</b><span></span></div>
    <div class="operations">
      <div class="opsRow"><button type="button" data-track></button><b>기록 ${Math.round(survey.meters).toLocaleString('ko-KR')} m</b></div>
      <b>보급소 설치 · 회수</b>　키트 ${survey.kits}개<br>
      지도 닫고 ${G.input.touchMode?'더보기에서 선택':'U'}<br>
      키트 소진 후 고철 2개와 철판 1개로 설치
    </div>
    <div><div class="sectionLabel">발견한 지점</div></div>`;
  list.replaceWith(ledger);
  ledger.lastElementChild.appendChild(list);
  list.replaceChildren();
  ledger.querySelector('[data-coverage]').prepend(pct);
  ledger.querySelector('.scale i').style.width=explored+'%';
  ledger.querySelector('.signal span').textContent=survey.hint;
  return ledger;
}

export function openAtlas(atlas) {
  const player = G.player.p, nearest = atlas.nearest(player);
  const body = document.createElement('div');
  const count = atlas.fields.filter(f => atlas.seen(f)).length;
  body.innerHTML = `<style>${style}</style><div class="routeGrid">
    <div><div class="routeChart"><canvas width="1024" height="1024" aria-label="착륙지 중심의 행성 지도"></canvas>
      <span class="routeNorth">↑ 북</span><span class="routeScale">${W} × ${W} m</span></div>
      <div class="routeLegend"><span>▲ 내 위치</span><span style="color:#99dcff">□ 착륙 구역</span>
      ${atlas.stops.length>atlas.fields.length?'<span style="color:#71f6cc">✚ 보급소</span>':''}<span>┄ 최단 방향</span></div>
    </div>
    <section class="routeList"><header>외곽 탐사지<span>방문 ${count} / ${atlas.fields.length}</span></header></section>
  </div>`;
  const canvas = body.querySelector('canvas'), list = body.querySelector('section');
  const base = planet.wild ? topography(G.world,G.water.level) : terrain(atlas);
  let show=s=>chart(canvas,atlas,base,s);
  const details = document.createElement('small');
  const survey=atlas.survey;
  let ledger;
  if(planet.wild) {
    if(!survey){
      const done=atlas.fields.filter(s=>brief(s).done).length;
      list.querySelector('header').innerHTML='현장 조사<span>방문 '+count+'/'+atlas.fields.length+'　완료 '+done+'/'+atlas.fields.length+'</span>';
    }
    body.querySelector('.routeNorth').textContent='↑ 북　'+W+' m';
    body.querySelector('.routeScale').classList.add('ruler');
    const legend=body.querySelector('.routeLegend');
    legend.innerHTML='<span>▲ 내 위치</span><span style="color:#96eace">✚ 보급소</span><span>┄ 탐사로</span>';
    canvas.insertAdjacentHTML('afterend','<div class="rtools"><button class="closer" aria-label="확대">＋</button><button class="farther" aria-label="축소">−</button><button class="center">내 위치</button></div>');
    if(survey)ledger=surveyPanel(atlas,body,list);
    const hint=document.createElement('span');
    hint.textContent=globalThis.matchMedia?.('(any-pointer: coarse)').matches?
      '드래그 이동 · 두 손가락으로 확대·축소':'드래그 이동 · 휠 확대';
    legend.appendChild(hint);
    details.className='briefing';
    show=mapView(canvas,atlas,base,choose,(s,task,route)=>{
      for(const row of list.querySelectorAll('[data-atlas]'))row.classList.toggle('preview',row.dataset.atlas===s?.id);
      const distance=route?'탐사로 약 '+Math.round(route.meters)+'m':s?reading(s,player):'';
      if(survey&&!task){
        const post=s?.id.startsWith('post-');
        const text=!s?'청회색은 궤도에서 본 지형입니다. 직접 이동하면 지표가 상세하게 기록됩니다.':
          post?postHint(s):
          route?'기록한 탐사로를 따라 이동하세요.':'점선은 직선 방향입니다. 지형을 살펴 통과할 길을 찾으세요.';
        details.innerHTML='<b>'+(s?s.name:'지도를 눌러 목적지 지정')+'</b>　'+distance+'<br>'+text;
        return;
      }
      const point=task?.point;
      const separate=point&&(point.x!==s.x||point.z!==s.z||point.y!=null);
      const location=separate?'◆ 조사 지점　'+reading(point,player):distance;
      const approach=separate&&route?'<br>기준점까지 '+distance:'';
      details.innerHTML=task?'<b>'+task.title+'　'+task.progress+'</b>　'+location+'<br>'+task.hint+approach+'<br><i>'+(task.done?'지급 완료':'보상')+'　'+task.reward+'</i>':
        '<b>'+(s?s.name+'　'+distance:'탐사지에 마우스를 올려 임무 확인')+'</b><br>목적지를 누르면 로버가 다음 굽이를 안내합니다.<br>보급소 10m 안에서 산소와 전력을 충전하세요.';
    });
  }
  function choose(s) {
    G.ui.fieldTarget = atlas.target === s ? null : s;
    G.ui.closeAll(true);
  }
  function row(site,n,title,tint) {
    const button = document.createElement('button'), selected = atlas.target === site;
    button.dataset.atlas = site.id;
    button.style.setProperty('--route',tint);
    button.setAttribute('aria-pressed',String(selected));
    button.innerHTML = `<b>${n}</b><strong>${title}</strong><span>${selected?'안내 해제':reading(site,player)}</span>`;
    button.onclick = () => choose(site);
    button.onmouseenter = button.onfocus = () => show(site);
    button.onmouseleave = button.onblur = () => show(atlas.target);
    list.appendChild(button);
  }
  for (const [i,s] of atlas.fields.entries()) {
    if(survey&&!atlas.seen(s))continue;
    const visited = planet.wild ? brief(s).done : atlas.seen(s);
    row(s,number(i+1),s.name + (visited?' ✓':''),visited?mint:amber);
  }
  if(!survey)list.appendChild(document.createElement('hr'));
  row(atlas.home,'■','회수 기지',atlas.home.tint);
  const activePost = atlas.target && atlas.target!==atlas.home && !atlas.fields.includes(atlas.target);
  const service = activePost ? atlas.target : nearest;
  if(survey){
    if(atlas.target?.id==='pin')row(atlas.target,'⚑',atlas.target.name,amber);
    const dist=p=>wdist(p.x,p.z,player.x,player.z);
    for(const post of [...survey.posts].sort((a,b)=>dist(a)-dist(b))){
      row(post,'✚',post.name+(post.active===false?' · 지반 손상':''),post.active===false?'#ffa388':mint);
    }
    ledger.appendChild(details);
  }else{
    if(activePost || !atlas.fields.includes(nearest))
      row(service,'✚',service.name + (service===nearest?' · 최단 거리':''),mint);
    list.appendChild(details);
  }
  if(!planet.wild) {
    details.innerHTML = (atlas.fields.includes(nearest) || service!==nearest ?
      '가까운 보급 지점　<b>' + nearest.name + ' · ' + reading(nearest,player) + '</b><br>' : '') +
      '탐사지와 보급소 반경 10m에서 산소와 로버 전력이 충전됩니다. 도로는 지도의 반대편으로 이어집니다.';
    const pointAt = e => {
      const bounds = canvas.getBoundingClientRect();
      const x = wrapi((e.clientX-bounds.left)/bounds.width*W-W/2+96);
      const z = wrapi((e.clientY-bounds.top)/bounds.height*W-W/2+96);
      return atlas.points.find(p => wdist(x,z,p.x,p.z)<(p.id.startsWith('post-')?12:20)*W/size);
    };
    let hovered;
    canvas.onmousemove = e => {
      const s = pointAt(e);
      if (s === hovered) return;
      hovered = s;
      canvas.title = s ? s.name + ' · ' + reading(s,player) : '';
      canvas.style.cursor = s ? 'pointer' : '';
      chart(canvas,atlas,base,s || atlas.target);
    };
    canvas.onmouseleave = () => { hovered = null; chart(canvas,atlas,base,atlas.target); };
    canvas.onclick = e => { const s = pointAt(e); if (s) choose(s); };
  }
  show(atlas.target);
  if(G.wildlife){
    const hint=document.createElement('span');
    hint.textContent=wildlifeLegend();
    body.querySelector('.routeLegend').appendChild(hint);
  }
  const panel = G.ui.panel('원정 지도',body,'routeMap');
  switchButton(panel,survey?'주변 지도':'행성 지도',() => G.ui.openMap());
  if(survey)bindTracking(panel,survey);
  G.ui.open('map',panel);
  if(survey){
    panel.focus({preventScroll:true});
    const selected=list.querySelector('[aria-pressed=true]');
    if(selected)list.scrollTop=selected.offsetTop-list.firstElementChild.offsetTop;
  }
}
