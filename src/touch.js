// 휴대폰·태블릿 터치 조작. 키보드·마우스와 같은 Input에 값을 넣습니다.
//  화면 왼쪽 드래그 = 이동 조이스틱 (닿은 자리에 생김)
//  화면 오른쪽 드래그 = 시점 돌리기
//  왼팔·오른팔 버튼 = 누르고 있는 동안 붙음 (누른 채로 끌면 시점도 돌아감)
//  점프(Space) · 다이브(Shift) · ↺(R) 버튼
const STICK_R = 56 // 조이스틱이 움직이는 반지름 (px)
const DEAD = 0.15
const LOOK = 2.2 // 터치 1px = 마우스 몇 px

export function isTouchDevice() {
  // 주 입력이 손가락인 기기 (터치 노트북처럼 마우스가 주인 기기는 제외)
  return matchMedia('(pointer: coarse)').matches
}

export function setupTouch(input) {
  const layer = document.getElementById('touch')
  const stick = document.getElementById('stick')
  const knob = stick.firstElementChild
  const ptrs = new Map() // pointerId → { kind: 'stick'|'look'|'button', x, y, key, look }

  let on = false
  const enable = () => {
    if (on) return
    on = true
    document.body.classList.add('touch')
  }
  if (isTouchDevice()) enable()
  addEventListener('touchstart', enable, { passive: true, capture: true })

  const press = (key) => {
    input.down.add(key)
    input.pressed.add(key)
  }
  const release = (key) => {
    if (!input.down.has(key)) return
    input.down.delete(key)
    input.released.add(key)
  }

  function setStick(dx, dy) {
    const len = Math.hypot(dx, dy)
    const k = len > STICK_R ? STICK_R / len : 1
    dx *= k
    dy *= k
    knob.style.transform = `translate(${dx}px, ${dy}px)`
    let x = dx / STICK_R
    let y = -dy / STICK_R
    const m = Math.hypot(x, y)
    if (m < DEAD) x = y = 0
    input.stickX = x
    input.stickY = y
  }

  layer.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return
    enable()
    e.preventDefault()
    try {
      layer.setPointerCapture(e.pointerId)
    } catch {
      // 캡처가 안 돼도 조작은 됨 (손가락이 화면 밖으로 나가면 pointercancel로 정리)
    }
    const btn = e.target.closest('[data-key]')
    const p = { x: e.clientX, y: e.clientY, kind: 'look', key: null, look: false }
    if (btn) {
      p.kind = 'button'
      p.key = btn.dataset.key
      p.look = btn.dataset.look === '1'
      p.el = btn
      btn.classList.add('down')
      press(p.key)
    } else if (e.clientX < innerWidth * 0.45 && ![...ptrs.values()].some((q) => q.kind === 'stick')) {
      p.kind = 'stick'
      p.ox = e.clientX
      p.oy = e.clientY
      stick.style.left = e.clientX + 'px'
      stick.style.top = e.clientY + 'px'
      stick.classList.add('active')
      setStick(0, 0)
    }
    ptrs.set(e.pointerId, p)
  })

  layer.addEventListener('pointermove', (e) => {
    const p = ptrs.get(e.pointerId)
    if (!p) return
    e.preventDefault()
    const dx = e.clientX - p.x
    const dy = e.clientY - p.y
    p.x = e.clientX
    p.y = e.clientY
    if (p.kind === 'stick') setStick(e.clientX - p.ox, e.clientY - p.oy)
    else if (p.kind === 'look' || p.look) {
      input.mouseDX += dx * LOOK
      input.mouseDY += dy * LOOK
    }
  })

  const end = (e) => {
    const p = ptrs.get(e.pointerId)
    if (!p) return
    ptrs.delete(e.pointerId)
    if (p.kind === 'stick') {
      setStick(0, 0)
      stick.classList.remove('active')
      stick.style.left = stick.style.top = ''
    } else if (p.kind === 'button') {
      p.el.classList.remove('down')
      release(p.key)
    }
  }
  layer.addEventListener('pointerup', end)
  layer.addEventListener('pointercancel', end)
  layer.addEventListener('contextmenu', (e) => e.preventDefault())
}
