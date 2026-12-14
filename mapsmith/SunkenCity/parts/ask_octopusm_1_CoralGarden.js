// OctopusMan 맵 전용 부품: 산호 정원.
// 가지 산호(갈라지는 가지), 부채 산호(납작한 판), 관 해면(굵은 관 다발), 뇌 산호(둥근 덩어리)를 흩뿌림.
// 가지·부채·관은 장식(dress, 카메라·문어가 걸리지 않음), 뇌 산호만 낮은 막는 면(solid).
// avoid > 0이면 가운데 그 반지름 안은 비움 (섬·건물 자리).
export default {
  name: 'askoctopusm1CoralGarden',
  label: '산호 정원',
  desc: '네모 영역에 색색 산호를 흩뿌림. 원점이 영역 가운데 바닥. 가지·부채·관 산호는 dress, 뇌 산호는 solid. avoid 반지름 안은 비움.',
  params: {
    sizeX: { label: '가로', min: 10, max: 390, step: 1, default: 80, unit: 'm' },
    sizeZ: { label: '세로', min: 10, max: 390, step: 1, default: 80, unit: 'm' },
    count: { label: '산호 수', min: 1, max: 80, step: 1, default: 24, unit: '개' },
    avoid: { label: '가운데 비움 반지름', min: 0, max: 150, step: 1, default: 0, unit: 'm' },
    scale: { label: '크기', min: 0.4, max: 3, step: 0.1, default: 1.2, unit: '배' },
    palette: { label: '색 조합 (0 분홍·주황, 1 보라·청록, 2 노랑·산호)', min: 0, max: 2, step: 1, default: 0, unit: '' },
  },
  build(p, ctx, kit) {
    const rnd = () => ctx.rng.next();
    const sets = [
      ['#ff7a8a', '#ff9a5c', '#ffc2a8', '#e8577a'],
      ['#9b6bd6', '#4fc3b5', '#c49bf0', '#3a9e9a'],
      ['#f2c14e', '#ff7a5c', '#ffe08a', '#e86f9a'],
    ];
    const cols = sets[Math.round(p.palette)].map((c) => kit.hex(ctx.tint('flowerPink', c)));
    const pale = kit.hex(ctx.tint('flowerPink', '#fff1e0'));
    const dress = [], solid = [];
    const S = p.scale;

    // 두 점 사이 원기둥 (해초 줄기와 같은 방식)
    const seg = (a, b, r0, r1, n = 5) => {
      const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
      const len = Math.hypot(dx, dy, dz);
      return kit.at(kit.cylinder(r1, r0, len * 1.05, n), [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], [Math.atan2(dz, dy), 0, -Math.atan2(dx, dy)]);
    };
    const tipPaint = (piece, c, y0, y1) => kit.paint(piece, (x, y) => kit.mix(c, pale, kit.clamp((y - y0) / Math.max(0.1, y1 - y0), 0, 1) * 0.55));

    // 가지 산호: 위로 갈라지며 뻗음
    const branch = (x, z, c) => {
      const top = (5 + rnd() * 5) * S;
      const grow = (a, dir, len, r, depth) => {
        const b = [a[0] + dir[0] * len, a[1] + dir[1] * len, a[2] + dir[2] * len];
        dress.push(tipPaint(seg(a, b, r, r * 0.72), c, 0, top));
        if (depth <= 0 || r < 0.08 * S) return;
        const kids = 2 + (rnd() < 0.35 ? 1 : 0);
        for (let k = 0; k < kids; k++) {
          const yaw = rnd() * 6.28, spread = 0.35 + rnd() * 0.45;
          const d = [dir[0] + Math.cos(yaw) * spread, dir[1] + 0.25, dir[2] + Math.sin(yaw) * spread];
          const m = Math.hypot(d[0], d[1], d[2]);
          grow(b, [d[0] / m, d[1] / m, d[2] / m], len * (0.7 + rnd() * 0.15), r * 0.68, depth - 1);
        }
      };
      grow([x, -0.3, z], [0, 1, 0], top * 0.32, 0.45 * S, 3);
    };
    // 부채 산호: 얇은 판 몇 장을 부채꼴로
    const fan = (x, z, c) => {
      const yaw = rnd() * 6.28, h = (3 + rnd() * 3) * S;
      for (let k = 0; k < 3; k++) {
        // z축으로만 기울이면 세 판이 한 평면에 겹쳐 깜빡임(z-fighting) → 판마다 앞뒤로 띄우고 살짝 돌림
        const tilt = (k - 1) * 0.35;
        const plate = kit.at(kit.at(kit.box(h * 0.9, h, 0.15), [0, h / 2, (k - 1) * 0.3], [0, (k - 1) * 0.22, tilt]), [x, -0.2, z], [0, yaw, 0]);
        dress.push(tipPaint(plate, c, 0, h * 1.1));
      }
      dress.push(kit.paint(seg([x, -0.2, z], [x, h * 0.25, z], 0.25 * S, 0.18 * S), () => c));
    };
    // 관 해면: 굵은 관 여러 개
    const tubes = (x, z, c) => {
      const n = 3 + Math.floor(rnd() * 4);
      for (let k = 0; k < n; k++) {
        const a = rnd() * 6.28, d = rnd() * 1.2 * S, h = (1.5 + rnd() * 3.5) * S, r = (0.35 + rnd() * 0.3) * S;
        const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
        dress.push(tipPaint(kit.at(kit.cylinder(r * 1.1, r * 0.8, h, 7), [px, h / 2 - 0.2, pz]), c, 0, h));
        dress.push(kit.paint(kit.at(kit.cylinder(r * 0.75, r * 0.75, 0.2, 7, true), [px, h - 0.04, pz]), () => kit.mix(c, kit.hex('#3a2030'), 0.6))); // 관 윗면(h)보다 살짝 위로 (같은 높이면 깜빡임)
      }
    };
    // 뇌 산호: 낮고 둥근 덩어리 (막는 면)
    const brain = (x, z, c) => {
      const s = (1.2 + rnd() * 1.6) * S;
      solid.push(kit.paint(kit.at(kit.blob(s, s * 0.6, s, rnd, 0.15), [x, s * 0.15, z]), (px, py, pz) => kit.mix(c, pale, (Math.sin(px * 3.1 + pz * 2.3) * 0.5 + 0.5) * 0.35)));
    };

    const kinds = [branch, branch, fan, tubes, brain];
    const N = Math.round(p.count);
    let placed = 0, tries = 0;
    while (placed < N && tries < N * 20) {
      tries++;
      const x = (rnd() - 0.5) * p.sizeX, z = (rnd() - 0.5) * p.sizeZ;
      if (p.avoid > 0 && Math.hypot(x, z) < p.avoid) continue;
      const c = cols[Math.floor(rnd() * cols.length)];
      kinds[Math.floor(rnd() * kinds.length)](x, z, c);
      placed++;
    }

    const merged = (list) => {
      const pos = [], col = [];
      for (const q of list) { pos.push(...q.pos); col.push(...q.col); }
      return { pos, col };
    };
    const pieces = [];
    if (dress.length) pieces.push({ mat: 'flowerPink', role: 'dress', ...merged(dress) });
    if (solid.length) pieces.push({ mat: 'bushLeaf', role: 'solid', ...merged(solid) });
    if (!pieces.length) pieces.push({ mat: 'flowerPink', role: 'dress', ...merged([kit.paint(kit.at(kit.box(0.2, 0.2, 0.2), [0, 0.1, 0]), () => pale)]) });
    return { pieces, markers: [] };
  },
};
