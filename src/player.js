import * as THREE from 'three'
import { CONFIG } from './config.js'
import { surfaceForward } from './heading.js'

const P = CONFIG.player
const A = CONFIG.arm
const UP = new THREE.Vector3(0, 1, 0)
const DEG = Math.PI / 180

const _v = new THREE.Vector3()
const _v2 = new THREE.Vector3()
const _n = new THREE.Vector3()
const _pt = new THREE.Vector3()
const _pt2 = new THREE.Vector3()
const _q = new THREE.Quaternion()
const _hit = { point: new THREE.Vector3(), normal: new THREE.Vector3(), dist: 0, box: null }

// 카메라가 보는 수평 방향
const _f3 = new THREE.Vector3()
const f3 = (cam) => _f3.copy(cam.forward).setY(0).normalize()

class Arm {
  constructor(side) {
    this.side = side // -1 왼팔, +1 오른팔
    this.state = 'idle' // idle | shooting | attached | retract
    this.anchor = new THREE.Vector3()
    this.anchorNormal = new THREE.Vector3()
    this.tip = new THREE.Vector3()
    this.length = 0
    this.travel = 0 // 날아간 거리
    this.target = 0 // 날아갈 거리
    this.miss = false
    this.t = 0
    this.attachedAt = 0
    // 조준 결과 (HUD용)
    this.aim = new THREE.Vector3()
    this.aimNormal = new THREE.Vector3()
    this.hasAim = false
  }
}

export class Player {
  constructor(world) {
    this.world = world
    this.pos = new THREE.Vector3()
    this.vel = new THREE.Vector3()
    this.normal = new THREE.Vector3(0, 1, 0) // 붙은 면 법선
    this.onSurface = false
    this.stickCooldown = 0
    this.ink = CONFIG.ink.charges
    this.arms = [new Arm(-1), new Arm(1)]
    this.zipArm = null
    this.slingTime = 0
    this.slingCharge = 0
    this.diving = false
    this.time = 0
    this.events = []
    this.near = []
    this.inCurrent = 0
    this.crawlF = new THREE.Vector3()
    this.crawlR = new THREE.Vector3()
    this.cornerTimer = 0
    // 같은 모서리를 왔다 갔다 하는지 보기 (turnCorner)
    this.edgeHold = false
    this.edgeF = 0
    this.edgeS = 0
    this.edgeLook = new THREE.Vector3()
    this.edges = []
    this.crawled = 0 // 기어간 거리
    this.wound = 0 // 감긴 각도 (라디안)
    this.reset()
  }

  reset() {
    this.pos.copy(this.world.start)
    this.vel.set(0, 0, 0)
    this.normal.set(0, 1, 0)
    this.onSurface = true
    this.cornerTimer = 0
    this.clearEdges()
    this.ink = CONFIG.ink.charges
    for (const a of this.arms) {
      a.state = 'idle'
      a.tip.copy(this.pos)
    }
    this.zipArm = null
    this.slingTime = 0
    this.slingCharge = 0
  }

  attachedArms() {
    return this.arms.filter((a) => a.state === 'attached')
  }

  speed() {
    return this.vel.length()
  }

  // ── 조준: 카메라 앞쪽 원뿔 안에서 붙기 좋은 지점 찾기
  updateAim(cam) {
    const phys = this.world.phys
    phys.prepare(this.pos, A.reach + 5)
    for (const arm of this.arms) {
      arm.hasAim = false
      let best = -Infinity
      for (let yi = -3; yi <= 3; yi++) {
        for (let pi = -2; pi <= 2; pi++) {
          const yaw = (arm.side * A.sideBias + (yi / 3) * A.coneYaw) * DEG
          const pitch = (A.upBias + (pi / 2) * A.conePitch) * DEG
          _v.copy(cam.forward)
            .addScaledVector(cam.right, Math.tan(yaw))
            .addScaledVector(cam.up, Math.tan(pitch))
            .normalize()
          if (!phys.raycast(this.pos, _v, A.reach, _hit)) continue
          if (_hit.dist < A.minReach) continue
          // 점수: 조준 중심에 가깝고, 위쪽이고, 적당한 거리
          let score = -Math.abs(yi) * 0.35 - Math.abs(pi) * 0.25
          score += THREE.MathUtils.clamp((_hit.point.y - this.pos.y) / 30, -0.6, 0.8)
          score -= Math.abs(_hit.dist - 26) / 40
          // 모서리 가까운 점은 조금 더 좋게 (붙는 맛)
          if (phys.edgeDist(_hit) < 3) score += 0.15
          if (score > best) {
            best = score
            arm.hasAim = true
            arm.aim.copy(_hit.point)
            arm.aimNormal.copy(_hit.normal)
          }
        }
      }
    }
  }

