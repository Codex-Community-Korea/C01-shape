# shape

**Campus War: AI Game Build** · 2026년 12월 20일 · 서울대학교 39동

| 조 | 팀 번호 | 팀명 |
|---|---|---|
| C조 | C01 | shape |

이 저장소에 팀의 게임 소스를 올려 주세요.

## STARFALL · 화성 불시착

[게임 한 파일 받기](https://github.com/Codex-Community-Korea/C01-shape/raw/refs/heads/main/dist/STARFALL.html)

Chrome 또는 Edge에서 내려받은 `STARFALL.html`을 엽니다. WebGL 2가 필요합니다. 기체를 골라 화성을 조사하고, 광물을 채굴해 기체를 수리한 뒤 정착하거나 지구로 귀환합니다.

### 플레이와 시연

| 목적 | 시작 방법 |
|---|---|
| 본편 | 새로운 여정에서 기체 6종 중 하나를 선택합니다. |
| 조종 연습 | 비행 훈련에서 항로와 기체를 선택합니다. |
| 현장 데모 | 첫 화면의 테스트 모드에서 첫 하선, 기체 수리, 화성 탈출 중 하나를 고릅니다. 이동 반경은 24m이며 저장하지 않습니다. |
| 테라포밍 | 테스트 모드에서 온실 수확, 첫 파종, 혜성 착수, 첫 호흡, 이주 도시 중 하나를 고릅니다. |
| 시연 조절 | 첫 화면에서 F2로 KITE 01 시연을 시작합니다. F2로 조절 패널을 여닫고 Shift+F2로 본편에 돌아갑니다. |

일반 플레이는 같은 브라우저와 실행 주소에서 이어갈 수 있습니다. 최신 저장을 불러올 수 없으면 직전 저장을 확인합니다. 이전 게임의 저장 파일을 자동으로 변환하지 않습니다.

### 빌드

Node.js 22.15 이상에서 다음 명령을 실행합니다.

```sh
npm ci
npm run build
npm test
npm start
```

빌드 결과는 [dist/STARFALL.html](dist/STARFALL.html) 하나입니다. 소스 작업용 `npm run dev`는 일반판을 실행합니다. F2를 포함한 전체 시연은 빌드 결과에서 확인합니다.

### 제작 및 자료

SHAPE 팀은 기존 STARFALL의 지상 탐사·건설과 OrbitGrid의 비행·기체·항로를 기반으로 C01의 저장, 현장 데모와 단일 파일 실행을 통합했습니다.

- [Three.js](public/licenses/three.txt)와 [fflate](public/licenses/fflate.txt)는 MIT, [Barlow Condensed](public/licenses/Barlow.txt)는 SIL OFL 1.1을 따릅니다.
- [Solar System Scope](https://www.solarsystemscope.com/textures/)의 행성·은하수 자료는 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)에 따라 투영, 색상, 조명을 조정했습니다.
- 암석과 환경 조명은 [Poly Haven](https://polyhaven.com/license)의 CC0 자료를 사용했습니다. [음향 자료와 제작자](public/licenses/mars-sound.txt) 및 [녹음별 출처](scripts/audio/sources.json)에서 원본 녹음의 이용 조건을 확인할 수 있습니다.
