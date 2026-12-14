import * as THREE from 'three'

// 맵 표면 무늬 (A안: 셰이더로 그림, 내려받는 그림 없음)
// MapSmith 맵의 메쉬 이름(재질)에 따라 무늬를 다르게 얹습니다.
//  건물: 창문 격자(벽 크기에 맞춰 칸 수를 정해 모서리에 딱 맞음) · 층 띠 · 창틀 · 녹물 줄기
//  바위: 지층 결 / 돌(등대): 벽돌 / 길·바닥: 시내는 포장 타일, 바깥은 모래 물결 / 판자·돛대: 나뭇결
//  공통: 바닥 가까이 이끼·때 + 따개비 점, 위를 보는 면에 모래
// 자잘한 무늬는 멀어지거나 화면에서 너무 작아지면 꺼져서 지글거리지 않습니다.

const KINDS = [
  [/dressleaf/i, 6], // 해초 잎: 물결에 흔들림
  [/solidleaf/i, 7], // 해초 줄기: 구역 색만
  [/building/i, 1],
  [/rock|ledge/i, 2],
  [/stone/i, 3],
  [/path/i, 4],
  [/plank|beam/i, 5],
]

const header = /* glsl */ `
varying vec3 vWPos;
varying vec3 vWNrm;
varying vec4 vFace;
float sdHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float sdNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(sdHash(i), sdHash(i + vec2(1.0, 0.0)), f.x), mix(sdHash(i + vec2(0.0, 1.0)), sdHash(i + 1.0), f.x), f.y);
}
// 구역 색: 북 아치 보라, 동 배 무덤 녹슨 주황, 서 해초 숲 초록, 남 등대 따뜻하게 (경계는 부드럽게)
vec3 sdZone(vec3 P) {
  vec3 t = vec3(1.0);
  t = mix(t, vec3(1.0, 0.86, 1.2), smoothstep(-105.0, -135.0, P.z) * 0.85);
  t = mix(t, vec3(1.18, 0.95, 0.78), smoothstep(105.0, 135.0, P.x) * 0.85);
  t = mix(t, vec3(0.86, 1.1, 0.94), smoothstep(-105.0, -135.0, P.x) * 0.85);
  t = mix(t, vec3(1.1, 1.0, 0.92), smoothstep(105.0, 135.0, P.z) * 0.6);
  return t;
}
`

