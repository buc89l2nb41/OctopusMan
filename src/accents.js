import * as THREE from 'three'

// 사건 강조 그림 (P1): 팔이 붙을 때·새총·세게 착지할 때 만화 같은 터짐 + 의성어.
// 화면 위 2D 캔버스에 초당 12번만 다시 그려서 손으로 그린 듯 뚝뚝 끊기게 합니다.

const STEP = 1 / 12
const INK = '#1a1838'
const PAPER = '#fff4de'
const CORAL = '#ff6f61'

const KINDS = {
  attach: { life: 0.35, size: 34, spikes: 7, fill: PAPER, words: ['뽁!', '착!'], font: 22 },
  sling: { life: 0.6, size: 80, spikes: 12, fill: CORAL, words: ['슝!'], font: 44 },
  launch: { life: 0.4, size: 46, spikes: 9, fill: PAPER, words: ['휙!'], font: 28 },
  land: { life: 0.5, size: 60, spikes: 0, fill: PAPER, words: ['쿵!'], font: 34 },
  ink: { life: 0.55, size: 44, spikes: 0, fill: INK, words: ['퓻!', '푸슉!'], font: 30 },
}

export class Accents {
  constructor() {
    this.canvas = document.createElement('canvas')
    this.canvas.id = 'accents'
    // 게임 화면 바로 위, HUD·터치 버튼 아래
    document.getElementById('scene').after(this.canvas)
    this.ctx = this.canvas.getContext('2d')
    this.items = []
    this.clock = 0
    this.acc = 0
    this.seed = 1
    this.resize()
    addEventListener('resize', () => this.resize())
  }

  resize() {
    const dpr = Math.min(devicePixelRatio, 2)
    this.canvas.width = Math.round(innerWidth * dpr)
    this.canvas.height = Math.round(innerHeight * dpr)
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    this.scale = Math.max(0.7, Math.min(1.4, innerHeight / 800))
    this.dirty = true
  }

  rand() {
    this.seed = (this.seed * 16807) % 2147483647
    return this.seed / 2147483647
  }

  onEvent(e) {
    let kind = e.type
    let pos = e.pos
    if (kind === 'attach') pos = e.point
    else if (kind === 'ink') pos = e.dir ? e.pos.clone().addScaledVector(e.dir, -2.5) : e.pos // 먹물은 뒤로 뿜어짐
    else if (kind === 'land') {
      if (!(e.impact > 25)) return
    } else if (!KINDS[kind]) return
    if (!pos) return
    const k = KINDS[kind]
    const big = kind === 'sling' ? 0.8 + (e.charge ?? 0) * 0.5 : kind === 'land' ? Math.min(1.5, e.impact / 40) : 1
    this.items.push({
      k, kind, world: pos.clone(), age: 0, big,
      word: k.words[Math.floor(this.rand() * k.words.length)],
      tilt: (this.rand() - 0.5) * 0.5,
      seed: Math.floor(this.rand() * 1e6),
    })
    if (this.items.length > 8) this.items.shift()
    this.dirty = true
  }

  update(dt, camera) {
    for (const it of this.items) it.age += dt
    this.items = this.items.filter((it) => it.age < it.k.life)
    this.acc += dt
    if (this.acc < STEP && !this.dirty) return
    this.acc = this.acc % STEP
    this.clock++
    this.dirty = false
    if (!this.items.length && !this.drawn) return // 이미 비어 있음
    this.draw(camera)
    this.drawn = this.items.length > 0
  }

  draw(camera) {
    const c = this.ctx
    c.clearRect(0, 0, innerWidth, innerHeight)
    for (const it of this.items) {
      _v.copy(it.world).project(camera)
      if (_v.z > 1) continue
      const x = (_v.x * 0.5 + 0.5) * innerWidth
      const y = (-_v.y * 0.5 + 0.5) * innerHeight
      const t = it.age / it.k.life
      const s = this.scale * it.big
      // 뚝뚝 끊기는 떨림: 12fps마다 다른 흔들림
      const jig = ((this.clock * 7919 + it.seed) % 100) / 100
      c.save()
      c.translate(x, y)
      c.rotate(it.tilt + (jig - 0.5) * 0.12)
      c.lineJoin = 'round'
      if (it.kind === 'land') this.wedges(c, t, s)
      else if (it.kind === 'ink') this.splat(c, it, t, s, jig)
      else this.burst(c, it, t, s, jig)
      this.word(c, it, t, s)
      c.restore()
    }
  }

