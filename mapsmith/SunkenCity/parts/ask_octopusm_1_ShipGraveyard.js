// OctopusMan 맵 전용 부품: 난파선 무덤.
// 옆으로 기울어 모래에 박힌 배 몸통 여러 척 + 부러진 돛대와 활대(스윙 고정점).
export default {
  name: 'askoctopusm1ShipGraveyard',
  label: '난파선 무덤',
  desc: '네모 영역에 기울어 박힌 난파선 여러 척. 원점이 영역 가운데 바닥. 선체·돛대 모두 solid.',
  params: {
    sizeX: { label: '가로', min: 40, max: 390, step: 1, default: 110, unit: 'm' },
    sizeZ: { label: '세로', min: 40, max: 390, step: 1, default: 360, unit: 'm' },
    wrecks: { label: '배 수', min: 1, max: 7, step: 1, default: 4, unit: '척' },
    lenMin: { label: '배 길이 최소', min: 20, max: 100, step: 1, default: 55, unit: 'm' },
    lenMax: { label: '배 길이 최대', min: 30, max: 120, step: 1, default: 90, unit: 'm' },
    masts: { label: '배당 돛대', min: 0, max: 3, step: 1, default: 2, unit: '개' },
    crates: { label: '흩어진 상자', min: 0, max: 40, step: 1, default: 14, unit: '개' },
  },
  build(p, ctx, kit) {
    const rnd = () => ctx.rng.next();
    const wood = kit.hex(ctx.tint('plank', '#6a5246'));
    const woodL = kit.hex(ctx.tint('plank', '#8f7360'));
    const algae = kit.hex(ctx.tint('leaf', '#3f6f5a'));
    const beamC = kit.hex(ctx.tint('beam', '#5b463c'));
    const hull = [], beams = [], crates = [];
    const n = Math.round(p.wrecks);
    const lLo = Math.min(p.lenMin, p.lenMax), lHi = Math.max(p.lenMin, p.lenMax);
    const markers = [];
    const paintHull = (piece) => kit.paint(piece, (x, y) => kit.mix(algae, kit.mix(wood, woodL, kit.clamp(y / 20, 0, 1)), kit.clamp((y + 2) / 8, 0.25, 1)));

    for (let i = 0; i < n; i++) {
      const L = lLo + (lHi - lLo) * rnd(), W = L * 0.18, Hh = L * 0.15;
      const z = -p.sizeZ / 2 + (p.sizeZ * (i + 0.5)) / n + (rnd() - 0.5) * 10;
      const x = (rnd() - 0.5) * (p.sizeX - W * 2);
      const yaw = (rnd() - 0.5) * 1.2 + (rnd() < 0.5 ? 0 : Math.PI);
      const roll = (0.25 + rnd() * 0.35) * (rnd() < 0.5 ? -1 : 1);
      const local = [], localB = [];
      // 배 몸통: 용골 + 양옆 판(벌어짐) + 뱃머리·고물 + 갑판 조각
      local.push(kit.at(kit.box(L, 2, W * 0.35), [0, 1, 0]));
      for (const sd of [-1, 1]) local.push(kit.at(kit.box(L * 0.92, Hh, 1.4), [0, Hh / 2, sd * W * 0.42], [sd * 0.32, 0, 0]));
      local.push(kit.at(kit.box(W * 0.9, Hh * 1.1, W * 0.8), [L * 0.46, Hh * 0.55, 0], [0, 0, -0.25]));
      local.push(kit.at(kit.box(W * 0.6, Hh * 1.3, W * 0.85), [-L * 0.45, Hh * 0.65, 0]));
      local.push(kit.at(kit.box(L * 0.45, 1, W * 0.75), [-L * 0.15, Hh * 0.85, 0]));
      // 돛대 + 활대
      const mN = Math.round(p.masts);
      let topLocal = [0, Hh, 0];
      for (let m = 0; m < mN; m++) {
        const mx = mN === 1 ? 0 : -L * 0.25 + (L * 0.5 * m) / (mN - 1);
        const hm = Hh * (2.5 + rnd() * 1.5) * (rnd() < 0.3 ? 0.55 : 1); // 일부는 부러짐
        localB.push(kit.at(kit.cylinder(0.55, 0.9, hm, 7), [mx, hm / 2, 0], [0, 0, (rnd() - 0.5) * 0.15]));
        const yard = W * (1.1 + rnd() * 0.5);
        localB.push(kit.at(kit.cylinder(0.35, 0.35, yard, 6), [mx, hm * 0.78, 0], [Math.PI / 2, 0, 0]));
        if (hm > topLocal[1]) topLocal = [mx, hm, 0];
      }
      // 기울이고(롤) → 돌려서(요) 자리에
      const place = (piece) => kit.at(kit.at(piece, [0, 0, 0], [roll, 0, 0]), [x, 0, z], [0, yaw, 0]);
      for (const q of local) hull.push(paintHull(place(q)));
      for (const q of localB) beams.push(kit.paint(place(q), () => beamC));
      // 표시 (대략 자리: 롤·요 적용)
      const cy = Math.cos(yaw), sy = Math.sin(yaw);
      const ty = topLocal[1] * Math.cos(roll), tz = topLocal[1] * Math.sin(roll);
      markers.push({ name: `wreck_${i}`, pos: [x, Hh, z], radius: L / 2 });
      markers.push({ name: `mast_${i}`, pos: [x + topLocal[0] * cy + tz * sy, ty, z - topLocal[0] * sy + tz * cy] });
    }
    for (let c = 0; c < Math.round(p.crates); c++) {
      const s = 1.5 + rnd() * 2.5;
      crates.push(kit.paint(kit.at(kit.box(s, s, s), [(rnd() - 0.5) * p.sizeX, s * 0.4, (rnd() - 0.5) * p.sizeZ], [rnd() * 0.4, rnd() * 6, rnd() * 0.4]), () => woodL));
    }
    const merged = (list) => {
      const pos = [], col = [];
      for (const q of list) { pos.push(...q.pos); col.push(...q.col); }
      return { pos, col };
    };
    const pieces = [{ mat: 'plank', role: 'solid', ...merged(hull) }];
    if (beams.length) pieces.push({ mat: 'beam', role: 'solid', ...merged(beams) });
    if (crates.length) pieces.push({ mat: 'plank', role: 'solid', ...merged(crates) });
    markers.push({ name: 'graveyard_center', pos: [0, 30, 0], radius: Math.min(p.sizeX, p.sizeZ) / 2 });
    return { pieces, markers };
  },
};
