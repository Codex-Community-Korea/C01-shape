import './chapter-select.css';

// The numbers are presentation stops, independent of campaign quest indices.
const previews = [
  ['journey/landing.jpg','화성 불시착','궤도 비행','W로 가속하고 잔해를 피하세요. 충돌 후 화성에 불시착합니다.'],
  ['journey/garden.jpg','정착지 건설','주거 돔','표시된 부지에 주거 돔을 지으세요. 두 동을 완성하고 이주민을 맞을 준비를 하세요.'],
  ['journey/blue-mars.jpg','지구 귀환','푸른 화성','K 또는 일시정지 메뉴의 지구 귀환으로 발사대를 여세요. 탑승 및 발사를 누르면 출발합니다.'],
];

export function chapterPicker(launch, classic) {
  const body = document.createElement('div');
  body.className = 'chapterPicker';
  body.innerHTML = `
    <div class="chapterCampaign"><div><strong>불시착부터 지구 귀환까지</strong>
      <p>정착 캠페인은 진행 상황을 자동으로 저장합니다.</p></div></div>
    <div class="chapterLead"><strong>시연 챕터 3개</strong><span>시연 중에는 저장하지 않습니다</span></div>
    <div id="chsel"></div>
    <p class="fieldGuide">B 건설　·　쉼표(,) 농사와 공급망　·　/ 작물 선택　·　F 심기, 물 주기, 수확　·　Shift+F 재배대 회수　·　0 화면 표시 전환　·　Shift+0 전경 보기</p>`;
  body.querySelector('.chapterCampaign').append(classic);
  const grid=body.querySelector('#chsel');
  for (const [index,preview] of previews.entries()) {
    const [photo,name,activity,goal]=preview;
    const button=document.createElement('button');
    button.type='button';
    button.className='tbtn';
    button.innerHTML=`<img alt="">
      <span class="chapterNumber">CHAPTER 0${index+1}</span>
      <span class="chapterCopy"><strong>${name}</strong><em>${activity}</em><small>${goal}</small></span>`;
    button.querySelector('img').src=photo;
    button.onclick=()=>launch(index+1);
    grid.append(button);
  }
  return body;
}
