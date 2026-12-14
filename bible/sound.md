# OctopusMan 소리

방향: 촌스럽지 않게. 칩튠·금관 팡파르·뻔한 게임풍은 피합니다.
"띵동" 하는 종소리 계열(비브라폰·하프·일렉 피아노·첼레스타·글로켄슈필·오르골)은 쓰지 않습니다 (2026-12-14 사용자 피드백). 단조의 느리고 슬픈 분위기, GM 생악기 독주도 피합니다(아래 피드백 순서). 효과음은 실제 같은 물속 소리(먹먹하게).

## 음악 (TuneSmith, 무료) — `public/audio/music/`
| 파일 | 곡 설계 (TuneSmith `songs/`) | 내용 |
|---|---|---|
| octo_menu.ogg | octo_menu | 메인 화면. F 리디안 80 BPM, 60초 루프. 패드·현악 합주·활로 켜는 콘트라베이스 |
| octo_race.ogg | octo_race | 게임 중. F 리디안 96 BPM, 70초 루프. 전주(패드) → A(따뜻한 패드 더함) → B(현악 대선율) → C(쉬어 가기). 드럼 없음 |

⑤ (2026-12-14) "강하게 뿅뿅·똥똥 하는 소리 빼 달라" → 튀는 소리를 모두 뺌: 드럼(킥), 신스 베이스·프렛리스 베이스(튕기는 소리), 박자로 끊는 패드(pulse8), 배경음의 기포 "뿅" 소리. 지금은 길게 이어지는 소리만 있음.
| octo_finish.ogg | octo_finish | 완주 징글 (패드 + 현악 한 마디) |

2026-12-14 피드백 순서: ① 띵동 소리(종소리 악기) 촌스러움 → ② 구성·멜로디 단조로움 → ③ "악기가 싸구려 같고, 고전 게임의 슬픈 배경 음악 같다" → ④ "배경음악이 거슬려서 몰입이 안 된다, 세련된 악기만".
지금 방향(④ 이후): 앞에 나서는 리드 멜로디를 없애고 배경으로 깔리는 앰비언트. 악기는 헤일로 패드·따뜻한 패드·현악 합주(길게)·서브/프렛리스 베이스·작은 로파이 드럼만. 생악기 독주, 신스 리드(톱니파 등), 종소리 계열 모두 뺌. 슬프지 않게 리디안(떠 있는 느낌).
게임 안 처리(`src/audio.js`): 음악을 저역 통과 1400 Hz로 물속처럼 먹먹하게 하고 크기를 낮춤. 빨리 헤엄치면(46 m/s 근처) 4200 Hz까지 열림.
한계: TuneSmith는 무료 GM 사운드폰트로 연주하므로 상용 음악 수준의 음색은 어렵습니다. 그래도 싸게 들리면 유료 AI 음악 생성(fal) 또는 사람이 고른 음악을 쓰는 것이 맞습니다(비용은 받기 전에 확인).
| octo_finish.ogg | octo_finish | 완주 징글(2마디, 약 5초 + 여운). 끝나면 레이스 곡이 다시 들어옴 |

세 곡 모두 검사 통과(라우드니스·루프 이음매). 곡 바꿀 때 1.2초 엇갈려 바뀜.

## 배경음 (TuneSmith 합성, 무료) — `public/audio/sfx/`
- ambience.ogg: 낮은 물속 웅웅 (8초 루프), 늘 작게. 기포 소리는 "뿅뿅" 거슬려서 뺌
- rush.ogg: 물살 (4초 루프). 속도 12~57 m/s에 따라 크기·필터가 천천히 올라감. 최대 크기 0.2 (2026-12-14: 스페이스로 점프·먹물 쓸 때 "슉"이 너무 커서 0.75 → 0.2, 커지는 시간 0.12 → 0.45초)
- 레시피: TuneSmith `sfx/octopusman_loops.sfx.json`

## 효과음 (fal.ai ElevenLabs V3, 유료 — 2026-12-15 받음)

