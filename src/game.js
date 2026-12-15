import * as THREE from 'three'
import { CONFIG } from './config.js'
import { Input } from './input.js'
import { buildCity } from './world/city.js'
import { createLoader } from './loading.js'
import { setupTouch, isTouchDevice } from './touch.js'
import { Player } from './player.js'
import { Octopus } from './octopus.js'
import { FollowCamera } from './camera.js'
import { Effects } from './fx.js'
import { Race, fmt } from './race.js'
import { Post, pickTier } from './render/post.js'
import { Accents } from './accents.js'
import { LightRays } from './rays.js'
import { FishSchools } from './world/fish.js'
import { GameAudio } from './audio.js'

// (시작 화면의 멈춤 알림에 어디까지 왔는지 보여 줌: index.html)
window.__stage = '소리 준비'
// 소리는 맵 불러오는 동안에도 첫 클릭이면 켜지게 먼저 만듦
const audio = new GameAudio()
window.__stage = '그래픽(WebGL) 준비'

const canvas = document.getElementById('scene')
// 휴대폰은 화면이 작고 GPU가 약하니 해상도·그림자를 낮춤
const TOUCH = isTouchDevice()
// 화풍 후처리를 쓰면 캔버스 자체 안티에일리어싱은 쓰이지 않으니 끔 (high 단계는 자체 MSAA)
const FX_TIER = pickTier(TOUCH)
const renderer = new THREE.WebGLRenderer({ canvas, antialias: FX_TIER === 'off', powerPreference: 'high-performance' })
renderer.setPixelRatio(Math.min(devicePixelRatio, TOUCH ? 1.25 : 1.75))
renderer.setSize(innerWidth, innerHeight)
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFShadowMap
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.05

const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(CONFIG.camera.fov, innerWidth / innerHeight, 0.1, 1200)

// 물 색: 수면 근처 밝은 청록 → 깊은 곳 남색
const SHALLOW = new THREE.Color(0x6fc4c0)
const DEEP = new THREE.Color(0x1d4668) // 너무 어두우면 바닥 구역이 안 보여서 조금 밝게
scene.background = SHALLOW.clone()
scene.fog = new THREE.FogExp2(SHALLOW.clone(), 0.0085)

const hemi = new THREE.HemisphereLight(0xc9f2e3, 0x1b2f52, 1.4)
scene.add(hemi)
const sun = new THREE.DirectionalLight(0xffe6a3, 2.2)
sun.castShadow = true
sun.shadow.mapSize.setScalar(TOUCH ? 1024 : 2048)
const sc = sun.shadow.camera
sc.left = sc.bottom = -60
sc.right = sc.top = 60
sc.near = 1
sc.far = 400
sun.shadow.bias = -0.0005
scene.add(sun, sun.target)

// 그림자 카메라 위치를 해 방향에서 본 평면(오른쪽·위) 위에서 texel 크기로 반올림
const SUN_OFF = new THREE.Vector3(40, 120, 25)
const _sunF = SUN_OFF.clone().negate().normalize()
const _sunR = new THREE.Vector3().crossVectors(_sunF, new THREE.Vector3(0, 1, 0)).normalize()
const _sunU = new THREE.Vector3().crossVectors(_sunR, _sunF)
const _sunT = new THREE.Vector3()
function sunSnap(p, out) {
  const texel = (sc.right - sc.left) / sun.shadow.mapSize.x
  const x = Math.round(p.dot(_sunR) / texel) * texel
  const y = Math.round(p.dot(_sunU) / texel) * texel
  const z = Math.round(p.dot(_sunF)) // 깊이 쪽도 1 m 단위 (깊이 값이 계속 바뀌며 생기는 얼룩 방지)
  return out.copy(_sunR).multiplyScalar(x).addScaledVector(_sunU, y).addScaledVector(_sunF, z)
}

