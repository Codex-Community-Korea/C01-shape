// Retain a single detached shell so regenerating a campaign can reuse it.
const screen = document.getElementById('loading');
const bar = screen.querySelector('[role="progressbar"]');
const fill = screen.querySelector('#loadbar');
const number = screen.querySelector('#loadpercent');
const tip = screen.querySelector('#loadtip');
const retry = screen.querySelector('#loadretry');
let epoch = 0, last = 0, failed = false, waiting = true;
retry.onclick = () => location.reload();

function begin(label) {
  epoch++;
  last = -1;
  failed = false;
  waiting = true;
  screen.classList.remove('departing','failed');
  retry.hidden = true;
  if (!screen.isConnected) document.body.appendChild(screen);
  progress(0,label);
}
function progress(fraction,label) {
  if (failed) return;
  if (label && tip.textContent !== label) tip.textContent = label;
  const n = Math.max(last, Math.min(100, Math.round(fraction * 100)));
  if (last === n) return;
  last = n;
  fill.style.transform = 'scaleX(' + n / 100 + ')';
  bar.setAttribute('aria-valuenow', String(n));
  number.textContent = n + '%';
}
function finish() {
  // The render loop signals completion once per load, after a successful draw.
  if (!waiting) return;
  waiting = false;
  progress(1,'준비 완료');
  const id = ++epoch;
  screen.classList.add('departing');
  setTimeout(() => { if (id === epoch) screen.remove(); }, 270);
}
function fail(error) {
  console.error(error);
  epoch++;
  failed = true;
  waiting = false;
  document.body.classList.remove('testFilm');
  if (!screen.isConnected) document.body.appendChild(screen);
  screen.classList.remove('departing');
  screen.classList.add('failed');
  tip.textContent = /webgl|context/i.test(error?.message)
    ? '그래픽을 시작할 수 없습니다. 브라우저의 그래픽 가속 설정을 확인하세요.'
    : '게임을 불러오지 못했습니다. 파일을 다시 열어 주세요.';
  retry.hidden = false;
  retry.focus();
}
export const loading = { begin, progress, finish, fail, get waiting() { return waiting; } };
