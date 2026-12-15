import * as THREE from 'three'
import { CONFIG } from './config.js'
import { loadOctopusRig } from './octopus-rig.js'
import { Heading, surfaceForward, sidedForward } from './heading.js'

// 문어의 움직임: 몸 방향, 늘었다 줄었다, 다리 8개(점 사슬)를 계산합니다.
// 겉모습은 Rigsmith 모델이고, octopus-rig.js가 계산 결과를 뼈에 입힙니다.

const NODES = 14
const TENTACLE_LEN = 1.7
const SEG = TENTACLE_LEN / (NODES - 1)
const TIP_R = 0.025
const ROOT_Y = -0.12
const REACH = TENTACLE_LEN * 0.85 // 짚는 발끝이 뿌리에서 이보다 멀어지지 않게

const _a = new THREE.Vector3()
const _b = new THREE.Vector3()
const _c = new THREE.Vector3()
const _lead = new THREE.Vector3()
const _home = new THREE.Vector3()
const _ahead = new THREE.Vector3()
const _tip = new THREE.Vector3()
const _rv = new THREE.Vector3()
const _sp = new THREE.Vector3()
const _ld = new THREE.Vector3()
const _sd = new THREE.Vector3()
const SPREAD = 1.7 // 붙어 있을 때 발끝이 몸 중심에서 펼쳐지는 거리 (클수록 납작하게 펼침)
const SINK = 0.2 // 표면에 있을 때 몸을 낮추는 거리

// 뻗는 팔의 뿌리: 목표까지 각도의 이만큼을 뿌리에서 바로 돌리고, 나머지는 팔이 휘며 채움
const LEAN = 0.65
const LEAN_MAX = 1.3 // rad. 더 돌리면 뿌리 살이 접힘

// 걷기
const STRIDE = 1.6 // 한 발 보폭 (m)
const LIFT = 0.25 // 발 들어올리는 높이 (빨판을 떼는 정도만, 끝에서부터 살짝)
const MAX_HZ = 4 // 걸음 빠르기 상한 (초당 한 바퀴 수). 넘으면 발이 미끄러지며 따라옴

// 발 자리가 다리 길이 밖이면 뿌리 쪽으로 당김
function clampReach(v, root) {
  _rv.subVectors(v, root)
  const d = _rv.length()
  if (d > REACH) v.copy(root).addScaledVector(_rv, REACH / d)
}
const _q = new THREE.Quaternion()
const _tilt = new THREE.Quaternion()
const _m = new THREE.Matrix4()
const UP = new THREE.Vector3(0, 1, 0)

class Tentacle {
  constructor(index, angle) {
    this.index = index
    this.angle = angle // 몸 둘레 각도 (모델 팔 방향)
    this.thin = 1
    this.nodes = []
    this.prev = []
    for (let i = 0; i < NODES; i++) {
      this.nodes.push(new THREE.Vector3())
      this.prev.push(new THREE.Vector3())
    }
    this.plant = new THREE.Vector3()
    this.planted = false
    this.stepFrom = new THREE.Vector3()
    this.stepT = 1
    this.phase = Math.random() * 10
    this.lean = new THREE.Quaternion() // 뿌리가 목표 쪽으로 기운 정도
    this.reach = 0 // 1 = 뻗은 팔 모양, 0 = 보통 다리
  }

  reset(p) {
    for (let i = 0; i < NODES; i++) {
      this.nodes[i].copy(p).y -= i * SEG
      this.prev[i].copy(this.nodes[i])
    }
    this.planted = false
  }
}

export class Octopus {
  static async load(scene) {
    const S = CONFIG.octopus.scale
    // 잠깐 끊긴 것일 수 있으니 한 번 더 시도
    return new Octopus(await loadOctopusRig(scene, S).catch(() => loadOctopusRig(scene, S)))
  }

  constructor(rig) {
    this.rig = rig
    this.rootRing = rig.ring
    this.tentacles = rig.arms.map((arm, i) => new Tentacle(i, arm.angle))
    // 왼팔·오른팔: 앞(+z, 90°)에서 양쪽으로 가장 가까운 팔. 몸의 +x 쪽이 왼쪽
    const fromFront = (x) => Math.atan2(Math.sin(x - Math.PI / 2), Math.cos(x - Math.PI / 2))
    const pick = (sign) => {
      const side = this.tentacles.filter((t) => fromFront(t.angle) * sign > 1e-3)
      return side.sort((a, b) => Math.abs(fromFront(a.angle)) - Math.abs(fromFront(b.angle)))[0].index
    }
    this.armIndex = { '-1': pick(-1), '1': pick(1) }
    // 모델 원점(바닥)을 몸 중심에서 얼마나 내릴지: 팔 뿌리가 ROOT_Y 높이에 오게
    this.rigOffsetY = ROOT_Y - rig.rootY * rig.S

    this.pos = new THREE.Vector3()
    this.quat = new THREE.Quaternion()
    this.heading = new Heading()
    this.bodyMatrix = new THREE.Matrix4()
    this.squash = 0
    this.squashVel = 0
    this.time = 0
    this.gait = 0
    this.sink = 0
    this.hidden = false
  }

