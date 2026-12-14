# 참고작 분석: swing city (https://swing.earthtojake.com/)

조사일: 2026-12-14. 방법: 브라우저로 직접 플레이(낙하, 스윙), 공유 이미지, HTML/CSS, JS 번들의 셰이더 코드와 주석 확인.
"확인"은 화면이나 코드에서 직접 본 것, "추정"은 근거를 바탕으로 짐작한 것입니다.

## 1. 기술 구성 (확인)
- three.js r180, 웹 브라우저. PC 키보드, 터치, 게임패드 지원.
- 받는 파일: JS 약 2.5MB + 작업용 워커 JS 약 0.86MB + 장면 데이터 1개 약 3.1MB + 음악 mp3 2곡 + 폰트 2개.
  - **캐릭터나 건물 GLB 파일을 따로 받지 않습니다.** 도시는 워커("workshop-worker")에서 코드로 만들어 냅니다(추정: 장면 데이터를 바탕으로 절차적 생성).
  - InstancedMesh / BatchedMesh, SkinnedMesh, 그림자맵, ShaderMaterial / onBeforeCompile 사용 흔적이 있습니다.
- **퀄리티의 대부분은 모델이 아니라 셰이더(재질 + 후처리)에서 나옵니다.** 번들 안 주석만 363개이고, 대부분 "그림처럼 보이게 하는 규칙"을 설명합니다.

## 2. 화풍: "인쇄된 만화 + 과슈 그림" (확인: 셰이더 주석과 화면)
| 요소 | 내용 | 근거 |
|---|---|---|
| 잉크 외곽선 | 깊이(depth) 차이로 윤곽을 찾아 선을 그림. 선 굵기는 화면 높이 비율로 고정(최소 1px). 해 반대쪽 윤곽이 더 굵고, 그늘에선 진하게, 밝은 곳에선 펜을 듦. 캐릭터는 도시보다 가는 선 | "Edge registration", "The contour is heaviest on the side away from the sun", "Press harder in shade and lift the pen in full light", "The runner is drawn with a finer rule" |
| 하프톤 망점 | 표면에 붙은 인쇄 망점. 빛이 비스듬한 곳에 점, 가로등 빛 웅덩이 가장자리가 점으로 부서짐. 평평한 벽은 깨끗하게 | "A printer's screen fixed to the surface", "A pool of lamplight breaks into dots at its rim" |
| 해칭 | 드리운 그림자 위에 펜 빗금 | "Lines across a cast shadow", "Pen hatching breaks away over the high lights" |
| 색 설계 | 그림자는 회색·검정 금지, 보라/파랑 계열로 띄움. 그림자 경계는 보라가 되기 전에 빨갛게 탐. 강가는 남색, 중간 거리는 장미색, 서쪽은 살구색 | "Shade is never grey or black", "The edge of a cast shadow burns red before it turns violet", "Indigo riverfront, a rose middle distance, apricot opening to the west" |
| 거리 표현 | 먼 건물은 평평한 색면(flat)으로 그림. 위에서 보면 거리는 장미색 안개로 가라앉음 | "Distance is painted as flats", "the streets sink into a flat mist of rose" |
| 초점 표현 | 흐림(DOF) 대신 **색판 어긋남**(RGB가 살짝 엇갈림). 화면에서도 건물 가장자리에 빨강/청록 겹침이 보임 | "Nothing goes soft away from the focal plane. Its colour plates slip" |
| 종이 질감 | 화면 전체 그레인 + 비네트(모서리 어둡게) | 후처리 코드의 grain, vignette |
| 재질 디테일 | 벽돌, 창문(방 안 그림까지), 옥상 물웅덩이, 녹슨 금속 등을 셰이더로 그림. 창문 빛은 "젖은 과슈 붓자국"으로 번짐 | "Streaks of wet gouache from windows" |
| 물 | 빛 방향을 따라 붓 길이만큼 끊긴 반사, 배 뒤 거품 | "broken into brush-length reflections", froth 함수 |

