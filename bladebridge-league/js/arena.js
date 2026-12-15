// 31차 넥서스 전장(12-14 개발자 최종 결정): 미니언·포탑 없음, 진영마다 넥서스 1개, 넓은 전장(1200×720)·장애물·수풀·회복 발판 2개.
// 영웅 AI 는 라인 AI(advance·chooseTarget)를 쓰지 않는다: 팀 계획(탐색·합류·넥서스 공격/방어·수적 열세 대기) + 영웅 교전 판단.
// 길찾기 = 격자 A*(영웅 크기만큼 부풀린 장애물), 시야 = 거리 + 장애물 가림 + 수풀, 직선 공격·스킬은 장애물에 막힌다.
// 예전 형식(fm.arena 없음)은 손대지 않는다 → 예전 다시보기·해시 불변. 무작위는 모두 sim.rng(다시보기 동일)
(function () {
  const G = globalThis.G, S = G.Sim.prototype;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const BACK = { MARKSMAN: 1, MAGE: 1, SUPPORT: 1 };
  const isA = s => !!(s.fm && s.fm.arena);

  // ---------- 전장 ----------
  // 왼쪽(블루) 절반만 적고 가운데 (600,360) 기준 점대칭으로 오른쪽을 만든다 → 양 진영 거리·지형 조건이 같다.
  // 장애물 = 원 몇 개의 합(그림도 같은 원으로 그려 충돌 = 그림 모양). k = 그림 종류
  G.ARENA_DEF = {
    W: 1200, H: 720, spawn: [78, 360], nexus: [190, 360], nexusR: 34, pads: [[600, 96], [600, 624]],
    groups: [
      { k: 'wall', c: [[312, 234, 17], [333, 231, 17], [354, 228, 17], [376, 225, 17], [397, 222, 17], [418, 219, 17]] }, // 가운데·윗길 사이 무너진 성벽(GPT 그림 wall_ruin 0번의 원 6개 = 그림 좌상단 (295,191))
      { k: 'rock', c: [[330, 488, 24], [364, 497, 18], [395, 505, 20], [423, 511, 14]] }, // 가운데·아랫길 사이 바위 무리
      { k: 'statue', c: [[600, 234, 22]] },                                            // 가운데 위 석상(점대칭으로 아래 석상)
      { k: 'pillar', c: [[505, 360, 17]] },                                            // 가운데 왼쪽 기둥(엄폐)
      { k: 'pillar', c: [[262, 282, 13], [262, 438, 13]] },                            // 넥서스 앞 기둥 한 쌍
      { k: 'rock', c: [[372, 104, 26], [398, 86, 16]] },                               // 윗길 바위
      { k: 'root', c: [[350, 616, 22], [376, 634, 14]] },                              // 아랫길 고목 뿌리
    ],
    bushes: [{ x: 480, y: 112, rx: 50, ry: 26 }, { x: 430, y: 300, rx: 40, ry: 28 }, { x: 500, y: 600, rx: 50, ry: 26 }, { x: 300, y: 168, rx: 36, ry: 28 }],
    lanes: { N: 150, M: 360, S: 570 },
  };
  G.makeArena = fm => {
    const D = fm.arenaDef || G.ARENA_DEF, sx = fm.W / D.W, sy = fm.H / D.H, sr = (sx + sy) / 2, W = fm.W, H = fm.H;
    const P = (x, y) => [Math.round(x * sx), Math.round(y * sy)], M = (x, y) => [W - x, H - y];
    const groups = [];
    for (const side of [0, 1]) D.groups.forEach((g, gi) => groups.push({ k: g.k, i: groups.length, gi, side,
      c: g.c.map(([x, y, r]) => { let [X, Y] = P(x, y); if (side) [X, Y] = M(X, Y); return { x: X, y: Y, r: Math.round(r * sr) }; }) }));
    const bushes = [];
    for (const side of [0, 1]) D.bushes.forEach(b => { let [X, Y] = P(b.x, b.y); if (side) [X, Y] = M(X, Y); bushes.push({ x: X, y: Y, rx: Math.round(b.rx * sx), ry: Math.round(b.ry * sy), i: bushes.length }); });
    const los = groups.flatMap(g => g.c);
    const nx = P(D.nexus[0], D.nexus[1]), nexus = [{ x: nx[0], y: nx[1], r: Math.round(D.nexusR * sr) }, { x: W - nx[0], y: H - nx[1], r: Math.round(D.nexusR * sr) }];
    const move = los.concat(nexus);
    // 길찾기 격자: 칸 중심이 (장애물 반지름 + 영웅 반지름 13) 안이면 막힘
    const cell = 12, gw = Math.ceil(W / cell), gh = Math.ceil(H / cell), grid = new Uint8Array(gw * gh);
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { const x = (i + 0.5) * cell, y = (j + 0.5) * cell;
      let b = x < 20 || x > W - 20 || y < 20 || y > H - 20; for (const c of move) if (!b && Math.hypot(x - c.x, y - c.y) < c.r + 13) b = true; grid[j * gw + i] = b ? 1 : 0; }
    return { arena: true, groups, rocks: [], bushes, los, move, nexus, cell, gw, gh, grid, sx, sy, spawn: P(D.spawn[0], D.spawn[1]), lanes: { N: Math.round(D.lanes.N * sy), M: Math.round(D.lanes.M * sy), S: Math.round(D.lanes.S * sy) } };
  };
  const oMF = G.makeField; G.makeField = fm => fm.arena ? G.makeArena(fm) : oMF(fm);

  // 규칙 버전(다시보기 구분): 3v3-arena-1214. 넥서스 체력·부활 시간 등은 자동 시험으로 맞춘다
  G.FORMAT_ARENA = { rv: '3v3-arena-1214', arena: 1, sense2: 1, field: 1, duo: 1, noMinion: 1, W: 1200, H: 720, CY: 360, HALF: 340, coreX: 190, coreHp: 4150, healSkill: 0.6, rolePow: { MAGE: 1.16, ASSASSIN: 1.22, MARKSMAN: 0.94 }, heroPow: { chainer: 1.4, drummer: 1.45 },  coreAtk: 60, structHp: 1,
    maxMin: 8, respawn0: 150, respawnPerMin: 75, noWell: 1, gold: 2.5, spdMul: 1.2,
    selfRegen: { TANK: 0.1, FIGHTER: 0.08, ASSASSIN: 0.055, MARKSMAN: 0.045, MAGE: 0.045, SUPPORT: 0.06, base: 0.06 },
    pads: { pts: [[600, 96], [600, 624]], r: 22, area: 130, heal: 0.15, cd: 600, first: 450 },
    pushAdv: 1, advHp: 'step', siegeSteps: [[3, 1.2], [4, 1.5], [5, 2], [6, 2.5], [7, 3]], abil: 1, structEdge: true, structAdd: 10, coreRange: 185, meleeSpd: 1.05, rangedStruct: 0.75, ai2: 1 };
  // 비교용 큰 전장(1440×810, 같은 배치를 늘림)
  G.FORMAT_ARENA_L = { ...G.FORMAT_ARENA, rv: '3v3-arenaL-1214', W: 1440, H: 810, CY: 405, HALF: 385, pads: { ...G.FORMAT_ARENA.pads, pts: [[720, 108], [720, 702]] } };
  if (!(typeof location !== 'undefined' && /[?&]arena=0\b/.test(location.search)) && !G.ARENA_OFF) { G.FORMAT = G.FORMAT || {}; G.FORMAT[3] = G.FORMAT_ARENA; }

  // ---------- 기하 ----------
  // 선분 (ax,ay)-(bx,by) 이 원들(반지름 + cl)에 닿지 않으면 true
  const segHit = (ax, ay, bx, by, list, cl, k = 1) => {
    const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1e-9;
    for (const c of list) { const t = clamp(((c.x - ax) * dx + (c.y - ay) * dy) / L2, 0, 1), px = ax + dx * t - c.x, py = ay + dy * t - c.y, R = c.r * k + cl; if (px * px + py * py < R * R) return c; }
    return null;
  };
  S.segClear = function (ax, ay, bx, by, cl) { return !segHit(ax, ay, bx, by, this.field.move, cl); };
  S.los = function (a, b) { return !segHit(a.x, a.y, b.x, b.y, this.field.los, 0, 0.85); }; // 시야·직선 공격: 그림 가장자리는 조금 봐준다
  const pushOut = (u, list, W, H) => { for (const c of list) { const R = c.r + (u.r || 8), dx = u.x - c.x, dy = u.y - c.y, d = Math.hypot(dx, dy); if (d < R) { const k = R / (d || 1); u.x = c.x + (d ? dx : 1) * k; u.y = c.y + (d ? dy : 0) * k; } }
    u.x = clamp(u.x, 20, W - 20); u.y = clamp(u.y, 20, H - 20); };

  // ---------- 길찾기(격자 A*) ----------
  S.freeCell = function (x, y) {
    const F = this.field, c = F.cell; let gi = clamp(Math.floor(x / c), 0, F.gw - 1), gj = clamp(Math.floor(y / c), 0, F.gh - 1);
    if (!F.grid[gj * F.gw + gi]) return gj * F.gw + gi;
    for (let r = 1; r < 12; r++) { let best = -1, bd = 1e9;
      for (let j = gj - r; j <= gj + r; j++) for (let i = gi - r; i <= gi + r; i++) { if (i < 0 || j < 0 || i >= F.gw || j >= F.gh || (Math.abs(i - gi) !== r && Math.abs(j - gj) !== r)) continue;
        if (F.grid[j * F.gw + i]) continue; const d = (i - gi) ** 2 + (j - gj) ** 2; if (d < bd) { bd = d; best = j * F.gw + i; } }
      if (best >= 0) return best; }
    return -1;
  };
  let AG = null, AP = null, AH = null, AC = null, AN = 0, STAMP = 0;
  S.astar = function (x0, y0, x1, y1) {
    const F = this.field, gw = F.gw, n = gw * F.gh, c = F.cell;
    if (AN !== n) { AN = n; STAMP = 0; AG = new Float32Array(n); AP = new Int32Array(n); AC = new Uint32Array(n); AH = { k: new Float32Array(n * 4), v: new Int32Array(n * 4) }; }
    const s = this.freeCell(x0, y0), g = this.freeCell(x1, y1); if (s < 0 || g < 0) return null;
    if (++STAMP >= 4e9) { STAMP = 1; AC.fill(0); } const stamp = STAMP; // 칸별 '이번 탐색에서 본 적 있음' 표시(모든 경기 공통 번호)
    const gx = g % gw, gy = (g / gw) | 0, hh = i => { const dx = Math.abs(i % gw - gx), dy = Math.abs(((i / gw) | 0) - gy); return (dx + dy) + (Math.SQRT2 - 2) * Math.min(dx, dy); };
    const hk = AH.k, hv = AH.v; let hn = 0;
    const push = (i, f) => { let j = hn++; while (j > 0) { const p = (j - 1) >> 1; if (hk[p] <= f) break; hk[j] = hk[p]; hv[j] = hv[p]; j = p; } hk[j] = f; hv[j] = i; };
    const pop = () => { const top = hv[0], lk = hk[--hn], lv = hv[hn]; let j = 0; while (true) { let l = j * 2 + 1; if (l >= hn) break; if (l + 1 < hn && hk[l + 1] < hk[l]) l++; if (hk[l] >= lk) break; hk[j] = hk[l]; hv[j] = hv[l]; j = l; } hk[j] = lk; hv[j] = lv; return top; };
    AC[s] = stamp; AG[s] = 0; AP[s] = -1; push(s, hh(s)); let found = false, it = 0;
    while (hn > 0 && it++ < n * 4) {
      const cur = pop(); if (cur === g) { found = true; break; }
      const ci = cur % gw, cj = (cur / gw) | 0, cg = AG[cur];
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { if (!di && !dj) continue;
        const i = ci + di, j = cj + dj; if (i < 0 || j < 0 || i >= gw || j >= F.gh) continue; const ni = j * gw + i; if (F.grid[ni]) continue;
        if (di && dj && (F.grid[cj * gw + i] || F.grid[j * gw + ci])) continue; // 모서리 끼어 지나가기 금지
        const ng = cg + (di && dj ? Math.SQRT2 : 1);
        if (AC[ni] === stamp && AG[ni] <= ng) continue; AC[ni] = stamp; AG[ni] = ng; AP[ni] = cur; push(ni, ng + hh(ni)); }
    }
    if (!found) return null;
    const pts = []; for (let i = g; i >= 0; i = AP[i]) { pts.push({ x: (i % gw + 0.5) * c, y: (((i / gw) | 0) + 0.5) * c }); if (i === s) break; }
    pts.reverse(); pts.push({ x: x1, y: y1 });
    // 줄 당기기: 곧게 갈 수 있는 점은 건너뛴다
    const out = [pts[0]]; let k = 0;
    while (k < pts.length - 1) { let m = pts.length - 1; while (m > k + 1 && !this.segClear(pts[k].x, pts[k].y, pts[m].x, pts[m].y, 12.5)) m--; out.push(pts[m]); k = m; }
    return out.slice(1);
  };
  // 이동: 곧게 갈 수 있으면 곧게, 아니면 길(캐시)을 따라. 겹치면 밀어내고 전장 밖으로 못 나감
  S.arenaMove = function (u, tx, ty, stopAt = 0) {
    const F = this.field, W = G.MAP.W, H = G.MAP.H; let dx = tx - u.x, dy = ty - u.y; const d = Math.hypot(dx, dy);
    if (d <= stopAt || d < 0.01) { u.vx = 0; u.vy = 0; return; }
    let s = Math.min(u.spd, d - stopAt), wx = tx, wy = ty;
    if (!this.segClear(u.x, u.y, tx, ty, (u.r || 8) - 0.5)) {
      let P = u.pth;
      if (!P || Math.hypot(P.tx - tx, P.ty - ty) > 24 || this.tick - P.t > 40 || P.i >= P.pts.length) {
        const pts = this.astar(u.x, u.y, tx, ty); if (this.astat) this.astat.astar++;
        if (!pts) { if (this.astat) { this.astat.pathFail++; (this.astat.failAt = this.astat.failAt || []).push([Math.round(u.x), Math.round(u.y), Math.round(tx), Math.round(ty)]); } u.pth = null; P = null; } else P = u.pth = { tx, ty, pts, i: 0, t: this.tick };
      }
      if (P) { while (P.i < P.pts.length - 1 && (Math.hypot(P.pts[P.i].x - u.x, P.pts[P.i].y - u.y) < 4 || this.segClear(u.x, u.y, P.pts[P.i + 1].x, P.pts[P.i + 1].y, (u.r || 8) - 0.5))) P.i++;
        wx = P.pts[P.i].x; wy = P.pts[P.i].y; }
    } else u.pth = null;
    dx = wx - u.x; dy = wy - u.y; const dw = Math.hypot(dx, dy) || 1; if (wx !== tx || wy !== ty) s = Math.min(u.spd, Math.max(s, dw));
    s = Math.min(s, dw);
    const x0 = u.x, y0 = u.y; u.x += dx / dw * s; u.y += dy / dw * s; pushOut(u, F.move, W, H);
    u.vx = u.x - x0; u.vy = u.y - y0;
  };

  // ---------- 감싸기(넥서스 전장일 때만) ----------
  const oBase = S.baseX; S.baseX = function (t) { if (!isA(this)) return oBase.call(this, t); const x = this.field ? this.field.spawn[0] : Math.round(78 * this.fm.W / 1200); return t === 0 ? x : G.MAP.W - x; };
  const oAdd = S.addHero; S.addHero = function (t, pick, slot) { const u = oAdd.call(this, t, pick, slot); if (isA(this)) { const n = this.teams[t].spec.picks.length; u.homeY = G.MAP.CY + (slot - (n - 1) / 2) * 44; u.x = this.baseX(t); u.y = u.homeY; if (this.fm.spdMul) u.spd *= this.fm.spdMul; const hp_ = this.fm.heroPower && this.fm.heroPower[u.def.id]; if (hp_) u.perf *= hp_; /* 넥서스 전장 전용 영웅 위력(예전 형식·다시보기는 그대로) */ } return u; };
  const oMove = S.moveToward; S.moveToward = function (u, tx, ty, stopAt = 0) { if (isA(this)) return this.arenaMove(u, tx, ty, stopAt); return oMove.call(this, u, tx, ty, stopAt); };
  const oSep = S.separate; S.separate = function (u) {
    if (!isA(this)) return oSep.call(this, u);
    for (const o of this.heroes) { if (o === u || o.dead) continue; const dx = u.x - o.x, dy = u.y - o.y, d = Math.hypot(dx, dy), R = o.team === u.team ? 30 : 24;
      if (d < R) { const k = (R - d) / R * (o.team === u.team ? 1.4 : 0.9); if (d > 0.01) { u.x += dx / d * k * 1.5; u.y += dy / d * k * 1.5; } else { u.y += u.id % 2 ? 1 : -1; } } }
    pushOut(u, this.field.move, G.MAP.W, G.MAP.H);
  };
  // 직선 기본 공격(원거리)은 장애물에 막히면 쏘지 않는다(AI 가 시야가 트이는 곳으로 움직임)
  const oAtk = S.tryAttack; S.tryAttack = function (u, tgt) { if (isA(this) && u.type === 'hero' && u.range > 80 && !this.los(u, tgt)) return false; return oAtk.call(this, u, tgt); };
  // 시야: 영웅·넥서스가 보는 거리 안 + 장애물에 가리지 않음 + 수풀(같은 수풀·아주 가까움·공격 뒤 1.5초만 보임)
  const SIGHT = 430, NSIGHT = 400;
  const oVis = S.visStep; S.visStep = function () {
    if (!isA(this)) return oVis.call(this);
    for (const h of this.heroes) h.bush = h.dead ? -1 : this.inBush(h);
    if (!this.seen) this.seen = [{}, {}];
    for (let t = 0; t < 2; t++) { const v = this.vis[t]; v.clear();
      const eyes = this.heroes.filter(a => !a.dead && a.team === t), nx = this.nex && this.nex[t];
      for (const e of this.heroes) { if (e.dead || e.team === t) continue;
        const shown = this.tick < (e.revealT || 0);
        let ok = false;
        for (const a of eyes) { const d = dist(a, e); if (d > SIGHT) continue; if (e.bush >= 0 && !shown && a.bush !== e.bush && d >= 60) continue; if (this.los(a, e)) { ok = true; break; } }
        if (!ok && nx && nx.alive && dist(nx, e) <= NSIGHT && (e.bush < 0 || shown) && this.los(nx, e)) ok = true;
        if (ok) { v.add(e.id); this.seen[t][e.id] = { x: e.x, y: e.y, t: this.tick }; } } }
  };
  const oSees = S.sees; S.sees = function (t, e) { const r = oSees.call(this, t, e); if (!r || !this._losFrom || !isA(this) || e.team === t) return r; return this.los(this._losFrom, e); };
  // 직선 스킬(기절·폭발·갈고리·처형·흡수·돌진)은 시전자가 직접 볼 수 있는 적에게만. 범위·자기 주변·아군 대상 스킬은 장애물과 상관없음
  const LOSK = { stun: 1, nuke: 1, hook: 1, execute: 1, siphon: 1, dash: 1 };
  // 회복 스킬은 싸움 중에만(보이는 적이 400 안): 미니언이 없는 전장에서 싸움 사이 체력을 공짜로 다 채우지 않게
  const HEALK = { heal: 1, shield: 1 }; // 32차: 보호막도 회복과 같은 규칙(누리 2,000경기 70%)
  const oCast = S.castSkill; S.castSkill = function (h) { if (!isA(this)) return oCast.call(this, h);
    if (HEALK[h.def.skill.kind] && !this.heroes.some(e => !e.dead && e.team !== h.team && dist(e, h) < 400 && this.vis[h.team].has(e.id))) return false;
    if (HEALK[h.def.skill.kind] && this.fm.healSkill) { const p0 = h.perf; h.perf = p0 * this.fm.healSkill; try { return oCast.call(this, h); } finally { h.perf = p0; } } // 넥서스 전장 회복 스킬 위력
    if (!LOSK[h.def.skill.kind]) return oCast.call(this, h); this._losFrom = h; try { return oCast.call(this, h); } finally { this._losFrom = null; } };
  // 시간 종료: 넥서스 남은 체력 비율(2%p 이상 차이) → 처치 수 → 영웅에게 준 피해
  // 결과: 넥서스 남은 체력(%)을 팀 기록에 더함(결과 화면 '넥서스' 줄)
  const oRes = S.result; S.result = function () { const r = oRes.call(this); if (isA(this) && this.nex) r.teams.forEach((tm, i) => { tm.nex = Math.round(Math.max(0, this.nex[i].hp) / this.nex[i].maxHp * 100); }); return r; };
  const oTime = S.timeUp; S.timeUp = function () {
    if (!isA(this)) return oTime.call(this);
    const n = this.nex, pa = n[0].hp / n[0].maxHp, pb = n[1].hp / n[1].maxHp, [a, b] = this.teams; let w;
    if (Math.abs(pa - pb) >= 0.02) w = pa > pb ? 0 : 1;
    else if (a.kills !== b.kills) w = a.kills > b.kills ? 0 : 1;
    else { const dm = t => this.heroes.reduce((s, h) => s + (h.team === t ? h.st.dmg : 0), 0); w = dm(0) >= dm(1) ? 0 : 1; }
    this.end(w, '시간 종료 판정');
  };
  // 이동기·밀쳐내기가 장애물을 넘지 못하게(순간이동형만 통과): 묵영·깨비(점멸 스킬), 쌍월·풍랑(순간이동 궁극기)
  const BLINK = { shade: 1, jester: 1, twinblade: 1, gale: 1 };
  G.ARENA_BLINK = BLINK;
  const oStep = S.step; S.step = function () {
    if (!isA(this)) return oStep.call(this);
    if (this.ended) return;
    if (!this.nex) { this.nex = [0, 1].map(t => this.units.find(u => u.type === 'struct' && u.kind === 'core' && u.team === t)); this.tplan = [null, null]; this.seen = this.seen || [{}, {}];
      const RP = this.fm.rolePow || {}, HP_ = this.fm.heroPow || {}; for (const h of this.heroes) { const k = (RP[h.def.role] || 1) * (HP_[h.def.id] || 1); if (k === 1) continue; const hm = 1 + (k - 1) * 0.5; // 32차 역할 밸런스: 시즌 패치와 같은 방식(위력·스킬 대기 k, 체력 절반 폭)
        h.perf *= k; h.atk *= k; h.baseAtk *= k; h.pm = (h.pm || 1) * k; h.baseHp = Math.round(h.baseHp * hm); h.maxHp = Math.round(h.maxHp * hm); h.hp = h.maxHp; }
      this.astat = { astar: 0, pathFail: 0, stuck: 0, lanes: { N: 0, M: 0, S: 0 }, firstFight: -1, firstNexus: -1, fightT: 0, moveT: 0, fightXY: [], clip: 0, pile: 0 }; }
    if (this.tick % 10 === 0) for (let t = 0; t < 2; t++) this.teamPlan(t);
    const prev = this.heroes.map(h => [h.x, h.y, h.dead]);
    oStep.call(this);
    const F = this.field, W = G.MAP.W, H = G.MAP.H;
    this.heroes.forEach((h, i) => { const [x0, y0, d0] = prev[i]; if (h.dead || d0) return; const mv = Math.hypot(h.x - x0, h.y - y0);
      if (mv > 6 && !BLINK[h.def.id]) { const c = segHit(x0, y0, h.x, h.y, F.move, 0, 0.9); if (c) { // 막힌 지점 바로 앞에서 멈춤
          let lo = 0, hi = 1; for (let k = 0; k < 8; k++) { const m = (lo + hi) / 2; if (segHit(x0, y0, x0 + (h.x - x0) * m, y0 + (h.y - y0) * m, F.move, 0, 0.9)) hi = m; else lo = m; }
          h.x = x0 + (h.x - x0) * lo; h.y = y0 + (h.y - y0) * lo; this.astat.clip++; } }
      pushOut(h, F.move, W, H); });
    const gp = this.fm.gold || 0; if (gp && this.tick % 10 === 0) for (const h of this.heroes) this.giveGold(h, gp * (this.hasTrait(h, 'farmer') ? 1.5 : 1));
    // 측정(연출·결과에 안 씀): 첫 교전·첫 넥서스 공격·교전/이동 시간·교전 위치·끼임
    const A = this.astat;
    if (this.tick % 5 === 0) { let fight = null;
      for (const a of this.heroes) { if (a.dead || a.team) continue; for (const b of this.heroes) if (!b.dead && b.team && dist(a, b) < 260 && (this.vis[0].has(b.id) || this.vis[1].has(a.id))) { fight = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; break; } if (fight) break; }
      { const al = this.heroes.filter(h => !h.dead); if (al.some(a => al.filter(b => b !== a && dist(a, b) < 40).length >= 3)) A.pile++; if (al.length >= 5) { const mx = al.reduce((s, h) => s + h.x, 0) / al.length, my = al.reduce((s, h) => s + h.y, 0) / al.length; if (al.filter(h => Math.hypot(h.x - mx, h.y - my) < 60).length >= 5) A.mass = (A.mass || 0) + 1; } } // 겹침(4명 이상이 한 덩어리)
      if (fight) { A.fightT++; if (A.firstFight < 0) A.firstFight = this.tick; if (this.tick % 20 === 0) A.fightXY.push([Math.round(fight.x), Math.round(fight.y)]); } else A.moveT++; }
    if (A.firstNexus < 0 && this.nex.some(n => n.hp < n.maxHp - 1)) A.firstNexus = this.tick;
    if (this.tick % 30 === 0) for (const h of this.heroes) { if (h.dead) { h._p30 = null; continue; } const P = h._p30; h._p30 = [h.x, h.y, h.plan && h.plan.why];
      const busy = h.stun > 0 || (h.atkAt != null && this.tick - h.atkAt < 30) || !h.plan || h.plan.m === 'hold';
      if (P && !busy && P[2] === h.plan.why) { const goal = h.plan.t || h.plan; const gd = goal && goal.x != null ? Math.hypot(goal.x - h.x, goal.y - h.y) : 0;
        if (gd > 60 && Math.hypot(h.x - P[0], h.y - P[1]) < 6) { A.stuck++; (A.stuckAt = A.stuckAt || []).push([Math.round(h.x), Math.round(h.y), h.plan.why, this.seed, this.tick, h.def.id]); } } }
  };

  // ---------- 팀 계획 ----------
  // DEFEND(넥서스 근처 적) · SIEGE(인원·부활 시간 우세 → 적 넥서스) · HOLD(인원 열세 → 우리 쪽에서 부활 대기) · HUNT(마지막으로 본 적 자리) · PROBE(길 하나를 골라 전진)
  S.teamPlan = function (t) {
    const own = this.nex[t], en = this.nex[1 - t], dir = t ? -1 : 1, W = G.MAP.W, H = G.MAP.H, L = this.field.lanes;
    const A = this.heroes.filter(h => !h.dead && h.team === t), Ed = this.heroes.filter(h => h.dead && h.team !== t), Ealive = 3 - Ed.length;
    const V = this.heroes.filter(e => !e.dead && e.team !== t && this.vis[t].has(e.id));
    let P = this.tplan[t]; if (!P) { P = this.tplan[t] = { mode: 'PROBE', lane: null, laneT: 0, ax: own.x, ay: own.y }; }
    if (!A.length) { P.mode = 'NONE'; return; }
    const cen = { x: A.reduce((s, h) => s + h.x, 0) / A.length, y: A.reduce((s, h) => s + h.y, 0) / A.length };
    const avgHp = A.reduce((s, h) => s + h.hp / h.maxHp, 0) / A.length, adv = A.length - Ealive;
    const minResp = Ed.length ? Math.min(...Ed.map(e => e.respawnAt - this.tick)) : 0, travel = dist(cen, en) / 3.6; // 틱
    const threat = V.some(e => dist(e, own) < 430) || (own.hitT != null && this.tick - own.hitT < 20);
    let siege = avgHp > 0.35 && (Ealive === 0 || (adv >= 1 && minResp > travel * 0.5 + 40) || adv >= 2 || (this.siegeMul() >= ((this.teams[t].tactic || {}).siege >= 30 ? 1.2 : 1.6) && adv >= 0 && avgHp > 0.6 && !V.length)); // 운영 전술은 3분부터 빈틈(보이는 적 없음)에 넥서스를 먼저 친다
    if (P.mode === 'SIEGE' && adv >= 0 && avgHp > 0.25 && !(adv === 0 && V.length >= A.length)) siege = true; // 한번 밀기 시작하면 불리해질 때까지
    let mode, ax, ay, fx = en.x, fy = en.y;
    if (threat && !(siege && Ealive === 0)) { mode = 'DEFEND'; ax = own.x + dir * 90; ay = own.y; const e0 = V.filter(e => dist(e, own) < 500).sort((a, b) => dist(a, own) - dist(b, own))[0]; if (e0) { fx = e0.x; fy = e0.y; } }
    else if (siege) { mode = 'SIEGE'; ax = en.x; ay = en.y; }
    else if (adv < 0) { mode = 'HOLD'; ax = own.x + dir * 230; ay = own.y + (P.lane === 'N' ? -90 : P.lane === 'S' ? 90 : 0) * dir; }
    else {
      const ls = Object.entries(this.seen[t]).map(([id, s]) => ({ ...s, e: this.heroes.find(h => h.id == id) })).filter(s => s.e && !s.e.dead && this.tick - s.t < 80 && dist(s, en) > 330).sort((a, b) => b.t - a.t)[0];
      if (ls) { mode = 'HUNT'; ax = ls.x; ay = ls.y; fx = ls.x; fy = ls.y; }
      else {
        mode = 'PROBE';
        if (!P.lane || this.tick - P.laneT > 320 || P.mode !== 'PROBE') { const r = this.rng(); P.lane = r < 0.32 ? 'N' : r < 0.68 ? 'M' : 'S'; P.laneT = this.tick; this.astat.lanes[P.lane]++; }
        // 길 위에서 조금씩 앞으로(못 만나면 적 진영 쪽까지 찾으러 감)
        const k = clamp((this.tick - P.laneT - 40) / 220, 0, 1), xm = W / 2 - dir * 90 + dir * k * 300;
        const ly = t ? H - L[P.lane] : L[P.lane]; ax = xm; ay = ly;
      }
    }
    P.mode = mode; P.ax = ax; P.ay = ay; const fl = Math.hypot(fx - ax, fy - ay) || 1; P.fx = (fx - ax) / fl; P.fy = (fy - ay) / fl;
    if (mode === 'SIEGE' || mode === 'DEFEND') { P.fx = (fx - cen.x) / (Math.hypot(fx - cen.x, fy - cen.y) || 1); P.fy = (fy - cen.y) / (Math.hypot(fx - cen.x, fy - cen.y) || 1); }
    // 합류: 가장 뒤처진 아군과의 거리(계획 지점 기준)
    P.rear = Math.max(...A.map(h => dist(h, { x: ax, y: ay })));
  };
  // 진형 자리: 계획 지점 기준 앞쪽 = 탱커·전사, 뒤쪽 = 사수·마법사·서포터(옆으로 벌림)
  const SLOT = { TANK: [40, 0], FIGHTER: [22, 38], ASSASSIN: [0, -120], MARKSMAN: [-58, 34], MAGE: [-52, -36], SUPPORT: [-44, 0] };
  S.slotOf = function (h, P) {
    const o = SLOT[h.def.role] || [0, 0], side = h.slot % 2 ? 1 : -1, px = -P.fy, py = P.fx;
    let x = P.ax + P.fx * o[0] + px * o[1] * (o[1] ? 1 : side), y = P.ay + P.fy * o[0] + py * o[1] * (o[1] ? 1 : side);
    if (h.role.front === false && h.hp / h.maxHp < 0.45) { x -= P.fx * 50; y -= P.fy * 50; } // 체력 낮으면 뒤에서
    const c = this.freeCell(x, y); if (c >= 0 && this.field.grid[c] === 0) { const F = this.field, cx = (c % F.gw + 0.5) * F.cell, cy = (((c / F.gw) | 0) + 0.5) * F.cell; if (Math.hypot(cx - x, cy - y) > 6) { x = cx; y = cy; } }
    return { x, y };
  };
  // 암살자 매복 자리: 계획 지점 근처(옆쪽) 수풀, 없으면 옆으로 크게 돈 자리
  S.lurkSpot = function (h, P, tgt) {
    const ref = tgt || { x: P.ax + P.fx * 60, y: P.ay + P.fy * 60 }; let best = null, bs = 1e9;
    for (const b of this.field.bushes) { const d = Math.hypot(b.x - ref.x, b.y - ref.y); if (d > 300) continue; const s = d + (this.vis[1 - h.team] ? 0 : 0); if (s < bs) { bs = s; best = b; } }
    if (best) return { x: best.x, y: best.y, bush: best.i };
    return this.slotOf(h, P);
  };

  // ---------- 영웅 ----------
  const ehp = u => u.hp + (u.shield || 0);
  const dps = u => u.atk * (u.buffAtk || 1) * 10 / Math.max(3, u.as / (u.buffAs || 1));
  const oHSF = S.heroStepField; S.heroStepField = function (h) {
    if (!isA(this)) return oHSF.call(this, h);
    if (h.dead) {
      if (this.tick >= h.respawnAt) { h.dead = false; h.hp = h.maxHp; h.x = this.baseX(h.team); h.y = h.homeY; h.stun = 0; h.atkT = 0; h.plan = null; h.retreating = false; h.pth = null; h.giveUp = null; h.chase = null;
        this.events.push({ k: 'respawn', x: h.x, y: h.y, team: h.team, id: h.id }); }
      return;
    }
    if (h.atkT > 0) h.atkT--;
    if (h.skillT > 0) h.skillT--;
    if (h.shieldT > 0 && --h.shieldT === 0) h.shield = 0;
    if (h.buffAtkT > 0 && --h.buffAtkT === 0) h.buffAtk = 1;
    if (h.buffAsT > 0 && --h.buffAsT === 0) h.buffAs = 1;
    const sR = this.fm.selfRegen; if (sR) h.hp = Math.min(h.maxHp, h.hp + h.maxHp * (h.def.regen ?? sR[h.def.role] ?? sR.base) / 1000);
    if (h.stun > 0) { h.stun--; return; }
    if (this.dodge(h)) return;
    if (h.skillT <= 0) this.castSkill(h);
    if (h.dead || h.stun > 0) return;
    if (!(h.thinkT > 0) || !this.planOK(h)) { h.thinkT = 1 + Math.round((100 - h.player.mech) / 30); this.thinkA(h); } else h.thinkT--;
    this.actA(h);
    this.separate(h);
  };

  S.thinkA = function (h) {
    const team = this.teams[h.team], tac = team.tactic, p = h.player, role = h.def.role, pct = h.hp / h.maxHp;
    const P = this.tplan[h.team] || { mode: 'PROBE', ax: h.x, ay: h.y, fx: team.dir, fy: 0, rear: 0 }, own = this.nex[h.team], en = this.nex[1 - h.team];
    const gu = h.giveUp && this.tick < h.giveUp.until ? h.giveUp.id : -1;
    const foes = this.heroes.filter(e => !e.dead && e.team !== h.team && this.sees(h.team, e) && (e.id !== gu || dist(e, h) <= h.range + e.r));
    const allies = this.heroes.filter(a => !a.dead && a.team === h.team);
    const near = (L, c, r) => L.filter(u => dist(u, c) <= r);
    const pw = L => L.reduce((a, u) => a + ehp(u) * dps(u), 0);
    let R0 = (pw(near(allies, h, 320)) + 1) / (pw(near(foes, h, 320)) + 1); if (dist(h, own) < 260) R0 *= 1.5; if (dist(h, en) < 230) R0 *= 0.75; // 넥서스 곁에서 싸우면 유리
    if (!(this.tick - (h.rnT ?? -99) < 30)) { h.rn = (this.rng() - 0.5) * (100 - p.sense) / 110; h.rnT = this.tick; } // 판단력 낮을수록 어림이 흔들림(3초마다 새로)
    const R = R0 * (1 + h.rn);
    const inR = e => dist(h, e) <= h.range + (e.r || 0);
    const burst = dps(h) * 2.2 + (h.skillT < 10 && h.def.skill.dmg ? h.def.skill.dmg * h.perf : 0);
    const back = (x, y, k) => { const dx = own.x - x, dy = own.y - y, n = Math.hypot(dx, dy) || 1; return { x: x + dx / n * k, y: y + dy / n * k }; }; // (x,y)에서 우리 넥서스 쪽으로 k
    h.R = R0; if (h.rnT === this.tick) h.reckless = this.rng() < clamp((55 - p.sense) / 60, 0, 0.45); // 판단력이 낮으면 가끔 위험한 자리까지 쫓음(3초 단위로 정함)
    const lowAt = 0.3 + (tac.retreat || 0) - (h.role.front ? 0.06 : 0) + (p.traits && p.traits.includes('survivor') ? 0.05 : 0) - (p.traits && p.traits.includes('greedy') ? 0.04 : 0);
    // 1) 체력이 낮을 때: 마무리 / 못 도망가면 맞서기 / 발판 / 아군이 우세하면 버팀 / 넥서스 쪽으로 빠짐
    if (pct < lowAt) {
      const pd = this.pads && this.padFor(h, 3);
      if (foes.length) {
        const kill = foes.filter(e => dist(h, e) <= h.range + e.r + 25 && ehp(e) < burst).sort((a, b) => ehp(a) - ehp(b))[0];
        if (kill && R > 0.55) return (h.plan = { m: 'atk', t: kill, why: 'finish' });
        const chaser = foes.find(e => dist(h, e) < e.range + 45 && e.spd >= h.spd * 0.95 && e.target === h);
        if (pd && !chaser) return (h.plan = { m: 'move', x: pd.x, y: pd.y, shoot: true, why: 'pad' });
        if (chaser) { const t = near(foes, h, h.range + 40).sort((a, b) => ehp(a) - ehp(b))[0] || chaser; return (h.plan = { m: 'atk', t, why: 'allin' }); }
        if (R > 1.3) { const t = this.fieldTarget(h, foes, tac); if (t && inR(t)) return (h.plan = { m: 'atk', t, why: 'stay' }); }
        const f0 = foes.reduce((a, e) => (!a || dist(e, h) < dist(a, h) ? e : a), null);
        if (f0 && dist(f0, h) < 420) { h.retreating = true; h.retreatUntil = this.tick + 30; return (h.plan = { m: 'move', x: own.x + team.dir * 70, y: own.y, shoot: true, why: 'retreat' }); }
      }
      if (pd && pct < 0.5) return (h.plan = { m: 'move', x: pd.x, y: pd.y, why: 'pad' });
      if (this.tick < (h.retreatUntil || 0)) return (h.plan = { m: 'move', x: own.x + team.dir * 70, y: own.y, shoot: true, why: 'retreat' }); // 방금 빠지던 중이면 3초는 계속(보였다 안 보였다 하며 왔다 갔다 하지 않게)
    } else if (!foes.length && pct < 0.55 && this.pads) { const pd = this.padFor(h, 1.6); if (pd) return (h.plan = { m: 'move', x: pd.x, y: pd.y, why: 'pad' }); }
    h.retreating = false;
    // 2) 보이는 적과 싸움(가까이 있거나, 계획 지점·넥서스 근처에 온 적)
    const engR = 330 + (tac.aggro || 0), leash = P.mode === 'SIEGE' || P.mode === 'DEFEND' ? 700 : 520;
    const atEn = P.mode === 'SIEGE' && dist(h, en) < 430; // 적 넥서스 앞: 바로 붙은 적만 상대하고 넥서스를 친다
    const close = foes.filter(e => atEn ? dist(h, e) < h.range + e.r + 60 || (e.target && e.target.team === h.team && dist(e, h) < 160)
      : (dist(h, e) < engR || (dist(e, own) < 430 && dist(h, e) < 650)) && (Math.hypot(e.x - P.ax, e.y - P.ay) < leash || e.hp / e.maxHp < 0.3 || inR(e))
        && (inR(e) || h.reckless || e.hp / e.maxHp < 0.3 || this.safeAt(h.team, e.x, e.y))); // 적 넥서스 밑에 있는 적은 쫓지 않음(판단력 낮으면 가끔 쫓음)
    if (close.length) {
      const t = this.fieldTarget(h, close, tac);
      if (t) {
        if (role === 'ASSASSIN' && !h.commit) { // 암살자: 싸움이 붙거나 후열이 드러나면 뛰어든다. 아니면 수풀·옆에서 기다림
          const fight = allies.some(a => a !== h && foes.some(e => dist(a, e) <= a.range + e.r + 30));
          const bk = close.filter(e => BACK[e.def.role]), bt = bk.sort((a, b) => ehp(a) - ehp(b))[0];
          const exposed = bt && near(foes, bt, 110).filter(e => e !== bt && e.role.front).length === 0;
          if (p.sense < 45 || fight || (bt && (exposed || bt.hp / bt.maxHp < 0.5) && dist(h, bt) < 220) || dist(t, own) < 300) { h.commit = this.tick; return (h.plan = { m: 'atk', t: bt && dist(h, bt) < 300 ? bt : t, why: 'dive' }); }
          const ls = this.lurkSpot(h, P, bt || t); return (h.plan = { m: 'move', x: ls.x, y: ls.y, why: 'stalk' });
        }
        const need = 0.8; // 판단력은 기준이 아니라 어림의 정확도로(h.rn): 모두 같은 기준, 판단력 낮으면 유불리를 잘못 읽음
        if (R < need && !inR(t) && !(t.hp / t.maxHp < 0.25) && P.mode !== 'DEFEND') { const fr = allies.filter(a => a !== h).sort((a, b) => dist(a, t) - dist(b, t))[0] || h; const b = back(fr.x, fr.y, h.role.front ? 20 : 70);
          return (h.plan = { m: 'move', x: b.x, y: b.y, shoot: true, why: 'wait' }); }
        if (BACK[role] && role !== 'SUPPORT') return (h.plan = { m: 'kite', t, why: 'range' });
        if (role === 'SUPPORT') { const c = this.carryOf(h, allies); if (c && dist(c, h) > 120 && !inR(t)) { const b = back(c.x, c.y, 40); return (h.plan = { m: 'move', x: b.x, y: b.y + (h.y < c.y ? -18 : 18), shoot: true, why: 'escort' }); } return (h.plan = { m: 'kite', t, why: 'support' }); }
        return (h.plan = { m: 'atk', t, why: 'fight' });
      }
    }
    if (h.commit && this.tick - h.commit > 80) h.commit = 0;
    // 3) 팀 계획
    if ((P.mode === 'SIEGE' || (P.mode === 'PROBE' && dist(h, en) < 650)) && pct < lowAt + 0.1) { const ux = own.x - en.x, uy = own.y - en.y, n = Math.hypot(ux, uy) || 1; // 체력 낮으면 넥서스 사거리 밖 뒤에서 받쳐 줌
      return (h.plan = { m: 'move', x: en.x + ux / n * 330, y: en.y + uy / n * 330 + (h.slot - 1) * 50, shoot: true, why: 'backup' }); }
    if (P.mode === 'SIEGE' || (P.mode === 'PROBE' && dist(h, en) < 330 && pct > 0.4)) {
      // 합류: 앞선 영웅은 뒤처진 아군을 기다린다(적 넥서스 사거리 밖에서)
      const lag = allies.filter(a => a !== h).map(a => dist(a, en) - dist(h, en)).reduce((m, v) => Math.max(m, v), 0);
      if (lag > 260 && dist(h, en) < 520 && dist(h, en) > 240 && allies.length > 1) return (h.plan = { m: 'hold', why: 'regroup' });
      return (h.plan = { m: 'atk', t: en, why: P.mode === 'SIEGE' ? 'siege' : 'poke', push: true });
    }
    if (role === 'ASSASSIN' && (P.mode === 'PROBE' || P.mode === 'HUNT' || P.mode === 'HOLD')) { const ls = this.lurkSpot(h, P, null); return (h.plan = { m: 'move', x: ls.x, y: ls.y, why: 'lurk' }); }
    const sp = this.slotOf(h, P);
    if ((P.mode === 'PROBE' || P.mode === 'HUNT') && P.rear > 300 && dist(h, { x: P.ax, y: P.ay }) < P.rear - 240) return (h.plan = { m: 'hold', why: 'regroup' }); // 앞서 나간 영웅은 기다림
    return (h.plan = { m: 'move', x: sp.x, y: sp.y, why: P.mode.toLowerCase() });
  };

  S.actA = function (h) {
    const P = h.plan, team = this.teams[h.team], tac = team.tactic;
    const canHit = (t) => dist(h, t) <= h.range + (t.r || 0) && (h.range <= 80 || this.los(h, t));
    const swing = () => { const e = this.heroes.filter(e => !e.dead && e.team !== h.team && this.sees(h.team, e) && canHit(e)).sort((a, b) => a.hp - b.hp)[0]; if (e) { this.tryAttack(h, e); return true; } return false; };
    if (!P) return;
    if (P.m === 'hold') { h.target = null; swing(); return; }
    if (P.m === 'move') { h.target = null; if (P.shoot) swing(); return this.moveToward(h, P.x, P.y, 6); }
    const t = P.t; if (!t) return;
    h.target = t;
    const d = dist(h, t), reach = h.range + (t.r || 0), ok = canHit(t);
    if (ok) h.chase = null;
    else if (t.type === 'hero') { // 끝없는 추격 방지: 4초 쫓아도 거리가 안 줄면 포기(곧 잡을 적 제외)
      if (!h.chase || h.chase.id !== t.id) h.chase = { id: t.id, t0: this.tick, d0: d };
      else if (this.tick - h.chase.t0 > 40) { if (d > h.chase.d0 - 20 && t.hp / t.maxHp > 0.25) { h.giveUp = { id: t.id, until: this.tick + 50 }; h.chase = null; h.plan = null; h.thinkT = 0; return; } h.chase = { id: t.id, t0: this.tick, d0: d }; } }
    // 적 넥서스 사거리 안: 밀기·마무리가 아니면 영웅을 쫓아 들어가지 않음
    if (t.type === 'hero' && !ok && !h.reckless && !P.push && !(t.hp / t.maxHp < 0.3 && h.hp / h.maxHp > 0.4) && !(this.adv(h.team) >= this.pushAdv && h.hp / h.maxHp > 0.45)
      && !this.safeAt(h.team, h.x + (t.x - h.x) / (d || 1) * h.spd * 3, h.y + (t.y - h.y) / (d || 1) * h.spd * 3)) { swing(); h.thinkT = 0; h.plan = null; return; } // 쫓다 적 넥서스 사거리에 닿으면 멈추고 다시 판단
    if (P.m === 'kite') {
      const th = this.heroes.filter(e => !e.dead && e.team !== h.team && this.sees(h.team, e) && e.range < 100 && dist(e, h) < e.range + e.r + 40 && this.segClear(e.x, e.y, h.x, h.y, 8)).sort((a, b) => dist(a, h) - dist(b, h))[0]; // 벽 너머 근접 적은 위협 아님
      if (th && h.atkT > 1) { const sp = h.spd, k = (tac.kite ? 1 : 0.85) * (0.55 + h.player.mech * 0.005); h.spd = sp * k; const kp = this.kitePoint(h, th); this.moveToward(h, kp.x, kp.y); h.spd = sp; return; }
      if (ok) { this.tryAttack(h, t); return; }
      return this.moveToward(h, t.x, t.y, d <= reach ? 0 : reach * (h.player.sense >= 50 ? 0.92 : 0.75)); // 사거리 안인데 가려 있으면 트일 때까지 다가감
    }
    if (ok) { this.tryAttack(h, t); return; }
    const sp = h.spd; if (tac.haste && t.type === 'hero') h.spd = sp * (1 + tac.haste);
    swing() || this.moveToward(h, t.x, t.y, d <= reach ? 0 : reach * 0.85); h.spd = sp;
  };
  // 카이팅 방향: 위협에서 멀어지되 장애물·벽이 없는 쪽(우리 진영 쪽을 조금 선호)
  S.kitePoint = function (h, th) {
    const ux = h.x - th.x, uy = h.y - th.y, n = Math.hypot(ux, uy) || 1, own = this.nex[h.team];
    let best = null, bs = -1e9;
    for (const a of [0, 0.6, -0.6, 1.1, -1.1]) { const c = Math.cos(a), s = Math.sin(a), vx = (ux * c - uy * s) / n, vy = (ux * s + uy * c) / n, x = h.x + vx * 34, y = h.y + vy * 34;
      if (x < 24 || y < 24 || x > G.MAP.W - 24 || y > G.MAP.H - 24 || !this.segClear(h.x, h.y, x, y, h.r)) continue;
      const sc = -Math.abs(a) * 10 + ((own.x - h.x) * vx + (own.y - h.y) * vy) / (Math.hypot(own.x - h.x, own.y - h.y) || 1) * 6; if (sc > bs) { bs = sc; best = { x, y }; } }
    return best || { x: h.x + (own.x - h.x) / (Math.hypot(own.x - h.x, own.y - h.y) || 1) * 30, y: h.y + (own.y - h.y) / (Math.hypot(own.x - h.x, own.y - h.y) || 1) * 30 };
  };
})();
