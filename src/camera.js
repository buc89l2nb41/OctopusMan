import * as THREE from 'three'
import { CONFIG } from './config.js'

const C = CONFIG.camera
const _hit = { point: new THREE.Vector3(), normal: new THREE.Vector3(), dist: 0, box: null }
const WORLD_UP = new THREE.Vector3(0, 1, 0)
const WHISKERS = [-0.45, -0.3, -0.15, 0.15, 0.3, 0.45] // 옆 광선 각도 (라디안)
const WHISKER_MAX = 0.6 // 이 각도에서는 영향 0
const _d = new THREE.Vector3()
const _pivot = new THREE.Vector3()
const _alt = new THREE.Vector3()
const _look = new THREE.Vector3()

// 3인칭 따라가는 카메라. 마우스로 돌리고, 빠를수록 시야가 넓어짐.
export class FollowCamera {
  constructor(camera, world) {
    this.camera = camera
    this.world = world
    this.yaw = Math.PI
    this.pitch = -0.35
    this.forward = new THREE.Vector3()
    this.right = new THREE.Vector3()
    this.up = new THREE.Vector3()
    this.target = new THREE.Vector3()
    this.shake = 0
    this.roll = 0
    this.near = []
    this.wallK = 0
    this.surfN = new THREE.Vector3(0, 1, 0)
    this.curDist = C.distance
    this.lift = 0
    this.updateBasis()
  }

