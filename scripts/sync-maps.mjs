// MapSmith가 구운 맵(mapsmith/<맵>/bake/)에서 게임에 필요한 파일만 public/maps/<맵>/으로 옮깁니다.
// GLB는 그대로 쓰면 크므로(꼭짓점마다 압축 안 된 숫자) 줄여서 씁니다:
//   dedup·weld(같은 꼭짓점 합치기) → quantize(숫자를 짧게) → meshopt 압축
// 게임은 three.js의 MeshoptDecoder로 풉니다 (따로 받을 파일 없음).
// 실행: npm run maps
import { readdirSync, existsSync, mkdirSync, copyFileSync, statSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { dedup, weld, quantize, meshopt, prune } from '@gltf-transform/functions'
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer'

const SRC = 'mapsmith'
const DST = join('public', 'maps')
const GLBS = ['map_lod0.glb', 'collision.glb']
const COPY = ['markers.json']
const OLD = ['map_lod1.glb', 'map_lod2.glb', 'bundle.json'] // 게임이 안 쓰는 파일 (예전에 복사한 것 지움)

if (!existsSync(SRC)) {
  console.log('mapsmith 폴더가 없습니다.')
  process.exit(0)
}
await MeshoptEncoder.ready
await MeshoptDecoder.ready
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder })

const kb = (n) => (n / 1024).toFixed(0) + ' KB'
for (const name of readdirSync(SRC)) {
  const bake = join(SRC, name, 'bake')
  if (!existsSync(bake) || !statSync(bake).isDirectory()) continue
  const out = join(DST, name)
  mkdirSync(out, { recursive: true })
  for (const f of GLBS) {
    const src = join(bake, f)
    if (!existsSync(src)) continue
    const doc = await io.read(src)
    await doc.transform(
      dedup(),
      weld(),
      quantize({ quantizePosition: 16, quantizeNormal: 10, quantizeColor: 8 }),
      prune(),
      meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
    )
    const dst = join(out, f)
    await io.write(dst, doc)
    console.log(`${name}/${f}  ${kb(statSync(src).size)} → ${kb(statSync(dst).size)}`)
  }
  for (const f of COPY) {
    if (!existsSync(join(bake, f))) continue
    copyFileSync(join(bake, f), join(out, f))
    console.log(`${name}/${f}`)
  }
  for (const f of OLD) if (existsSync(join(out, f))) rmSync(join(out, f))
}
