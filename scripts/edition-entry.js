// Boot exactly one game, just as the separate offline builds do. A page
// navigation disposes the previous WebGL context, event listeners and audio.
const shapeEdition = globalThis.shapeEdition = Object.freeze({
  lab: new URLSearchParams(location.search).get('lab') === '1',
  switchMode() {
    const url = new URL(location.href);
    const width = url.searchParams.get('planet');
    url.hash = url.search = '';
    if (['192','288','384','768','1536'].includes(width)) url.searchParams.set('planet', width);
    if (!shapeEdition.lab) url.searchParams.set('lab','1');
    location.replace(url.href);
  }
});
if (shapeEdition.lab) {
  document.getElementById('mainStyle').media = 'not all';
  document.getElementById('labStyle').media = 'all';
  const flag = document.createElement('meta');
  flag.name = 'starfall-offline-b';
  flag.content = '1';
  document.head.appendChild(flag);
  document.title = 'STARFALL · 시연 모드';
}
window.addEventListener('keydown', event => {
  if (event.code !== 'F2' || event.repeat || event.isComposing ||
      event.altKey || event.ctrlKey || event.metaKey) return;
  if (shapeEdition.lab) {
    if (!event.shiftKey) return;
  } else {
    if (event.shiftKey || globalThis.G?.mode !== 'title' || globalThis.G.menu ||
        globalThis.G.testDeck?.paused || !document.querySelector('#title .editionLink')) return;
  }
  event.preventDefault();
  event.stopImmediatePropagation();
  shapeEdition.switchMode();
}, true);