  // 좁은 곳에서 카메라가 몸속까지 당겨지면 문어를 잠깐 숨김 (잘린 몸이 화면을 덮지 않게)
  // 경계에서 깜빡이지 않도록 숨기는 거리와 다시 보이는 거리를 다르게 둠
  fadeNear(camPos) {
    // 몸 중심에서 머리 쪽으로 1.1 m 선분까지의 거리 (몸통 반지름 약 0.5)
    const up = _a.set(0, 1, 0).applyQuaternion(this.quat)
    const v = _b.subVectors(camPos, this.pos)
    const d = v.addScaledVector(up, -THREE.MathUtils.clamp(v.dot(up), 0, 1.1)).length()
    this.hidden = d < (this.hidden ? 0.95 : 0.8)
    this.rig.visible = !this.hidden
  }

  reset(pos) {
    this.pos.copy(pos)
    for (const t of this.tentacles) t.reset(pos)
  }

  onEvent(e) {
    if (e.type === 'land') this.squashVel -= Math.min(12, 2 + e.impact * 0.25)
    if (e.type === 'sling' || e.type === 'launch') this.squashVel += 8
    if (e.type === 'attach') this.squashVel += 3
  }

  update(dt, player, camForward) {
    this.time += dt
    const pos = player.pos
    this.pos.copy(pos)

    // ── 몸 방향: 붙은 면 / 매달린 쪽 / 날아가는 쪽 (문어는 외투막이 앞장섬)
    const up = _a.set(0, 1, 0)
    const att = player.attachedArms()
    const speed = player.speed()
    if (player.onSurface) up.copy(player.normal)
    else if (att.length) {
      // 매달릴 때: 다리 쪽(몸 아래)이 고정점을 보고, 외투막은 반대쪽으로 처짐
      // (몸 위쪽이 고정점을 보면 뻗은 팔이 몸통을 뚫고 나와 보임)
      up.set(0, 0, 0)
      for (const a of att) up.sub(_b.subVectors(a.anchor, pos).normalize())
      up.normalize()
    } else if (speed > 6) {
      // 날아가는 쪽으로 각도를 나눠 기울임 (두 방향을 그냥 섞으면 곧장 떨어질 때 길이가 0이 되어 홱 뒤집힘)
      _q.setFromUnitVectors(up, _b.copy(player.vel).normalize())
      up.applyQuaternion(_tilt.identity().slerp(_q, Math.min(1, (speed - 6) / 30)))
    }
    if (up.lengthSq() < 1e-4) up.set(0, 1, 0)
    up.normalize()
    // 앞 방향 (특정 각도에서 홱 뒤집히지 않게 heading.js가 부드럽게 돌림)
    // 천장이나 공중에서는 몸의 왼쪽이 언제나 화면 왼쪽에 오는 앞 방향을 씀.
    // (매달리면 몸이 거꾸로 서므로, 앞을 카메라 쪽 그대로 두면 왼팔·오른팔이 화면에서 뒤바뀜)
    if (player.onSurface && up.y > -0.3) surfaceForward(camForward, up, _lead)
    else sidedForward(camForward, up, _lead)
    const fwd = _b.copy(this.heading.update(dt, up, _lead))
    const right = _c.crossVectors(up, fwd).normalize()
    _m.makeBasis(right, up, fwd)
    _q.setFromRotationMatrix(_m)
    this.quat.slerp(_q, Math.min(1, dt * 10))

    // ── 늘었다 줄었다 (스프링)
    const stretchTarget = Math.min(0.35, speed / 160)
    this.squashVel += (stretchTarget - this.squash) * 120 * dt
    this.squashVel *= Math.exp(-10 * dt)
    this.squash += this.squashVel * dt
    const sy = 1 + this.squash
    const sxz = 1 / Math.sqrt(Math.max(0.3, sy))

    // ── 걸음 박자: 표면을 따라 간 거리만큼 진행 (한 바퀴 = 두 보폭)
    if (player.onSurface) {
      const nrm = player.normal
      const tang = _lead.copy(player.vel).addScaledVector(nrm, -player.vel.dot(nrm)).length()
      const before = Math.floor(this.gait * 2)
      this.gait = (this.gait + Math.min(tang / (2 * STRIDE), MAX_HZ) * dt) % 1
      // 다리 한 무리가 디딜 때마다(반 바퀴) 발소리
      if (Math.floor(this.gait * 2) !== before && tang > 0.8) this.onStep?.(tang)
    }

    // ── 다리
    // 뿌리는 몸이 늘고 줄 때 같이 움직여야 떨어져 보이지 않음
    const bodyUp = _a.set(0, 1, 0).applyQuaternion(this.quat)
    const bodyRight = new THREE.Vector3(1, 0, 0).applyQuaternion(this.quat)
    const bodyFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(this.quat)
    // 표면에 있으면 몸을 살짝 낮춤 (천천히 바뀜)
    const sinkTo = player.onSurface ? SINK : 0
    this.sink += (sinkTo - this.sink) * (1 - Math.exp(-10 * dt))
    const bodyPos = new THREE.Vector3().copy(pos).addScaledVector(bodyUp, -this.sink)
    for (const t of this.tentacles) {
      const out = new THREE.Vector3()
        .copy(bodyRight)
        .multiplyScalar(Math.cos(t.angle))
        .addScaledVector(bodyFwd, Math.sin(t.angle))
      const root = new THREE.Vector3()
        .copy(bodyPos)
        .addScaledVector(bodyUp, ROOT_Y * sy)
        .addScaledVector(out, this.rootRing * sxz)
      // 뿌리에서 나오는 방향: 바깥 + 아래 (몸에 붙은 채 뻗어 나옴)
      t.rootDir = out.multiplyScalar(0.8).addScaledVector(bodyUp, -0.6).normalize()

      const armSide = t.index === this.armIndex['-1'] ? -1 : t.index === this.armIndex['1'] ? 1 : 0
      const arm = armSide ? player.arms[armSide < 0 ? 0 : 1] : null
      // 막 쏘기 시작했거나 거의 다 돌아온 팔은 보통 다리처럼 움직임
      // (안 그러면 팔이 몸속으로 쪼그라들었다가 갑자기 튀어나옴)
      const near = arm && arm.state !== 'attached' && root.distanceTo(arm.tip) < TENTACLE_LEN
      // 뻗는 팔은 뿌리부터 목표 쪽으로 기울임 (뿌리가 고정되면 몸에서 조금 떨어진 곳만 꺾여 뻣뻣해 보임)
      _q.identity()
      if (arm && arm.state !== 'idle') {
        _rv.subVectors(arm.tip, root)
        if (_rv.lengthSq() > 0.04) {
          _tilt.setFromUnitVectors(t.rootDir, _rv.normalize())
          const angle = 2 * Math.acos(Math.min(1, Math.abs(_tilt.w)))
          if (angle > 1e-3) _q.slerp(_tilt, Math.min(LEAN, LEAN_MAX / angle))
        }
      }
      const far = arm && arm.state !== 'idle' && !near
      // 막 뻗기 시작하면 다리가 지금 놓인 방향에서부터 돌림 (뿌리가 한 번에 홱 돌지 않게)
      if (far && !t.reach) {
        _rv.subVectors(t.nodes[2], t.nodes[0])
        if (_rv.lengthSq() > 1e-6) t.lean.setFromUnitVectors(t.rootDir, _rv.normalize())
      }
      t.lean.slerp(_q, 1 - Math.exp(-16 * dt))
      t.rootDir.applyQuaternion(t.lean)
      if (far) {
        t.reach = 1 // 처음부터 뿌리 방향 그대로 나와 휨. 부드럽게 도는 것은 lean이 맡음
        this.layArm(t, root, arm.tip, arm.state === 'attached' ? 0.02 : 0.25)
        t.planted = false
      } else {
        t.reach = 0
        t.thin = THREE.MathUtils.lerp(t.thin, 1, Math.min(1, dt * 8))
        this.simulate(t, root, dt, player, bodyUp, bodyRight, bodyFwd)
      }
    }

    // 모델 공간 → 세계: 몸 자리 · 방향 · 찌그러짐 · (모델 원점 내리기) · 모델 크기
    const S = this.rig.S
    const M = this.bodyMatrix.compose(bodyPos, this.quat, _sd.set(sxz, sy, sxz))
    M.multiply(_m.makeTranslation(0, this.rigOffsetY, 0))
    M.multiply(_m.makeScale(S, S, S))
    this.rig.update(M, this.tentacles, bodyUp)
  }