  update(dt, input, cam) {
    this.time += dt
    this.events.length = 0
    this.stickCooldown = Math.max(0, this.stickCooldown - dt)

    // ── 이동 입력 (카메라 기준)
    let fwd = (input.down.has('KeyW') ? 1 : 0) - (input.down.has('KeyS') ? 1 : 0)
    let side = (input.down.has('KeyD') ? 1 : 0) - (input.down.has('KeyA') ? 1 : 0)
    // 터치 조이스틱이 움직이면 그 값을 씀 (조금만 기울이면 천천히)
    if (input.stickX || input.stickY) {
      fwd = input.stickY
      side = input.stickX
    }
    const move = new THREE.Vector3()
    if (fwd || side) {
      move.addScaledVector(cam.forward, fwd).addScaledVector(cam.right, side)
      if (move.lengthSq() > 1) move.normalize()
    }
    const shift = input.down.has('ShiftLeft') || input.down.has('ShiftRight')
    this.moveF = fwd
    this.moveS = side
    this.lastCamForward = cam.forward

    this.updateAim(cam)

    // ── 팔 버튼
    for (const arm of this.arms) {
      if (input.armPressed(arm.side) && (arm.state === 'idle' || arm.state === 'retract')) this.shootArm(arm, cam)
      if (input.armReleased(arm.side)) this.releaseArm(arm, true)
    }

    // ── Space: 당겨 날기 > 점프 > 먹물
    if (input.pressed.has('Space')) {
      const att = this.attachedArms()
      if (att.length && !this.zipArm) {
        this.zipArm = att.sort((a, b) => b.attachedAt - a.attachedAt)[0]
        for (const a of att) if (a !== this.zipArm) this.releaseArm(a, false)
        this.events.push({ type: 'zip', pos: this.pos.clone() })
      } else if (this.onSurface) {
        this.vel.copy(this.normal).multiplyScalar(P.jumpOff).addScaledVector(UP, P.jumpUp).addScaledVector(move, 6)
        this.leaveSurface()
        this.events.push({ type: 'jump', pos: this.pos.clone(), normal: this.normal.clone() })
      } else if (this.ink > 0) {
        this.ink--
        const dir = move.lengthSq() ? move.clone() : cam.forward.clone()
        this.vel.addScaledVector(dir, CONFIG.ink.boost)
        if (this.vel.y < 4) this.vel.y = 4
        this.events.push({ type: 'ink', pos: this.pos.clone(), dir })
      }
    }

    this.diving = shift && !this.onSurface && !this.attachedArms().length

    // ── 팔 움직임 (날아감 / 돌아옴)
    for (const arm of this.arms) this.updateArm(arm, dt)

    // ── 새총 충전
    const att = this.attachedArms()
    const S = CONFIG.sling
    if (att.length === 2 && !this.zipArm) {
      this.slingTime += dt
      this.slingCharge = THREE.MathUtils.clamp((this.slingTime - S.armDelay) / S.chargeTime, 0, 1)
    } else {
      this.slingTime = 0
      this.slingCharge = 0
    }

    // ── 몸 움직임
    const steps = Math.max(1, Math.ceil((this.speed() * dt) / (P.radius * 0.7)))
    const h = dt / steps
    for (let i = 0; i < steps; i++) this.step(h, move, shift, cam)

    // 수면 위로는 못 나감
    const top = CONFIG.world.surfaceY - P.radius
    if (this.pos.y > top) {
      this.pos.y = top
      if (this.vel.y > 0) this.vel.y *= -0.2
    }
    const lim = this.world.bounds
    this.pos.x = THREE.MathUtils.clamp(this.pos.x, -lim, lim)
    this.pos.z = THREE.MathUtils.clamp(this.pos.z, -lim, lim)
    if (this.pos.y < -20) this.reset()
  }

