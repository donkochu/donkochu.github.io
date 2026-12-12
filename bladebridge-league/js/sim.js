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
  G.TUNE = G.TUNE || { respawn0: 150, respawnPerMin: 60, heroDmg: 0.85 }; // 경기 템포 조정값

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
      for (let t = 0; t < 2; t++) {
        for (const d of STRUCT_DEF) {
          this.add({
            type: 'struct', kind: d.kind, order: d.order, team: t,
            x: t === 0 ? d.x : MAP.W - d.x, y: MAP.CY, r: d.r,
            hp: d.hp, maxHp: d.hp, atk: d.atk, range: d.range, as: 10, atkT: 0, armor: 30,
            target: null, stack: 0,
          });
        }
        this.teams[t].spec.picks.forEach((p, i) => this.addHero(t, p, i));
      }
      this.heroes = this.units.filter(u => u.type === 'hero');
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
      const def = G.HERO_BY_ID[pick.heroId], role = G.ROLES[def.role], p = pick.player, hs = def.stats || role;
      const patch = this.teams[t].spec.patch || {};
      const pm = (patch[def.id] || 1) * ((G.HERO_POWER && G.HERO_POWER[def.id]) || 1); // 시즌 패치 × 기본 균형 계수
      let perf = this.perf(p, def.id) * pm;
      const pp = patch[def.id] || 1, hpM = 1 + (pp - 1) * 0.5; // 패치는 공격·스킬 위력에 더해 체력(절반 폭)과 스킬 재사용 대기시간에도 걸린다(제어 영웅도 패치가 듣게)
      const tr = p.traits || [];
      if (tr.includes('erratic')) perf *= 0.92 + this.rng() * 0.16;
      const u = this.add({
        type: 'hero', team: t, def, role, player: p, slot, perf,
        x: this.baseX(t) + (t ? -1 : 1) * (slot % 2) * 18, y: MAP.CY + (slot - 2) * 30, r: 12,
        baseHp: Math.round(hs.hp * hpM), baseAtk: hs.atk * perf, hp: Math.round(hs.hp * hpM), maxHp: Math.round(hs.hp * hpM), pm: pp, atk: hs.atk * perf,
        range: hs.range, as: hs.as, armor: hs.armor, spd: hs.spd, atkT: 0,
        skillT: 30 + Math.floor(this.rng() * 40), stun: 0, shield: 0, shieldT: 0,
        buffAtk: 1, buffAtkT: 0, buffAs: 1, buffAsT: 0,
        dead: false, respawnAt: 0, gold: 0, itemLv: 0, retreating: false,
        target: null, retargetT: 0, hitBy: {}, aggroT: -999,
        st: { k: 0, d: 0, a: 0, dmg: 0, heal: 0, gold: 0 },
      });
      u.homeY = MAP.CY + (slot - 2) * 28;
      if (tr.includes('swift')) u.spd *= 1.03;
      if (tr.includes('shotcaller') && !this.teams[t].caller) this.teams[t].caller = u;
      return u;
    }

    baseX(t) { return t === 0 ? 120 : MAP.W - 120; }
    // 살아있는 아군 수 - 적군 수
    adv(t) { let n = 0; for (const h of this.heroes) if (!h.dead) n += h.team === t ? 1 : -1; return n; }
    enemies(t) { return this.units.filter(u => u.alive && u.team !== t && !u.dead); }
    vulnerable(s) {
      if (s.type !== 'struct') return true;
      return !this.units.some(o => o.type === 'struct' && o.alive && o.team === s.team && o.order < s.order);
    }

    // 적 포탑 사거리 안이면서 아군 미니언이 탱킹해주지 않으면 위험
    safeAt(team, x, y) {
      for (const s of this.units) {
        if (s.type !== 'struct' || !s.alive || s.team === team) continue;
        const d = Math.sqrt((s.x - x) ** 2 + (s.y - y) ** 2);
        if (d <= s.range + 8) {
          const tanked = this.units.some(m => m.type === 'minion' && m.alive && m.team === team && dist(m, s) <= s.range);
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
      if ((this.tick - 30) % WAVE_EVERY === 0 && this.tick >= 30) this.spawnWave();
      for (const u of this.units) {
        if (!u.alive) continue;
        if (u.type === 'hero') this.heroStep(u);
        else if (u.type === 'minion') this.minionStep(u);
        else this.structStep(u);
        if (this.ended) break;
      }
      if (this.tick % 20 === 0) this.units = this.units.filter(u => u.alive);
      this.fx = this.fx.filter(f => --f.ttl > 0);
      if (this.events.length > 400) this.events.splice(0, 200); // 화면이 안 읽으면 버림 (연출 전용)
      if (!this.ended && this.tick >= MAX_TICKS) this.timeUp();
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
      const wave = Math.floor(this.tick / WAVE_EVERY);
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
      if (this.hasTrait(dst, 'sturdy')) amount *= 0.95;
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
        if (dst.type === 'hero') { src.st.dmg += dmg; dst.hitBy[src.id] = this.tick; }
        if (dst.type === 'hero') {
          // 적 구조물 사거리 안에서 적 영웅을 때리면 포탑 어그로
          for (const s of this.units) if (s.type === 'struct' && s.alive && s.team !== src.team && dist(s, src) <= s.range) src.aggroT = this.tick;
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
      while (h.itemLv < ITEM_MAX && h.gold >= ITEM_COST) {
        h.gold -= ITEM_COST; h.itemLv++;
        const pct = h.hp / h.maxHp;
        h.maxHp = h.baseHp * (1 + 0.09 * h.itemLv); h.hp = h.maxHp * pct;
        h.atk = h.baseAtk * (1 + 0.09 * h.itemLv);
      }
    }

    kill(src, dst) {
      if (dst.type === 'hero') {
        dst.dead = true; dst.hp = 0; dst.st.d++; dst.shield = 0; dst.retreating = false; dst.target = null;
        dst.respawnAt = this.tick + (G.TUNE.respawn0) + Math.floor(this.tick / 600) * (G.TUNE.respawnPerMin);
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
        const nm = dst.kind === 'core' ? '코어' : dst.kind === 'inner' ? '2차 포탑' : '1차 포탑';
        this.feed.push({ t: this.tick, team: kt, text: `${this.teams[kt].spec.name}, ${this.teams[dst.team].spec.name}의 ${nm} 파괴`, big: true });
        if (dst.kind === 'core') this.end(kt, '코어 파괴');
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
      let a = u.atk * (isHero ? u.buffAtk : 1);
      if (u.type === 'struct') {
        if (tgt.type === 'hero') { a *= 1 + 0.3 * u.stack; u.stack = Math.min(u.stack + 1, 5); } else { a *= 0.75; u.stack = 0; }
      }
      if (tgt.type === 'struct') a *= isHero ? 2.6 : 3;
      if (isHero && tgt.type === 'minion') a *= 0.7;
      const ranged = u.range > 80;
      if (ranged || u.type === 'struct') this.fx.push({ kind: 'shot', x1: u.x, y1: u.y, x2: tgt.x, y2: tgt.y, ttl: 4, team: u.team, big: u.type === 'struct' });
      else this.fx.push({ kind: 'slash', x: tgt.x, y: tgt.y, ttl: 3, team: u.team });
      this.damage(u, tgt, a);
      return true;
    }

    // ---------- 구조물 ----------
    structStep(s) {
      if (s.atkT > 0) s.atkT--;
      let t = s.target;
      if (t && (!t.alive || t.dead || dist(s, t) > s.range)) { t = null; s.stack = 0; }
      // 어그로: 사거리 안에서 아군 영웅을 공격한 적 영웅
      const aggro = this.heroes.find(h => !h.dead && h.team !== s.team && this.tick - h.aggroT < 20 && dist(h, s) <= s.range);
      if (aggro) t = aggro;
      if (!t) {
        let best = null, bd = 1e9;
        for (const u of this.units) {
          if (!u.alive || u.dead || u.team === s.team || u.type === 'struct') continue;
          const d = dist(s, u); if (d > s.range) continue;
          const score = d + (u.type === 'hero' ? 400 : 0);
          if (score < bd) { bd = score; best = u; }
        }
        t = best;
      }
      if (t !== s.target) s.stack = 0;
      s.target = t;
      if (t) this.tryAttack(s, t);
      // 우물: 코어 근처 아군 영웅 회복
      if (s.kind === 'core') {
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
      h.hp = Math.min(h.maxHp, h.hp + h.maxHp * 0.0004);
      if (h.stun > 0) { h.stun--; return; }

      const team = this.teams[h.team], tac = team.tactic, p = h.player;
      const dir = team.dir;
      const pct = h.hp / h.maxHp;
      const nearEnemyHero = this.heroes.some(e => !e.dead && e.team !== h.team && dist(e, h) < 300);
      const retreatAt = 0.16 + p.sense * 0.0018 + tac.retreat + (h.role.front ? -0.04 : 0) + (p.traits && p.traits.includes('survivor') ? 0.06 : 0)
        - (p.traits && p.traits.includes('greedy') ? 0.04 : 0) - (p.traits && p.traits.includes('charger') ? 0.03 : 0);

      if (!h.retreating && pct < retreatAt && (nearEnemyHero || !this.safeAt(h.team, h.x, h.y))) h.retreating = true;
      if (h.retreating && pct > 0.85) h.retreating = false;

      // 스킬
      if (h.skillT <= 0) this.castSkill(h);

      if (h.retreating) {
        // 후퇴 중에도 사거리 안 적은 때린다
        const e = this.heroes.find(e => !e.dead && e.team !== h.team && dist(e, h) <= h.range + e.r);
        if (e) this.tryAttack(h, e);
        this.moveToward(h, this.baseX(h.team) - dir * 40, h.homeY);
        return;
      }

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
        const pushing = this.adv(h.team) >= 2 && h.hp / h.maxHp > 0.45;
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
          else if (this.safeAt(h.team, nx, ny) || finishing || (this.adv(h.team) >= 2 && t.type === 'struct')) {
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
        const limit = nextS.x - dir * (nextS.range + 15);
        if (this.adv(h.team) >= 2) goal = nextS.x - dir * (h.range * 0.8);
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
          const inRange = d <= h.range + e.r;
          if (!inRange && !this.safeAt(h.team, e.x, e.y) && !(tac.dive && e.hp / e.maxHp < 0.4)) continue;
          const focus = this.heroes.filter(a => a !== h && !a.dead && a.team === h.team && a.target === e).length;
          s = 100 - d * 0.12 + (1 - e.hp / e.maxHp) * (30 + p.sense * 0.5) + focus * (p.team * 0.25 + tac.focus);
          if (h.def.role === 'ASSASSIN' && !e.role.front) s += 35;
          if (tac.back && !e.role.front && (h.def.role === 'ASSASSIN' || h.def.role === 'FIGHTER')) s += tac.back;
          if (tac.dive && e.retreating) s += 25; // 돌격: 빠지는 적을 끝까지 쫓는다
          if (h.role.front === false && e.role.front && d > h.range) s -= 15;
        } else if (e.type === 'minion') {
          if (d > h.range + 90) continue;
          s = 30 - d * 0.1 + (e.hp < h.atk * 1.2 ? 12 : 0);
        } else {
          if (!this.vulnerable(e) || d > h.range + 140) continue;
          const adv = this.adv(h.team);
          if (adv < 2 && !this.safeAt(h.team, h.x + (e.x - h.x) * 0.5, h.y) && d > h.range + e.r) continue;
          const foesNear = this.heroes.some(f => !f.dead && f.team !== h.team && dist(f, h) < 280);
          s = 50 + tac.siege - d * 0.05 + (foesNear ? 0 : 80) + (adv >= 2 ? 40 : 0);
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
      const foes = this.heroes.filter(e => !e.dead && e.team !== h.team);
      const allies = this.heroes.filter(a => !a.dead && a.team === h.team);
      const within = (list, c, r) => list.filter(u => dist(u, c) <= r);
      const minAoe = p.sense >= 65 ? 2 : 1;
      const cdMul = (1 - (p.mech - 50) * 0.002) * (p.traits && p.traits.includes('caster') ? 0.88 : 1) / Math.sqrt(h.pm || 1);
      const done = () => { h.skillT = Math.round(sk.cd * cdMul); this.fx.push({ kind: 'skill', x: h.x, y: h.y, ttl: 12, team: h.team, name: sk.name }); this.events.push({ k: 'skill', x: h.x, y: h.y, team: h.team, sk: sk.kind, role: h.def.role }); return true; };
      const lowest = list => list.reduce((a, b) => (a && a.hp / a.maxHp <= b.hp / b.maxHp ? a : b), null);
      const pickTarget = (r) => {
        const c = foes.filter(e => dist(e, h) <= r && (this.safeAt(h.team, e.x, e.y) || dist(e, h) <= h.range + 10 || this.teams[h.team].tactic.dive));
        if (!c.length) return null;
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
          if (bn < minAoe) { h.hold = (h.hold || 0) + 1; if (h.hold < 30) return false; } // 다수 적중을 노리며 3초까지 아낌
          h.hold = 0;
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
          if (within(foes, h, 260).length < minAoe) return false;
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
        winner: this.winner, reason: this.endReason, ticks: this.tick, tacticLog: this.tacticLog, firstBlood: this.firstBlood, goldLog: this.goldLog,
        teams: this.teams.map(t => ({ name: t.spec.name, kills: t.kills, towers: t.towers })),
        heroes: this.heroes.map(h => ({
          team: h.team, heroId: h.def.id, playerId: h.player.id, player: h.player.name,
          k: h.st.k, d: h.st.d, a: h.st.a, dmg: Math.round(h.st.dmg), heal: Math.round(h.st.heal), gold: Math.round(h.st.gold),
        })),
      };
    }
  }
  G.Sim = Sim;
})(typeof window !== 'undefined' ? (window.G = window.G || {}) : (globalThis.G = globalThis.G || {}));