const fragBody = /* glsl */ `
{
  vec3 N = normalize(vWNrm);
  vec3 P = vWPos;
  float dist = length(P - cameraPosition);
  float detail = 1.0 - smoothstep(80.0, 170.0, dist);
  float wall = 1.0 - smoothstep(0.45, 0.65, abs(N.y));
  float up = smoothstep(0.55, 0.85, N.y);
  vec3 tU = abs(N.y) > 0.9 ? vec3(0.0, 0.0, 1.0) : normalize(vec3(0.0, 1.0, 0.0) - N * N.y);
  vec3 tH = normalize(cross(tU, N));
  vec2 wuv = vec2(dot(P, tH), dot(P, tU));
  vec3 c = diffuseColor.rgb;
  float n1 = sdNoise(P.xz * 0.12 + P.y * 0.07);
  float n2 = sdNoise(wuv * 0.6 + 7.0);

#if SD_KIND == 1
  // ── 건물 창문: vFace = (벽 안 가로 m, 세로 m, 벽 너비, 벽 높이)
  if (vFace.z > 0.0) {
    float W = vFace.z, H = vFace.w;
    float nx = max(1.0, floor(W / 5.5));
    float ny = max(1.0, floor(H / 4.5));
    vec2 g = vec2(vFace.x / (W / nx), vFace.y / (H / ny));
    vec2 cell = floor(g);
    vec2 f = fract(g);
    vec2 fw = fwidth(g);
    float aa = (1.0 - smoothstep(0.15, 0.4, max(fw.x, fw.y))) * detail * wall;
    float wx = clamp(smoothstep(0.28 - fw.x, 0.28 + fw.x, f.x) - smoothstep(0.72 - fw.x, 0.72 + fw.x, f.x), 0.0, 1.0);
    float wy = clamp(smoothstep(0.34 - fw.y, 0.34 + fw.y, f.y) - smoothstep(0.8 - fw.y, 0.8 + fw.y, f.y), 0.0, 1.0);
    float seed = W * 13.1 + H * 7.3;
    float r = sdHash(cell + seed);
    // 유리: 벽색을 어둡고 푸르게 (새까맣지 않게)
    vec3 glass = c * mix(vec3(0.42, 0.55, 0.62), vec3(0.55, 0.7, 0.75), r);
    glass = mix(glass, vec3(0.22, 0.55, 0.45), step(0.96, r)); // 아직 불이 남은 창 (드물게)
    glass *= 1.0 - step(r, 0.12) * 0.6; // 깨져 텅 빈 창
    float has = step(0.18, sdHash(cell * 0.71 + seed + 2.0)); // 몇 칸은 막힌 벽
    c = mix(c, glass, wx * wy * aa * has);
    // 창 아래 턱 (밝게)
    float sill = (smoothstep(0.27, 0.31, f.y) - smoothstep(0.31, 0.34, f.y)) * wx * has;
    c = mix(c, c * 1.3, sill * aa);
    // 층 띠
    float slab = 1.0 - smoothstep(0.0, 0.05 + fw.y * 1.5, f.y);
    c *= 1.0 - slab * 0.22 * aa;
    // 녹물 줄기 (일부 창 아래로)
    float sc = step(0.72, sdHash(cell * 1.37 + 5.3 + seed)) * wx * has;
    float st = sc * step(f.y, 0.34) * smoothstep(0.0, 0.34, f.y) * (0.6 + 0.4 * sdNoise(vec2(f.x * 8.0, f.y * 2.0)));
    c = mix(c, c * vec3(0.7, 0.42, 0.28), st * 0.55 * aa);
  }
#elif SD_KIND == 2
  // ── 바위: 비스듬한 지층 결
  // 굵은 띠(약 6 m) + 가는 띠, 큰 얼룩
  float sv = P.y * 0.16 + (wuv.x * 0.03) + n1 * 1.4;
  float band = smoothstep(0.3, 0.7, fract(sv));
  float fine = smoothstep(0.4, 0.6, fract(sv * 3.7 + n2));
  c *= 0.78 + 0.26 * band + 0.08 * fine * detail;
  c *= 0.85 + 0.3 * sdNoise(wuv * 0.05 + 3.0);
#elif SD_KIND == 3
  // ── 돌: 벽돌 (줄마다 반 칸 어긋남)
  vec2 b = wuv / vec2(1.8, 0.9);
  b.x += step(1.0, mod(floor(b.y), 2.0)) * 0.5;
  vec2 bf = fract(b);
  vec2 bfw = fwidth(b);
  float baa = (1.0 - smoothstep(0.2, 0.45, max(bfw.x, bfw.y))) * detail * wall;
  float mortar = 1.0 - smoothstep(0.0, 0.05 + bfw.x, bf.x) * smoothstep(0.0, 0.1 + bfw.y, bf.y);
  c *= 1.0 - mortar * 0.25 * baa;
  c *= 1.0 + (sdHash(floor(b)) - 0.5) * 0.12 * baa;
#elif SD_KIND == 4
  // ── 바닥: 시내 안은 포장 타일, 바깥은 모래 물결
  float inCity = 1.0 - step(SD_CITY_R, max(abs(P.x), abs(P.z)));
  vec2 t = P.xz / 2.6;
  vec2 tf = fract(t);
  vec2 tw = fwidth(t);
  float taa = (1.0 - smoothstep(0.2, 0.45, max(tw.x, tw.y))) * detail * inCity;
  float line = 1.0 - smoothstep(0.0, 0.04 + tw.x, tf.x) * smoothstep(0.0, 0.04 + tw.y, tf.y);
  c *= 1.0 - line * 0.22 * taa;
  c *= 1.0 + (sdHash(floor(t)) - 0.5) * 0.14 * taa;
  float rip = sin(dot(P.xz, vec2(0.55, 0.3)) + n1 * 6.0);
  c *= 1.0 + 0.06 * rip * (1.0 - inCity) * detail;
#elif SD_KIND == 5
  // ── 나무: 판자 이음새 + 결
  vec2 pl = vec2(wuv.x * 0.25, wuv.y / 0.7);
  float seam = 1.0 - smoothstep(0.0, 0.08 + fwidth(pl.y) * 1.5, fract(pl.y));
  c *= 1.0 - seam * 0.28 * detail;
  c *= 0.9 + 0.16 * sdNoise(vec2(wuv.x * 0.8, floor(pl.y) * 3.1 + wuv.y * 4.0));
#endif

#if SD_KIND < 4 || SD_KIND == 5
  // ── 공통: 바닥 가까이 이끼·때, 따개비 점, 위쪽 면에 모래
  float low = 1.0 - smoothstep(1.5, 12.0 + n1 * 10.0, P.y);
  c = mix(c, c * vec3(0.5, 0.72, 0.55), low * 0.65 * wall);
  float bar = step(0.86, sdHash(floor(wuv * 3.0))) * low * detail * wall;
  c = mix(c, vec3(0.75, 0.72, 0.62), bar * 0.45);
  float sand = up * smoothstep(0.4, 0.7, n2 * 0.6 + n1 * 0.6);
  c = mix(c, vec3(0.72, 0.64, 0.46), sand * 0.6);
#endif
  c *= mix(vec3(1.0), sdZone(P), SD_KIND == 4 ? 0.5 : 1.0);
  diffuseColor.rgb = c;
}
`

