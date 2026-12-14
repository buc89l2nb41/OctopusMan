// 진입점. 게임 본체(game.js)는 맨 위에서 await(맵 불러오기)를 쓰는데, 아이폰 Safari는 그런 모듈에서 난
// 오류를 화면·콘솔에 알리지 않고 조용히 멈추기도 함 → import()로 불러 실패를 직접 잡아 시작 화면에 보여 줌
window.__stage = '게임 코드 받는 중'
import('./game.js').catch((err) => {
  console.error('게임 시작 실패:', err)
  window.__startFail?.(err)
})
