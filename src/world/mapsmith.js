import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { CONFIG } from '../config.js'
import { MeshPhysics, mergeWorldGeometry } from './physics-mesh.js'
import { applySurfaceDetail, updateSurfaceDetail } from './surface-detail.js'

// MapSmith로 구운 맵을 불러옵니다 (public/maps/<이름>/, `npm run maps`로 복사).
//  map_lod0.glb  보이는 맵
//  collision.glb 충돌 메쉬 → BVH (문어는 모든 면에 붙음)
//  markers.json  시작점·구역 표시
// onProgress(loaded, total): 두 GLB의 받은 바이트. 크기를 모르면 total = 0.
export async function loadMapSmith(scene, name, onProgress = () => {}) {
  const base = `${import.meta.env.BASE_URL}maps/${name}/`
  const loader = new GLTFLoader()
  loader.setMeshoptDecoder(MeshoptDecoder) // npm run maps가 meshopt로 줄인 GLB
  const files = [{ loaded: 0, total: 0 }, { loaded: 0, total: 0 }]
  const report = () => {
    const loaded = files[0].loaded + files[1].loaded
    const known = files.every((f) => f.total > 0)
    onProgress(loaded, known ? files[0].total + files[1].total : 0)
  }
  const track = (i) => (e) => {
    files[i].loaded = e.loaded
    files[i].total = e.lengthComputable ? e.total : 0
    report()
  }
  const [vis, col, markers] = await Promise.all([
    loader.loadAsync(base + 'map_lod0.glb', track(0)),
    loader.loadAsync(base + 'collision.glb', track(1)),
    fetch(base + 'markers.json').then((r) => {
      if (!r.ok) throw new Error(`markers.json ${r.status}`)
      return r.json()
    }),
  ])

  // 굽은 맵 재질은 양면(DoubleSide)이라, 지붕 위에 놓인 상자(윗동·실외기·난간)의 밑면이
  // 지붕과 같은 높이에서 위에서도 그려져 깜빡임(z-fighting) → 닫힌 상자인 solid·walk는 앞면만.
  // 얇은 장식(dress: 잎·부채 산호 판 등)은 양면 그대로
  const frontOf = new Map()
  vis.scene.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true
      o.receiveShadow = true
      if (/^(solid|walk)/i.test(o.name) && o.material.side !== THREE.FrontSide) {
        if (!frontOf.has(o.material)) {
          const m = o.material.clone()
          m.side = THREE.FrontSide
          frontOf.set(o.material, m)
        }
        o.material = frontOf.get(o.material)
      }
    }
  })
  scene.add(vis.scene)

  const geo = mergeWorldGeometry(col.scene)
  const phys = new MeshPhysics(geo)
  const bb = geo.boundingBox

  // 바닥 밑받침: 바닥 조각이 만나는 곳의 머리카락 같은 틈으로 먼 배경이 비치면
  // 먹선 효과가 그 깊이 차이를 검은 줄로 그림 → 바로 밑에 모래색 판을 깔아 틈을 메움
  const under = new THREE.Mesh(
    new THREE.PlaneGeometry(bb.max.x - bb.min.x + 40, bb.max.z - bb.min.z + 40),
    // 바닥과 거의 같은 높이에 깔고, 겹치는 곳은 바닥이 이기게 깊이를 뒤로 밀어 둠
    new THREE.MeshStandardMaterial({ color: 0xa3ae98, roughness: 1, polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 4 }),
  )
  under.rotation.x = -Math.PI / 2
  // 높이는 걷는 바닥(path) 메쉬의 가장 낮은 곳 바로 아래 (충돌 전체 상자는 절벽 바위가 더 아래로 내려감)
  let floorY = bb.min.y
  vis.scene.traverse((o) => {
    if (o.isMesh && /path/i.test(o.name)) floorY = new THREE.Box3().setFromObject(o).min.y
  })
  under.position.set((bb.min.x + bb.max.x) / 2, floorY - 0.03, (bb.min.z + bb.max.z) / 2)
  under.receiveShadow = true
  scene.add(under)

  // 수면
  const W = CONFIG.world
  const surface = new THREE.Mesh(
    new THREE.PlaneGeometry(4000, 4000),
    new THREE.MeshBasicMaterial({ color: 0xc9f2e3, transparent: true, opacity: 0.55, side: THREE.DoubleSide, fog: false }),
  )
  surface.rotation.x = Math.PI / 2
  surface.position.y = W.surfaceY
  scene.add(surface)

  const m = Object.fromEntries(markers.markers.map((k) => [k.name, new THREE.Vector3(...k.pos_m)]))
  const V = (x, y, z) => new THREE.Vector3(x, y, z)
  const up = (v, dy) => v.clone().add(V(0, dy, 0))

  // 시내 거리 위치 (블록 중심 간격에서 계산)
  const b00 = m.block_0_0 ?? V(-58, 0, -58)
  const b11 = m.block_1_1 ?? V(0, 0, 0)
  const pitch = b11.x - b00.x || 58
  const st = pitch / 2

  // 표면 무늬 (창문·벽돌·타일 등). 주소에 ?fx=low / off면 끔
  const fx = new URLSearchParams(location.search).get('fx')
  if (fx !== 'low' && fx !== 'off') applySurfaceDetail(vis.scene, { cityR: pitch * 1.5 })

  let start, pearls, currents
  if (m.lighthouse_top) {
    // ── 넓힌 맵: 등대(남)에서 출발 → 시내 → 난파선 무덤(동) → 바위 아치(북) → 해초 숲(서) → 등대로
    start = up(m.lighthouse_top, 1 + CONFIG.player.radius)
    const L = m.lighthouse_top
    pearls = [
      V(L.x * 0.5, 115, (L.z + b11.z + pitch) / 2), // 등대에서 시내로 내려가는 길
      V(b11.x + st, 80, b11.z + pitch),
      V(b11.x + st, 55, b11.z),
      ...[2, 1, 0].filter((i) => m[`mast_${i}`]).map((i) => up(m[`mast_${i}`], 10)),
      ...[3, 2, 1, 0].filter((i) => m[`arch_${i}`]).map((i) => m[`arch_${i}`].clone()),
      ...['kelp_a', 'kelp_center', 'kelp_b'].filter((k) => m[k]).map((k) => m[k].clone()),
      // 마지막: 등대 허리 (북쪽 면) — 출발점 바로 위면 시작부터 화면을 가려서
      m.lighthouse_base ? m.lighthouse_base.clone().add(V(0, 70, -16)) : up(L, -40),
    ]
    // 해류: 시내 둘레를 도는 고리 + 해초 숲 위를 남북으로 + 아치 위를 동서로
    const ring = pitch * 1.5 + st * 0.5 + 6
    currents = [
      { points: [V(ring, 60, ring), V(-ring, 60, ring), V(-ring, 70, -ring), V(ring, 70, -ring)], loop: true },
    ]
    if (m.kelp_a && m.kelp_b) currents.push({ points: [up(m.kelp_a, 50), up(m.kelp_b, 30)], loop: false })
    if (m.arch_0 && m.arch_3) currents.push({ points: [up(m.arch_3, 35), up(m.arch_0, 35)], loop: false })
  } else {
    // ── 시내만 있는 맵
    const roof = m.tallest_roof ?? V(0, bb.max.y, 0)
    start = up(roof, 2 + CONFIG.player.radius)
    pearls = [
      [st, 80, pitch], [st, 60, 0], [st, 45, -pitch], [-st, 55, -pitch],
      [-st, 70, 0], [-st, 40, pitch], [0, 30, st], [0, 75, -st],
    ].map(([x, y, z]) => V(b11.x + x, y, b11.z + z))
    currents = []
  }

  // 이동 한계: 분지 절벽(basin_inner)이 있으면 그 안쪽, 없으면 맵 크기 + 여유
  const basin = markers.markers.find((k) => k.name === 'basin_inner')
  const bounds = basin?.radius_m
    ? basin.radius_m - CONFIG.player.radius
    : Math.max(Math.abs(bb.min.x), bb.max.x, Math.abs(bb.min.z), bb.max.z) + 20

  // update(dt): 해초 흔들림 등 맵 표면 시간
  return { colliders: [], phys, mesh: vis.scene, currents, pearls, start, bounds, markers: m, update: updateSurfaceDetail }
}