// 흔들림 시간 (모든 표면 재질이 함께 씀). main에서 updateSurfaceDetail(dt)로 흘려 보냄
const sdTime = { value: 0 }
export function updateSurfaceDetail(dt) {
  sdTime.value += dt
}

// 건물 벽마다 (가로, 세로, 너비, 높이)를 꼭짓점에 넣음 → 창문 칸이 벽 모서리에 맞게
function addFaceInfo(mesh) {
  let geo = mesh.geometry
  if (geo.index) geo = geo.toNonIndexed()
  const pos = geo.getAttribute('position')
  const n = pos.count
  const P = []
  for (let i = 0; i < n; i++) P.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld))
  const tris = n / 3
  const nrm = []
  const groups = new Map()
  const e1 = new THREE.Vector3()
  const e2 = new THREE.Vector3()
  for (let t = 0; t < tris; t++) {
    const [a, b, c] = [P[t * 3], P[t * 3 + 1], P[t * 3 + 2]]
    const nn = new THREE.Vector3().crossVectors(e1.subVectors(b, a), e2.subVectors(c, a)).normalize()
    nrm.push(nn)
    const key = `${Math.round(nn.x * 20)},${Math.round(nn.y * 20)},${Math.round(nn.z * 20)},${Math.round(nn.dot(a) * 2)}`
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(t)
  }
  const info = new Float32Array(n * 4)
  const up = new THREE.Vector3(0, 1, 0)
  const pk = (v) => `${Math.round(v.x * 20)},${Math.round(v.y * 20)},${Math.round(v.z * 20)}`
  for (const list of groups.values()) {
    // 같은 평면 안에서 꼭짓점을 공유하는 삼각형끼리 한 벽으로 묶음
    const parent = list.map((_, i) => i)
    const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])))
    const owner = new Map()
    list.forEach((t, i) => {
      for (let k = 0; k < 3; k++) {
        const key = pk(P[t * 3 + k])
        if (owner.has(key)) parent[find(i)] = find(owner.get(key))
        else owner.set(key, i)
      }
    })
    const walls = new Map()
    list.forEach((t, i) => {
      const r = find(i)
      if (!walls.has(r)) walls.set(r, [])
      walls.get(r).push(t)
    })
    for (const ts of walls.values()) {
      const nn = nrm[ts[0]]
      const roof = Math.abs(nn.y) > 0.9
      const tU = roof ? new THREE.Vector3(0, 0, 1) : up.clone().addScaledVector(nn, -nn.y).normalize()
      const tH = new THREE.Vector3().crossVectors(tU, nn).normalize()
      let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity
      for (const t of ts) for (let k = 0; k < 3; k++) {
        const p = P[t * 3 + k]
        const u = p.dot(tH), v = p.dot(tU)
        u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v)
      }
      for (const t of ts) for (let k = 0; k < 3; k++) {
        const i = t * 3 + k
        const p = P[i]
        // 지붕·작은 면은 창문 없음 (너비 0)
        const W = roof || u1 - u0 < 2.5 || v1 - v0 < 3.5 ? 0 : u1 - u0
        info.set([p.dot(tH) - u0, p.dot(tU) - v0, W, v1 - v0], i * 4)
      }
    }
  }
  geo.setAttribute('faceInfo', new THREE.BufferAttribute(info, 4))
  mesh.geometry = geo
}

