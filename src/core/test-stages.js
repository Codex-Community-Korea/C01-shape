// Planet sizing and the test menu must agree before any campaign is read.
// Keep these definitions independent of world constants and renderer state.
export function testSource(params) {
  // Old shared links enter the same isolated cockpit flight as test=low.
  const legacy = params.get('stage');
  return legacy === '1' || legacy === '2' ? 'low' : params.get('test');
}

export const checkpoints = [
  { id: 'egress', label: '불시착 현장', detail: '해치 개방 · 하선과 첫 채굴', time: 12.2 },
  { id: 'repair', label: '임시 기지', detail: '거주 시설 · 외판 수리와 재이륙' },
  { id: 'upgrade', label: '광물 가공 기지', detail: '자원 생산 · 응급 수리 후 기체 개조' },
  { id: 'escape', label: '발사 준비 기지', detail: '이착륙장 · 완전 강화 기체로 탈출' },
];

// Preserve previously shared shot URLs without offering extra save slots.
export function resolveCheckpoint(id) {
  const entry = checkpoints.find(stage => stage.id === id);
  if (entry) return entry;
  if (id === 'descent' || id === 'impact') return { ...checkpoints[0], time: id === 'descent' ? 0 : 8.3 };
  if (id === 'ground') return { ...checkpoints[0], time: undefined };
  if (id === 'low') return { ...resolveCheckpoint('reflight'), label: '저공 협곡' };
  if (id === 'reflight') return { ...checkpoints[1], patched: true };
  return null;
}
