import * as THREE from 'three'
import { CONFIG } from '../config.js'
import { makeRng } from './rng.js'
import { BoxPhysics } from './physics.js'

// 잠긴 항구 도시 (회색 상자 판).
// 모든 막는 물체는 축 정렬 상자(AABB) 충돌체로도 기록합니다.
// 문어는 어느 면에나 붙을 수 있으므로 충돌체 = 붙을 수 있는 면입니다.

const PALETTE = {
  building: [0x8fa7b3, 0x9db3a8, 0x7f95a8, 0xa8a29a, 0x8b9eb8, 0x95aab0],
  lighthouse: 0xe8dcc8,
  stripe: 0xff8a5c,
  hull: 0x5b4a5e,
  kelp: 0x4f8f5a,
  mast: 0x8a6a4f,
  seabed: 0x6f8f8a,
}

export function buildCity(scene) {
  const W = CONFIG.world
  const rng = makeRng(W.seed)
  const colliders = []
  const boxes = [] // { min, max, color, kind }

  const addBox = (cx, cy, cz, sx, sy, sz, color, kind = 'building') => {
    const min = new THREE.Vector3(cx - sx / 2, cy - sy / 2, cz - sz / 2)
    const max = new THREE.Vector3(cx + sx / 2, cy + sy / 2, cz + sz / 2)
    const box = { min, max, color, kind }
    boxes.push(box)
    colliders.push(box)
    return box
  }

  const N = W.blocks
  const pitch = W.blockSize + W.street
  const half = ((N - 1) / 2) * pitch
  const blockCenter = (i) => i * pitch - half
  const center = Math.floor(N / 2) - 1 // 등대 광장 블록 (가운데 근처)
  const kelpBlocks = new Set(['1,5', '2,5', '1,6'])
  const shipBlocks = new Set(['5,1', '6,1', '5,2'])

  // ── 바닥
  addBox(0, -5, 0, N * pitch + 200, 10, N * pitch + 200, PALETTE.seabed, 'seabed')

  // ── 블록마다 건물
  for (let ix = 0; ix < N; ix++) {
    for (let iz = 0; iz < N; iz++) {
      const bx = blockCenter(ix)
      const bz = blockCenter(iz)
      const key = `${ix},${iz}`
      if (ix === center && iz === center) continue // 등대 광장
      if (kelpBlocks.has(key)) {
        buildKelp(bx, bz)
        continue
      }
      if (shipBlocks.has(key)) {
        buildShips(bx, bz)
        continue
      }
      // 가운데에 가까울수록 높게
      const d = Math.hypot(ix - center, iz - center) / N
      const tall = THREE.MathUtils.lerp(120, 45, Math.min(1, d * 1.6))
      const split = rng.int(1, 3)
      const lots = []
      if (split === 1) lots.push([0, 0, W.blockSize, W.blockSize])
      else if (split === 2) {
        const cut = rng.range(0.35, 0.65) * W.blockSize
        if (rng.next() < 0.5) {
          lots.push([-(W.blockSize - cut) / 2, 0, cut, W.blockSize])
          lots.push([cut / 2, 0, W.blockSize - cut, W.blockSize])
        } else {
          lots.push([0, -(W.blockSize - cut) / 2, W.blockSize, cut])
          lots.push([0, cut / 2, W.blockSize, W.blockSize - cut])
        }
      } else {
        const h = W.blockSize / 2
        lots.push([-h / 2, -h / 2, h, h], [h / 2, -h / 2, h, h], [-h / 2, h / 2, h, h], [h / 2, h / 2, h, h])
      }
      for (const [ox, oz, sx, sz] of lots) {
        const gap = 2
        const height = rng.range(0.45, 1) * tall
        const color = rng.pick(PALETTE.building)
        const w = sx - gap, dpt = sz - gap
        addBox(bx + ox, height / 2, bz + oz, w, height, dpt, color)
        // 가끔 위층이 좁아지는 계단 모양 (모서리가 늘어나 붙을 곳이 많아짐)
        if (rng.next() < 0.45 && height > 40) {
          const h2 = rng.range(10, 30)
          addBox(bx + ox, height + h2 / 2, bz + oz, w * 0.6, h2, dpt * 0.6, color)
        }
      }
    }
  }

  // ── 등대 (시작 탑)
  const lhX = blockCenter(center)
  const lhZ = blockCenter(center)
  const lhTop = 135
  addBox(lhX, lhTop / 2, lhZ, 9, lhTop, 9, PALETTE.lighthouse, 'lighthouse')
  addBox(lhX, lhTop + 1, lhZ, 14, 2, 14, PALETTE.stripe, 'lighthouse')
  for (let y = 20; y < lhTop; y += 30) addBox(lhX, y, lhZ, 9.6, 4, 9.6, PALETTE.stripe, 'lighthouse')

  // ── 수면 가까이 배 밑바닥 (거꾸로 매달릴 천장)
  const hullY = W.surfaceY - 9
  for (let k = 0; k < 14; k++) {
    const along = rng.next() < 0.5
    const s = rng.int(0, N - 2)
    const street = blockCenter(s) + pitch / 2
    const pos = rng.range(-half, half)
    const len = rng.range(40, 75)
    const x = along ? pos : street
    const z = along ? street : pos
    addBox(x, hullY + rng.range(-6, 3), z, along ? len : 12, 7, along ? 12 : len, PALETTE.hull, 'hull')
  }
  // 부두: 넓은 천장 + 기둥 숲
  const pierZ = half + pitch * 0.9
  addBox(0, W.surfaceY - 5, pierZ, N * pitch * 0.8, 3, 40, PALETTE.mast, 'pier')
  for (let x = -N * pitch * 0.38; x <= N * pitch * 0.38; x += 16) {
    for (const dz of [-15, 15]) addBox(x, (W.surfaceY - 6.5) / 2, pierZ + dz, 1.6, W.surfaceY - 6.5, 1.6, PALETTE.mast, 'pile')
  }

  function buildKelp(bx, bz) {
    for (let k = 0; k < 34; k++) {
      const h = rng.range(60, 140)
      addBox(bx + rng.range(-24, 24), h / 2, bz + rng.range(-24, 24), 1.2, h, 1.2, PALETTE.kelp, 'kelp')
    }
  }

  function buildShips(bx, bz) {
    const along = rng.next() < 0.5
    const len = rng.range(34, 46)
    addBox(bx, 6, bz, along ? len : 11, 12, along ? 11 : len, PALETTE.hull, 'wreck')
    const masts = rng.int(2, 3)
    for (let m = 0; m < masts; m++) {
      const t = (m + 1) / (masts + 1) - 0.5
      const mx = bx + (along ? t * len : 0)
      const mz = bz + (along ? 0 : t * len)
      const mh = rng.range(45, 75)
      addBox(mx, 12 + mh / 2, mz, 0.9, mh, 0.9, PALETTE.mast, 'mast')
      // 가로 활대
      addBox(mx, 12 + mh * 0.75, mz, along ? 0.6 : 16, 0.6, along ? 16 : 0.6, PALETTE.mast, 'mast')
    }
  }

  // ── 상자들을 InstancedMesh 하나로 그림
  const geo = new THREE.BoxGeometry(1, 1, 1)
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0, flatShading: true })
  const mesh = new THREE.InstancedMesh(geo, mat, boxes.length)
  const m4 = new THREE.Matrix4()
  const col = new THREE.Color()
  boxes.forEach((b, i) => {
    const size = new THREE.Vector3().subVectors(b.max, b.min)
    const c = new THREE.Vector3().addVectors(b.max, b.min).multiplyScalar(0.5)
    m4.makeScale(size.x, size.y, size.z).setPosition(c)
    mesh.setMatrixAt(i, m4)
    col.setHex(b.color)
    // 조금씩 다른 밝기
    col.multiplyScalar(0.9 + ((i * 37) % 17) / 85)
    mesh.setColorAt(i, col)
  })
  mesh.castShadow = true
  mesh.receiveShadow = true
  scene.add(mesh)

  // ── 수면 (아래에서 보는 밝은 막)
  const surface = new THREE.Mesh(
    new THREE.PlaneGeometry(4000, 4000),
    new THREE.MeshBasicMaterial({ color: 0xc9f2e3, transparent: true, opacity: 0.55, side: THREE.DoubleSide, fog: false }),
  )
  surface.rotation.x = Math.PI / 2
  surface.position.y = W.surfaceY
  scene.add(surface)

  // ── 해류 길 (거리 위를 도는 고리)
  const s1 = blockCenter(1) + pitch / 2
  const s2 = blockCenter(N - 3) + pitch / 2
  const currents = [
    [
      new THREE.Vector3(s1, 55, s1),
      new THREE.Vector3(s2, 55, s1),
      new THREE.Vector3(s2, 70, s2),
      new THREE.Vector3(s1, 70, s2),
    ],
    [
      new THREE.Vector3(-half - pitch * 0.5, 95, blockCenter(center) + pitch / 2),
      new THREE.Vector3(half + pitch * 0.5, 95, blockCenter(center) + pitch / 2),
    ],
  ].map((points, i) => ({ points, loop: i === 0 }))

  // ── 진주 코스 (등대에서 출발해 도시를 한 바퀴)
  const st = (i) => blockCenter(i) + pitch / 2
  const pearls = [
    [st(center), 105, lhZ],
    [st(center + 1), 85, st(center)],
    [st(center + 2), 60, st(center - 1)],
    [st(center + 2), 40, st(center - 3)],
    [blockCenter(5), 55, blockCenter(1) + 22], // 배 무덤 돛대 사이
    [st(3), 70, st(0)],
    [st(1), 90, st(1)],
    [st(0), 60, st(3)],
    [blockCenter(1), 50, blockCenter(5)], // 해초 숲 속
    [st(2), 75, st(6)],
    [st(center), hullY - 8, st(5)], // 배 밑 천장 근처
    [lhX + 12, lhTop + 4, lhZ + 12], // 등대 꼭대기로 돌아오기
  ].map(([x, y, z]) => new THREE.Vector3(x, y, z))

  const start = new THREE.Vector3(lhX, lhTop + 2 + CONFIG.player.radius, lhZ)

  return { colliders, phys: new BoxPhysics(colliders), mesh, currents, pearls, start, bounds: half + pitch * 2 }
}
