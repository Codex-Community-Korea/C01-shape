import {button,dialog,el} from './ui.mjs'
import './manual.css'

// Each entry pairs the exact keyboard binding with its on-screen equivalent.
const pages=[
  ['도보 탐사','목표 방향을 확인하고 광물에서 2.8 m 안으로 다가가 멈추세요.',[
    ['이동 · 달리기','WASD / 방향키 · Shift','조이스틱 · 끝까지 밀기'],
    ['시점 회전','마우스 드래그','빈 곳을 드래그'],
    ['점프 · 추진팩','Space · 길게 누르기','점프 · 길게 누르기'],
    ['목표 방향 보기','Q','목표'],
    ['광물 채취','광물 위에서 좌클릭 유지','채취'],
    ['지상 탐사 빠른 채취','E'],
    ['사격 연습 · 무기 변경','Shift + Y','사격 연습 · 무기 이름 터치'],
    ['표적 사격 · 드릴 복귀','좌클릭 · 1','표적 터치 · 드릴 복귀'],
    ['기체 수리 · 부품 장착','발판에서 F','발판에서 수리 · 장착'],
    ['기체 승하선','발판에서 F','탑승 · 하선'],
    ['루미 · 제작과 가방','V · I','루미 · 가방'],
    ['산소 · 응급 키트 · 물','2 또는 O · 3 또는 H · 4','단축바에서 선택'],
    ['범위 채굴 전환','부품 2회 장착 후 C','부품 2회 장착 후 드릴'],
    ['기체 정비 · 기지 건설','J · B','루미 → 기체 정비 · 기지 건설'],
    ['생물 관찰 · 인사','L','관찰 · 인사'],
    ['주민 동행 · 기지 복귀','주민 5 m 안에서 G · P','주민 곁에서 동행 · 기지 복귀'],
    ['정착 작전 목표','5','현재 목표 누르기'],
    ['낮과 밤 전환','T','오른쪽 위 시계 터치'],
    ['귀환 준비','수리 후 발판에서 Enter','수리 후 발판에서 귀환'],
    ['일시정지 · 저장','Esc → 진행 저장','일시정지 → 진행 저장']
  ]],
  ['지도와 로버','로버로 파란 원에 접근해 정차한 뒤 시료를 채취하세요. 착륙지에서 반납하면 광물을 받습니다.',[
    ['지도 · 경로 기록','N · Y','지도 · 경로 기록'],
    ['탐사 핀 지정','지도에서 클릭','지도에서 지점 터치'],
    ['로버 탑승 · 하차','R','로버 · 하차'],
    ['전진 · 후진 · 조향','W · S · A D','조이스틱'],
    ['제동','Space','제동'],
    ['시추 · 시료 반납','정차 후 E','정차 후 시추 · 반납'],
    ['외곽 원정 선택','지도에서 1 · 2 · 3','지도에서 원정 선택'],
    ['원정 수행','현장 안내에 맞춰 Q','원정'],
    ['현장 조사','안내에 맞춰 K','현장 안내가 뜨면 조사'],
    ['보급소 설치 · 회수','정차 후 U','정차 후 보급소'],
    ['산소 중계기 설치 · 회수','도보로 X','도보로 지도 → 중계기 설치·회수'],
    ['로버 가까이 회수','도보로 Z','도보로 지도 → 로버 가까이 회수'],
    ['착륙지로 복귀','N → 착륙지로 복귀','지도 → 착륙지로 복귀']
  ]],
  ['조사 비행','가속하면서 정렬을 유지해 위성 신호를 모으세요. 직접 선회하면 자동 정렬이 풀립니다.',[
    ['가속 · 신호 정렬','W + G 유지','가속 + 정렬 길게'],
    ['선회 · 제동','A D · S','◁ ▷ · 제동'],
    ['기수 조절','↑ ↓ · 마우스 드래그','화면 위아래로 드래그'],
    ['부스트','Shift','부스트'],
    ['조종석 · 외부 시점','C','조종석 · 외부 시점'],
    ['추적 거리 · 계기 간소화','V · H'],
    ['수직 추력 · 좌우 롤','U Z · Q E'],
    ['역추진 · 정밀 조종','X · T'],
    ['180° 회전 · 조종 보조','F · M'],
    ['조사 비행 · 강하 건너뛰기','Space','건너뛰기']
  ]],
  ['KITE 01','본편 귀환 비행입니다. 선체나 엔진이 손상되면 수리 키트로 응급 수리하세요.',[
    ['가속 · 게이트 정렬','W + G 유지','가속 + 정렬 길게'],
    ['선회 · 감속','A D · S','◁ ▷ · 감속'],
    ['부스트','Shift · 놓으면 충전','부스트 · 놓으면 충전'],
    ['좌우 롤 · 무기 발사','Q E · K','↶ ↷ · 발사'],
    ['응급 수리','B 1.5초 유지','수리 키트 1.5초 누르기'],
    ['조종석 · 외부 시점','C','상단 시점 버튼'],
    ['추적 거리','V','추적 · 중거리 · 원거리'],
    ['관성 보정','M','보조 켬 · 끔'],
    ['상승 · 하강','Space · Z','상승 · 하강 길게 누르기'],
    ['역추진 · 정밀 조종','X · T','후진 · 정밀 길게 누르기'],
    ['기수 180° 반전 · 관성 유지','F','반전'],
    ['계기 간소화','H','계기'],
    ['도킹 연습','정비창 → 정거장 → 도킹 연습','정비창 → 정거장 → 도킹 연습'],
    ['도킹 정렬 · 정밀 접근','G · T + W','정렬 · 정밀 접근'],
    ['도킹 정지 · 재시작 · 종료','P · R · Esc','일시정지 · 재시작 · 정비창'],
    ['비행 중단','Backspace','일시정지 → 비행 중단'],
    ['재출격','결과 화면에서 R','결과 화면에서 다시 출격']
  ]],
  ['비행 연습','가속과 정렬을 함께 유지하면 목표를 따라갑니다. 급선회할 때는 부스트를 놓으세요.',[
    ['가속 · 자동 정렬','W · G','가속 + 정렬'],
    ['선회 · 제동','A D · S','◁ ▷ · 제동 또는 감속'],
    ['부스트','Shift','부스트'],
    ['교습 완료 후 60초 실습','W 다시 누르기','60초 실습 시작'],
    ['교습에서 자유비행으로','Space','교습 건너뛰기 · 자유비행'],
    ['항로 목록으로 복귀','M','일시정지 → 항로 목록'],
    ['기체 선택','1 – 6','격납고에서 기체 선택'],
    ['연습 항로 변경','← → · 항로 목록','항로 목록'],
    ['좌우 롤 · 미사일','Q E · K','↶ ↷ · 발사'],
    ['연습 · 데모 비행 중단','C','일시정지 → 비행 중단'],
    ['연습 되감기 · 기록 제외','Backspace','일시정지 → 직전 게이트로'],
    ['연습 재시작','R','일시정지 → 선택 구간 재시작'],
    ['결과 재도전','R','결과 화면에서 다시 연습'],
    ['자유비행 고도 조절','↑ ↓','상승 · 하강'],
    ['케플러 근접 추격','자유비행에서 J','자유비행 → 근접 추격'],
    ['케플러 단독 통과','자유비행에서 K','자유비행 → 단독 통과'],
    ['선도기 추격','자유비행에서 L','자유비행 → 선도기']
  ]],
  ['돌파전','적의 공격을 피하며 연사하세요. 에너지가 가득 차면 노바를 쓸 수 있습니다.',[
    ['이동','WASD / 방향키','조이스틱'],
    ['연사','Space 또는 좌클릭 유지','연사 길게 누르기'],
    ['유도탄','K','유도탄'],
    ['무기 변경','Q · E','무기'],
    ['대시','Shift','대시'],
    ['노바','X 또는 우클릭','노바'],
    ['재진입 연습','5 · 16초 안에 고리 4개 중 3개 통과','재진입 · 연속 대시로 과열되지 않게 주의'],
    ['일시정지 · 계속하기','P','정지 · 이어하기'],
    ['음향 전환','M','정지 → 음향 버튼'],
    ['돌파전 나가기','Esc','정지 → 복귀']
  ]]
]