// 기본은 MapSmith로 구운 잠긴 도시(SunkenCity). ?map=이름 으로 다른 구운 맵, ?map=city 면 예전 코드 도시.
// 불러오는 동안 시작 화면에 진행률, 실패하면 [다시 시도] / [기본 도시로](코드 도시).
window.__stage = '맵 불러오기 시작'
const DEFAULT_MAP = 'SunkenCity'
const loader = createLoader()
async function loadWorld() {
  const mapName = new URLSearchParams(location.search).get('map') || DEFAULT_MAP
  if (mapName === 'city') return buildCity(scene)
  for (;;) {
    try {
      loader.progress(0, 0)
      // (불러오는 코드·BVH는 그때만 따로 내려받음)
      const { loadMapSmith } = await import('./world/mapsmith.js')
      return await loadMapSmith(scene, mapName, (l, t) => loader.progress(l, t))
    } catch (err) {
      console.error('맵 불러오기 실패:', err)
      if ((await loader.fail()) === 'default') {
        const url = new URL(location.href)
        url.searchParams.set('map', 'city')
        history.replaceState(null, '', url)
        return buildCity(scene)
      }
    }
  }
}
// 문어 모델도 맵과 같이 받음 (실패하면 시작 화면에 오류와 [새로 고침]이 나옴)
const octopusLoading = Octopus.load(scene)
octopusLoading.catch(() => {}) // 맵을 기다리는 동안 먼저 실패해도 아래 await에서 처리
const world = await loadWorld()
window.__stage = '문어 불러오기'
const octopus = await octopusLoading
window.__stage = '게임 준비'
const input = new Input(canvas)
setupTouch(input)
const player = new Player(world)
octopus.reset(player.pos)
octopus.onStep = (speed) => { if (playing) audio.step(speed) }
const follow = new FollowCamera(camera, world)
const fx = new Effects(scene, world)
const race = new Race(scene, world)
const post = new Post(renderer, FX_TIER)
const accents = new Accents()
const rays = new LightRays(scene, CONFIG.world.surfaceY, FX_TIER === 'low' ? 18 : 36)
const fish = new FishSchools(scene, world, FX_TIER === 'low' || FX_TIER === 'off' ? 0.5 : 1, CONFIG.world.surfaceY)

// ── HUD
const $ = (id) => document.getElementById(id)
const hud = {
  count: $('race-count'), time: $('race-time'), depth: $('depth'), speed: $('speed'), ink: $('ink'),
  pointer: $('pointer'), pointerDist: $('pointer-dist'), retL: $('reticle-l'), retR: $('reticle-r'),
  charge: $('charge'), chargeBar: $('charge-bar'), toast: $('toast'),
}
let toastTimer = 0
function toast(text, ms = 1200) {
  hud.toast.textContent = text
  hud.toast.classList.add('show')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => hud.toast.classList.remove('show'), ms)
}
const _p = new THREE.Vector3()
function toScreen(v) {
  _p.copy(v).project(camera)
  return { x: (_p.x * 0.5 + 0.5) * innerWidth, y: (-_p.y * 0.5 + 0.5) * innerHeight, behind: _p.z > 1 }
}
function placeReticle(el, arm) {
  const show = arm.state === 'attached' || arm.hasAim
  if (!show) return (el.style.display = 'none')
  const s = toScreen(arm.state === 'attached' ? arm.anchor : arm.aim)
  if (s.behind) return (el.style.display = 'none')
  el.style.display = 'block'
  el.style.left = s.x + 'px'
  el.style.top = s.y + 'px'
  el.classList.toggle('attached', arm.state === 'attached')
}
function updateHud() {
  hud.count.textContent = `${race.next} / ${race.points.length}`
  hud.time.textContent = fmt(race.time)
  hud.depth.textContent = Math.max(0, CONFIG.world.surfaceY - player.pos.y).toFixed(0)
  hud.speed.textContent = (player.speed() * 3.6).toFixed(0)
  hud.ink.classList.toggle('empty', player.ink <= 0)
  placeReticle(hud.retL, player.arms[0])
  placeReticle(hud.retR, player.arms[1])
  hud.charge.style.display = player.slingCharge > 0 ? 'block' : 'none'
  hud.chargeBar.style.width = player.slingCharge * 100 + '%'

  // 다음 진주 화살표: 화면 안이면 진주 위에, 밖이면 화면 가장자리에
  const t = race.target()
  if (!t) return (hud.pointer.style.display = 'none')
  hud.pointer.style.display = 'block'
  const s = toScreen(t)
  const cx = innerWidth / 2
  const cy = innerHeight / 2
  let dx = s.x - cx
  let dy = s.y - cy
  if (s.behind) {
    dx = -dx
    dy = -dy
  }
  // 터치 화면은 양옆 버튼에 가리지 않게 더 안쪽에
  const touchUi = document.body.classList.contains('touch')
  const mx = Math.min(touchUi ? 190 : 60, cx * 0.6)
  const my = touchUi ? 80 : 60
  const inside = !s.behind && Math.abs(dx) < cx - mx && Math.abs(dy) < cy - my
  if (!inside) {
    const k = Math.min((cx - mx) / Math.abs(dx || 1e-3), (cy - my) / Math.abs(dy || 1e-3))
    dx *= k
    dy *= k
  } else dy -= 40
  hud.pointer.style.left = cx + dx + 'px'
  hud.pointer.style.top = cy + dy + 'px'
  hud.pointer.firstElementChild.style.transform = `rotate(${inside ? 90 : (Math.atan2(dy, dx) * 180) / Math.PI}deg)`
  hud.pointerDist.textContent = player.pos.distanceTo(t).toFixed(0) + ' m'
}

