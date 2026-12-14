import * as THREE from 'three'

const _closest = new THREE.Vector3()
const _d = new THREE.Vector3()

// 공(문어 몸)을 상자들 밖으로 밀어내고, 닿은 면의 법선을 모읍니다.
export function resolveSphere(pos, radius, boxes, outNormal) {
  outNormal.set(0, 0, 0)
  let hits = 0
  for (let pass = 0; pass < 2; pass++) {
    for (const b of boxes) {
      if (
        pos.x < b.min.x - radius || pos.x > b.max.x + radius ||
        pos.y < b.min.y - radius || pos.y > b.max.y + radius ||
        pos.z < b.min.z - radius || pos.z > b.max.z + radius
      ) continue
      _closest.set(
        Math.max(b.min.x, Math.min(pos.x, b.max.x)),
        Math.max(b.min.y, Math.min(pos.y, b.max.y)),
        Math.max(b.min.z, Math.min(pos.z, b.max.z)),
      )
      _d.subVectors(pos, _closest)
      let dist = _d.length()
      if (dist >= radius) continue
      if (dist < 1e-5) {
        // 중심이 상자 안: 가장 가까운 면으로 밀어냄
        const pen = [
          [pos.x - b.min.x, -1, 0, 0], [b.max.x - pos.x, 1, 0, 0],
          [pos.y - b.min.y, 0, -1, 0], [b.max.y - pos.y, 0, 1, 0],
          [pos.z - b.min.z, 0, 0, -1], [b.max.z - pos.z, 0, 0, 1],
        ].sort((a, c) => a[0] - c[0])[0]
        _d.set(pen[1], pen[2], pen[3])
        pos.addScaledVector(_d, pen[0] + radius)
      } else {
        _d.divideScalar(dist)
        pos.addScaledVector(_d, radius - dist)
      }
      outNormal.add(_d)
      hits++
    }
  }
  if (hits) outNormal.normalize()
  return hits
}

// 몸 근처에 표면이 있는지 (떨어져 있어도 붙어 있게 판정할 때)
export function nearestSurface(pos, maxDist, boxes, outPoint, outNormal) {
  let best = maxDist
  let found = false
  for (const b of boxes) {
    if (
      pos.x < b.min.x - maxDist || pos.x > b.max.x + maxDist ||
      pos.y < b.min.y - maxDist || pos.y > b.max.y + maxDist ||
      pos.z < b.min.z - maxDist || pos.z > b.max.z + maxDist
    ) continue
    _closest.set(
      Math.max(b.min.x, Math.min(pos.x, b.max.x)),
      Math.max(b.min.y, Math.min(pos.y, b.max.y)),
      Math.max(b.min.z, Math.min(pos.z, b.max.z)),
    )
    const dist = _closest.distanceTo(pos)
    if (dist < best && dist > 1e-5) {
      best = dist
      found = true
      outPoint.copy(_closest)
      outNormal.subVectors(pos, _closest).divideScalar(dist)
    }
  }
  return found ? best : -1
}

// 광선과 상자 (slab 방식). 가장 가까운 맞은 점과 면 법선을 돌려줍니다.
export function raycastBoxes(origin, dir, maxDist, boxes, out) {
  let bestT = maxDist
  let hitBox = null
  let hitAxis = 0
  let hitSign = 0
  for (const b of boxes) {
    let tmin = 0
    let tmax = bestT
    let axis = -1
    let sign = 0
    let ok = true
    for (let a = 0; a < 3; a++) {
      const o = a === 0 ? origin.x : a === 1 ? origin.y : origin.z
      const d = a === 0 ? dir.x : a === 1 ? dir.y : dir.z
      const lo = a === 0 ? b.min.x : a === 1 ? b.min.y : b.min.z
      const hi = a === 0 ? b.max.x : a === 1 ? b.max.y : b.max.z
      if (Math.abs(d) < 1e-9) {
        if (o < lo || o > hi) { ok = false; break }
        continue
      }
      let t1 = (lo - o) / d
      let t2 = (hi - o) / d
      let s = -1
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; s = 1 }
      if (t1 > tmin) { tmin = t1; axis = a; sign = s }
      if (t2 < tmax) tmax = t2
      if (tmin > tmax) { ok = false; break }
    }
    if (!ok || axis < 0) continue // 시작점이 상자 안이면 무시
    if (tmin < bestT) {
      bestT = tmin
      hitBox = b
      hitAxis = axis
      hitSign = sign
    }
  }
  if (!hitBox) return null
  out.point.copy(origin).addScaledVector(dir, bestT)
  out.normal.set(0, 0, 0)
  out.normal.setComponent(hitAxis, hitSign)
  out.dist = bestT
  out.box = hitBox
  return out
}

// 상자 세계용 충돌 묶음. 메쉬 세계(physics-mesh.js)와 같은 모양으로 씁니다.
//  prepare(pos, range): 이번 프레임에 쓸 근처 상자를 골라 둠
//  raycast / nearest / resolve: 위 함수들과 같음
//  edgeDist(hit): 맞은 점이 모서리에서 얼마나 먼지 (조준 점수용)
export class BoxPhysics {
  constructor(boxes) {
    this.boxes = boxes
    this.near = []
  }
  prepare(pos, range) {
    boxesNear(pos, range, this.boxes, this.near)
  }
  list() {
    return this.near.length ? this.near : this.boxes
  }
  raycast(origin, dir, maxDist, out) {
    return raycastBoxes(origin, dir, maxDist, this.list(), out)
  }
  nearest(pos, maxDist, outPoint, outNormal) {
    return nearestSurface(pos, maxDist, this.list(), outPoint, outNormal)
  }
  resolve(pos, radius, outNormal) {
    return resolveSphere(pos, radius, this.list(), outNormal)
  }
  edgeDist(hit) {
    const b = hit.box
    if (!b) return Infinity
    const p = hit.point
    return Math.min(
      Math.abs(p.y - b.max.y),
      Math.abs(p.x - b.min.x), Math.abs(p.x - b.max.x),
      Math.abs(p.z - b.min.z), Math.abs(p.z - b.max.z),
    )
  }
}

// 거리 안의 상자만 골라 둡니다 (매 프레임 광선 검사를 가볍게).
export function boxesNear(pos, range, boxes, out) {
  out.length = 0
  for (const b of boxes) {
    if (
      pos.x < b.min.x - range || pos.x > b.max.x + range ||
      pos.y < b.min.y - range || pos.y > b.max.y + range ||
      pos.z < b.min.z - range || pos.z > b.max.z + range
    ) continue
    out.push(b)
  }
  return out
}
