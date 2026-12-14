// 시작 화면의 불러오기 표시.
//  progress(loaded, total): total을 모르면(0) 받은 양만 보여 줌
//  fail(): [다시 시도] / [기본 도시로] 중 누른 쪽을 'retry' | 'default'로 돌려줌
//  ready(onStart): "클릭해서 시작"으로 바꾸고, 누르면 onStart
export function createLoader() {
  const $ = (id) => document.getElementById(id)
  const root = $('start')
  const bar = $('load-bar')
  const fill = bar.firstElementChild
  const text = $('load-text')

  const kb = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.round(n / 1e3) + ' KB')

  function setState(s) {
    root.classList.toggle('loading', s === 'loading')
    root.classList.toggle('error', s === 'error')
  }

  let failed = false // 실패 화면을 띄운 동안은 늦게 온 진행률 알림을 무시
  return {
    progress(loaded, total, label = '맵 불러오는 중') {
      if (failed) return
      setState('loading')
      if (total > 0) {
        const pct = Math.min(100, Math.round((loaded / total) * 100))
        bar.classList.remove('unknown')
        fill.style.width = pct + '%'
        text.textContent = `${label}… ${pct}%`
      } else {
        bar.classList.add('unknown')
        fill.style.width = ''
        text.textContent = loaded > 0 ? `${label}… ${kb(loaded)}` : `${label}…`
      }
    },

    fail() {
      setState('error')
      failed = true
      return new Promise((resolve) => {
        const done = (choice) => (e) => {
          e.stopPropagation()
          failed = false
          $('load-retry').onclick = $('load-default').onclick = null
          resolve(choice)
        }
        $('load-retry').onclick = done('retry')
        $('load-default').onclick = done('default')
      })
    },

    // info: { pearls, best(초, 0이면 없음), fmt }
    ready(onStart, info = {}) {
      setState('ready')
      if (info.pearls) $('start-pearls').textContent = info.pearls
      if (info.best > 0 && info.fmt) $('start-best').textContent = info.fmt(info.best)
      const help = $('start-help')
      const keys = $('start-keys')
      help.onclick = (e) => {
        e.stopPropagation()
        keys.hidden = !keys.hidden
        help.setAttribute('aria-expanded', String(!keys.hidden))
        help.textContent = keys.hidden ? '조작법' : '조작법 닫기'
      }
      let started = false
      const go = () => {
        if (started) return
        started = true
        removeEventListener('keydown', onKey)
        root.classList.add('leaving') // 서서히 사라짐 (그동안 카메라가 문어 쪽으로 날아감)
        setTimeout(() => root.classList.add('hidden'), 700)
        onStart()
      }
      const onKey = (e) => {
        if (e.code === 'Enter' || e.code === 'NumpadEnter') {
          e.preventDefault()
          go()
        }
      }
      addEventListener('keydown', onKey)
      $('start-go').onclick = (e) => {
        e.stopPropagation()
        go()
      }
      // 빈 곳 클릭도 시작 (글·조작법 카드 위는 제외)
      root.addEventListener('click', (e) => {
        if (!e.target.closest('.menu')) go()
      })
      $('start-go').focus()
    },
  }
}
