import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

// Rigsmith 문어 모델(public/models/octopus.glb)을 지금 문어의 움직임에 입힙니다.
// 움직임 계산(다리 점 사슬, 몸 방향, 늘었다 줄었다)은 octopus.js가 그대로 하고,
// 여기서는 그 결과를 뼈에 옮기기만 합니다.
//  - 몸 뼈(Body·Mantle·Siphon·EyeSocket): 몸 위치·방향·찌그러짐
//  - 팔 뼈 12마디: 다리 점 사슬 위 같은 비율 자리. 팔이 길어지면 뼈를 길이 방향으로 늘이고 굵기는 가늘게.
// 뼈 크기를 부모→자식으로 물려주면 늘인 만큼 쌓여 비뚤어지므로, 뼈마다 최종 행렬을 직접 넣습니다.
//
// 되돌리기: 주소 끝에 ?octopus=old 를 붙이면 예전(도형) 문어, 또는 config.js의 octopus.rig = false.

export const RIG_URL = `${import.meta.env.BASE_URL}models/octopus.glb`

const _m = new THREE.Matrix4()
const _r2 = new THREE.Vector3()
const _t = new THREE.Vector3()
const _n = new THREE.Vector3()
const _b = new THREE.Vector3()
const _p = new THREE.Vector3()
const _q = new THREE.Vector3()

export async function loadOctopusRig(scene, scale) {
  const gltf = await new GLTFLoader().loadAsync(RIG_URL)
  return new OctopusRig(scene, gltf, scale)
}

class OctopusRig {
  constructor(scene, gltf, scale) {
    this.S = scale
    let mesh = null
    gltf.scene.traverse((o) => {
      if (o.isSkinnedMesh && !mesh) mesh = o
    })
    if (!mesh) throw new Error('octopus.glb에 SkinnedMesh가 없습니다')
    this.mesh = mesh
    // 모델 정점은 뼈 행렬만으로 세계 자리에 놓이게 함 (메시 자체는 원점·단위 행렬)
    scene.add(mesh)
    mesh.position.set(0, 0, 0)
    mesh.quaternion.identity()
    mesh.scale.set(1, 1, 1)
    mesh.updateMatrixWorld(true)
    mesh.bindMode = THREE.AttachedBindMode
    mesh.frustumCulled = false
    mesh.castShadow = true
    mesh.receiveShadow = false
    if (mesh.material) {
      mesh.material.roughness = 0.55
      mesh.material.metalness = 0
    }

    const sk = mesh.skeleton
    this.skeleton = sk
    // 묶은 자세에서 뼈의 세계 행렬 = boneInverse의 역행렬 (메시 공간)
    this.restWorld = sk.boneInverses.map((inv) => inv.clone().invert())
    for (const b of sk.bones) {
      b.matrixAutoUpdate = false
      b.matrixWorldAutoUpdate = false
    }
    const idx = (name) => sk.bones.findIndex((b) => b.name === name)
    this.bodyBones = sk.bones.map((b, i) => i).filter((i) => !/^Arm\d+_\d+$/.test(sk.bones[i].name))

    // 팔: Arm{a}_{k}, a = 1..8, k = 1..12
    this.arms = []
    for (let a = 1; a <= 8; a++) {
      const bones = []
      for (let k = 1; idx(`Arm${a}_${k}`) >= 0; k++) bones.push(idx(`Arm${a}_${k}`))
      const pos = bones.map((i) => new THREE.Vector3().setFromMatrixPosition(this.restWorld[i]))
      // 쉬는 자세의 마디 사이 길이 → 각 뼈가 팔 어디쯤(비율)인지
      const arc = [0]
      for (let k = 1; k < pos.length; k++) arc.push(arc[k - 1] + pos[k].distanceTo(pos[k - 1]))
      const segLast = pos.length > 1 ? pos[pos.length - 1].distanceTo(pos[pos.length - 2]) : 0.075
      const len = arc[arc.length - 1] + segLast // 마지막 뼈 너머 팔 끝까지
      // 쉬는 자세의 틀(접선·위·옆)의 역행렬
      const restInv = []
      for (let k = 0; k < pos.length; k++) {
        const t = new THREE.Vector3().subVectors(pos[Math.min(k + 1, pos.length - 1)], pos[Math.max(k - 1, 0)]).normalize()
        const n = new THREE.Vector3(0, 1, 0).addScaledVector(t, -t.y).normalize()
        const b = new THREE.Vector3().crossVectors(t, n)
        restInv.push(new THREE.Matrix4().makeBasis(t, n, b).setPosition(pos[k]).invert())
      }
      this.arms.push({
        bones,
        frac: arc.map((c) => c / len),
        len,
        restInv,
        angle: Math.atan2(pos[0].z, pos[0].x), // 몸 둘레 각도 (+x에서 +z 쪽으로)
        ring: Math.hypot(pos[0].x, pos[0].z), // 뿌리 고리 반지름 (모델 단위)
        rootY: pos[0].y,
      })
    }
    this.ring = this.arms[0].ring * scale
    this.rootY = this.arms[0].rootY
  }

