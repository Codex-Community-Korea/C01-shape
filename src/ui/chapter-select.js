import './chapter-select.css';

const previews = {
  ch1: ['지형 채굴', '드릴로 지하 얼음을 캐고, 붉은 흙으로 벽돌을 만들어 첫 거주지를 세우세요.'],
  ch2: ['기지 설계', '로버로 광맥을 찾고 태양광 패널과 산소 발생기를 놓아 기지에 전력을 공급하세요.'],
  ch3: ['환경 복원', '포탑으로 생명체의 습격을 막고 온실과 파종기로 황무지를 숲으로 바꾸세요.'],
  ch4: ['도시 건설', '이주민을 위한 주거 돔과 착륙장을 배치하세요. 물에서는 R로 보드를 탈 수 있어요.'],
  ch5: ['우주 발사', '드릴 Mk III로 티타늄을 캐고 발사대를 지으세요. 기체를 수리한 뒤 지구로 돌아갑니다.'],
};

// Reuse the playable city checkpoint, including its no-save and exit flow.
// Start in the regular edition even if the picker was opened from the F2 lab.
function enterWorkshop() {
  const url = new URL(location.href);
  url.search = new URLSearchParams({test:'upgrade', terra:'5', resources:'1', ship:'0'});
  url.hash = '';
  location.replace(url);
}

export function chapterPicker(chapters, photos, launch, classic) {
  const body = document.createElement('div');
  body.className = 'chapterPicker';
  body.innerHTML = `
    <div class="chapterCampaign"><div><strong>불시착부터 지구 귀환까지</strong>
      <p>정착 캠페인은 진행 상황을 자동으로 저장합니다.</p></div></div>
    <div class="chapterLead"><strong>챕터 바로 시작</strong><span>체험 중에는 저장하지 않습니다</span></div>
    <div id="chsel"></div>
    <button type="button" class="chapterWorkshop">
      <span class="workshopArt"><img src="${photos[1].img}" alt=""></span>
      <span class="workshopCopy"><strong>자유 건설</strong><em>자원 무제한</em>
        <span>직접 언덕을 깎고, 유리와 벽돌을 쌓아 나만의 기지를 만들어 보세요.</span>
        <small>1 드릴　·　3–7 블록　·　B 건설　·　R 건물 회전</small></span>
      <b>건설 체험 시작 →</b>
    </button>
    <p class="fieldGuide">탐사 중에는 로버 옆에서 R로 탑승하고, 야생동물을 관찰한 뒤 온순한 동물과 P로 동행할 수 있습니다.</p>`;
  body.querySelector('.chapterCampaign').append(classic);
  const grid=body.querySelector('#chsel');
  for (const [index,chapter] of chapters.entries()) {
    const photo=photos.find(s=>s.ch===index+1);
    const [activity,goal]=previews[chapter.key];
    const button=document.createElement('button');
    button.type='button';
    button.className='tbtn';
    button.innerHTML=`<img alt="" src="${photo.img}">
      <span class="chapterNumber">CHAPTER 0${index+1}</span>
      <span class="chapterCopy"><strong>${chapter.name}</strong><em>${activity}</em><small>${goal}</small></span>`;
    button.onclick=()=>launch(index);
    grid.append(button);
  }
  body.querySelector('.chapterWorkshop').onclick=enterWorkshop;
  return body;
}
