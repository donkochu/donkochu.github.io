// 패시브·궁극기 (12-13 리마스터, docs/ABILITIES_90.md v1)
// 경기 형식에 abil 이 켜진 경기(G.FORMAT[3].abil)에서만 동작한다. 5명 경기(예전 기록 다시보기)는 손대지 않는다.
// sim.js 를 고치지 않고 Sim.prototype 의 몇 함수만 감싼다. 무작위는 모두 sim.rng 로 (다시보기 동일)
(function () {
  const G = globalThis.G, S = G.Sim.prototype;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const T = s => Math.round(s * G.TPS); // 초 → 틱

  // ---------- 공통 규칙(설계표 1절) ----------
  const U = G.ULT_RULES = {
    perSec: 0.5, capPerSec: 1, kill: 12, assist: 6, // 12-13 측정: 설계 v1(1.0·3·0.8)은 무겸 경기당 10.8회 → 절반으로 2~4회
    tankPerPct: 0.4, meleePer100: 1.2, rangedPer100: 1.0, magePerHit: 4, supPer100: 1.5,
    teamGap: 1.5, teamGapSync: 1.0, react: 0.5,
  };

  // ---------- 영웅별 정의 ----------
  // passive: 훅 함수 모음, ult: { name, good(sim,h) 좋은 조건, any(sim,h) 쓸 수 있는 대상 있음, cast(sim,h,k) }
  const foes = (sim, h) => sim.heroes.filter(e => !e.dead && e.team !== h.team && !(e.ab && e.ab.untarget > 0) && (!sim.field || sim.sees(h.team, e))); // 넓은 전장: 수풀에 숨은 적 제외
  const allies = (sim, h) => sim.heroes.filter(a => !a.dead && a.team === h.team);
  const near = (list, c, r) => list.filter(u => dist(u, c) <= r);
  const lowest = list => list.reduce((a, b) => (!a || b.hp / b.maxHp < a.hp / a.maxHp ? b : a), null);
  const bestCircle = (sim, h, range, r) => { // 사거리 안에서 적을 가장 많이 덮는 중심(적 위치 후보)
    let best = null, bn = 0;
    for (const c of foes(sim, h)) { if (dist(c, h) > range) continue; const n = near(foes(sim, h), c, r).length; if (n > bn) { bn = n; best = c; } }
    return { c: best, n: bn };
  };
  const lineHits = (sim, h, tx, ty, len, wid) => { // h 에서 (tx,ty) 방향 직선 위 적
    const dx = tx - h.x, dy = ty - h.y, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L;
    return foes(sim, h).filter(e => { const px = e.x - h.x, py = e.y - h.y, along = px * ux + py * uy; if (along < 0 || along > len) return false; return Math.abs(px * uy - py * ux) <= wid / 2 + (e.r || 12); });
  };
  const bestLine = (sim, h, len, wid) => { let best = null, bn = 0; for (const e of foes(sim, h)) { if (dist(e, h) > len) continue; const hits = lineHits(sim, h, e.x, e.y, len, wid); if (hits.length > bn) { bn = hits.length; best = { e, hits }; } } return { best, n: bn }; };

  // 화면 표시용 능력 설명(영웅 도감·밴픽 툴팁). 수치는 아래 구현의 기본값(능력 강도·선수 실력 보정 전)
  G.ABIL_TEXT = {
    ironward: { pn: "철벽 서약", pd: "체력이 50% 아래로 떨어지면 4초 동안 받는 피해 20% 감소(30초에 한 번)", ud: "반경 160 아군이 4초 동안 받는 피해의 40%를 무겸이 대신 받고, 무겸 방어 +40" },
    boulder: { pn: "바위 피부", pd: "받는 기절 시간 30% 감소", ud: "앞쪽 직선 220의 적을 밀쳐내고 피해 120, 기절 1.5초" },
    frostwall: { pn: "서리 손길", pd: "기본 공격이 영웅을 1.5초 동안 15% 둔화", ud: "반경 140 결계 4초: 안의 적 이동·공격 속도 30% 감소, 안의 아군 보호막 150" },
    turtle: { pn: "단단한 등", pd: "사거리 100 이상인 적의 공격으로 받는 피해 15% 감소", ud: "3초 동안 움직이지 않고 받는 피해 70% 감소, 반경 130 적은 거암만 공격" },
    steelbear: { pn: "증기 압력", pd: "받은 피해가 최대 체력의 25%만큼 쌓이면 다음 공격이 반경 70에 피해 80", ud: "가장 먼 적 후열에게 돌진(사거리 300), 지나간 적 피해 140·밀쳐내기, 도착 후 2초 공격 속도 +50%" },
    redaxe: { pn: "피의 맛", pd: "처치·도움 때 최대 체력 10% 회복", ud: "4초 동안 회전: 0.5초마다 반경 80 피해 50, 이동 속도 +20%, 준 피해 20% 흡혈" },
    twinblade: { pn: "연환도", pd: "네 번째 기본 공격마다 한 번 더 벤다", ud: "사거리 300 안 체력 비율이 가장 낮은 적에게 순간이동해 6연격(총 300), 끝에 기절 0.5초" },
    lancer: { pn: "돌격 탄력", pd: "2초 이상 이동한 뒤 첫 영웅 공격 피해 +40%", ud: "직선 400 돌진, 닿은 적 모두 피해 160·밀쳐내기·기절 1초" },
    monk: { pn: "금강체", pd: "체력 30% 이하에서 받는 피해 15% 감소, 받는 회복 +20%", ud: "근처 적 1명(후열 우선)에게 5연타(총 260) 뒤 멀리 날려 보내고, 자신 보호막 200" },
    berserker: { pn: "혈광", pd: "잃은 체력 10%당 공격 속도 +4%", ud: "6초 동안 체력이 1 아래로 내려가지 않고, 준 피해 30% 흡혈" },
    shade: { pn: "그림자 걸음", pd: "처치하면 1.5초 동안 대상으로 지정되지 않음", ud: "적 1명에게 3초 낙인: 그동안 받은 피해의 35%를 끝날 때 한 번 더 준다" },
    viper: { pn: "독문 비전", pd: "기본 공격마다 독 1중첩(최대 5중첩)", ud: "반경 120 적 모두에게 독 5중첩, 3초 동안 받는 회복 50% 감소" },
    gale: { pn: "바람 타기", pd: "이동 속도 +10%, 기본 공격 10% 회피", ud: "반경 200 적 최대 3명(체력 낮은 순)을 차례로 베어 각 피해 180, 끝나면 제자리로" },
    moonshade: { pn: "달의 표적", pd: "체력 50% 이하 적에게 주는 피해 +12%", ud: "체력 30% 이하 적 1명을 즉시 처치, 아니면 피해 250. 처치하면 궁극기 게이지 50 돌려받음" },
    jester: { pn: "도깨비불 장난", pd: "순간이동 뒤 첫 공격이 영웅을 0.5초 기절", ud: "반경 130 적에게 피해 120, 1.5초 기절·혼란" },
    hawkeye: { pn: "응시", pd: "같은 대상을 연속으로 칠수록 피해 증가(최대 +25%)", ud: "사거리 450 직선 관통 비도, 맞은 적 모두 피해 280" },
    repeater: { pn: "태엽 장전", pd: "다섯 번째 공격마다 한 발 더", ud: "5초 동안 공격 속도 +40%, 영웅을 맞힌 화살이 근처 적 1명에게 튐(50% 피해)" },
    arrowrain: { pn: "바람 읽기", pd: "60 이상 이동한 뒤 첫 영웅 기본 공격 피해 +30%", ud: "반경 120 지역에 3초 화살비(초당 피해 70), 안의 적 이동 20% 둔화" },
    gunner: { pn: "포격 준비", pd: "구조물에 주는 피해 +20%", ud: "사거리 500 포탄: 반경 90 적 피해 220, 구조물에는 440" },
    hunter: { pn: "사냥 표식", pd: "기본 공격한 영웅에게 4초 표식, 아군이 그 적에게 주는 피해 +6%", ud: "반경 100 적에게 피해 90, 1.5초 속박(이동 불가)과 표식" },
    pyro: { pn: "잔불", pd: "스킬에 맞은 적이 3초 동안 화상(초당 15)", ud: "길이 300 불길: 맞은 적 모두 피해 260과 3초 화상(초당 30)" },
    storm: { pn: "정전기", pd: "스킬 뒤 다음 기본 공격이 근처 적 2명에게 튐(피해 40)", ud: "3초 동안 0.5초마다 반경 260 적에게 낙뢰 90(6번), 마지막 낙뢰는 기절 1초" },
    frostwitch: { pn: "서릿발", pd: "둔화된 적에게 주는 피해 +10%", ud: "반경 160 눈보라 4초(적 이동·공격 속도 40% 감소), 끝날 때 빙결 1.2초" },
    sandmage: { pn: "모래시계", pd: "스킬 재사용 대기 10% 감소", ud: "반경 140 적을 2초 정지(기절)시키고 5초 동안 30% 둔화" },
    soulmage: { pn: "혼 수확", pd: "근처에서 적 영웅이 쓰러지면 혼 1개(최대 5), 혼 1개당 스킬 피해 +6%", ud: "직선 300 망령 무리: 맞은 적 피해 200, 0.8초 공포(뒤로 도망)" },
    starlight: { pn: "은총", pd: "별하에게 회복받은 아군이 2초 동안 방어 +15", ud: "거리와 상관없이 살아 있는 아군 전체 회복 300, 해로운 효과 해제" },
    drummer: { pn: "전장의 박자", pd: "반경 180 아군 이동 속도 +6%", ud: "반경 200 아군 5초 공격력·공격 속도 +25%, 반경 120 적 기절 1초" },
    spirit: { pn: "생명의 씨앗", pd: "누리가 준 보호막이 끝날 때 남은 양의 50%만큼 회복", ud: "체력 비율이 가장 낮은 아군 2초 무적, 끝나면 최대 체력 30% 회복" },
    chainer: { pn: "족쇄", pd: "기본 공격이 영웅을 1초 동안 10% 둔화", ud: "반경 180 적 최대 3명을 끌어와 피해 100, 1.2초 기절" },
    blossom: { pn: "꽃향기", pd: "반경 150 아군 초당 체력 4 회복", ud: "반경 220 아군 회복 200과 5초 받는 회복 +30%, 반경 120 적 기절 1초" },
  };
  G.ABIL = {
    ironward: {
      passive: { onHurt(sim, h) { if (!h.ab.p1 && h.hp / h.maxHp < 0.5 && sim.tick >= (h.ab.p1cd || 0)) { h.ab.dr = Math.max(h.ab.dr || 0, 0.2); h.ab.drT = T(4); h.ab.p1cd = sim.tick + T(30); } } },
      ult: { name: '수호 선언', range: 160,
        good: (sim, h) => near(allies(sim, h).filter(a => a !== h && sim.tick - (a.hitT || -99) < 10), h, 160).length >= 1 && near(foes(sim, h), h, 260).length >= 2, // 3대3: 맞는 아군 1명 + 근처 적 2명
        any: (sim, h) => near(foes(sim, h), h, 260).length > 0,
        cast(sim, h, k) { h.ab.guard = { r: 160, pct: 0.4, t: T(4) }; h.ab.armorUp = Math.round(40 * k); h.ab.armorT = T(4); h.ab._ufx = { r: 160, ids: near(allies(sim, h), h, 160).map(a => a.id) }; } },
    },
    twinblade: {
      passive: { onAttack(sim, h, tgt) { h.ab.hits = (h.ab.hits || 0) + 1; if (h.ab.hits % 4 === 0 && tgt.alive && !tgt.dead) sim.damage(h, tgt, h.atk * (h.buffAtk || 1)); } },
      ult: { name: '월하쌍참', range: 300,
        good: (sim, h) => { const t = lowest(near(foes(sim, h), h, 300)); return !!t && t.hp / t.maxHp <= 0.45; },
        any: (sim, h) => near(foes(sim, h), h, 300).length > 0,
        cast(sim, h, k) { const t = lowest(near(foes(sim, h), h, 300)); if (!t) return false; h.x = t.x - sim.teams[h.team].dir * 20; h.y = t.y; for (let i = 0; i < 6; i++) sim.damage(h, t, 50 * k * h.perf); if (!t.dead) t.stun = Math.max(t.stun, T(0.5)); h.ab._ufx = { tid: t.id, x: t.x, y: t.y }; sim.fx.push({ kind: 'slash', x: t.x, y: t.y, ttl: 10, team: h.team }); } },
    },
    shade: {
      passive: { onKill(sim, h) { h.ab.untarget = T((G.AB_TUNE && G.AB_TUNE.shadeStealth) || 1.5); } }, /* 은신 시간 시험값 G.AB_TUNE.shadeStealth(초) */
      ult: { name: '암흑 낙인', range: 320,
        good: (sim, h) => { const t = lowest(near(foes(sim, h), h, 320)); return !!t && near(allies(sim, h), t, 200).length >= 2; },
        any: (sim, h) => near(foes(sim, h), h, 320).length > 0,
        cast(sim, h, k) { const t = shadeVar('pick') ? shadePick(sim, h) : lowest(near(foes(sim, h), h, 320)); if (!t) return false; t.ab.mark = { src: h, acc: 0, pct: 0.35 * k, t: T(3) }; h.ab._ufx = { tid: t.id, x: t.x, y: t.y }; } },
    },
    arrowrain: {
      // 12-14 GPT 지시: '사거리 +15'(포탑 사거리 밖 공격 원인) → '바람 읽기: 실제로 60 이상 이동한 뒤 첫 영웅 대상 기본 공격 피해 +30%'.
      // 시험 중이라 G.ABIL_VARIANT.arrowrain === 'move' 일 때만 새 규칙, 아니면 예전(사거리 +15)
      init(sim, h) { if (variant('arrowrain') !== 'move') h.range += 15; else { h.ab.wx = h.x; h.ab.wy = h.y; h.ab.wd = 0; } },
      passive: {
        onTick(sim, h) { if (variant('arrowrain') !== 'move') return; const b = h.ab; b.wd += Math.hypot(h.x - b.wx, h.y - b.wy); b.wx = h.x; b.wy = h.y; },
        onAttack(sim, h, tgt) { if (variant('arrowrain') !== 'move') return; const b = h.ab, ready = b.wd >= 60; b.wd = 0; // 기본 공격마다 이동 거리 초기화 → 제자리 미세 이동으로는 다시 충전 안 됨
          if (ready && tgt.type === 'hero' && tgt.alive && !tgt.dead) { sim.damage(h, tgt, h.atk * (h.buffAtk || 1) * 0.3); b.windHits = (b.windHits || 0) + 1; } },
      },
      ult: { name: '만천화우', range: 300,
        good: (sim, h) => bestCircle(sim, h, 300, 120).n >= 2,
        any: (sim, h) => bestCircle(sim, h, 300, 120).n >= 1,
        cast(sim, h, k) { const { c } = bestCircle(sim, h, 300, 120); if (!c) return false; h.ab._ufx = { x: c.x, y: c.y, r: 120 }; sim.ab.zones.push({ x: c.x, y: c.y, r: 120, team: h.team, src: h, t: T(3), dps: 70 * k, slow: (G.AB_TUNE && G.AB_TUNE.arrowrainSlow != null) ? G.AB_TUNE.arrowrainSlow : 0.2 }); /* 12-13 시험용 둔화 조절(G.AB_TUNE) */ } },
    },
    pyro: {
      passive: { onSkillHit(sim, h, e) { if (e.type === 'hero') addDot(e, h, 'burn', 15, T(3), 1); } },
      ult: { name: '불사조 강림', range: 300,
        good: (sim, h) => bestLine(sim, h, 300, 60).n >= 2,
        any: (sim, h) => bestLine(sim, h, 300, 60).n >= 1,
        cast(sim, h, k) { const { best } = bestLine(sim, h, 300, 60); if (!best) return false; h.ab._ufx = { x: best.e.x, y: best.e.y, pts: best.hits.map(e => [e.x, e.y]) }; for (const e of best.hits) { sim.damage(h, e, 260 * k * h.perf); if (!e.dead) addDot(e, h, 'burn', 30, T(3), 1); } sim.fx.push({ kind: 'beam', x1: h.x, y1: h.y, x2: best.e.x, y2: best.e.y, ttl: 12, team: h.team }); } },
    },
    starlight: {
      passive: { onHeal(sim, h, a) { a.ab.armorUp = Math.max(a.ab.armorUp || 0, 15); a.ab.armorT = Math.max(a.ab.armorT || 0, T(2)); } },
      ult: { name: '성좌의 축복', range: 9999,
        good: (sim, h) => { const al = allies(sim, h); return al.filter(a => a.hp / a.maxHp <= 0.5).length >= 2 || al.some(a => a.hp / a.maxHp <= 0.25); },
        any: (sim, h) => allies(sim, h).some(a => a.hp / a.maxHp < 0.6),
        cast(sim, h, k) { h.ab._ufx = { ids: allies(sim, h).map(a => a.id) }; for (const a of allies(sim, h)) { sim.heal(h, a, 300 * k); cleanse(a); sim.fx.push({ kind: 'heal', x: a.x, y: a.y, ttl: 12, team: h.team }); } } },
    },
    // ---------- 2차 구현 6명(12-13 GPT 지시 "다음 6명 병행", 역할마다 1명, 설계표 docs/ABILITIES_90.md 3절) ----------
    frostwall: {
      passive: { onAttack(sim, h, tgt) { if (tgt.type === 'hero' && tgt.ab && !tgt.dead) slowOn(tgt, 0.15, T(1.5)); } },
      ult: { name: '설원 결계', range: 100,
        good: (sim, h) => bestCircle(sim, h, 100, 140).n >= 2,
        any: (sim, h) => near(foes(sim, h), h, 220).length > 0,
        cast(sim, h, k) { const { c } = bestCircle(sim, h, 100, 140); const z = c ? { x: (h.x + c.x) / 2, y: (h.y + c.y) / 2 } : { x: h.x, y: h.y };
          sim.ab.zones.push({ x: z.x, y: z.y, r: 140, team: h.team, src: h, t: T(4), dps: 0, slow: 0.3 });
          for (const a of near(allies(sim, h), z, 140)) { a.shield = Math.max(a.shield || 0, 150 * k); a.shieldT = Math.max(a.shieldT || 0, T(4)); } } },
    },
    redaxe: {
      passive: { onKill(sim, h) { sim.heal(h, h, h.maxHp * 0.1); }, onAssist(sim, h) { sim.heal(h, h, h.maxHp * 0.1); } },
      ult: { name: '대학살', range: 80,
        good: (sim, h) => near(foes(sim, h), h, 110).length >= 2,
        any: (sim, h) => near(foes(sim, h), h, 110).length > 0,
        cast(sim, h, k) { h.ab.spin = { t: T(4), dmg: 50 * k * h.perf, r: 80, leech: 0.2 }; h.ab.spdUp = 0.2; } },
    },
    viper: {
      passive: { onAttack(sim, h, tgt) { if (tgt.type === 'hero' && tgt.ab && !tgt.dead) poison(tgt, h, 1); } },
      ult: { name: '만독귀종', range: 120,
        good: (sim, h) => near(foes(sim, h), h, 120).length >= 2 || near(foes(sim, h), h, 120).some(e => e.def.role === 'SUPPORT'),
        any: (sim, h) => near(foes(sim, h), h, 120).length > 0,
        cast(sim, h, k) { const es = near(foes(sim, h), h, 120); if (!es.length) return false;
          for (const e of es) { poison(e, h, 5, k); e.ab.healCut = 0.5; e.ab.healCutT = T(3); } sim.fx.push({ kind: 'ring', x: h.x, y: h.y, r: 120, ttl: 12, team: h.team }); } },
    },
    gunner: {
      // 포격 준비(구조물 피해 +20%)는 S.damage 감싸기에서 처리(구조물 대상이라 영웅 전용 경로를 타지 않음)
      passive: {},
      ult: { name: '연금 대포', range: 500,
        good: (sim, h) => bestCircle(sim, h, 500, 90).n >= 2 || !!weakStruct(sim, h, 500),
        any: (sim, h) => bestCircle(sim, h, 500, 90).n >= 1 || !!weakStruct(sim, h, 500),
        cast(sim, h, k) { const bc = bestCircle(sim, h, 500, 90), ws = weakStruct(sim, h, 500), c = bc.n >= 2 || !ws ? bc.c : ws; if (!c) return false;
          for (const e of near(foes(sim, h), c, 90)) sim.damage(h, e, 220 * k * h.perf);
          for (const s of sim.units) if (s.type === 'struct' && s.alive && s.team !== h.team && dist(s, c) <= 90 + (s.r || 0)) sim.damage(h, s, 440 * k * h.perf);
          sim.fx.push({ kind: 'ring', x: c.x, y: c.y, r: 90, ttl: 10, team: h.team }); } },
    },
    frostwitch: {
      passive: {}, // 서릿발(둔화된 적에게 피해 +10%)은 S.damage 감싸기에서
      ult: { name: '영원한 겨울', range: 300,
        good: (sim, h) => bestCircle(sim, h, 300, 160).n >= 2,
        any: (sim, h) => bestCircle(sim, h, 300, 160).n >= 1,
        cast(sim, h, k) { const { c } = bestCircle(sim, h, 300, 160); if (!c) return false;
          sim.ab.zones.push({ x: c.x, y: c.y, r: 160, team: h.team, src: h, t: T(4), dps: 0, slow: 0.4, endStun: T(1.2) }); } },
    },
    blossom: {
      passive: { onTick(sim, h) { if (sim.tick % G.TPS === 0) for (const a of near(allies(sim, h), h, 150)) if (a.hp < a.maxHp) sim.heal(h, a, 4); } },
      ult: { name: '만개', range: 220,
        good: (sim, h) => near(allies(sim, h), h, 220).filter(a => a.hp / a.maxHp <= 0.6).length >= 2,
        any: (sim, h) => near(allies(sim, h), h, 220).some(a => a.hp / a.maxHp < 0.7),
        cast(sim, h, k) { for (const a of near(allies(sim, h), h, 220)) { a.ab.healUp = 0.3; a.ab.healUpT = T(5); sim.heal(h, a, 200 * k); sim.fx.push({ kind: 'heal', x: a.x, y: a.y, ttl: 12, team: h.team }); }
          for (const e of near(foes(sim, h), h, 120)) e.stun = Math.max(e.stun, T(1)); } },
    },
    // ---------- 3차 구현 18명(12-14 GPT 4차 "나머지 18명 능력 구현", 설계표 docs/ABILITIES_90.md 3절) ----------
    // 탱커
    boulder: {
      passive: {}, // 바위 피부(받는 기절 30% 감소)는 tick 에서 기절 증가분을 줄임
      ult: { name: '대지 융기', range: 220,
        good: (sim, h) => bestLine(sim, h, 220, 60).n >= 2,
        any: (sim, h) => bestLine(sim, h, 220, 60).n >= 1,
        cast(sim, h, k) { const { best } = bestLine(sim, h, 220, 60); if (!best) return false;
          for (const e of best.hits) { sim.damage(h, e, 120 * k * h.perf); if (!e.dead) { push(e, e.x - h.x, e.y - h.y, 80); e.stun = Math.max(e.stun, T(1.5)); } }
          sim.fx.push({ kind: 'beam', x1: h.x, y1: h.y, x2: best.e.x, y2: best.e.y, ttl: 12, team: h.team }); } },
    },
    turtle: {
      passive: {}, // 단단한 등(사거리 100 이상 공격자에게 받는 피해 15% 감소)은 S.damage 감싸기에서
      ult: { name: '현갑 요새', range: 130,
        good: (sim, h) => near(foes(sim, h), h, 130).length >= 2 && allies(sim, h).some(a => a.hp / a.maxHp <= 0.4),
        any: (sim, h) => near(foes(sim, h), h, 130).length > 0,
        cast(sim, h, k) { h.ab.rootT = T(3); h.ab.dr = Math.max(h.ab.dr || 0, Math.min(0.85, 0.7 * k)); h.ab.drT = T(3);
          for (const e of near(foes(sim, h), h, 130)) { e.ab.taunt = h; e.ab.tauntT = T(3); }
          sim.fx.push({ kind: 'ring', x: h.x, y: h.y, r: 130, ttl: 14, team: h.team, ally: true }); } },
    },
    steelbear: {
      passive: { onHurt(sim, h) { const b = h.ab; const lost = (b.lastHp ?? h.maxHp) - h.hp; b.lastHp = h.hp; if (lost > 0) b.press = (b.press || 0) + lost; if (b.press >= h.maxHp * 0.25) { b.press = 0; b.steam = true; } },
        onAttack(sim, h, tgt) { if (!h.ab.steam) return; h.ab.steam = false; for (const e of near(foes(sim, h), tgt, 70)) sim.damage(h, e, 80 * h.perf); sim.fx.push({ kind: 'ring', x: tgt.x, y: tgt.y, r: 70, ttl: 8, team: h.team }); } },
      ult: { name: '과열 돌진', range: 300,
        good: (sim, h) => near(foes(sim, h), h, 300).some(e => BACK.includes(e.def.role)),
        any: (sim, h) => near(foes(sim, h), h, 300).length > 0,
        cast(sim, h, k) { const es = near(foes(sim, h), h, 300); if (!es.length) return false;
          const back = es.filter(e => BACK.includes(e.def.role)), t = (back.length ? back : es).reduce((a, b) => dist(b, h) > dist(a, h) ? b : a);
          const x0 = h.x, y0 = h.y, hits = lineHits(sim, h, t.x, t.y, dist(h, t), 50);
          for (const e of hits) { sim.damage(h, e, 140 * k * h.perf); if (!e.dead && e !== t) push(e, 0, e.y >= y0 ? 1 : -1, 40); }
          h.x = t.x - sim.teams[h.team].dir * 18; h.y = t.y; clampPos(h); h.ab.asUp = 0.5; h.ab.asUpT = T(2);
          sim.fx.push({ kind: 'beam', x1: x0, y1: y0, x2: h.x, y2: h.y, ttl: 10, team: h.team }); } },
    },
    // 전사
    lancer: {
      passive: { onTick(sim, h) { const b = h.ab, m = Math.hypot(h.x - (b.lx ?? h.x), h.y - (b.ly ?? h.y)); b.lx = h.x; b.ly = h.y; b.runT = m > 0.3 ? (b.runT || 0) + 1 : 0; if (b.runT >= T(2)) b.charged = true; },
        onAttack(sim, h, tgt) { if (h.ab.charged && tgt.type === 'hero' && !tgt.dead) sim.damage(h, tgt, h.atk * (h.buffAtk || 1) * 0.4); h.ab.charged = false; } },
      ult: { name: '기사단 돌격', range: 400,
        good: (sim, h) => bestLine(sim, h, 400, 50).n >= 2,
        any: (sim, h) => bestLine(sim, h, 400, 50).n >= 1,
        cast(sim, h, k) { const { best } = bestLine(sim, h, 400, 50); if (!best) return false; const x0 = h.x, y0 = h.y, ux = (best.e.x - h.x) / (dist(best.e, h) || 1), uy = (best.e.y - h.y) / (dist(best.e, h) || 1);
          for (const e of best.hits) { sim.damage(h, e, 160 * k * h.perf); if (!e.dead) { const sd = (e.x - x0) * uy - (e.y - y0) * ux >= 0 ? -1 : 1; push(e, -uy * sd || 0, ux * sd || 1, 40); e.stun = Math.max(e.stun, T(1)); } }
          const far = best.hits.reduce((a, e) => dist(e, h) > dist(a, h) ? e : a); h.x = far.x - ux * 20; h.y = far.y - uy * 20; clampPos(h);
          sim.fx.push({ kind: 'beam', x1: x0, y1: y0, x2: h.x, y2: h.y, ttl: 12, team: h.team }); } },
    },
    monk: {
      passive: {}, // 금강체(체력 30% 이하: 받는 피해 -15%, 받는 회복 +20%)는 S.damage·S.heal 감싸기에서
      ult: { name: '나한 백보권', range: 100,
        good: (sim, h) => near(foes(sim, h), h, 100).some(e => BACK.includes(e.def.role)),
        any: (sim, h) => near(foes(sim, h), h, 100).length > 0,
        cast(sim, h, k) { const es = near(foes(sim, h), h, 100); if (!es.length) return false; const t = es.find(e => BACK.includes(e.def.role)) || es[0];
          for (let i = 0; i < 5; i++) sim.damage(h, t, 52 * k * h.perf);
          if (!t.dead) push(t, -sim.teams[h.team].dir, 0, 120); // 적 진영 반대쪽 = 우리 진영 쪽으로
          h.shield = Math.max(h.shield || 0, 200 * k); h.shieldT = Math.max(h.shieldT || 0, T(4));
          sim.fx.push({ kind: 'slash', x: t.x, y: t.y, ttl: 10, team: h.team }); } },
    },
    berserker: {
      passive: {}, // 혈광(잃은 체력 10%당 공격 속도 +4%)은 tick 에서
      ult: { name: '혈마해방', range: 200,
        good: (sim, h) => h.hp / h.maxHp <= 0.3 && near(foes(sim, h), h, 200).length > 0,
        any: (sim, h) => near(foes(sim, h), h, 150).length > 0 && h.hp / h.maxHp < 0.6,
        cast(sim, h, k) { h.ab.undT = T(6); h.ab.leech = 0.3 * k; sim.fx.push({ kind: 'ring', x: h.x, y: h.y, r: 40, ttl: 14, team: h.team }); } },
    },
    // 암살자
    gale: {
      init(sim, h) { h.spd *= 1.1; },
      passive: {}, // 회피 10%는 S.damage 감싸기(기본 공격만)
      ult: { name: '천풍난무', range: 200,
        good: (sim, h) => near(foes(sim, h), h, 200).length >= 2,
        any: (sim, h) => near(foes(sim, h), h, 200).length > 0,
        cast(sim, h, k) { const es = near(foes(sim, h), h, 200).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp).slice(0, 3); if (!es.length) return false; const x0 = h.x, y0 = h.y;
          for (const e of es) { sim.damage(h, e, 180 * k * h.perf); sim.fx.push({ kind: 'slash', x: e.x, y: e.y, ttl: 8, team: h.team }); }
          h.x = x0; h.y = y0; } },
    },
    moonshade: {
      passive: {}, // 달의 표적(체력 50% 이하 적 +12%)은 S.damage 감싸기에서
      ult: { name: '만월 처형', range: 260,
        good: (sim, h) => near(foes(sim, h), h, 260).some(e => e.hp / e.maxHp <= 0.3),
        any: (sim, h) => near(foes(sim, h), h, 260).length > 0,
        cast(sim, h, k) { const t = lowest(near(foes(sim, h), h, 260)); if (!t) return false;
          if (t.hp / t.maxHp <= 0.3) execute(sim, h, t); else sim.damage(h, t, 250 * k * h.perf);
          if (t.dead) h.ab.refund = 50; sim.fx.push({ kind: 'slash', x: t.x, y: t.y, ttl: 12, team: h.team }); } },
    },
    jester: {
      passive: { onAttack(sim, h, tgt) { if (h.ab.trick && tgt.type === 'hero' && !tgt.dead) tgt.stun = Math.max(tgt.stun, T(0.5)); h.ab.trick = false; } }, // 순간이동 표시는 castSkill 감싸기
      ult: { name: '도깨비 잔치', range: 200,
        good: (sim, h) => bestCircle(sim, h, 200, 130).n >= 2,
        any: (sim, h) => bestCircle(sim, h, 200, 130).n >= 1,
        cast(sim, h, k) { const { c } = bestCircle(sim, h, 200, 130); if (!c) return false;
          for (const e of near(foes(sim, h), c, 130)) { sim.damage(h, e, 120 * k * h.perf); if (!e.dead) { e.stun = Math.max(e.stun, T(1.5)); e.ab.confT = T(1.5); } }
          sim.fx.push({ kind: 'ring', x: c.x, y: c.y, r: 130, ttl: 12, team: h.team }); } },
    },
    // 사수
    hawkeye: {
      passive: { onAttack(sim, h, tgt) { const b = h.ab; b.focus = b.fT === tgt ? Math.min(5, (b.focus || 0) + 1) : 0; b.fT = tgt; } }, // 피해 +5%×중첩은 S.damage 감싸기
      ult: { name: '천라비도', range: 450,
        good: (sim, h) => bestLine(sim, h, 450, 40).n >= 2 || near(foes(sim, h), h, 450).some(e => e.hp / e.maxHp <= 0.3),
        any: (sim, h) => bestLine(sim, h, 450, 40).n >= 1,
        cast(sim, h, k) { let { best } = bestLine(sim, h, 450, 40); const lowT = near(foes(sim, h), h, 450).find(e => e.hp / e.maxHp <= 0.3);
          if ((!best || best.hits.length < 2) && lowT) best = { e: lowT, hits: lineHits(sim, h, lowT.x, lowT.y, 450, 40) }; if (!best) return false;
          for (const e of best.hits) sim.damage(h, e, 280 * k * h.perf); sim.fx.push({ kind: 'beam', x1: h.x, y1: h.y, x2: best.e.x, y2: best.e.y, ttl: 10, team: h.team }); } },
    },
    repeater: {
      passive: { onAttack(sim, h, tgt) { h.ab.shots = (h.ab.shots || 0) + 1; if (h.ab.shots % 5 === 0 && tgt.alive && !tgt.dead) sim.damage(h, tgt, h.atk * (h.buffAtk || 1));
        if (h.ab.frenzyT > 0 && tgt.type === 'hero') bounce(sim, h, tgt, 1, h.atk * (h.buffAtk || 1) * 0.5, 120); } },
      ult: { name: '태엽 폭주', range: 200,
        good: (sim, h) => near(foes(sim, h), h, h.range + 20).length >= 2,
        any: (sim, h) => near(foes(sim, h), h, h.range + 20).length > 0,
        cast(sim, h, k) { h.ab.frenzyT = T(5); h.ab.asUp = 0.4 * k; h.ab.asUpT = T(5); } },
    },
    hunter: {
      passive: { onAttack(sim, h, tgt) { if (tgt.type === 'hero' && !tgt.dead) { tgt.ab.hmark = h.team; tgt.ab.hmarkT = T(4); } } }, // 표식 대상에게 아군 피해 +6%는 S.damage 감싸기
      ult: { name: '맹수 덫', range: 300,
        good: (sim, h) => bestCircle(sim, h, 300, 100).n >= 2,
        any: (sim, h) => bestCircle(sim, h, 300, 100).n >= 1,
        cast(sim, h, k) { const { c } = bestCircle(sim, h, 300, 100); if (!c) return false;
          for (const e of near(foes(sim, h), c, 100)) { sim.damage(h, e, 90 * k * h.perf); if (!e.dead) { e.ab.rootT = Math.max(e.ab.rootT || 0, T(1.5)); e.ab.hmark = h.team; e.ab.hmarkT = T(4); } }
          sim.fx.push({ kind: 'ring', x: c.x, y: c.y, r: 100, ttl: 12, team: h.team }); } },
    },
    // 마법사
    storm: {
      passive: { onAttack(sim, h, tgt) { if (h.ab.static && tgt.type === 'hero') { bounce(sim, h, tgt, 2, 40 * h.perf, 120); } h.ab.static = false; } }, // 스킬 뒤 표시는 castSkill 감싸기
      ult: { name: '뇌신 강림', range: 260,
        good: (sim, h) => near(foes(sim, h), h, 260).length >= 2,
        any: (sim, h) => near(foes(sim, h), h, 260).length > 0,
        cast(sim, h, k) { h.ab.bolt = { t: T(3), n: 6, dmg: 90 * k * h.perf }; } },
    },
    sandmage: {
      passive: {}, // 모래시계(스킬 재사용 대기 -10%)는 castSkill 감싸기
      ult: { name: '시간의 모래', range: 300,
        good: (sim, h) => { const { c, n } = bestCircle(sim, h, 300, 140); return n >= 2 && !!c && near(allies(sim, h), c, 180).length >= 1; },
        any: (sim, h) => bestCircle(sim, h, 300, 140).n >= 1,
        cast(sim, h, k) { const { c } = bestCircle(sim, h, 300, 140); if (!c) return false;
          for (const e of near(foes(sim, h), c, 140)) { e.stun = Math.max(e.stun, T(2)); slowOn(e, 0.3, T(5)); }
          sim.fx.push({ kind: 'ring', x: c.x, y: c.y, r: 140, ttl: 14, team: h.team }); } },
    },
    soulmage: {
      passive: {}, // 혼 수확은 S.kill 감싸기, 스킬 피해 +6%/혼은 S.damage 감싸기
      ult: { name: '망령 행진', range: 300,
        good: (sim, h) => bestLine(sim, h, 300, 60).n >= 2,
        any: (sim, h) => bestLine(sim, h, 300, 60).n >= 1,
        cast(sim, h, k) { const { best } = bestLine(sim, h, 300, 60); if (!best) return false;
          for (const e of best.hits) { sim.damage(h, e, 200 * k * h.perf); if (!e.dead) { e.stun = Math.max(e.stun, T(0.8)); e.ab.fearT = T(0.8); e.ab.fearDir = -sim.teams[e.team].dir; } }
          sim.fx.push({ kind: 'beam', x1: h.x, y1: h.y, x2: best.e.x, y2: best.e.y, ttl: 12, team: h.team }); } },
    },
    // 지원
    drummer: {
      passive: {}, // 전장의 박자(반경 180 아군 이동 +6%)는 tick 에서
      ult: { name: '천지진동', range: 200,
        good: (sim, h) => near(allies(sim, h), h, 200).filter(a => near(foes(sim, h), a, 200).length > 0).length >= 2,
        any: (sim, h) => near(foes(sim, h), h, 260).length > 0,
        cast(sim, h, k) { for (const a of near(allies(sim, h), h, 200)) { a.ab.powUp = 0.25 * k; a.ab.powT = T(5); }
          for (const e of near(foes(sim, h), h, 120)) e.stun = Math.max(e.stun, T(1));
          sim.fx.push({ kind: 'ring', x: h.x, y: h.y, r: 200, ttl: 14, team: h.team, ally: true }); } },
    },
    spirit: {
      passive: {}, // 생명의 씨앗(누리 보호막이 끝날 때 남은 양 50% 회복)은 castSkill 감싸기 + tick
      ult: { name: '세계수의 품', range: 400,
        good: (sim, h) => near(allies(sim, h), h, 400).some(a => a.hp / a.maxHp <= 0.25 && sim.tick - (a.hitT || -99) < 10),
        any: (sim, h) => near(allies(sim, h), h, 400).some(a => a.hp / a.maxHp < 0.5),
        cast(sim, h, k) { const t = lowest(near(allies(sim, h), h, 400)); if (!t) return false; t.ab.invT = T(2); t.ab.invHeal = { src: h, amt: t.maxHp * 0.3 * k };
          sim.fx.push({ kind: 'heal', x: t.x, y: t.y, ttl: 16, team: h.team }); } },
    },
    chainer: {
      passive: { onAttack(sim, h, tgt) { if (tgt.type === 'hero' && tgt.ab && !tgt.dead) slowOn(tgt, 0.1, T(1)); } },
      ult: { name: '연옥 사슬', range: 180,
        good: (sim, h) => near(foes(sim, h), h, 180).length >= 2 && near(allies(sim, h), h, 200).some(a => a !== h && ['MARKSMAN', 'MAGE', 'ASSASSIN', 'FIGHTER'].includes(a.def.role)),
        any: (sim, h) => near(foes(sim, h), h, 180).length > 0,
        cast(sim, h, k) { const es = near(foes(sim, h), h, 180).sort((a, b) => dist(a, h) - dist(b, h)).slice(0, 3); if (!es.length) return false;
          for (const e of es) { const d = dist(e, h); if (d > 40) push(e, h.x - e.x, h.y - e.y, d - 40); sim.damage(h, e, 100 * k * h.perf); if (!e.dead) e.stun = Math.max(e.stun, T(1.2)); }
          sim.fx.push({ kind: 'ring', x: h.x, y: h.y, r: 180, ttl: 12, team: h.team }); } },
    },
  };

  function addDot(e, src, kind, dps, t, stack) { e.ab.dots = e.ab.dots || []; const d = e.ab.dots.find(o => o.kind === kind && o.src === src); if (d) { d.t = Math.max(d.t, t); d.dps = Math.max(d.dps, dps); } else e.ab.dots.push({ kind, src, dps, t }); }
  function cleanse(a) { a.stun = 0; a.ab.dots = []; a.ab.slowT = 0; a.ab.mark = null; a.ab.healCut = 0; }
  function slowOn(e, v, t) { e.ab.slow = Math.max(e.ab.slowT > 0 ? e.ab.slow : 0, v); e.ab.slowT = Math.max(e.ab.slowT || 0, t); }
  function poison(e, src, n, k = 1) { e.ab.dots = e.ab.dots || []; let d = e.ab.dots.find(o => o.kind === 'poison' && o.src === src);
    if (!d) e.ab.dots.push(d = { kind: 'poison', src, dps: 0, t: 0, stacks: 0 }); d.stacks = Math.min(5, d.stacks + n); d.dps = 8 * d.stacks * k; d.t = T(3); }
  const BACK = ['MARKSMAN', 'MAGE', 'SUPPORT'];
  function clampPos(u) { const M = G.MAP; u.x = Math.max(20, Math.min(M.W - 20, u.x)); u.y = Math.max(M.CY - M.HALF, Math.min(M.CY + M.HALF, u.y)); }
  let SIM = null; // push 가 구조물 위치를 알도록 tick·궁극기 직전에 기록
  function push(e, dx, dy, d) { const L = Math.hypot(dx, dy) || 1, x0 = e.x; e.x += dx / L * d; e.y += dy / L * d; clampPos(e); // 밀쳐내기·끌어오기: 다리 폭 안으로 자름
    if (SIM) for (const s of SIM.units) if (s.type === 'struct' && s.alive && (x0 - s.x) * (e.x - s.x) < 0) e.x = s.x + Math.sign(x0 - s.x || 1) * (s.r + (e.r || 12)); } // 살아 있는 구조물은 넘어가지 못함
  function execute(sim, h, t) { sim.damage(h, t, (t.hp + (t.shield || 0)) * (100 + t.armor) / 100 / (G.TUNE.heroDmg || 1) * 1.5); } // 처형: 남은 체력+보호막을 넘기는 피해(과잉 피해 최대 약 50%)
  function bounce(sim, h, tgt, n, amt, r) { const es = near(foes(sim, h), tgt, r).filter(e => e !== tgt).sort((a, b) => dist(a, tgt) - dist(b, tgt)).slice(0, n); for (const e of es) sim.damage(h, e, amt); }
  function weakStruct(sim, h, range) { return sim.units.find(s => s.type === 'struct' && s.alive && s.team !== h.team && s.hp / s.maxHp <= 0.3 && sim.vulnerable(s) && dist(s, h) <= range) || null; }

  // ---------- 초기화 ----------
  function init(sim) {
    sim.ab = { zones: [], lock: [0, 0] };
    for (const h of sim.heroes) {
      h.ab = { ult: 0, armor0: h.armor, spd0: h.spd, as0: h.as };
      const d = G.ABIL[h.def.id]; if (d && d.init && MODE().passive) d.init(sim, h);
      h.ab.armor0 = h.armor; h.ab.spd0 = h.spd; h.ab.as0 = h.as;
      const m = (h.player.mastery && h.player.mastery[h.def.id]) ?? 25; h.ab.mk = 1 + m * 0.002; // 숙련 → 게이지 배율
    }
  }
  // 시험용: G.ABIL_MODE = { passive, ult } 로 한쪽만 끌 수 있음(기본 둘 다 켬)
  const MODE = () => G.ABIL_MODE || { passive: true, ult: true };
  // 능력 변형: 채택안이 기본(12-14 GPT: 우전 '바람 읽기', 묵영 진입 피해 감소+낙인 대상 개선). 시험 도구는 G.ABIL_VARIANT 로 덮어씀('' = 설계표 v1)
  const VAR_DEFAULT = { arrowrain: 'move', shade: 'dr+pick' };
  const variant = id => { const v = G.ABIL_VARIANT || {}; return id in v ? v[id] : VAR_DEFAULT[id]; };
  // 묵영 시험 변형(12-13 GPT 지시, G.ABIL_VARIANT.shade = 'dr' | 'pick' | 'dr+pick'): dr = 순간이동 직후 1초 받는 피해 25% 감소,
  // pick = 낙인 대상을 '3초 안에 처치 가능성 + 후열 우선'으로 고름(탱커도 처치 가능하면 고를 수 있음)
  function shadeVar(k) { const v = variant('shade'); return !!v && v.split('+').includes(k); }
  function shadePick(sim, h) {
    const list = near(foes(sim, h), h, 320); if (!list.length) return null;
    let best = null, bs = -1e9;
    for (const t of list) {
      // 3초 동안 주변(250) 아군이 넣을 기본 공격 피해 추정: atk × 초당 공격 횟수(TPS/as) × 3, 낙인 추가 피해 35% 포함
      const dmg = near(allies(sim, h), t, 250).reduce((a, x) => a + x.atk * (x.buffAtk || 1) * (G.TPS / Math.max(3, x.as)) * 3, 0) * 1.35;
      const kill = Math.min(1, dmg / Math.max(1, t.hp)), back = ['MARKSMAN', 'MAGE', 'SUPPORT'].includes(t.def.role) ? 1 : 0;
      const sc = kill * 2 + back * 0.6 + (1 - t.hp / t.maxHp) * 0.5;
      if (sc > bs) { bs = sc; best = t; }
    }
    return best;
  }
  const def = h => G.ABIL[h.def.id];
  const pas = h => MODE().passive ? def(h)?.passive : null;
  const charge = (sim, h, v) => { if (!h.ab || h.dead) return; h.ab.gain = (h.ab.gain || 0) + v; };

  // ---------- 매 틱 ----------
  function tick(sim) {
    const A = sim.ab; SIM = sim;
    // 지속 영역
    for (const z of A.zones) {
      z.t--;
      if (sim.tick % 5 === 0) for (const e of sim.heroes) if (!e.dead && e.team !== z.team && dist(e, z) <= z.r) { sim.damage(z.src, e, z.dps / 2); if (z.slow) { e.ab.slow = Math.max(e.ab.slowT > 0 ? e.ab.slow : 0, z.slow); e.ab.slowT = Math.max(e.ab.slowT || 0, 6); } }
      if (sim.tick % 3 === 0) sim.fx.push({ kind: 'ring', x: z.x, y: z.y, r: z.r, ttl: 4, team: z.team });
    }
    for (const z of A.zones) if (z.t <= 0 && z.endStun) for (const e of sim.heroes) if (!e.dead && e.team !== z.team && dist(e, z) <= z.r) e.stun = Math.max(e.stun, z.endStun);
    A.zones = A.zones.filter(z => z.t > 0);
    const drums = MODE().passive ? sim.heroes.filter(d => !d.dead && d.def.id === 'drummer') : [];
    for (const h of sim.heroes) {
      const b = h.ab; if (!b) continue;
      if (h.dead) { b.dots = []; b.mark = null; b.guard = null; b.slowT = 0; b.untarget = 0; b.spin = null; b.spdUp = 0; b.healCut = 0; b.healUp = 0; b.rootT = 0; b.taunt = null; b.tauntT = 0; b.undT = 0; b.invT = 0; b.invHeal = null; b.confT = 0; b.fearT = 0; b.bolt = null; b.frenzyT = 0; b.asUpT = 0; b.powT = 0; b.hmarkT = 0; b.seed = null; b.lastHp = h.maxHp; continue; }
      // 지속 피해(초당 → 0.5초마다)
      if (b.dots && b.dots.length) { for (const d of b.dots) { d.t--; if (sim.tick % 5 === 0) sim.damage(d.src, h, d.dps / 2); } b.dots = b.dots.filter(d => d.t > 0); if (h.dead) continue; }
      // 낙인: 끝날 때 쌓인 피해의 비율만큼
      if (b.mark && --b.mark.t <= 0) { const m = b.mark; b.mark = null; if (m.acc > 0) sim.damage(m.src, h, m.acc * m.pct); if (h.dead) continue; }
      { const ps = pas(h); if (ps && ps.onTick) ps.onTick(sim, h); }
      if (b.untarget > 0) b.untarget--;
      if (b.healCutT > 0 && --b.healCutT === 0) b.healCut = 0;
      if (b.healUpT > 0 && --b.healUpT === 0) b.healUp = 0;
      if (b.spin) { // 홍도 대학살: 0.5초마다 주변 피해, 준 피해 일부 흡혈
        if (sim.tick % 5 === 0) { let got = 0; for (const e of near(foes(sim, h), h, b.spin.r)) { const hp0 = e.hp; sim.damage(h, e, b.spin.dmg); got += Math.max(0, hp0 - Math.max(0, e.hp)); } if (got > 0 && !h.dead) sim.heal(h, h, got * b.spin.leech); }
        if (--b.spin.t <= 0) { b.spin = null; b.spdUp = 0; } if (h.dead) continue; }
      // 3차 효과 타이머(12-14)
      if (h.def.id === 'boulder' && pas(h)) { const inc = h.stun - (b.lastStun || 0); if (inc > 1) h.stun -= Math.round(inc * 0.3); b.lastStun = h.stun; } // 바위 피부
      if (b.tauntT > 0 && --b.tauntT === 0) b.taunt = null;
      if (b.asUpT > 0 && --b.asUpT === 0) b.asUp = 0;
      if (b.powT > 0 && --b.powT === 0) b.powUp = 0;
      if (b.frenzyT > 0) b.frenzyT--;
      if (b.undT > 0) b.undT--;
      if (b.hmarkT > 0 && --b.hmarkT === 0) b.hmark = null;
      if (b.invT > 0 && --b.invT === 0 && b.invHeal) { const v = b.invHeal; b.invHeal = null; sim.heal(v.src, h, v.amt); }
      if (b.confT > 0) { b.confT--; h.x += (sim.rng() - 0.5) * 2 * b.spd0; h.y += (sim.rng() - 0.5) * 2 * b.spd0; clampPos(h); } // 혼란: 무작위 걸음(기절로 공격 못 함)
      if (b.fearT > 0) { b.fearT--; h.x += b.fearDir * b.spd0 * 0.8; clampPos(h); } // 공포: 자기 진영 쪽으로 도망
      if (b.seed && (h.shield <= 0 || h.shieldT <= 1)) { if (h.shield > 0 && !b.seed.dead) sim.heal(b.seed, h, h.shield * 0.5); b.seed = null; } // 생명의 씨앗
      if (b.bolt) { if (sim.tick % 5 === 0 && b.bolt.n > 0) { const es = near(foes(sim, h), h, 260); if (es.length) { const e = es[Math.floor(sim.rng() * es.length)]; b.bolt.n--; sim.damage(h, e, b.bolt.dmg); if (b.bolt.n === 0 && !e.dead) e.stun = Math.max(e.stun, T(1)); sim.fx.push({ kind: 'ring', x: e.x, y: e.y, r: 30, ttl: 6, team: h.team }); } }
        if (--b.bolt.t <= 0 || b.bolt.n <= 0) b.bolt = null; if (h.dead) continue; }
      if (b.drT > 0 && --b.drT === 0) b.dr = 0;
      if (b.guard && --b.guard.t <= 0) b.guard = null;
      if (b.armorT > 0 && --b.armorT === 0) b.armorUp = 0;
      h.armor = b.armor0 + (b.armorUp || 0);
      if (b.slowT > 0) b.slowT--;
      let mv = (b.slowT > 0 ? 1 - b.slow : 1) * (1 + (b.spdUp || 0)) * (drums.some(d => d.team === h.team && dist(d, h) <= 180) ? 1.06 : 1);
      if (b.rootT > 0) { b.rootT--; mv = 0; } // 속박·현갑 요새: 이동만 막음
      let asM = (b.slowT > 0 ? 1 - b.slow * 0.5 : 1) * (1 + (b.asUpT > 0 ? b.asUp : 0)) * (1 + (b.powT > 0 ? b.powUp : 0));
      if (h.def.id === 'berserker' && pas(h)) asM *= 1 + 0.04 * Math.floor((1 - h.hp / h.maxHp) * 10); // 혈광
      h.spd = b.spd0 * mv; h.as = b.as0 / asM;
      // 게이지: 시간 + 기여(초당 상한)
      if (sim.tick % G.TPS === 0) { const add = U.perSec * b.mk + Math.min(U.capPerSec, b.gain || 0) * b.mk; b.ult = Math.min(100, b.ult + add); b.gain = 0; }
    }
  }

  // ---------- 궁극기 사용 판단(판단력·팀 간격) ----------
  function tryUlt(sim, h) {
    const d = def(h); if (!d || !d.ult || !MODE().ult || h.ab.ult < 100 || h.stun > 0) return false;
    const team = h.team, p = h.player, now = sim.tick;
    if (now < sim.ab.lock[team]) return false;
    const sense = p.sense ?? 50, wait = sim.fm && sim.fm.arena ? (sense >= 65 ? T(1) : sense >= 40 ? T(0.5) : 0) : sense >= 65 ? T(4) : sense >= 40 ? T(2) : 0;
    const good = d.ult.good(sim, h), any = d.ult.any(sim, h);
    if (!any) { h.ab.wait = 0; return false; }
    if (!good) { h.ab.wait = (h.ab.wait || 0) + 1; if (h.ab.wait < wait) return false; }
    const m = (p.mastery && p.mastery[h.def.id]) ?? 25, k = 0.85 + m * 0.003; SIM = sim;
    if (d.ult.cast(sim, h, k) === false) return false;
    h.ab.ult = h.ab.refund || 0; h.ab.refund = 0; h.ab.wait = 0; h.ab.uses = (h.ab.uses || 0) + 1; if (good) h.ab.goodUses = (h.ab.goodUses || 0) + 1;
    const sync = (p.team ?? 50) >= 70; sim.ab.lock[team] = now + T(sync ? U.teamGapSync : U.teamGap);
    sim.ab.lock[1 - team] = Math.max(sim.ab.lock[1 - team], now + T(U.react));
    sim.events.push({ k: 'ult', x: h.x, y: h.y, team, hero: h.def.id, name: d.ult.name, pname: p.name, id: h.id, tick: now, fx: h.ab._ufx || null }); h.ab._ufx = null; // fx = 화면 연출용 위치(시뮬 결과에 쓰지 않음)
    sim.feed.push({ t: now, team, text: `${p.name}(${h.def.name}) 궁극기 ${d.ult.name}`, big: true });
    sim.fx.push({ kind: 'skill', x: h.x, y: h.y, ttl: 16, team, name: d.ult.name, ult: true });
    return true;
  }

  // ---------- 감싸기 ----------
  const on = sim => { if (sim.ab === undefined) { sim.ab = null; if (sim.fm && sim.fm.abil) init(sim); } return sim.ab; };
  const oStep = S.step; S.step = function () { if (on(this) && !this.ended) tick(this); return oStep.call(this); };
  const oHero = S.heroStep; S.heroStep = function (h) { if (this.ab && h.ab && !h.dead && tryUlt(this, h)) return; return oHero.call(this, h); };
  const oDamage = S.damage; S.damage = function (src, dst, amount) {
    if (this.ab && src && src.ab && MODE().passive) { // 패시브 피해 배율: 천둥 포격 준비(구조물 +20%), 빙희 서릿발(둔화된 적 +10%)
      if (src.def.id === 'gunner' && dst.type === 'struct') amount *= 1.2;
      else if (src.def.id === 'frostwitch' && dst.ab && dst.ab.slowT > 0) amount *= 1.1;
      else if (src.def.id === 'moonshade' && dst.type === 'hero' && dst.hp / dst.maxHp <= 0.5) amount *= 1.12;
      else if (src.def.id === 'hawkeye' && this._atk === src && src.ab.fT === dst) amount *= 1 + 0.05 * (src.ab.focus || 0);
      else if (src.def.id === 'soulmage' && this._sk === src) amount *= 1 + 0.06 * (src.ab.souls || 0);
      else if (src.def.id === 'shade' && this._sk === src) amount *= (G.AB_TUNE && G.AB_TUNE.shadeSkill) || 1.15; // 12-14 GPT 5차: 묵영 일반 스킬 피해 +15% 잠정
      if (dst.ab && dst.ab.hmarkT > 0 && dst.ab.hmark === src.team && src.type === 'hero') amount *= 1.06; }
    if (this.ab && src && src.ab && src.ab.powT > 0 && this._atk === src) amount *= 1 + src.ab.powUp; // 천지진동 공격력
    if (!this.ab || !dst.ab || dst.type !== 'hero' || dst.dead) return oDamage.call(this, src, dst, amount);
    const b = dst.ab;
    if (b.invT > 0) return; // 세계수의 품: 무적
    if (MODE().passive && src && src.team !== dst.team) {
      if (dst.def.id === 'gale' && this._atk === src && this.rng() < 0.1) return; // 바람 타기 회피(기본 공격)
      if (dst.def.id === 'turtle' && src.type === 'hero' && src.range >= 100) amount *= 0.85; // 단단한 등
      if (dst.def.id === 'monk' && dst.hp / dst.maxHp <= 0.3) amount *= 0.85; } // 금강체
    // 수호 선언: 반경 안 아군이 받는 피해 일부를 무겸이 대신
    if (src && src.team !== dst.team) for (const g of this.heroes) if (g !== dst && !g.dead && g.team === dst.team && g.ab && g.ab.guard && dist(g, dst) <= g.ab.guard.r) { const part = amount * g.ab.guard.pct; amount -= part; oDamage.call(this, src, g, part); break; }
    if (b.dr) amount *= 1 - b.dr;
    const hp0 = dst.hp; oDamage.call(this, src, dst, amount); const done = Math.max(0, hp0 - Math.max(0, dst.hp));
    if (b.mark && src && src.team !== dst.team) b.mark.acc += done;
    if (src && src.ab && src.ab.undT > 0 && src.ab.leech && done > 0 && !src.dead) oHeal.call(this, src, src, done * src.ab.leech); // 혈마해방 흡혈
    if (!dst.dead) { const ps = pas(dst); if (ps && ps.onHurt) ps.onHurt(this, dst); }
    // 게이지 기여
    if (dst.role === G.ROLES.TANK) charge(this, dst, done / dst.maxHp * 100 * U.tankPerPct);
    if (src && src.type === 'hero' && src.ab && src.team !== dst.team) {
      const r = src.def.role; if (r === 'FIGHTER' || r === 'ASSASSIN') charge(this, src, done / 100 * U.meleePer100); else if (r === 'MARKSMAN') charge(this, src, done / 100 * U.rangedPer100);
      if (this._sk === src) { const ps = pas(src); if (ps && ps.onSkillHit) ps.onSkillHit(this, src, dst); if (r === 'MAGE') { this._skHit = this._skHit || new Set(); if (!this._skHit.has(dst.id)) { this._skHit.add(dst.id); charge(this, src, U.magePerHit); } } }
    }
  };
  const oHeal = S.heal; S.heal = function (src, dst, amount) {
    if (!this.ab || !dst.ab) return oHeal.call(this, src, dst, amount);
    if (dst.ab.healCut) amount *= 1 - dst.ab.healCut; if (dst.ab.healUp) amount *= 1 + dst.ab.healUp; if (dst.def.id === 'monk' && MODE().passive && dst.hp / dst.maxHp <= 0.3) amount *= 1.2;
    const hp0 = dst.hp; oHeal.call(this, src, dst, amount); const done = dst.hp - hp0;
    if (src && src.ab && src.def.role === 'SUPPORT') charge(this, src, done / 100 * U.supPer100);
    if (src && src.ab && done > 0) { const ps = pas(src); if (ps && ps.onHeal) ps.onHeal(this, src, dst); }
  };
  const oSkill = S.castSkill; S.castSkill = function (h) { if (!this.ab) return oSkill.call(this, h); this._sk = h; this._skHit = null; const x0 = h.x, y0 = h.y;
    const sh0 = h.def.id === 'spirit' ? this.heroes.map(a => a.shield || 0) : null; let ok = false;
    try { ok = oSkill.call(this, h); return ok; } finally { this._sk = null;
      if (ok && h.ab && pas(h)) { const id = h.def.id;
        if (id === 'jester' && Math.hypot(h.x - x0, h.y - y0) > 40) h.ab.trick = true; // 도깨비불 장난
        else if (id === 'storm') h.ab.static = true; // 정전기
        else if (id === 'sandmage') h.skillT = Math.round(h.skillT * 0.9); // 모래시계
        else if (id === 'spirit') this.heroes.forEach((a, i) => { if (a.ab && !a.dead && (a.shield || 0) > sh0[i]) a.ab.seed = h; }); }
      if (h.def.id === 'shade' && h.ab && shadeVar('dr') && Math.hypot(h.x - x0, h.y - y0) > 40) { h.ab.dr = Math.max(h.ab.dr || 0, 0.25); h.ab.drT = Math.max(h.ab.drT || 0, T(1)); } } };
  const oAtk = S.tryAttack; S.tryAttack = function (u, tgt) { const pa = this._atk; this._atk = u; let r; try { r = oAtk.call(this, u, tgt); } finally { this._atk = pa; } if (r && this.ab && u.ab) { const ps = pas(u); if (ps && ps.onAttack) ps.onAttack(this, u, tgt); } return r; };
  const oKill = S.kill; S.kill = function (src, dst) {
    if (!this.ab || dst.type !== 'hero' || !dst.ab) return oKill.call(this, src, dst);
    if (dst.ab.undT > 0) { dst.hp = 1; return; } // 혈마해방: 체력 1 아래로 안 내려감
    if (MODE().passive) for (const m of this.heroes) if (m.def.id === 'soulmage' && !m.dead && m.ab && m.team !== dst.team && dist(m, dst) <= 200) m.ab.souls = Math.min(5, (m.ab.souls || 0) + 1); // 혼 수확
    const ass = Object.keys(dst.hitBy || {}).filter(id => this.tick - dst.hitBy[id] <= 100).map(id => this.heroes.find(x => x.id == id)).filter(x => x && x.team !== dst.team);
    oKill.call(this, src, dst);
    const killer = src && src.type === 'hero' ? src : null;
    if (killer && killer.ab) { charge(this, killer, U.kill); const ps = pas(killer); if (ps && ps.onKill) ps.onKill(this, killer, dst); }
    for (const a of ass) if (a !== killer && a.ab) { charge(this, a, U.assist); const ps = pas(a); if (ps && ps.onAssist && !a.dead) ps.onAssist(this, a, dst); }
  };
  const oChoose = S.chooseTarget; S.chooseTarget = function (h) { if (this.ab && h.ab && h.ab.tauntT > 0 && h.ab.taunt && !h.ab.taunt.dead) return h.ab.taunt; const t = oChoose.call(this, h); if (this.ab && t && t.ab && t.ab.untarget > 0) return null; return t; };

})();