  step(dt, move, shift, cam) {
    const att = this.attachedArms()

    // 당겨 날기
    if (this.zipArm) {
      const arm = this.zipArm
      _v.subVectors(arm.anchor, this.pos)
      const d = _v.length()
      _v.divideScalar(d || 1)
      this.vel.lerp(_v.clone().multiplyScalar(CONFIG.zip.pullSpeed), Math.min(1, dt * 10))
      this.pos.addScaledVector(this.vel, dt)
      arm.length = Math.min(arm.length, d)
      if (d < CONFIG.zip.doneDist) {
        // 고정점을 지나 앞으로 튀어 나감
        _v2.copy(cam.forward).setY(0).normalize()
        this.vel.copy(_v).multiplyScalar(CONFIG.zip.launch * 0.5).addScaledVector(_v2, CONFIG.zip.launch * 0.6)
        this.vel.y += CONFIG.zip.up
        this.releaseArm(arm, false)
        this.zipArm = null
        this.events.push({ type: 'launch', pos: this.pos.clone(), dir: this.vel.clone().normalize() })
      }
      this.collide(dt)
      return
    }

    // 새총 당김
    if (att.length === 2 && this.slingCharge > 0) {
      const mid = _v.addVectors(att[0].anchor, att[1].anchor).multiplyScalar(0.5)
      const target = _v2.copy(mid).addScaledVector(cam.forward, -CONFIG.sling.pullBack * this.slingCharge - 2)
      // 임계 감쇠 스프링
      const k = 40
      const c = 2 * Math.sqrt(k)
      _n.subVectors(target, this.pos).multiplyScalar(k).addScaledVector(this.vel, -c)
      this.vel.addScaledVector(_n, dt)
      this.pos.addScaledVector(this.vel, dt)
      this.collide(dt)
      return
    }

    if (this.onSurface) {
      // 벽·천장·바닥 어디든 기어가기
      const speed = shift ? P.crawlSprint : P.crawlSpeed
      // 벽을 정면으로 보면 '앞'이 벽 속으로 향하므로 카메라 '위'를 섞어 W = 벽 오르기.
      // 벽을 등지면(모서리를 넘어갈 때) 반대로 '아래'를 섞어 W = 계속 앞으로(벽 타고 내려감).
      const nrm = this.normal
      // (위아래 각도는 쓰지 않음: 섞으면 약 38° 위·아래를 볼 때 앞뒤가 뒤집히는 지점이 생김)
      const f = surfaceForward(cam.forward, nrm, _v)
      if (f.lengthSq() > 1e-6) f.normalize()
      // 오른쪽 = 앞 × 면 방향 (카메라 오른쪽을 면에 눕히면 옆면에서 길이가 0이 되어 뒤집힘)
      const r = _v2.crossVectors(f, nrm)
      // 카메라 기준으로 가면 방금 넘은 모서리로 되돌아가게 될 때만(처마 밑 등),
      // 잠깐 동안 모서리와 함께 돌려 둔 방향 기준을 씀
      if (!this.moveF && !this.moveS) {
        this.cornerTimer = 0
        this.clearEdges()
      }
      // 같은 모서리로 또 되돌아왔으면 빙빙 돌지 않고 멈춤. 입력을 떼거나 시점을 돌리면 풀림
      if (this.edges.length && (Math.abs(this.edgeF - this.moveF) > 0.3 || Math.abs(this.edgeS - this.moveS) > 0.3 || this.edgeLook.dot(f3(cam)) < 0.95)) this.clearEdges()
      if (this.cornerTimer > 0) {
        this.cornerTimer -= dt
        f.copy(this.crawlF)
        r.copy(this.crawlR)
      } else {
        this.crawlF.copy(f)
        this.crawlR.copy(r)
      }
      const want = _n.copy(f).multiplyScalar(this.moveF).addScaledVector(r, this.moveS)
      if (want.lengthSq() > 1e-6 && !this.edgeHold) want.normalize().multiplyScalar(speed)
      else want.set(0, 0, 0)
      const wantSaved = _pt.copy(want)
      const tang = _v2.copy(this.vel).addScaledVector(nrm, -this.vel.dot(nrm))
      tang.lerp(wantSaved, Math.min(1, (P.crawlAccel * dt) / Math.max(1, tang.distanceTo(wantSaved))))
      this.vel.copy(tang)
      this.pos.addScaledVector(this.vel, dt)
      this.crawled += this.vel.length() * dt
      // 표면에 다시 붙이기 (모서리를 감아 돎)
      const d = this.world.phys.nearest(this.pos, P.radius + 0.9, _pt, _n)
      if (d < 0) {
        this.leaveSurface()
      } else {
        // 면이 바뀌면(모서리) 속도도 같이 돌려서 멈추지 않고 감아 돎
        if (this.normal.dot(_n) < 0.9999) {
          // 감긴 각도: 볼록한 모서리를 넘으면 +, 오목한 구석이면 −. 한 물체를 한 바퀴 돌면 360°
          const bend = Math.sign(_pt2.subVectors(_n, this.normal).dot(this.vel))
          this.wound += bend * Math.acos(THREE.MathUtils.clamp(this.normal.dot(_n), -1, 1))
          _q.setFromUnitVectors(this.normal, _n)
          this.vel.applyQuaternion(_q)
          this.crawlF.applyQuaternion(_q)
          this.crawlR.applyQuaternion(_q)
          if (this.normal.dot(_n) < 0.995 && (this.moveF || this.moveS)) this.turnCorner(_n, cam)
        }
        this.normal.copy(_n)
        this.pos.copy(_pt).addScaledVector(_n, P.radius)
      }
      this.collide(dt, true)
      return
    }

    // ── 공중
    let g = P.gravity
    if (Math.abs(this.vel.y) < P.apexBand && !att.length) g *= P.apexGravityScale
    if (this.diving) g *= P.diveGravity
    this.vel.y -= g * dt

    if (att.length) {
      // 스윙 중 WASD로 펌프
      _v.copy(move).setY(0)
      this.vel.addScaledVector(_v, A.pump * dt)
      for (const arm of att) {
        // 고무줄처럼: 길수록 빨리 줄어들고 restLength 근처에선 멈춤 (처음부터 짧게 붙었으면 그대로)
        if (arm.length > A.restLength) {
          const rate = Math.min(A.reelMax, A.reel + (arm.length - A.restLength) * A.reelElastic)
          arm.length = Math.max(A.restLength, arm.length - rate * dt)
        }
        // 고정점보다 아래를 지날 때 진행 방향으로 살짝 밀어 줌
        if (this.pos.y < arm.anchor.y) {
          _v2.copy(this.vel).setY(0)
          if (_v2.lengthSq() > 1) this.vel.addScaledVector(_v2.normalize(), A.swingAssist * dt)
        }
      }
    } else {
      _v.copy(move).setY(0)
      this.vel.addScaledVector(_v, P.airControl * dt)
    }
    // 물 저항: 평소엔 약하게, 아주 빠르면 강하게 (새총 후 끝없이 날아가지 않게)
    const over = Math.max(0, this.vel.length() - P.dragFreeSpeed)
    const drag = (att.length ? 0 : P.airDrag) + over * P.highSpeedDrag
    this.vel.multiplyScalar(Math.max(0, 1 - drag * dt))

    this.applyCurrents(dt)

    const sp = this.vel.length()
    if (sp > P.maxSpeed) this.vel.multiplyScalar(P.maxSpeed / sp)

    this.pos.addScaledVector(this.vel, dt)

    // 팔 길이 제약 (줄이 팽팽할 때)
    for (const arm of att) {
      _v.subVectors(this.pos, arm.anchor)
      const d = _v.length()
      if (d > arm.length) {
        _v.divideScalar(d)
        this.pos.copy(arm.anchor).addScaledVector(_v, arm.length)
        const radial = this.vel.dot(_v)
        if (radial > 0) this.vel.addScaledVector(_v, -radial)
      }
    }

    this.collide(dt)
  }

