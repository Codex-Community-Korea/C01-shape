import { G, flag, has } from '../core/state.js';
import { guide, observed } from './wildlife-notes.js';

const companions = new Set(['red', 'whisker', 'frost', 'tide']);
const prefix = 'wildlife_companion_';

export function friendly(key) {
  return companions.has(key);
}

function eligible(site) {
  return typeof site?.uid === 'string' && site.uid.length > 0 &&
    friendly(site.key) && observed(site.key);
}

// Save.applyGame replaces G.flags after scene setup. Resolve the exact animal
// against the active world's sites, never a second animal of the same species.
export function companion(sites) {
  return sites.find(site => eligible(site) && has(prefix + site.uid)) ?? null;
}

export function adopt(site) {
  if (!eligible(site) || has(prefix + site.uid)) return false;
  let replacing = false;
  for (const entry of G.flags) {
    if (typeof entry === 'string' && entry.startsWith(prefix)) {
      G.flags.delete(entry);
      replacing = true;
    }
  }
  flag(prefix + site.uid);
  const action = replacing ? '동행 교체' : '동행 시작';
  G.ui.toast(`${action} · ${guide[site.key].name}`, 'ok');
  return true;
}

export function dismiss(site) {
  if (!site?.uid || !friendly(site.key) || !G.flags.delete(prefix + site.uid)) return false;
  G.ui.toast(`동행 종료 · ${guide[site.key].name}`, 'info');
  return true;
}
