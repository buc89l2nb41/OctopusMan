import * as THREE from 'three'
import { getItem, setItem } from './storage.js'

const BEST_KEY = 'octopusman.best'

// 진주 크기와 먹기 판정
//  - 진주: 지름 4.5 m 공 (문어 약 1.8 m × 2.5)
//  - 진주 가운데에서 PULL_R(40 m, 건물과 건물 사이 거리쯤) 안에 들어오면
//    진주가 문어 쪽으로 빨려 들어와 먹힘 (닿지 않아도 됨). 진주끼리는 가장 가까운 것도 43 m 떨어져 있음
//  - 먹은 뒤: 문어 위(화면 기준)로 POP_H m 튀어 올랐다가 문어 안으로 들어감 (POP_T초)
const PEARL_R = 2.25
const POP_SCALE = 0.4 // 문어 곁에 왔을 때 진주 크기 (지름 약 1.8 m = 문어만 함)
const POP_T = 0.55
const POP_H = 3.2
const PULL_R = 40
const IDLE_SCALE = 0.45 // 다음 차례가 아닌 진주는 작게
const SPARKS = 8 // 다음 진주 둘레에서 반짝이는 별 수

// 반짝임 그림 (캔버스로 만듦, 내려받는 파일 없음)
function glowTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const x = c.getContext('2d')
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, 'rgba(255,250,235,1)')
  g.addColorStop(0.25, 'rgba(255,225,190,0.55)')
  g.addColorStop(0.6, 'rgba(255,190,170,0.15)')
  g.addColorStop(1, 'rgba(255,180,170,0)')
  x.fillStyle = g
  x.fillRect(0, 0, 128, 128)
  return new THREE.CanvasTexture(c)
}
function starTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const x = c.getContext('2d')
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 10)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  x.fillStyle = g
  x.fillRect(0, 0, 64, 64)
  // 네 갈래 빛살
  x.fillStyle = 'rgba(255,255,255,0.95)'
  for (const [w, h] of [[2.2, 30], [30, 2.2]]) {
    x.beginPath()
    x.ellipse(32, 32, w, h, 0, 0, Math.PI * 2)
    x.fill()
  }
  return new THREE.CanvasTexture(c)
}

// 진주 레이스: 순서대로 진주를 먹으면 시간 기록
export class Race {
  constructor(scene, world) {
    this.points = world.pearls
    this.pullR = PULL_R
    const pearlGeo = new THREE.SphereGeometry(PEARL_R, 32, 20)
    const haloGeo = new THREE.RingGeometry(PEARL_R * 1.22, PEARL_R * 1.34, 48)
    const glowTex = glowTexture()
    const starTex = starTexture()
    // 빛 번짐·별: 더해서 그리고(밝아지기만 함), 깊이는 안 씀(먹선이 생기지 않게), 안개 영향 없음(멀리서도 보이게)
    const addMat = (map, color) =>
      new THREE.SpriteMaterial({ map, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })
    this.meshes = this.points.map((p) => {
      const g = new THREE.Group()
      const pearl = new THREE.Mesh(
        pearlGeo,
        new THREE.MeshStandardMaterial({ color: 0xfff6e8, emissive: 0xffd9b0, emissiveIntensity: 0.6, roughness: 0.2 }),
      )
      const halo = new THREE.Mesh(
        haloGeo,
        new THREE.MeshBasicMaterial({ color: 0xff5d73, transparent: true, opacity: 0.85, side: THREE.DoubleSide, fog: false }),
      )
      const glow = new THREE.Sprite(addMat(glowTex, 0xfff0d8))
      glow.scale.setScalar(PEARL_R * 5)
      const sparks = new THREE.Group()
      for (let k = 0; k < SPARKS; k++) {
        const s = new THREE.Sprite(addMat(starTex, 0xffffff))
        s.userData = { a: (k / SPARKS) * Math.PI * 2, el: (Math.random() - 0.5) * 1.6, r: PEARL_R * (1.05 + Math.random() * 0.5), ph: Math.random() * 6.28, w: 2.5 + Math.random() * 2.5 }
        sparks.add(s)
      }
      g.add(pearl, halo, glow, sparks)
      g.position.copy(p)
      scene.add(g)
      return g
    })
    this.suck = null // 빨려 오는 중: { t, vel }
    this.best = Number(getItem(BEST_KEY)) || 0
    this.reset()
  }

  reset() {
    this.next = 0
    this.time = 0
    this.running = false
    this.finished = false
    this.suck = null
    this.pop = null
    this.meshes.forEach((m, i) => {
      m.visible = true
      m.rotation.set(0, 0, 0)
      m.position.copy(this.points[i])
    })
  }

