# shape

**Campus War: AI Game Build** · 2026년 12월 20일 · 서울대학교 39동

| 조 | 팀 번호 | 팀명 |
|---|---|---|
| C조 | C01 | shape |

이 저장소에 팀의 게임 소스를 올려 주세요.

## STARFALL · 화성 불시착

궤도 탐사선 KITE 01의 조종사가 되어 동행 드론 루미와 함께 화성을 탐사합니다.

### 바로 플레이

[STARFALL.html 다운로드](https://github.com/Codex-Community-Korea/C01-shape/raw/refs/heads/main/dist/STARFALL.html) 후 Chrome 또는 Edge로 여세요. 한 파일 안에 게임과 소리, 화면이 모두 들어 있습니다. 최신 버전을 다시 받으면 새 기능을 테스트할 수 있습니다.

**새로운 여정**은 대기권 진입부터 시작합니다. **지상 탐사**는 하선 장면을 건너뛰고 착륙선 왼쪽 발판에서 바로 시작합니다.

| 행동 | 조작 |
| --- | --- |
| 이동과 달리기 | WASD 또는 방향키, Shift |
| 시점 회전 | 마우스나 손가락으로 드래그 |
| 점프와 승하선 | Space, 기체 옆 발판에서 F |
| 낮밤 전환과 일시정지 | T, Esc |

### 개발판 실행

Node.js 22.12 이상에서 `npm ci` 후 `npm run dev`를 실행하고 [게임](http://127.0.0.1:18870/)을 엽니다. `npm run build`로 생성한 `dist/STARFALL.html`은 별도 서버 없이 웹 브라우저에서 실행할 수 있습니다. WebGL 2 지원이 필요합니다.

- 메뉴는 ↑ ↓와 Enter, 마우스 또는 터치로 조작합니다. Space로 영상을 건너뜁니다.
- 설정에서 화질과 음향을 바꿀 수 있습니다.

### 제작

SHAPE 팀이 행사 현장에서 ChatGPT와 Codex를 사용해 제작했습니다. 엔진은 [Three.js r187](https://github.com/mrdoob/three.js/tree/r187) (MIT)입니다. 기체와 행성, 효과음과 음악은 코드로 생성합니다. 단일 파일 빌드에 Three.js 저작권 고지와 라이선스를 포함합니다.
