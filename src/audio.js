// 소리: 음악(메뉴·레이스·완주 징글) + 물속 배경음 + 속도 물살 + 효과음.
// 브라우저는 사람이 한 번 누르기 전에는 소리를 못 내므로, 첫 클릭·키에서 켭니다.
// 효과음 파일은 public/audio/sfx/<이름>.ogg (번갈아 낼 것은 <이름>_2.ogg …). 없는 파일은 조용히 건너뜀.
// M 키로 소리 끄고 켜기, 소리 창(V 키·메인 화면 [소리])에서 배경음·효과음 크기 (둘 다 저장됨).

const MUSIC = {
  // loop = 곡 설계의 루프 길이(초, loop.json). ogg 끝의 덧붙은 샘플을 건너뛰려고 정확히 지정
  menu: { url: '/audio/music/octo_menu.ogg', loop: 60, gain: 0.42 },
  race: { url: '/audio/music/octo_race.ogg', loop: 70, gain: 0.34 },
  finish: { url: '/audio/music/octo_finish.ogg', gain: 0.45 },
}
// 효과음 이름 → 기본 크기
const SFX = {
  // 당겨 날기는 자주 나서 작게. 점프 "뾰잉"·착지 "쿵"·새총·다이브 "슝"·먹물은 사용자 요청으로 조금 크게
  attach: 0.55, release: 0.35, sling: 0.62, charge: 0.3, jump: 0.42, zip: 0.3, ink: 0.5, dive: 0.4,
  land: 0.55, step: 0.16, land_hard: 0.95, thump: 0.9, pearl: 0.6, pearl_suck: 0.4, ui_click: 0.4, splash_in: 0.6,
}
const MUTE_KEY = 'octopusman.mute'
const VOL_KEY = 'octopusman.volume' // { music, sfx } 0~1 (소리 창의 막대)
const MUSIC_SCALE = 0.75 // 배경음 전체를 25% 낮춤 (2026-12-15 사용자 요청). 막대 100%가 이 크기
const MUSIC_LP = 1400 // 음악 저역 통과 기본 (Hz)
const MUSIC_LP_FAST = 4200 // 아주 빠를 때
const RUSH_MAX = 0.2 // 물살 소리 최대 크기 (예전 0.75는 점프할 때 "슉"이 너무 컸음)

