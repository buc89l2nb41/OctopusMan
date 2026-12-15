import * as THREE from 'three'

const _h = new THREE.Vector3()
const _u = new THREE.Vector3()
const _x = new THREE.Vector3()

// 붙은 면 위에서 '앞' 방향. 카메라의 좌우 방향만 쓰고 위아래(pitch)는 쓰지 않음.
//  바닥·천장: 카메라가 보는 쪽 / 벽을 보면: 벽 위로 / 벽을 등지면: 벽 아래로 / 벽과 나란하면: 그쪽으로
// 카메라 방향을 그냥 면에 눕히면, 벽을 정면으로 보거나 등질 때 길이가 0이 되어
// 마우스를 조금만 움직여도 방향이 홱홱 뒤집힘(문어가 마구 돎). 이 식은 수직 벽에서 길이가 언제나 1.
export function surfaceForward(camForward, normal, out) {
  _h.copy(camForward).setY(0)
  if (_h.lengthSq() < 1e-6) _h.set(0, 0, 1)
  _h.normalize()
  const into = _h.dot(normal)
  _u.set(0, 1, 0).addScaledVector(normal, -normal.y)
  return out.copy(_h).addScaledVector(normal, -into).addScaledVector(_u, -into)
}

// 몸의 위(up)가 어디를 향하든, 몸의 오른쪽이 화면 오른쪽에 오는 앞 방향.
// 똑바로 서면 카메라가 보는 쪽, 거꾸로 매달리면 카메라를 마주 봄
export function sidedForward(camForward, up, out) {
  _h.set(-camForward.z, 0, camForward.x) // 카메라 오른쪽 = 앞 × 위
  if (_h.lengthSq() < 1e-6) _h.set(-1, 0, 0)
  return out.crossVectors(up, _h.normalize())
}

// 몸의 앞 방향을 기억해 두고, 원하는 방향으로 정해진 빠르기 안에서만 돌림.
// want가 up과 거의 나란해 방향을 알 수 없으면(길이가 짧으면) 돌리지 않고 지금 방향을 지킴.
const MAX_TURN = 7 // rad/s
export class Heading {
  constructor() {
    this.dir = new THREE.Vector3(0, 0, 1)
    this.up = new THREE.Vector3(0, 1, 0)
    this.q = new THREE.Quaternion()
  }

  update(dt, up, want) {
    // 위 방향이 바뀐 만큼 앞 방향도 같이 돌림
    this.q.setFromUnitVectors(this.up, up)
    this.dir.applyQuaternion(this.q)
    this.up.copy(up)
    this.dir.addScaledVector(up, -this.dir.dot(up)).normalize()

    _h.copy(want).addScaledVector(up, -want.dot(up))
    const len = _h.length()
    const trust = THREE.MathUtils.smoothstep(len, 0.15, 0.5)
    if (trust > 0) {
      _h.divideScalar(len)
      const angle = Math.atan2(_x.crossVectors(this.dir, _h).dot(up), this.dir.dot(_h))
      const turn = angle * (1 - Math.exp(-12 * trust * dt))
      const max = MAX_TURN * dt
      this.dir.applyAxisAngle(up, THREE.MathUtils.clamp(turn, -max, max))
    }
    return this.dir
  }
}
