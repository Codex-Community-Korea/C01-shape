// Applied after the steering, target and boost transforms. Retain the complete
// previous draw branch so an A/B switch needs no rebuild or state change.
const active = 'globalThis.__sfLab?.v?.instruments===true'
const importDraw = "import {drawInstruments} from '../dev/instruments.js'\n"

export default function instruments(file,code) {
  function at(anchor) {
    const index = code.indexOf(anchor)
    if (index<0 || index!==code.lastIndexOf(anchor))
      throw Error('[lab instruments] '+file+' expected one '+anchor)
    return index
  }
  function replace(from,to) {
    const i = at(from)
    code = code.slice(0,i)+to+code.slice(i+from.length)
  }
  function alternate(start,end,opening) {
    const i = at(start), j = at(end)
    if(j<i) throw Error('[lab instruments] '+file+' unexpected draw order')
    code = code.slice(0,i)+opening+' {\n'+code.slice(i,j)+' }\n'+code.slice(j)
  }
  if (file==='src/orbit/navigation.js') {
    code = "import {drawInstruments,noticePosition} from '../dev/instruments.js'\n"+code
    const nav = 'export function drawNav(g,c,cam,w,h,course,text){'
    // The mission HUD owns its layout. Only pass the live lab panel insets.
    replace('drawMissionHUD(g,c,cam,w,h)', 'drawMissionHUD(g,c,cam,w,h,globalThis.__sfLab?.safeArea)')
    replace(nav,nav+'\n if('+active+'&&globalThis.G?.filmMode)return')
    alternate(" label(course+'   /   '", ' if(g.minimal){drawRoute(g,c,cam,w,h);return}',
      ' const panel='+active+'?drawInstruments(g,c,w,h,touch,course,mode,typeof labBoostHint==="function"?labBoostHint(g,touch):"",WINDOW):null\n if(!panel)')
    replace('const y=small?54:99', 'const y=panel?panel.top+panel.head+20:small?54:99')
    replace("min(2,chase.tracked).toFixed(1)+' / 2.0초',edge,y,13,tone)", "min(2,chase.tracked).toFixed(1)+' / 2.0초',panel?panel.x+8:edge,y,13,tone)")
    replace('c.fillRect(edge,y+7,136,3)','c.fillRect(panel?panel.x+8:edge,y+7,136,3)')
    replace('c.fillRect(edge,y+7,136*min(1,chase.tracked/2),3)','c.fillRect(panel?panel.x+8:edge,y+7,136*min(1,chase.tracked/2),3)')
    replace(')conditions(g,c,cam,w,h,label,ink,touch)',')conditions(g,c,cam,w,h,label,ink,touch,panel)')
    replace('function conditions(g,c,cam,w,h,label,ink,touch){','function conditions(g,c,cam,w,h,label,ink,touch,panel){')
    replace('const k=g.route,s=w<740,x=s?18:35,y=g.free?', 'const k=g.route,s=panel?panel.small:w<740,x=panel?panel.x+8:s?18:35,y=panel?panel.top+panel.head+18:g.free?')
    replace('const width=s?142:188','const width=panel?panel.width-16:s?142:188')
    replace('const y=max(63,h*.128)','const [messageX,y]=noticePosition(panel,w,max(63,h*.128),296)')
    replace('c.fillRect(cx-148,y-20,296,29)','c.fillRect(messageX-148,y-20,296,29)')
    replace('ink(msg,cx,y,small?12:15','ink(msg,messageX,y,small?12:15')
    replace('const ay=t&&!g.free?max(59,h*.16):h*.32','const alertY=t&&!g.free?max(59,h*.16):h*.32')
    replace('const span=min(w-16,s?190:222)','const span=min(w-16,s?190:222)\n  const [alertX,ay]=noticePosition(panel,w,alertY,span)')
    replace('c.roundRect((w-span)*.5,ay-19','c.roundRect(alertX-span*.5,ay-19')
    replace('ink(alert,w/2,ay','ink(alert,alertX,ay')
    const strip='showControls(g,c,cx,bottom-(w<490?54:8),w)'
    replace(strip, 'panel?showControls(g,c,panel.keyX,panel.keyY,panel.keys):'+strip)
    // The story clock now lives beside the kit count. Keep the warnings and
    // off-course prompts below the shield readout active.
    const manualShield="ink('진입 방어막　·　응급 키트 '"
    if(code.includes(manualShield))replace(manualShield,'if(!panel)'+manualShield)
    replace("ink((low?'방어막 해제까지 '", "if(!panel){ink((low?'방어막 해제까지 '")
    replace('130*g.protection/g.shieldTime,4)','130*g.protection/g.shieldTime,4)}')
  }
  if (file==='src/orbit/main.js') {
    code = importDraw+code
    alternate("   text('SIM    /    '+nameOf(ix)", '  }\n  return\n }\n if(g.state===\'run\')drawNav',
      '   if('+active+'){\n    if(!globalThis.G?.filmMode&&!(g.shot&&g.minimal)){\n     const touch=matchMedia("(pointer:coarse)").matches\n     drawInstruments(g,ctx,W,H,touch,nameOf(ix),g.speed>.1?"비행":"정지",typeof labBoostHint==="function"?labBoostHint(g,touch):"")\n    }\n   } else')
  }
  if (file==='src/orbit/race-view.js') {
    code = "import {instrumentLayout} from '../dev/instruments.js'\n"+code
    const race = 'export function raceHUD(g,ctx,cam,text,w,h){'
    replace(race,race+'\n  if('+active+'&&globalThis.G?.filmMode)return;')
    const bottom='  const bottom=h-(touch ? 85 : w<490 ? 87 : 27);'
    replace(bottom,'  const panel='+active+'?instrumentLayout(w,h,touch):null;\n  const center=panel?panel.center:w/2;\n  const bottom=panel?(panel.stacked?panel.y-29:touch?panel.y+panel.lower-18:h-27):h-(touch ? 85 : w<490 ? 87 : 27);')
    replace('const span=w>=716?344:210;', 'const span=panel?panel.span:w>=716?344:210;')
    replace('ctx.roundRect((w-span)/2,bottom-', 'ctx.roundRect(center-span/2,bottom-')
    replace('text(label,w/2,bottom-(showKeys?23:0),w<490?12:14,', 'text(label,center,bottom-(showKeys?23:0),panel&&panel.span<330?11:w<490?12:14,')
    replace('showControls(g,ctx,w/2,bottom,w,false)', 'showControls(g,ctx,center,bottom,panel&&panel.span<330?Math.min(w,715):w,false)')
  }
  if (file==='src/orbit/lesson.js') {
    const reached="'목표 달성 · '+Math.round(g.speed)+' m/s'"
    replace(reached,'('+active+'?"목표 달성":'+reached+')')
    const extra="'　·　'+Math.round(g.speed)+' m/s'"
    replace(extra,'('+active+'?"":'+extra+')')
    const live="this.index===4?'연료　'+Math.round(g.fuel*100)+'%':Math.round(g.speed)+' m/s'"
    replace(live,active+'?"진행 "+percent+"%":'+live)
  }
  return code
}