export class GameAudio {
  constructor() {
    this.ctx = null
    this.muted = localStorage.getItem(MUTE_KEY) === '1'
    this.volume = { music: 1, sfx: 1 }
    try {
      const v = JSON.parse(localStorage.getItem(VOL_KEY) || '{}')
      for (const k of ['music', 'sfx']) if (Number.isFinite(v[k])) this.volume[k] = Math.min(1, Math.max(0, v[k]))
    } catch {
      // 저장값이 깨졌으면 기본값
    }
    this.buffers = new Map() // 이름 → AudioBuffer[] (없으면 [])
    this.music = null // { name, src, gain }
    this.wantMusic = 'menu'
    this.speed01 = 0
    this.diving = false
    this.charge = null
    const unlock = () => this.unlock()
    addEventListener('pointerdown', unlock, { capture: true })
    addEventListener('keydown', unlock, { capture: true })
    addEventListener('keydown', (e) => {
      if (e.code === 'KeyM' && !e.repeat) this.setMuted(!this.muted)
    })
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return
      if (document.hidden) this.ctx.suspend()
      else this.ctx.resume()
    })
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && !document.hidden) this.ctx.resume()
      return
    }
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return
    const ctx = (this.ctx = new AC())
    this.master = ctx.createGain()
    this.master.gain.value = this.muted ? 0 : 1
    this.master.connect(ctx.destination)
    // 음악은 물속에서 듣는 것처럼 높은 소리를 깎아 뒤로 물러나게 함 (빨리 헤엄치면 조금 열림)
    this.musicBus = ctx.createGain()
    this.musicBus.gain.value = MUSIC_SCALE * this.volume.music
    this.musicFilter = ctx.createBiquadFilter()
    this.musicFilter.type = 'lowpass'
    this.musicFilter.frequency.value = MUSIC_LP
    this.musicFilter.Q.value = 0.4
    this.musicBus.connect(this.musicFilter).connect(this.master)
    this.sfxBus = ctx.createGain()
    this.sfxBus.gain.value = this.volume.sfx
    // 큰 "쿵"이 겹쳐도 찢어지지 않게 효과음 끝에 리미터 (봉우리만 누름)
    this.sfxComp = ctx.createDynamicsCompressor()
    this.sfxComp.threshold.value = -2
    this.sfxComp.knee.value = 0
    this.sfxComp.ratio.value = 20
    this.sfxComp.attack.value = 0.001
    this.sfxComp.release.value = 0.1
    this.sfxBus.connect(this.sfxComp).connect(this.master)
    this.loadAll()
  }

  setMuted(m) {
    this.muted = m
    localStorage.setItem(MUTE_KEY, m ? '1' : '0')
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.05)
    document.body.classList.toggle('muted', m)
    this.onMute?.(m)
  }

  // 배경음(music)·효과음(sfx) 크기 0~1 (저장됨). 효과음에는 물속 배경음·물살도 들어감
  setVolume(kind, v) {
    if (!(kind in this.volume)) return
    this.volume[kind] = Math.min(1, Math.max(0, v))
    localStorage.setItem(VOL_KEY, JSON.stringify(this.volume))
    if (!this.ctx) return
    const bus = kind === 'music' ? this.musicBus : this.sfxBus
    bus.gain.setTargetAtTime((kind === 'music' ? MUSIC_SCALE : 1) * this.volume[kind], this.ctx.currentTime, 0.05)
  }

  async fetchBuffer(url) {
    try {
      const res = await fetch(url)
      // 없는 파일은 개발 서버가 index.html(200)을 돌려주기도 함
      if (!res.ok || (res.headers.get('content-type') || '').includes('text/html')) return null
      const data = await res.arrayBuffer()
      return await this.ctx.decodeAudioData(data)
    } catch {
      return null
    }
  }

  async loadSfx(name) {
    const list = []
    for (let i = 1; i <= 4; i++) {
      const b = await this.fetchBuffer(`/audio/sfx/${name}${i === 1 ? '' : '_' + i}.ogg`)
      if (!b) break
      list.push(b)
    }
    this.buffers.set(name, list)
  }

  async loadAll() {
    // 음악은 지금 필요한 것부터
    const order = [this.wantMusic, ...Object.keys(MUSIC).filter((k) => k !== this.wantMusic)]
    for (const k of order) {
      const b = await this.fetchBuffer(MUSIC[k].url)
      this.buffers.set('music:' + k, b ? [b] : [])
      if (k === this.wantMusic) this.playMusic(k)
    }
    await Promise.all(['ambience', 'rush'].map((n) => this.loadSfx(n)))
    this.startBeds()
    await Promise.all(Object.keys(SFX).map((n) => this.loadSfx(n)))
  }

  // 물속 배경음(늘) + 물살(속도에 따라)
  startBeds() {
    const ctx = this.ctx
    const amb = this.buffers.get('ambience')?.[0]
    if (amb) {
      const s = ctx.createBufferSource()
      s.buffer = amb
      s.loop = true
      const g = ctx.createGain()
      g.gain.value = 0.35
      s.connect(g).connect(this.sfxBus)
      s.start()
    }
    const rush = this.buffers.get('rush')?.[0]
    if (rush) {
      const s = ctx.createBufferSource()
      s.buffer = rush
      s.loop = true
      this.rushFilter = ctx.createBiquadFilter()
      this.rushFilter.type = 'lowpass'
      this.rushFilter.frequency.value = 300
      this.rushGain = ctx.createGain()
      this.rushGain.gain.value = 0
      this.rushSrc = s
      s.connect(this.rushFilter).connect(this.rushGain).connect(this.sfxBus)
      s.start()
    }
  }

  // 음악 바꾸기: 1.2초 동안 엇갈려 줄이고 키움. finish는 한 번만 나고 끝나면 레이스 곡이 다시 들어옴
  setMusic(name) {
    this.wantMusic = name
    if (this.ctx) this.playMusic(name)
  }

  playMusic(name) {
    const ctx = this.ctx
    if (this.music?.name === name) return
    const buf = this.buffers.get('music:' + name)?.[0]
    if (!buf) return // 아직 못 받음: loadAll이 받은 뒤 다시 부름
    const m = MUSIC[name]
    const now = ctx.currentTime
    if (this.music) {
      const old = this.music
      old.gain.gain.cancelScheduledValues(now)
      old.gain.gain.setValueAtTime(old.gain.gain.value, now)
      old.gain.gain.linearRampToValueAtTime(0.0001, now + 1.2)
      old.src.stop(now + 1.3)
    }
    const src = ctx.createBufferSource()
    src.buffer = buf
    if (m.loop) {
      src.loop = true
      src.loopStart = 0
      src.loopEnd = Math.min(m.loop, buf.duration)
    }
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.linearRampToValueAtTime(m.gain, now + (name === 'finish' ? 0.05 : 1.2))
    src.connect(gain).connect(this.musicBus)
    src.start(now)
    this.music = { name, src, gain }
    if (!m.loop) {
      src.onended = () => {
        if (this.music?.src === src) {
          this.music = null
          if (this.wantMusic === name) this.setMusic('race')
        }
      }
    }
  }

  play(name, { gain = 1, rate = 1, vary = 0.05 } = {}) {
    if (!this.ctx) return null
    const list = this.buffers.get(name)
    if (!list?.length) return null
    const ctx = this.ctx
    const src = ctx.createBufferSource()
    src.buffer = list[(Math.random() * list.length) | 0]
    src.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * vary)
    const g = ctx.createGain()
    g.gain.value = (SFX[name] ?? 0.5) * gain
    src.connect(g).connect(this.sfxBus)
    src.start()
    return { src, gain: g }
  }

  // 플레이어 사건 → 효과음
  onEvent(e) {
    switch (e.type) {
      case 'attach': // 빨판이 붙는 "뾱"도 같이
        this.play('step', { gain: 1.6, vary: 0.08 })
        return this.play('attach')
      case 'release': return this.play('release')
      case 'jump': return this.play('jump')
      case 'zip': return this.play('zip') || this.play('jump', { rate: 1.15, gain: 0.7 }) // 당겨 날기는 점프보다 작게 그대로
      case 'launch': return this.play('jump', { rate: 0.9 })
      case 'ink': return this.play('ink')
      case 'sling':
        this.stopCharge()
        return this.play('sling', { gain: 0.7 + 0.3 * e.charge })
      case 'land':
        // 크게 부딪힘: 또렷한 "쿵!"(thump) + 낮은 울림(land_hard). 세게 부딪힐수록 더 크게
        if (e.impact > 25) {
          this.play('land_hard', { gain: 0.8, rate: 0.95 })
          return this.play('thump', { gain: Math.min(1.5, 0.9 + (e.impact - 25) / 50), vary: 0.04 })
        }
        // 중간: 가벼운 "쿵"
        if (e.impact > 13) return this.play('thump', { gain: Math.min(0.9, 0.6 + (e.impact - 13) / 25), rate: 1.05 })
        if (e.impact > 7) return this.play('land', { gain: Math.min(1, 0.5 + e.impact / 30), rate: 0.9 })
    }
  }

  // 걸을 때 발 딛는 "뾱" (작게, 너무 촘촘하면 건너뜀)
  step(speed) {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    if (t - (this.lastStep ?? 0) < 0.1) return
    this.lastStep = t
    this.play('step', { gain: 0.6 + 0.4 * Math.min(1, speed / 8), vary: 0.1 })
  }

  stopCharge() {
    if (!this.charge) return
    const t = this.ctx.currentTime
    this.charge.gain.gain.setTargetAtTime(0.0001, t, 0.03)
    this.charge.src.stop(t + 0.2)
    this.charge = null
  }

  // 매 프레임: 속도 물살, 다이브 시작, 새총 충전 소리
  update(player) {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    const sp = player.speed()
    const k = Math.min(1, Math.max(0, (sp - 6) / 40))
    if (this.rushGain) {
      // 물살: 작게, 먹먹하게. 점프·먹물로 속도가 확 오를 때 "슉" 튀지 않게 천천히 커지고 천천히 줄어듦
      const kr = Math.min(1, Math.max(0, (sp - 12) / 45))
      const want = RUSH_MAX * kr * kr
      const rising = want > this.rushGain.gain.value
      this.rushGain.gain.setTargetAtTime(want, t, rising ? 0.45 : 0.6)
      this.rushFilter.frequency.setTargetAtTime(250 + 1300 * kr, t, 0.5)
      this.rushSrc.playbackRate.setTargetAtTime(0.85 + 0.2 * kr, t, 0.5)
    }
    this.musicFilter.frequency.setTargetAtTime(MUSIC_LP + (MUSIC_LP_FAST - MUSIC_LP) * k * k, t, 0.4)
    if (player.diving && !this.diving) this.play('dive')
    this.diving = player.diving
    if (player.slingCharge > 0 && !this.charge) this.charge = this.play('charge')
    else if (player.slingCharge <= 0 && this.charge) this.stopCharge()
  }

  // 메인 화면·멈춤: 물살 끔
  quiet() {
    if (!this.ctx) return
    if (this.rushGain) this.rushGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.2)
    this.stopCharge()
  }
}
