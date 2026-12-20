import { G } from './core/state.js';
// Keep the comparison controls and circular reticle in explicit review sessions.
const preset=typeof location!=='undefined' && new URLSearchParams(location.search).get('study');
const comparing=preset==='A'||preset==='B';
let enabled=preset!=='A';
export const reviewSight=()=>comparing && enabled;
export const studyOn = () => enabled;

if (comparing && typeof window !== 'undefined') {
  let hide;
  window.addEventListener('keydown', event => {
    if (G.testMode || event.code !== 'F8' || event.ctrlKey || event.altKey || event.metaKey || event.repeat) return;
    event.preventDefault();
    enabled = !enabled;
    const label = document.getElementById('study-mode') || document.createElement('output');
    label.id = 'study-mode';
    label.style.cssText = 'position:fixed;top:8%;left:50%;transform:translateX(-50%);padding:5px 14px;color:white;background:#111e;pointer-events:none;z-index:99999;font:700 15px system-ui';
    label.textContent = enabled ? 'B · 비교판' : 'A · 기준판';
    if (!label.isConnected) document.body.append(label);
    clearTimeout(hide);
    hide = setTimeout(() => label.remove(), 850);
  }, true);
}