  // 별 모양 터짐 (가시가 들쭉날쭉)
  burst(c, it, t, s, jig) {
    const k = it.k
    const grow = Math.min(1, t * 4)
    const R = k.size * s * (0.6 + 0.4 * grow)
    const n = k.spikes
    c.beginPath()
    for (let i = 0; i < n * 2; i++) {
      const a = (i / (n * 2)) * Math.PI * 2
      const wob = 0.8 + (((it.seed >> i % 16) & 7) / 7) * 0.4 + (jig - 0.5) * 0.1
      const rr = i % 2 ? R * 0.5 : R * wob
      c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr)
    }
    c.closePath()
    c.globalAlpha = t > 0.65 ? 1 - (t - 0.65) / 0.35 : 1
    c.fillStyle = k.fill
    c.fill()
    c.lineWidth = 3 * s
    c.strokeStyle = INK
    c.stroke()
    c.globalAlpha = 1
  }

  // 먹물: 퍼지는 잉크 덩어리 몇 개 + 튄 방울
  splat(c, it, t, s, jig) {
    const grow = 0.5 + Math.min(1, t * 3) * 0.7
    c.globalAlpha = t > 0.6 ? 1 - (t - 0.6) / 0.4 : 1
    c.fillStyle = INK
    c.strokeStyle = PAPER
    c.lineWidth = 2 * s
    const blobs = 6
    for (let i = 0; i < blobs; i++) {
      const h = ((it.seed >> (i * 3)) & 63) / 63
      const a = (i / blobs) * Math.PI * 2 + h
      const d = (i === 0 ? 0 : 14 + h * 12) * s * grow
      const r = (i === 0 ? 22 : 8 + h * 9) * s * grow * (0.95 + jig * 0.1)
      c.beginPath()
      c.arc(Math.cos(a) * d, Math.sin(a) * d, r, 0, Math.PI * 2)
      c.fill()
      c.stroke()
    }
    // 튄 방울
    for (let i = 0; i < 5; i++) {
      const h = ((it.seed >> (i * 2 + 1)) & 31) / 31
      const a = h * Math.PI * 2 + i
      const d = (40 + h * 25) * s * grow
      c.beginPath()
      c.arc(Math.cos(a) * d, Math.sin(a) * d, (3 + h * 3) * s, 0, Math.PI * 2)
      c.fill()
    }
    c.globalAlpha = 1
  }

  // 착지: 양옆으로 튀는 쐐기
  wedges(c, t, s) {
    const out = 20 + t * 50
    c.globalAlpha = 1 - t
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const a = (-0.35 - i * 0.35) * Math.PI
        const dx = Math.cos(a) * side
        const dy = Math.sin(a)
        const x0 = dx * out * s
        const y0 = dy * out * s * 0.6
        const len = (26 - i * 5) * s
        c.beginPath()
        c.moveTo(x0, y0)
        c.lineTo(x0 + dx * len - dy * 4 * s, y0 + dy * len * 0.6 + dx * 4 * s)
        c.lineTo(x0 + dx * len + dy * 4 * s, y0 + dy * len * 0.6 - dx * 4 * s)
        c.closePath()
        c.fillStyle = PAPER
        c.fill()
        c.lineWidth = 2.5 * s
        c.strokeStyle = INK
        c.stroke()
      }
    }
    c.globalAlpha = 1
  }

  word(c, it, t, s) {
    const k = it.k
    const pop = t < 0.15 ? 0.7 + t * 2 : 1
    const size = k.font * s * pop
    c.font = `900 ${size}px "Segoe UI", "Malgun Gothic", sans-serif`
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    const y = it.kind === 'land' ? -40 * s - t * 20 * s : -k.size * s * 0.15
    c.globalAlpha = t > 0.7 ? 1 - (t - 0.7) / 0.3 : 1
    c.lineWidth = Math.max(3, size * 0.18)
    c.strokeStyle = INK
    c.strokeText(it.word, 0, y)
    c.fillStyle = it.kind === 'sling' ? PAPER : CORAL
    c.fillText(it.word, 0, y)
    c.globalAlpha = 1
  }
}

const _v = new THREE.Vector3()
