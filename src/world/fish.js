import * as THREE from 'three'

// 물고기 떼 (P3): 어디서든 물고기가 보이도록 세 가지 떼가 있습니다.
//  1) 구역 떼: 구역마다 크게 원을 그리며 돎 (해초 숲, 배 무덤, 아치, 등대, 시내 위)
//  2) 거리 떼: 시내 건물 사이 거리를 따라 네모난 길을 돎 (지붕보다 낮게)
//  3) 따라오는 떼: 문어 둘레 16~32 m의 빈 물(맵 충돌로 확인)을 골라 옮겨 다님 → 어디 있든 근처에 한 떼
// 문어가 가까이 오면 흩어졌다 돌아옵니다. 전부 InstancedMesh 하나(그리기 1번). 충돌은 없음(장식).

// 작은 물고기 모양: 납작한 마름모 몸통 + 꼬리 (앞이 +z)
function fishGeometry() {
  const P = [
    // 몸통 위·아래 (마름모 두 장을 위아래로 살짝 부풀림)
    [0, 0, 0.5], [0, 0.18, 0], [0.09, 0, 0],
    [0, 0, 0.5], [-0.09, 0, 0], [0, 0.18, 0],
    [0, 0, 0.5], [0.09, 0, 0], [0, -0.14, 0],
    [0, 0, 0.5], [0, -0.14, 0], [-0.09, 0, 0],
    [0, 0.18, 0], [0, 0, -0.32], [0.09, 0, 0],
    [0, 0.18, 0], [-0.09, 0, 0], [0, 0, -0.32],
    [0, -0.14, 0], [0.09, 0, 0], [0, 0, -0.32],
    [0, -0.14, 0], [0, 0, -0.32], [-0.09, 0, 0],
    // 꼬리 (양면)
    [0, 0, -0.28], [0, 0.16, -0.5], [0, -0.16, -0.5],
    [0, 0, -0.28], [0, -0.16, -0.5], [0, 0.16, -0.5],
  ]
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(P.flat(), 3))
  g.computeVertexNormals()
  return g
}

// 1) 구역 떼. marker: 맵 표시 이름, 없으면 fallback 자리. r/rz: 도는 반지름, n: 마릿수
const ORBITS = [
  { marker: 'kelp_center', fallback: [-160, 60, 0], dy: 0, r: 40, rz: 110, n: 40, color: 0xd9f2a0, size: 1.1 },
  { marker: 'graveyard_center', fallback: [160, 30, 0], dy: 12, r: 45, rz: 100, n: 35, color: 0xffb36b, size: 1.3 },
  { marker: 'arches_center', fallback: [0, 20, -165], dy: 20, r: 110, rz: 35, n: 35, color: 0xc7a6ff, size: 1.0 },
  { marker: 'lighthouse_base', fallback: [0, 10, 165], dy: 70, r: 26, rz: 26, n: 30, color: 0xfff0c2, size: 0.9 },
  { marker: null, fallback: [0, 128, 0], dy: 0, r: 75, rz: 75, n: 30, color: 0x9fe8ff, size: 0.8 },
]

// 2) 거리 떼: 블록 사이 거리 한가운데(블록 중심 ± 반 칸)를 잇는 네모 길. 단위는 반 칸(st)
const STREETS = [
  { rect: [1, 1], y: 12, n: 40, color: 0x8fe3d0, size: 0.9, speed: 7 }, // 가운데 블록 둘레
  { rect: [1, 3], y: 28, n: 35, color: 0xffd36e, size: 1.0, speed: -6 }, // 남북으로 긴 고리
  { rect: [3, 1], y: 9, n: 35, color: 0xff9fb8, size: 0.85, speed: 6.5 }, // 동서로 긴 고리
]

// 3) 따라오는 떼
const FOLLOW = { n: 30, color: 0xbff4ff, size: 0.9 }

const _v = new THREE.Vector3()
const _n = new THREE.Vector3()