  // 뻗은 팔: 뿌리에서 끝까지 거의 곧게, 살짝 물결. 늘어날수록 가늘게.
  layArm(t, root, tip, wave) {
    const len = root.distanceTo(tip)
    t.thin = THREE.MathUtils.clamp(Math.sqrt(TENTACLE_LEN / Math.max(len, 0.01)), 0.32, 1)
    const dir = _b.subVectors(tip, root)
    const side = _c.crossVectors(dir, UP)
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0)
    side.normalize()
    for (let i = 0; i < NODES; i++) {
      const s = i / (NODES - 1)
      const w = Math.sin(s * Math.PI) * Math.sin(this.time * 18 + s * 9) * wave * Math.min(len, 20) * 0.08
      t.nodes[i].copy(root).addScaledVector(dir, s).addScaledVector(side, w)
      t.prev[i].copy(t.nodes[i])
    }
  }

  // Rigsmith 모델이 표면에 있을 때: 뿌리에서 발끝까지 꺾임 없는 곡선 하나.
  // (모델 다리는 뿌리가 가늘고 넓게 벌어져 있어, 점 사슬로 눕히면 기둥처럼 내려오다 바닥에서 꺾여 보임)
  // 곡선 전체가 천천히 물결쳐서 뿌리 쪽과 끝 쪽이 같이 움직입니다. 발끝 자리는 걷기 계산 그대로.
  curveLeg(t, root, tip, dirOut, nrm, lift, dt, player) {
    const n = t.nodes
    clampReach(tip, root) // 빨리 기어도 다리가 뒤로 길게 늘어지지 않게
    const surfP = _sp.copy(player.pos).addScaledVector(nrm, -CONFIG.player.radius)
    const rootH = _b.subVectors(root, surfP).dot(nrm)
    const legDir = _ld.subVectors(tip, root)
    legDir.addScaledVector(nrm, -legDir.dot(nrm))
    const flat = legDir.length()
    if (flat < 0.05) legDir.copy(dirOut)
    else legDir.divideScalar(flat)
    const side = _sd.crossVectors(nrm, legDir)
    // 막 붙었거나 면이 바뀌었으면 0.25초 동안 곡선으로 부드럽게 옮겨 가고, 그 뒤에는 곡선 그대로
    t.settle = Math.min(1, (t.settle ?? 0) + dt / 0.25)
    const ease = THREE.MathUtils.lerp(1 - Math.exp(-14 * dt), 1, t.settle * t.settle)
    // 옮겨 가는 동안 몸이 움직인 만큼 다리도 같이 옮김
    const moved = _home.subVectors(root, n[0])
    if (moved.lengthSq() > 4) moved.set(0, 0, 0)
    for (let i = 0; i < NODES; i++) {
      const s = i / (NODES - 1)
      const q = 1 - s
      const b1 = 3 * q * q * s
      const b2 = 3 * q * s * s
      const b3 = s * s * s
      // 3차 곡선: 모델 팔이 뻗은 방향(바깥, 살짝 아래)으로 나와 바닥에 눕듯이 닿음
      const along = b1 * 0.3 * flat + b2 * 0.65 * flat + b3 * flat
      const r = THREE.MathUtils.lerp(0.09, TIP_R, s) // 모델 팔 굵기만큼 바닥에서 띄움
      const h = Math.max(r, (q * q * q + b1 * 0.65) * rootH) + lift * s * s
      const bend = Math.sin(s * Math.PI)
      const w = bend * (0.1 + 0.07 * Math.sin(this.time * 1.8 + t.phase - s * 4)) + bend * (s - 0.5) * 0.25
      const p = _b.copy(root).addScaledVector(nrm, h - rootH).addScaledVector(legDir, along).addScaledVector(side, w)
      t.prev[i].copy(n[i])
      if (i === 0) n[i].copy(root)
      else n[i].add(moved).lerp(p, ease)
    }
  }

  // 나머지 다리: 점 사슬 물리. 벽에 붙어 있으면 끝을 표면에 짚으며 걷기.
  simulate(t, root, dt, player, up, right, fwd) {
    const n = t.nodes
    const p = t.prev
    const damping = Math.exp(-3.5 * dt)
    const g = player.onSurface ? 0 : -4
    const wig = Math.sin(this.time * 3 + t.phase)
    for (let i = 1; i < NODES; i++) {
      const v = _b.subVectors(n[i], p[i]).multiplyScalar(damping)
      p[i].copy(n[i])
      n[i].add(v)
      n[i].y += g * dt * dt
      // 살짝 꿈틀거림
      n[i].addScaledVector(right, wig * 0.002 * (i / NODES))
    }
    n[0].copy(root)
    p[0].copy(root)

    const pinRoot = () => {
      n[0].copy(root)
      n[1].copy(root).addScaledVector(t.rootDir, SEG) // 첫 마디는 몸에 붙은 방향 그대로
    }

    // ── 붙어 있으면 걷기: 짝수·홀수 다리가 번갈아 (이웃 다리끼리 반대 박자)
    //   딛는 동안(stance) 발끝은 표면에 고정, 드는 동안(swing) 몸 앞쪽 자리로 옮김.
    //   그래서 다리들이 몸 앞뒤로 엇갈리며 지나감.
    if (player.onSurface) {
      const nrm = player.normal
      const dirOut = _c.copy(right).multiplyScalar(Math.cos(t.angle)).addScaledVector(fwd, Math.sin(t.angle))
      dirOut.addScaledVector(nrm, -dirOut.dot(nrm)).normalize()
      const move = _lead.copy(player.vel).addScaledVector(nrm, -player.vel.dot(nrm))
      const spd = move.length()
      const go = Math.min(1, spd / 3) // 느리면 보폭·들어올림 작게
      if (spd > 1e-3) move.divideScalar(spd)

      // 표면: 몸 중심에서 몸 반지름만큼 아래 평면
      const surfH = CONFIG.player.radius
      // 기본 자리(몸 둘레 표면, 다리를 넓게 펼친 자리) + 가는 쪽으로 반 보폭 앞
      const home = _home.copy(player.pos).addScaledVector(nrm, -(surfH - TIP_R)).addScaledVector(dirOut, SPREAD)
      const ahead = _ahead.copy(home).addScaledVector(move, STRIDE * 0.5 * go)
      clampReach(ahead, root)

      const ph = (this.gait + (t.index % 2) * 0.5 + t.index * 0.03) % 1
      const swing = ph >= 0.5
      // 모서리를 넘어 면이 바뀌면 발을 새 면에 다시 디딤
      t.lastN ??= new THREE.Vector3()
      if (t.lastN.dot(nrm) < 0.9) t.planted = false
      t.lastN.copy(nrm)
      if (!t.planted) {
        t.settle = 0 // 새 자리로 부드럽게 옮겨 가는 중 (0 → 1)
        t.plant.copy(ahead)
        t.planted = true
        t.inSwing = false
      }
      if (swing && !t.inSwing) t.stepFrom.copy(t.plant) // 발을 뗌
      if (!swing && t.inSwing) t.plant.copy(ahead) // 발을 디딤
      t.inSwing = swing

      const tip = _tip
      let lift = 0 // 드는 중이면 끝에서부터 표면에서 떼어지는 높이
      if (swing) {
        const u = (ph - 0.5) / 0.5
        const e = u * u * (3 - 2 * u)
        lift = Math.sin(u * Math.PI) * LIFT * Math.max(0.25, go)
        tip.lerpVectors(t.stepFrom, ahead, e).addScaledVector(nrm, lift)
        t.stepT = u
      } else {
        // 너무 빨라 발이 뒤처지면 표면에서 미끄러지며 따라옴
        clampReach(t.plant, root)
        // 멈춰 서면 천천히 제자리로
        if (spd < 0.5) t.plant.lerp(ahead, Math.min(1, dt * 4))
        tip.copy(t.plant)
        t.stepT = 1
      }

      this.curveLeg(t, root, tip, dirOut, nrm, lift, dt, player)
      return
    }
    t.planted = false
    t.inSwing = false
    t.stepT = 1

    // ── 공중: 길이 맞추기. 몇 번 부드럽게 맞춘 뒤,
    // 마지막에 뿌리부터 한 마디씩 정확한 길이로 놓아 절대 늘어나지 않게 합니다.
    pinRoot()
    for (let it = 0; it < 6; it++) {
      for (let i = 2; i < NODES; i++) {
        const a = n[i - 1]
        const b = n[i]
        const d = _b.subVectors(b, a)
        const len = d.length() || 1e-6
        const diff = (len - SEG) / len
        if (i === 2) b.addScaledVector(d, -diff)
        else {
          a.addScaledVector(d, diff * 0.5)
          b.addScaledVector(d, -diff * 0.5)
        }
      }
      pinRoot()
    }
    for (let i = 2; i < NODES; i++) {
      const d = _b.subVectors(n[i], n[i - 1])
      const len = d.length()
      if (len < 1e-6) d.copy(t.rootDir)
      else d.divideScalar(len)
      n[i].copy(n[i - 1]).addScaledVector(d, SEG)
    }
    p[0].copy(n[0])
    p[1].copy(n[1])
  }
}
