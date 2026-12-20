import { Vector3 } from 'three';
import { G } from '../core/state.js';
import { CURVE, near } from '../core/constants.js';

const style = `
#surveyJob {
  position:absolute; left:var(--edge); top:var(--edge); border-radius:4px 15px 15px 4px;
  width:min(308px,29vw); border-left:3px solid #73edd7;
  padding:10px 13px 12px; background:linear-gradient(110deg,#091821f7,#11222eea);
  color:#f5fafc; line-height:1.4; font-size:14px; word-break:keep-all;
  box-shadow:0 5px 22px #09192130;
}
#hud #region:not([hidden]) ~ #surveyJob {top:calc(var(--edge) + 118px)}
#surveyJob header,#surveyJob div {display:flex; align-items:center; justify-content:space-between; gap:6px}
#surveyJob header {font-size:12px; color:#91f1e2; font-weight:700}
#surveyJob b {font-size:16px}
#surveyJob div {margin:4px 0}
#surveyJob em {color:#ffd399; font-weight:bold; font-style:normal; white-space:nowrap}
#surveyJob p {margin:0; color:#dfebf2; font-weight:500}
#surveyJob section {height:5px; border-radius:4px; background:#c9e9f539; position:relative; margin:9px 0 1px}
#surveyJob i,#surveyJob u {display:block; height:100%; background:#78edce; border-radius:5px}
#surveyJob u {background:#33cbb9}
#surveyJob section.wind {height:10px; background:repeating-linear-gradient(90deg,#d7faff42 0 1px,#b4d8e322 1px 5%)}
#surveyJob .wind i {position:absolute; top:-3px; height:16px; background:#fff9da; box-shadow:0 0 7px #ffbb77}
#surveyPoint {
  position:absolute; border:2px solid #98ffe6; background:#06152066; width:14px; height:14px;
  transform:translate(-50%,-50%) rotate(45deg); border-radius:2px; box-shadow:0 0 0 2px #071e25a8;
}
@media(max-width:1000px),(max-height:660px){
  #surveyJob {font-size:12px; padding:6px 8px}
  #surveyJob b {font-size:13px}
  #surveyJob div {flex-wrap:wrap; gap:2px}
  #hud #region:not([hidden]) ~ #surveyJob {top:calc(var(--edge) + 92px)}
}
`;

// Only these steps consume the survey key. Travelling to a site still
// needs the ordinary rover, dive, scan or map button.
const surveyActions = new Map([
  ['Space 점프 중 L', '점프 중 조사'],
  ['밝은 구간에 L', '밝은 구간에서 조사'],
  ['L 음파 탐지', '조사로 음파 탐지'],
  ['L 시작', '조사로 시작'],
  ['L 저장', '조사로 저장'],
  ['L 길게 측정', '조사 길게 눌러 측정'],
  ['L 길게 수신', '조사 길게 눌러 수신'],
  ['L 길게', '조사 길게 누르기']
]);

export class FieldDisplay {
  constructor() {
    const panel=this.panel=document.createElement('aside');
    panel.id='surveyJob';
    panel.innerHTML='<style>'+style+'</style><header><span></span><strong></strong></header>'+
      '<div><b></b><em></em></div><p></p><section><u></u><i></i></section>';
    const marker=this.marker=document.createElement('div');
    marker.id='surveyPoint';
    this.part={};
    for(const tag of ['span','strong','b','em','p','section','i','u']) this.part[tag]=panel.querySelector(tag);
    this.projected=new Vector3();
    this.hide();
    G.ui.hudEl.append(panel,marker);
  }
  hide() {
    if(!this.panel.hidden) this.panel.hidden=true;
    if(!this.marker.hidden) this.marker.hidden=true;
  }
  show(info) {
    if(this.panel.hidden) this.panel.hidden=false;
    const set=(tag,text)=>{
      if(this.part[tag].textContent!==text) this.part[tag].textContent=text;
    };
    set('span','LUMI  /  '+info.site);
    set('strong',info.progress);
    set('b',info.title);
    const action=surveyActions.get(info.detail);
    // Keep the button in place during the wind timing retry.
    this.panel.surveyKey=!!action || info.window!=null;
    let detail=G.input?.touchMode && action || info.detail;
    if(G.input?.touchMode && G.player?.swimming && info.detail==='L 길게 측정')
      detail='잠수 + 조사 길게';
    if(G.input?.touchMode && !action) switch(detail) {
      case 'R 하차': detail='하차'; break;
      case 'R 로버 탑승':
        detail=G.player.boarding?'보드에서 하차':G.expedition.nearby?'로버 탑승':'로버에 접근';
        break;
      case '좌클릭 길게': detail=G.inv.selected()==='drill'?'채광 길게 누르기':'드릴 선택 후 채광 길게'; break;
      case 'Space 제동': detail='제동 길게 누르기'; break;
      case 'Y 기록 재개': detail='더보기 → 경로 기록 시작'; break;
    }
    set('em',detail);
    set('p',info.hint);
    const {section,u,i}=this.part;
    const wind=info.window!=null;
    section.hidden=!wind && info.meter<=0;
    section.classList.toggle('wind',wind);
    u.style.width=wind?'29%':'0';
    u.style.marginLeft=wind?(info.window-.145)*100+'%':'0';
    i.style.width=wind?'4px':info.meter*100+'%';
    i.style.left=wind?info.meter*100+'%':'0';
    if(!info.point) { this.marker.hidden=true; return; }
    const cam=G.camera, p=cam.position;
    const x=near(info.point.x,p.x), z=near(info.point.z,p.z);
    const range=(x-p.x)**2+(z-p.z)**2;
    const pos=this.projected.set(x,info.y+1.6-range*CURVE,z).project(cam);
    this.marker.hidden=range<1 || pos.z>1 || pos.z< -1 || Math.abs(pos.x)>.98 || Math.abs(pos.y)>.96;
    if(this.marker.hidden) return;
    this.marker.style.left=(1+pos.x)*50+'%';
    this.marker.style.top=(1-pos.y)*50+'%';
  }
}
