// OctopusMan 맵 전용 부품: 거대 해초 숲.
// 굵은 줄기(붙고 스윙하는 면, solid)가 물결치며 위로 뻗고, 잎(장식, dress)은 지나가도 걸리지 않음.
export default {
  name: 'askoctopusm1KelpForest',
  label: '거대 해초 숲',
  desc: '네모 영역에 거대 해초 줄기를 흩뿌림. 원점이 영역 가운데 바닥. 줄기는 solid(붙기·스윙), 잎은 dress.',
  params: {
    sizeX: { label: '가로', min: 20, max: 390, step: 1, default: 100, unit: 'm' },
    sizeZ: { label: '세로', min: 20, max: 390, step: 1, default: 360, unit: 'm' },
    count: { label: '줄기 수', min: 5, max: 160, step: 1, default: 80, unit: '개' },
    hMin: { label: '최소 높이', min: 10, max: 150, step: 1, default: 45, unit: 'm' },
    hMax: { label: '최대 높이', min: 20, max: 155, step: 1, default: 135, unit: 'm' },
    girth: { label: '줄기 굵기', min: 0.4, max: 3, step: 0.1, default: 1.3, unit: 'm' },
    sway: { label: '휘어짐', min: 0, max: 1, step: 0.05, default: 0.5, unit: '' },
    leaves: { label: '줄기당 잎', min: 0, max: 16, step: 1, default: 7, unit: '개' },
  },
  build(p, ctx, kit) {
    const rnd = () => ctx.rng.next();
    const dark = kit.hex(ctx.tint('leaf', '#2f5e45'));
    const mid = kit.hex(ctx.tint('leaf', '#4f8f5a'));
    const tip = kit.hex(ctx.tint('leaf', '#a8c66a'));
    const stalks = [], blades = [];
    const N = Math.round(p.count), SEG = 6;
    const hLo = Math.min(p.hMin, p.hMax), hHi = Math.max(p.hMin, p.hMax);

    for (let s = 0; s < N; s++) {
      const x0 = (rnd() - 0.5) * p.sizeX, z0 = (rnd() - 0.5) * p.sizeZ;
      const h = hLo + (hHi - hLo) * Math.pow(rnd(), 0.7);
      const ph = rnd() * 6.28, dirA = rnd() * 6.28;
      const g = p.girth * (0.7 + rnd() * 0.6);
      // 줄기 마디 점: 위로 갈수록 한쪽으로 물결
      const pts = [];
      for (let k = 0; k <= SEG; k++) {
        const t = k / SEG, w = Math.sin(ph + t * 4) * p.sway * t * h * 0.08;
        pts.push([x0 + Math.cos(dirA) * w, t * h, z0 + Math.sin(dirA) * w]);
      }
      for (let k = 0; k < SEG; k++) {
        const a = pts[k], b = pts[k + 1];
        const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
        const len = Math.hypot(dx, dy, dz);
        // 마디가 4% 겹치는데 굵기가 같으면 겹친 곳의 옆면이 한 평면이 되어 깜빡임 → 윗마디 밑동을 조금 가늘게(안으로 숨김)
        const r0 = g * (1 - (k / SEG) * 0.55) * (k > 0 ? 0.94 : 1), r1 = g * (1 - ((k + 1) / SEG) * 0.55);
        const seg = kit.at(kit.cylinder(r1, r0, len * 1.04, 6), [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], [Math.atan2(dz, dy), 0, -Math.atan2(dx, dy)]);
        stalks.push(kit.paint(seg, (x, y) => kit.mix(dark, mid, kit.clamp(y / h, 0, 1))));
      }
      // 잎: 줄기 위쪽 2/3에 가늘고 긴 판
      for (let l = 0; l < Math.round(p.leaves); l++) {
        const t = 0.3 + rnd() * 0.7, k = Math.min(SEG - 1, Math.floor(t * SEG));
        const q = pts[k], L = 5 + rnd() * 7, yaw = rnd() * 6.28;
        const blade = kit.at(kit.box(L, 0.25, 1.4 + rnd()), [q[0] + Math.cos(yaw) * L * 0.5, q[1], q[2] - Math.sin(yaw) * L * 0.5], [0, yaw, -0.35 - rnd() * 0.4]);
        blades.push(kit.paint(blade, (x, y) => kit.mix(mid, tip, kit.clamp(y / h, 0, 1))));
      }
    }
    const merged = (list) => {
      const pos = [], col = [];
      for (const q of list) { pos.push(...q.pos); col.push(...q.col); }
      return { pos, col };
    };
    const pieces = [{ mat: 'leaf', role: 'solid', ...merged(stalks) }];
    if (blades.length) pieces.push({ mat: 'leaf', role: 'dress', ...merged(blades) });
    return {
      pieces,
      markers: [
        { name: 'kelp_center', pos: [0, hHi * 0.45, 0], radius: Math.min(p.sizeX, p.sizeZ) / 2 },
        { name: 'kelp_a', pos: [0, hHi * 0.35, -p.sizeZ * 0.35] },
        { name: 'kelp_b', pos: [0, hHi * 0.55, p.sizeZ * 0.35] },
      ],
    };
  },
};