// ── 메인 화면: 시작 전에는 카메라가 시작 탑 위 문어 둘레를 천천히 돌며 도시를 보여 줌(attract)
// 시작하면 그 자리에서 게임 카메라로 0.9초 동안 부드럽게 옮겨 감
let playing = false
let blendT = 1
const attract = { a: 0.6, pos: new THREE.Vector3(), quat: new THREE.Quaternion() }
const _aLook = new THREE.Vector3()
const _aRight = new THREE.Vector3()
function updateAttract(dt) {
  attract.a += dt
  const t = attract.a
  const c = player.pos
  // 문어 어깨 너머로 도시(맵 가운데) 쪽을 봄. 좌우로 천천히 흔들며, 탑 가운데(등불 방)는 피해서 바깥쪽에서
  const toCity = Math.atan2(-c.x, -c.z) // 문어 → 맵 가운데 방향
  const outward = Math.atan2(c.x - (world.markers?.lighthouse_base?.x ?? c.x), c.z - (world.markers?.lighthouse_base?.z ?? c.z) + 1e-3)
  const side0 = -Math.sign(Math.sin(outward - toCity)) || 1 // 탑 바깥쪽
  const th = toCity + Math.PI + side0 * (0.55 + 0.35 * Math.sin(t * 0.11))
  const r = 10 + Math.sin(t * 0.17) * 1.2
  camera.position.set(c.x + Math.sin(th) * r, c.y + 6 + Math.sin(t * 0.13) * 1, c.z + Math.cos(th) * r)
  camera.up.set(0, 1, 0)
  // 메뉴가 왼쪽에 있으니 문어가 화면 오른쪽에 오게 시선을 왼쪽으로 비킴 (좁은 세로 화면은 가운데)
  // 시선은 문어 너머 아래쪽 도시로 조금 내림
  _aRight.subVectors(c, camera.position).cross(camera.up).normalize()
  const wide = innerWidth > innerHeight * 1.1
  _aLook.copy(c).addScaledVector(_aRight, wide ? -4 : 0)
  _aLook.y -= wide ? 1.5 : 3.5
  camera.lookAt(_aLook)
  camera.fov = CONFIG.camera.fov
  camera.updateProjectionMatrix()
}
document.body.classList.add('menu')
loader.ready(() => {
  playing = true
  blendT = 0
  attract.pos.copy(camera.position)
  attract.quat.copy(camera.quaternion)
  // 게임 카메라는 도시(맵 가운데) 쪽을 보며 시작 (메인 화면 시선 그대로 두면 등불 방에 막혀 카메라가 수면까지 밀려 올라감)
  if (world.markers) {
    follow.yaw = Math.atan2(-player.pos.x, -player.pos.z)
    follow.updateBasis()
  }
  document.body.classList.remove('menu')
  audio.unlock()
  audio.play('splash_in')
  audio.setMusic('race')
  if (document.body.classList.contains('touch')) {
    // 휴대폰: 주소창을 숨기려고 전체 화면 시도 (안 되는 기기는 그냥 넘어감)
    document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })?.catch?.(() => {})
  } else {
    canvas.requestPointerLock?.()?.catch?.(() => {})
  }
}, { pearls: race.points.length, best: race.best, fmt })

