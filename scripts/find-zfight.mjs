// 맵 GLB에서 z-fighting 후보를 찾습니다: 같은 평면(1 cm 안)에 놓여 서로 겹치는 삼각형 쌍.
//  - 같은 방향을 보는 면끼리 겹치면 늘 깜빡임
//  - 반대 방향이어도 한쪽이 양면(dress) 재질이면 깜빡임
// 실행: node scripts/find-zfight.mjs [glb 경로]
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { MeshoptDecoder } from 'meshoptimizer'

const file = process.argv[2] || 'mapsmith/SunkenCity/bake/map_lod0.glb'
await MeshoptDecoder.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder })
const doc = await io.read(file)

// 모든 삼각형을 월드 좌표로
const tris = [] // {a,b,c,n,d,mesh,dress}
const mul = (m, p) => [
  m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
  m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
  m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
]
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
for (const node of doc.getRoot().listNodes()) {
  const mesh = node.getMesh()
  if (!mesh) continue
  const M = node.getWorldMatrix()
  const name = node.getName() || mesh.getName()
  for (const prim of mesh.listPrimitives()) {
    const pos = prim.getAttribute('POSITION')
    const idx = prim.getIndices()
    const n = idx ? idx.getCount() : pos.getCount()
    const P = (i) => mul(M, pos.getElement(i, []))
    for (let t = 0; t < n; t += 3) {
      const ia = idx ? idx.getScalar(t) : t, ib = idx ? idx.getScalar(t + 1) : t + 1, ic = idx ? idx.getScalar(t + 2) : t + 2
      const a = P(ia), b = P(ib), c = P(ic)
      const cr = cross(sub(b, a), sub(c, a))
      const len = Math.hypot(...cr)
      if (len < 1e-6) continue
      const nn = cr.map((v) => v / len)
      tris.push({ a, b, c, n: nn, d: dot(nn, a), area: len / 2, mesh: name, dress: /^dress/i.test(name) })
    }
  }
}
console.log('삼각형', tris.length)

// 평면 묶음: 방향을 무시한 법선(부호 맞춤) + 거리 → 버킷
const canon = (t) => {
  let n = t.n, d = t.d
  const s = Math.abs(n[0]) > 1e-3 ? Math.sign(n[0]) : Math.abs(n[1]) > 1e-3 ? Math.sign(n[1]) : Math.sign(n[2])
  return { n: n.map((v) => v * s), d: d * s, flip: s < 0 }
}
const groups = new Map()
for (const t of tris) {
  const c = canon(t)
  t.cn = c.n; t.cd = c.d; t.flip = c.flip
  const key = `${Math.round(c.n[0] * 200)},${Math.round(c.n[1] * 200)},${Math.round(c.n[2] * 200)},${Math.round(c.d * 50)}`
  if (!groups.has(key)) groups.set(key, [])
  groups.get(key).push(t)
}

// 평면 위 2D 좌표
function basis(n) {
  const u = Math.abs(n[1]) < 0.9 ? cross(n, [0, 1, 0]) : cross(n, [1, 0, 0])
  const ul = Math.hypot(...u)
  const U = u.map((v) => v / ul)
  return [U, cross(n, U)]
}
// 2D 삼각형 겹침 (분리축). 가장자리만 닿는 경우를 빼려고 eps만큼 안쪽으로 줄여서 봄
function shrink(T, eps) {
  const cx = (T[0][0] + T[1][0] + T[2][0]) / 3, cy = (T[0][1] + T[1][1] + T[2][1]) / 3
  return T.map(([x, y]) => {
    const dx = x - cx, dy = y - cy, l = Math.hypot(dx, dy) || 1
    const k = Math.max(0, l - eps) / l
    return [cx + dx * k, cy + dy * k]
  })
}
function overlap(A, B) {
  for (const T of [A, B]) {
    for (let i = 0; i < 3; i++) {
      const p = T[i], q = T[(i + 1) % 3]
      const ax = -(q[1] - p[1]), ay = q[0] - p[0]
      let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity
      for (const v of A) { const s = v[0] * ax + v[1] * ay; a0 = Math.min(a0, s); a1 = Math.max(a1, s) }
      for (const v of B) { const s = v[0] * ax + v[1] * ay; b0 = Math.min(b0, s); b1 = Math.max(b1, s) }
      if (a1 <= b0 || b1 <= a0) return false
    }
  }
  return true
}

const hits = []
for (const list of groups.values()) {
  if (list.length < 2) continue
  const [U, V] = basis(list[0].cn)
  const T2 = list.map((t) => shrink([t.a, t.b, t.c].map((p) => [dot(p, U), dot(p, V)]), 0.03))
  // 2D 격자로 짝 후보 줄이기
  const cell = 4
  const grid = new Map()
  list.forEach((t, i) => {
    const xs = T2[i].map((p) => p[0]), ys = T2[i].map((p) => p[1])
    for (let gx = Math.floor(Math.min(...xs) / cell); gx <= Math.floor(Math.max(...xs) / cell); gx++)
      for (let gy = Math.floor(Math.min(...ys) / cell); gy <= Math.floor(Math.max(...ys) / cell); gy++) {
        const k = gx + ',' + gy
        if (!grid.has(k)) grid.set(k, [])
        grid.get(k).push(i)
      }
  })
  const seen = new Set()
  for (const ids of grid.values()) {
    for (let x = 0; x < ids.length; x++) for (let y = x + 1; y < ids.length; y++) {
      const i = ids[x], j = ids[y]
      const key = i < j ? i * 1e7 + j : j * 1e7 + i
      if (seen.has(key)) continue
      seen.add(key)
      const A = list[i], B = list[j]
      if (Math.abs(A.cd - B.cd) > 0.01) continue
      const same = A.flip === B.flip
      if (!same && !A.dress && !B.dress) continue
      if (!overlap(T2[i], T2[j])) continue
      const c = [0, 1, 2].map((k) => (A.a[k] + A.b[k] + A.c[k]) / 3)
      hits.push({ meshes: [A.mesh, B.mesh].sort().join(' + '), same, at: c.map((v) => +v.toFixed(1)), n: A.n.map((v) => +v.toFixed(2)), area: Math.min(A.area, B.area) })
    }
  }
}

const byPair = {}
for (const h of hits) {
  const k = `${h.meshes} (${h.same ? '같은 방향' : '반대 방향'}) n=${h.n.map((v) => Math.round(v)).join(',')}`
  byPair[k] = byPair[k] || { count: 0, area: 0, samples: [] }
  byPair[k].count++
  byPair[k].area += h.area
  if (byPair[k].samples.length < 6) byPair[k].samples.push(h.at)
}
console.log('겹치는 쌍', hits.length)
for (const [k, v] of Object.entries(byPair).sort((a, b) => b[1].area - a[1].area)) {
  console.log(`${k}: ${v.count}쌍, 면적 ${v.area.toFixed(1)} m²  예: ${v.samples.map((s) => `(${s.join(',')})`).join(' ')}`)
}
