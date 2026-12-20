import './chapter-select.css';

const previews = {
  ch1: ['journey/landing.jpg','붉은 황무지', '추락선 곁에서 쉼표(,)로 농사를 시작하세요. F로 감자를 심고 물을 주세요.'],
  ch2: ['journey/outpost.jpg','첫 전력망', '로버로 광맥을 찾고, 거주지에 태양광 패널과 산소 발생기를 연결하세요.'],
  ch3: ['journey/industry.jpg','대기와 물', '습격을 막고 대기를 되살리세요. 얼음 혜성으로 바다를 채우고 숲을 키우세요.'],
  ch4: ['journey/garden.jpg','녹색 정착지', '온실이 자동으로 감자와 토마토를 키웁니다. 통신 안테나를 세워 이주민을 맞이하세요.'],
  ch5: ['journey/spaceport.jpg','지구로 귀환', '도시 곁에 발사대를 짓고 우주선을 완성하세요. 마지막 공세를 뚫고 이륙하세요.'],
  blue_mars: ['journey/blue-mars.jpg','테라포밍 100%', 'Enter로 기후 코어를 가동하세요. 마침표(.)로 도로를 깔고 R로 수상 보드를 타세요.'],
};

export function chapterPicker(chapters, launch, classic) {
  const body = document.createElement('div');
  body.className = 'chapterPicker';
  body.innerHTML = `
    <div class="chapterCampaign"><div><strong>불시착부터 지구 귀환까지</strong>
      <p>정착 캠페인은 진행 상황을 자동으로 저장합니다.</p></div></div>
    <div class="chapterLead"><strong>챕터 바로 시작</strong><span>체험 중에는 저장하지 않습니다</span></div>
    <div id="chsel"></div>
    <p class="fieldGuide">B 건설　·　쉼표(,) 농사와 공급망　·　/ 작물 선택　·　F 심기, 물 주기, 수확　·　Shift+F 재배대 회수　·　0 화면 표시 전환　·　Shift+0 전경 보기</p>`;
  body.querySelector('.chapterCampaign').append(classic);
  const grid=body.querySelector('#chsel');
  for (const [index,chapter] of chapters.entries()) {
    const [photo,activity,goal]=previews[chapter.key];
    const button=document.createElement('button');
    button.type='button';
    button.className='tbtn';
    button.innerHTML=`<img alt="">
      <span class="chapterNumber">CHAPTER 0${index+1}</span>
      <span class="chapterCopy"><strong>${chapter.name}</strong><em>${activity}</em><small>${goal}</small></span>`;
    button.querySelector('img').src=photo;
    button.onclick=()=>launch(index);
    grid.append(button);
  }
  return body;
}
