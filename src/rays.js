import * as THREE from 'three'

// 수면 빛줄기 (P1): 수면에서 비스듬히 내려오는 옅은 빛 띠.
// 띠는 월드에 고정된 자리에 있고, 카메라 둘레 span m 칸 안에서 감싸 돌아(wrap) 어디서나 보입니다.
// 한 번의 그리기 (인스턴스), 깊이 기록 안 함 → 먹선이 생기지 않음.

const vert = /* glsl */ `
attribute vec4 rayInfo; // x, z 자리 · 너비 · 씨앗
uniform float span;
uniform float topY;
uniform float len;
uniform vec3 slant;
varying vec2 vUv;
varying float vFade;
varying float vSeed;
void main() {
  vUv = uv;
  vSeed = rayInfo.w;
  vec2 c = cameraPosition.xz + mod(rayInfo.xy - cameraPosition.xz + span * 0.5, span) - span * 0.5;
  vec3 top = vec3(c.x, topY, c.y);
  vec3 axis = normalize(slant);
  float along = 1.0 - uv.y; // 0 수면 → 1 아래 끝
  vec3 mid = top + axis * len * 0.5;
  vec3 side = normalize(cross(axis, cameraPosition - mid));
  vec3 p = top + side * (uv.x - 0.5) * rayInfo.z + axis * along * len;
  float d = length(c - cameraPosition.xz);
  // 코앞(화면을 가림)과 칸 가장자리(감싸 돌 때 튐)는 흐리게
  vFade = smoothstep(6.0, 22.0, d) * (1.0 - smoothstep(span * 0.32, span * 0.48, d));
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`

const frag = /* glsl */ `
uniform float time;
uniform float strength;
uniform vec3 color;
varying vec2 vUv;
varying float vFade;
varying float vSeed;
void main() {
  // clamp 필수: 띠 끝에서 보간값이 0을 살짝 넘으면 pow(음수)=NaN → 후처리에서 검은 줄이 됨
  float t = clamp(1.0 - vUv.y, 0.0, 1.0);
  float a = pow(1.0 - t, 1.6) * smoothstep(0.0, 0.04, t);
  float e = sin(3.14159 * clamp(vUv.x, 0.0, 1.0));
  a *= e * e;
  a *= 0.55 + 0.45 * sin(time * (0.3 + vSeed * 0.4) + vSeed * 6.283);
  a *= vFade * strength;
  gl_FragColor = vec4(color, max(a, 0.0));
}`

export class LightRays {
  constructor(scene, surfaceY, count = 36) {
    const span = 220
    const base = new THREE.PlaneGeometry(1, 1)
    const geo = new THREE.InstancedBufferGeometry()
    geo.index = base.index
    geo.setAttribute('position', base.getAttribute('position'))
    geo.setAttribute('uv', base.getAttribute('uv'))
    // 고정 씨앗으로 자리 정하기 (매번 같은 배치)
    let s = 12345
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647)
    const info = new Float32Array(count * 4)
    for (let i = 0; i < count; i++) {
      info.set([rnd() * span, rnd() * span, 3 + rnd() * 10, rnd()], i * 4)
    }
    geo.setAttribute('rayInfo', new THREE.InstancedBufferAttribute(info, 4))
    geo.instanceCount = count

    this.mat = new THREE.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        span: { value: span },
        topY: { value: surfaceY },
        len: { value: 150 },
        // 해(main.js: 문어 기준 (40, 120, 25) 위치)에서 내려오는 방향
        slant: { value: new THREE.Vector3(-40, -120, -25) },
        time: { value: 0 },
        strength: { value: 0.16 },
        color: { value: new THREE.Color(0xe6fff4) },
      },
    })
    this.mesh = new THREE.Mesh(geo, this.mat)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 2 // 다른 투명 물체(입자)보다 뒤에
    scene.add(this.mesh)
  }

  // depth01: 0 수면 ~ 1 바닥. 깊을수록 옅게
  update(dt, depth01) {
    const u = this.mat.uniforms
    u.time.value += dt
    u.strength.value = THREE.MathUtils.lerp(0.5, 0.22, depth01)
  }
}
