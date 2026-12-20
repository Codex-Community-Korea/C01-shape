import { axis, pilot, crossGate, initPilot } from './flight.mjs';

// Five guided controls, then an unscored run on the entry route. The real
// flight is reset on departure, including its shield, fuel and flight clock.
const drills = [
  ['W','가속','W를 누르고 속도를 25 m/s까지 올리세요. 키를 놓으면 속도를 유지합니다.',
    g=>g.thrust>0?g.speed/25:0],
  ['S','제동','W를 놓고 S를 길게 눌러 정지하세요. 충돌 직전에는 속도를 줄이면 피해가 작아집니다.',
    (g,l)=>g.brake ? (l.speed-g.speed)/Math.max(.1,l.speed-1) : 0],
  ['D','오른쪽 선회','D를 눌러 오른쪽으로 10° 도세요. 손을 떼면 선회가 멈춥니다.',
    (g,l)=>l.heading(g)/10],
  ['A','왼쪽 선회','D를 놓고 A를 눌러 정면으로 돌아오세요. 이동 중에는 비행 방향도 함께 바뀝니다.',
    (g,l)=>(l.turn-l.heading(g))/Math.max(1,l.turn-2)],
  ['Shift','부스트','넓은 구간에서 Shift를 길게 누르세요. 부스트 연료는 키를 놓으면 다시 찹니다.',
    (g,l)=>{ l.burn=g.boost?l.burn+1:0; return l.burn/30; }]
];

// These are flight-time windows, not new prerequisites for departure.
const practiceSeconds=60;
const legs=[
  ['W','항로 따라가기','파란 선을 따라 게이트 두 개를 통과하세요. 기수가 빗나가면 G를 누르세요.',2,'통과','개'],
  ['S','커브 진입','S로 속도를 30 m/s만큼 줄이세요. 굽은 구간을 지나면 W로 다시 가속하세요.',30,'감속',' m/s'],
  ['A / D','선회 후 통과','다음 게이트 쪽으로 기수를 돌리고 W로 통과하세요. G로 방향을 맞춰도 됩니다.',1,'통과','개'],
  ['Shift','직선 가속','기수가 항로를 향할 때 부스트를 1초간 쓰세요. 연료가 부족하면 Shift를 놓으세요.',1,'부스트','초']
];
const legSeconds=practiceSeconds/legs.length;

