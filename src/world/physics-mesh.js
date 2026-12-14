import * as THREE from 'three'
import { MeshBVH } from 'three-mesh-bvh'

// 삼각형 메쉬 세계용 충돌 (MapSmith collision.glb 등). BoxPhysics와 같은 모양입니다.
// 상자가 아니어도(기운 빌딩, 잔해 덩어리) 빨판이 붙고 스윙할 수 있습니다.

const _ray = new THREE.Ray()
const _t = { point: new THREE.Vector3(), distance: 0, faceIndex: 0 }
const _d = new THREE.Vector3()
const _a = new THREE.Vector3()
const _b = new THREE.Vector3()
const _c = new THREE.Vector3()

// 여러 메쉬(월드 행렬 적용)를 위치만 있는 하나의 지오메트리로 합칩니다.
export function mergeWorldGeometry(root) {
  root.updateMatrixWorld(true)
  const pos = []
  const idx = []
  root.traverse((o) => {
    if (!o.isMesh) return
    const g = o.geometry
    const p = g.attributes.position
    const base = pos.length / 3
    for (let i = 0; i < p.count; i++) {
      _a.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld)
      pos.push(_a.x, _a.y, _a.z)
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(base + g.index.getX(i))
    else for (let i = 0; i < p.count; i++) idx.push(base + i)
  })
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setIndex(idx)
  geo.computeBoundingBox()
  return geo
}

export class MeshPhysics {
  constructor(geometry) {
    this.geo = geometry
    this.bvh = new MeshBVH(geometry)
  }

  prepare() {}

  faceNormal(faceIndex, out) {
    const i = this.geo.index
    const p = this.geo.attributes.position
    _a.fromBufferAttribute(p, i.getX(faceIndex * 3))
    _b.fromBufferAttribute(p, i.getX(faceIndex * 3 + 1))
    _c.fromBufferAttribute(p, i.getX(faceIndex * 3 + 2))
    return out.subVectors(_c, _b).cross(_d.subVectors(_a, _b)).normalize()
  }

  raycast(origin, dir, maxDist, out) {
    _ray.origin.copy(origin)
    _ray.direction.copy(dir)
    const hit = this.bvh.raycastFirst(_ray, THREE.DoubleSide, 0, maxDist)
    if (!hit || hit.distance > maxDist) return null
    out.point.copy(hit.point)
    out.normal.copy(hit.face.normal)
    if (out.normal.dot(dir) > 0) out.normal.negate()
    out.dist = hit.distance
    out.box = null
    return out
  }

  nearest(pos, maxDist, outPoint, outNormal) {
    const r = this.bvh.closestPointToPoint(pos, _t, 0, maxDist)
    if (!r || r.distance > maxDist) return -1
    outPoint.copy(r.point)
    if (r.distance > 1e-5) outNormal.subVectors(pos, r.point).divideScalar(r.distance)
    else this.faceNormal(r.faceIndex, outNormal)
    return r.distance
  }

  // 공을 표면 밖으로 밀어냄. 모서리(두 면)도 잡도록 몇 번 되풀이합니다.
  resolve(pos, radius, outNormal) {
    outNormal.set(0, 0, 0)
    let hits = 0
    for (let k = 0; k < 4; k++) {
      const r = this.bvh.closestPointToPoint(pos, _t, 0, radius)
      if (!r || r.distance >= radius) break
      if (r.distance > 1e-5) _d.subVectors(pos, r.point).divideScalar(r.distance)
      else this.faceNormal(r.faceIndex, _d)
      pos.copy(r.point).addScaledVector(_d, radius + 1e-4)
      outNormal.add(_d)
      hits++
    }
    if (hits) outNormal.normalize()
    return hits
  }

  edgeDist() {
    return Infinity
  }
}
