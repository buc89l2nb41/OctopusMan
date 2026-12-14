// OctopusMan 맵 전용 부품: 바위섬 위에 선 잠긴 등대 (게임 시작 자리).
// 줄무늬 탑 + 꼭대기 난간 + 등불. 꼭대기가 수면(160 m) 바로 아래.
// 탑·난간·바위섬 모두 붙는 면(solid). 등불은 빛나는 장식.
export default {
  name: 'askoctopusm1Lighthouse',
  label: '잠긴 등대',
  desc: '바위섬 위 줄무늬 등대. 원점이 섬 가운데 바닥. 꼭대기 난간 위에 시작 표시(lighthouse_top).',
  params: {
    height: { label: '탑 높이', min: 40, max: 160, step: 1, default: 140, unit: 'm' },
    radius: { label: '탑 밑동 반지름', min: 4, max: 16, step: 0.5, default: 9, unit: 'm' },
    island: { label: '바위섬 반지름', min: 10, max: 60, step: 1, default: 32, unit: 'm' },
    stripes: { label: '줄무늬 수', min: 2, max: 14, step: 1, default: 7, unit: '개' },
    rocks: { label: '둘레 바위 수', min: 0, max: 30, step: 1, default: 12, unit: '개' },
  },
  build(p, ctx, kit) {
    const rnd = () => ctx.rng.next();
    const cream = kit.hex(ctx.tint('stone', '#e8dcc8'));
    const coral = kit.hex(ctx.tint('stone', '#ff8a5c'));
    const algae = kit.hex(ctx.tint('leaf', '#3f6f5a'));
    const rockD = kit.hex(ctx.tint('rock', '#55636a'));
    const rockL = kit.hex(ctx.tint('rock', '#7e8b86'));
    const dark = kit.hex(ctx.tint('stone', '#5d7a8c'));
    const H = p.height, R = p.radius, I = p.island;
    const baseY = I * 0.3; // 섬 꼭대기 높이

    const stone = [], rock = [], glow = [];
    // 바위섬: 납작한 덩어리 여러 개
    const rockPaint = (piece) => kit.paint(piece, (x, y) => kit.mix(rockD, rockL, kit.clamp(y / (baseY + 4), 0, 1)));
    rock.push(rockPaint(kit.at(kit.blob(I, baseY * 1.4, I * 0.9, rnd, 0.18), [0, 0, 0])));
    for (let k = 0; k < Math.round(p.rocks); k++) {
      const a = rnd() * Math.PI * 2, d = I * (0.7 + rnd() * 0.5), s = 3 + rnd() * 6;
      rock.push(rockPaint(kit.at(kit.blob(s, s * 0.7, s, rnd, 0.25), [Math.cos(a) * d, s * 0.2, Math.sin(a) * d])));
    }

    // 탑: 위로 갈수록 가늘게, 줄무늬. 아래쪽은 해초색이 번짐.
    const topR = R * 0.62;
    // 줄무늬마다 따로 쌓은 토막 (원기둥 하나는 위·아래 꼭짓점뿐이라 색 띠가 안 생김)
    const n = Math.round(p.stripes) * 2;
    const y0 = baseY - 2;
    for (let k = 0; k < n; k++) {
      const a = k / n, b = (k + 1) / n;
      const ra = R + (topR - R) * a, rb = R + (topR - R) * b;
      const piece = kit.at(kit.cylinder(rb, ra, H / n, 14, k === n - 1 || k === 0), [0, y0 + H * (a + b) / 2, 0]);
      const band = k % 2 === 0 ? cream : coral;
      stone.push(kit.paint(piece, (x, y) => kit.mix(algae, band, kit.clamp((y - baseY) / 25, 0.25, 1))));
    }
    const top = baseY + H - 2;
    // 난간 바닥 + 난간 고리 + 등불 방 + 지붕
    stone.push(kit.paint(kit.at(kit.cylinder(topR + 4, topR + 3, 2, 14), [0, top + 1, 0]), () => dark));
    stone.push(kit.paint(kit.at(kit.torus(topR + 3.6, 0.35, 18, 4), [0, top + 3, 0]), () => dark));
    // 등불 방: 바닥(top+2)·지붕(top+7)과 위아래 면이 딱 맞으면 깜빡임(z-fighting) → 위아래 0.1 m씩 줄임
    glow.push(kit.paint(kit.at(kit.cylinder(topR * 0.7, topR * 0.7, 4.8, 10), [0, top + 4.5, 0]), () => kit.hex('#ffe6a3')));
    stone.push(kit.paint(kit.at(kit.cone(topR * 0.95, 4, 10), [0, top + 9, 0]), () => coral));

    const merged = (list) => {
      const pos = [], col = [];
      for (const q of list) { pos.push(...q.pos); col.push(...q.col); }
      return { pos, col };
    };
    return {
      pieces: [
        { mat: 'stone', role: 'solid', ...merged(stone) },
        { mat: 'rock', role: 'solid', ...merged(rock) },
        { mat: 'lampGlow', role: 'dress', ...merged(glow) },
      ],
      markers: [
        { name: 'lighthouse_top', pos: [topR + 2, top + 2, 0] },
        { name: 'lighthouse_base', pos: [0, baseY, 0], radius: I },
      ],
    };
  },
};