  // 모서리를 넘어 새 면(n)에 왔을 때. this.vel은 이미 새 면 쪽으로 돌려져 있음
  turnCorner(n, cam) {
    if (!this.edges.length) {
      this.edgeF = this.moveF
      this.edgeS = this.moveS
      this.edgeLook.copy(f3(cam))
    }
    // 입력과 시점이 그대로인데 한 바퀴(약 360°)를 감아 거의 제자리로 왔으면 멈춤.
    // 벽을 넘어가는 보통 움직임은 볼록·오목한 모서리가 상쇄되어 걸리지 않음
    const circled = (e) =>
      Math.abs(this.wound - e.wound) > 5.2 && e.n.dot(n) > 0.6 && e.pos.distanceTo(this.pos) < 0.5 * (this.crawled - e.crawled) + 0.3
    if (this.edges.some(circled)) {
      this.edgeHold = true
      this.cornerTimer = 0
      this.vel.set(0, 0, 0)
      return
    }
    this.edges.push({ crawled: this.crawled, wound: this.wound, pos: this.pos.clone(), n: n.clone() })
    if (this.edges.length > 40) this.edges.shift()

    // 새 면에서 카메라 기준 방향이 방금 넘은 모서리로 되돌아가면(처마 밑 등) 잠깐 지금 방향을 유지.
    // 아니면 바로 카메라 기준으로 감 (모서리마다 방향을 유지하면 기둥을 끝없이 돎)
    const f = surfaceForward(cam.forward, n, new THREE.Vector3())
    if (f.lengthSq() > 1e-6) f.normalize()
    const want = new THREE.Vector3().crossVectors(f, n).multiplyScalar(this.moveS).addScaledVector(f, this.moveF)
    if (want.dot(this.vel) >= -0.1 * want.length() * this.vel.length()) this.cornerTimer = 0
    else if (this.cornerTimer <= 0) this.cornerTimer = 0.7
  }