export function manual(stage,riding=false,kite=false){
  const touch=document.body.classList.contains('touch')
  const current=kite?3:['approach','descent'].includes(stage)?2:['flight','liftoff','pursuit'].includes(stage)?4:riding?1:0
  const tabs=pages.map(([label],i)=>'<button type="button" data-page="'+i+'">'+label+'</button>').join('')
  dialog('FLIGHT MANUAL','조작법',
    '<div class="manual-tabs" role="group" aria-label="조작법 종류">'+tabs+'</div>'+
    '<div class="manual-list" tabindex="0" role="region" aria-label="조작 안내"></div>',
    button('close','돌아가기',touch?'':'Esc'),true)
  const panel=el('sheet').querySelector('.dialog')
  const list=panel.querySelector('.manual-list')
  const buttons=[...panel.querySelectorAll('[data-page]')]
  let page
  function select(i){
    page=i
    const [label,hint,rows]=pages[i]
    buttons.forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)))
    list.setAttribute('aria-label',label+' 조작법')
    list.innerHTML='<p>'+hint+'</p>'+rows.filter(row=>!touch||row[2]).map(([name,key,tap])=>
      '<div class="row"><span>'+name+'</span><strong>'+(touch?tap:key)+'</strong></div>').join('')
    list.scrollTop=0
  }
  buttons.forEach((b,i)=>b.addEventListener('click',()=>select(i)))
  panel.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.metaKey||e.altKey||!['ArrowLeft','ArrowRight'].includes(e.code))return
    e.preventDefault()
    const i=(page+(e.code==='ArrowLeft'?-1:1)+buttons.length)%buttons.length
    select(i)
    buttons[i].focus()
  })
  select(current)
  panel.querySelector('[data-act="close"]').focus({preventScroll:true})
}
