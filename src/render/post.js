import * as THREE from 'three'

// 화풍 후처리 (P1): 장면을 한 번 그린 뒤 화면 전체에 한 번 더 칠합니다.
//  - 먹선: 깊이 차이·꺾임으로 외곽선 (화면 높이에 맞춰 굵기, 멀수록 옅게)
//  - 그림자 색: 어두운 곳을 회색 대신 남보라로, 경계에 산호색 띠 살짝
//  - 툰 단계 + 망점(중간 어두운 곳에 점)
//  - 물결 빛(코스틱): 위를 보는 면에 (깊이로 면 방향·월드 위치를 되살림)
//  - 속도감: 빠르면 가장자리로 번짐 + 속도선, 색판 어긋남
//  - 종이 결(초당 12번 바뀜) + 비네트
// 단계(tier): high / medium / low / off. 주소 ?fx=low 로 고정, 느리면 자동으로 한 단계씩 낮춤.

const TIERS = ['off', 'low', 'medium', 'high']

const vert = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`

const frag = /* glsl */ `
#include <packing>
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform vec2 res;
uniform float near;
uniform float far;
uniform float time;
uniform float speed;
uniform float depth01;
uniform float surfaceY;
uniform float fogDensity;
uniform mat4 projInv;
uniform mat4 camWorld;
uniform vec3 inkColor;
uniform vec3 shadeColor;
uniform vec3 edgeColor;
uniform vec3 paperColor;
varying vec2 vUv;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

float linDepth(vec2 uv) {
  float d = texture2D(tDepth, uv).x;
  return perspectiveDepthToViewZ(d, near, far) * -1.0;
}

vec3 viewPos(vec2 uv) {
  float d = texture2D(tDepth, uv).x;
  vec4 p = projInv * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  return p.xyz / p.w;
}

// 색판 어긋남: 빨강·파랑을 반대로 조금 밀어 찍음
vec3 fetch(vec2 uv, vec2 mis) {
#ifdef MISREG
  return vec3(texture2D(tColor, uv + mis).r, texture2D(tColor, uv).g, texture2D(tColor, uv - mis).b);
#else
  return texture2D(tColor, uv).rgb;
#endif
}

float caustic(vec2 p, float t) {
  vec2 q = p * 0.12;
  float c = 0.0;
  c += sin(q.x * 1.7 + t * 0.9 + sin(q.y * 1.3 + t * 0.6) * 1.8);
  c += sin(q.y * 1.9 - t * 0.7 + sin(q.x * 1.1 - t * 0.5) * 1.6);
  c += sin((q.x + q.y) * 1.3 + t * 0.4);
  c = abs(c) / 3.0;
  return pow(1.0 - c, 6.0);
}

