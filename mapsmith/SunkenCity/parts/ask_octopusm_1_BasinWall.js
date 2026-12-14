// OctopusMan 맵 전용 부품: 잠긴 도시를 빙 둘러싼 분지 절벽.
// 맵 밖으로 떨어지지 않게 사방을 막는 벽. 수면(160 m)보다 높아 넘어갈 수 없음.
// 문어는 모든 면에 붙으므로 절벽도 붙고 기어오르고 스윙 고정점으로 쓰는 면(solid).
// 안쪽 면에는 튀어나온 바위 턱을 달아 붙을 곳과 볼거리를 만듦. 도시 바닥 바깥~절벽 사이는 모래(walk).
export default {
  name: 'askoctopusm1BasinWall',
  label: '분지 절벽 (맵 테두리)',
  desc: '가운데를 둘러싼 네모난 절벽 고리. 안쪽 반지름 안은 비움. floorFrom~안쪽 사이에 모래 바닥. 가운데가 원점, 바닥 y = 0.',
  params: {
    inner: { label: '안쪽 반 너비', min: 40, max: 180, step: 1, default: 100, unit: 'm' },
    thick: { label: '절벽 두께', min: 6, max: 30, step: 1, default: 14, unit: 'm' },
    height: { label: '높이', min: 40, max: 220, step: 1, default: 175, unit: 'm' },
    rough: { label: '울퉁불퉁', min: 0, max: 1, step: 0.05, default: 0.5, unit: '' },
    slabs: { label: '한 변 바위 수', min: 4, max: 20, step: 1, default: 10, unit: '개' },
    ledges: { label: '바위 턱 수', min: 0, max: 60, step: 1, default: 28, unit: '개' },
    floorFrom: { label: '모래 시작 (도시 바닥 끝)', min: 0, max: 180, step: 1, default: 87, unit: 'm' },
  },
  build(p, ctx, kit) {
    const rnd = () => ctx.rng.next();
    const algae = kit.hex(ctx.tint('leaf', '#3f6f5a'));
    const rockD = kit.hex(ctx.tint('rock', '#4f5d61'));
    const rockL = kit.hex(ctx.tint('rock', '#7d8a86'));
    const sandL = kit.hex(ctx.tint('path', '#a9b59f'));
    const sandD = kit.hex(ctx.tint('path', '#7f9488'));

    const R = p.inner, T = p.thick, H = p.height;
    const rocks = [], ledges = [], floors = [];
    // 아래는 해초색 → 중간 어두운 바위 → 위로 밝은 바위
    const paintRock = (piece) =>
      kit.paint(piece, (x, y) => {
        const a = kit.clamp(y / 30, 0, 1);
        const b = kit.clamp((y - 30) / (H - 30), 0, 1);
        return kit.mix(kit.mix(algae, rockD, a), rockL, b * 0.8);
      });

    // 네 변: 바위 판을 이어 붙임. 판마다 높이·두께·기울기를 조금씩 다르게.
    const n = Math.round(p.slabs);
    const side = 2 * (R + T);
    const w = side / n;
    for (let s = 0; s < 4; s++) {
      const yaw = (s * Math.PI) / 2;
      const c = Math.cos(yaw), sn = Math.sin(yaw);
      for (let i = 0; i < n; i++) {
        const along = -side / 2 + w * (i + 0.5);
        const h = H * (1 - p.rough * 0.12 * rnd());
        const t = T * (1 + p.rough * 0.5 * rnd());
        const inset = p.rough * 2.5 * rnd(); // 안쪽으로 조금씩 들쭉날쭉
        const dist = R + t / 2 - inset;
        // 변 좌표 (along, dist) → 월드: +z 변을 yaw만큼 돌림
        const x = along * c + dist * sn, z = -along * sn + dist * c;
        const tilt = (rnd() - 0.5) * 0.06 * p.rough;
        const slab = kit.at(kit.box(w * 1.08, h, t), [x, h / 2 - 1, z], [tilt, yaw, 0]);
        rocks.push(paintRock(slab));
      }
    }

    // 안쪽 면에 튀어나온 바위 턱 (붙기·스윙용)
    for (let k = 0; k < Math.round(p.ledges); k++) {
      const s = Math.floor(rnd() * 4);
      const yaw = (s * Math.PI) / 2;
      const c = Math.cos(yaw), sn = Math.sin(yaw);
      const along = (rnd() - 0.5) * 2 * (R - 10);
      const y = 15 + rnd() * (H - 40);
      const lw = 6 + rnd() * 14, ld = 3 + rnd() * 5, lh = 2 + rnd() * 4;
      const dist = R - ld / 2 + 1;
      const x = along * c + dist * sn, z = -along * sn + dist * c;
      const piece = kit.at(kit.box(lw, lh, ld), [x, y, z], [(rnd() - 0.5) * 0.2, yaw, (rnd() - 0.5) * 0.15]);
      ledges.push(paintRock(piece));
    }

    // 도시 바닥 끝 ~ 절벽 사이 모래 띠 (네 조각, 위를 봄)
    if (p.floorFrom < R) {
      const F = p.floorFrom, E = R + 2;
      const col = (x, z) => kit.mix(sandD, sandL, 0.5 + 0.5 * kit.noise(ctx.seed, x * 0.02, z * 0.02));
      const quad = (x0, z0, x1, z1) => {
        const v = [[x0, 0, z0], [x0, 0, z1], [x1, 0, z1], [x1, 0, z0]];
        for (const tri of [[0, 1, 2], [0, 2, 3]]) for (const j of tri) {
          floors.push(v[j], col(v[j][0], v[j][2]));
        }
      };
      quad(-E, F, E, E); // +z
      quad(-E, -E, E, -F); // -z
      quad(F, -F, E, F); // +x
      quad(-E, -F, -F, F); // -x
    }

    const merged = (list) => {
      const pos = [], col = [];
      for (const q of list) { pos.push(...q.pos); if (q.col) col.push(...q.col); }
      return col.length === pos.length ? { pos, col } : { pos };
    };
    const pieces = [{ mat: 'rock', role: 'solid', ...merged(rocks) }];
    if (ledges.length) pieces.push({ mat: 'ledge', role: 'solid', ...merged(ledges) });
    if (floors.length) {
      const pos = [], col = [];
      for (let i = 0; i < floors.length; i += 2) { pos.push(...floors[i]); col.push(...floors[i + 1]); }
      pieces.push({ mat: 'path', role: 'walk', pos, col });
    }
    return {
      pieces,
      markers: [{ name: 'basin_inner', pos: [0, 0, 0], radius: R }],
    };
  },
};
