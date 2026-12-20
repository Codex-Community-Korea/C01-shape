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

### 화성 생물과 탈출 비행

불시착 지점과 일곱 서식지에서 무리를 만날 수 있습니다. 기본 1,536m 행성에는 8무리 72마리가 살고, 192m·288m 행성에는 7무리 28마리가 삽니다. 지형과 수위에 따라 개체가 안전한 발판으로 이동합니다.

- **관찰과 동행**　로버에서 내려 1.65~5.5m 거리에서 잠깐 멈춘 뒤 `G`로 관찰하세요. 붉은판등·서리부리·갈래수염·물갈퀴고둥은 `P`로 한 마리씩 동행하거나 교체할 수 있습니다. `Shift+P`로 돌려보냅니다. 본편 저장에는 관찰 기록과 동행 개체가 남습니다.
- **위험한 서식지**　`M`과 `N` 지도에서 발자국과 위험 표시를 찾으세요. 주상뿔소의 돌진, 모래아귀의 물기, 불턱의 열기를 피하세요. 현무암 산맥의 절벽왕은 뛰어넘을 수 있는 충격파와 돌진을 번갈아 씁니다. 플라즈마 블래스터로 반격할 수 있습니다.
- **화성 탈출**　침날개와 낫날개가 접근하면 공격 예고를 보고 방향을 바꾸세요. 공중의 폭풍날개와 우주의 성운포식자는 중심부를 조준해 `K`로 요격할 수 있습니다. 회피만으로도 다음 구간에 도달할 수 있습니다.

### 빌드

Node.js 22.15 이상에서 다음 명령을 실행합니다.

```sh
npm ci
npm run build
npm test
npm start
```

빌드 결과는 [dist/STARFALL.html](dist/STARFALL.html) 하나입니다. 소스 작업용 `npm run dev`는 일반판을 실행합니다. F2를 포함한 전체 시연은 빌드 결과에서 확인합니다.

### 외부 자료와 라이선스

- [Three.js](public/licenses/three.txt)와 [fflate](public/licenses/fflate.txt)는 MIT, [Barlow Condensed](public/licenses/Barlow.txt)는 SIL OFL 1.1을 따릅니다.
- [Solar System Scope](https://www.solarsystemscope.com/textures/)의 행성·은하수 자료는 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)에 따라 투영, 색상, 조명을 조정했습니다.
- 암석과 환경 조명은 [Poly Haven](https://polyhaven.com/license)의 CC0 자료를 사용했습니다. [음향 자료와 제작자](public/licenses/mars-sound.txt) 및 [녹음별 출처](scripts/audio/sources.json)에서 원본 녹음의 이용 조건을 확인할 수 있습니다.
