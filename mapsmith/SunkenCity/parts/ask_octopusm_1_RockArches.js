// OctopusMan 맵 전용 부품: 바위 아치와 기둥 들판.
// 반쯤 모래에 묻힌 거대한 바위 고리(아치)를 줄지어 세워 스윙으로 통과하는 길을 만듦. 둘레에 바위 기둥.
export default {
  name: 'askoctopusm1RockArches',
  label: '바위 아치 들판',
  desc: '네모 영역 가로 방향으로 바위 아치를 줄지어 세우고 둘레에 바위 기둥. 원점이 영역 가운데 바닥. 모두 solid.',
  params: {
    sizeX: { label: '가로', min: 40, max: 390, step: 1, default: 360, unit: 'm' },
    sizeZ: { label: '세로', min: 20, max: 390, step: 1, default: 100, unit: 'm' },
    arches: { label: '아치 수', min: 1, max: 8, step: 1, default: 4, unit: '개' },
    archR: { label: '아치 크기', min: 10, max: 60, step: 1, default: 32, unit: 'm' },
    pillars: { label: '기둥 수', min: 0, max: 40, step: 1, default: 16, unit: '개' },
    pillarH: { label: '기둥 최대 높이', min: 10, max: 150, step: 1, default: 90, unit: 'm' },
  },
  build(p, ctx, kit) {
    const rnd = () => ctx.rng.next();
    const rockD = kit.hex(ctx.tint('rock', '#4d5a66'));
    const rockL = kit.hex(ctx.tint('rock', '#8d8a96'));
    const coral = kit.hex(ctx.tint('rock', '#e0707a'));
    const algae = kit.hex(ctx.tint('leaf', '#3f6f5a'));
    const rocks = [], markers = [];
    const paint = (piece, top) => kit.paint(piece, (x, y) => {
      const t = kit.clamp(y / Math.max(1, top), 0, 1);
      const base = kit.mix(kit.mix(algae, rockD, kit.clamp(y / 12, 0, 1)), rockL, t * 0.7);
      return kit.noise(ctx.seed, x * 0.08, y * 0.08) > 0.55 ? kit.mix(base, coral, 0.55) : base; // 산호 얼룩
    });
    const n = Math.round(p.arches);
    for (let i = 0; i < n; i++) {
      const x = -p.sizeX / 2 + (p.sizeX * (i + 0.5)) / n;
      const z = (rnd() - 0.5) * p.sizeZ * 0.4;
      const R = p.archR * (0.75 + rnd() * 0.4), r = R * (0.13 + rnd() * 0.05);
      // 고리를 세운 뒤(X-Y 평면) 자리에 놓음 → Z 방향(남북)으로 통과하는 아치. 회전은 한 축씩 따로 적용.
      const standing = kit.at(kit.torus(R, r, 18, 6), [0, 0, 0], [Math.PI / 2, 0, 0]);
      const ring = kit.at(standing, [x, 0, z], [0, (rnd() - 0.5) * 0.5, 0]);
      rocks.push(paint(ring, R + r));
      markers.push({ name: `arch_${i}`, pos: [x, R * 0.55, z], radius: R - r });
    }
    for (let k = 0; k < Math.round(p.pillars); k++) {
      const h = 20 + rnd() * (p.pillarH - 20), r0 = 3 + rnd() * 5;
      const x = (rnd() - 0.5) * p.sizeX, z = (rnd() < 0.5 ? -1 : 1) * (p.sizeZ * 0.3 + rnd() * p.sizeZ * 0.2);
      rocks.push(paint(kit.at(kit.cylinder(r0 * 0.55, r0, h, 7), [x, h / 2, z], [(rnd() - 0.5) * 0.12, rnd() * 6, (rnd() - 0.5) * 0.12]), h));
      rocks.push(paint(kit.at(kit.blob(r0 * 0.9, r0 * 0.6, r0 * 0.9, rnd, 0.25), [x, h, z]), h));
    }
    const pos = [], col = [];
    for (const q of rocks) { pos.push(...q.pos); col.push(...q.col); }
    markers.push({ name: 'arches_center', pos: [0, p.archR * 0.6, 0], radius: Math.min(p.sizeX, p.sizeZ) / 2 });
    return { pieces: [{ mat: 'rock', role: 'solid', pos, col }], markers };
  },
};