// 소리 창: 배경음·효과음 크기 + 끄기 (메인 화면 [소리] 버튼, 게임 중 V 키·♪ 버튼)
const soundBtn = $('start-sound')
const volPanel = $('volume')
const muteBtn = $('vol-mute')
const showMute = (m) => {
  soundBtn.setAttribute('aria-pressed', String(!m)) // 꺼져 있으면 메인 화면 버튼에 줄이 그어짐
  muteBtn.setAttribute('aria-pressed', String(m))
  muteBtn.textContent = m ? '소리 켜기' : '소리 끄기'
}
audio.onMute = showMute
showMute(audio.muted)
for (const kind of ['music', 'sfx']) {
  const slider = $('vol-' + kind)
  const label = $('vol-' + kind + '-v')
  slider.value = String(Math.round(audio.volume[kind] * 100))
  label.textContent = slider.value + '%'
  slider.addEventListener('input', () => {
    label.textContent = slider.value + '%'
    audio.setVolume(kind, slider.value / 100)
  })
  // 효과음은 손을 떼면 들어 보기
  if (kind === 'sfx') slider.addEventListener('change', () => audio.play('jump'))
}
function toggleVolume(open = volPanel.hidden) {
  volPanel.hidden = !open
  soundBtn.setAttribute('aria-expanded', String(open))
  if (open) {
    audio.unlock()
    if (document.pointerLockElement) document.exitPointerLock() // 마우스로 막대를 움직이게
  }
}
soundBtn.addEventListener('click', (e) => {
  e.stopPropagation()
  audio.play('ui_click')
  toggleVolume()
})
$('vol-close').addEventListener('click', () => toggleVolume(false))
muteBtn.addEventListener('click', () => audio.setMuted(!audio.muted))
// 창 안의 키는 게임으로 보내지 않음 (Enter로 게임이 시작되는 것 등). Esc는 닫기
volPanel.addEventListener('keydown', (e) => {
  if (e.code === 'Escape') toggleVolume(false)
  if (e.code !== 'KeyV' && e.code !== 'KeyM') e.stopPropagation()
})
$('start-help').addEventListener('click', () => audio.play('ui_click'))

// 진주: 빨려 오기 시작·먹음(먹을수록 음이 한 칸씩 올라감)·완주
const PENTA = [0, 2, 4, 7, 9]
let lastNext = 0
let lastSuck = false
let lastFinished = false
function raceSounds() {
  if (race.suck && !lastSuck) audio.play('pearl_suck')
  lastSuck = !!race.suck
  if (race.next > lastNext) {
    const n = race.next - 1
    const semi = PENTA[n % 5] + 12 * Math.floor(n / 5)
    audio.play('pearl', { rate: Math.pow(2, Math.min(semi, 19) / 12), vary: 0 })
  }
  lastNext = race.next
  if (race.finished && !lastFinished) audio.setMusic('finish')
  lastFinished = race.finished
}

function restart() {
  player.reset()
  octopus.reset(player.pos)
  race.reset()
  lastNext = 0
  if (audio.wantMusic !== 'race') audio.setMusic('race')
  toast('다시 시작', 700)
}

const water = new THREE.Color()
const _zone = new THREE.Color()
// a에서 0, b에서 1 (a > b여도 됨)
const _ss = (a, b, v) => (a < b ? THREE.MathUtils.smoothstep(v, a, b) : 1 - THREE.MathUtils.smoothstep(v, b, a))
function zoneWater(p) {
  _zone.setRGB(1, 1, 1)
  const mix = (r, g, b, k) => _zone.lerp(new THREE.Color(r, g, b), k)
  mix(1.0, 0.9, 1.12, _ss(-105, -140, p.z) * 0.6) // 북 아치: 보라
  mix(1.1, 0.97, 0.86, _ss(105, 140, p.x) * 0.6) // 동 배 무덤: 녹빛
  mix(0.9, 1.08, 0.94, _ss(-105, -140, p.x) * 0.6) // 서 해초 숲: 초록
  return _zone
}
let last = performance.now()
function frame(now) {
  const dt = THREE.MathUtils.clamp((now - last) / 1000, 0, 1 / 30)
  last = now
  tick(dt)
  requestAnimationFrame(frame)
}