  get visible() {
    return this.mesh.visible
  }
  set visible(v) {
    this.mesh.visible = v
  }

  setBone(i, skin) {
    // skin = 묶은 자세 → 지금 자리. 뼈 세계 행렬 = skin · 쉬는 세계 행렬
    const b = this.skeleton.bones[i]
    b.matrixWorld.copy(skin).multiply(this.restWorld[i])
  }

  // bodyMatrix: 모델 공간(묶은 자세) → 세계. tentacles: octopus.js의 Tentacle (nodes, thin)
  // bodyUp: 다리 틀의 처음 '위' 방향
  update(bodyMatrix, tentacles, bodyUp) {
    for (const i of this.bodyBones) this.setBone(i, bodyMatrix)
    const S = this.S
    for (let a = 0; a < this.arms.length; a++) {
      const arm = this.arms[a]
      const t = tentacles[a]
      const n = t.nodes
      // 점 사슬 길이 누적
      const cum = t._cum || (t._cum = new Float32Array(n.length))
      cum[0] = 0
      for (let i = 1; i < n.length; i++) cum[i] = cum[i - 1] + n[i].distanceTo(n[i - 1])
      const L = cum[n.length - 1] || 1e-6
      const long = L / arm.len // 모델 1 단위가 사슬에서 몇 m인지 (길이 방향)
      // 늘어날수록 가늘게. 모델 팔이 예전 관 다리보다 가늘어서 덜 가늘어지게 (최소 약 0.63배)
      const thick = S * (0.45 + 0.55 * (t.thin ?? 1))
      _n.copy(bodyUp)
      let seg = 1
      for (let k = 0; k < arm.bones.length; k++) {
        const s = arm.frac[k] * L
        while (seg < n.length - 1 && cum[seg] < s) seg++
        const a0 = n[seg - 1]
        const a1 = n[seg]
        const span = cum[seg] - cum[seg - 1]
        const u = span > 1e-6 ? THREE.MathUtils.clamp((s - cum[seg - 1]) / span, 0, 1) : 0
        _p.lerpVectors(a0, a1, u)
        // 접선: 이웃 점 사이 (부드럽게, 앞뒤 마디 평균)
        const i0 = Math.max(0, seg - 2)
        const i1 = Math.min(n.length - 1, seg + 1)
        _t.subVectors(n[i1], n[i0])
        _q.subVectors(a1, a0)
        _t.lerp(_q, 0.5)
        if (_t.lengthSq() < 1e-10) _t.copy(bodyUp).negate()
        _t.normalize()
        // 위 방향은 뿌리에서부터 평행 이동 (팔이 꼬이지 않게)
        _n.addScaledVector(_t, -_n.dot(_t))
        if (_n.lengthSq() < 1e-8) _n.set(0, 1, 0).addScaledVector(_t, -_t.y)
        _n.normalize()
        _b.crossVectors(_t, _n)
        _m.makeBasis(_q.copy(_t).multiplyScalar(long), _r2.copy(_n).multiplyScalar(thick), _b.multiplyScalar(thick))
        _m.setPosition(_p)
        _m.multiply(arm.restInv[k])
        this.setBone(arm.bones[k], _m)
      }
    }
  }

  dispose() {
    this.mesh.removeFromParent()
  }
}
