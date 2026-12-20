import { G, flag, has } from '../core/state.js';

// Observations belong to the species, even if it moves or has multiple habitats.
export const guide = {
  red: {
    name: '붉은판등', clue: '두 겹의 허물', feature: '등판',
    detail: '깨진 바깥 판 아래 두 줄의 무늬가 남아 있다.',
  },
  horn: {
    name: '주상뿔소', clue: '쪼개진 돌기둥', feature: '뿔',
    detail: '뿔 끝의 홈과 현무암의 갈라진 틈이 맞물린다.',
  },
  whisker: {
    name: '갈래수염', clue: '돌의 맥박', feature: '수염',
    detail: '수염 두 가닥이 돌 속의 울림을 번갈아 짚는다.',
  },
  sand: {
    name: '모래아귀', clue: '모래 거름망', feature: '턱판',
    detail: '턱판 사이로 고운 모래만 빠져나간다.',
  },
  frost: {
    name: '서리부리', clue: '바람의 방향', feature: '볏',
    detail: '얼음을 쪼던 부리가 멎자 푸른 볏이 바람을 따른다.',
  },
  coal: {
    name: '불턱', clue: '식지 않는 불씨', feature: '목주머니',
    detail: '식은 암석 위에서도 턱 아래 주머니가 빛난다.',
  },
  tide: {
    name: '물갈퀴고둥', clue: '물길의 흔적', feature: '물갈퀴',
    detail: '말라붙은 물길을 따라 물갈퀴가 물결처럼 펼쳐진다.',
  },
};

const species = Object.keys(guide);
const note = key => 'wildlife_observed_' + key;

export function observed(key) {
  return has(note(key));
}

export function record(key) {
  if (!Object.hasOwn(guide, key) || !flag(note(key))) return false;
  const { name, clue, detail } = guide[key];
  const count = species.filter(observed).length;
  G.ui.toast(`<b>${name} · ${clue}</b>　관찰 ${count}/${species.length}<br>${detail}`, 'ok');
  return true;
}
