// 손맛 수치는 모두 여기서 조정합니다. 단위: m, 초, m/s.
export const CONFIG = {
  // 문어 겉모습: rig = true면 Rigsmith 모델(public/models/octopus.glb), false면 예전 도형 문어.
  // 주소에 ?octopus=old / ?octopus=rig 를 붙이면 이 값보다 우선합니다.
  octopus: { rig: true, rigScale: 2 },
  world: {
    seed: 7,
    surfaceY: 160, // 수면 높이 (여기서 수심 0 m)
    blocks: 8, // 한 변 블록 수
    blockSize: 40,
    street: 18,
  },
  player: {
    radius: 0.7,
    gravity: 26,
    apexGravityScale: 0.55, // 꼭대기 근처에서 잠깐 둥실 (물속 느낌)
    apexBand: 4, // |vy|가 이보다 작으면 꼭대기로 봄
    airDrag: 0.04, // 초당 속도 감소 비율
    dragFreeSpeed: 42, // 이 속도까지는 저항 약함
    highSpeedDrag: 0.014, // 그보다 빠르면 (초과 속도 × 이 값)만큼 더 감속
    airControl: 10, // 공중 WASD 가속
    maxSpeed: 95,
    crawlSpeed: 13,
    crawlSprint: 22,
    crawlAccel: 60,
    stickForce: 30, // 벽에 붙어 있게 당기는 힘
    jumpOff: 15, // 벽에서 튀어 나가는 속도
    jumpUp: 9,
    diveGravity: 2.2, // 다이브 중 중력 배율
  },
  arm: {
    reach: 55, // 팔이 닿는 최대 거리
    minReach: 4,
    shootSpeed: 260, // 팔이 날아가는 속도
    // 매달린 동안 팔이 고무줄처럼 줄어듦: 속도 = reel + (길이 - restLength) × reelElastic (최대 reelMax)
    // 많이 늘어날수록 세게 줄어들고, restLength 가까이 오면 거의 멈춤 (스윙 반지름은 남김)
    reel: 6, // 기본 줄어드는 속도 (m/s)
    reelElastic: 0.3, // 늘어난 1 m마다 더 줄어드는 속도
    reelMax: 20,
    restLength: 7, // 이 길이까지만 스스로 줄어듦
    minLength: 3,
    attachTighten: 0.93, // 붙는 순간 줄 길이 비율
    pump: 14, // 스윙 중 WASD 가속
    swingAssist: 6, // 아래쪽을 지날 때 진행 방향으로 더해 주는 가속
    releaseBoost: 1.06, // 올라가는 중 놓으면 속도 배율
    releaseUp: 7, // 올라가는 중 놓으면 위로 더함
    coneYaw: 34, // 조준 범위 (좌우, 도)
    conePitch: 30, // 조준 범위 (위아래, 도)
    sideBias: 22, // 왼팔은 왼쪽, 오른팔은 오른쪽으로 치우침 (도)
    upBias: 28, // 위쪽으로 치우침 (도)
  },
  zip: { pullSpeed: 70, launch: 34, up: 10, doneDist: 3.5 },
  ink: { boost: 26, charges: 1 },
  sling: {
    armDelay: 0.35, // 두 팔이 이만큼 같이 붙어 있어야 충전 시작
    chargeTime: 1.1, // 가득 차는 시간
    pullBack: 9, // 최대로 당겼을 때 뒤로 물러나는 거리
    minLaunch: 30,
    maxLaunch: 70,
    minCharge: 0.15,
  },
  current: { force: 55, radius: 7, maxBoostSpeed: 70 },
  camera: {
    distance: 9,
    height: 2.4,
    fov: 70,
    fovFast: 96, // 빠를 때 시야
    fovSpeed: 70, // 이 속도에서 fovFast
    sensitivity: 0.0022,
    follow: 10,
    wallClear: 3.5, // 붙은 면에서 카메라가 최소 이만큼 떨어지게 (벽 속으로 파고들어 확대되는 것 방지)
    minDist: 2.5, // 막혀도 이보다 가까이 오지 않음 (대신 위로 비켜 감)
    pitchMin: -1.05, // 아래로 보는 한계 (라디안, 시선 약 70° 아래)
    pitchMax: 1.15, // 위로 보는 한계 (약 66° 위)
    edgeYaw: 0.45, // 위·아래 끝에서 좌우 회전 빠르기 (1 = 그대로)
    tightRange: 7, // 이 거리 안에 벽이 둘러 있으면 '갇힌 곳'으로 보고 단순한 카메라로
    recover: 3, // 가려졌다 풀릴 때 원래 거리로 돌아가는 빠르기
  },
}
