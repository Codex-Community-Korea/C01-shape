# 붉은판등의 허물 관찰음

`shell.wav`는 허물의 무늬 두 줄을 처음 기록할 때 들려주는 효과음이다. 2026년 12월 20일 현장에서 제작했다.

- 원본은 Kenney의 [Interface Sounds 1.0](https://kenney.nl/assets/interface-sounds)이다. 팀의 범용 자료에서 `assets/audio/select_001.ogg`(43.288ms)와 `assets/audio/click_001.ogg`(100.023ms)를 사용했다. 동봉된 `assets/audio/License.txt`에서 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)을 확인했다.
- FFmpeg로 선택음을 모노로 섞고 원속도의 50%와 75%로 변환했다. 두 번째 음을 103ms 늦추고, 클릭음에서 낮은 진동과 고역을 줄여 시작 부분에만 섞었다. 1,148Hz와 1,722Hz의 감쇠하는 공명과 배음을 새로 합성해 두 겹의 판이 차례로 울리는 소리를 만들었다. 마지막 66ms 동안 음량을 줄였다.
- 결과는 44.1kHz 모노 16비트 PCM WAV다. ffprobe로 18,654샘플에 해당하는 422.993ms를 확인했다. FFmpeg로 측정한 최대 음량은 −7.8dBFS, 평균은 −28.6dBFS다. 마지막 44개 샘플은 모두 0이다.