  updateBasis() {
    const cp = Math.cos(this.pitch)
    this.forward.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp).normalize()
    this.right.crossVectors(this.forward, new THREE.Vector3(0, 1, 0)).normalize()
    this.up.crossVectors(this.right, this.forward).normalize()
  }

  // from에서 dir로 max까지 갈 때 벽에서 0.35 m 떨어져 멈추는 거리
  clearDist(from, dir, max) {
    if (!this.world.phys.raycast(from, dir, max + 1.5, _hit)) return max
    const gap = Math.min(1.5, 0.35 / Math.max(0.01, Math.abs(_hit.normal.dot(dir))))
    return Math.min(max, Math.max(0.3 * Math.min(1, _hit.dist), _hit.dist - gap))
  }

  kick(amount) {
    this.shake = Math.min(1, this.shake + amount)
  }

  update(dt, input, player) {
    // 위·아래 끝에 가까울수록 좌우 회전을 느리게: 수직에 가까우면 좌우로 돌릴 때 화면 전체가 팽이처럼 돎
    const edge = this.pitch < 0 ? this.pitch / C.pitchMin : this.pitch / C.pitchMax
    const yawK = THREE.MathUtils.lerp(1, C.edgeYaw, THREE.MathUtils.smoothstep(edge, 0.5, 1))
    this.yaw -= input.mouseDX * C.sensitivity * yawK
    this.pitch -= input.mouseDY * C.sensitivity
    // 키보드로도 돌리기
    if (input.down.has('ArrowLeft')) this.yaw += 2.2 * yawK * dt
    if (input.down.has('ArrowRight')) this.yaw -= 2.2 * yawK * dt
    if (input.down.has('ArrowUp')) this.pitch += 1.6 * dt
    if (input.down.has('ArrowDown')) this.pitch -= 1.6 * dt
    // 실제 시선은 pitch보다 약 10° 더 아래를 봄. 수직까지 가면 화면이 돌거나 뒤집히므로 그 전에 멈춤
    this.pitch = THREE.MathUtils.clamp(this.pitch, C.pitchMin, C.pitchMax)
    this.updateBasis()

    this.target.lerp(player.pos, 1 - Math.exp(-C.follow * 2 * dt))
    const speed = player.speed()
    const fast = THREE.MathUtils.clamp(speed / C.fovSpeed, 0, 1)
    const dist = C.distance * (1 + fast * 0.25)
    // 붙은 면(벽·천장·바닥) 쪽 정보: 부드럽게 바뀌게
    this.wallK = THREE.MathUtils.lerp(this.wallK, player.onSurface ? 1 : 0, 1 - Math.exp(-6 * dt))
    if (player.onSurface) this.surfN.lerp(player.normal, 1 - Math.exp(-8 * dt)).normalize()

    // ── 규칙: 보는 방향은 마우스(yaw·pitch)로만 정해지고, 벽은 카메라 '자리'만 바꿉니다.
    // 예전에는 벽에 밀린 카메라가 문어를 계속 바라보게 해서, 문어 뒤에 벽이 있으면
    // 카메라가 문어 위나 앞으로 넘어가며 화면이 마구 돌았음. 벽 때문에 시선을 돌리는 코드는 넣지 말 것.

    // 기준점: 붙어 있으면 면에서 조금 띄움 (기준점이 벽 속이면 광선이 벽 안쪽에 맞아 확 당겨짐)
    const pivot = _pivot.copy(this.target).addScaledVector(this.surfN, 0.8 * this.wallK)
    const off = _d.copy(this.forward).multiplyScalar(-dist).addScaledVector(this.up, C.height)
    // 시선: 문어보다 조금 위를 보는 방향 (트인 곳에서 문어가 화면 가운데 조금 아래에 옴)
    const view = _look.copy(off).negate().addScaledVector(this.up, C.height * 0.35).normalize()

    // 바닥·지붕에서 올려다볼 때: 카메라가 바닥에 막히므로, 문어 뒤쪽 바닥 조금 위에 두고 시선만 위로.
    // pitch와 붙은 면으로만 정해지므로 좌우로 돌려도 튀지 않음
    const floorK =
      THREE.MathUtils.clamp((this.pitch - 0.2) / 0.5, 0, 1) * this.wallK * THREE.MathUtils.smoothstep(this.surfN.y, 0.5, 0.8)
    if (floorK > 0) {
      _alt.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)).multiplyScalar(dist * 0.85).addScaledVector(this.surfN, 0.6)
      off.lerp(_alt, floorK)
      view.lerp(this.forward, floorK).normalize()
    }
    const len = off.length()
    const dir = off.divideScalar(len)

    // 벽에 가리면 같은 방향 그대로 당겨 옴. 옆으로 조금 비킨 광선도 같이 봐서
    // 벽이 시야 뒤로 들어오기 전에 미리 조금씩 당김 (모서리를 지날 때 확 줌인되지 않게)
    let wantDist = this.clearDist(pivot, dir, len)
    for (const a of WHISKERS) {
      const d = this.clearDist(pivot, _alt.copy(dir).applyAxisAngle(WORLD_UP, a), len)
      wantDist = Math.min(wantDist, THREE.MathUtils.lerp(d, len, Math.abs(a) / WHISKER_MAX))
    }
    // 가까워질 땐 바로(벽 뚫림 방지), 멀어질 땐 천천히
    if (wantDist < this.curDist) this.curDist = wantDist
    else this.curDist = THREE.MathUtils.lerp(this.curDist, wantDist, 1 - Math.exp(-C.recover * dt))

    // 많이 당겨지면 카메라를 조금 위로: 문어 머리 너머로 앞이 보이게 (천장이 있으면 그 아래까지만)
    const liftTo = C.closeLift * (1 - THREE.MathUtils.smoothstep(this.curDist, 1.2, 4))
    const room = liftTo > 0.01 ? this.clearDist(pivot, WORLD_UP, liftTo) : 0
    this.lift = Math.min(THREE.MathUtils.lerp(this.lift, liftTo, 1 - Math.exp(-10 * dt)), liftTo > 0.01 ? room : Infinity)
    pivot.y += this.lift
    const d = this.lift > 0.01 ? Math.min(this.curDist, this.clearDist(pivot, dir, this.curDist)) : this.curDist

    this.camera.position.copy(pivot).addScaledVector(dir, d)
    // 흔들림 (자리만)
    if (this.shake > 0) {
      const s = this.shake * this.shake * 0.6
      this.camera.position.x += (Math.random() - 0.5) * s
      this.camera.position.y += (Math.random() - 0.5) * s
      this.shake = Math.max(0, this.shake - dt * 2.5)
    }
    // 화면 위쪽 기준은 세계 위가 아니라 카메라 자신의 위(this.up)
    this.camera.up.copy(this.up)
    this.camera.lookAt(_alt.copy(this.camera.position).add(view))
    // 옆으로 돌 때 살짝 기울임
    const lateral = player.vel.dot(this.right)
    this.roll = THREE.MathUtils.lerp(this.roll, THREE.MathUtils.clamp(-lateral / 120, -0.18, 0.18), 1 - Math.exp(-4 * dt))
    this.camera.rotateZ(this.roll)

    const fov = THREE.MathUtils.lerp(C.fov, C.fovFast, fast * fast)
    this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, fov, 1 - Math.exp(-5 * dt))
    this.camera.updateProjectionMatrix()
  }
}
