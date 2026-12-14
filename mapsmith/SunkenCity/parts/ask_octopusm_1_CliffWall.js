// OctopusMan 맵 전용 부품: 맵 테두리 절벽 한 토막 (맵 원점에 놓고 side·along으로 자리 지정).
// side 0 = +Z 변, 1 = +X 변, 2 = -Z 변, 3 = -X 변. 안쪽 면이 맵 가운데를 봄.
// 수면(160 m)보다 높게 세우면 넘어갈 수 없음. 안쪽 면의 바위 턱은 붙기·스윙용.
export default {
  name: 'askoctopusm1CliffWall',
  label: '테두리 절벽 토막',
  desc: '맵 가장자리 절벽 한 토막. 부품은 맵 원점(0,0,0)에 놓고 side(변)와 along(변 위 가운데 위치)으로 자리를 정함. 안쪽 면은 가운데에서 R만큼 떨어짐.',
  params: {
    side: { label: '변 (0 +Z, 1 +X, 2 -Z, 3 -X)', min: 0, max: 3, step: 1, default: 0, unit: '' },
    along: { label: '변 위 가운데 위치', min: -300, max: 300, step: 1, default: 0, unit: 'm' },
    length: { label: '길이', min: 40, max: 380, step: 1, default: 234, unit: 'm' },
    R: { label: '가운데에서 안쪽 면까지', min: 50, max: 300, step: 1, default: 220, unit: 'm' },
    thick: { label: '두께', min: 6, max: 30, step: 1, default: 14, unit: 'm' },
    height: { label: '높이', min: 40, max: 220, step: 1, default: 180, unit: 'm' },
    rough: { label: '울퉁불퉁', min: 0, max: 1, step: 0.05, default: 0.5, unit: '' },
    slabs: { label: '바위 판 수', min: 2, max: 20, step: 1, default: 8, unit: '개' },
    ledges: { label: '바위 턱 수', min: 0, max: 40, step: 1, default: 12, unit: '개' },
  },
  build(p, ctx, kit) {
    const rnd = () => ctx.rng.next();
    const algae = kit.hex(ctx.tint('leaf', '#3f6f5a'));
    const rockD = kit.hex(ctx.tint('rock', '#4f5d61'));
    const rockL = kit.hex(ctx.tint('rock', '#8a968f'));
    const s = Math.round(p.side), R = p.R, T = p.thick, H = p.height;
    const yaw = (s * Math.PI) / 2;
    // (변 위치 a, 가운데에서 거리 d) → 맵 좌표
    const toMap = (a, d) => (s === 0 ? [a, d] : s === 1 ? [d, -a] : s === 2 ? [-a, -d] : [-d, a]);
    const paintRock = (piece) =>
      kit.paint(piece, (x, y) => {
        const a = kit.clamp(y / 35, 0, 1), b = kit.clamp((y - 35) / Math.max(1, H - 35), 0, 1);
        return kit.mix(kit.mix(algae, rockD, a), rockL, b * 0.8);
      });

    const rocks = [], ledges = [];
    const n = Math.round(p.slabs), w = p.length / n;
    for (let i = 0; i < n; i++) {
      const a = p.along - p.length / 2 + w * (i + 0.5);
      const h = H * (1 - p.rough * 0.12 * rnd());
      const t = T * (1 + p.rough * 0.5 * rnd());
      const d = R + t / 2 - p.rough * 2.5 * rnd();
      const [x, z] = toMap(a, d);
      rocks.push(paintRock(kit.at(kit.box(w * 1.06, h, t), [x, h / 2 - 1, z], [0, yaw, 0])));
    }
    for (let k = 0; k < Math.round(p.ledges); k++) {
      const a = p.along + (rnd() - 0.5) * (p.length - 16);
      const y = 12 + rnd() * (H - 40);
      const lw = 6 + rnd() * 14, ld = 3 + rnd() * 5, lh = 2 + rnd() * 4;
      const [x, z] = toMap(a, R - ld / 2 + 1);
      ledges.push(paintRock(kit.at(kit.box(lw, lh, ld), [x, y, z], [0, yaw, 0])));
    }
    const merged = (list) => {
      const pos = [], col = [];
      for (const q of list) { pos.push(...q.pos); col.push(...q.col); }
      return { pos, col };
    };
    const pieces = [{ mat: 'rock', role: 'solid', ...merged(rocks) }];
    if (ledges.length) pieces.push({ mat: 'ledge', role: 'solid', ...merged(ledges) });
    return { pieces };
  },
};
