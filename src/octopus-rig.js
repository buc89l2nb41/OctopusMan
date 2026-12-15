import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

// Rigsmith 문어 모델(public/models/octopus.glb)을 지금 문어의 움직임에 입힙니다.
// 움직임 계산(다리 점 사슬, 몸 방향, 늘었다 줄었다)은 octopus.js가 그대로 하고,
// 여기서는 그 결과를 뼈에 옮기기만 합니다.
//  - 몸 뼈(Body·Mantle·Siphon·EyeSocket): 몸 위치·방향·찌그러짐
//  - 팔 뼈 12마디: 다리 점 사슬 위 같은 비율 자리. 팔이 길어지면 뼈를 길이 방향으로 늘이고 굵기는 가늘게.
// 뼈 크기를 부모→자식으로 물려주면 늘인 만큼 쌓여 비뚤어지므로, 뼈마다 최종 행렬을 직접 넣습니다.

export const RIG_URL = `${import.meta.env.BASE_URL}models/octopus.glb`

// 모델 팔 굵기 (설계 파일 octopus-hero.design.json의 armRadius, taper)
const ARM_R = 0.048
const ARM_TAPER = 0.82

const _m = new THREE.Matrix4()
const _r2 = new THREE.Vector3()
const _t = new THREE.Vector3()
const _n = new THREE.Vector3()
const _b = new THREE.Vector3()
const _p = new THREE.Vector3()
const _q = new THREE.Vector3()
const _bow = new THREE.Vector3()
const _turn = new THREE.Quaternion()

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
      // 뼈를 한 방향으로만 길게 늘이면 기본 셰이더의 법선이 틀어져 검은 얼룩이 생김 → 역전치(여인수) 행렬로 계산
      mesh.material.onBeforeCompile = (sh) => {
        sh.vertexShader = sh.vertexShader.replace(
          '#include <skinnormal_vertex>',
          `#ifdef USE_SKINNING
            mat4 skM = skinWeight.x * boneMatX + skinWeight.y * boneMatY + skinWeight.z * boneMatZ + skinWeight.w * boneMatW;
            vec3 skA = skM[0].xyz, skB = skM[1].xyz, skC = skM[2].xyz;
            objectNormal = normalize(mat3(cross(skB, skC), cross(skC, skA), cross(skA, skB)) * objectNormal);
          #endif`,
        )
      }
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
        restT: new THREE.Vector3().subVectors(pos[1], pos[0]).normalize(),
        restN: new THREE.Vector3(0, 1, 0),
        pts: pos.map(() => new THREE.Vector3()),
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
      // 늘어난 정도 e: 0 = 원래 길이, 1 = 2.5배 이상
      const rest = arm.len * S
      const e = THREE.MathUtils.clamp((L / rest - 1) / 1.5, 0, 1)
      // 어깨 쪽은 원래 길이 그대로, 끝으로 갈수록 많이 늘어남 → 몸에서 팔이 자연스럽게 이어져 나옴
      const a0f = Math.min(1, rest / L)
      const place = (f) => (a0f * f + (1 - a0f) * Math.pow(f, 1.7)) * L
      // 뻗은 팔: 뿌리에서 rootDir 방향으로 나와 목표 쪽으로 완만하게 휨. 옆으로 벗어나는 만큼만 더함
      const bow = t.reach > 0 && t.rootDir ? t.reach : 0
      const bowC = Math.min(0.7, L * 0.2) // 가장 많이 휘는 자리 (뿌리에서 m)
      if (bow) {
        _t.subVectors(n[n.length - 1], n[0]).normalize()
        const along = t.rootDir.dot(_t)
        _bow.copy(t.rootDir).addScaledVector(_t, -along)
        _bow.multiplyScalar((bow * bowC) / Math.E / Math.max(0.35, along))
      }
      // 1) 뼈 자리
      const pts = arm.pts
      let seg = 1
      for (let k = 0; k < arm.bones.length; k++) {
        const s = place(arm.frac[k])
        while (seg < n.length - 1 && cum[seg] < s) seg++
        const a0 = n[seg - 1]
        const a1 = n[seg]
        const span = cum[seg] - cum[seg - 1]
        const u = span > 1e-6 ? THREE.MathUtils.clamp((s - cum[seg - 1]) / span, 0, 1) : 0
        pts[k].lerpVectors(a0, a1, u)
        if (bow) pts[k].addScaledVector(_bow, (s / bowC) * Math.exp(1 - s / bowC) * (1 - s / L))
      }
      // 2) 뼈 방향·길이·굵기
      const last = arm.bones.length - 1
      // 처음 '위' 방향: 쉬는 자세의 뿌리를 지금 방향으로 가장 짧게 돌린 것
      // (몸 위쪽을 그대로 쓰면 팔이 몸 위아래로 뻗을 때 방향을 못 정해 뿌리가 비틀림)
      _q.copy(arm.restT).transformDirection(bodyMatrix)
      _n.copy(arm.restN).transformDirection(bodyMatrix)
      _n.addScaledVector(_q, -_n.dot(_q)).normalize()
      _t.subVectors(pts[1], pts[0])
      if (_t.lengthSq() > 1e-10) _n.applyQuaternion(_turn.setFromUnitVectors(_q, _t.normalize()))
      for (let k = 0; k <= last; k++) {
        const k0 = Math.max(0, k - 1)
        const k1 = Math.min(last, k + 1)
        const f = arm.frac[k]
        const long = (place(arm.frac[k1]) - place(arm.frac[k0])) / ((arm.frac[k1] - arm.frac[k0]) * arm.len)
        // 늘어난 팔 굵기(반지름 m): 어깨 0.13 → 가운데 0.075 → 붙잡는 끝 0.11. 원래 길이면 모델 그대로
        const ss = THREE.MathUtils.smoothstep
        const R = THREE.MathUtils.lerp(0.13, 0.075, ss(f, 0, 0.4)) + 0.035 * ss(f, 0.75, 0.95)
        const thick = S * THREE.MathUtils.lerp(1, R / (ARM_R * S * (1 - ARM_TAPER * f)), e)
        _p.copy(pts[k])
        _t.subVectors(pts[k1], pts[k0])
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
