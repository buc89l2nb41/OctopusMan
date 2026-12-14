// OctopusMan 맵 전용 부품: 바다에 잠긴 빌딩 구역.
// 블록마다 빌딩 1~4채. 같은 블록 안 빌딩 사이는 딱 붙이거나(0 m) 문어 5마리가 설 만큼(minGap, 기본 12 m) 띄움.
// 좁은 틈은 카메라가 못 들어가므로 만들지 않음.
// 빌딩 디테일: 1층 받침, 층 띠(셰이더 창문 층과 같은 높이), 모서리 기둥, 꼭대기 처마·난간, 발코니, 세로 간판,
// 옥상 물탱크·실외기·안테나. 일부는 길 쪽으로 기울어 맞은편 빌딩에 기댐(아치), 일부는 꼭대기가 부서짐.
// 문어 게임은 모든 면에 붙으므로 빌딩은 막는 면(solid), 바닥만 걷는 면(walk).
export default {
  name: 'askoctopusm1SunkenDistrict',
  label: '잠긴 빌딩 구역',
  desc: '바다에 잠긴 도시 블록. 빌딩 사이는 붙이거나 넓게(최소 간격) 띄움. 층 띠·발코니·간판·옥상 설비 디테일. 가운데가 원점, 바닥은 y = 0.',
  params: {
    blocksX: { label: '가로 블록', min: 1, max: 5, step: 1, default: 3, unit: '개' },
    blocksZ: { label: '세로 블록', min: 1, max: 5, step: 1, default: 3, unit: '개' },
    blockSize: { label: '블록 크기', min: 20, max: 60, step: 1, default: 40, unit: 'm' },
    street: { label: '길 폭', min: 12, max: 30, step: 1, default: 18, unit: 'm' },
    minGap: { label: '빌딩 사이 최소 간격', min: 8, max: 20, step: 1, default: 12, unit: 'm' },
    hMin: { label: '최소 높이', min: 10, max: 80, step: 1, default: 25, unit: 'm' },
    hMax: { label: '최대 높이', min: 30, max: 150, step: 1, default: 110, unit: 'm' },
    centerTall: { label: '가운데일수록 높게', min: 0, max: 1, step: 0.05, default: 0.6, unit: '' },
    bridges: { label: '구름다리 수', min: 0, max: 12, step: 1, default: 5, unit: '개' },
    broken: { label: '부서진 꼭대기 비율', min: 0, max: 1, step: 0.05, default: 0.3, unit: '' },
    detail: { label: '디테일', min: 0, max: 1, step: 0.05, default: 1, unit: '' },
    rubble: { label: '잔해 덩어리 수', min: 0, max: 60, step: 1, default: 14, unit: '개' },
    floor: { type: 'bool', label: '바닥(모래) 깔기', default: true },
  },
  build(p, ctx, kit) {
    const rnd = () => ctx.rng.next();
    const wallA = kit.hex(ctx.tint('building', '#8fa7b3'));
    const wallB = kit.hex(ctx.tint('building', '#a8a29a'));
    const wallC = kit.hex(ctx.tint('building', '#7f95a8'));
    const trim = kit.hex(ctx.tint('building', '#d9d2c3'));
    const base = kit.hex(ctx.tint('building', '#6d7c84'));
    const metal = kit.hex(ctx.tint('building', '#59656e'));
    const algae = kit.hex(ctx.tint('leaf', '#3f6f5a'));
    const sandL = kit.hex(ctx.tint('path', '#a9b59f'));
    const sandD = kit.hex(ctx.tint('path', '#7f9488'));
    const rockC = kit.hex(ctx.tint('rock', '#5e6b6a'));
    const signCols = ['#ff7a5c', '#f2c14e', '#5ec2b7', '#e86f9a'].map((c) => kit.hex(ctx.tint('lamp', c)));
    const walls = [kit.mix(wallA, wallB, 0.3), wallB, wallC, kit.mix(wallA, wallC, 0.5)];

    const nx = Math.round(p.blocksX), nz = Math.round(p.blocksZ);
    const pitch = p.blockSize + p.street;
    const cx = ((nx - 1) / 2) * pitch, cz = ((nz - 1) / 2) * pitch;
    const solids = [], darks = [], rocks = [], floors = [], signs = [], dress = [];
    const markers = [];
    let tallest = { h: 0, pos: [0, 0, 0] };
    const D = p.detail;

    // 아래쪽일수록 해초색 (0~18 m 구간)
    const paintWall = (piece, col, y0) =>
      kit.paint(piece, (x, y) => kit.mix(algae, col, kit.clamp((y - y0) / 18, 0, 1) * 0.85 + 0.15));
    const B = (w, h, d, x, y, z) => kit.at(kit.box(w, h, d), [x, y, z]);
    const add = (piece, col) => solids.push(paintWall(piece, col, 0));

    // 셰이더 창문과 같은 층 높이: 벽 높이 h를 4.5 m 안팎으로 나눔
    const floorH = (h) => h / Math.max(1, Math.floor(h / 4.5));

    // e: 빌딩마다 다른 작은 여유(0.05~0.2 m). 붙어 있는 이웃 빌딩의 받침·층 띠·처마·모서리 기둥이
    // 서로의 자리로 튀어나와 같은 평면에서 겹치면 깜빡임(z-fighting) → 빌딩마다 튀어나온 정도를 조금씩 다르게
    const details = (x, z, w, d, h, col, roofFree, e) => {
      const fh = floorH(h);
      // 1층 받침 (높이도 빌딩마다 조금 다르게: 이웃 받침 윗면과 겹치지 않게)
      add(B(w + 1.2 + 2 * e, fh + e, d + 1.2 + 2 * e, x, (fh + e) / 2, z), base);
      // 층 띠 (3~5층마다). 모서리 기둥 바깥면(w/2+0.4+e)보다 넓게
      const every = 3 + Math.floor(rnd() * 3);
      for (let y = fh * every; y < h - fh * 1.5; y += fh * every) add(B(w + 1.0 + 2 * e, 0.45, d + 1.0 + 2 * e, x, y + e, z), trim);
      // 모서리 기둥
      if (rnd() < 0.6 * D) {
        // 지붕과 같은 높이로 끝나면 두 윗면이 겹쳐 깜빡임 → 지붕보다 0.25 m 위로 솟게
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(B(1.2, h + 0.25 + e, 1.2, x + sx * (w / 2 - 0.2 + e), (h + 0.25 + e) / 2, z + sz * (d / 2 - 0.2 + e)), kit.mix(col, base, 0.4));
      }
      // 꼭대기 처마 + 난간 (처마 윗면은 지붕보다 0.15 m 아래: 같은 높이면 지붕 전체가 깜빡임)
      add(B(w + 1 + 2 * e, 0.8, d + 1 + 2 * e, x, h - 0.55 - e, z), trim);
      if (roofFree) {
        const t = 0.4, ph = 1.2;
        add(B(w, ph, t, x, h + ph / 2, z - d / 2 + t / 2), trim);
        add(B(w, ph, t, x, h + ph / 2, z + d / 2 - t / 2), trim);
        add(B(t, ph, d - 2 * t, x - w / 2 + t / 2, h + ph / 2, z), trim);
        add(B(t, ph, d - 2 * t, x + w / 2 - t / 2, h + ph / 2, z), trim);
        // 옥상 설비: 물탱크, 실외기, 안테나
        if (rnd() < 0.7 * D) {
          const tx = x + (rnd() - 0.5) * w * 0.4, tz = z + (rnd() - 0.5) * d * 0.4, r = 1.4 + rnd() * 0.8;
          add(kit.at(kit.cylinder(r, r, 3, 10, true), [tx, h + 2.5, tz]), metal);
          add(kit.at(kit.cone(r * 1.1, 1.2, 10), [tx, h + 4.6, tz]), metal);
          for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(B(0.25, 1, 0.25, tx + sx * r * 0.6, h + 0.5, tz + sz * r * 0.6), metal);
        }
        const ac = Math.floor(rnd() * 3 * D);
        for (let k = 0; k < ac; k++) add(B(1.6, 1.1, 1.2, x + (rnd() - 0.5) * (w - 4), h + 0.55, z + (rnd() - 0.5) * (d - 4)), metal);
        // 안테나는 가늘어서 보이기만 함 (카메라가 걸리지 않게 충돌 없음)
        if (h > 60 && rnd() < 0.6 * D) dress.push(kit.paint(B(0.3, 10 + rnd() * 8, 0.3, x + (rnd() - 0.5) * w * 0.5, h + 6, z + (rnd() - 0.5) * d * 0.5), () => metal));
      }
      // 발코니 (한두 면, 2층마다, 창문 칸 가운데)
      if (rnd() < 0.45 * D) {
        const faces = rnd() < 0.5 ? [Math.floor(rnd() * 4)] : [0, 2].map((f) => (f + Math.floor(rnd() * 2)) % 4);
        for (const f of faces) {
          const alongX = f % 2 === 0, W = alongX ? w : d, n = Math.max(1, Math.floor(W / 5.5)), cw = W / n;
          const sgn = f < 2 ? 1 : -1, off = (alongX ? d : w) / 2;
          const nf = Math.round(h / fh);
          for (let fl = 2; fl < nf - 1; fl += 2) {
            const y = fl * fh + fh * 0.3;
            for (let i = 0; i < n; i++) {
              if (rnd() < 0.25) continue; // 떨어져 나간 발코니
              const a = -W / 2 + (i + 0.5) * cw, bw = cw * 0.62;
              const slab = alongX ? B(bw, 0.3, 1.3, x + a, y, z + sgn * (off + 0.65)) : B(1.3, 0.3, bw, x + sgn * (off + 0.65), y, z + a);
              const rail = alongX ? B(bw, 0.9, 0.15, x + a, y + 0.6, z + sgn * (off + 1.25)) : B(0.15, 0.9, bw, x + sgn * (off + 1.25), y + 0.6, z + a);
              add(slab, trim);
              add(rail, trim);
            }
          }
        }
      }
      // 세로 간판 (모서리 근처, 벽에서 튀어나옴)
      if (rnd() < 0.35 * D && h > 20) {
        const f = Math.floor(rnd() * 4), alongX = f % 2 === 0, sgn = f < 2 ? 1 : -1;
        const sh = 6 + rnd() * 6, sy = fh * 1.5 + sh / 2 + rnd() * Math.max(0, h * 0.4 - sh);
        // 모서리에서 1.5 m + e 안쪽 (붙은 이웃 빌딩 벽과 간판 옆면이 한 평면이 되지 않게), 벽에서 0.06 m 띄움
        const W = alongX ? w : d, a = (W / 2 - 1.5 - e) * (rnd() < 0.5 ? -1 : 1), off = (alongX ? d : w) / 2 + 0.06;
        const piece = alongX ? B(0.5, sh, 2.6, x + a, sy, z + sgn * (off + 1.3)) : B(2.6, sh, 0.5, x + sgn * (off + 1.3), sy, z + a);
        const sc = signCols[Math.floor(rnd() * signCols.length)];
        signs.push(kit.paint(piece, (px, py) => kit.mix(sc, trim, (Math.floor((py - sy + sh / 2) / 1.6) % 2) * 0.25)));
      }
    };

    // 기운 빌딩은 이웃과 사이에 점점 좁아지는 쐐기 틈이 생겨서 없앰 → 대신 길 위 구름다리(bridges)
    const built = [];
    const addBuilding = (x, z, w, d, h0, col) => {
      const e = 0.05 * (1 + (built.length % 4));
      // 높이가 hMin으로 같아진 이웃끼리 지붕·처마가 한 평면이 되지 않게 높이도 조금씩 다르게
      const h = h0 + e * 2;
      built.push({ x, z, w, d, h });
      add(B(w, h, d, x, h / 2, z), col);
      let top = h, roofFree = true;
      if (rnd() < p.broken) {
        const bw = w * (0.4 + rnd() * 0.35), bd = d * (0.4 + rnd() * 0.35), bh = 3 + rnd() * 8;
        const tilt = [(rnd() - 0.5) * 0.5, rnd() * Math.PI, (rnd() - 0.5) * 0.5];
        darks.push(kit.at(kit.box(bw, bh, bd), [x + (rnd() - 0.5) * w * 0.3, h + bh * 0.3, z + (rnd() - 0.5) * d * 0.3], tilt));
        roofFree = false;
      } else if (h > 40 && w >= 20 && d >= 20 && rnd() < 0.45) {
        // 계단형 윗동: 사방으로 minGap/2씩 들여서, 붙은 이웃 윗동과도 minGap 이상 떨어짐
        const inset = p.minGap / 2;
        const h2 = 9 + rnd() * 18, w2 = w - inset * 2, d2 = d - inset * 2;
        add(B(w2, h2, d2, x, h + h2 / 2, z), col);
        add(B(w2 + 0.8, 0.6, d2 + 0.8, x, h + h2 - 0.45, z), trim); // 윗면을 윗동 지붕보다 0.15 m 아래로 (겹치면 깜빡임)
        top = h + h2;
      }
      if (D > 0) details(x, z, w, d, h, col, roofFree && top === h, e);
      if (top > tallest.h) tallest = { h: top, pos: [x, top, z] };
    };

    for (let i = 0; i < nx; i++) {
      for (let k = 0; k < nz; k++) {
        const bx = i * pitch - cx, bz = k * pitch - cz;
        const dist = Math.hypot(i - (nx - 1) / 2, k - (nz - 1) / 2) / Math.max(1, Math.hypot(nx / 2, nz / 2));
        const tall = kit.lerp(p.hMax, p.hMin + (p.hMax - p.hMin) * 0.4, kit.clamp(dist * p.centerTall * 1.6, 0, 1));
        const split = 1 + Math.floor(rnd() * 3);
        const S = p.blockSize;
        // 붙이기(0) 또는 넓게(minGap) — 그 사이 좁은 틈은 만들지 않음
        // 띄울 때는 발코니(1.3 m)·간판(2.6 m)이 튀어나와도 minGap이 남게 +4 m
        const G = split > 1 && rnd() < 0.5 ? p.minGap + 4 : 0;
        let lots;
        if (split === 1) lots = [[0, 0, S, S]];
        else if (split === 2) {
          const a = (0.35 + rnd() * 0.3) * (S - G), b = S - G - a;
          lots = rnd() < 0.5
            ? [[-S / 2 + a / 2, 0, a, S], [S / 2 - b / 2, 0, b, S]]
            : [[0, -S / 2 + a / 2, S, a], [0, S / 2 - b / 2, S, b]];
        } else {
          const q = (S - G) / 2, o = S / 2 - q / 2;
          lots = [[-o, -o, q, q], [o, -o, q, q], [-o, o, q, q], [o, o, q, q]];
        }
        for (const [ox, oz, sx, sz] of lots) {
          const h = Math.max(p.hMin, tall * (0.45 + rnd() * 0.55));
          addBuilding(bx + ox, bz + oz, sx, sz, h, walls[Math.floor(rnd() * walls.length)]);
        }
        markers.push({ name: `block_${i}_${k}`, pos: [bx, 0, bz], radius: S / 2 });
      }
    }

    // 구름다리: 길을 사이에 두고 마주 보는 두 빌딩을 수평으로 이음 (스윙 걸 곳). 아래·위로 넓게 트여 좁은 틈이 없음
    const cands = [];
    for (const a of built) for (const b of built) {
      // a의 +x 벽과 b의 -x 벽이 길 하나를 사이에 둠
      const gx = b.x - b.w / 2 - (a.x + a.w / 2);
      const oz0 = Math.max(a.z - a.d / 2, b.z - b.d / 2), oz1 = Math.min(a.z + a.d / 2, b.z + b.d / 2);
      if (gx > p.street - 1 && gx < p.street + 1 && oz1 - oz0 > 10) cands.push({ a, b, x0: a.x + a.w / 2, x1: b.x - b.w / 2, c0: oz0, c1: oz1, alongX: true });
      const gz = b.z - b.d / 2 - (a.z + a.d / 2);
      const ox0 = Math.max(a.x - a.w / 2, b.x - b.w / 2), ox1 = Math.min(a.x + a.w / 2, b.x + b.w / 2);
      if (gz > p.street - 1 && gz < p.street + 1 && ox1 - ox0 > 10) cands.push({ a, b, x0: a.z + a.d / 2, x1: b.z - b.d / 2, c0: ox0, c1: ox1, alongX: false });
    }
    for (let k = 0; k < Math.round(p.bridges) && cands.length; k++) {
      const { a, b, x0, x1, c0, c1, alongX } = cands.splice(Math.floor(rnd() * cands.length), 1)[0];
      const top = Math.min(a.h, b.h) - 6;
      if (top < 20) continue;
      const y = 16 + rnd() * (top - 16), len = x1 - x0 + 2, mid = (x0 + x1) / 2, c = c0 + 4 + rnd() * (c1 - c0 - 8);
      const deck = alongX ? B(len, 3.2, 6, mid, y, c) : B(6, 3.2, len, c, y, mid);
      add(deck, base);
      // 양옆 난간 띠 (밝게)
      for (const s of [-1, 1]) add(alongX ? B(len, 0.5, 0.4, mid, y + 1.8, c + s * 2.9) : B(0.4, 0.5, len, c + s * 2.9, y + 1.8, mid), trim);
    }

    // 길 가운데 잔해 덩어리 (낮게, 길 가운데 쪽으로 모아 벽과 좁은 틈을 만들지 않음)
    for (let r = 0; r < Math.round(p.rubble); r++) {
      const onX = rnd() < 0.5;
      const lane = Math.floor(rnd() * Math.max(1, (onX ? nz : nx) - 1));
      const along = (rnd() - 0.5) * (onX ? nx : nz) * pitch * 0.9;
      const across = (lane + 0.5) * pitch - (onX ? cz : cx) + (rnd() - 0.5) * 2;
      const s = 1.5 + rnd() * 2;
      const blob = kit.at(kit.blob(s, s * 0.6, s, rnd, 0.25), onX ? [along, s * 0.25, across] : [across, s * 0.25, along], [0, rnd() * 6, 0]);
      rocks.push(kit.paint(blob, () => rockC));
    }

    // 모래 바닥 (걷는 면, 위를 봄)
    if (p.floor) {
      const halfX = cx + pitch / 2, halfZ = cz + pitch / 2, n = 12;
      const pos = [], col = [];
      const c = (x, z) => kit.mix(sandD, sandL, 0.5 + 0.5 * kit.noise(ctx.seed, x * 0.02, z * 0.02));
      for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
        const x0 = -halfX + (2 * halfX * a) / n, x1 = -halfX + (2 * halfX * (a + 1)) / n;
        const z0 = -halfZ + (2 * halfZ * b) / n, z1 = -halfZ + (2 * halfZ * (b + 1)) / n;
        const v = [[x0, 0, z0], [x0, 0, z1], [x1, 0, z1], [x1, 0, z0]];
        for (const t of [[0, 1, 2], [0, 2, 3]]) for (const j of t) { pos.push(...v[j]); col.push(...c(v[j][0], v[j][2])); }
      }
      floors.push({ pos, col });
    }

    const merged = (list) => {
      const pos = [], col = [];
      for (const q of list) { pos.push(...q.pos); if (q.col) col.push(...q.col); }
      return col.length === pos.length ? { pos, col } : { pos };
    };
    const pieces = [{ mat: 'building', role: 'solid', ...merged(solids) }];
    if (darks.length) pieces.push({ mat: 'buildingDark', role: 'solid', ...merged(darks) });
    if (dress.length) pieces.push({ mat: 'building', role: 'dress', ...merged(dress) });
    if (signs.length) pieces.push({ mat: 'lamp', role: 'solid', ...merged(signs) }); // 간판 (허용 재질 중 lamp 사용)
    if (rocks.length) pieces.push({ mat: 'rock', role: 'solid', ...merged(rocks) });
    if (floors.length) pieces.push({ mat: 'path', role: 'walk', ...merged(floors) });
    markers.push({ name: 'tallest_roof', pos: tallest.pos });
    return { pieces, markers };
  },
};
