# 생성 가이드: OctopusHero (방사형)

설계 JSON에서 자동으로 쓴 요청 문장입니다. 이미지 생성기에 넣고, 나온 그림을 3D 생성(이미지 → 메시)에 넣습니다.

## 이미지 요청 문장

**three-quarter view from slightly above**

```text
Three-quarter view from slightly above of an octopus-like creature with 8 arms spread out radially and evenly around the body, a rounded head-like mantle on top, every arm clearly separated from its neighbors, arms not overlapping or crossing, arm tips not touching anything, orange body and light skin tone accents, about 77 cm tall. Clean 3D-model reference sheet style, semi-realistic, even soft studio lighting, plain uniform light-gray background (#d9d9d9) with high contrast to the subject, no floor shadow, orthographic-looking camera, whole subject visible with margin on all sides.
```

**front**

```text
Front view of the same creature, same pose. Clean 3D-model reference sheet style, semi-realistic, even soft studio lighting, plain uniform light-gray background (#d9d9d9) with high contrast to the subject, no floor shadow, orthographic-looking camera, whole subject visible with margin on all sides.
```

**피해야 할 것 (negative prompt)**

```text
background scenery, floor shadow, cast shadow, busy background, gradient vignette, multiple characters, cropped body, cut-off limbs, strong perspective, fisheye, motion blur, text, watermark, logo, props, holding objects, weapons, overlapping limbs, tangled, coiled, limbs touching each other, curled up, partially hidden, water, splashes
```

## 주의사항
- 방사형 틀(문어, 불가사리)입니다. 팔·다리·가지가 서로 닿으면 생성 메시에서 붙어 나와 웨이트가 샙니다. 서로 떨어진 자세로 받으세요.
- 가져오면 이 틀의 뼈대를 메시에 맞춥니다(다리: 바닥에 닿은 발·무릎, 방사형: 팔 수·각도, 척추 파동·사슬: 길이·굵기, 가지: 키·줄기 굵기). 위가 +Y인 메시로 받고, 다리는 바닥에 닿게, 문어 팔은 바닥에 펼친 자세로 받으세요.
- 배경은 단색으로 합니다. 시험에서 회색 배경을 그대로 넣었더니 배경이 상자로 생성됐습니다. 가져오기 명령(photo-to-design)이 단색 배경을 지우지만, 처음부터 대비가 크면 더 깨끗합니다.

## 3D 생성 설정
- **TRELLIS.2 (로컬, photo-to-design)**
  - 배경을 지운 PNG(투명)를 넣습니다. photo-to-design이 단색 배경을 지웁니다.
  - 해상도 512(8GB 그래픽카드), 면 수 50,000. 결과는 매번 조금씩 다르므로 마음에 드는 것을 원본 메시로 고정합니다.
- **유료 이미지 → 3D 서비스 (부르기 전에 확인)**
  - 여러 장 입력(정면·옆면·뒷면)이 되면 위 요청 문장의 그림들을 함께 넣습니다.
  - 텍스처 켜기, 면 수 5만 안팎. 서비스 자체 리깅·자동 자세 고치기는 끕니다(뼈대·웨이트는 Rigsmith가 붙입니다).
  - 받은 GLB는 npm run import-mesh로 가져옵니다.

## 다음 순서
- 사진이 나오면: `npm run photo-to-design -- <사진> --name OctopusHero --base <이 설계.json>`
- 3D GLB가 나오면: `npm run import-mesh -- <생성.glb> --name OctopusHero --base <이 설계.json>`