export class Lesson {
  constructor(g,panel,onLaunch) {
    this.panel=panel;
    this.guided=g.mods?.lesson===true;
    this.index=0;
    this.right=axis(g,1,0,0);
    this.origin=axis(g,0,0,-1);
    this.burn=0;
    this.launch=onLaunch;
    g.v.set(0,0,0); g.speed=0;
    this.show();
  }
  heading(g){
    const nose=axis(g,0,0,-1);
    return Math.atan2(nose.dot(this.right),nose.dot(this.origin))*180/Math.PI;
  }
  get complete(){return this.index===drills.length;}
  show(){
    const current=drills[this.index];
    const [key,title,tip]=current||['W','자유 연습','W를 누른 채 A와 D로 피하세요. 손을 떼면 항로 방향으로 돌아옵니다. R로 다시 연습하고 Enter로 출격합니다.'];
    const box=this.panel;
    box.toggleAttribute('data-free',!current);
    const steps=drills.map((_,i)=>`<span class="${i<this.index?'done':i===this.index?'current':''}"></span>`).join('');
    const count=current?`모의 조종 ${this.index+1} / ${drills.length}`:'조종 연습 완료';
    box.innerHTML=`<div class="step"><span class="status">${count}</span><div class="pips" aria-hidden="true">${steps}</div>
      <button type="button" aria-label="${current?'연습 건너뛰기':'화성 진입'}">${current?'건너뛰기':'화성 진입 →'}</button></div>
      <div aria-live="polite"><h3><kbd>${key}</kbd><span>${title}</span></h3><p>${tip}</p></div>
      <div class="reading"><div class="meter"><i></i></div><output aria-live="off"></output></div>`;
    this.cap=box.querySelector('kbd');
    this.key=key;
    this.percent=-1;
    this.fill=box.querySelector('i');
    this.out=box.querySelector('output');
    box.querySelector('button').onclick=this.launch;
    if(this.guided&&this.complete){
      this.step=box.querySelector('.status');
      this.headingEl=box.querySelector('h3 span');
      this.tip=box.querySelector('p');
      box.querySelector('button').textContent='Enter 출격 →';
    }
  }
  setHeading(key,title){
    this.key=key;
    this.cap.textContent=key;
    this.cap.classList.toggle('down',false);
    this.headingEl.textContent=title;
  }
  restart(g){
    this.resetRoute(g);
    this.fill.style.width='0%';
    if(this.guided){
      this.elapsed=0;
      this.leg=-1;
      this.achieved=0;
      this.step.textContent='조종 연습 완료 · 선택 훈련';
      this.setHeading('W','60초 연습 비행');
      this.tip.textContent='W를 눌러 실제 항로에서 네 가지 목표에 도전하세요. 충돌 피해는 없고, 60초 뒤에도 계속 날 수 있습니다.';
      this.out.textContent='W 연습 시작';
    }else this.out.textContent='W로 전진 · Enter로 출격';
  }
  resetRoute(g){
    this.moving=false;
    g.p.set(0,0,0);g.v.set(0,0,0);
    Object.assign(g,{pass:0,bonus:0,next:0,time:0,speed:0,steer:0,bank:0,fuel:1,sling:0,flash:0});
    initPilot(g);
  }
  coach(g,dt,passed,previousSpeed){
    const index=Math.floor((this.elapsed+1e-9)/legSeconds);
    const [key,title,tip,goal,label,unit]=legs[index];
    if(this.leg!==index){
      this.leg=index;
      this.amount=0;
      this.steered=false;
      this.setHeading(key,title);
      this.tip.textContent=tip;
    }
    const before=this.amount;
    if(index===0&&passed)this.amount++;
    if(index===1&&g.brake)this.amount+=Math.max(0,previousSpeed-g.speed);
    if(index===2){
      // Course assist also turns the ship. Credit only a commanded turn or G.
      const steer=g.turnKey-(g.joystick?.x||0);
      if(g.align||Math.sign(steer)*g.rates.y>.18)this.steered=true;
      if(this.steered&&passed)this.amount++;
    }
    if(index===3&&g.boost)this.amount+=dt;
    if(this.amount>=goal-1e-9)this.amount=goal;
    const hit=before<goal&&this.amount>=goal;
    if(hit)this.achieved++;
    this.elapsed+=dt;
    const remaining=Math.ceil(practiceSeconds-this.elapsed-1e-9);
    if(remaining<=0){
      this.elapsed=practiceSeconds;
      this.step.textContent=`60초 완료 · 목표 ${this.achieved} / ${legs.length} 달성`;
      this.setHeading('W','자유 비행');
      this.tip.textContent='시간 제한 없이 계속 비행하세요. R로 60초 연습을 다시 시작할 수 있습니다.';
      this.fill.style.width='100%';
      return true;
    }
    const step=`${index+1} / ${legs.length} · ${remaining}초 남음 · R 재시작`;
    if(this.step.textContent!==step)this.step.textContent=step;
    const amount=index===3?(Math.floor(this.amount*10)/10).toFixed(1):Math.floor(this.amount);
    const text=this.amount>=goal?'목표 달성 · '+Math.round(g.speed)+' m/s':
      index===2&&!this.steered?'A/D 선회 · G 정렬':label+' '+amount+' / '+goal+unit;
    if(this.out.textContent!==text)this.out.textContent=text;
    const percent=Math.floor(100*this.elapsed/practiceSeconds);
    if(this.percent!==percent)this.fill.style.width=percent+'%';
    this.percent=percent;
    return hit;
  }
  rehearse(g,stats,input,dt){
    if(!this.moving&&!input.has('KeyW'))return;
    this.moving=true;
    const prev=g.p.clone(),previousSpeed=g.speed;
    pilot(g,stats,input,dt);
    const gate=g.gates[g.next];
    let passed=false;
    if(g.p.z<=gate.position.z){
      passed=crossGate(g,prev);
      if(!passed)g.next++;
      if(!this.guided)this.fill.style.width=100*g.next/g.gates.length+'%';
    }
    const signal=this.guided&&this.elapsed<practiceSeconds&&this.coach(g,dt,passed,previousSpeed);
    // A pilot can miss a turn, try it again or stay here indefinitely.
    // Never run out of waypoints or leak the training score into a save.
    const end=g.next===g.gates.length;
    if(end||g.p.distanceToSquared(g.gates[g.next].position)>650*650){
      const n=g.pass;
      // An automatic return preserves the practice clock. Only R resets it.
      this.resetRoute(g);
      if(!this.guided)this.fill.style.width='0%';
      this.out.textContent=end?(this.guided?'한 바퀴 완료 · W로 전진':'한 바퀴 완료 · '+n+'개 통과'):'항로 복귀 · W로 전진';
      return signal;
    }
    if(this.guided&&this.elapsed<practiceSeconds)return signal;
    const display='통과 '+g.pass+' / '+g.gates.length+'　·　'+Math.round(g.speed)+' m/s';
    if(this.out.textContent!==display)this.out.textContent=display;
    return signal;
  }
  update(g,stats,input,dt){
    const down=this.key==='Shift' ? input.has('ShiftLeft')||input.has('ShiftRight') :
      this.key==='A / D' ? input.has('KeyA')||input.has('KeyD') : input.has('Key'+this.key);
    this.cap.classList.toggle('down',down);
    if(!this.guided)return this.advance(g,stats,input,dt);
    // pilot() also runs the live shield timer. Training must leave it intact.
    const protection=g.protection;
    const signal=this.advance(g,stats,input,dt);
    g.protection=protection;
    return signal;
  }
  advance(g,stats,input,dt){
    if(this.complete)return this.rehearse(g,stats,input,dt);
    // Let the pilot see the ship move. In the two stationary steering
    // drills, hold at the target while the instructions change so that
    // reading the next prompt never sends the ship into a full revolution.
    const [key,,,progress]=drills[this.index];
    const steering=this.index===2||this.index===3;
    const guided={
      has:code=>input.has(code) && (key==='Shift'
        ? code==='ShiftLeft'||code==='ShiftRight' : code==='Key'+key)
    };
    g.joystick=null;
    if(steering){g.v.set(0,0,0);g.speed=0;}
    pilot(g,stats,guided,dt);
    const amount=progress(g,this);
    const percent=Math.round(Math.min(100,Math.max(0,amount*100)));
    if(this.percent!==percent)this.fill.style.width=percent+'%';
    this.percent=percent;
    const readout=this.index===2||this.index===3
      ? '기수 편차 '+Math.round(this.heading(g))+'° / '+(this.index===2?'10°':'0°')
      : this.index===4?'연료　'+Math.round(g.fuel*100)+'%':Math.round(g.speed)+' m/s';
    if(this.out.textContent!==readout)this.out.textContent=readout;
    if(amount<1)return;
    this.speed=g.speed;
    this.turn=this.heading(g);
    if(steering)g.rates.y=0;
    this.index++;
    this.show();
    if(this.complete)this.restart(g);
    return true;
  }
}