function tick(dt) {
  if (!playing) return tickMenu(dt)
  if (input.pressed.has('KeyR')) restart()
  if (input.pressed.has('KeyH')) document.body.classList.toggle('help') // 조작법 켜고 끄기
  if (input.pressed.has('KeyV')) toggleVolume() // 소리 창

  follow.updateBasis()
  player.update(dt, input, follow)
  for (const e of player.events) {
    fx.onEvent(e, player)
    accents.onEvent(e)
    octopus.onEvent(e)
    audio.onEvent(e)
    if (e.type === 'sling') {
      follow.kick(0.5 + e.charge * 0.5)
      toast(e.charge > 0.9 ? '최대 새총!' : '새총!', 600)
    }
    if (e.type === 'launch') follow.kick(0.4)
    if (e.type === 'land' && e.impact > 25) follow.kick(Math.min(0.8, e.impact / 60))
    if (e.type === 'attach') follow.kick(0.12)
  }
  follow.update(dt, input, player)
  if (blendT < 1) {
    // 메인 화면 카메라 → 게임 카메라
    blendT = Math.min(1, blendT + dt / 0.9)
    const k = blendT * blendT * (3 - 2 * blendT)
    camera.position.lerpVectors(attract.pos, camera.position, k)
    camera.quaternion.slerpQuaternions(attract.quat, camera.quaternion, k)
  }
  octopus.update(dt, player, follow.forward)
  octopus.fadeNear(camera.position)
  fx.update(dt, player, camera)
  race.update(dt, player, camera, toast)
  raceSounds()
  audio.update(player)
  renderWorld(dt)
  updateHud()
  input.endFrame()
}

// 메인 화면: 게임은 멈추고 카메라만 돎. 물·물고기·해초·빛줄기는 그대로 움직임
function tickMenu(dt) {
  updateAttract(dt)
  follow.updateBasis()
  octopus.update(dt, player, follow.forward)
  renderWorld(dt)
  input.endFrame()
}

function renderWorld(dt) {
  // 수심에 따라 물 색
  const depth01 = THREE.MathUtils.clamp((CONFIG.world.surfaceY - camera.position.y) / CONFIG.world.surfaceY, 0, 1)
  water.copy(SHALLOW).lerp(DEEP, Math.pow(depth01, 0.8))
  // 구역 물빛 (맵 표면 구역 색과 같은 방향, 약하게)
  if (world.markers) water.multiply(zoneWater(camera.position))
  scene.background.copy(water)
  scene.fog.color.copy(water)
  scene.fog.density = THREE.MathUtils.lerp(0.006, 0.011, depth01)
  hemi.intensity = THREE.MathUtils.lerp(1.5, 0.95, depth01)
  rays.update(dt, depth01)
  fish.update(dt, player.pos, camera.position)
  world.update?.(dt)

  // 그림자는 문어 주변만. 그림자 카메라를 그림자 맵 한 칸(texel) 단위로만 옮김:
  // 조금씩 따라 움직이면 그림자 칸 격자가 같이 밀려서 난간·설비 그림자 가장자리가 네모나게 깜빡임
  sunSnap(player.pos, _sunT)
  sun.position.copy(_sunT).add(SUN_OFF)
  sun.target.position.copy(_sunT)

  const speed01 = THREE.MathUtils.clamp((player.speed() - 18) / 30, 0, 1)
  post.render(scene, camera, dt, speed01, depth01, CONFIG.world.surfaceY)
  accents.update(dt, camera)
}
requestAnimationFrame(frame)

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(innerWidth, innerHeight)
  post.resize()
})

// 개발 확인용 (브라우저 콘솔에서 상태 보기)
// tick(초)로 탭이 가려져 있어도 프레임을 직접 돌릴 수 있음
if (import.meta.env.DEV) {
  window.__game = {
    player, race, follow, world, CONFIG, input, octopus, post, accents, rays, fish, audio,
    tick: (sec, fps = 60) => {
      for (let i = 0; i < Math.round(sec * fps); i++) tick(1 / fps)
    },
  }
}
