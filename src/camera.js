import * as THREE from 'three'
import { CONFIG } from './config.js'

const C = CONFIG.camera
const _hit = { point: new THREE.Vector3(), normal: new THREE.Vector3(), dist: 0, box: null }
const _v = new THREE.Vector3()
const _d = new THREE.Vector3()
const _pivot = new THREE.Vector3()
const _alt = new THREE.Vector3()
const _up = new THREE.Vector3()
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
    this.tight = 0
    this.evade = 0
    this.updateBasis()
  }

  updateBasis() {
    const cp = Math.cos(this.pitch)
    this.forward.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp).normalize()
    this.right.crossVectors(this.forward, new THREE.Vector3(0, 1, 0)).normalize()
    this.up.crossVectors(this.right, this.forward).normalize()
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

    // 사방이 막힌 정도 (0 트임 ~ 1 갇힘): 문어 둘레 8방향에 가까운 벽이 몇 개인지.
    // 카메라 방향과 상관없는 값이라 화면을 돌려도 흔들리지 않음.
    // 갇힌 곳에서는 아래의 '면 바깥으로 밀기·위로 비켜 가기'를 끄고 마우스 방향 그대로 도는 단순한 카메라로
    // (켜져 있으면 벽마다 자리가 순간이동해서 화면이 마구 돌아감)
    let blocked = 0
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4
      if (this.world.phys.raycast(player.pos, _d.set(Math.cos(a), 0, Math.sin(a)), C.tightRange, _hit)) blocked++
    }
    const tightTo = THREE.MathUtils.smoothstep(blocked, 3, 6)
    this.tight = THREE.MathUtils.lerp(this.tight, tightTo, 1 - Math.exp(-5 * dt))
    const open = 1 - this.tight

    // 기준점: 붙어 있으면 면에서 조금 띄움 (기준점이 벽 속이면 광선이 벽 안쪽에 맞아 확 당겨짐)
    const pivot = _pivot.copy(this.target).addScaledVector(this.surfN, 0.8 * this.wallK)
    const want = _v.copy(pivot).addScaledVector(this.forward, -dist).addScaledVector(this.up, C.height)

    // 붙은 면 뒤(건물 속)로 카메라가 가지 않게 면 바깥으로 밀어냄
    // 바닥·지붕에 서서 올려다보면 카메라가 바닥 위로 밀려 올라가므로, 그때는 시선만 위로(groundLook)
    // 벽에 붙어 가파르게 내려다볼 때는 밀지 않음: 밀린 카메라가 문어 바로 위를 지나가며 화면이 뒤집힘
    const steep = THREE.MathUtils.smoothstep(-this.pitch, 0.45, 0.85) * this.wallK * (1 - Math.max(0, this.surfN.y))
    let floorPush = false
    if (this.wallK > 0.01) {
      const s = _d.subVectors(want, pivot).dot(this.surfN)
      if (s < C.wallClear) {
        want.addScaledVector(this.surfN, (C.wallClear - s) * this.wallK * open * (1 - steep))
        floorPush = this.surfN.y > 0.6
      }
    }
    // 바닥에서 올려다볼 때: 카메라를 문어 바로 밑이 아니라 수평으로 뒤쪽, 바닥 조금 위에 둠
    // (문어가 화면 아래에 보이고, 시선은 위로)
    if (floorPush && this.pitch > 0.2) {
      const k = THREE.MathUtils.clamp((this.pitch - 0.2) / 0.5, 0, 1) * open
      const low = _alt.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)).multiplyScalar(dist * 0.85)
      low.add(pivot).addScaledVector(this.surfN, 0.6)
      want.lerp(low, k)
    }

    // 다른 건물에 가리면 당겨 오되, 너무 가까우면 위로 비켜 감
    const dir = _d.subVectors(want, pivot)
    const len = dir.length()
    dir.divideScalar(len)
    let wantDist = len
    // 올려다보는데 카메라 뒤(아래)가 바닥·지붕에 막힘: 위로 비켜 가지 말고(그러면 도로 내려다보게 됨)
    // 바닥에 붙은 채로 올려다봄 → 아래 lookAt에서 시선을 forward 쪽으로
    let groundLook = floorPush && this.pitch > 0.2
    // (근처 목록은 같은 프레임에 player.updateAim이 골라 둔 것을 씀)
    if (this.world.phys.raycast(pivot, dir, len, _hit)) {
      wantDist = Math.max(Math.min(0.8, _hit.dist * 0.6), _hit.dist - 0.6)
      groundLook ||= this.pitch > 0.2 && _hit.normal.y > 0.6
    }
    this.groundK = THREE.MathUtils.lerp(this.groundK ?? 0, groundLook ? THREE.MathUtils.clamp((this.pitch - 0.2) / 0.5, 0, 1) : 0, 1 - Math.exp(-8 * dt))
    // 위로 비켜 가기: 갑자기 옮기지 않고 부드럽게 (evade 0~1). 갇힌 곳에서는 하지 않음
    _up.set(0, 1, 0).lerp(this.surfN, this.wallK)
    _alt.copy(dir).multiplyScalar(0.5).addScaledVector(_up, 1).normalize()
    const evadeTo =
      wantDist < C.minDist && !groundLook && this.tight < 0.5 && steep < 0.5 && !this.world.phys.raycast(pivot, _alt, C.minDist + 1, _hit) ? 1 : 0
    this.evade = THREE.MathUtils.lerp(this.evade, evadeTo, 1 - Math.exp(-6 * dt))
    if (this.evade > 0.01) {
      dir.lerp(_alt, this.evade * open).normalize()
      // 바뀐 방향으로 다시 벽까지 거리를 잼
      wantDist = THREE.MathUtils.lerp(len, C.minDist + 0.5, this.evade)
      if (this.world.phys.raycast(pivot, dir, wantDist + 0.6, _hit)) wantDist = Math.max(Math.min(0.8, _hit.dist * 0.6), _hit.dist - 0.6)
    }
    // 가까워질 땐 바로(벽 뚫림 방지), 멀어질 땐 천천히 (확 줌인·줌아웃 깜빡임 방지)
    if (wantDist < this.curDist) this.curDist = wantDist
    else this.curDist = THREE.MathUtils.lerp(this.curDist, wantDist, 1 - Math.exp(-C.recover * dt))
    want.copy(pivot).addScaledVector(dir, this.curDist)

    this.camera.position.copy(want)
    // 흔들림
    if (this.shake > 0) {
      const s = this.shake * this.shake * 0.6
      this.camera.position.x += (Math.random() - 0.5) * s
      this.camera.position.y += (Math.random() - 0.5) * s
      this.shake = Math.max(0, this.shake - dt * 2.5)
    }
    // 보는 점: 문어보다 조금 위. 카메라가 당겨진 만큼 같이 줄여야 가까워져도 보는 각도가 그대로임
    _look.copy(pivot).addScaledVector(this.up, C.height * 0.35 * Math.min(1, this.curDist / len))
    // 바닥에 막혀 카메라가 문어 가까이 당겨졌을 때도 마우스로 정한 방향(위)을 보게
    if (this.groundK > 0.001) _look.lerp(_alt.copy(this.camera.position).addScaledVector(this.forward, dist), this.groundK)
    // 화면 위쪽 기준을 세계 위(0,1,0)가 아니라 카메라 자신의 위(this.up)로:
    // 거의 바로 아래를 볼 때 세계 위를 기준으로 하면 카메라가 목표를 지나치는 순간 화면이 180° 뒤집힘
    this.camera.up.copy(this.up)
    this.camera.lookAt(_look)
    // 옆으로 돌 때 살짝 기울임
    const lateral = player.vel.dot(this.right)
    this.roll = THREE.MathUtils.lerp(this.roll, THREE.MathUtils.clamp(-lateral / 120, -0.18, 0.18), 1 - Math.exp(-4 * dt))
    this.camera.rotateZ(this.roll)

    const fov = THREE.MathUtils.lerp(C.fov, C.fovFast, fast * fast)
    this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, fov, 1 - Math.exp(-5 * dt))
    this.camera.updateProjectionMatrix()
  }
}
