import * as THREE from 'three'

function dotTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')
  const grd = g.createRadialGradient(32, 32, 4, 32, 32, 30)
  grd.addColorStop(0, 'rgba(255,255,255,1)')
  grd.addColorStop(0.6, 'rgba(255,255,255,0.6)')
  grd.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = grd
  g.beginPath()
  g.arc(32, 32, 30, 0, Math.PI * 2)
  g.fill()
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

// 정해진 개수의 점을 돌려 쓰는 입자 묶음
class ParticlePool {
  constructor(scene, count, { color, size, opacity = 1, blending = THREE.NormalBlending, texture }) {
    this.count = count
    this.pos = new Float32Array(count * 3)
    this.vel = new Float32Array(count * 3)
    this.life = new Float32Array(count)
    this.maxLife = new Float32Array(count)
    this.cursor = 0
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3))
    this.alpha = new Float32Array(count)
    geo.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1))
    const mat = new THREE.PointsMaterial({
      color, size, map: texture, transparent: true, opacity, depthWrite: false, blending, sizeAttenuation: true,
    })
    mat.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader
        .replace('void main() {', 'attribute float alpha;\nvarying float vAlpha;\nvoid main() {\n vAlpha = alpha;')
      s.fragmentShader = s.fragmentShader
        .replace('void main() {', 'varying float vAlpha;\nvoid main() {')
        .replace('#include <premultiplied_alpha_fragment>', 'gl_FragColor.a *= vAlpha;\n#include <premultiplied_alpha_fragment>')
    }
    this.points = new THREE.Points(geo, mat)
    this.points.frustumCulled = false
    scene.add(this.points)
    for (let i = 0; i < count; i++) this.pos[i * 3 + 1] = -9999
  }

  emit(p, v, life) {
    const i = this.cursor
    this.cursor = (this.cursor + 1) % this.count
    this.pos.set([p.x, p.y, p.z], i * 3)
    this.vel.set([v.x, v.y, v.z], i * 3)
    this.life[i] = life
    this.maxLife[i] = life
  }

  update(dt, rise = 0, drag = 1) {
    const k = Math.exp(-drag * dt)
    for (let i = 0; i < this.count; i++) {
      if (this.life[i] <= 0) {
        this.alpha[i] = 0
        continue
      }
      this.life[i] -= dt
      const j = i * 3
      this.vel[j] *= k
      this.vel[j + 1] = this.vel[j + 1] * k + rise * dt
      this.vel[j + 2] *= k
      this.pos[j] += this.vel[j] * dt
      this.pos[j + 1] += this.vel[j + 1] * dt
      this.pos[j + 2] += this.vel[j + 2] * dt
      const t = this.life[i] / this.maxLife[i]
      this.alpha[i] = Math.min(1, t * 3) * Math.min(1, (1 - t) * 8 + 0.2)
    }
    this.points.geometry.attributes.position.needsUpdate = true
    this.points.geometry.attributes.alpha.needsUpdate = true
  }
}