## 3. 움직임 이펙트 (확인)
- **Rush(속도 번짐)**: 이전 프레임 카메라 행렬로 각 픽셀이 어디서 왔는지 계산해, 건물·창문·가로등을 붓 획처럼 늘림. 캐릭터는 마스크로 빼서 늘 또렷함. 화면에서 물과 건물이 결 방향으로 긁힌 듯 보임.
- **속도선**: 낙하할 때 화면 가장자리에서 분홍, 하늘색, 흰색 사선이 날아감(스크린샷 확인).
- **큰 순간 강조 그림**: "초당 12번 다시 그리는" 손그림 효과. 코드 주석 기준:
  - Catch: 줄이 걸린 지점에서 튀어나오는 들쭉날쭉한 빈 별 모양
  - Rush: 3~4개씩 묶어 던지는 짧은 획
  - Hard landing: 발에서 튀는 빛 쐐기
  - 화면 가운데(다음 목표를 읽는 곳)는 비워 둠
- **환경 입자**: 떨어지는 단풍잎(종이처럼 얇고 가운데 접힘), 공기 중 티끌. 깊이 떨어지면 티끌이 2~3가닥으로 늘어남.
- **빛줄기**: 빌딩 사이 빛기둥. 번짐 효과가 빛기둥을 벽처럼 늘리지 않게 따로 처리.

## 4. 연출·카메라 (화면 확인)
- 시작: 가장 높은 탑 꼭대기, 위에서 내려다보는 시점으로 도시 전체를 보여 줌 → 뛰어내리면 바로 레이스("THE DROP") 시작.
- 낙하 중 캐릭터는 팔다리를 벌린 스카이다이빙 자세. 스윙 중엔 한 팔로 줄을 잡고 몸이 흔들림.
- 줄: 가늘고 밝은 선 하나. 가로등, 크레인, 건물에 걸림.
- 공유 이미지: 아래에서 올려다보는 구도 + 노을 + 붓 터치 하늘(마케팅 컷).

## 5. UI (확인)
- 폰트: Barlow Condensed 800 이탤릭(숫자/제목), Barlow 500.
- 색: 종이 #ffedcf, 주황 #ffbd75, 잉크 #201b34, 청록 강조 #47d8c7, 배경 #18152f.
- 모양: 모든 패널이 가위로 자른 종이처럼 삐뚤한 다각형(clip-path). 살짝 기울임(-1~-2도).
- 요소: 원형 미니맵, 구간 이름 + 타이머 + 0/17 진행, 목표 화살표 + 거리(m), 구간 기록(앞서면 청록, 뒤지면 빨강), 리더보드.
- 로딩 화면: 도시 실루엣 + 해 모양 진행 표시.

## 6. 조작과 게임 구조 (확인: 안내문)
- WASD 이동, Shift 달리기, C 걷기, Space 점프, 공중 Space = Zip, E 누르고 있기 = 스윙, E + A/D = 모퉁이 돌기, Q 다이브, 벽 쪽으로 이동하면 오르기, F 다음 목표 보기, 휠 줌.
- 팁: "올라가는 순간에 놓으면 높이 날아간다."
- 모드: 자유 탐험 / 구슬 17개를 지나는 타임어택(리더보드).

## 7. 우리에게 주는 결론
1. 이 퀄리티는 **고해상도 모델이 아니라 "화풍 규칙을 코드로 만든 후처리 + 색 설계"**에서 나온다.
2. 따라서 우선순위: (1) 후처리 셰이더(외곽선, 망점, 색 설계, 속도 번짐) → (2) 환경 절차 생성 → (3) 영웅 에셋(주인공) 모델.
3. 외부 모델(Tripo/Trellis)을 써도 같은 후처리를 통과시키면 화풍이 통일된다. 반대로 후처리 없이 모델만 좋으면 이 느낌이 안 난다.
4. 화풍 방향(인쇄 만화풍)은 장르 기법이라 써도 되지만, 노을 도시 색 조합, 주인공 디자인, UI 모양을 그대로 베끼지 않고 바닷속 버전으로 새로 정한다 → `art-direction.md`.
