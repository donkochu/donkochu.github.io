// 단일 라인 전투 시뮬레이터 (결정론적: 같은 spec + seed = 같은 경기)
(function (G) {
  const TPS = 10;
  const MAP = { W: 1200, H: 260, CY: 130, HALF: 80 };
  const MAX_TICKS = 20 * 60 * TPS; // 20분
  const STRUCT_DEF = [
    { kind: 'core',  order: 2, x: 70,  hp: 3000, atk: 190, range: 180, r: 26 },
    { kind: 'inner', order: 1, x: 250, hp: 2400, atk: 150, range: 175, r: 17 },
    { kind: 'outer', order: 0, x: 440, hp: 2000, atk: 140, range: 175, r: 17 },
  ];
  const WAVE_EVERY = 300, ITEM_COST = 450, ITEM_MAX = 6;
  G.TPS = TPS; G.MAP = MAP;
  // 3대3(12-13 확정): 전장 1050·구조물 체력 0.7배 → 평균 9.8분(tools/arena3.js). 5명 경기(예전 기록)는 1200·1배
  // 3대3 형식(12-14 개발자 시험 빌드): 능력 켬, 구조물 사거리 판정 = 사거리 + 대상 반지름, 포탑 +10, 코어 185(GPT 4·5차). 5명 경기는 예전 그대로
  // 예전: G.FORMAT = G.FORMAT || { 3: { rv: '3v3-k2-1214', W: 1050, structHp: 0.6, abil: 1, structEdge: true, structAdd: 10, coreRange: 185, ai2: 1, meleeSpd: 1.05, chaseDR: 0.75, rangedStruct: 0.75 } }; // rv = 규칙 버전(다시보기 구분용). K2안(GPT 6차): 근접 이속+5%·추격 AI·접근 중 원거리 피해 -25%·원거리 구조물 피해 -25%·구조물 체력 0.6
  G.FORMAT_K2 = { rv: '3v3-k2-1214', W: 1050, structHp: 0.6, abil: 1, structEdge: true, structAdd: 10, coreRange: 185, ai2: 1, meleeSpd: 1.05, chaseDR: 0.75, rangedStruct: 0.75 }; // v0.30 RC1 형식(예전 다시보기는 rec.fm 으로 이 규칙 그대로)
  // 12-14 개발자 21개 개편 P0(BO3 단축 경기): 진영당 포탑1+넥서스1, 우물 없음, 영웅별 작은 자연 회복(GPT 27차 역할별 초당 %), 회복 발판 2개(첫 45초·재생성 60초·15%),
  // 후반 압박 4분+15%/5분+35%/6분+60%/7분+100%, 공성 판단 체력별 인원·인원 우세 1, 후퇴는 근처 적 없으면 3초 뒤 끝, 넥서스 공격력 60, 제한 8분.
  // 측정(tools/bo3/measure.js 1000): 평균 4.42분(기존 10.86의 41%)·중앙 4.32·p90 7.69·시간 종료 8.6%·블루 46.9%·전술 47.5~53%
  G.FORMAT_BO3 = {"rv": "3v3-bo3-1214", "duo": 1, "W": 900, "towerX": 360, "maxMin": 8, "wave": 250, "respawn0": 140, "respawnPerMin": 45, "noWell": 1, "selfRegen": {"TANK": 0.1, "FIGHTER": 0.08, "ASSASSIN": 0.055, "MARKSMAN": 0.045, "MAGE": 0.045, "SUPPORT": 0.06, "base": 0.06}, "pads": {"x": [470, 730], "r": 22, "area": 130, "heal": 0.15, "cd": 600, "first": 450}, "padSeek": 0.5, "retreatExit": 0.7, "retreatCalm": 30, "structHp": 0.65, "coreAtk": 60, "mStruct": 2, "pushAdv": 1, "advHp": "step", "siegeSteps": [[4, 1.15], [5, 1.35], [6, 1.6], [7, 2]], "calmR": 250, "abil": 1, "structEdge": true, "structAdd": 10, "coreRange": 185, "ai2": 1, "meleeSpd": 1.05, "chaseDR": 0.75, "rangedStruct": 0.75};
  G.FORMAT = G.FORMAT || { 3: G.FORMAT_BO3 }; // 새 경기는 BO3 형식. 예전 형식 = G.FORMAT_K2 (옛 줄은 아래 주석)
  G.TUNE = G.TUNE || { respawn0: 150, respawnPerMin: 60, heroDmg: 0.85 }; // 경기 템포 조정값

  const advStep = p => p >= 0.6 ? 1 : p >= 0.3 ? 0.7 : p >= 0.1 ? 0.4 : 0.2; // GPT 27차: 공성 판단용 체력별 인원 평가(전투 능력과 무관)
  function dist(a, b) { const dx = a.x - b.x, dy = a.y - b.y; return Math.sqrt(dx * dx + dy * dy); }
  function clampY(y) { return Math.max(MAP.CY - MAP.HALF, Math.min(MAP.CY + MAP.HALF, y)); }

  class Sim {
    // spec: { name, color, tactic, picks: [{ heroId, player:{name, mech, sense, team, mastery:{}, condition} }] }
    // opts.tacticLog: [{tick, team, tactic}] 경기 중 전술 변경 기록(다시보기에서 그대로 재현)
    constructor(specA, specB, seed, opts = {}) {
      this.rng = G.makeRng(seed);
      this.tacticLog = []; this.pendingTactics = (opts.tacticLog || []).slice().sort((a, b) => a.tick - b.tick);
      this.seed = seed >>> 0; this.react = opts.react ?? -1; // react: 경기 중 상대 지시에 대응하는 AI 쪽(실시간 경기만, 다시보기는 기록대로)
      this.tick = 0; this.units = []; this.fx = []; this.feed = []; this.events = []; this.nextId = 1;
      this.winner = -1; this.ended = false; this.endReason = '';
      this.teams = [specA, specB].map((s, i) => ({
        spec: s, idx: i, dir: i === 0 ? 1 : -1, kills: 0, towers: 0,
        tactic: G.TACTICS[s.tactic] || G.TACTICS.balanced,
      }));
      // 경기 형식(인원)별 전장 길이·구조물 체력. 5명(예전 기록 다시보기)은 1200·1배 그대로
      const nP = Math.max(specA.picks.length, specB.picks.length), FM = opts.fm || (G.FORMAT && G.FORMAT[nP]) || { W: 1200, structHp: 1 }; // opts.fm: 다시보기는 기록된 형식 그대로
      MAP.W = FM.W; this.fm = FM;
      MAP.H = FM.H ?? 260; MAP.CY = FM.CY ?? 130; MAP.HALF = FM.HALF ?? 80; // 12-14 B안 넓은 전장(fm.field)은 세로가 넓다. 예전 형식은 예전 값 그대로
      this.field = FM.field && G.makeField ? G.makeField(FM) : null; if (this.field) { this.vis = [new Set(), new Set()]; this.pend = []; }
      for (let t = 0; t < 2; t++) {
        for (const d0 of STRUCT_DEF) {
          // 12-14 개편(fm.duo): 진영마다 포탑 1 + 넥서스 1. 포탑 자리·체력은 형식에서. 예전 형식은 3개 그대로
          if ((FM.duo && d0.kind === 'inner') || (FM.arena && d0.kind !== 'core')) continue; // 31차 넥서스 전장(fm.arena): 넥서스만
          const d = FM.duo ? { ...d0, x: d0.kind === 'core' ? (FM.coreX ?? d0.x) : FM.towerX, hp: d0.kind === 'core' ? (FM.coreHp ?? d0.hp) : (FM.towerHp ?? d0.hp), atk: d0.kind === 'core' ? (FM.coreAtk ?? d0.atk) : (FM.towerAtk ?? d0.atk) } : d0;
          this.add({
            type: 'struct', kind: d.kind, order: d.order, team: t,
            x: t === 0 ? Math.round(d.x * MAP.W / 1200) : MAP.W - Math.round(d.x * MAP.W / 1200), y: MAP.CY, r: d.r, // 전장 길이를 바꾸면 구조물도 같은 비율로(1200이면 예전과 같음)
            hp: Math.round(d.hp * FM.structHp), maxHp: Math.round(d.hp * FM.structHp), atk: d.atk, range: d.range, as: 10, atkT: 0, armor: 30,
            target: null, stack: 0,
          });
        }
        this.teams[t].spec.picks.forEach((p, i) => this.addHero(t, p, i));
      }
      this.heroes = this.units.filter(u => u.type === 'hero');
      // 경기 시간·웨이브·부활(형식에 있으면 그것, 없으면 예전 상수 → 예전 다시보기 그대로)
      this.pushAdv = FM.pushAdv ?? 2; this.advR = FM.advR ?? 1; this.advHp = FM.advHp || 0; // 공성 판단: 살아있는 인원 차가 pushAdv 이상이면 구조물로
      this.maxTicks = FM.maxMin ? Math.round(FM.maxMin * 60 * TPS) : MAX_TICKS;
      this.waveEvery = FM.wave || WAVE_EVERY; this.itemCost = FM.itemCost || ITEM_COST;
      // 회복 발판(fm.pads): 외길 양쪽에 1개씩. 활성 발판을 먼저 밟은 영웅 쪽 팀의 근처 영웅이 회복
      this.pads = FM.pads ? (FM.pads.pts ? FM.pads.pts.map(([x, y], i) => ({ i, x, y, readyAt: FM.pads.first, side: -1 })) : FM.pads.x.map((x, i) => ({ i, x: Math.round(x * MAP.W / 1200), y: MAP.CY, readyAt: FM.pads.first, side: i === 0 ? 0 : 1 }))) : null; // pts = 넓은 전장의 발판 자리(절대 좌표)
      if (G.synergyOf) for (let t = 0; t < 2; t++) { const hs = this.heroes.filter(h => h.team === t), sy = G.synergyOf(hs.map(h => h.def.id)); for (const h of hs) h.syn = 1 + (G.SYN_K || 0) * (sy[h.def.id] || 0); }
    }

    add(u) { u.id = this.nextId++; u.alive = true; this.units.push(u); return u; }

    perf(p, heroId) {
      const tr = p.traits || [];
      const m = (p.mastery && p.mastery[heroId]) ?? (tr.includes('flexible') ? 40 : 25);
      let v = (0.7 + p.mech * 0.006) * (0.8 + m * 0.004) * (0.8 + (p.condition ?? 80) * 0.0025); // 컨디션 50 → 0.925, 80 → 1.0, 100 → 1.05
      if (tr.includes('specialist') && m >= 80) v *= 1.06;
      return v;
    }

    addHero(t, pick, slot) {
      const def = G.HERO_BY_ID[pick.heroId], role = G.ROLES[def.role], p = pick.player.sense == null ? Object.assign({}, pick.player, { sense: pick.player.team }) : pick.player, hs = def.stats || role; // 12-15 판단력을 팀워크에 합침: 새 선수는 팀워크가 판단 행동도 맡음(예전 다시보기는 기록된 판단력 그대로)
      const patch = this.teams[t].spec.patch || {};
      const pm = (patch[def.id] || 1) * ((G.HERO_POWER && G.HERO_POWER[def.id]) || 1); // 시즌 패치 × 기본 균형 계수
      let perf = this.perf(p, def.id) * pm;
      const pp = patch[def.id] || 1, hpM = 1 + (pp - 1) * 0.5; // 패치는 공격·스킬 위력에 더해 체력(절반 폭)과 스킬 재사용 대기시간에도 걸린다(제어 영웅도 패치가 듣게)
      const tr = p.traits || [];
      if (tr.includes('erratic')) perf *= 0.92 + this.rng() * 0.16;
      const u = this.add({
        type: 'hero', team: t, def, role, player: p, slot, perf,
        x: this.baseX(t) + (t ? -1 : 1) * (slot % 2) * 18, y: MAP.CY + (slot - (this.teams[t].spec.picks.length - 1) / 2) * 30, r: 12,
        baseHp: Math.round(hs.hp * hpM), baseAtk: hs.atk * perf, hp: Math.round(hs.hp * hpM), maxHp: Math.round(hs.hp * hpM), pm: pp, atk: hs.atk * perf,
        range: hs.range, as: hs.as, armor: hs.armor, spd: hs.spd, atkT: 0,
        skillT: 30 + Math.floor(this.rng() * 40), stun: 0, shield: 0, shieldT: 0,
        buffAtk: 1, buffAtkT: 0, buffAs: 1, buffAsT: 0,
        dead: false, respawnAt: 0, gold: 0, itemLv: 0, retreating: false,
        target: null, retargetT: 0, hitBy: {}, aggroT: -999,
        st: { k: 0, d: 0, a: 0, dmg: 0, heal: 0, gold: 0 },
      });
      u.homeY = MAP.CY + (slot - (this.teams[t].spec.picks.length - 1) / 2) * 28; // 5명이면 예전과 같은 자리(다시보기 호환), 3명이면 -1·0·+1
      if (tr.includes('swift')) u.spd *= 1.03;
      if (this.fm && this.fm.meleeSpd && u.range < 100) u.spd *= this.fm.meleeSpd; // 3대3 역할 구조(K안): 근접 이속
      if (tr.includes('shotcaller') && !this.teams[t].caller) this.teams[t].caller = u;
      return u;
    }

    baseX(t) { const b = Math.round(120 * MAP.W / 1200); return t === 0 ? b : MAP.W - b; }
    // 살아있는 아군 수 - 적군 수
    adv(t) { let n = 0; const w = this.advR, k = this.advHp; for (const h of this.heroes) if (!h.dead) n += (h.team === t ? 1 : -1) * (k ? (k === 'step' ? advStep(h.hp / h.maxHp) : Math.max(0.2, Math.min(1, h.hp / h.maxHp * k))) : w !== 1 && h.retreating ? w : 1); return n; } // fm.advHp: 체력 비율×k 로 센 인원(체력 낮은 영웅은 덜 셈) // fm.advR: 후퇴 중 영웅을 몇 명으로 셀지(예전 1)
    enemies(t) { return this.units.filter(u => u.alive && u.team !== t && !u.dead); }
    vulnerable(s) {
      if (s.type !== 'struct') return true;
      return !this.units.some(o => o.type === 'struct' && o.alive && o.team === s.team && o.order < s.order);
    }

    // 코어 사거리 시험값 G.CORE_RANGE(12-14 GPT: 185, 천둥 179+코어 반지름 26 > 코어 도달 202 해소). 꺼져 있으면 180
    // 구조물 사거리 판정(12-14 시험): G.STRUCT_EDGE 가 켜지면 영웅 공격과 같은 기준(사거리 + 대상 반지름). 꺼져 있으면 예전 중심 거리
    // 형식(fm)에 규칙이 있으면 그것을 쓰고(다시보기도 기록된 형식 그대로), 없으면 시험용 전역값
    sReach(s, u) { const fm = this.fm || {}, core = fm.coreRange ?? G.CORE_RANGE, edge = fm.structEdge ?? G.STRUCT_EDGE;
      return (s.kind === 'core' && core ? core : s.range) + (fm.structAdd ?? (G.STRUCT_RANGE_ADD || 0)) + (edge ? (u ? u.r || 0 : 12) : 0); }
    // 적 포탑 사거리 안이면서 아군 미니언이 탱킹해주지 않으면 위험
    safeAt(team, x, y) {
      for (const s of this.units) {
        if (s.type !== 'struct' || !s.alive || s.team === team) continue;
        const d = Math.sqrt((s.x - x) ** 2 + (s.y - y) ** 2);
        if (d <= this.sReach(s, null) + 8) {
          const tanked = this.units.some(m => m.type === 'minion' && m.alive && m.team === team && dist(m, s) <= this.sReach(s, m));
          if (!tanked) return false;
        }
      }
      return true;
    }

    // ---------- 메인 스텝 ----------
    step() {
      if (this.ended) return;
      this.tick++;
      if (this.tick % 300 === 0) (this.goldLog = this.goldLog || []).push(Math.round(this.heroes.reduce((a, h) => a + (h.team ? -h.st.gold : h.st.gold), 0))); // 30초마다 골드 차(블루 기준)
      while (this.pendingTactics.length && this.pendingTactics[0].tick <= this.tick) { const c = this.pendingTactics.shift(); this.applyTactic(c.team, c.tactic); }
      if (!this.fm.noMinion && (this.tick - 30) % this.waveEvery === 0 && this.tick >= 30) this.spawnWave(); // 31차 넥서스 전장: 미니언 없음
      if (this.field) this.visStep();
      for (const u of this.units) {
        if (!u.alive) continue;
        if (u.type === 'hero') this.heroStep(u);
        else if (u.type === 'minion') this.minionStep(u);
        else this.structStep(u);
        if (this.ended) break;
      }
      if (this.pads && !this.ended) this.padStep();
      if (this.field && !this.ended) this.pendStep();
      if (this.fm.siegeSteps && this.tick % 600 === 0) { const st = this.fm.siegeSteps.find(([mn]) => mn * 600 === this.tick); // 후반 압박 단계 시작(연출·기록 전용)
        if (st) { const pc = Math.round((st[1] - 1) * 100); this.events.push({ k: 'siege', mul: st[1], first: st === this.fm.siegeSteps[0] }); this.feed.push({ t: this.tick, team: -1, text: `${st === this.fm.siegeSteps[0] ? '결전의 시간' : '압박 강화'}: ${this.fm.arena ? '넥서스' : '구조물'}가 받는 피해 +${pc}%`, big: true }); } }
      if (this.tick % 20 === 0) this.units = this.units.filter(u => u.alive);
      this.fx = this.fx.filter(f => --f.ttl > 0);
      if (this.events.length > 400) this.events.splice(0, 200); // 화면이 안 읽으면 버림 (연출 전용)
      if (!this.ended && this.tick >= this.maxTicks) this.timeUp();
    }

    applyTactic(team, key) {
      if (!G.TACTICS[key]) return;
      this.teams[team].tactic = G.TACTICS[key]; this.teams[team].spec = { ...this.teams[team].spec, tactic: key };
      this.tacticLog.push({ tick: this.tick, team, tactic: key });
      this.feed.push({ t: this.tick, team, text: `${this.teams[team].spec.name} 전술 변경: ${G.TACTICS[key].label}`, big: true });
      // AI 대응: 사람이 지시를 바꾸면 절반 확률로 30초 뒤 그 전술의 상성으로 맞받음(틱·시드로 정해져 다시 재생해도 같음)
      if (this.react === 1 - team) {
        const r = G.makeRng((this.seed ^ Math.imul(this.tick + 1, 2654435761)) >>> 0)();
        const counter = Object.keys(G.TAC_EDGE).find(k => G.TAC_EDGE[k] === key);
        if (counter && r < 0.5) { this.pendingTactics.push({ tick: this.tick + 300, team: 1 - team, tactic: counter }); this.pendingTactics.sort((a, b) => a.tick - b.tick); }
      }
    }
    // 실시간 관전 중 감독 지시. 다음 틱부터 적용
    setTactic(team, key) { const c = { tick: this.tick + 1, team, tactic: key }; this.pendingTactics.push(c); this.pendingTactics.sort((a, b) => a.tick - b.tick); return c; }

    // 특성에 따른 피해 배율
    traitMul(src, dst) {
      let m = 1;
      const caller = this.teams[src.team].caller;
      if (caller && !caller.dead) m *= 1.04;
      const tr = src.player.traits; if (!tr || !tr.length) return m;
      const low = src.hp / src.maxHp < 0.35, hero = dst.type === 'hero';
      const killGap = this.teams[1 - src.team].kills - this.teams[src.team].kills;
      if (tr.includes('teamfight') && this.heroes.filter(e => !e.dead && e.team !== src.team && dist(e, src) < 260).length >= 3) m *= 1.08;
      if (tr.includes('clutch') && low) m *= 1.12;
      if (tr.includes('choke') && low) m *= 0.9;
      if (tr.includes('siege') && dst.type === 'struct') m *= 1.25;
      if (tr.includes('tilt') && killGap >= 5) m *= 0.92;
      if (tr.includes('comeback') && killGap >= 3) m *= 1.1;
      if (tr.includes('hunter') && hero && dst.hp / dst.maxHp < 0.3) m *= 1.12;
      if (tr.includes('duelist') && hero && !this.heroes.some(a => a !== src && !a.dead && a.team === src.team && dist(a, src) < 300)) m *= 1.15;
      if (tr.includes('earlygame') && this.tick < 4800) m *= 1.1;
      if (tr.includes('lategame') && this.tick >= 6000) m *= 1.1;
      if (tr.includes('slowstart') && this.tick < 3000) m *= 0.9;
      if (tr.includes('charger')) m *= 1.08;
      return m;
    }
    hasTrait(u, k) { return !!(u && u.type === 'hero' && u.player.traits && u.player.traits.includes(k)); }

    run() { while (!this.ended) this.step(); return this.result(); }

    spawnWave() {
      const wave = Math.floor(this.tick / 300); // 30초마다 3% (웨이브 간격과 무관, 예전 300 이면 같음)
      const scale = 1 + wave * 0.03;
      for (let t = 0; t < 2; t++) {
        const dir = this.teams[t].dir, x0 = this.baseX(t) + dir * 10;
        for (let i = 0; i < 6; i++) {
          const ranged = i >= 4;
          this.add({
            type: 'minion', team: t, ranged, x: x0 - dir * (ranged ? 25 : 0), y: MAP.CY + (i % 3 - 1) * 18 + (ranged ? 9 : 0), r: ranged ? 5 : 6,
            hp: (ranged ? 230 : 330) * scale, maxHp: (ranged ? 230 : 330) * scale, atk: (ranged ? 20 : 14) * scale,
            range: ranged ? 115 : 34, as: ranged ? 12 : 10, atkT: 0, armor: 0, spd: 2.8, target: null, retargetT: 0,
          });
        }
      }
    }

    // ---------- 데미지/처치 ----------
    damage(src, dst, amount) {
      if (!dst.alive || dst.dead) return;
      if (dst.type === 'struct' && !this.vulnerable(dst)) return;
      if (src && src.type === 'hero') amount *= this.traitMul(src, dst);
      if (src && src.type === 'hero' && dst.type === 'hero' && G.COUNTER) amount *= 1 + (G.COUNTER_K || 0) * (G.COUNTER[src.def.id]?.[dst.def.id] || 0);
      if (src && src.syn) amount *= src.syn;
      if (dst.type === 'struct' && this.fm) { // 12-14 개편: 미니언의 구조물 피해 배수(fm.mStruct), 후반 압박(fm.siegeUp: at 틱부터 1분마다 구조물 받는 피해 +perMin)
        if (this.fm.mStruct && src && src.type === 'minion') amount *= this.fm.mStruct;
        const su = this.fm.siegeUp; if (su && this.tick > su.at) amount *= 1 + (this.tick - su.at) / 600 * su.perMin;
        const ss = this.fm.siegeSteps; if (ss) amount *= this.siegeMul(); }
      if (this.hasTrait(dst, 'sturdy')) amount *= 0.95;
      if (this.fm && src && src.type === 'hero' && src.range >= 100) { // K안: 근접이 영웅을 쫓는 중(사거리 밖)이면 원거리 피해 감소 / 원거리 영웅의 구조물 피해 감소
        if (this.fm.chaseDR && dst.type === 'hero' && dst.range < 100 && dst.target && dst.target.type === 'hero' && !dst.target.dead && Math.hypot(dst.x - dst.target.x, dst.y - dst.target.y) > dst.range + (dst.target.r || 0)) amount *= this.fm.chaseDR;
        if (this.fm.rangedStruct && dst.type === 'struct') amount *= this.fm.rangedStruct; }
      // 팀워크 = 연계 피해: 같은 적을 함께 노리는 아군 수만큼(최대 2) 팀워크 50 기준으로 더하거나 뺌
      if (src && src.type === 'hero' && dst.type === 'hero' && src.player) { let fo = 0; for (const a of this.heroes) if (a !== src && !a.dead && a.team === src.team && a.target === dst) fo++;
        if (fo) amount *= 1 + Math.min(2, fo) * ((src.player.team ?? 50) - 50) * (G.TUNE.teamK ?? 0.004); }
      if (src && src.type === 'hero' && dst.type === 'hero') { amount *= G.TUNE.heroDmg; const ts = this.teams[src.team].spec.tactic, td = this.teams[dst.team].spec.tactic; if (G.TAC_EDGE[ts] === td) amount *= 1 + (G.TUNE.tacEdge ?? 0.12); }
      let dmg = amount * 100 / (100 + dst.armor);
      if (dst.shield > 0) { const a = Math.min(dst.shield, dmg); dst.shield -= a; dmg -= a; }
      dst.hp -= dmg;
      dst.hitT = this.tick; // 연출용
      if (src && src.type === 'hero' && dst.type !== 'minion' && dmg >= 80) this.events.push({ k: 'dmg', x: dst.x, y: dst.y, v: Math.round(dmg), team: src.team });
      if (src && src.type === 'hero') {
        if (dst.type === 'hero') { src.st.dmg += dmg; dst.hitBy[src.id] = this.tick; dst.st.taken = (dst.st.taken || 0) + dmg; } // taken = 받은 피해(결과 화면용, 시뮬에는 안 씀)
        if (dst.type === 'hero') {
          // 적 구조물 사거리 안에서 적 영웅을 때리면 포탑 어그로
          for (const s of this.units) if (s.type === 'struct' && s.alive && s.team !== src.team && dist(s, src) <= this.sReach(s, src)) src.aggroT = this.tick;
        }
      }
      if (dst.hp <= 0) this.kill(src, dst);
    }

    heal(src, dst, amount) {
      if (dst.dead || !dst.alive) return;
      if (this.hasTrait(src, 'healer')) amount *= 1.25;
      const a = Math.min(amount, dst.maxHp - dst.hp);
      dst.hp += a; if (src && src.st) src.st.heal += a;
    }

    giveGold(h, g) {
      h.gold += g; h.st.gold += g;
      while (h.itemLv < ITEM_MAX && h.gold >= this.itemCost) {
        h.gold -= this.itemCost; h.itemLv++;
        const pct = h.hp / h.maxHp;
        h.maxHp = h.baseHp * (1 + 0.09 * h.itemLv); h.hp = h.maxHp * pct;
        h.atk = h.baseAtk * (1 + 0.09 * h.itemLv);
      }
    }

    kill(src, dst) {
      if (dst.type === 'hero') {
        dst.dead = true; dst.hp = 0; dst.st.d++; dst.shield = 0; dst.retreating = false; dst.target = null;
        const fm = this.fm || {}; dst.respawnAt = this.tick + (fm.respawn0 ?? G.TUNE.respawn0) + Math.floor(this.tick / 600) * (fm.respawnPerMin ?? G.TUNE.respawnPerMin);
        let killer = src && src.type === 'hero' ? src : null;
        const assists = [];
        let lastT = -1;
        for (const id in dst.hitBy) {
          const t = dst.hitBy[id]; if (this.tick - t > 100) continue;
          const h = this.heroes.find(x => x.id == id);
          if (!h || h.team === dst.team) continue;
          if (!killer && t > lastT) { lastT = t; }
          assists.push(h);
        }
        if (!killer && assists.length) killer = assists.reduce((a, b) => (dst.hitBy[a.id] > dst.hitBy[b.id] ? a : b));
        dst.hitBy = {};
        const kt = 1 - dst.team;
        if (!this.firstBlood) this.firstBlood = { team: kt, t: this.tick };
        this.teams[kt].kills++;
        // 현상금(MOBA 처치 보상 규칙 참고): 연속 처치 중인 적을 잡으면 더 받고, 연속으로 죽는 적을 잡으면 덜 받는다
        const ks = dst.streak || 0, ds = dst.dstreak || 0;
        const bounty = ks >= 2 ? [450, 600, 700, 800, 900, 1000][Math.min(ks - 2, 5)] : ds >= 1 ? [274, 220, 176, 140, 112, 100][Math.min(ds - 1, 5)] : 300;
        if (ks >= 3) this.feed.push({ t: this.tick, team: kt, text: `${dst.player.name} 연속 처치 저지 (현상금 ${bounty}G)`, big: true });
        dst.streak = 0; dst.dstreak = ds + 1;
        if (killer) { killer.streak = (killer.streak || 0) + 1; killer.dstreak = 0; }
        if (killer) { killer.st.k++; this.giveGold(killer, bounty); killer.multi = this.tick - (killer.lastKillT ?? -999) <= 100 ? (killer.multi || 1) + 1 : 1; killer.lastKillT = this.tick; }
        const ace = this.heroes.every(o => o.team !== dst.team || o.dead);
        this.events.push({ k: 'kill', team: kt, x: dst.x, y: dst.y, killer: killer ? killer.def.id : null, victim: dst.def.id, kname: killer ? killer.player.name : '', vname: dst.player.name, multi: killer ? killer.multi : 1, first: this.teams[0].kills + this.teams[1].kills === 1, ace });
        for (const a of assists) if (a !== killer) { a.st.a++; this.giveGold(a, Math.round(120 * bounty / 300)); }
        this.feed.push({ t: this.tick, team: kt, text: `${killer ? killer.player.name + '(' + killer.def.name + ')' : '처형'} ▶ ${dst.player.name}(${dst.def.name})` });
        this.fx.push({ kind: 'death', x: dst.x, y: dst.y, ttl: 20, team: dst.team });
      } else if (dst.type === 'minion') {
        dst.alive = false;
        if (src && src.type === 'hero') this.giveGold(src, this.hasTrait(src, 'farmer') ? 33 : 22);
        for (const h of this.heroes) if (!h.dead && h.team !== dst.team && dist(h, dst) < 320) this.giveGold(h, this.hasTrait(h, 'farmer') ? 12 : 8);
      } else {
        dst.alive = false;
        const kt = 1 - dst.team;
        this.teams[kt].towers++;
        for (const h of this.heroes) if (h.team === kt) this.giveGold(h, 150);
        this.fx.push({ kind: 'boom', x: dst.x, y: dst.y, ttl: 30 });
        this.events.push({ k: 'struct', kind: dst.kind, team: kt, x: dst.x, y: dst.y });
        const nm = dst.kind === 'core' ? (this.fm && this.fm.duo ? '넥서스' : '코어') : this.fm && this.fm.duo ? '포탑' : dst.kind === 'inner' ? '2차 포탑' : '1차 포탑';
        this.feed.push({ t: this.tick, team: kt, text: `${this.teams[kt].spec.name}, ${this.teams[dst.team].spec.name}의 ${nm} 파괴`, big: true });
        if (dst.kind === 'core') this.end(kt, this.fm && this.fm.duo ? '넥서스 파괴' : '코어 파괴');
      }
    }

    end(w, reason) { this.winner = w; this.ended = true; this.endReason = reason; }
    timeUp() {
      const [a, b] = this.teams;
      const coreHp = t => { const c = this.units.find(u => u.type === 'struct' && u.kind === 'core' && u.team === t); return c ? c.hp : 0; };
      let w;
      if (a.towers !== b.towers) w = a.towers > b.towers ? 0 : 1;
      else if (a.kills !== b.kills) w = a.kills > b.kills ? 0 : 1;
      else w = coreHp(0) >= coreHp(1) ? 0 : 1;
      this.end(w, '시간 종료 판정');
    }

    // ---------- 이동/공격 공통 ----------
    moveToward(u, tx, ty, stopAt = 0) {
      const dx = tx - u.x, dy = ty - u.y, d = Math.sqrt(dx * dx + dy * dy);
      if (d <= stopAt || d < 0.01) return;
      const s = Math.min(u.spd, d - stopAt);
      if (this.field) return this.fieldMove(u, dx / d * s, dy / d * s);
      u.x += dx / d * s; u.y = clampY(u.y + dy / d * s);
    }
    separate(u) {
      for (const o of this.heroes) {
        if (o === u || o.dead || o.team !== u.team) continue;
        const dx = u.x - o.x, dy = u.y - o.y, d = Math.sqrt(dx * dx + dy * dy);
        // 겹치지 않게: 가까우면 주로 위아래로 벌림 (화면에서 10명이 한 덩어리로 보이지 않게)
        if (d < 30 && d > 0.01) { const k = (30 - d) / 30; u.x += dx / d * 0.6 * k; u.y = clampY(u.y + ((dy || (u.homeY - MAP.CY) || 1) / (d || 1)) * 1.6 * k + Math.sign(u.homeY - MAP.CY) * 0.3 * k); }
      }
    }
    tryAttack(u, tgt) {
      if (u.atkT > 0) return false;
      const isHero = u.type === 'hero';
      const as = isHero ? u.as / (u.buffAs || 1) : u.as;
      u.atkT = Math.max(3, Math.round(as));
      u.atkAt = this.tick; u.atkTx = tgt.x; // 연출용
      if (this.field && u.type === 'hero') u.revealT = this.tick + 15; // 공격하면 수풀에서도 1.5초 드러남
      let a = u.atk * (isHero ? u.buffAtk : 1);
      if (u.type === 'struct') {
        if (tgt.type === 'hero') { a *= 1 + 0.3 * u.stack; u.stack = Math.min(u.stack + 1, 5); } else { a *= 0.75; u.stack = 0; }
      }
      if (tgt.type === 'struct') a *= isHero ? 2.6 : 3;
      if (isHero && tgt.type === 'minion') a *= 0.7;
      const ranged = u.range > 80;
      if (ranged || u.type === 'struct') this.fx.push({ kind: 'shot', x1: u.x, y1: u.y, x2: tgt.x, y2: tgt.y, ttl: 4, team: u.team, big: u.type === 'struct', s: u.id, d: tgt.id }); // s·d = 화면 분산 보정용(연출 전용)
      else this.fx.push({ kind: 'slash', x: tgt.x, y: tgt.y, ttl: 3, team: u.team, d: tgt.id });
      this.damage(u, tgt, a);
      return true;
    }

    // ---------- 구조물 ----------
    structStep(s) {
      if (s.atkT > 0) s.atkT--;
      let t = s.target;
      if (t && (!t.alive || t.dead || dist(s, t) > this.sReach(s, t))) { t = null; s.stack = 0; }
      // 어그로: 사거리 안에서 아군 영웅을 공격한 적 영웅
      const aggro = this.heroes.find(h => !h.dead && h.team !== s.team && this.tick - h.aggroT < 20 && dist(h, s) <= this.sReach(s, h));
      if (aggro) t = aggro;
      if (!t) {
        let best = null, bd = 1e9;
        for (const u of this.units) {
          if (!u.alive || u.dead || u.team === s.team || u.type === 'struct') continue;
          const d = dist(s, u); if (d > this.sReach(s, u)) continue;
          const score = d + (u.type === 'hero' ? 400 : 0);
          if (score < bd) { bd = score; best = u; }
        }
        t = best;
      }
      if (t !== s.target) s.stack = 0;
      s.target = t;
      if (t) this.tryAttack(s, t);
      // 우물: 코어 근처 아군 영웅 회복
      if (s.kind === 'core' && !(this.fm && this.fm.noWell)) {
        for (const h of this.heroes) if (!h.dead && h.team === s.team && Math.abs(h.x - s.x) < 150) h.hp = Math.min(h.maxHp, h.hp + h.maxHp * 0.03);
      }
    }

    // ---------- 미니언 ----------
    minionStep(m) {
      if (m.atkT > 0) m.atkT--;
      if (--m.retargetT <= 0 || !m.target || !m.target.alive || m.target.dead) {
        m.retargetT = 5;
        let best = null, bs = 1e9;
        for (const u of this.units) {
          if (!u.alive || u.dead || u.team === m.team) continue;
          const d = dist(m, u); if (d > 160) continue;
          if (u.type === 'struct' && !this.vulnerable(u)) continue;
          if (this.field && u.type === 'hero' && !this.sees(m.team, u)) continue;
          const pri = u.type === 'minion' ? 0 : u.type === 'struct' ? 80 : 140;
          if (d + pri < bs) { bs = d + pri; best = u; }
        }
        m.target = best;
      }
      const t = m.target;
      if (t) {
        if (dist(m, t) <= m.range + (t.r || 0)) this.tryAttack(m, t);
        else this.moveToward(m, t.x, t.y, m.range * 0.9);
      } else {
        // 다음 적 구조물을 향해 전진 (무적 구조물 앞에서는 대기)
        const dir = this.teams[m.team].dir;
        const next = this.units.filter(s => s.type === 'struct' && s.alive && s.team !== m.team).sort((a, b) => dir * (a.x - b.x))[0];
        if (next) this.moveToward(m, next.x, MAP.CY + (m.y - MAP.CY) * 0.95, m.range * 0.9);
      }
    }

    // ---------- 영웅 AI ----------
    heroStep(h) {
      if (this.field) return this.heroStepField(h); // B안 넓은 전장 AI(js/field.js)
      if (h.dead) {
        if (this.tick >= h.respawnAt) {
          h.dead = false; h.hp = h.maxHp; h.x = this.baseX(h.team); h.y = h.homeY; h.stun = 0; h.atkT = 0;
        }
        return;
      }
      if (h.atkT > 0) h.atkT--;
      if (h.skillT > 0) h.skillT--;
      if (h.shieldT > 0 && --h.shieldT === 0) h.shield = 0;
      if (h.buffAtkT > 0 && --h.buffAtkT === 0) h.buffAtk = 1;
      if (h.buffAsT > 0 && --h.buffAsT === 0) h.buffAs = 1;
      const fmR = this.fm && this.fm.regen, sR = this.fm && this.fm.selfRegen;
      if (sR) h.hp = Math.min(h.maxHp, h.hp + h.maxHp * (h.def.regen ?? sR[h.def.role] ?? sR.base) / 1000); // 12-14 개발자: 영웅별 고유 자연 회복(초당 %, 작게, 교전 여부 무관)
      else if (!fmR) h.hp = Math.min(h.maxHp, h.hp + h.maxHp * 0.0004);
      else if (this.tick - (h.hitT ?? -999) > fmR.delay && this.tick % 5 === 0 && !this.heroes.some(e => !e.dead && e.team !== h.team && dist(e, h) < 300))
        h.hp = Math.min(h.maxHp, h.hp + h.maxHp * fmR.pct * 5); // 교전 밖(맞은 지 delay 틱 지남·근처 적 없음) 소량 회복
      if (h.stun > 0) { h.stun--; return; }

      const team = this.teams[h.team], tac = team.tactic, p = h.player;
      const dir = team.dir;
      const pct = h.hp / h.maxHp;
      const nearEnemyHero = this.heroes.some(e => !e.dead && e.team !== h.team && dist(e, h) < 300);
      const retreatAt = 0.16 + p.sense * 0.0018 + tac.retreat + (h.role.front ? -0.04 : 0) + (p.traits && p.traits.includes('survivor') ? 0.06 : 0)
        - (p.traits && p.traits.includes('greedy') ? 0.04 : 0) - (p.traits && p.traits.includes('charger') ? 0.03 : 0);

      if (!h.retreating && pct < retreatAt && (nearEnemyHero || !this.safeAt(h.team, h.x, h.y))) h.retreating = true;
      if (h.retreating && pct > (this.pads ? (this.fm.retreatExit ?? 0.85) : 0.85)) h.retreating = false;
      // 우물 없는 형식(fm.retreatCalm): 후퇴는 '빠지기'일 뿐 — 근처(400)에 적 영웅이 retreatCalm 틱 동안 없으면 후퇴를 끝내고 다시 움직인다(넥서스 앞 웅크리기 방지)
      if (h.retreating && this.fm && this.fm.retreatCalm) { if (this.heroes.some(e => !e.dead && e.team !== h.team && dist(e, h) < (this.fm.calmR || 400))) h.calmT = 0; else if (++h.calmT >= this.fm.retreatCalm) { h.retreating = false; h.calmT = 0; } }

      // 스킬
      if (h.skillT <= 0) this.castSkill(h);

      if (h.retreating) {
        // 후퇴 중에도 사거리 안 적은 때린다
        const e = this.heroes.find(e => !e.dead && e.team !== h.team && dist(e, h) <= h.range + e.r);
        if (e) this.tryAttack(h, e);
        const pd = this.pads && this.padFor(h, 2);
        if (pd) this.moveToward(h, pd.x, pd.y);
        else this.moveToward(h, this.baseX(h.team) - dir * 40, h.homeY);
        return;
      }
      // 회복 발판: 체력이 반 밑이고 가까운 발판이 켜져 있으면(또는 곧 켜지면) 먼저 밟으러 간다 — 상대도 노리므로 쟁탈
      if (this.pads && pct < (this.fm.padSeek ?? 0.55)) { const pd = this.padFor(h, 1); if (pd) { const e = this.heroes.find(e => !e.dead && e.team !== h.team && dist(e, h) <= h.range + e.r); if (e) this.tryAttack(h, e); this.moveToward(h, pd.x, pd.y); this.separate(h); return; } }

      // 운영: 적 영웅이 몰려오면 포탑 쪽으로 한 걸음씩 물러나며 받아친다
      if (tac.peel) {
        const near = this.heroes.filter(e => !e.dead && e.team !== h.team && dist(e, h) < 140).length;
        const tw = this.units.find(s => s.type === 'struct' && s.alive && s.team === h.team && dir * (h.x - s.x) > 0 && Math.abs(h.x - s.x) < 260);
        if (near >= 2 && tw && Math.abs(h.x - tw.x) > 60 && h.atkT > 0) { this.moveToward(h, h.x - dir * 25, h.homeY); this.separate(h); return; }
      }
      // 포탑 사거리 안에서 위험하면 빠져나오기 (돌격 전술 + 막타 각 제외)
      if (!this.safeAt(h.team, h.x, h.y)) {
        const tg = h.target;
        const finishing = tac.dive && tg && tg.type === 'hero' && !tg.dead && tg.hp / tg.maxHp < 0.3 && pct > 0.5;
        const pushing = this.adv(h.team) >= this.pushAdv && h.hp / h.maxHp > 0.45;
        if (!finishing && !pushing) { this.moveToward(h, h.x - dir * 30, h.y); this.separate(h); return; }
      }

      if (--h.retargetT <= 0 || !h.target || !h.target.alive || h.target.dead) { h.retargetT = 4; h.target = this.chooseTarget(h); }
      const t = h.target;

      if (t) {
        const d = dist(h, t);
        // 포킹: 근접 적이 붙으면 뒤로
        if (tac.kite && h.range > 80) {
          const melee = this.heroes.find(e => !e.dead && e.team !== h.team && e.range < 80 && e.target === h && dist(e, h) < 85);
          if (melee && h.atkT > 0) { const sp = h.spd; h.spd = sp * ((tac.kiteK ?? 0.5) * (this.teams[melee.team].tactic.haste ? 0.4 : 1) + p.mech * 0.002); this.moveToward(h, h.x - dir * 30, h.homeY); h.spd = sp; this.separate(h); return; } // 공격 사이 뒷걸음(느리게)
        }
        if (d <= h.range + (t.r || 0)) { this.tryAttack(h, t); this.separate(h); }
        else {
          // 위험 지역으로는 들어가지 않음
          const nx = h.x + (t.x - h.x) / d * h.spd, ny = h.y + (t.y - h.y) / d * h.spd;
          const finishing = tac.dive && t.type === 'hero' && t.hp / t.maxHp < 0.35 && (pct > 0.5 || this.safeAt(h.team, t.x, t.y));
          // 돌격: 아군 둘 이상이 곁에 있을 때만 영웅에게 파고든다(한 명씩 끌려가 잘리지 않게)
          const alone = tac.group && t.type === 'hero' && !finishing && this.heroes.filter(a => a !== h && !a.dead && a.team === h.team && dist(a, h) < 160).length < 2;
          if (alone) { this.advance(h); }
          else if (this.safeAt(h.team, nx, ny) || finishing || (this.adv(h.team) >= this.pushAdv && t.type === 'struct')) {
            const sp = h.spd; if (tac.haste && t.type === 'hero') h.spd = sp * (1 + tac.haste);
            this.moveToward(h, t.x, t.type === 'struct' ? t.y + (h.homeY - MAP.CY) * 0.6 : t.y + (h.homeY - MAP.CY) * 0.35, h.range * 0.85);
            h.spd = sp;
          }
          else { h.target = null; }
        }
      } else {
        this.advance(h);
      }
      this.separate(h);
    }

    // 후반 압박(fm.siegeSteps = [[분, 배수], …] 오름차순): 지금 구조물이 받는 피해 배수(양 팀 같음, 화면 표시용으로도 씀)
    siegeMul() { const ss = this.fm && this.fm.siegeSteps; let m = 1; if (ss) for (const [mn, v] of ss) if (this.tick >= mn * 600) m = v; return m; }
    // 갈 만한 회복 발판: 켜져 있거나 3초 안에 켜지고, 거리 limit 배(× 기본 240) 안, 발판 옆에 나보다 가까운 적 영웅이 없음
    padFor(h, k) {
      let best = null, bd = 1e9;
      for (const pd of this.pads) {
        if (pd.readyAt - this.tick > 30) continue;
        const d = Math.abs(pd.x - h.x) + Math.abs(pd.y - h.y) * 0.5; if (d > 240 * k) continue;
        if (this.heroes.some(e => !e.dead && e.team !== h.team && dist(e, pd) < d - 10 && dist(e, pd) < 160)) continue;
        if (!this.safeAt(h.team, pd.x, pd.y)) continue;
        if (d < bd) { bd = d; best = pd; }
      }
      return best;
    }
    padStep() {
      const P = this.fm.pads;
      for (const pd of this.pads) {
        if (this.tick < pd.readyAt) continue;
        let who = null, bd = 1e9;
        for (const h of this.heroes) { if (h.dead) continue; const d = dist(h, pd); if (d <= P.r && (d < bd || (d === bd && h.id < who.id))) { bd = d; who = h; } }
        if (!who) continue;
        pd.readyAt = this.tick + P.cd;
        for (const a of this.heroes) if (!a.dead && a.team === who.team && dist(a, pd) <= P.area) this.heal(null, a, a.maxHp * P.heal);
        this.fx.push({ kind: 'pad', x: pd.x, y: pd.y, ttl: 14, team: who.team, r: P.area });
        this.events.push({ k: 'pad', team: who.team, x: pd.x, y: pd.y, who: who.def.id });
        this.feed.push({ t: this.tick, team: who.team, text: `${who.player.name}(${who.def.name}) 회복 발판 획득` });
        (this.padLog = this.padLog || []).push({ t: this.tick, team: who.team, pad: pd.i });
      }
    }

    advance(h) {
      const team = this.teams[h.team], dir = team.dir, tac = team.tactic;
      // 가장 앞선 아군 미니언
      let front = null;
      for (const m of this.units) if (m.type === 'minion' && m.alive && m.team === h.team) if (!front || dir * m.x > dir * front.x) front = m;
      const nextS = this.units.filter(s => s.type === 'struct' && s.alive && s.team !== h.team).sort((a, b) => dir * (a.x - b.x))[0];
      let goal;
      const back = h.role.front ? 10 : 55;
      if (front) goal = front.x - dir * (tac.siege > 0 ? back + 15 : back);
      else goal = MAP.W / 2 - dir * 60;
      if (nextS) {
        const limit = nextS.x - dir * (this.sReach(nextS, h) + 15);
        if (this.adv(h.team) >= this.pushAdv) goal = nextS.x - dir * (h.range * 0.8);
        else if (!front || !this.safeAt(h.team, goal, h.homeY)) goal = dir > 0 ? Math.min(goal, limit) : Math.max(goal, limit);
      }
      this.moveToward(h, goal, h.homeY, 4);
    }

    chooseTarget(h) {
      const tac = this.teams[h.team].tactic, p = h.player;
      const aggroR = h.range + 230 + tac.aggro;
      let best = null, bs = -1e9;
      for (const e of this.units) {
        if (!e.alive || e.dead || e.team === h.team) continue;
        const d = dist(h, e);
        let s;
        if (e.type === 'hero') {
          if (d > aggroR) continue;
          if (this.field && !this.sees(h.team, e)) continue; // 넓은 전장: 수풀에 숨은 적은 못 노림
          const inRange = d <= h.range + e.r;
          if (!inRange && !this.safeAt(h.team, e.x, e.y) && !(tac.dive && e.hp / e.maxHp < 0.4)) continue;
          const focus = this.heroes.filter(a => a !== h && !a.dead && a.team === h.team && a.target === e).length;
          s = 100 - d * 0.12 + (1 - e.hp / e.maxHp) * (30 + p.sense * 0.5) + focus * (p.team * 0.25 + tac.focus);
          if (h.def.role === 'ASSASSIN' && !e.role.front) s += 35;
          if (tac.back && !e.role.front && (h.def.role === 'ASSASSIN' || h.def.role === 'FIGHTER')) s += tac.back;
          if (tac.dive && e.retreating) s += 25; // 돌격: 빠지는 적을 끝까지 쫓는다
          if (h.role.front === false && e.role.front && d > h.range) s -= 15;
          // 근접 목표 고르기 개선(12-14 GPT 5차 E안, 형식 fm.ai2 일 때만 → 예전 기록 다시보기 불변): 사거리 밖 거리를 더 무겁게(카이팅하는 후열 헛추격 줄임, 암살자 제외),
          // 근처 아군을 때리는 적에게 가산(받아치기), 이미 사거리 안인 현재 목표는 더 유지
          if (this.fm && this.fm.ai2 && h.range < 100) {
            const gap = Math.max(0, d - h.range - e.r);
            if (h.def.role !== 'ASSASSIN') s -= gap * 0.15;
            if (e.target && e.target.type === 'hero' && e.target.team === h.team && e.target !== h && dist(e.target, h) < 150) s += 18;
            if (e === h.target && gap <= 0) s += 15;
          }
        } else if (e.type === 'minion') {
          if (d > h.range + 90) continue;
          s = 30 - d * 0.1 + (e.hp < h.atk * 1.2 ? 12 : 0);
        } else {
          if (!this.vulnerable(e) || d > h.range + 140) continue;
          const adv = this.adv(h.team);
          if (adv < this.pushAdv && !this.safeAt(h.team, h.x + (e.x - h.x) * 0.5, h.y) && d > h.range + e.r) continue;
          const foesNear = this.heroes.some(f => !f.dead && f.team !== h.team && dist(f, h) < 280);
          s = 50 + tac.siege - d * 0.05 + (foesNear ? 0 : 80) + (adv >= this.pushAdv ? 40 : 0);
        }
        s += (this.rng() - 0.5) * (100 - p.sense) * 0.4;
        if (e === h.target) s += 8; // 타겟 유지 관성
        if (s > bs) { bs = s; best = e; }
      }
      return best;
    }

    // ---------- 스킬 ----------
    castSkill(h) {
      const sk = h.def.skill, p = h.player;
      const power = h.perf * (1 + 0.07 * h.itemLv);
      const foes = this.heroes.filter(e => !e.dead && e.team !== h.team && (!this.field || this.sees(h.team, e)));
      const allies = this.heroes.filter(a => !a.dead && a.team === h.team);
      const within = (list, c, r) => list.filter(u => dist(u, c) <= r);
      // 판단력에 따른 '다수 적중 기다리기': 35 이하 0초 → 65 이상 3초까지 고르게 늘어남(예전 64/65 경계 절벽 제거)
      const holdMax = this.fm && this.fm.arena ? Math.round(Math.max(0, Math.min(1, (p.sense - 35) / 30)) * 5) : Math.round(Math.max(0, Math.min(1, (p.sense - 35) / 30)) * 30); // 넥서스 전장: 최대 0.5초
      // 5명 예전 형식(1200·1배)은 v0.20 판단 규칙 그대로 → 예전 기록 다시보기가 같은 결과(12-14 확인: 바꾸면 5명 30경기 해시가 달라짐)
      const legacy = !!(this.fm && this.fm.W === 1200 && this.fm.structHp === 1 && !this.fm.sense2), minAoe = p.sense >= 65 ? 2 : 1;
      const estHit = (e, base) => base * power * (e.type === 'hero' ? G.TUNE.heroDmg : 1) * 100 / (100 + e.armor);
      const killable = (list, base) => list.some(e => e.type === 'hero' && e.hp + (e.shield || 0) <= estHit(e, base) * 0.9);
      const cdMul = (1 - (p.mech - 50) * 0.002) * (p.traits && p.traits.includes('caster') ? 0.88 : 1) / Math.sqrt(h.pm || 1);
      const done = () => { if (this.field) h.revealT = this.tick + 15; h.skillT = Math.round(sk.cd * cdMul); this.fx.push({ kind: 'skill', x: h.x, y: h.y, ttl: 12, team: h.team, name: sk.name }); this.events.push({ k: 'skill', x: h.x, y: h.y, team: h.team, sk: sk.kind, role: h.def.role }); return true; };
      const lowest = list => list.reduce((a, b) => (a && a.hp / a.maxHp <= b.hp / b.maxHp ? a : b), null);
      const pickTarget = (r) => {
        const c = foes.filter(e => dist(e, h) <= r && (this.safeAt(h.team, e.x, e.y) || dist(e, h) <= h.range + 10 || this.teams[h.team].tactic.dive));
        if (!c.length) return null;
        if (this.field && p.team >= 60) { const cc = c.find(e => e.stun > 0); if (cc) return cc; } // 팀워크: 아군이 묶어 둔 적에게 스킬을 잇는다
        return p.sense >= 50 ? lowest(c) : c.reduce((a, b) => (dist(a, h) < dist(b, h) ? a : b));
      };
      const aoeAll = (cx, cy, r, dmg, stun) => {
        const c = { x: cx, y: cy };
        for (const u of this.units) {
          if (!u.alive || u.dead || u.team === h.team || u.type === 'struct') continue;
          if (dist(u, c) <= r) { this.damage(h, u, dmg); if (stun && u.type === 'hero') u.stun = Math.max(u.stun, Math.round(stun * Math.min(1.2, h.pm || 1))); }
        }
        this.fx.push({ kind: 'ring', x: cx, y: cy, r, ttl: 10, team: h.team });
      };
      switch (sk.kind) {
        case 'stun': case 'nuke': {
          const t = pickTarget(sk.range); if (!t) return false;
          if (this.field && !this.skillHits(h, t)) return done(); // 넓은 전장: 직선 스킬은 상대 피지컬만큼 빗나갈 수 있음
          this.damage(h, t, sk.dmg * power); if (sk.stun) t.stun = Math.max(t.stun, Math.round(sk.stun * Math.min(1.2, h.pm || 1)));
          this.fx.push({ kind: 'beam', x1: h.x, y1: h.y, x2: t.x, y2: t.y, ttl: 8, team: h.team });
          return done();
        }
        case 'aoe': case 'aoestun': {
          let bestC = null, bn = 0;
          for (const e of foes) {
            if (dist(e, h) > sk.range) continue;
            const n = within(foes, e, sk.radius).length;
            if (n > bn) { bn = n; bestC = e; }
          }
          if (!bestC) return false;
          // 확실히 잡을 수 있는 적이 있으면 기다리지 않고 그 적을 중심으로 쏜다
          if (legacy) { if (bn < minAoe) { h.hold = (h.hold || 0) + 1; if (h.hold < 30) return false; } }
          else { const sure = foes.filter(e => dist(e, h) <= sk.range && killable([e], sk.dmg));
            if (sure.length && bn < 2) bestC = sure[0];
            else if (bn < 2 && holdMax > 0 && (!this.fm.arena || foes.some(f => dist(f, bestC) > sk.radius && dist(f, bestC) <= sk.radius + 60))) { h.hold = (h.hold || 0) + 1; if (h.hold < holdMax) return false; } } // 다수 적중을 노리며 아낌
          h.hold = 0;
          if (this.field) { this.fieldAoe(h, bestC, sk.radius, sk.dmg * power, sk.kind === 'aoestun' ? Math.round(sk.stun * Math.min(1.2, h.pm || 1)) : 0); return done(); } // 넓은 전장: 조준 → 0.5초 뒤 떨어짐(피할 수 있음)
          aoeAll(bestC.x, bestC.y, sk.radius, sk.dmg * power, sk.kind === 'aoestun' ? sk.stun : 0);
          return done();
        }
        case 'spin': case 'drain': {
          const n = within(foes, h, sk.radius).length;
          if (n < 1) return false;
          aoeAll(h.x, h.y, sk.radius, sk.dmg * power, sk.stun || 0);
          if (sk.heal) this.heal(h, h, sk.heal * power * (0.7 + 0.3 * n));
          return done();
        }
        case 'dash': case 'blink': {
          const t = sk.kind === 'blink'
            ? lowest(foes.filter(e => dist(e, h) <= sk.range && (this.safeAt(h.team, e.x, e.y) || this.teams[h.team].tactic.dive)))
            : pickTarget(sk.range);
          if (!t) return false;
          if (sk.kind === 'dash' && dist(t, h) < 60 && h.hp / h.maxHp > 0.3) { /* 이미 붙어 있으면 그래도 사용 */ }
          const d = dist(t, h) || 1;
          h.x = t.x - (t.x - h.x) / d * 20; h.y = clampY(t.y - (t.y - h.y) / d * 20);
          this.damage(h, t, sk.dmg * power); if (sk.stun) t.stun = Math.max(t.stun, Math.round(sk.stun * Math.min(1.2, h.pm || 1)));
          h.target = t;
          this.fx.push({ kind: 'slash', x: t.x, y: t.y, ttl: 8, team: h.team, big: true });
          return done();
        }
        case 'execute': {
          // 잃은 체력 비례 추가 피해. 체력 낮은 적을 우선
          const c = foes.filter(e => dist(e, h) <= sk.range && (this.safeAt(h.team, e.x, e.y) || dist(e, h) <= h.range + 10));
          if (!c.length) return false;
          const t = lowest(c);
          if (t.hp / t.maxHp > 0.6 && p.sense >= 40) return false;
          this.damage(h, t, (sk.dmg + (t.maxHp - t.hp) * sk.exec) * power);
          this.fx.push({ kind: 'beam', x1: h.x, y1: h.y, x2: t.x, y2: t.y, ttl: 8, team: h.team });
          return done();
        }
        case 'siphon': {
          const t = pickTarget(sk.range); if (!t) return false;
          const before = t.hp; this.damage(h, t, sk.dmg * power);
          this.heal(h, h, Math.max(0, before - Math.max(0, t.hp)) * sk.heal);
          this.fx.push({ kind: 'beam', x1: h.x, y1: h.y, x2: t.x, y2: t.y, ttl: 8, team: h.team });
          return done();
        }
        case 'teamheal': {
          const c = within(allies, h, sk.radius);
          const missing = c.reduce((a, u) => a + (u.maxHp - u.hp), 0);
          if (missing < sk.heal * 1.5) return false;
          for (const a of c) { this.heal(h, a, sk.heal * power); this.fx.push({ kind: 'heal', x: a.x, y: a.y, ttl: 12 }); }
          return done();
        }
        case 'heal': {
          const c = allies.filter(a => dist(a, h) <= sk.range && a.hp / a.maxHp < 0.7);
          if (!c.length) return false;
          const t = lowest(c); this.heal(h, t, sk.heal * power);
          this.fx.push({ kind: 'heal', x: t.x, y: t.y, ttl: 12 });
          return done();
        }
        case 'shield': {
          const c = allies.filter(a => dist(a, h) <= sk.range && a.hp / a.maxHp < 0.75 && foes.some(e => dist(e, a) < 250));
          if (!c.length) return false;
          const t = lowest(c); t.shield = sk.shield * power * (this.hasTrait(h, 'healer') ? 1.25 : 1); t.shieldT = sk.dur;
          this.fx.push({ kind: 'shieldfx', x: t.x, y: t.y, ttl: 12 });
          return done();
        }
        case 'teamshield': {
          // 적 둘 이상이 가까우면 바로. 적이 하나여도 범위 안 아군이 위험(체력 45% 미만)하면 바로. 아니면 판단력만큼 기다림
          if (legacy && within(foes, h, 260).length < minAoe) return false;
          const nf = within(foes, h, 260).length; if (nf < 1) return false;
          if (!legacy && nf < 2 && !within(allies, h, sk.radius).some(a => a.hp / a.maxHp < 0.45) && holdMax > 0 && (!this.fm.arena || within(foes, h, 320).length >= 2)) { h.holdS = (h.holdS || 0) + 1; if (h.holdS < holdMax) return false; }
          h.holdS = 0;
          for (const a of within(allies, h, sk.radius)) { a.shield = sk.shield * power * (this.hasTrait(h, 'healer') ? 1.25 : 1); a.shieldT = sk.dur; }
          this.fx.push({ kind: 'ring', x: h.x, y: h.y, r: sk.radius, ttl: 12, team: h.team, ally: true });
          return done();
        }
        case 'rally': {
          if (within(foes, h, 300).length < 1) return false;
          for (const a of within(allies, h, sk.radius)) { a.buffAtk = sk.mult; a.buffAtkT = sk.dur; }
          this.fx.push({ kind: 'ring', x: h.x, y: h.y, r: sk.radius, ttl: 12, team: h.team, ally: true });
          return done();
        }
        case 'haste': {
          if (!foes.some(e => dist(e, h) <= h.range + 40)) return false;
          h.buffAs = sk.mult; h.buffAsT = sk.dur;
          if (sk.heal) this.heal(h, h, sk.heal * power);
          return done();
        }
        case 'hook': {
          const t = pickTarget(sk.range); if (!t || dist(t, h) < 80) return false;
          if (this.field && !this.skillHits(h, t)) return done();
          const d = dist(t, h);
          const nd = d * 0.4; t.x = h.x + (t.x - h.x) / d * nd; t.y = clampY(h.y + (t.y - h.y) / d * nd);
          this.damage(h, t, sk.dmg * power); t.stun = Math.max(t.stun, Math.round(sk.stun * Math.min(1.2, h.pm || 1)));
          this.fx.push({ kind: 'beam', x1: h.x, y1: h.y, x2: t.x, y2: t.y, ttl: 10, team: h.team });
          return done();
        }
      }
      return false;
    }

    result() {
      return {
        winner: this.winner, reason: this.endReason, ticks: this.tick, fm: this.fm, tacticLog: this.tacticLog, firstBlood: this.firstBlood, goldLog: this.goldLog,
        teams: this.teams.map(t => ({ name: t.spec.name, kills: t.kills, towers: t.towers })),
        heroes: this.heroes.map(h => ({
          team: h.team, heroId: h.def.id, playerId: h.player.id, player: h.player.name,
          k: h.st.k, d: h.st.d, a: h.st.a, dmg: Math.round(h.st.dmg), heal: Math.round(h.st.heal), gold: Math.round(h.st.gold),
          taken: Math.round(h.st.taken || 0), ults: h.ab ? h.ab.uses || 0 : undefined,
        })),
        log: this.feed.filter(f => f.big).slice(0, 60), // 결과 화면: 포탑 파괴·궁극기·전술 변경 등 큰 사건(저장 기록에는 안 넣음)
      };
    }
  }
  G.Sim = Sim;
})(typeof window !== 'undefined' ? (window.G = window.G || {}) : (globalThis.G = globalThis.G || {}));
