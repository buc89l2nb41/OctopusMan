# OctopusMan

문어가 여덟 다리로 잠긴 항구 도시를 스윙하며 진주를 모으는 3D 웹 게임 (three.js + Vite).

## 실행
```powershell
npm.cmd install
npm.cmd run dev      # http://localhost:5173
npm.cmd run build    # dist/ 에 배포용 파일
npm.cmd run preview  # 빌드 결과 확인
```

## 조작 (P0)
| 입력 | 동작 |
|---|---|
| WASD | 이동 / 벽·천장·바닥 기어가기 |
| 좌클릭 / 우클릭 (또는 J / K) | 왼팔 / 오른팔 뻗어 붙기 (누르고 있는 동안 매달림) |
| 두 팔이 붙은 채 버티기 → 한쪽 떼기 | 새총 발사 |
| Space | 붙어 있으면 점프 · 매달려 있으면 당겨 날기 · 공중이면 먹물 제트 |
| Shift | 빠르게 기어가기 · 공중 다이브 |
| 화살표 | 카메라 돌리기 (마우스 대신) |
| R | 처음부터 |

손맛 수치는 모두 `src/config.js`에 있습니다.

## 폴더
- `src/` 게임 코드 (`player.js` 이동·물리, `octopus.js` 문어 모습, `world/city.js` 도시 생성, `fx.js` 이펙트, `camera.js`, `race.js`)
- `public/` 그대로 배포되는 파일 (나중에 압축 GLB는 `public/models/`)
- `assets/` 원본 에셋과 출처 기록 (배포에 포함되지 않음)
- `bible/` 기획 문서, `checklist.md` 작업 순서

## Vercel 배포
`vercel.json`에 설정되어 있습니다 (Vite, 출력 `dist/`, `/assets/*` 1년 캐시).
GitHub 저장소를 Vercel에 연결하거나, 직접 올릴 때는:
```powershell
npx.cmd vercel login
npx.cmd vercel --prod
```