// root: 맵 장면. cityR: 포장 타일을 깔 시내 반 너비(m)
export function applySurfaceDetail(root, { cityR = 87 } = {}) {
  root.updateMatrixWorld(true)
  const cache = new Map()
  root.traverse((o) => {
    if (!o.isMesh) return
    const kind = KINDS.find(([re]) => re.test(o.name))?.[1]
    if (!kind) return
    // 창문은 큰 건물(building)만. 부서진 덩어리(buildingDark)는 때·모래만
    if (kind === 1 && !/dark/i.test(o.name)) addFaceInfo(o)
    const key = `${o.material.uuid}:${kind}`
    if (!cache.has(key)) {
      const m = o.material.clone()
      m.defines = { ...(m.defines || {}), SD_KIND: kind, SD_CITY_R: cityR.toFixed(1) }
      m.onBeforeCompile = (s) => {
        s.uniforms.sdTime = sdTime
        s.vertexShader = s.vertexShader
          .replace('void main() {', `varying vec3 vWPos;\nvarying vec3 vWNrm;\nvarying vec4 vFace;\nuniform float sdTime;\n${kind === 1 ? 'attribute vec4 faceInfo;' : ''}\nvoid main() {`)
          .replace(
            '#include <begin_vertex>',
            kind === 6 || kind === 7
              ? `#include <begin_vertex>
  // 해초 흔들림: 줄기와 잎이 같은 식으로 휘어서 잎이 줄기에 붙은 채로 움직임.
  // 바닥은 고정, 위로 갈수록 크게 (꼭대기 약 2 m). 줄기는 충돌이 있으니 아래쪽(붙는 곳)은 거의 안 움직임.
  {
    vec3 wp0 = (modelMatrix * vec4(transformed, 1.0)).xyz;
    float hk = clamp((wp0.y - 4.0) / 130.0, 0.0, 1.2);
    float amp = 1.8 * hk * (1.15 - 0.35 * hk); // 높이 35 m ≈ 0.45 m, 70 m ≈ 0.85 m, 꼭대기 ≈ 1.5 m
    float ph = sdTime * 1.35 + wp0.x * 0.045 + wp0.z * 0.03 - wp0.y * 0.03; // 물결이 위로 타고 올라감
    vec3 off = vec3(sin(ph), 0.0, 0.7 * cos(ph * 0.8 + 1.3)) * amp;
    ${kind === 6 ? `// 잎은 따로 펄럭임 (잎 안에서도 자리마다 달라서 비틀리듯 움직임)
    float fp = sdTime * 2.8 + dot(wp0, vec3(0.35, 0.21, 0.29));
    off += vec3(0.3 * sin(fp * 1.1), 0.6 * sin(fp), 0.3 * cos(fp * 0.9)) * (0.6 + hk);` : ''}
    transformed += inverse(mat3(modelMatrix)) * off;
  }`
              : '#include <begin_vertex>',
          )
          .replace(
            '#include <project_vertex>',
            `#include <project_vertex>
  vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
  vWNrm = inverseTransformDirection(transformedNormal, viewMatrix);
  vFace = ${kind === 1 ? 'faceInfo' : 'vec4(0.0)'};`,
          )
        s.fragmentShader = s.fragmentShader
          .replace('void main() {', `${header}\nvoid main() {`)
          .replace('#include <color_fragment>', `#include <color_fragment>\n${fragBody}`)
      }
      m.customProgramCacheKey = () => `sd${kind}`
      cache.set(key, m)
    }
    o.material = cache.get(key)
  })
}
