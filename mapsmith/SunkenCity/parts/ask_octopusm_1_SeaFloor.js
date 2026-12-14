// OctopusMan 맵 전용 부품: 넓은 바다 밑 모래 바닥 한 조각 (네모 타일).
// 맵 가운데 hole(도시 바닥 자리)은 비우고, 가운데에서 멀어질수록 모래 언덕이 생김.
// ox·oz = 이 타일 가운데의 맵 좌표 (언덕·구멍 계산용, 장면 at과 같은 값을 넣음).
export default {
  name: 'askoctopusm1SeaFloor',
  label: '바다 밑 모래 바닥 (타일)',
  desc: '네모 모래 바닥 타일. 맵 가운데 구멍(hole) 안은 비움. flat 바깥부터 모래 언덕. bounds > 0이면 맵 경계 표시(basin_inner)를 냄.',
  params: {
    tile: { label: '타일 반 너비', min: 20, max: 195, step: 1, default: 110, unit: 'm' },
    ox: { label: '타일 가운데 X (맵 좌표)', min: -300, max: 300, step: 1, default: 110, unit: 'm' },
    oz: { label: '타일 가운데 Z (맵 좌표)', min: -300, max: 300, step: 1, default: 110, unit: 'm' },
    hole: { label: '가운데 구멍 반 너비', min: 0, max: 200, step: 1, default: 87, unit: 'm' },
    flat: { label: '평평한 반 너비', min: 0, max: 300, step: 1, default: 110, unit: 'm' },
    amp: { label: '언덕 높이', min: 0, max: 14, step: 0.5, default: 5, unit: 'm' },
    cells: { label: '나눔 수', min: 4, max: 30, step: 1, default: 14, unit: '칸' },
    bounds: { label: '맵 경계 표시 반 너비 (0 = 안 냄)', min: 0, max: 300, step: 1, default: 0, unit: 'm' },
  },
  build(p, ctx, kit) {
    const sandL = kit.hex(ctx.tint('path', '#b4bea6'));
    const sandD = kit.hex(ctx.tint('path', '#7f9488'));
    const T = p.tile, H = p.hole, n = Math.round(p.cells);

    // 축 좌표: 고르게 나눈 선 + 구멍 경계선 (구멍 모서리가 칸 경계와 맞게)
    const axis = (o) => {
      const s = new Set();
      for (let i = 0; i <= n; i++) s.add(Math.round((-T + (2 * T * i) / n) * 1000) / 1000);
      for (const e of [-H - o, H - o]) if (H > 0 && e > -T && e < T) s.add(Math.round(e * 1000) / 1000);
      return [...s].sort((a, b) => a - b);
    };
    const xs = axis(p.ox), zs = axis(p.oz);

    // 타일마다 ctx.seed가 달라서 이음매에서 언덕 높이가 어긋났음 → 모든 타일이 같은 고정 씨앗을 씀
    const SEED = 4242;
    const smooth = (a, b, v) => { const t = kit.clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    const height = (x, z) => {
      const X = x + p.ox, Z = z + p.oz;
      const k = smooth(p.flat, p.flat + 50, Math.max(Math.abs(X), Math.abs(Z)));
      if (k <= 0) return 0;
      const a = kit.clamp((kit.noise(SEED, X * 0.012, Z * 0.012) + 1) / 2, 0, 1);
      const b = kit.clamp((kit.noise(SEED + 7, X * 0.05, Z * 0.05) + 1) / 2, 0, 1);
      return p.amp * k * (a * 0.75 + b * 0.25);
    };
    const color = (x, z, y) => {
      const X = x + p.ox, Z = z + p.oz;
      const t = kit.clamp((kit.noise(SEED + 3, X * 0.02, Z * 0.02) + 1) / 2, 0, 1);
      return kit.mix(sandD, sandL, kit.clamp(t * 0.7 + (y / Math.max(1, p.amp)) * 0.3, 0, 1));
    };

    const pos = [], col = [];
    for (let a = 0; a < xs.length - 1; a++) for (let b = 0; b < zs.length - 1; b++) {
      const x0 = xs[a], x1 = xs[a + 1], z0 = zs[b], z1 = zs[b + 1];
      const cx = (x0 + x1) / 2 + p.ox, cz = (z0 + z1) / 2 + p.oz;
      if (H > 0 && Math.abs(cx) < H && Math.abs(cz) < H) continue; // 도시 바닥 자리
      const v = [[x0, 0, z0], [x0, 0, z1], [x1, 0, z1], [x1, 0, z0]];
      for (const q of v) q[1] = height(q[0], q[2]);
      for (const tri of [[0, 1, 2], [0, 2, 3]]) for (const j of tri) {
        pos.push(...v[j]);
        col.push(...color(v[j][0], v[j][2], v[j][1]));
      }
    }
    if (!pos.length) {
      // 전부 구멍이면 아주 작은 조각 하나 (부품은 조각이 1개 이상이어야 함)
      const v = [[-T, 0, -T], [-T, 0, -T + 0.5], [-T + 0.5, 0, -T + 0.5]];
      for (const q of v) { pos.push(...q); col.push(...sandD); }
    }
    const markers = p.bounds > 0 ? [{ name: 'basin_inner', pos: [-p.ox, 0, -p.oz], radius: p.bounds }] : [];
    return { pieces: [{ mat: 'path', role: 'walk', pos, col }], markers };
  },
};