  update(dt, player, camera, onToast) {
    if (!this.running && !this.finished && !player.onSurface) this.running = true
    if (this.running) this.time += dt
    const now = performance.now() / 1000
    this.meshes.forEach((m, i) => {
      m.rotation.y += dt * 1.5
      m.children[1].lookAt(camera.position)
      const isNext = i === this.next
      // 반짝임: 진주가 은은히 밝아졌다 어두워지고, 빛 번짐이 숨 쉬듯, 별이 둘레에서 깜빡임
      const pulse = 0.5 + 0.5 * Math.sin(now * 3.2 + i)
      m.children[0].material.emissiveIntensity = isNext ? 0.7 + 0.6 * pulse : 0.5
      const glow = m.children[2]
      glow.material.opacity = isNext ? 0.6 + 0.4 * pulse : 0.35
      glow.scale.setScalar(PEARL_R * (isNext ? 6 + 1.6 * pulse : 3.6))
      const sparks = m.children[3]
      sparks.visible = isNext
      if (isNext) {
        for (const s of sparks.children) {
          const u = s.userData
          const a = u.a + now * 0.6
          s.position.set(Math.cos(a) * u.r * Math.cos(u.el), Math.sin(u.el) * u.r, Math.sin(a) * u.r * Math.cos(u.el))
          const tw = Math.max(0, Math.sin(now * u.w + u.ph))
          s.scale.setScalar(PEARL_R * (0.1 + tw * tw * tw * 1.2))
          s.material.opacity = tw
        }
      }
      if ((isNext && this.suck) || (this.pop && this.pop.mesh === m)) return
      const s = isNext ? 1 + Math.sin(performance.now() / 180) * 0.08 : IDLE_SCALE
      m.scale.setScalar(s)
      m.children[1].visible = isNext
    })
    if (this.pop) this.updatePop(dt, player, camera)
    if (this.finished || this.next >= this.points.length) return

    const m = this.meshes[this.next]
    if (!this.suck && player.pos.distanceTo(this.points[this.next]) < this.pullR) {
      this.suck = { t: 0, vel: new THREE.Vector3() }
      m.children[1].visible = false
    }
    if (this.suck) {
      // 문어 쪽으로 점점 빠르게 날아오며 작아짐
      const s = this.suck
      s.t += dt
      const to = _v.subVectors(player.pos, m.position)
      const d = to.length()
      const speed = 20 + s.t * 120 + d * 4
      m.position.addScaledVector(to.normalize(), Math.min(d, speed * dt))
      m.scale.setScalar(THREE.MathUtils.lerp(POP_SCALE, 1, THREE.MathUtils.clamp((d - 2.5) / 12, 0, 1)))
      if (d < 2.5 || s.t > 0.8) this.collect(onToast)
    }
  }

  // 먹은 뒤 모션: 문어 위(화면 기준 위)로 "통" 튀어 올랐다가 문어 몸 안으로 쏙 들어감
  updatePop(dt, player, camera) {
    const p = this.pop
    p.t += dt
    const u = Math.min(1, p.t / POP_T)
    const m = p.mesh
    // 화면 위쪽 = 카메라의 위 방향
    const up = _up.set(0, 1, 0).applyQuaternion(camera.quaternion)
    // 처음 0.1초 동안 잡힌 자리에서 문어 가운데로 모이고, 포물선으로 올랐다 내려옴
    const base = _v.lerpVectors(p.from, player.pos, Math.min(1, u * 5))
    const hop = POP_H * 4 * u * (1 - u)
    m.position.copy(base).addScaledVector(up, hop)
    // 튀어 오를 때 세로로 늘었다가, 꼭대기에서 동그랗게, 들어갈 때 작아짐
    const stretch = 1 + 0.35 * Math.max(0, 1 - u * 3)
    const shrink = u < 0.7 ? 1 : 1 - (u - 0.7) / 0.3
    const k = POP_SCALE * shrink
    m.scale.set(k / Math.sqrt(stretch), k * stretch, k / Math.sqrt(stretch))
    m.lookAt(_v2.copy(m.position).add(up)) // 늘어나는 쪽을 화면 위로
    m.rotateX(Math.PI / 2)
    if (u >= 1) {
      m.visible = false
      m.rotation.set(0, 0, 0)
      m.position.copy(p.home)
      this.pop = null
    }
  }

  collect(onToast) {
    const m = this.meshes[this.next]
    // 개수는 바로 올리고, 진주는 튕겼다 들어가는 모션을 마저 함
    if (this.pop) {
      this.pop.mesh.visible = false
      this.pop.mesh.position.copy(this.pop.home)
    }
    m.children[1].visible = false
    m.children[3].visible = false
    this.pop = { mesh: m, t: 0, from: m.position.clone(), home: this.points[this.next].clone() }
    this.suck = null
    this.next++
    if (this.next >= this.points.length) {
      this.finished = true
      this.running = false
      const isBest = !this.best || this.time < this.best
      if (isBest) {
        this.best = this.time
        setItem(BEST_KEY, String(this.time))
      }
      onToast(isBest ? `완주! 최고 기록 ${fmt(this.time)}` : `완주! ${fmt(this.time)}`, 3500)
    } else onToast(`진주 ${this.next} / ${this.points.length}`, 700)
  }

  target() {
    return this.next < this.points.length ? this.points[this.next] : null
  }
}

const _v = new THREE.Vector3()
const _v2 = new THREE.Vector3()
const _up = new THREE.Vector3()

export function fmt(t) {
  const m = Math.floor(t / 60)
  const s = t - m * 60
  return `${m}:${s.toFixed(2).padStart(5, '0')}`
}
