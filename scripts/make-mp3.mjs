// public/audio 아래 .ogg마다 같은 이름의 .mp3를 만듭니다 (아이폰 Safari처럼 .ogg를 못 읽는 브라우저용).
// 게임은 .ogg를 먼저 시도하고, 못 읽으면 .mp3를 받습니다 (src/audio.js).
// 쓰는 법: node scripts/make-mp3.mjs   (소리 파일을 바꾼 뒤 다시 실행. 이미 최신인 mp3는 건너뜀, --all 이면 전부)
import { readdirSync, readFileSync, writeFileSync, statSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { OggVorbisDecoder } from '@wasm-audio-decoders/ogg-vorbis'
import * as lame from '@breezystack/lamejs'

const ROOT = 'public/audio'
const all = process.argv.includes('--all')

function* oggs(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name)
    if (e.isDirectory()) yield* oggs(p)
    else if (e.name.endsWith('.ogg')) yield p
  }
}

const toI16 = (f) => {
  const out = new Int16Array(f.length)
  for (let i = 0; i < f.length; i++) {
    const s = Math.max(-1, Math.min(1, f[i]))
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff
  }
  return out
}

const decoder = new OggVorbisDecoder()
await decoder.ready
let made = 0
let bytes = 0
for (const ogg of oggs(ROOT)) {
  const mp3 = ogg.replace(/\.ogg$/, '.mp3')
  if (!all && existsSync(mp3) && statSync(mp3).mtimeMs >= statSync(ogg).mtimeMs) continue
  await decoder.reset()
  const { channelData, sampleRate } = await decoder.decodeFile(readFileSync(ogg))
  const ch = Math.min(2, channelData.length)
  const music = ogg.includes('music')
  const kbps = music ? 128 : ch === 2 ? 112 : 80
  const enc = new lame.Mp3Encoder(ch, sampleRate, kbps)
  const L = toI16(channelData[0])
  const R = ch === 2 ? toI16(channelData[1]) : null
  const parts = []
  for (let i = 0; i < L.length; i += 1152) {
    const buf = ch === 2 ? enc.encodeBuffer(L.subarray(i, i + 1152), R.subarray(i, i + 1152)) : enc.encodeBuffer(L.subarray(i, i + 1152))
    if (buf.length) parts.push(Buffer.from(buf))
  }
  const end = enc.flush()
  if (end.length) parts.push(Buffer.from(end))
  const out = Buffer.concat(parts)
  writeFileSync(mp3, out)
  made++
  bytes += out.length
  console.log(`${mp3}  ${(out.length / 1024).toFixed(0)} KB  (${ch}ch ${sampleRate}Hz ${kbps}kbps, ${(L.length / sampleRate).toFixed(2)}s)`)
}
decoder.free()
console.log(`만든 mp3: ${made}개, ${(bytes / 1024 / 1024).toFixed(2)} MB`)