  collide(dt, crawling = false) {
    const hits = this.world.phys.resolve(this.pos, P.radius, _n)
    if (!hits) return
    const into = this.vel.dot(_n)
    if (into < 0) this.vel.addScaledVector(_n, -into)
    if (crawling || this.zipArm) return
    if (this.stickCooldown > 0) return
    // 어딘가 닿으면 빨판으로 붙음
    const impact = -into
    this.onSurface = true
    this.normal.copy(_n)
    for (const arm of this.arms) if (arm.state === 'attached' || arm.state === 'shooting') this.releaseArm(arm, false)
    this.slingTime = 0
    this.slingCharge = 0
    this.ink = CONFIG.ink.charges
    this.events.push({ type: 'land', pos: this.pos.clone(), normal: _n.clone(), impact })
  }

  leaveSurface() {
    this.onSurface = false
    this.clearEdges()
    this.stickCooldown = 0.25
  }

  clearEdges() {
    this.edgeHold = false
    this.edges.length = 0
  }

  applyCurrents(dt) {
    this.inCurrent = 0
    const C = CONFIG.current
    for (const cur of this.world.currents) {
      const pts = cur.points
      const n = cur.loop ? pts.length : pts.length - 1
      for (let i = 0; i < n; i++) {
        const a = pts[i]
        const b = pts[(i + 1) % pts.length]
        _v.subVectors(b, a)
        const len = _v.length()
        _v.divideScalar(len)
        const t = THREE.MathUtils.clamp(_v2.subVectors(this.pos, a).dot(_v), 0, len)
        _pt.copy(a).addScaledVector(_v, t)
        const dist = _pt.distanceTo(this.pos)
        if (dist > C.radius) continue
        const along = this.vel.dot(_v)
        const w = 1 - dist / C.radius
        if (along < C.maxBoostSpeed) this.vel.addScaledVector(_v, C.force * w * dt)
        // 가운데로 살짝 끌어당김
        this.vel.addScaledVector(_v2.subVectors(_pt, this.pos), 3 * w * dt)
        this.inCurrent = Math.max(this.inCurrent, w)
      }
    }
  }