TuneSmith 묶음 `sfx/octopusman.sfx.json`에 고른 후보·다듬기·출처가 있고, 구운 OGG를 public/audio/sfx/에 복사했습니다(출처: public/audio/sfx/sources.json). 반응이 늦지 않게 앞 무음을 잘랐습니다. land는 첫 후보가 거의 무음이라 다시 받았고, pearl은 종소리를 피하려고 "no bell ding"으로 바꿔 받은 뒤 덜 맑은(덜 종소리 같은) 1번만 씁니다. ui_click은 첫 딸깍 하나만 남겼습니다. 아이폰 Safari용 mp3 (2026-12-15): 모든 .ogg 옆에 같은 이름 .mp3가 있음. 브라우저가 ogg를 못 읽으면 mp3를 받음. **소리 파일을 바꾸면 `npm run mp3`로 mp3도 다시 만들 것.** PC에서 mp3로 시험: 주소에 `?audio=mp3`.
부딪힘 "쿵!"(thump, 2026-12-15): 예전 land_hard는 77Hz 근처 저음뿐이라 작은 스피커에서 약하게 들림 → 중음 타격이 있는 thump를 받아, 크게 부딪히면 thump + land_hard(낮은 울림)를 겹쳐 냄. 중간 세기는 thump만, 약하면 land. 효과음 끝에 리미터(-2dB). 걸음 "뾱"(step, 후보 3개를 번갈아): 물렁한 빨판이 삑 하고 붙는 작은 소리. 다리 한 무리가 디딜 때마다(최소 0.1초 간격) 작게 나고, 팔이 벽에 붙을 때(attach)도 같이 납니다(2026-12-15 사용자 요청). 아래는 처음 계획한 설명 글입니다(실제로는 jump·ink·dive·pearl·pearl_suck·ui_click·splash_in을 조금 더 부드럽게 고쳐 씀).
게임 코드는 이미 연결돼 있고 `public/audio/sfx/<이름>.ogg`(번갈아 낼 것은 `<이름>_2.ogg`)를 넣으면 바로 납니다. 묶음 이름 `octopusman`.

| 이름 | 길이(초) | 후보 | 설명 글 (영어) |
|---|---|---|---|
| attach | 0.6 | 2 | a single wet rubbery suction cup pop, an octopus sucker sticking onto stone underwater, short, close, muffled, no music |
| release | 0.5 | 2 | a soft wet suction cup unsticking and peeling off a surface underwater, short squelchy release, close, no music |
| sling | 1.0 | 2 | a powerful underwater whoosh as something launches fast through water, bubbly rushing swoosh, muffled, no music |
| charge | 1.2 | 1 | a thick rubber band slowly stretching tighter, creaky elastic tension building, underwater muffled, no music |
| jump | 0.7 | 2 | a quick short underwater swish of a body kicking off through water, small bubbles, soft, no music |
| ink | 1.0 | 2 | an octopus squirting a jet of ink underwater, a pressurized liquid burst with gurgling bubbles, muffled, no music |
| dive | 0.8 | 1 | a fast downward underwater swoosh, deep muffled water rush descending in pitch, no music |
| land | 0.5 | 2 | a soft squishy body landing on sand underwater, small muffled thud with a puff of sand, no music |
| land_hard | 0.8 | 1 | a heavy muffled underwater impact, body slamming onto a stone rooftop underwater, deep thump with sand and bubbles, no music |
| pearl | 1.2 | 2 | collecting a magical pearl, a clean bright glassy chime with a soft sparkle shimmer tail, gentle, video game pickup, not cartoonish |
| pearl_suck | 0.8 | 1 | a short rising airy shimmer whoosh, sparkling magical swirl getting pulled in, soft, no music |
| ui_click | 0.5 | 1 | a soft subtle bubbly UI click, a single small water bubble pop, clean, minimal |
| splash_in | 2.0 | 1 | diving into the ocean: a splash at the surface immediately turning into muffled underwater bubbles rising, cinematic, no music |

합계 약 17초 분량 ≈ $0.04 (ElevenLabs V3 1초 $0.002). 고른 뒤 `sfx_pick`(LUFS 맞추기) → `sfx_make {name: "octopusman"}`로 구워 ogg를 복사.
진주 소리는 먹을 때마다 5음 음계로 한 칸씩 올라가게 재생 속도를 바꿈 (`main.js` raceSounds).
zip(당겨 날기)은 따로 없으면 jump를 조금 높게 씀.

## 조작
M 키 또는 메인 화면 [소리 켜짐] 버튼으로 끄고 켬(저장됨). 탭을 가리면 소리가 멈춤.
