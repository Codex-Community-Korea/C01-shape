const missions = new Map([
  ['lava', {
    title: '돌 너머의 메아리',
    discover: '갈래수염이 돌의 울림을 짚고 있어요. 서쪽 바위에서 K로 음파를 보내 봐요.',
    finish: '서쪽에서 보낸 소리가 남쪽 출구에 닿았어요. 바위 뒤로 길이 이어져요!'
  }],
  ['polar', {
    title: '빙하가 품은 숨',
    discover: '서리부리가 쪼던 얼음에 기포가 보여요. 걸어서 빙원에 올라 드릴로 얼음을 캐요.',
    finish: '얼음을 녹이니 산소가 나왔어요. 빙하가 옛 대기의 일부를 간직했네요.'
  }],
  ['sea', {
    title: '물결이 새긴 높이',
    discover: '물갈퀴고둥이 마른 물길을 따라가요. 여기서 K를 길게 눌러 옛 해안의 높이를 재요.',
    finish: '분지 바닥에도 해안과 같은 물결무늬가 있어요. 저 아래까지 바다였군요.'
  }],
  ['basalt', {
    title: '능선을 넘는 신호',
    discover: '주상뿔소 뒤로 솟은 돌기둥이 전파를 막아요. 능선에서 K를 길게 눌러 송신기를 맞춰요.',
    finish: '뛰어오른 순간 조난 신호가 능선을 넘었어요. 저편에서도 들릴 거예요!'
  }],
  ['volcano', {
    title: '화구에 묻힌 전파',
    discover: '불턱이 사는 화구에서 전파가 잡혀요. 화구 쪽을 보고 K를 길게 눌러 봐요.',
    finish: '두 방향을 겹쳐 보니 화구 동쪽에서 만나요. 저 바위 아래에 발신기가 있어요.'
  }],
  ['storm', {
    title: '돌풍 사이의 틈',
    discover: '모래아귀가 바람에 맞춰 턱을 열어요. 눈금이 밝은 구간에 들면 K로 풍속을 재요.',
    finish: '세 번 잰 풍속에 같은 리듬이 보여요. 바람이 멎는 틈에 회랑을 건널 수 있겠어요.'
  }],
  ['red', {
    title: '황무지에 그린 길',
    discover: '붉은판등이 지나간 자국이 여기서 끊겨요. 로버를 세우고 K로 주행 기록을 시작해요.',
    finish: '바퀴가 지나간 자리에 길이 생겼어요. 돌아올 때는 이 궤적을 따라가요.'
  }]
])

export function fieldTitle(id) {
  return missions.get(id)?.title ?? '현장 조사'
}

export function fieldLine(id, event) {
  if (event === 'archive') return '일곱 지역의 기록을 모두 모았어요! 결정 조명 여덟 개를 만들었어요.'
  const mission = missions.get(id)
  if (event === 'finish') return mission?.finish ?? '조사 결과를 탐사 일지에 남겼어요.'
  return mission?.discover ?? 'K로 현장을 조사하고 L로 생물을 관찰해요.'
}