void main() {
  vec2 uv = vUv;
  vec2 px = 1.0 / res;
  float scale = max(1.0, res.y / 720.0);
  vec2 fromC = uv - 0.5;
  float r = length(fromC * vec2(res.x / res.y, 1.0));
  float t12 = floor(time * 12.0) / 12.0;

  vec2 mis = vec2(1.2, 0.6) * px * scale * (1.0 + speed * 2.5);

  // ── 바탕 색 (+ 빠를 때 가장자리로 번짐)
  vec3 col = fetch(uv, mis);
#ifdef SMEAR
  if (speed > 0.05) {
    float amt = speed * 0.045 * smoothstep(0.15, 0.75, r);
    vec3 acc = col;
    for (int i = 1; i <= SMEAR; i++) {
      acc += fetch(uv - fromC * amt * float(i) / float(SMEAR), mis);
    }
    col = acc / float(SMEAR + 1);
  }
#endif

  // ── 깊이로 먹선
  float dc = texture2D(tDepth, uv).x;
  bool sky = dc >= 0.99999;
  float ink = 0.0;
  float lc = 0.0;
  if (!sky) {
    lc = linDepth(uv);
    vec2 o = px * scale * 1.1;
    float l = linDepth(uv - vec2(o.x, 0.0));
    float rr = linDepth(uv + vec2(o.x, 0.0));
    float d = linDepth(uv - vec2(0.0, o.y));
    float u = linDepth(uv + vec2(0.0, o.y));
    // 앞면이 뒤 배경과 갈라지는 곳 (실루엣)
    float jump = max(max(l, rr), max(d, u)) - lc;
    float sil = smoothstep(0.04, 0.12, jump / lc);
    // 면이 꺾이는 곳 (주름)
    float lap = abs(l + rr - 2.0 * lc) + abs(u + d - 2.0 * lc);
    float crease = smoothstep(0.012, 0.035, lap / lc);
    // 안개에 묻힌 물체는 선도 같이 묻힘 (안 그러면 보이지 않는 물체의 테두리만 떠 보임)
    float fogK = fogDensity * lc;
    float fade = exp(-fogK * fogK * 1.6) * (1.0 - smoothstep(60.0, 260.0, lc));
    ink = max(sil, crease * 0.7) * fade;
  }

  // ── 물결 빛 (위를 보는 면)
#ifdef CAUSTICS
  if (!sky) {
    vec3 vp = viewPos(uv);
    vec3 vx = viewPos(uv + vec2(px.x, 0.0)) - vp;
    vec3 vy = viewPos(uv + vec2(0.0, px.y)) - vp;
    vec3 nv = normalize(cross(vx, vy));
    vec3 nw = normalize(mat3(camWorld) * nv);
    vec3 wp = (camWorld * vec4(vp, 1.0)).xyz;
    float upness = smoothstep(0.55, 0.9, nw.y);
    float under = clamp((surfaceY - wp.y) / surfaceY, 0.0, 1.0);
    float c = caustic(wp.xz, time) * upness * (1.0 - smoothstep(30.0, 140.0, lc)) * mix(1.0, 0.45, under);
    col += vec3(0.75, 1.0, 0.9) * c * 0.35;
  }
#endif

  // ── 그림자 색: 어두운 곳은 남보라로, 밝음 경계에 산호 띠
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  float dark = 1.0 - smoothstep(0.04, 0.32, lum);
  col = mix(col, col * shadeColor + vec3(0.004, 0.004, 0.012), dark * 0.8);
  float band = smoothstep(0.1, 0.18, lum) * (1.0 - smoothstep(0.18, 0.28, lum));
  col = mix(col, col * edgeColor, band * 0.18 * (sky ? 0.0 : 1.0));

  col = mix(col, inkColor, ink * 0.85);

#ifdef TONE_MAPPING
  col = toneMapping(col);
#endif
  col = clamp(col, 0.0, 1.0);

  // ── 툰 단계 (부드럽게)
  float l2 = dot(col, vec3(0.299, 0.587, 0.114));
  float steps = 5.0;
  float q = floor(l2 * steps) / steps;
  float qs = q + smoothstep(0.35, 0.65, fract(l2 * steps)) / steps;
  col *= mix(1.0, qs / max(l2, 1e-3), 0.3);

  // ── 망점 (중간 어두운 곳)
#ifdef HALFTONE
  // 가까운 물체에만 (물·안개엔 안 찍음)
  float near01 = sky ? 0.0 : 1.0 - smoothstep(25.0, 90.0, lc);
  float mid = smoothstep(0.06, 0.18, l2) * (1.0 - smoothstep(0.3, 0.45, l2)) * near01;
  vec2 g = mat2(0.7071, -0.7071, 0.7071, 0.7071) * (uv * res / (5.0 * scale));
  float dd = length(fract(g) - 0.5);
  float rad = 0.42 * (1.0 - l2 * 1.6);
  float dotm = 1.0 - smoothstep(rad - 0.08, rad + 0.08, dd);
  col = mix(col, col * shadeColor * 0.6, dotm * mid * 0.35);
#endif

  // ── 속도선
  if (speed > 0.1) {
    float a = atan(fromC.y, fromC.x);
    float fa = a * 160.0;
    float seg = floor(fa);
    float on = step(0.9, hash(vec2(seg, t12)));
    // 선 하나가 칸 가운데로 가늘게 (바깥으로 갈수록 굵어짐)
    float w = abs(fract(fa) - 0.5);
    on *= 1.0 - smoothstep(0.08 + r * 0.25, 0.14 + r * 0.25, w);
    float len = smoothstep(0.5 - speed * 0.1, 0.85, r);
    col = mix(col, paperColor, on * len * smoothstep(0.1, 0.6, speed) * 0.35);
  }

  // ── 종이 결 + 비네트
  float grain = hash(floor(uv * res / scale) + t12 * 37.0) - 0.5;
  col += grain * 0.045;
  col = mix(col, inkColor * 0.6, smoothstep(0.55, 1.05, r) * 0.45);

  gl_FragColor = linearToOutputTexel(vec4(col, 1.0));
}`

export function pickTier(touch) {
  const q = new URLSearchParams(location.search).get('fx')
  if (TIERS.includes(q)) return q
  return touch ? 'medium' : 'high'
}

export class Post {
  constructor(renderer, tier) {
    this.renderer = renderer
    this.size = new THREE.Vector2()
    this.time = 0
    this.speed = 0
    this.locked = TIERS.includes(new URLSearchParams(location.search).get('fx'))
    this.slow = 0
    this.frames = 0
    this.cool = 3 // 시작 직후(셰이더 준비)엔 재지 않음

    this.mat = new THREE.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tColor: { value: null },
        tDepth: { value: null },
        res: { value: new THREE.Vector2() },
        near: { value: 0.1 },
        far: { value: 1000 },
        time: { value: 0 },
        speed: { value: 0 },
        depth01: { value: 0 },
        surfaceY: { value: 160 },
        fogDensity: { value: 0 },
        projInv: { value: new THREE.Matrix4() },
        camWorld: { value: new THREE.Matrix4() },
        inkColor: { value: new THREE.Color(0x1a1838) },
        // 곱하는 배율 (색 공간 변환 없이 그대로): 어두운 곳은 빨강·초록을 줄이고 파랑을 살짝 올림 → 남보라
        shadeColor: { value: new THREE.Vector3(0.62, 0.6, 1.15) },
        edgeColor: { value: new THREE.Vector3(1.5, 0.95, 0.8) }, // 산호 띠
        paperColor: { value: new THREE.Color(0xfff4de) },
      },
    })
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat)
    this.quad.frustumCulled = false
    this.scene = new THREE.Scene()
    this.scene.add(this.quad)
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
    this.setTier(tier)
  }

  setTier(tier) {
    this.tier = tier
    this.rt?.dispose()
    this.rt?.depthTexture?.dispose()
    this.rt = null
    if (tier === 'off') return
    const D = {}
    if (tier !== 'low') {
      D.CAUSTICS = ''
      D.HALFTONE = ''
      D.MISREG = ''
    }
    if (tier === 'high') D.SMEAR = 6
    else if (tier === 'medium') D.SMEAR = 3
    this.mat.defines = D
    this.mat.needsUpdate = true
    // 낮은 단계는 장면을 작게 그림
    this.scale = tier === 'low' ? 0.75 : 1
    const depth = new THREE.DepthTexture(1, 1)
    depth.type = THREE.UnsignedIntType
    this.rt = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      depthTexture: depth,
      samples: tier === 'high' ? 4 : 0,
    })
    this.resize()
  }

  resize() {
    if (!this.rt) return
    this.renderer.getDrawingBufferSize(this.size)
    const w = Math.max(1, Math.round(this.size.x * this.scale))
    const h = Math.max(1, Math.round(this.size.y * this.scale))
    this.rt.setSize(w, h)
    this.mat.uniforms.res.value.set(w, h)
  }

  // speed01: 0~1 (빠를수록 번짐·속도선), depth01: 0 수면 ~ 1 바닥
  render(scene, camera, dt, speed01 = 0, depth01 = 0, surfaceY = 160) {
    this.watch(dt)
    if (!this.rt) return this.renderer.render(scene, camera)
    this.time += dt
    this.speed += (speed01 - this.speed) * Math.min(1, dt * 6)
    const u = this.mat.uniforms
    u.tColor.value = this.rt.texture
    u.tDepth.value = this.rt.depthTexture
    u.near.value = camera.near
    u.far.value = camera.far
    u.time.value = this.time
    u.speed.value = this.speed
    u.depth01.value = depth01
    u.surfaceY.value = surfaceY
    u.fogDensity.value = scene.fog?.density ?? 0
    u.projInv.value.copy(camera.projectionMatrixInverse)
    u.camWorld.value.copy(camera.matrixWorld)

    const r = this.renderer
    r.setRenderTarget(this.rt)
    r.render(scene, camera)
    r.setRenderTarget(null)
    r.render(this.scene, this.cam)
  }

  // 2초 평균 프레임이 24ms를 넘으면 한 단계 낮춤 (주소로 고정했으면 그대로)
  watch(dt) {
    if (this.locked || this.tier === 'low' || this.tier === 'off') return
    if (this.cool > 0) {
      this.cool -= dt
      return
    }
    this.slow += dt
    this.frames++
    if (this.slow < 2) return
    const avg = this.slow / this.frames
    this.slow = 0
    this.frames = 0
    if (avg > 0.024) {
      const next = TIERS[TIERS.indexOf(this.tier) - 1]
      console.info(`화풍 단계 낮춤: ${this.tier} → ${next} (평균 ${(avg * 1000).toFixed(0)}ms)`)
      this.setTier(next)
      this.cool = 3
    }
  }
}