export class Effects {
  constructor(scene, world) {
    this.scene = scene
    const tex = dotTexture()
    this.bubbles = new ParticlePool(scene, 600, { color: 0xe8fffb, size: 0.35, opacity: 0.85, texture: tex })
    this.sand = new ParticlePool(scene, 300, { color: 0xd8cbb0, size: 0.5, opacity: 0.8, texture: tex })
    this.inkPool = new ParticlePool(scene, 200, { color: 0x15122a, size: 2.4, opacity: 0.9, texture: tex })

    // 빨판 "뽁" 고리
    this.rings = []
    const ringGeo = new THREE.RingGeometry(0.75, 1, 32)
    for (let i = 0; i < 12; i++) {
      const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xfff1dc, transparent: true, side: THREE.DoubleSide, depthWrite: false }))
      m.visible = false
      m.userData.t = 1
      scene.add(m)
      this.rings.push(m)
    }
    this.ringCursor = 0

    // 바다눈: 카메라 주변 상자 안을 감싸 도는 작은 점들 (속도감의 기준)
    const SNOW = 1800
    this.snowSize = 70
    const sp = new Float32Array(SNOW * 3)
    for (let i = 0; i < SNOW * 3; i++) sp[i] = (Math.random() - 0.5) * this.snowSize
    this.snowBase = sp.slice()
    const sg = new THREE.BufferGeometry()
    sg.setAttribute('position', new THREE.BufferAttribute(sp, 3))
    this.snow = new THREE.Points(
      sg,
      new THREE.PointsMaterial({ color: 0xdff7f0, size: 0.18, map: tex, transparent: true, opacity: 0.55, depthWrite: false }),
    )
    this.snow.frustumCulled = false
    scene.add(this.snow)

    // 해류: 길을 따라 흐르는 점
    this.currentFlows = world.currents.map((cur) => {
      const curve = new THREE.CatmullRomCurve3(cur.points, cur.loop, 'centripetal', 0)
      const n = 260
      const geo = new THREE.BufferGeometry()
      const arr = new Float32Array(n * 3)
      geo.setAttribute('position', new THREE.BufferAttribute(arr, 3))
      const pts = new THREE.Points(
        geo,
        new THREE.PointsMaterial({ color: 0x8af0e0, size: 0.9, map: tex, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending }),
      )
      pts.frustumCulled = false
      scene.add(pts)
      const seeds = Array.from({ length: n }, () => [Math.random(), (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8, 0.6 + Math.random() * 0.8])
      return { cur, curve, pts, arr, seeds, n }
    })
    // 해류는 직선 구간(물리)과 같게 보이도록 곡선 대신 직선 보간
    this.time = 0
  }

  ring(point, normal, scale = 1) {
    const m = this.rings[this.ringCursor]
    this.ringCursor = (this.ringCursor + 1) % this.rings.length
    m.position.copy(point).addScaledVector(normal, 0.05)
    m.lookAt(point.clone().add(normal))
    m.userData.t = 0
    m.userData.scale = scale
    m.visible = true
  }

  onEvent(e, player) {
    const v = new THREE.Vector3()
    if (e.type === 'attach') {
      this.ring(e.point, e.normal, 1.2)
      for (let i = 0; i < 14; i++) {
        v.copy(e.normal).multiplyScalar(4 + Math.random() * 4).add(new THREE.Vector3().randomDirection().multiplyScalar(3))
        this.sand.emit(e.point, v, 0.6 + Math.random() * 0.5)
      }
    }
    if (e.type === 'land') {
      const s = Math.min(1, e.impact / 30)
      this.ring(e.pos.clone().addScaledVector(e.normal, -0.6), e.normal, 1 + s * 2)
      for (let i = 0; i < 10 + s * 30; i++) {
        v.copy(e.normal).multiplyScalar(2 + Math.random() * 6 * s).add(new THREE.Vector3().randomDirection().multiplyScalar(4 * s + 1))
        this.sand.emit(e.pos, v, 0.5 + Math.random() * 0.8)
      }
    }
    if (e.type === 'ink') {
      for (let i = 0; i < 26; i++) {
        v.copy(e.dir).multiplyScalar(-6 - Math.random() * 8).add(new THREE.Vector3().randomDirection().multiplyScalar(3))
        this.inkPool.emit(e.pos, v, 1.2 + Math.random() * 1.2)
      }
    }
    if (e.type === 'sling' || e.type === 'launch') {
      for (let i = 0; i < 40; i++) {
        v.copy(e.dir).multiplyScalar(-10 - Math.random() * 10).add(new THREE.Vector3().randomDirection().multiplyScalar(5))
        this.bubbles.emit(e.pos, v, 0.8 + Math.random() * 0.8)
      }
    }
    if (e.type === 'jump' || e.type === 'release') {
      for (let i = 0; i < 12; i++) {
        v.randomDirection().multiplyScalar(3)
        this.bubbles.emit(e.pos, v, 0.8)
      }
    }
  }

  update(dt, player, camera) {
    this.time += dt
    // 기포 꼬리: 빠를수록 많이
    const sp = player.speed()
    const rate = sp > 10 ? (sp - 10) * 1.6 : 0
    this.bubbleAcc = (this.bubbleAcc || 0) + rate * dt
    const v = new THREE.Vector3()
    while (this.bubbleAcc > 1) {
      this.bubbleAcc -= 1
      const p = player.pos.clone().add(new THREE.Vector3().randomDirection().multiplyScalar(0.6))
      v.copy(player.vel).multiplyScalar(-0.05).add(new THREE.Vector3().randomDirection().multiplyScalar(0.8))
      this.bubbles.emit(p, v, 0.7 + Math.random() * 0.9)
    }
    this.bubbles.update(dt, 3, 2)
    this.sand.update(dt, -2, 3)
    this.inkPool.update(dt, 0.3, 2.5)

    for (const m of this.rings) {
      if (!m.visible) continue
      m.userData.t += dt / 0.35
      const t = m.userData.t
      if (t >= 1) {
        m.visible = false
        continue
      }
      const s = (0.3 + t * 1.6) * m.userData.scale
      m.scale.setScalar(s)
      m.material.opacity = 1 - t
    }

    // 바다눈: 카메라 기준으로 감싸 돌기
    const arr = this.snow.geometry.attributes.position.array
    const base = this.snowBase
    const S = this.snowSize
    const cp = camera.position
    const drift = this.time * 0.4
    for (let i = 0; i < arr.length; i += 3) {
      arr[i] = cp.x + wrap(base[i] - cp.x + Math.sin(drift + i) * 0.5, S)
      arr[i + 1] = cp.y + wrap(base[i + 1] - cp.y - drift * 0.3, S)
      arr[i + 2] = cp.z + wrap(base[i + 2] - cp.z, S)
    }
    this.snow.geometry.attributes.position.needsUpdate = true

    // 해류 흐름
    for (const f of this.currentFlows) {
      const pts = f.cur.points
      const segs = f.cur.loop ? pts.length : pts.length - 1
      for (let i = 0; i < f.n; i++) {
        const s = f.seeds[i]
        const u = (((s[0] + this.time * 0.05 * s[3]) % 1) + 1) % 1
        const x = u * segs
        const k = Math.floor(x)
        const a = pts[k % pts.length]
        const b = pts[(k + 1) % pts.length]
        const fr = x - k
        f.arr[i * 3] = a.x + (b.x - a.x) * fr + s[1] * 0.6
        f.arr[i * 3 + 1] = a.y + (b.y - a.y) * fr + s[2] * 0.6
        f.arr[i * 3 + 2] = a.z + (b.z - a.z) * fr + s[1] * 0.4
      }
      f.pts.geometry.attributes.position.needsUpdate = true
    }
  }
}

function wrap(v, size) {
  const h = size / 2
  return ((((v + h) % size) + size) % size) - h
}
