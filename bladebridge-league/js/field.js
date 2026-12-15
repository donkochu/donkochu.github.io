// B안 넓은 전장(12-14 개발자 2차 피드백 10·11번, "B안으로 해봐"): 세로 2.4배 전장, 바위(이동 막음), 수풀(시야), 가운데 위아래 회복 발판.
// 영웅 AI 를 새로 짠다(역할별 행동·저체력 판단·스킬 조준/회피). 선수 능력치는 확률 보정이 아니라 행동 차이로 드러나게 한다:
//   피지컬 = 반응 속도(생각 주기·스킬 피하기)·카이팅·직선 스킬 회피, 판단력 = 교전 판단(이길 싸움인지)·진입 시점·표적 선택,
//   팀워크 = 같은 표적 잇기·아군 보호(받아치기)·묶인 적에게 스킬 잇기, 숙련 = 스킬 조준 정확도(범위 스킬 떨어질 자리 예측).
// 예전 형식(fm.field 없음)은 sim.js 그대로 → 예전 다시보기·해시 불변. 무작위는 모두 sim.rng(다시보기 동일)
(function () {
  const G = globalThis.G, S = G.Sim.prototype;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const BACK = { MARKSMAN: 1, MAGE: 1, SUPPORT: 1 };

  // ---------- 전장 ----------
  // 점대칭(가운데 450,210 기준)이라 양 진영 지형 조건이 같다
  G.FIELD_DEF = {
    rocks: [{ x: 255, y: 148, r: 22 }, { x: 645, y: 272, r: 22 }, { x: 405, y: 300, r: 24 }, { x: 495, y: 120, r: 24 }],
    bushes: [{ x: 330, y: 70, rx: 54, ry: 28 }, { x: 570, y: 350, rx: 54, ry: 28 }, { x: 585, y: 92, rx: 46, ry: 26 }, { x: 315, y: 328, rx: 46, ry: 26 }],
  };
  G.makeField = fm => { const d = fm.fieldDef || G.FIELD_DEF; return { rocks: d.rocks.map(r => ({ ...r })), bushes: d.bushes.map((b, i) => ({ ...b, i })) }; };
  G.FORMAT_FIELD = { rv: '3v3-field-1214', field: 1, W: 900, H: 420, CY: 210, HALF: 190, duo: 1, towerX: 360, maxMin: 8, wave: 250, respawn0: 140, respawnPerMin: 45, noWell: 1,
    selfRegen: { TANK: 0.1, FIGHTER: 0.08, ASSASSIN: 0.055, MARKSMAN: 0.045, MAGE: 0.045, SUPPORT: 0.06, base: 0.06 },
    pads: { pts: [[450, 62], [450, 358]], r: 22, area: 130, heal: 0.15, cd: 600, first: 450 }, structHp: 0.65, coreAtk: 60, mStruct: 2, pushAdv: 1, advHp: 'step',
    siegeSteps: [[4, 1.15], [5, 1.35], [6, 1.6], [7, 2]], abil: 1, structEdge: true, structAdd: 10, coreRange: 185, meleeSpd: 1.05, rangedStruct: 0.75, ai2: 1 };

  // 새 경기는 넓은 전장(?field=0 이면 예전 다리). 예전 다시보기는 기록된 rv 로 예전 형식 그대로(league.js G.fmByRv)
  if (!(typeof location !== 'undefined' && /[?&]field=0\b/.test(location.search)) && !G.FIELD_OFF) { G.FORMAT = G.FORMAT || {}; G.FORMAT[3] = G.FORMAT_FIELD; }
  const oAdd = S.addHero; S.addHero = function (t, pick, slot) { const u = oAdd.call(this, t, pick, slot); if (this.field) { const n = this.teams[t].spec.picks.length; u.homeY = G.MAP.CY + (slot - (n - 1) / 2) * 56; u.y = u.homeY; } return u; }; // 넓은 전장: 출발·전진 줄을 넓게
  S.inBush = function (u) { const F = this.field; if (!F) return -1; for (const b of F.bushes) { const dx = (u.x - b.x) / b.rx, dy = (u.y - b.y) / b.ry; if (dx * dx + dy * dy <= 1) return b.i; } return -1; };
  // 시야: 수풀 안 영웅은 같은 수풀에 들어온 적·아주 가까운 적(55)에게만 보이고, 공격·스킬 뒤 1.5초는 드러난다
  S.visStep = function () {
    for (const h of this.heroes) h.bush = h.dead ? -1 : this.inBush(h);
    for (let t = 0; t < 2; t++) { const v = this.vis[t]; v.clear();
      for (const e of this.heroes) { if (e.dead || e.team === t) continue;
        if (e.bush < 0 || this.tick < (e.revealT || 0) || this.heroes.some(a => !a.dead && a.team === t && (a.bush === e.bush || dist(a, e) < 55))) v.add(e.id); } }
  };
  S.sees = function (t, e) { return !this.field || e.team === t || e.type !== 'hero' || this.vis[t].has(e.id); };

  // 이동: 바위는 피해서 돌아가고(앞에 있으면 옆으로 꺾음), 겹치면 밖으로 민다
  S.fieldMove = function (u, mx, my) {
    const F = this.field, sp = Math.hypot(mx, my) || 1; let dx = mx / sp, dy = my / sp;
    for (const r of F.rocks) { const rx = r.x - u.x, ry = r.y - u.y, along = rx * dx + ry * dy; if (along <= 0 || along > 90) continue;
      const cr = rx * dy - ry * dx, R = r.r + (u.r || 8) + 4; if (Math.abs(cr) >= R) continue;
      const s = cr > 0 ? 1 : cr < 0 ? -1 : (u.id % 2 ? 1 : -1), k = (1 - Math.abs(cr) / R) * 1.6; // 진행 방향의 수직 중 바위 반대쪽으로 꺾음
      const ax = -dy * s, ay = dx * s; dx += ax * k; dy += ay * k; const n = Math.hypot(dx, dy) || 1; dx /= n; dy /= n; }
    let nx = u.x + dx * sp, ny = clamp(u.y + dy * sp, G.MAP.CY - G.MAP.HALF, G.MAP.CY + G.MAP.HALF);
    for (const r of F.rocks) { const R = r.r + (u.r || 8), ddx = nx - r.x, ddy = ny - r.y, d = Math.hypot(ddx, ddy); if (d < R) { const k = R / (d || 1); nx = r.x + (d ? ddx : 1) * k; ny = r.y + (d ? ddy : 0) * k; } }
    nx = clamp(nx, 8, G.MAP.W - 8);
    u.vx = nx - u.x; u.vy = ny - u.y; u.x = nx; u.y = ny;
  };

  // 범위 스킬: 숙련·피지컬만큼 상대가 움직일 자리를 예측해 조준, 0.8초(TELE 8틱) 뒤 떨어진다(조준 표시 'tele'). 그 사이 맞을 자리의 적은 반응해 피한다
  const TELE = G.__TELE || 8;
  S.fieldAoe = function (h, c, r, dmg, stun) {
    const p = h.player, m = (p.mastery && p.mastery[h.def.id]) ?? 25, acc = clamp((m + p.mech) / 200, 0.25, 1);
    const ex = (1 - acc) * r * 0.9, x = c.x + (c.vx || 0) * TELE * acc + (this.rng() - 0.5) * 2 * ex, y = clamp(c.y + (c.vy || 0) * TELE * acc + (this.rng() - 0.5) * 2 * ex, G.MAP.CY - G.MAP.HALF, G.MAP.CY + G.MAP.HALF);
    this.pend.push({ at: this.tick + TELE, t0: this.tick, x, y, r, dmg, stun, src: h, team: h.team, aim: c.id });
    this.fx.push({ kind: 'tele', x, y, r, ttl: TELE, team: h.team });
    const st = this.fstat || (this.fstat = { aoe: 0, aoeHit: 0, aoeDodge: 0, shot: 0, shotMiss: 0 }); st.aoe++;
  };
  S.pendStep = function () {
    if (!this.pend.length) return;
    const due = this.pend.filter(q => q.at <= this.tick); if (!due.length) return; this.pend = this.pend.filter(q => q.at > this.tick);
    for (const q of due) {
      const c = { x: q.x, y: q.y }; let hit = 0;
      for (const u of this.units) { if (!u.alive || u.dead || u.team === q.team || u.type === 'struct') continue;
        if (dist(u, c) <= q.r * 0.85 + (u.r || 6) * 0.5) { this.damage(q.src, u, q.dmg); if (q.stun && u.type === 'hero') u.stun = Math.max(u.stun, q.stun); if (u.type === 'hero') hit++; }
        else if (u.type === 'hero' && u.dodgeT === q.t0) { this.events.push({ k: 'dodge', x: u.x, y: u.y, team: u.team, id: u.id }); this.fstat.aoeDodge++; } }
      if (hit) this.fstat.aoeHit++;
      this.fx.push({ kind: 'ring', x: q.x, y: q.y, r: q.r, ttl: 10, team: q.team });
    }
  };
  // 직선 스킬(기절·폭발·갈고리): 멀수록, 상대 피지컬이 높을수록 빗나갈 수 있다. 가깝거나(60) 묶인 적은 맞는다
  S.skillHits = function (h, t) {
    const p = h.player, m = (p.mastery && p.mastery[h.def.id]) ?? 25, d = dist(h, t);
    const st = this.fstat || (this.fstat = { aoe: 0, aoeHit: 0, aoeDodge: 0, shot: 0, shotMiss: 0 }); st.shot++;
    if (d <= 60 || t.stun > 0) return true;
    const ph = clamp(0.8 + ((p.mech + m) / 2 - 55) * 0.004 - ((t.player ? t.player.mech : 50) - 55) * 0.006 - (d > 130 ? 0.06 : 0), 0.4, 0.98);
    if (this.rng() < ph) return true;
    st.shotMiss++;
    const ang = Math.atan2(t.y - h.y, t.x - h.x) + (this.rng() < 0.5 ? 0.35 : -0.35);
    this.fx.push({ kind: 'beam', x1: h.x, y1: h.y, x2: h.x + Math.cos(ang) * d, y2: h.y + Math.sin(ang) * d, ttl: 8, team: h.team, miss: true });
    this.events.push({ k: 'dodge', x: t.x, y: t.y, team: t.team, id: t.id });
    return false;
  };

  // ---------- 영웅 AI ----------
  const ehp = u => u.hp + (u.shield || 0);
  const dps = u => u.atk * (u.buffAtk || 1) * 10 / Math.max(3, u.as / (u.buffAs || 1));
  S.heroStepField = function (h) {
    if (h.dead) {
      if (this.tick >= h.respawnAt) { h.dead = false; h.hp = h.maxHp; h.x = this.baseX(h.team); h.y = h.homeY; h.stun = 0; h.atkT = 0; h.plan = null; h.retreating = false; }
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
    // 반응: 피지컬이 높을수록 자주 상황을 다시 본다(1~4틱). 그 사이엔 하던 일을 계속
    if (!(h.thinkT > 0) || !this.planOK(h)) { h.thinkT = 1 + Math.round((100 - h.player.mech) / 30); this.think(h); } else h.thinkT--;
    this.act(h);
    this.separate(h);
  };
  // 맞을 자리의 범위 스킬을 알아채면(피지컬 = 반응 틱) 바깥으로 뛴다
  S.dodge = function (h) {
    const react = Math.round(1 + (100 - h.player.mech) / 20);
    for (const q of this.pend) { if (q.team === h.team || this.tick - q.t0 < react) continue;
      const d = dist(h, q); if (d > q.r * 0.85 + h.r * 0.5 + 2) continue;
      let ux = (h.x - q.x) / (d || 1), uy = (h.y - q.y) / (d || 1); if (d < 1) { ux = 0; uy = h.y < G.MAP.CY ? -1 : 1; }
      h.dodgeT = q.t0; this.moveToward(h, h.x + ux * 60, h.y + uy * 60); return true; }
    return false;
  };
  S.planOK = function (h) { const P = h.plan; if (!P) return false; const t = P.t; if (t && (!t.alive || t.dead || (t.type === 'hero' && !this.sees(h.team, t)))) return false; return true; };

  // 상황 판단 → h.plan = { m: 'atk'|'move'|'hold'|'kite', t, x, y }
  S.think = function (h) {
    const team = this.teams[h.team], tac = team.tactic, p = h.player, dir = team.dir, role = h.def.role, pct = h.hp / h.maxHp;
    const foes = this.heroes.filter(e => !e.dead && e.team !== h.team && this.sees(h.team, e));
    const allies = this.heroes.filter(a => !a.dead && a.team === h.team);
    const near = (L, c, r) => L.filter(u => dist(u, c) <= r);
    // 교전 판단: 300 안의 아군 힘 / 적 힘(체력×초당 피해). 판단력이 낮으면 어림이 흔들린다
    const pw = L => L.reduce((a, u) => a + ehp(u) * dps(u), 0);
    const R0 = (pw(near(allies, h, 320)) + 1) / (pw(near(foes, h, 320)) + 1), R = R0 * (1 + (this.rng() - 0.5) * (100 - p.sense) / 110);
    const inR = e => dist(h, e) <= h.range + (e.r || 0);
    const burst = dps(h) * 2.2 + (h.skillT < 10 && h.def.skill.dmg ? h.def.skill.dmg * h.perf : 0);
    h.R = R0; h.reckless = this.rng() < clamp((55 - p.sense) / 60, 0, 0.45); // 판단력이 낮으면 가끔 위험한 자리까지 쫓아감
    const lowAt = 0.3 + (tac.retreat || 0) - (h.role.front ? 0.06 : 0) + (p.traits && p.traits.includes('survivor') ? 0.05 : 0) - (p.traits && p.traits.includes('greedy') ? 0.04 : 0);
    // 1) 체력이 낮을 때
    if (pct < lowAt && foes.length) {
      const kill = foes.filter(e => dist(h, e) <= h.range + e.r + 25 && ehp(e) < burst).sort((a, b) => ehp(a) - ehp(b))[0];
      if (kill && R > 0.55) return (h.plan = { m: 'atk', t: kill, why: 'finish' }); // 마무리할 수 있으면 끝까지
      const chaser = foes.find(e => dist(h, e) < e.range + 45 && e.spd >= h.spd * 0.95 && e.target === h);
      const pd = this.pads && this.padFor(h, 2);
      if (pd && !chaser) return (h.plan = { m: 'move', x: pd.x, y: pd.y, shoot: true, why: 'pad' });
      if (chaser) { // 못 도망가면 물러서지 않고 가장 약한 적에게 피해를 넣는다
        const t = near(foes, h, h.range + 40).sort((a, b) => ehp(a) - ehp(b))[0] || chaser; return (h.plan = { m: 'atk', t, why: 'allin' }); }
      if (R > 1.3) { const t = this.fieldTarget(h, foes, tac); if (t && inR(t)) return (h.plan = { m: 'atk', t, why: 'stay' }); const fr = this.frontOf(h, allies); return (h.plan = { m: 'move', x: fr.x - dir * 50, y: fr.y, shoot: true, why: 'back' }); }
      const f0 = foes.reduce((a, e) => (!a || dist(e, h) < dist(a, h) ? e : a), null);
      if (f0 && dist(f0, h) < 420) { h.retreating = true; const tw = this.units.find(s => s.type === 'struct' && s.alive && s.team === h.team && s.kind !== 'core') || this.units.find(s => s.type === 'struct' && s.alive && s.team === h.team);
        return (h.plan = { m: 'move', x: (tw ? tw.x : this.baseX(h.team)) - dir * 30, y: h.homeY, shoot: true, why: 'retreat' }); }
    }
    h.retreating = false;
    // 2) 보이는 적 영웅과 싸움
    const engR = 330 + (tac.aggro || 0);
    const close = foes.filter(e => dist(h, e) < engR);
    if (close.length) {
      const t = this.fieldTarget(h, close, tac);
      if (t) {
        // 암살자: 싸움이 안 붙었으면 수풀·옆길로 돌아 후열을 기다린다(판단력이 낮으면 바로 뛰어든다)
        if (role === 'ASSASSIN' && !h.commit) {
          const fight = allies.some(a => a !== h && foes.some(e => dist(a, e) <= a.range + e.r + 30));
          const back = close.filter(e => BACK[e.def.role]), bt = back.sort((a, b) => ehp(a) - ehp(b))[0];
          const exposed = bt && near(foes, bt, 110).filter(e => e !== bt && e.role.front).length === 0;
          if (p.sense < 45 || fight || (bt && (exposed || bt.hp / bt.maxHp < 0.5) && dist(h, bt) < 200)) { h.commit = this.tick; return (h.plan = { m: 'atk', t: bt || t, why: 'dive' }); }
          const fl = this.flankSpot(h, bt || t); return (h.plan = { m: 'move', x: fl.x, y: fl.y, why: 'stalk' });
        }
        // 지는 싸움에는 들어가지 않는다(판단력이 어림의 정확도). 사거리 안 적은 계속 때림
        // 판단력이 높을수록 불리한 싸움을 기다린다(문턱 0.45→0.95)
        const need = 0.45 + clamp((p.sense - 30) / 60, 0, 1) * 0.5;
        if (R < need && !inR(t) && !(t.hp / t.maxHp < 0.25)) { const fr = this.frontOf(h, allies); const hx = Math.abs(fr.x - h.x) < 30 && fr === h ? h.x - dir * 40 : fr.x - dir * (h.role.front ? 10 : 60); return (h.plan = { m: 'move', x: hx, y: fr.y, shoot: true, why: 'wait' }); }
        if (BACK[role] && role !== 'SUPPORT') return (h.plan = { m: 'kite', t, why: 'range' });
        if (role === 'SUPPORT') { const c = this.carryOf(h, allies); if (c && dist(c, h) > 120 && !inR(t)) return (h.plan = { m: 'move', x: c.x - dir * 40, y: c.y + (h.y < c.y ? -20 : 20), shoot: true, why: 'escort' }); return (h.plan = { m: 'kite', t, why: 'support' }); }
        return (h.plan = { m: 'atk', t, why: 'fight' });
      }
    }
    if (h.commit && this.tick - h.commit > 80) h.commit = 0;
    // 3) 적 영웅이 안 보이면: 공성 또는 미니언과 함께 전진(역할별 자리)
    // 밀 때: 적이 둘 이상 죽어 있으면(후반엔 하나라도) 체력이 조금 낮아도 구조물로 간다 — 이긴 싸움을 점수로 바꾸기
    const deadF = this.heroes.filter(e => e.dead && e.team !== h.team).length, window_ = deadF >= 2 || (deadF >= 1 && this.siegeMul() >= 1.35);
    if (window_ && pct > 0.25) { const tg = this.units.filter(u => u.type === 'struct' && u.alive && u.team !== h.team && this.vulnerable(u)).sort((a, b) => dist(a, h) - dist(b, h))[0]; if (tg) return (h.plan = { m: 'atk', t: tg, why: 'push', push: true }); }
    const ss = this.chooseTarget(h); // 미니언·구조물(영웅은 위에서 처리)
    if (ss && ss.type !== 'hero') { if (role === 'ASSASSIN' && this.adv(h.team) < this.pushAdv && ss.type === 'struct') { const fl = this.flankSpot(h, null); return (h.plan = { m: 'move', x: fl.x, y: fl.y, why: 'lurk' }); } return (h.plan = { m: 'atk', t: ss, why: 'farm' }); }
    if (role === 'ASSASSIN' && this.adv(h.team) < this.pushAdv) { const fl = this.flankSpot(h, null); return (h.plan = { m: 'move', x: fl.x, y: fl.y, why: 'lurk' }); }
    return (h.plan = { m: 'lane', why: 'lane' });
  };

  // 표적: 역할별 우선순위 + 거리 + 낮은 체력(판단력) + 같은 표적(팀워크)
  S.fieldTarget = function (h, list, tac) {
    const p = h.player, role = h.def.role, allies = this.heroes.filter(a => !a.dead && a.team === h.team && a !== h);
    let best = null, bs = -1e9;
    for (const e of list) {
      const d = dist(h, e), gap = Math.max(0, d - h.range - e.r);
      let s = 100 - gap * (role === 'ASSASSIN' ? 0.08 : 0.25) + (1 - e.hp / e.maxHp) * (25 + p.sense * 0.5);
      const focus = allies.filter(a => a.plan && a.plan.t === e).length; s += focus * (Math.max(0, p.team - 35) * 0.9 + (tac.focus || 0)); // 팀워크: 아군이 치는 적을 같이(낮으면 각자 따로)
      if (role === 'ASSASSIN') s += BACK[e.def.role] ? 45 : e.role.front ? -25 : 0;
      if ((role === 'FIGHTER') && tac.back && BACK[e.def.role]) s += tac.back;
      if (role === 'TANK' || role === 'SUPPORT') { // 보호: 아군 후열에 붙은 적을 먼저(팀워크만큼)
        const onCarry = allies.some(a => BACK[a.def.role] && dist(a, e) < 110); if (onCarry) s += 20 + p.team * 0.5; }
      if (!this.safeAt(h.team, e.x, e.y) && gap > 0 && !(tac.dive && e.hp / e.maxHp < 0.4)) s -= 80 * clamp((p.sense - 20) / 45, 0.15, 1); // 적 포탑 밑으로는 잘 안 쫓는다(판단력이 낮으면 쫓다가 포탑에 맞음)
      if (e === (h.plan && h.plan.t)) s += 12;
      s += (this.rng() - 0.5) * (100 - p.sense) * 0.5;
      if (s > bs) { bs = s; best = e; }
    }
    return best;
  };
  S.frontOf = function (h, allies) { const dir = this.teams[h.team].dir; return allies.filter(a => a !== h).reduce((a, u) => (!a || dir * u.x > dir * a.x ? u : a), null) || h; };
  S.carryOf = function (h, allies) { return allies.filter(a => a !== h).sort((a, b) => (BACK[b.def.role] ? 1 : 0) - (BACK[a.def.role] ? 1 : 0) || dps(b) - dps(a))[0]; };
  // 암살자 대기 자리: 표적 쪽 수풀(우리 진영에 더 가까운 것 먼저), 없으면 위·아래 옆길
  S.flankSpot = function (h, t) {
    const dir = this.teams[h.team].dir, F = this.field, cy = G.MAP.CY;
    const side = t ? (t.y < cy ? -1 : 1) : (h.homeY <= cy ? -1 : 1);
    const ref = t ? t.x : this.frontOf(h, this.heroes.filter(a => !a.dead && a.team === h.team)).x;
    let best = null, bs = 1e9;
    for (const b of F.bushes) { if ((b.y < cy ? -1 : 1) !== side) continue; const s = Math.abs(b.x - (ref - dir * 40)); if (s < bs) { bs = s; best = b; } }
    if (best && this.safeAt(h.team, best.x, best.y)) return { x: best.x, y: best.y };
    return { x: ref - dir * 60, y: cy + side * (G.MAP.HALF - 40) };
  };

  // 실행
  S.act = function (h) {
    const P = h.plan, team = this.teams[h.team], dir = team.dir, tac = team.tactic;
    const swing = () => { const e = this.heroes.filter(e => !e.dead && e.team !== h.team && this.sees(h.team, e) && dist(e, h) <= h.range + e.r).sort((a, b) => a.hp - b.hp)[0]; if (e) { this.tryAttack(h, e); return true; } return false; };
    if (!P || P.m === 'lane' || P.m === 'move') h.target = null;
    if (!P || P.m === 'lane') { swing(); return this.advance(h); }
    if (P.m === 'move') { if (P.shoot) swing(); return this.moveToward(h, P.x, P.y, 4); }
    const t = P.t; if (!t) return;
    h.target = t; // 팀워크 연계 피해(sim.damage)·포탑 판단이 보는 표적
    const d = dist(h, t), reach = h.range + (t.r || 0);
    // 적 포탑 아래: 마무리·공성 우세가 아니면 들어가지 않음
    if (t.type === 'hero' && !h.reckless && !this.safeAt(h.team, h.x, h.y) && !(t.hp / t.maxHp < 0.3 && h.hp / h.maxHp > 0.4) && !(this.adv(h.team) >= this.pushAdv && h.hp / h.maxHp > 0.45)) { swing(); return this.moveToward(h, h.x - dir * 30, h.y); }
    if (P.m === 'kite') {
      // 원거리: 가장 위협적인 근접 적과 거리를 벌리며(공격 사이에만) 사거리 끝에서 쏜다. 피지컬 = 뒷걸음 효율
      const th = this.heroes.filter(e => !e.dead && e.team !== h.team && this.sees(h.team, e) && e.range < 100 && dist(e, h) < e.range + e.r + 40).sort((a, b) => dist(a, h) - dist(b, h))[0];
      if (th && h.atkT > 1) { const sp = h.spd, k = (tac.kite ? 1 : 0.85) * (0.55 + h.player.mech * 0.005); h.spd = sp * k; const ux = h.x - th.x, uy = h.y - th.y, n = Math.hypot(ux, uy) || 1;
        this.moveToward(h, h.x + ux / n * 30 - dir * 6, h.y + uy / n * 30); h.spd = sp; return; }
      if (d <= reach) { this.tryAttack(h, t); return; }
      return this.moveToward(h, t.x, t.y, reach * (h.player.sense >= 50 ? 0.92 : 0.75)); // 판단력이 낮으면 너무 붙어 선다
    }
    if (d <= reach) { this.tryAttack(h, t); return; }
    if (t.type !== 'hero' && !P.push && !this.safeAt(h.team, t.x, t.y) && this.adv(h.team) < this.pushAdv && d > reach) { swing(); return this.advance(h); }
    const sp = h.spd; if (tac.haste && t.type === 'hero') h.spd = sp * (1 + tac.haste);
    swing() || this.moveToward(h, t.x, t.y, reach * 0.85); h.spd = sp;
  };
})();
