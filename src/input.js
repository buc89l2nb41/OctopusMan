// 키보드·마우스 입력. 눌림(down), 이번 프레임에 눌림(pressed), 이번 프레임에 뗌(released)
export class Input {
  constructor(canvas) {
    this.canvas = canvas
    this.down = new Set()
    this.pressed = new Set()
    this.released = new Set()
    this.mouseDX = 0
    this.mouseDY = 0
    // 터치 조이스틱 (-1~1, 위·오른쪽이 +). 0이면 WASD를 씀
    this.stickX = 0
    this.stickY = 0
    this.locked = false

    const key = (e) => (e.code === 'Space' ? 'Space' : e.code)
    addEventListener('keydown', (e) => {
      if (e.repeat) return
      const k = key(e)
      this.down.add(k)
      this.pressed.add(k)
      if (k === 'Space' || k.startsWith('Arrow')) e.preventDefault()
    })
    addEventListener('keyup', (e) => {
      const k = key(e)
      this.down.delete(k)
      this.released.add(k)
    })
    addEventListener('blur', () => {
      for (const k of this.down) this.released.add(k)
      this.down.clear()
    })
    canvas.addEventListener('contextmenu', (e) => e.preventDefault())
    canvas.addEventListener('mousedown', (e) => {
      const k = e.button === 0 ? 'MouseL' : e.button === 2 ? 'MouseR' : null
      if (!this.locked) {
        canvas.requestPointerLock?.()
        return
      }
      if (k) {
        this.down.add(k)
        this.pressed.add(k)
      }
    })
    addEventListener('mouseup', (e) => {
      const k = e.button === 0 ? 'MouseL' : e.button === 2 ? 'MouseR' : null
      if (k && this.down.has(k)) {
        this.down.delete(k)
        this.released.add(k)
      }
    })
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas
    })
    addEventListener('mousemove', (e) => {
      if (!this.locked) return
      // 마우스를 가둔 동안 브라우저가 가끔 화면 절반만큼 튄 값을 한 번 보냄 → 사람이 낼 수 없는 크기는 버림
      if (Math.abs(e.movementX) > 350 || Math.abs(e.movementY) > 350) return
      this.mouseDX += e.movementX
      this.mouseDY += e.movementY
    })
  }

  // 팔 버튼: 마우스가 없을 때를 위해 J/K도 같은 역할
  armDown(side) {
    return side < 0 ? this.down.has('MouseL') || this.down.has('KeyJ') : this.down.has('MouseR') || this.down.has('KeyK')
  }
  armPressed(side) {
    return side < 0 ? this.pressed.has('MouseL') || this.pressed.has('KeyJ') : this.pressed.has('MouseR') || this.pressed.has('KeyK')
  }
  armReleased(side) {
    return side < 0 ? this.released.has('MouseL') || this.released.has('KeyJ') : this.released.has('MouseR') || this.released.has('KeyK')
  }

  endFrame() {
    this.pressed.clear()
    this.released.clear()
    this.mouseDX = 0
    this.mouseDY = 0
  }
}