  shootArm(arm, cam) {
    arm.state = 'shooting'
    arm.travel = 0
    arm.tip.copy(this.pos)
    if (arm.hasAim) {
      arm.miss = false
      arm.anchor.copy(arm.aim)
      arm.anchorNormal.copy(arm.aimNormal)
      arm.target = arm.aim.distanceTo(this.pos)
    } else {
      // 닿는 곳이 없으면 허공에 뻗었다가 돌아옴
      arm.miss = true
      _v.copy(cam.forward).addScaledVector(cam.right, arm.side * 0.4).addScaledVector(cam.up, 0.5).normalize()
      arm.anchor.copy(this.pos).addScaledVector(_v, A.reach * 0.6)
      arm.target = A.reach * 0.6
    }
    this.events.push({ type: 'shoot', side: arm.side })
  }

  releaseArm(arm, byPlayer) {
    if (arm.state === 'attached') {
      const others = this.attachedArms().filter((a) => a !== arm)
      // 새총 발사
      if (byPlayer && others.length === 1 && this.slingCharge >= CONFIG.sling.minCharge) {
        const S = CONFIG.sling
        const dir = this.lastCamForward ? this.lastCamForward.clone() : _v.subVectors(arm.anchor, this.pos).normalize()
        this.vel.copy(dir).multiplyScalar(THREE.MathUtils.lerp(S.minLaunch, S.maxLaunch, this.slingCharge))
        this.events.push({ type: 'sling', pos: this.pos.clone(), dir, charge: this.slingCharge })
        arm.state = 'retract'
        arm.t = 0
        others[0].state = 'retract'
        others[0].t = 0
        this.slingTime = 0
        this.slingCharge = 0
        return
      }
      // 올라가는 중에 놓으면 더 높이
      if (byPlayer && !others.length && this.vel.y > 0) {
        this.vel.multiplyScalar(A.releaseBoost)
        this.vel.y += A.releaseUp
        this.events.push({ type: 'release', pos: this.pos.clone() })
      }
      if (this.zipArm === arm) this.zipArm = null
    }
    if (arm.state !== 'idle') {
      arm.state = 'retract'
      arm.t = 0
    }
  }

  updateArm(arm, dt) {
    if (arm.state === 'shooting') {
      arm.travel += A.shootSpeed * dt
      const k = Math.min(1, arm.travel / arm.target)
      arm.tip.lerpVectors(this.pos, arm.anchor, k)
      if (k >= 1) {
        if (arm.miss) {
          arm.state = 'retract'
          arm.t = 0
        } else {
          arm.state = 'attached'
          arm.attachedAt = this.time
          arm.length = Math.max(A.minLength, this.pos.distanceTo(arm.anchor) * A.attachTighten)
          if (this.onSurface) {
            this.leaveSurface()
            this.stickCooldown = 0.35
          }
          this.ink = CONFIG.ink.charges
          this.events.push({ type: 'attach', point: arm.anchor.clone(), normal: arm.anchorNormal.clone(), side: arm.side })
        }
      }
    } else if (arm.state === 'attached') {
      arm.tip.copy(arm.anchor)
    } else if (arm.state === 'retract') {
      arm.t += dt
      arm.tip.lerp(this.pos, Math.min(1, dt * 14))
      if (arm.t > 0.25) arm.state = 'idle'
    } else {
      arm.tip.copy(this.pos)
    }
  }
}