export class FishSchools {
  constructor(scene, world, quality = 1, surfaceY = 160) {
    this.world = world
    this.surfaceY = surfaceY
    const m = world.markers || {}
    const q = (n) => Math.max(8, Math.round(n * quality))
    this.schools = []
    ORBITS.forEach((s, i) => {
      const base = m[s.marker] ? m[s.marker].clone() : new THREE.Vector3(...s.fallback)
      base.y += s.dy
      this.schools.push({ ...s, type: 'orbit', center: base, n: q(s.n), dir: i % 2 ? 1 : -1, speed: 0.12 + (i % 3) * 0.03 })
    })
    // 시내 블록 표시가 있을 때만 거리 떼 (넓힌 맵·시내 맵)
    if (m.block_0_0 && m.block_1_1) {
      const c = m.block_1_1, st = (m.block_1_1.x - m.block_0_0.x) / 2
      for (const s of STREETS) {
        const hx = s.rect[0] * st, hz = s.rect[1] * st
        const pts = [[hx, hz], [-hx, hz], [-hx, -hz], [hx, -hz]].map(([x, z]) => new THREE.Vector3(c.x + x, s.y, c.z + z))
        this.schools.push({ ...s, type: 'path', pts, len: 4 * (hx + hz), n: q(s.n) })
      }
    }
    this.follow = { ...FOLLOW, type: 'follow', n: q(FOLLOW.n), anchor: null, target: new THREE.Vector3(), vel: new THREE.Vector3(), timer: 0 }
    this.schools.push(this.follow)

    const total = this.schools.reduce((a, s) => a + s.n, 0)
    // 깊이를 기록하지 않음: 먹선 효과(깊이 차이로 선을 그림)가 작은 물고기를 검은 줄로 그리지 않게.
    // 반투명 단계에서 그려서 건물 뒤에서는 제대로 가려짐.
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.1, flatShading: true, side: THREE.DoubleSide, transparent: true, depthWrite: false })
    this.mesh = new THREE.InstancedMesh(fishGeometry(), mat, total)
    this.mesh.frustumCulled = false
    this.mesh.castShadow = false
    scene.add(this.mesh)

    // 물고기마다: 떼 번호, 떼 안 자리(위상), 떼 안 위치 흔들림, 흩어짐 오프셋
    this.fish = []
    let s = 777
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647)
    this.rnd = rnd
    const col = new THREE.Color()
    let k = 0
    this.schools.forEach((sc, si) => {
      const narrow = sc.type === 'path' // 거리는 건물 사이라 좁게 모임
      for (let i = 0; i < sc.n; i++) {
        this.fish.push({
          si,
          phase: (i / sc.n) * 0.35 + rnd() * 0.05, // 떼가 길의 일부에 모여 있음
          off: new THREE.Vector3((rnd() - 0.5) * (narrow ? 5 : 10), (rnd() - 0.5) * (narrow ? 4 : 6), (rnd() - 0.5) * (narrow ? 5 : 10)),
          wob: rnd() * 6.28,
          scale: sc.size * 1.8 * (0.7 + rnd() * 0.6), // 몸길이 약 1~2.5 m (맵이 커서 작으면 점으로만 보임)
          flee: new THREE.Vector3(),
          prev: new THREE.Vector3(),
          has: false,
        })
        col.set(sc.color).offsetHSL((rnd() - 0.5) * 0.04, 0, (rnd() - 0.5) * 0.15)
        this.mesh.setColorAt(k++, col)
      }
    })
    this.mesh.instanceColor.needsUpdate = true
    this.time = 0
    this._m = new THREE.Matrix4()
    this._q = new THREE.Quaternion()
    this._p = new THREE.Vector3()
    this._s = new THREE.Vector3()
    this._d = new THREE.Vector3()
    this._look = new THREE.Matrix4()
    this._up = new THREE.Vector3(0, 1, 0)
  }

  // 빈 물인지: 맵 충돌면이 clear m 안에 없고, 바로 위가 트여 있음(큰 건물 속 한가운데를 걸러냄),
  // 바닥·수면에서 떨어져 있음
  _free(p, clear) {
    if (p.y < 4 || p.y > this.surfaceY - 8) return false
    const phys = this.world.phys
    if (!phys) return true
    if (phys.nearest(p, clear, _v, _n) >= 0) return false
    return !phys.raycast(p, _upDir, this.surfaceY - p.y, _hit)
  }

  // 따라오는 떼의 다음 목적지: 문어 둘레 16~32 m에서 빈 물을 찾음 (못 찾으면 그대로)
  // 카메라가 있으면 주로 카메라 앞쪽(문어 너머)에 두고, 카메라 코앞(화면을 가림)은 피함
  _pickTarget(octo, out) {
    const rnd = this.rnd
    const cam = this.cam
    const fwd = cam ? Math.atan2(octo.z - cam.z, octo.x - cam.x) : 0
    for (let t = 0; t < 12; t++) {
      const a = cam && t < 8 ? fwd + (rnd() - 0.5) * 2.6 : rnd() * 6.283
      const r = 16 + rnd() * 16
      out.set(octo.x + Math.cos(a) * r, octo.y - 6 + rnd() * 16, octo.z + Math.sin(a) * r)
      if (cam && out.distanceTo(cam) < 18) continue
      if (this._free(out, 6)) return true
    }
    return false
  }

  _updateFollow(dt, octo) {
    const f = this.follow
    if (!f.anchor) {
      f.anchor = new THREE.Vector3()
      if (!this._pickTarget(octo, f.anchor)) f.anchor.copy(octo).add(_v.set(0, 8, 20))
      f.target.copy(f.anchor)
      f.timer = 0
    }
    f.timer -= dt
    const far = f.anchor.distanceTo(octo)
    // 너무 멀어지면(빠른 스윙 등) 문어 근처 빈 물로 바로 옮김
    if (far > 80) {
      if (this._pickTarget(octo, _d0)) {
        f.anchor.copy(_d0)
        f.target.copy(_d0)
        f.vel.set(0, 0, 0)
        for (const fi of this.fish) if (this.schools[fi.si] === f) fi.has = false
      }
    }
    if (f.timer <= 0 || f.anchor.distanceTo(f.target) < 4 || f.target.distanceTo(octo) > 40) {
      if (this._pickTarget(octo, _d0)) f.target.copy(_d0)
      f.timer = 5 + this.rnd() * 4
    }
    // 목적지로 부드럽게 (멀수록 빠르게)
    _v.subVectors(f.target, f.anchor)
    const d = _v.length()
    const want = Math.min(22, 3 + d * 0.6)
    if (d > 0.01) _v.multiplyScalar(want / d)
    f.vel.lerp(_v, Math.min(1, dt * 1.5))
    f.anchor.addScaledVector(f.vel, dt)
  }

  update(dt, octoPos, camPos = null) {
    this.cam = camPos
    this.time += dt
    const t = this.time
    const p = this._p
    this._updateFollow(dt, octoPos)
    for (let i = 0; i < this.fish.length; i++) {
      const f = this.fish[i]
      const sc = this.schools[f.si]
      let a = 0
      if (sc.type === 'orbit') {
        // 떼 전체가 원(타원)을 따라 돎 + 위아래 출렁
        a = sc.dir * t * sc.speed + f.phase * 6.283
        p.set(
          sc.center.x + Math.cos(a) * sc.r + f.off.x + Math.sin(t * 0.7 + f.wob) * 1.5,
          sc.center.y + Math.sin(a * 2 + f.wob) * 4 + f.off.y,
          sc.center.z + Math.sin(a) * sc.rz + f.off.z + Math.cos(t * 0.6 + f.wob) * 1.5,
        )
      } else if (sc.type === 'path') {
        // 네모 길을 따라 이동 (떼 길이 약 30 m)
        let s = (t * sc.speed - f.phase * 85) % sc.len
        if (s < 0) s += sc.len
        const P = sc.pts
        let j = 0
        let seg = P[0].distanceTo(P[1])
        while (s > seg && j < 3) {
          s -= seg
          j++
          seg = P[j].distanceTo(P[(j + 1) % 4])
        }
        p.lerpVectors(P[j], P[(j + 1) % 4], Math.min(1, s / seg))
        p.x += f.off.x + Math.sin(t * 0.9 + f.wob) * 0.8
        p.y += f.off.y + Math.sin(t * 0.7 + f.wob) * 1.2
        p.z += f.off.z + Math.cos(t * 0.8 + f.wob) * 0.8
      } else {
        // 따라오는 떼: 앵커 둘레를 작게 돎
        a = t * 0.5 + f.phase * 18
        p.set(
          sc.anchor.x + Math.cos(a) * 5 + f.off.x * 0.6,
          sc.anchor.y + Math.sin(a * 1.7 + f.wob) * 2 + f.off.y * 0.5,
          sc.anchor.z + Math.sin(a) * 5 + f.off.z * 0.6,
        )
      }
      // 문어가 가까우면 밀려남 (부드럽게 쌓였다가 천천히 돌아옴)
      const dx = p.x + f.flee.x - octoPos.x, dy = p.y + f.flee.y - octoPos.y, dz = p.z + f.flee.z - octoPos.z
      const d2 = dx * dx + dy * dy + dz * dz
      if (d2 < 196) {
        const d = Math.sqrt(d2) || 1
        const push = (14 - d) * 6 * dt
        f.flee.x += (dx / d) * push
        f.flee.y += (dy / d) * push
        f.flee.z += (dz / d) * push
      }
      f.flee.multiplyScalar(Math.max(0, 1 - dt * 0.4))
      p.add(f.flee)

      // 향하는 쪽 = 지난 프레임에서 움직인 방향
      const dir = this._d.subVectors(p, f.prev)
      if (!f.has || dir.lengthSq() < 1e-6) dir.set(-Math.sin(a), 0, Math.cos(a))
      f.prev.copy(p)
      f.has = true
      this._look.lookAt(dir.normalize(), _zero, this._up)
      this._q.setFromRotationMatrix(this._look)
      // 꼬리 흔들기 대신 몸을 살짝 좌우로
      _wq.setFromAxisAngle(this._up, Math.sin(t * 9 + f.wob) * 0.18)
      this._q.multiply(_wq)
      this._s.setScalar(f.scale)
      this._m.compose(p, this._q, this._s)
      this.mesh.setMatrixAt(i, this._m)
    }
    this.mesh.instanceMatrix.needsUpdate = true
  }
}

const _zero = new THREE.Vector3()
const _wq = new THREE.Quaternion()
const _d0 = new THREE.Vector3()
const _upDir = new THREE.Vector3(0, 1, 0)
const _hit = { point: new THREE.Vector3(), normal: new THREE.Vector3(), dist: 0, box: null }
