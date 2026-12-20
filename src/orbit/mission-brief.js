import css from './mission-brief.css?inline'

// The orbit UI lives in a shadow root. Keep the briefing styles with its
// markup so that replacing the prompt for pause or training removes them.
export function missionBrief(g, name, trained) {
  if (g.mission !== 'survey' || g.state !== 'ready') return ''
  const ship = name.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  return `<style>${css}</style>
    <section class="missionBrief" aria-labelledby="briefTitle">
      <span class="briefChannel">지구 관제
        <svg aria-hidden="true" width="84" height="22" viewBox="0 0 84 22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round">
          <path pathLength="1" d="M0 11H11L14 8L17 14L20 4L23 19L26 2L29 15L32 8L35 11H41L44 9L47 14L50 5L53 17L56 8L59 11H81"/>
          <path d="M76 6L81 11L76 16"/>
        </svg>
        <b>${ship}</b>
      </span>
      <h2 id="briefTitle">화성 관측 위성 신호 두절</h2>
      <p>우리 최고의 파일럿에게 맡기죠.<br>마지막 교신 기록을 찾아 원인을 밝혀 주세요.</p>
      <div class="briefActions">
        <button id="launchNow" type="button" aria-keyshortcuts="Enter">임무 수락<kbd aria-hidden="true">Enter</kbd></button>
        <button id="practice" type="button">${trained ? '모의 조종 다시 하기' : '모의 조종'}</button>
      </div>
    </section>`
}
