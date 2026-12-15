// 리그 상태: 생성, 일정, 훈련, 재정, 이적, AI 밴픽
(function (G) {
  // 12-13 개발자 확정: 3대3, 주전 3·후보 2. 기본 선수단 5명, 최소 3명, 최대 5명(예전 저장의 초과 선수는 그대로 보유, 새로 데려올 수만 없음)
  const TEAM_SIZE = 3, ROSTER_MAX = 5, ROSTER_MIN = 3, ROSTER_BASE = 5;
  G.TEAM_SIZE = TEAM_SIZE; G.ROSTER_MAX = ROSTER_MAX; G.ROSTER_MIN = ROSTER_MIN; G.ROSTER_BASE = ROSTER_BASE;
  const ROLE_KEYS = Object.keys(G.ROLES);
  const ADJ = { TANK: ['FIGHTER'], FIGHTER: ['TANK', 'ASSASSIN'], ASSASSIN: ['FIGHTER'], MARKSMAN: ['MAGE'], MAGE: ['MARKSMAN', 'SUPPORT'], SUPPORT: ['MAGE', 'TANK'] };

  G.overall = p => Math.round((p.mech + p.team) / 2); // 12-15 개발자 결정: 판단력을 팀워크에 합침(능력치 = 피지컬·팀워크 + 영웅 숙련)
  // 예전 선수(판단력 있음) → 팀워크 = 둘의 평균, 경험치도 평균. 판단력·판단력 훈련 계획은 지움(여러 번 불러도 같음)
  G.mergeSense = p => { if (!p || p.sense == null) return p; p.team = Math.round((p.team + p.sense) / 2); delete p.sense;
    if (p.xp) { p.xp.team = +(((p.xp.team || 0) + (p.xp.sense || 0)) / 2).toFixed(1); delete p.xp.sense; }
    if (p.potential != null && G.overall(p) > p.potential) p.potential = G.overall(p); return p; };
  G.mastery = (p, heroId) => (p.mastery[heroId] ?? ((p.traits || []).includes('flexible') ? 40 : 25));
  G.topHeroes = (p, n = 3) => Object.entries(p.mastery).sort((a, b) => b[1] - a[1]).slice(0, n);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ri = (rng, a, b) => a + Math.floor(rng() * (b - a + 1));

  function makePlayer(rng, used, tier, role) {
    role = role || ROLE_KEYS[Math.floor(rng() * ROLE_KEYS.length)];
    const id = 'p' + Math.floor(rng() * 1e9).toString(36), name = G.makeNick(rng, used), age = G.rollAge(rng);
    const base = tier + (age <= 19 ? -3 : age <= 21 ? 0 : age <= 23 ? 1 : age <= 26 ? 3 : 2); // 12-14 P2: 어린 선수는 지금 약하고 잠재 폭이 큼(평균 이동 ≈ 0)
    const p = {
      id, name, age, role,
      mech: clamp(base + ri(rng, -12, 12), 20, 95), team: Math.round((clamp(base + ri(rng, -12, 12), 20, 95) + clamp(base + ri(rng, -12, 12), 20, 95)) / 2), // 팀워크 = 예전 판단력·팀워크 두 값의 평균(난수 순서 유지)
      potential: 0, condition: ri(rng, 70, 90), mastery: {}, teamId: null, salary: 0,
      season: { games: 0, k: 0, d: 0, a: 0, mvp: 0 },
    };
    p.potential = clamp(G.overall(p) + G.potGap(rng, p.age), G.overall(p), 99);
    const own = G.HEROES.filter(h => h.role === role).sort(() => rng() - 0.5);
    const adj = G.HEROES.filter(h => ADJ[role].includes(h.role)).sort(() => rng() - 0.5);
    own.slice(0, ri(rng, 3, 5)).forEach(h => (p.mastery[h.id] = clamp(base + ri(rng, -5, 20), 20, 95)));
    adj.slice(0, ri(rng, 1, 3)).forEach(h => (p.mastery[h.id] = clamp(base + ri(rng, -20, 5), 15, 85)));
    p.traits = G.rollTraits(rng);
    p.salary = G.salaryOf(p);
    p.contract = ri(rng, 1, 3); // 남은 계약 시즌 수
    return p;
  }
  // 12-14 P2 나이(개발자 표: 17~19 신인, 20~23 주력, 24~26 전성기, 27~29 베테랑, 30+ 드묾): 35/40/18/6/1%
  G.rollAge = rng => { const u = rng(); return u < 0.35 ? ri(rng, 17, 19) : u < 0.75 ? ri(rng, 20, 23) : u < 0.93 ? ri(rng, 24, 26) : u < 0.99 ? ri(rng, 27, 29) : ri(rng, 30, 31); };
  // 12-14 P2 잠재력까지 남은 폭은 나이에 맞춘다(어릴수록 큼, 전성기 이후 거의 없음). 예전 0~30 일괄은 리그가 해마다 크게 부풀었음(10년 측정)
  G.potGap = (rng, age) => age <= 19 ? ri(rng, 6, 22) : age <= 21 ? ri(rng, 4, 15) : age <= 23 ? ri(rng, 1, 9) : age <= 26 ? ri(rng, 0, 4) : ri(rng, 0, 1);
  // 12-14 P2 특성(개발자 초기안): 없음 50%, 일반 40%(그중 30%는 나쁜 특성), 희귀 10%(그중 25%는 일반 하나 더)
  G.rollTraits = rng => {
    const K = Object.keys(G.TRAITS), rare = K.filter(k => G.TRAITS[k].rare), good = K.filter(k => !G.TRAITS[k].rare && !G.TRAITS[k].bad), bad = K.filter(k => G.TRAITS[k].bad);
    const pk = a => a[Math.floor(rng() * a.length)], u = rng();
    if (u < 0.5) return [];
    if (u < 0.9) return [pk(rng() < 0.3 ? bad : good)];
    const o = [pk(rare)]; if (rng() < 0.25) o.push(pk(rng() < 0.3 ? bad : good)); return o;
  };
  // 12-14 P2 성장 개편(개발자 21번): 능력치는 경험치(xp)를 100 모으면 +1. 훈련이 중심, 경기 출전은 보조(시리즈당 1회라 BO3·BO5 세트 수와 무관).
  // 선수마다 성장 속도(gs)·성장이 멈추는 나이(peak)·노쇠 시작 나이(decAge)·노쇠 속도(dec)가 다르다. 저장 호환: 없으면 선수 id 해시로 채움(모든 기기가 같은 값)
  G.GROW = { XP: 100, week: 28, all: 0.3, heroSense: 0.2, match: 4, slowP: 0.15, slowK: 0.35 };
  G.growOf = function (p) {
    if (p.gs == null) {
      const h = k => (G.hashStr(k + ':' + p.id) % 10007) / 10007, u = h('gs'), v = h('gs2');
      p.gs = +(u < 0.12 ? 1.38 + 0.25 * v : u < 0.78 ? 0.85 + 0.3 * v : 0.6 + 0.25 * v).toFixed(2); // 빠름 12% · 보통 66% · 느림 22%
      p.peak = 22 + Math.floor(h('pk') * 5); p.decAge = p.peak + 1 + Math.floor(h('dk') * 3); /* 노쇠 시작 23~29세(평균 26) */ p.dec = +(0.7 + 0.6 * h('dr')).toFixed(2);
    }
    if (!(p.dec > 0)) p.dec = 1; if (!p.xp) p.xp = { mech: 0, team: 0 };
    return p;
  };
  // 나이·잠재력·정체기에 따른 성장 배수(훈련·경기 공용). 잠재력에 가까울수록 느려지고 넘으면 거의 멈춤
  G.growK = function (st, p) {
    G.growOf(p); const a = p.age, ph = a < p.peak - 2 ? 1.15 : a < p.peak ? 1 : a < p.decAge ? 0.45 : 0.25;
    const gap = p.potential - G.overall(p), room = gap <= 0 ? 0.04 : Math.min(1, 0.15 + gap / 14);
    return p.gs * ph * room * (p.slow === st.season ? G.GROW.slowK : 1);
  };
  // 경험치를 더하고 100마다 +1. 오른 능력치 수를 돌려준다
  G.addXp = function (p, k, v) {
    G.growOf(p); let n = 0; p.xp[k] = (p.xp[k] || 0) + v;
    while (p.xp[k] >= G.GROW.XP && p[k] < 99) { p.xp[k] -= G.GROW.XP; p[k] = Math.min(99, Math.round(p[k]) + 1); n++; }
    if (p[k] >= 99) p.xp[k] = 0; p.xp[k] = +p.xp[k].toFixed(1); return n;
  };
  // 사람 구단 시작 선수를 계획 종합·나이·잠재에 맞춘다(능력치 셋을 같은 만큼 옮겨 종합을 정확히)
  function fitStart(p, pl, add, rng) {
    const want = Math.round(pl.ov + add), d = want - G.overall(p);
    for (const k of ['mech', 'team']) p[k] = clamp(p[k] + d, 20, 95);
    for (let i = 0; i < 6 && G.overall(p) !== want; i++) { const k = ['mech', 'team'][i % 2]; p[k] = clamp(p[k] + Math.sign(want - G.overall(p)), 20, 95); }
    p.age = pl.age; p.potential = clamp(G.overall(p) + (pl.pot ?? ri(rng, 4, 14)), G.overall(p), 99);
    if (pl.wide) for (const h of G.HEROES.filter(h => !p.mastery[h.id]).sort(() => rng() - 0.5).slice(0, 4)) p.mastery[h.id] = clamp(G.overall(p) - ri(rng, 0, 8), 20, 85); // 넓은 영웅 숙련
    p.salary = G.salaryOf(p);
  }
  G.salaryOf = p => {
    const tr = p.traits || [];
    // 종합이 높을수록 가파르게 오른다(종합 50 ≈ 55, 60 ≈ 95, 70 ≈ 150, 80 ≈ 215, 90 ≈ 295)
    const o = G.overall(p), base = (30 + 0.5 * Math.pow(Math.max(0, o - 40), 1.6) + Math.max(0, p.potential - o) * 0.6) * (tr.includes('loyal') ? 0.8 : 1) * (tr.includes('pricey') ? 1.25 : 1);
    return Math.round(base * G.faDiscount(p) / 5) * 5;
  };
  // 오래 팔리지 않은 자유계약 선수는 몸값을 낮춘다(주마다 2%, 최대 45%). 계약하면 0으로 돌아간다
  G.faDiscount = p => p.teamId ? 1 : Math.max(0.55, 1 - 0.02 * (p.faWeeks || 0));
  G.signFee = p => p.salary * 4;

  function roundRobin(ids) {
    const n = ids.length, arr = [...ids], rounds = [];
    for (let r = 0; r < n - 1; r++) {
      const wk = [];
      for (let i = 0; i < n / 2; i++) {
        const a = arr[i], b = arr[n - 1 - i];
        wk.push(r % 2 === 0 ? [a, b] : [b, a]);
      }
      rounds.push(wk);
      arr.splice(1, 0, arr.pop());
    }
    return rounds.concat(rounds.map(wk => wk.map(([a, b]) => [b, a]))); // 더블 라운드로빈
  }

  // ---------- 승강제: 1부·2부·3부 리그(각 6팀). 사람 구단은 3부에서 시작 ----------
  // 팀파이트 매니저(아마추어 → 세미프로 → 프로 2부 → 1부 → 세계 대회)와 유럽 지역 리그(1부 꼴찌가 2부 상위팀과 승강전)를 참고:
  // 해마다 아래 리그 1위는 직행 승격, 위 리그 꼴찌는 직행 강등, 아래 리그 2위와 위 리그 5위는 승강전(3판 2선승). 천하제일전은 1부만
  G.DIVS = 3;
  G.DIV_NAMES = { 1: '1부 리그', 2: '2부 리그', 3: '3부 리그' };
  G.DIV_TIER = { 1: 54, 2: 48, 3: 42 };        // AI 선수 생성 기준(여기에 0~8)
  G.DIV_PAY = { 1: 1, 2: 0.75, 3: 0.55 };      // 스폰서·상금·경기 수당·AI 지원금 배율
  G.divOf = t => t.div || 1;
  G.divTeams = (st, d) => st.teams.filter(t => G.divOf(t) === d);
  G.myDiv = st => { const t = G.humanTeam ? G.humanTeam(st) : null; return t ? G.divOf(t) : 1; };
  G.divPay = t => G.DIV_PAY[G.divOf(t)] || 1;
  // 리그마다 더블 라운드로빈을 만들고 같은 주끼리 합친다(모든 리그가 같은 주에 경기)
  function divSchedule(st, rng) {
    const per = [];
    for (let d = 1; d <= G.DIVS; d++) { const ids = G.divTeams(st, d).map(t => t.id); if (ids.length >= 2) per.push(roundRobin(rng ? ids.sort(() => rng() - 0.5) : ids)); }
    const n = Math.max(0, ...per.map(s => s.length));
    return Array.from({ length: n }, (_, w) => per.flatMap(s => s[w] || []));
  }
  G.divSchedule = divSchedule;
  // 한 해 순위(승강 판정): 스플릿 포인트 → 여름 정규 순위
  G.annualRank = function (st, d) {
    const sum = (st.honors || []).find(h => h.season === st.season && h.kind === 'summer' && (h.div || 1) === d), tab = sum && sum.table || [];
    return G.divTeams(st, d).slice().sort((a, b) => (st.points[b.id] || 0) - (st.points[a.id] || 0) || ((tab.indexOf(a.id) + 99) % 99) - ((tab.indexOf(b.id) + 99) % 99)).map(t => t.id);
  };
  // 12-14 GPT 28차(팀파이트 매니저 기준 난이도): 상대 선수 능력 보정(ai ±5)은 없앰. 난이도 = 우리 시작 선수단·시작 예산(+ P1 에서 상대 감독 판단력)
  // start: 사람 구단 시작 선수 종합에 더할 값(보통 주전 평균 약 47 = 3부 중위권), budget: 시작 예산
  // 난이도(GPT 28차): 숨은 능력 보정 없음. 시작 전력·예산 + AI 판단력(judge = [1부, 2부, 3부] 밴픽 분석 수준 0~1: 0 = 선수 숙련만, 0~1 = 메타 일부·경험 상성, 1 = 메타·상성·상대 주력 분석)
  G.DIFFICULTY = { easy: { label: '쉬움', ai: 0, start: 2.2, budget: 2500, judge: [1, 0.5, 0] }, normal: { label: '보통', ai: 0, start: 0, budget: 1750, judge: [1, 0.6, 0.3] }, hard: { label: '어려움', ai: 0, start: -1.3, budget: 1500, judge: [1, 0.85, 0.6] } };
  // AI 감독 성향 7종(구단 id·이름 해시로 고정, 저장 안 바꿈): 밴픽 가중치(meta 메타, counter 상성, opp 상대 주력 견제, mast 우리 선수 숙련)와 선호 전술
  G.AI_STYLES = [
    { id: 'meta', label: '메타 추종', desc: '이번 시즌 승률 높은 영웅을 먼저 챙김', meta: 1.4, counter: 0.8, opp: 1, mast: 1 },
    { id: 'counter', label: '상성 연구', desc: '상대 픽에 맞서는 영웅을 고름', meta: 0.8, counter: 1.6, opp: 1, mast: 1 },
    { id: 'comfort', label: '장인 중용', desc: '선수가 잘 다루는 영웅을 고집', meta: 0.6, counter: 0.8, opp: 0.8, mast: 1.35 },
    { id: 'deny', label: '견제', desc: '상대 주력 영웅을 밴으로 묶음', meta: 1, counter: 1, opp: 1.7, mast: 1 },
    { id: 'aggro', label: '공격 지향', desc: '돌진 전술을 즐겨 씀', meta: 1, counter: 1, opp: 1, mast: 1, tac: 'dive' },
    { id: 'macro', label: '운영 지향', desc: '공성·견제 전술을 즐겨 씀', meta: 1, counter: 1, opp: 1, mast: 1, tac: 'siege' },
    { id: 'balanced', label: '균형', desc: '특별한 버릇 없음', meta: 1, counter: 1, opp: 1, mast: 1 },
  ];
  G.aiStyle = t => G.AI_STYLES[G.hashStr('sty:' + t.id + ':' + t.name) % G.AI_STYLES.length];
  G.aiJudge = (st, t) => t.human ? (G.HUMAN_DRAFT_LV ?? 1) : ((G.DIFFICULTY[st.difficulty] || G.DIFFICULTY.normal).judge || [1, 0.5, 0])[G.divOf(t) - 1] ?? 0;
  // 밴픽 정보: 판단력 k 만큼(0이면 없음). 리그 자동 경기와 사람 밴픽 화면의 AI가 같은 함수를 씀
  G.aiIntel = function (st, t, oppId) {
    const k = G.aiJudge(st, t); if (!(k > 0)) return null;
    const I = G.draftIntel(st, oppId), o = k >= 1 ? Object.assign({}, I, { k: 1 }) : { k, meta: Object.fromEntries(Object.entries(I.meta).map(([h, v]) => [h, v * k])), oppUse: Object.fromEntries(Object.keys(I.oppUse).map(h => [h, 0])) };
    o.sty = t.human ? null : G.aiStyle(t); return o;
  };
  // 사람 구단 시작 선수단(보통): 에이스·즉시 전력·유망주·넓은 숙련 후보·고잠재 신인. 종합을 정확히 맞춰 시드마다 난이도 편차가 크지 않게
  G.START_PLAN = [{ ov: 52, age: 22 }, { ov: 47, age: 21 }, { ov: 43, age: 19, pot: 20 }, { ov: 42, age: 24, wide: 1 }, { ov: 38, age: 18, pot: 28 }];
  // 저장 변환(12-13 3대3 개편): 예전 5대5 저장은 로스터 앞 3명(사람) / 상위 3명(AI)이 자동으로 주전. 초과 선수는 방출하지 않는다.
  // 주급 기준(econBase)은 주전 주급 합으로 잡혀 있어 3명 기준으로 줄인다. 다시보기는 저장된 스펙(5명)을 그대로 재생한다.
  G.migrate = function (st) {
    if (st && st.players) { for (const id in st.players) G.mergeSense(st.players[id]); for (const t of st.teams || []) for (const id in (t.train || {})) if (t.train[id] && t.train[id].focus === 'sense') t.train[id].focus = 'team'; } // 12-15 판단력 → 팀워크
    // 12-14 개편: 모든 시리즈 BO3(결승 BO5)+하드 피어리스. 예전 저장은 진행 중인 시리즈가 없을 때 켜고(있으면 그 주가 끝난 뒤 endWeek 에서), 지난 단판 결과는 그대로(시리즈 1:0과 같음)
    if (st && Array.isArray(st.teams) && st.bo3 == null && !st.series) { st.bo3 = 1; (st.news = st.news || []).push({ week: st.week, text: '경기 규칙 개편: 이번 주부터 모든 경기가 3판 2선승(결승 5판 3선승)과 하드 피어리스로 바뀝니다. 앞 세트에서 양 팀이 고른 영웅은 그 시리즈 동안 다시 고를 수 없습니다.' }); }
    if (!st || !Array.isArray(st.teams) || st.teamSize === TEAM_SIZE) return st;
    if (st.econBase) st.econBase *= TEAM_SIZE / 5;
    st.teamSize = TEAM_SIZE;
    (st.news = st.news || []).push({ week: st.week, text: `리그 개편: 3대3 경기로 바뀝니다. 각 구단은 주전 ${TEAM_SIZE}명이 출전하고 나머지는 후보입니다(로스터 순서 앞 ${TEAM_SIZE}명)` });
    return st;
  };
  G.newLeague = function ({ teamName, seed, humans = 1, teamCount = 6 * G.DIVS, teamColor, mark, shape, emblem, difficulty = 'normal' }) {
    seed = seed ?? Math.floor(Math.random() * 1e9);
    const rng = G.makeRng(seed);
    const usedN = new Set(), usedT = new Set(teamName ? [teamName] : []);
    { const em = emblem && G.EMBLEMS && G.EMBLEMS.find(e => e.key === emblem); if (em) usedT.add('\u0000 ' + em.ko); } // 사람 구단이 고른 문장 별명은 AI 구단 이름에 쓰지 않음(같은 문장 두 개 방지)
    const st = { version: 1, teamSize: TEAM_SIZE, bo3: 1, seed, season: 1, week: 0, teams: [], players: {}, schedule: [], results: [], news: [], rngState: seed, difficulty };
    const aiCols = G.TEAM_COLORS.filter(c => c !== teamColor), aiOff = (G.DIFFICULTY[difficulty] || G.DIFFICULTY.normal).ai;
    for (let i = 0; i < teamCount; i++) {
      const human = i < humans, div = G.DIVS - Math.floor(i / 6); // t0~t5 3부(사람은 여기서 시작), t6~t11 2부, t12~t17 1부
      const t = {
        id: 't' + i, name: i === 0 && teamName ? teamName : G.makeTeamName(rng, usedT), color: i === 0 && teamColor ? teamColor : (teamColor ? aiCols[(i - 1) % aiCols.length] : G.TEAM_COLORS[i % G.TEAM_COLORS.length]),
        mark: i === 0 ? mark : undefined, shape: i === 0 ? shape : ['shield', 'round', 'banner'][i % 3], emblem: i === 0 && emblem ? emblem : undefined, // emblem: 문장 상징 키(looks.js) 또는 'letter'
        human, div, budget: Math.round(2500 * G.DIV_PAY[div]), tactic: 'balanced', roster: [], train: {}, w: 0, l: 0, kd: 0, towers: 0,
      };
      const D = G.DIFFICULTY[difficulty] || G.DIFFICULTY.normal;
      if (human) t.budget = D.budget ?? 1750;
      // 역할별 한 명씩 + 랜덤 1명
      const roles = ['TANK', 'FIGHTER', 'ASSASSIN', 'MARKSMAN', 'MAGE', 'SUPPORT'];
      const skip = roles[Math.floor(rng() * roles.length)]; // 5명: 역할 하나를 무작위로 비운다
      const plan = human ? G.START_PLAN.slice().sort(() => rng() - 0.5) : null; // 계획(에이스·유망주…)을 역할에 무작위로 나눠 줌
      for (const r of roles) {
        if (r === skip) continue;
        if (human) { const pl = plan.pop(), p = makePlayer(rng, usedN, pl.ov, r); fitStart(p, pl, D.start || 0, rng); p.teamId = t.id; st.players[p.id] = p; t.roster.push(p.id); continue; }
        const tier = G.DIV_TIER[div] + aiOff + ri(rng, 0, 8); // 아래 리그일수록 약하다
        const p = makePlayer(rng, usedN, tier, r); p.teamId = t.id; st.players[p.id] = p; t.roster.push(p.id);
      }
      // 사람 구단은 종합이 높은 순으로 정렬(앞 3명이 주전)(포지션은 숙련 분포일 뿐 출전 제약이 아님)
      if (human) t.roster.sort((a, b) => G.overall(st.players[b]) - G.overall(st.players[a]));
      st.teams.push(t);
    }
    for (let i = 0; i < 30; i++) { const p = makePlayer(rng, usedN, ri(rng, 32, 46)); st.players[p.id] = p; } // 리그 시작 자유계약 선수는 주전보다 약하다(후보감)
    st.phase = 'spring'; st.points = {};
    st.schedule = divSchedule(st, rng); st.regLen = st.schedule.length;
    dealSponsors(st);
    st.news.push({ week: 0, text: `시즌 ${st.season} 봄 시즌 개막 · ${G.DIVS}개 리그 ${st.teams.length}개 구단 · 정규 ${st.regLen}주` });
    st.guide = { on: true };
    G.setGoals(st);
    return st;
  };

  // 구단주 목표(시즌마다): 개막 때 우리 구단 전력 순위로 정한다. 이루면 다음 시즌 개막 때 지원금
  G.GOALS = {
    worlds: { text: '천하제일전 진출', reward: 2500 },
    playoff: { text: '봄·여름 중 한 번 이상 플레이오프 진출(정규 4위 안)', reward: 1500 },
    top5: { text: '봄·여름 정규 시즌 합계 승률 40% 이상', reward: 1000 },
    promote: { text: '윗리그 승격(정규 1위 직행 또는 승강전 승리)', reward: 2000 },
    stay: { text: '1부 잔류(최하위 강등·승강전 패배 피하기)', reward: 1500 }
  };
  G.setGoals = function (st) {
    const str = t => G.starters(st, t).reduce((a, p) => a + G.overall(p), 0);
    for (const t of st.teams) if (t.human) {
      const d = G.divOf(t), order = G.divTeams(st, d).sort((a, b) => str(b) - str(a)).map(x => x.id), r = order.indexOf(t.id);
      const kind = d === 1 ? (r <= 1 ? 'worlds' : r <= 3 ? 'playoff' : 'stay') : (r <= 1 ? 'promote' : r <= 3 ? 'playoff' : 'top5');
      t.goal = { season: st.season, kind, rank: r + 1, div: d };
    }
  };
  // 시즌이 끝났을 때 목표 판정 (이번 시즌 기록만 본다)
  G.goalMet = function (st, t) {
    const g = t.goal; if (!g || g.season !== st.season) return null;
    const hs = (st.honors || []).filter(h => h.season === st.season), pos = k => { const h = hs.find(h => h.kind === k); return h && h.table ? h.table.indexOf(t.id) : -1; };
    const best = Math.min(...['spring', 'summer'].map(pos).filter(x => x >= 0), 99);
    if (g.kind === 'worlds') return hs.some(h => h.kind === 'worlds' && (h.entrants || []).includes(t.id));
    if (g.kind === 'playoff') return best <= 3;
    const P = st.promo || { up: [], down: [], po: [] };
    if (g.kind === 'promote') return P.up.includes(t.id) || P.po.some(p => p.lower === t.id && p.winner === t.id);
    if (g.kind === 'stay') return !P.down.includes(t.id) && !P.po.some(p => p.upper === t.id && p.winner && p.winner !== t.id);
    const rs = (st.results || []).filter(r => r.season === st.season && ['spring', 'summer'].includes(r.phase || 'spring') && !r.series && (r.a === t.id || r.b === t.id));
    return rs.length > 0 && rs.filter(r => r.winner === t.id).length / rs.length >= 0.4;
  };

  G.team = (st, id) => st.teams.find(t => t.id === id) || (st.world && st.world.teams.find(t => t.id === id));
  // 온라인 모드(G.onlineUid)에서는 로그인한 사람이 맡은 구단, 없으면 undefined
  G.humanTeam = st => G.onlineUid ? st.teams.find(t => t.human && t.owner === G.onlineUid) : st.teams.find(t => t.human);
  G.freeAgents = st => Object.values(st.players).filter(p => !p.teamId && !p.retired);
  G.weekRng = (st, salt) => G.makeRng((st.seed ^ G.hashStr(`${st.season}-${st.week}-${salt}${st.salt ? '-' + st.salt : ''}`)) >>> 0); // 온라인: st.salt = 마감 때 모인 준비 내용의 해시(누구도 미리 결과를 계산할 수 없게)

  // 출전 선수 3명: 로스터 앞 3명(사람), AI는 능력·컨디션순
  G.starters = function (st, team) {
    const ps = team.roster.map(id => st.players[id]);
    if (team.human) return ps.slice(0, TEAM_SIZE);
    return ps.sort((a, b) => (G.overall(b) + b.condition * 0.15) - (G.overall(a) + a.condition * 0.15))
      .slice(0, TEAM_SIZE);
  };

  // ---------- 밴픽 ----------
  // 3대3(12-13 확정, GPT 순서): 밴 B R B R, 픽 B R R B B R
  G.DRAFT_ORDER = [
    ['ban', 0], ['ban', 1], ['ban', 0], ['ban', 1],
    ['pick', 0], ['pick', 1], ['pick', 1], ['pick', 0], ['pick', 0], ['pick', 1],
  ];
  G.newDraft = (o = {}) => ({ step: 0, bans: [[], []], picks: [[], []], ...(o.order ? { order: o.order } : {}), ...(o.locked && o.locked.length ? { locked: o.locked } : {}) });
  G.draftTaken = d => new Set([...d.bans[0], ...d.bans[1], ...d.picks[0], ...d.picks[1], ...(d.locked || [])]);
  G.stepOf = d => (d.order || G.DRAFT_ORDER)[d.step]; // 세트마다 순서가 다를 수 있음(BO5 4세트 1밴·5세트 밴 없음)
  // 하드 피어리스 세트별 밴 수(12-14 개발자 결정 = GPT 27차): 1~3세트 팀당 2밴, 4세트 팀당 1밴, 5세트 밴 없음(남은 6명을 나눠 고름)
  G.draftOrderFor = set => set <= 3 ? G.DRAFT_ORDER : set === 4 ? [['ban', 0], ['ban', 1], ...G.DRAFT_ORDER.filter(x => x[0] === 'pick')] : G.DRAFT_ORDER.filter(x => x[0] === 'pick');

  // prefs: { bans: [heroId...], picks: [heroId...] } 사람이 미리 정한 우선순위. 남아 있는 첫 영웅을 고르고, 없으면 AI 판단
  // ctx: { st, oppId } 있으면 AI 코치가 경험을 쓴다: 이번 시즌 메타(승률), 상대가 자주 쓰는 영웅 견제, 경기로 익힌 상성(약하게·불완전하게)
  G.draftIntel = function (st, oppId) {
    const meta = {}, oppUse = {};
    const hs = G.heroStats(st, st.season);
    for (const h of G.HEROES) { const o = hs[h.id]; meta[h.id] = o.picks >= 4 ? (o.wins / o.picks - 0.5) : 0; oppUse[h.id] = 0; }
    for (const r of st.results) {
      if (r.season !== st.season || !r.specA) continue;
      const sp = r.a === oppId ? r.specA : r.b === oppId ? r.specB : null;
      if (sp) sp.picks.forEach(p => { if (p.heroId in oppUse) oppUse[p.heroId]++; });
    }
    return { meta, oppUse };
  };
  G.aiDraftAction = function (d, side, myPlayers, oppPlayers, rng, prefs, intel) {
    const [kind] = G.stepOf(d);
    const taken = G.draftTaken(d);
    const avail = G.HEROES.filter(h => !taken.has(h.id));
    const wish = prefs && (kind === 'ban' ? prefs.bans : prefs.picks);
    if (wish) { const w = wish.find(id => !taken.has(id) && G.HERO_BY_ID[id]); if (w) return w; }
    if (kind === 'ban') {
      // 상대가 가장 잘 다루는 영웅을 견제
      let best = null, bs = -1;
      for (const h of avail) {
        let s = Math.max(...oppPlayers.map(p => G.mastery(p, h.id))) + rng() * 15 - Math.max(0, Math.max(...myPlayers.map(p => G.mastery(p, h.id))) - 60) * 1.2; // 우리 에이스 영웅은 밴하지 않음
        if (intel) { const Y = intel.sty || {}; s += Math.min(4, intel.oppUse[h.id]) * 9 * (Y.opp || 1) + intel.meta[h.id] * 70 * (Y.meta || 1); } // 상대 주력·메타 영웅 견제(성향 가중)
        if (s > bs) { bs = s; best = h; }
      }
      return best.id;
    }
    const mine = d.picks[side].map(id => G.HERO_BY_ID[id]);
    const front = mine.filter(h => G.ROLES[h.role].front).length;
    const heal = mine.some(h => h.role === 'SUPPORT');
    const ranged = mine.filter(h => !G.ROLES[h.role].front).length;
    // 이미 고른 영웅을 맡을 선수를 빼고, 남은 선수 중 가장 잘 다루는 사람 기준으로 본다
    const used = new Set(d.picks[side].length ? G.bestAssign(myPlayers, d.picks[side]).slice(0, d.picks[side].length) : []);
    const free = myPlayers.filter(p => !used.has(p.id));
    let best = null, bs = -1e9;
    for (const h of avail) {
      const m = Math.max(...(free.length ? free : myPlayers).map(p => G.mastery(p, h.id)));
      let s = m + rng() * 12;
      if (intel) {
        const Y = intel.sty || {};
        if (Y.mast && Y.mast !== 1) s += (m - 50) * (Y.mast - 1); // 장인 중용: 숙련 차이를 더 크게 봄
        s += intel.meta[h.id] * 50 * (Y.meta || 1);
        const foe = d.picks[1 - side];
        if (G.COUNTER) for (const f of foe) s += G.COUNTER[h.id][f] * 4 * (0.5 + rng()) * (Y.counter || 1) * (intel.k ?? 1); // 경험으로 아는 상성, 확신은 없음
      }
      const isFront = G.ROLES[h.role].front;
      const cap = Math.ceil(myPlayers.length * 0.6); // 5명 3, 3명 2: 한쪽 거리로 쏠리지 않게
      if (isFront && front >= cap) s -= 40;
      if (!isFront && ranged >= cap) s -= 40;
      if (h.role === 'SUPPORT' && heal) s -= 25;
      if (h.role === 'TANK' && !mine.some(x => x.role === 'TANK')) s += 8;
      if (s > bs) { bs = s; best = h; }
    }
    return best.id;
  };

  // 영웅-선수 최적 배정 (5! = 120 순열)
  G.bestAssign = function (players, heroIds) {
    let best = null, bs = -1;
    const perm = (arr, k = 0) => {
      if (k === arr.length) {
        const s = arr.reduce((a, pi, i) => a + G.mastery(players[pi], heroIds[i]), 0);
        if (s > bs) { bs = s; best = [...arr]; }
        return;
      }
      for (let i = k; i < arr.length; i++) { [arr[k], arr[i]] = [arr[i], arr[k]]; perm(arr, k + 1); [arr[k], arr[i]] = [arr[i], arr[k]]; }
    };
    perm(players.map((_, i) => i));
    return best.map(pi => players[pi].id); // heroIds[i] 를 맡을 선수 id
  };

  // AI 전술: 조합에 맞는 전술을 기본으로, 상대가 최근에 쓴 전술을 알면 가끔 그 상성을 고른다
  G.aiTactic = function (heroIds, rng, oppLast, sty) {
    const hs = heroIds.map(id => G.HERO_BY_ID[id]);
    if (sty && sty.tac && rng() < 0.4) return sty.tac; // 성향 선호 전술
    const ranged = hs.filter(h => !G.ROLES[h.role].front).length;
    const divers = hs.filter(h => h.role === 'ASSASSIN' || h.role === 'FIGHTER').length;
    if (oppLast && oppLast !== 'balanced' && rng() < 0.35) return Object.keys(G.TAC_EDGE).find(k => G.TAC_EDGE[k] === oppLast);
    if (ranged >= Math.ceil(hs.length * 0.6) && rng() < 0.5) return 'poke';
    if (divers >= 2 && rng() < 0.5) return 'dive';
    return ['balanced', 'siege', 'balanced', 'poke', 'dive'][Math.floor(rng() * 5)];
  };

  G.buildSpec = function (st, team, heroIds, assign, tactic, bans) {
    return {
      name: team.name, color: team.color, tactic, patch: st.patch || {}, bans: bans || [],
      picks: heroIds.map((hid, i) => ({ heroId: hid, player: st.players[assign[i]] })),
    };
  };

  // AI끼리 전체 밴픽 → 스펙
  G.autoMatchSpecs = function (st, ta, tb, rng, prefsA, prefsB, dopt) {
    prefsA = prefsA || ta.prefs; prefsB = prefsB || tb.prefs;
    const pa = G.starters(st, ta), pb = G.starters(st, tb);
    const intelA = G.aiIntel(st, ta, tb.id), intelB = G.aiIntel(st, tb, ta.id); // 아래 리그 AI는 상대 분석·메타 파악이 약하다(난이도별 judge)
    const d = G.newDraft(dopt), ord = d.order || G.DRAFT_ORDER;
    while (d.step < ord.length) {
      const [kind, side] = ord[d.step];
      const id = G.aiDraftAction(d, side, side ? pb : pa, side ? pa : pb, rng, side ? prefsB : prefsA, side ? intelB : intelA);
      d[kind === 'ban' ? 'bans' : 'picks'][side].push(id); d.step++;
    }
    return {
      draft: d,
      a: G.buildSpec(st, ta, d.picks[0], G.bestAssign(pa, d.picks[0]), ta.human ? ta.tactic : G.aiTactic(d.picks[0], rng, tb.lastTac, G.aiStyle(ta)), d.bans[0]),
      b: G.buildSpec(st, tb, d.picks[1], G.bestAssign(pb, d.picks[1]), tb.human ? tb.tactic : G.aiTactic(d.picks[1], rng, ta.lastTac, G.aiStyle(tb)), d.bans[1]),
    };
  };

  // ---------- 경기 결과 반영 ----------
  G.applyResult = function (st, ta, tb, res, specA, specB, matchSeed, setInfo) {
    const snapA = slimSpec(specA), snapB = slimSpec(specB); // 능력치 변화 전에 저장
    const win = res.winner === 0 ? ta : tb, lose = res.winner === 0 ? tb : ta;
    ta.lastTac = specA.tactic; tb.lastTac = specB.tactic; // 상대 분석용: 최근에 쓴 전술
    const po = G.isPlayoffWeek(st), B3 = !!(st.bo3 && setInfo), K = B3 ? G.SET_K : 1; // BO3: 승패·수당은 시리즈 끝에 한 번(G.finishSeries), 세트마다 숙련·컨디션 변화는 K배
    if (!po && !B3) {
      win.w++; lose.l++;
      ta.kd += res.teams[0].kills - res.teams[1].kills; tb.kd += res.teams[1].kills - res.teams[0].kills;
      ta.towers += res.teams[0].towers; tb.towers += res.teams[1].towers;
    }
    if (!po && B3) { win.sw = (win.sw || 0) + 1; lose.sl = (lose.sl || 0) + 1;
      ta.kd += res.teams[0].kills - res.teams[1].kills; tb.kd += res.teams[1].kills - res.teams[0].kills; ta.towers += res.teams[0].towers; tb.towers += res.teams[1].towers; }
    if (!B3) win.budget += Math.round(G.MATCH_PAY[0] * G.divPay(win)) + (G.sponsorOf(win).win || 0); if (!B3) lose.budget += Math.round(G.MATCH_PAY[1] * G.divPay(lose));
    // MVP: 승리팀에서 (K*3 + A*1.5 - D*1.5 + 딜/1000)
    let mvp = null, ms = -1e9;
    for (const h of res.heroes) {
      const p = st.players[h.playerId]; if (!p) continue;
      p.season.games++; p.season.k += h.k; p.season.d += h.d; p.season.a += h.a;
      const hr = (p.season.h = p.season.h || {})[h.heroId] || (p.season.h[h.heroId] = [0, 0]); hr[0]++; if (h.team === res.winner) hr[1]++;
      const own = G.team(st, p.teamId);
      { const m0 = G.mastery(p, h.heroId); p.mastery[h.heroId] = Math.min(99, m0 + K * 1.5 * (1 + (own ? G.facLv(own, 'lab') : 0) * 0.3) * Math.max(0.03, (100 - m0) / 60)); } // 높을수록 덜 오름
      const led = res.heroes.some(o => o !== h && o.team === h.team && (st.players[o.playerId]?.traits || []).includes('leader'));
      p.condition = clamp(p.condition - K * (((p.traits || []).includes('steady') ? 3 : 6) - (led ? 2 : 0)), 0, 100);
      const sc = h.k * 3 + h.a * 1.5 - h.d * 1.5 + h.dmg / 1000;
      if (h.team === res.winner && sc > ms) { ms = sc; mvp = h; }
      if (B3) { const acc = (st.serAcc = st.serAcc || {}), key = [ta.id, tb.id].sort().join('|'), o = acc[key] || (acc[key] = {}); o[h.playerId] = +((o[h.playerId] || 0) + sc).toFixed(2); } // 시리즈 MVP 점수(세트 합)
    }
    if (!B3) for (const h of res.heroes) G.matchXp(st, st.players[h.playerId]); // 예전 단판: 경기당 한 번
    if (mvp && !B3) st.players[mvp.playerId].season.mvp++; // BO3: rec.mvp = 세트 MVP(기록만), 시즌 MVP 횟수는 시리즈 MVP(G.finishSeries)로
    const rec = {
      season: st.season, phase: G.phaseOf(st), week: st.week, a: ta.id, b: tb.id, winner: win.id, seed: matchSeed, playoff: po || undefined,
      score: [res.teams[0].kills, res.teams[1].kills], towers: [res.teams[0].towers, res.teams[1].towers],
      minutes: +(res.ticks / G.TPS / 60).toFixed(1), reason: res.reason, mvp: mvp ? mvp.playerId : null,
      specA: snapA, specB: snapB, tacticLog: res.tacticLog || [], fm: res.fm && res.fm.rv && G.fmByRv(res.fm.rv) === res.fm ? res.fm.rv : res.fm && res.fm.W !== 1200 ? res.fm : undefined, // 등록된 형식은 이름만(저장 크기: 형식 통째는 세트당 약 0.85KB). 12-14 야간: 넥서스 전장(W 1200)도 이름을 남김 — 예전엔 빠져서 다시보기가 '지금 기본 형식'으로 돌았음
      set: setInfo ? setInfo.set : undefined, series: setInfo ? setInfo.series : undefined,
      best: B3 ? setInfo.best : undefined, end: B3 && setInfo.end ? 1 : undefined, // best = 몇 판 승부, end = 시리즈 마지막 세트
    };
    // 문서 크기(온라인 1MB 한도): 다시보기 스냅샷은 사람 구단 경기·1부 플레이오프·선발전·천하제일전만 남기고, 나머지는 통계에 쓰는 픽·밴·전술만
    if (!(ta.human || tb.human || G.phaseOf(st) === 'qual' || G.phaseOf(st) === 'worlds' || (po && G.divOf(ta) === 1))) {
      const mini = s => ({ tactic: s.tactic, bans: s.bans, picks: s.picks.map(p => ({ heroId: p.heroId, playerId: p.playerId })) });
      rec.specA = mini(snapA); rec.specB = mini(snapB); rec.mini = true; delete rec.tacticLog; delete rec.fm; // 다시보기가 없는 기록은 형식도 필요 없음
    }
    st.results.push(rec);
    return rec;
  };
  // 저장 크기 상한(BO3로 세트가 2.5배 → 온라인 문서 1MB 한도): 상태가 LIMIT 바이트를 넘으면 오래된 정규 리그 다시보기부터 통계용 기록(mini)으로 줄인다.
  // 상태만 보고 정하므로 온라인 모든 참가자가 같은 결과를 얻는다
  G.SAVE_LIMIT = 760 * 1024;
  G.trimReplays = function (st) {
    const enc = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null, bytes = () => enc ? enc.encode(JSON.stringify(st)).length : JSON.stringify(st).length * 1.1;
    let size = bytes(); if (size <= G.SAVE_LIMIT) return 0;
    const mini = s => ({ tactic: s.tactic, bans: s.bans, picks: s.picks.map(p => ({ heroId: p.heroId, playerId: p.playerId })) });
    let n = 0;
    for (const r of st.results) {
      if (r.mini || r.playoff || !r.specA || !r.specA.picks || !r.specA.picks[0] || !r.specA.picks[0].player) continue;
      const before = JSON.stringify(r).length;
      r.specA = mini(r.specA); r.specB = mini(r.specB); r.mini = true; delete r.tacticLog; delete r.fm; n++;
      size -= (before - JSON.stringify(r).length) * 1.05;
      if (size <= G.SAVE_LIMIT * 0.92) break;
    }
    return n;
  };
  // 다시보기용 스냅샷: 경기 당시 능력치를 그대로 저장해 같은 시드로 똑같이 재생
  function slimSpec(s) {
    return {
      name: s.name, color: s.color, tactic: s.tactic, bans: s.bans || [],
      patch: Object.fromEntries(s.picks.filter(p => s.patch && s.patch[p.heroId]).map(p => [p.heroId, s.patch[p.heroId]])),
      picks: s.picks.map(p => ({
        heroId: p.heroId, playerId: p.player.id,
        player: { id: p.player.id, name: p.player.name, mech: p.player.mech, sense: p.player.sense ?? p.player.team, team: p.player.team, condition: p.player.condition, traits: p.player.traits || [], mastery: { [p.heroId]: p.player.mastery && p.player.mastery[p.heroId] } }, // 경기가 읽는 값 그대로(없으면 비움): 예전엔 G.mastery(만능 특성 40)를 넣어 조준·궁극기 게이지(없으면 25)와 달라 다시보기가 어긋났음(12-14 야간)
      })),
    };
  }
  G.fmByRv = rv => [G.FORMAT_ARENA, G.FORMAT_ARENA_L, G.FORMAT_FIELD, G.FORMAT_BO3, G.FORMAT_K2].find(f => f && f.rv === rv); // 규칙 버전 이름 → 형식(새 형식을 만들면 여기에 추가, 이미 저장된 이름의 값은 바꾸지 말 것)
  G.replaySim = rec => new G.Sim(rec.specA, rec.specB, rec.seed, { tacticLog: rec.tacticLog, fm: typeof rec.fm === 'string' ? G.fmByRv(rec.fm) : rec.fm });

  // 재생용: 저장된 결과로 같은 경기 다시 만들기 (선수 능력치는 경기 당시 스냅샷이 아니라 현재값이므로 정확 재현은 snap 필요)
  // 12-14 P1·P2: 사람 구단의 '코치 맡김' 제거(개발자 11번). 기본은 고른 훈련(두 능력치에 나눠 쌓음), 예전 저장의 auto 도 고른 훈련으로 본다
  G.TRAIN_OPTIONS = { all: '고른 훈련', mech: '피지컬', team: '팀워크', hero: '영웅 숙련', rest: '휴식' };
  G.autoPlan = p => p.condition < 55 ? { focus: 'rest' } : { focus: ['mech', 'team'].sort((a, b) => p[a] - p[b])[0] }; // 시험 코드(?coach=1·측정 도구)용
  G.planOf = (t, id, p) => { const pl = t.train[id]; if (!pl || pl.focus === 'auto') return t.human && G.HUMAN_AUTO_TRAIN ? G.autoPlan(p) : { focus: 'all' }; return pl; };
  // 훈련 성장 공식(주간 정산 endWeek 와 훈련 화면 미리보기 trainRange 가 같이 쓴다). R = 무작위 배수: 능력치 0.6~1.4, 영웅 숙련 3~7
  // 주간 훈련 경험치(한 능력치에 집중했을 때). R = 무작위 배수 0.8~1.2
  G.statGain = function (st, t, p, R) {
    const tr = p.traits || [];
    const mentored = p.age <= 22 && t.roster.some(o => o !== p.id && (st.players[o].traits || []).includes('mentor'));
    return G.GROW.week * G.growK(st, p) * (1 + G.facLv(t, 'train') * 0.1) * (mentored ? 1.15 : 1) * R * (0.7 + p.condition / 300) * (tr.includes('grower') ? 1.4 : 1) * (tr.includes('lazy') ? 0.65 : 1);
  };
  // 계획별 능력치 경험치 {mech, team}. 능력치가 셋 → 둘이 되어 한 능력치 훈련의 종합 상승이 1/3 → 1/2 로 커지므로 2/3 배(예전 성장 속도 유지)
  G.planXp = (st, t, p, plan, R) => { const g = G.statGain(st, t, p, R), o = { mech: 0, team: 0 };
    if (plan.focus in o) o[plan.focus] = g * 2 / 3; else if (plan.focus === 'all') for (const k in o) o[k] = g * G.GROW.all; else if (plan.focus === 'hero') o.team = g * G.GROW.heroSense * 2 / 3; return o; };
  G.heroGainTo = (t, m0, R) => Math.min(99, m0 + R * (1 + G.facLv(t, 'lab') * 0.3) * Math.max(0.03, (100 - m0) / 60));
  G.condAfter = (t, p, plan) => clamp(p.condition + (plan.focus === 'rest' ? 18 + G.facLv(t, 'dorm') * 4 : 2 + G.facLv(t, 'dorm')), 0, 100);
  // 훈련 화면 미리보기: 같은 공식에 무작위 배수의 양끝을 넣은 범위. 상태·난수는 건드리지 않는다
  G.trainRange = function (st, t, p, plan) {
    const cond = G.condAfter(t, p, plan);
    if (plan.focus === 'rest') return { cond };
    if (plan.focus === 'hero') { const hid = plan.hero || G.topHeroes(p, 1)[0]?.[0]; if (!hid) return { cond }; const m0 = G.mastery(p, hid);
      return { cond, hero: hid, lo: G.heroGainTo(t, m0, 3) - m0, hi: G.heroGainTo(t, m0, 7) - m0 }; }
    return { cond, stat: plan.focus, lo: G.statGain(st, t, p, 0.8) * (plan.focus === 'all' ? G.GROW.all : 1), hi: G.statGain(st, t, p, 1.2) * (plan.focus === 'all' ? G.GROW.all : 1) }; // 경험치(100 = +1)
  };

  // ---------- 주간 진행 (경기 후) ----------
  G.endWeek = function (st) {
    if (st.bo3 == null && !st.series) { st.bo3 = 1; st.news.push({ week: st.week, text: '경기 규칙 개편: 다음 주부터 모든 경기가 3판 2선승(결승 5판 3선승)과 하드 피어리스로 바뀝니다.' }); } // 예전 저장이 시리즈 도중이었으면 여기서 켬
    const rng = G.weekRng(st, 'train');
    { const ef = G.econF(st); for (const t of st.teams) t._ef = ef; }
    const news = [];
    // 사람 구단 경기 결과를 소식에 (시리즈는 마지막 세트 기준)
    for (const t of st.teams) if (t.human) {
      const rs = st.results.filter(r => r.season === st.season && r.phase === G.phaseOf(st) && r.week === st.week && (r.a === t.id || r.b === t.id)), r = rs[rs.length - 1];
      if (!r) continue;
      const o = G.team(st, r.a === t.id ? r.b : r.a);
      if (o.human && r.winner !== t.id) continue; // 사람끼리 경기는 이긴 쪽 한 줄만
      const me0 = r.a === t.id ? 0 : 1, sc = r.series || r.score;
      news.push(o.human ? `${t.name} 승리 vs ${o.name} (${r.series ? '세트' : '처치'} ${sc[me0]}:${sc[1 - me0]})` : `${t.name} ${r.winner === t.id ? '승리' : '패배'} vs ${o.name} (${r.series ? '세트' : '처치'} ${sc[me0]}:${sc[1 - me0]})`);
    }
    for (const t of st.teams) {
      // 재정
      const pay = t.roster.reduce((a, id) => a + st.players[id].salary, 0);
      if (!t.sponsor && t.offers) t.sponsor = t.offers[0]; // 고르지 않으면 안정형
      t.budget += G.sponsorOf(t).weekly + (t.human || t.budget > 8000 ? 0 : Math.round(G.AI_SUBSIDY * (t._ef || 1) * G.divPay(t))) - pay - Object.keys(G.FACILITIES).reduce((a, k) => a + G.facLv(t, k) * G.FAC_UPKEEP, 0);
      if (t.human) { (t.hist = t.hist || []).push(t.budget); if (t.hist.length > 24) t.hist.shift(); } // 재정 탭 예산 추이(최근 24주)
      // AI 시설 투자: 공사비의 2배 이상 여유가 있으면 가장 낮은 시설부터
      if (!t.human) { const k = Object.keys(G.FACILITIES).sort((a, b) => G.facLv(t, a) - G.facLv(t, b))[0], lv = G.facLv(t, k); if (lv < G.FAC_COST.length && t.budget > G.FAC_COST[lv] * 2 + 1500 && aiCap(t) - G.FAC_UPKEEP - payOf(st, t) > 0) G.upgradeFacility(t, k); }
      // AI 훈련 계획
      if (!t.human) for (const id of t.roster) {
        const p = st.players[id];
        t.train[id] = p.condition < 55 ? { focus: 'rest' } : { focus: ['mech', 'team', 'team', 'hero'][Math.floor(rng() * 4)], hero: G.topHeroes(p, 1)[0]?.[0] };
      }
      for (const id of t.roster) {
        const p = st.players[id], plan = G.planOf(t, id, p);
        const before = G.overall(p), rr = 0.8 + rng() * 0.4;
        const xp = plan.focus === 'rest' ? null : G.planXp(st, t, p, plan, rr); // 공식은 G.statGain 하나(미리보기와 공용)
        const cond = G.condAfter(t, p, plan);
        p.condition = cond;
        if (plan.focus === 'hero') { const hid = plan.hero || G.topHeroes(p, 1)[0]?.[0]; if (hid) p.mastery[hid] = G.heroGainTo(t, G.mastery(p, hid), 3 + rng() * 4); }
        const up = [];
        if (xp) for (const k of ['mech', 'team']) if (xp[k] && G.addXp(p, k, xp[k])) up.push(k);
        if (G.overall(p) > p.potential) p.potential = G.overall(p); // 잠재력은 지금 종합보다 낮게 보이지 않게
        if (t.human && up.length) news.push({ text: `${p.name} 훈련 성과: ${up.map(k => ({ mech: '피지컬', team: '팀워크' })[k] + ' +1').join(', ')}${G.overall(p) > before ? ` (종합 ${before} → ${G.overall(p)})` : ''}`, tid: t.id }); // tid: 그 구단 감독에게만 보이는 소식
      }
      // AI 영입: 로스터가 적으면 보강, 이적 기간에는 주전보다 확실히 나은 자유계약 선수로 교체
      if (!t.human && G.marketOpen(st)) {
        const ps = t.roster.map(id => st.players[id]).sort((a, b) => G.overall(a) - G.overall(b)), worst = ps[0];
        // 가장 약한 선수를 내보내고 데려오는 것까지 계산한다. 주전 평균보다 확실히 나은 선수(거물)는 주급 상한을 25% 넘겨서라도 잡는다
        const full = t.roster.length >= ROSTER_MAX, st5 = G.starters(st, t).reduce((a, p) => a + G.overall(p), 0) / TEAM_SIZE;
        const room = aiCap(t) - payOf(st, t) + (full ? worst.salary : 0);
        const fits = p => G.signFee(p) + (full ? G.releaseFee(worst) : 0) <= Math.max(0, t.budget) * 0.7 && (G.salaryOf(p) <= room + (G.overall(p) >= st5 + 6 ? aiCap(t) * 0.25 : 0) || t.roster.length < ROSTER_MIN);
        const fa = G.freeAgents(st).filter(fits).sort((a, b) => G.overall(b) - G.overall(a))[0];
        if (fa && (t.roster.length < ROSTER_BASE || G.overall(fa) >= G.overall(worst) + 5)) {
          if (full) G.release(st, t, worst.id);
          if (!G.sign(st, t, fa.id)) st.news.push({ week: st.week, text: `${t.name}, 자유계약 ${fa.name}(종합 ${G.overall(fa)}) 영입` });
        } else if (rng() < 0.5) { // 12-14 P2 세대교체(개발자 4번): 22세 이상 후보 중 가장 약한 선수 자리에 잠재력이 그보다 2 이상 높은 20세 이하 신인(이적 기간에만, 1년 2~3주)
          const yp = G.freeAgents(st).filter(p => p.age <= 20 && p.potential >= G.overall(worst) + (worst.age >= 26 ? -2 : 2) && fits(p)) // 26세 이상 후보면 잠재력이 비슷해도 바꿈.sort((a, b) => b.potential - a.potential)[0];
          if (yp && worst.age >= 22 && !G.starters(st, t).includes(worst)) { if (full) G.release(st, t, worst.id); if (!G.sign(st, t, yp.id)) st.news.push({ week: st.week, text: `${t.name}, 유망주 ${yp.name}(${yp.age}세) 영입` }); }
        }
      }
    }
    // 주간 사건(정규 시즌 중, 구단마다 약 12%): 결정 없이 일어나는 작은 변화로 시즌마다 흐름이 달라지게. AI 구단에도 똑같이 일어난다
    if (G.isSplit(st) && !st.splitOver && !G.isPlayoffWeek(st, st.week)) {
      const er = G.weekRng(st, 'event');
      for (const t of st.teams) {
        if (er() >= 0.12) continue;
        const ps = t.roster.map(id => st.players[id]), pick = arr => arr[Math.floor(er() * arr.length)], roll = er();
        const say = (text, priv) => { if (t.human) news.push(priv ? { text, tid: t.id } : text); };
        if (roll < 0.3) { // 각성: 어린 선수의 능력치 하나가 오른다
          const p = pick(ps.filter(p => p.age <= 23 && p.potential > G.overall(p))); if (!p) continue;
          const k = pick(['mech', 'team', 'team']), lab = { mech: '피지컬', team: '팀워크' }[k], v = 40 + Math.round(er() * 4) * 10;
          G.addXp(p, k, v); say(`${p.name}, 연습 경기에서 감을 잡았습니다 (${lab} 경험치 +${v})`, true);
        } else if (roll < 0.55) { // 슬럼프: 주전 한 명 컨디션 하락. 침착(steady) 특성은 버틴다
          const p = pick(G.starters(st, t)); if (!p || (p.traits || []).includes('steady')) continue;
          p.condition = clamp(p.condition - 20, 0, 100); say(`${p.name}, 개인 사정으로 컨디션 난조 (컨디션 −20)`, true);
        } else if (roll < 0.75) { // 팬 이벤트·굿즈
          const g = 150 + Math.round(er() * 7) * 50; t.budget += g; say(`${t.name} 팬 굿즈 판매 호조: +${g}G`);
        } else if (roll < 0.9) { // 팀 내 언쟁: 리더 특성이 있으면 오히려 결속
          const lead = ps.some(p => (p.traits || []).includes('leader'));
          for (const p of G.starters(st, t)) p.condition = clamp(p.condition + (lead ? 6 : -8), 0, 100);
          say(lead ? `${t.name}, 연습 중 의견 충돌이 있었지만 주장이 분위기를 잡았습니다 (주전 컨디션 +6)` : `${t.name}, 연습 중 의견 충돌 (주전 컨디션 −8)`, true);
        } else { // 방송 출연: 인기 선수 한 명 컨디션 상승 + 소액 수입
          const p = pick(ps); if (!p) continue; p.condition = clamp(p.condition + 12, 0, 100); t.budget += 100;
          say(`${p.name}, 방송 출연으로 기분 전환 (컨디션 +12, +100G)`);
        }
      }
    }
    // 적자 구단: 밀린 주급 때문에 선수 사기(컨디션)가 떨어지고, AI는 가장 비싼 후보를 내보낸다
    for (const t of st.teams) if (t.budget < 0) {
      for (const id of t.roster) st.players[id].condition = clamp(st.players[id].condition - 4, 0, 100);
      if (t.human) news.push(`예산 적자 ${t.budget.toLocaleString()}G: 주급이 밀려 선수 컨디션이 떨어졌습니다`);
      // 빚 한도의 1.5배를 넘으면 구단주가 주급이 가장 높은 선수를 판다(이적료 절반은 빚 갚는 데). 최소 인원 아래로 내려가면 경기 직전 최저 주급 선수로 채워진다
      if (t.human && t.budget < G.DEBT_LIMIT * 1.5 && t.roster.length > 1) {
        const ex = [...t.roster].sort((a, b) => st.players[b].salary - st.players[a].salary)[0], p = st.players[ex], gain = Math.round(G.signFee(p) / 2 / 10) * 10;
        t.roster = t.roster.filter(id => id !== ex); p.teamId = null; p.contract = 0; delete t.train[ex]; t.budget += gain;
        news.push(`빚이 ${(-G.DEBT_LIMIT * 1.5).toLocaleString()}G를 넘어 구단주가 ${p.name} 선수를 정리했습니다 (+${gain.toLocaleString()}G)`);
      }
      else if (t.roster.length > ROSTER_MIN) { const bench = G.starters(st, t).map(p => p.id); const ex = t.roster.filter(id => !bench.includes(id)).sort((a, b) => st.players[b].salary - st.players[a].salary)[0]; if (ex) { t.roster = t.roster.filter(id => id !== ex); st.players[ex].teamId = null; delete t.train[ex]; st.news.push({ week: st.week, text: `${t.name}, 재정 문제로 ${st.players[ex].name} 방출` }); } }
    }
    // 자유계약 선수 컨디션 회복
    for (const p of G.freeAgents(st)) { p.condition = clamp(p.condition + 10, 0, 100); p.faWeeks = (p.faWeeks || 0) + 1; p.salary = G.salaryOf(p); }
    st.week++;
    if (news.length) st.news.push(...news.map(x => typeof x === 'string' ? { week: st.week - 1, text: x } : { week: st.week - 1, ...x }));
    // 시즌 중간 밸런스 패치 (팀파이트 매니저처럼 시즌 도중에도 메타가 바뀜)
    st.regLen = st.regLen || st.schedule.length;
    if (G.isSplit(st) && st.week === Math.floor(st.regLen / 2)) {
      const notes = G.makePatch(st, 8, 5);
      st.lastPatch = { season: st.season, phase: G.phaseOf(st), week: st.week, items: notes.items || [] };
      st.news.push({ week: st.week, text: notes.length ? `시즌 중간 패치: 영웅 ${notes.length}명 조정` : '시즌 중간 패치: 변경 없음' });
    }
    G.advancePlayoffs(st);
    G.trimReplays(st);
  };

  // ---------- 한 해의 흐름: 봄 시즌 → 여름 시즌 → 대표 선발전 → 천하제일전(세계 대회) → 비시즌 ----------
  // 실제 지역 리그의 연간 구조(두 스플릿, 스플릿 순위 포인트, 여름 우승팀 직행 + 포인트 + 선발전, 세계 대회 조별 리그 후 토너먼트)를 6개 구단 규모로 줄였다
  G.PHASE_NAMES = { spring: '봄 시즌', summer: '여름 시즌', qual: '대표 선발전', worlds: '천하제일전' };
  G.SPLIT_POINTS = { spring: [60, 40, 30, 20], summer: [100, 70, 50, 30] }; // 우승·준우승·3위·4위. 여름이 더 무겁다
  G.WORLD_REGIONS = [['북풍 리그', 2], ['남해 리그', 2], ['서역 리그', 1]]; // 다른 지역 대표 5팀 + 우리 리그 3팀 = 8팀
  G.phaseOf = st => st.phase || 'spring';
  const tagNews = st => { const ph = G.phaseOf(st); for (const n of st.news) if (!n.p) n.p = ph; }; // 단계가 바뀌기 전 소식에 단계 표시
  G.isSplit = st => ['spring', 'summer'].includes(G.phaseOf(st));
  G.isPlayoffWeek = (st, week = st.week) => st.regLen != null && week >= st.regLen;
  G.PO_NAMES = ['준플레이오프', '플레이오프', '결승'];
  G.SERIES_BEST = 3;
  G.isFinalWeek = st => G.isPlayoffWeek(st) && st.week === st.regLen + (G.phaseOf(st) === 'worlds' ? 1 : G.isSplit(st) ? 2 : 99);
  G.seriesBest = st => st.bo3 ? (G.isFinalWeek(st) ? 5 : 3) : !G.isPlayoffWeek(st) ? 1 : (G.phaseOf(st) === 'worlds' && st.week === st.regLen + 1 ? 5 : 3); // bo3: 모든 시리즈 BO3, 결승(봄·여름·천하제일전) BO5
  G.SET_K = 0.45; // 세트당 숙련·컨디션 변화 배수(평균 2.5세트 → 시리즈 합 ≈ 예전 단판 1.1배)
  const lastOf = (st, wk, a, b) => st.results.filter(x => x.season === st.season && (x.phase || 'spring') === G.phaseOf(st) && x.week === wk && ((x.a === a && x.b === b) || (x.a === b && x.b === a))).pop(); // BO3 는 세트마다 진영이 바뀔 수 있어 양쪽 방향
  const matchOf = (st, wk, d) => d ? (st.schedule[wk] || []).find(([a]) => G.divOf(G.team(st, a)) === d) : st.schedule[wk][0];
  const winnerOf = (st, wk, d) => { const [a, b] = matchOf(st, wk, d), r = lastOf(st, wk, a, b); return r ? r.winner : a; };
  const loserOf = (st, wk, d) => { const [a, b] = matchOf(st, wk, d), w = winnerOf(st, wk, d); return w === a ? b : a; };
  G.matchOf = matchOf;

  G.advancePlayoffs = function (st) {
    const ph = G.phaseOf(st), R = st.regLen;
    if (ph === 'qual') {
      if (st.week >= 1) {
        if (st.promo && !st.promo.done) { st.promo.done = true; for (const p of st.promo.po) { const r = lastOf(st, 0, p.upper, p.lower); p.winner = r ? r.winner : p.upper; st.news.push({ week: 0, text: `승강전: ${G.team(st, p.winner).name} ${p.winner === p.upper ? G.DIV_NAMES[p.div] + ' 잔류' : G.DIV_NAMES[p.div] + ' 승격'}` }); } }
        G.startWorlds(st, winnerOf(st, 0));
      }
      return;
    }
    if (ph === 'worlds') return advanceWorlds(st);
    st.div = st.div || {};
    if (st.week === R && st.schedule.length === R) {
      const wk = [], msg = [];
      for (let d = 1; d <= G.DIVS; d++) {
        const tab = G.standings(st, d), top = tab.slice(0, 4).map(t => t.id); if (top.length < 4) continue;
        st.div[d] = { seeds: top, regTable: tab.map(t => t.id) };
        G.team(st, top[0]).budget += Math.round(600 * G.DIV_PAY[d]); // 정규 1위 상금은 바로
        wk.push([top[2], top[3]]);
        msg.push(`${G.DIV_NAMES[d]} 1위 ${G.team(st, top[0]).name}`);
      }
      if (!wk.length) { st.splitOver = true; return; }
      const mine = st.div[G.myDiv(st)] || st.div[1]; st.seeds = mine.seeds; st.regTable = mine.regTable; // 화면용(내 리그)
      st.schedule.push(wk);
      st.news.push({ week: st.week, text: `${G.PHASE_NAMES[ph]} 정규 리그 종료 · ${msg.join(' · ')} (결승 직행)` });
    } else if ((st.week === R + 1 || st.week === R + 2) && st.schedule.length === st.week) {
      const wk = [];
      for (let d = 1; d <= G.DIVS; d++) { if (!st.div[d]) continue; const w = winnerOf(st, st.week - 1, d), seed = st.div[d].seeds[st.week === R + 1 ? 1 : 0]; wk.push([seed, w]); }
      st.schedule.push(wk);
      for (let d = 1; d <= G.DIVS; d++) { const m = st.div[d] && matchOf(st, st.week, d); if (m && G.divTeams(st, d).some(t => t.human)) st.news.push({ week: st.week, text: `${G.DIV_NAMES[d]} ${G.PO_NAMES[st.week - R]}: ${G.team(st, m[0]).name} vs ${G.team(st, m[1]).name}` }); } // 사람 구단이 있는 리그만
    } else if (st.week >= R + 3 && !st.splitOver) {
      st.points = st.points || {}; st.honors = st.honors || [];
      for (let d = 1; d <= G.DIVS; d++) {
        if (!st.div[d]) continue;
        const champ = winnerOf(st, R + 2, d), runner = loserOf(st, R + 2, d), third = loserOf(st, R + 1, d), fourth = loserOf(st, R, d), f = G.DIV_PAY[d];
        const r = lastOf(st, R + 2, ...matchOf(st, R + 2, d));
        G.team(st, champ).budget += Math.round(1500 * f) + (ph === 'summer' ? (G.sponsorOf(G.team(st, champ)).champ || 0) : 0); // 스폰서 우승 보너스는 이미 리그 배율이 반영된 금액 G.team(st, runner).budget += Math.round(600 * f);
        [champ, runner, third, fourth].forEach((id, i) => (st.points[id] = (st.points[id] || 0) + G.SPLIT_POINTS[ph][i]));
        st.honors.push({ season: st.season, kind: ph, div: d, champ, champName: G.team(st, champ).name, runner, runnerName: G.team(st, runner).name, mvp: r && (r.smvp || r.mvp), regTop: st.div[d].seeds[0], series: r && r.series, third, fourth, table: st.div[d].regTable });
        st.news.push({ week: st.week, text: `${G.team(st, champ).name} ${G.DIV_NAMES[d]} ${G.PHASE_NAMES[ph]} 우승! 상금 ${Math.round(1500 * f).toLocaleString()}G` });
      }
      st.splitOver = true;
    }
  };

  // 스플릿이 끝난 뒤 다음 단계로 (홈의 버튼)
  G.nextStage = function (st) {
    if (!st.splitOver) return;
    st.splitOver = false;
    const ph = G.phaseOf(st);
    if (ph === 'spring') return startSplit(st, 'summer');
    if (ph === 'summer') {
      // 여름 우승팀 1번 시드, 남은 팀 중 포인트 1위 2번 시드, 다음 두 팀이 선발전(3판 2선승)으로 3번 시드
      const summerChamp = st.honors.filter(h => h.season === st.season && h.kind === 'summer' && (h.div || 1) === 1).pop().champ;
      const s1 = G.standings(st, 1), rest = G.divTeams(st, 1).map(t => t.id).filter(id => id !== summerChamp).sort((a, b) => (st.points[b] || 0) - (st.points[a] || 0) || s1.findIndex(t => t.id === a) - s1.findIndex(t => t.id === b));
      st.worldSeeds = [summerChamp, rest[0]];
      // 승강: 아래 리그 1위 직행 승격, 위 리그 6위 직행 강등, 아래 2위 vs 위 5위 승강전(선발전과 같은 주)
      const promo = { up: [], down: [], po: [] };
      for (let d = 2; d <= G.DIVS; d++) {
        const lo = G.annualRank(st, d), hi = G.annualRank(st, d - 1);
        if (lo.length < 2 || hi.length < 6) continue;
        promo.up.push(lo[0]); promo.down.push(hi[5]); promo.po.push({ lower: lo[1], upper: hi[4], div: d - 1 });
      }
      st.promo = promo;
      tagNews(st); st.phase = 'qual'; st.week = 0; st.regLen = 0; st.schedule = [[[rest[1], rest[2]], ...promo.po.map(p => [p.upper, p.lower])]];
      for (const p of promo.po) st.news.push({ week: 0, text: `${G.DIV_NAMES[p.div]} 승강전: ${G.team(st, p.upper).name}(${G.DIV_NAMES[p.div]} 5위) vs ${G.team(st, p.lower).name}(${G.DIV_NAMES[p.div + 1]} 2위)` });
      st.news.push({ week: 0, text: `승강 확정: ${promo.up.map(id => G.team(st, id).name + ' 승격').concat(promo.down.map(id => G.team(st, id).name + ' 강등')).join(', ')}` });
      st.news.push({ week: 0, text: `천하제일전 진출: ${G.team(st, summerChamp).name}(여름 우승), ${G.team(st, rest[0]).name}(포인트 ${st.points[rest[0]] || 0}) · 대표 선발전 ${G.team(st, rest[1]).name} vs ${G.team(st, rest[2]).name}` });
    }
  };
  function startSplit(st, ph) {
    tagNews(st); st.phase = ph; st.week = 0;
    for (const t of st.teams) { t.w = 0; t.l = 0; t.kd = 0; t.towers = 0; t.sw = 0; t.sl = 0; }
    const rng = G.weekRng(st, 'split' + ph);
    st.schedule = divSchedule(st, rng); st.regLen = st.schedule.length; st.div = {};
    st.news.push({ week: 0, text: `${G.PHASE_NAMES[ph]} 개막 · 이적 기간(개막 주)` });
  }
  G.startSplit = startSplit;

  // 다른 지역 대표 팀: 처음 한 번 만들고 해마다 같은 팀이 나온다(선수는 우리 리그 선수와 같이 나이 든다)
  function ensureWorld(st) {
    if (st.world && st.world.teams) return;
    const rng = G.weekRng(st, 'world'), usedT = new Set(st.teams.map(t => t.name)), usedN = new Set(Object.values(st.players).map(p => p.name));
    const aiOff = (G.DIFFICULTY[st.difficulty] || G.DIFFICULTY.normal).ai, teams = [];
    let i = 0;
    for (const [region, n] of G.WORLD_REGIONS) for (let k = 0; k < n; k++, i++) {
      const t = { id: 'w' + i, name: G.makeTeamName(rng, usedT), region, foreign: true, color: G.TEAM_COLORS[(i + 3) % G.TEAM_COLORS.length], shape: ['shield', 'round', 'banner'][i % 3], budget: 0, tactic: 'balanced', roster: [], train: {}, w: 0, l: 0, kd: 0, towers: 0 };
      for (const r of ['TANK', 'FIGHTER', 'ASSASSIN', 'MARKSMAN', 'MAGE', 'SUPPORT']) { const p = makePlayer(rng, usedN, 52 + aiOff + ri(rng, 0, 8) - k * 3, r); p.teamId = t.id; p.foreign = true; st.players[p.id] = p; t.roster.push(p.id); }
      teams.push(t);
    }
    st.world = { teams };
  }
  G.startWorlds = function (st, qualWinner) {
    ensureWorld(st);
    const ours = [...st.worldSeeds, qualWinner], fr = st.world.teams;
    for (const t of [...st.teams, ...fr]) { t.w = 0; t.l = 0; t.kd = 0; t.towers = 0; t.sw = 0; t.sl = 0; }
    // 조 편성: 같은 지역 1·2번 시드는 다른 조. 우리 리그 1·3번 시드가 같은 조면 국내 맞대결은 마지막 날
    const A = [ours[0], fr[1].id, fr[2].id, ours[2]], B = [ours[1], fr[0].id, fr[3].id, fr[4].id];
    st.world.groups = { A, B }; st.world.year = st.season; st.world.entrants = [...A, ...B];
    const rr = g => [[[g[0], g[1]], [g[2], g[3]]], [[g[0], g[2]], [g[1], g[3]]], [[g[0], g[3]], [g[1], g[2]]]];
    const ra = rr(A), rb = rr(B);
    tagNews(st); st.phase = 'worlds'; st.week = 0; st.regLen = 3; st.schedule = [0, 1, 2].map(i => [...ra[i], ...rb[i]]);
    st.news.push({ week: 0, text: `천하제일전 개막 · 우리 리그 대표 ${ours.map(id => G.team(st, id).name).join(', ')}` });
  };
  G.groupTable = (st, g) => st.world.groups[g].map(id => G.team(st, id)).sort((a, b) => b.w - a.w || b.kd - a.kd);
  function advanceWorlds(st) {
    const R = st.regLen;
    if (st.week === R && st.schedule.length === R) {
      const a = G.groupTable(st, 'A'), b = G.groupTable(st, 'B');
      st.schedule.push([[a[0].id, b[1].id], [b[0].id, a[1].id]]);
      st.news.push({ week: st.week, text: `천하제일전 4강: ${a[0].name} vs ${b[1].name}, ${b[0].name} vs ${a[1].name}` });
    } else if (st.week === R + 1 && st.schedule.length === R + 1) {
      const ws = st.schedule[R].map(([x, y]) => { const r = lastOf(st, R, x, y); return r ? r.winner : x; });
      st.schedule.push([[ws[0], ws[1]]]);
      st.news.push({ week: st.week, text: `천하제일전 결승: ${G.team(st, ws[0]).name} vs ${G.team(st, ws[1]).name} (5판 3선승)` });
    } else if (st.week >= R + 2 && !st.seasonOver) {
      const [x, y] = st.schedule[R + 1][0], r = lastOf(st, R + 1, x, y), champ = r ? r.winner : x, runner = champ === x ? y : x;
      const c = G.team(st, champ), ru = G.team(st, runner);
      if (!c.foreign) c.budget += 3000 + (G.sponsorOf(c).champ || 0); if (!ru.foreign) ru.budget += 1200;
      st.honors.push({ season: st.season, kind: 'worlds', champ, champName: c.name, champRegion: c.region, runner, runnerName: ru.name, mvp: r && (r.smvp || r.mvp), series: r && r.series, entrants: st.world.entrants, semis: st.schedule[R].flat() });
      st.news.push({ week: st.week, text: `${c.name}${c.region ? `(${c.region})` : ''} 천하제일전 우승!` });
      st.seasonOver = true;
      G.settleGoals(st);
    }
  }
  // 시즌이 끝나는 순간 구단주 목표를 판정하고 지원금을 준다(결산 화면의 재계약 전에 돈이 들어오게)
  G.settleGoals = function (st) {
    for (const t of st.teams) if (t.human && t.goal && t.goal.season === st.season && !t.goal.done) {
      const ok = G.goalMet(st, t), G0 = G.GOALS[t.goal.kind], rw = Math.round(G0.reward * G.econF(st) / 50) * 50;
      t.goal.done = true; (t.goalLog = t.goalLog || []).push({ season: st.season, kind: t.goal.kind, ok });
      if (ok) t.budget += rw;
      st.news.push({ week: st.week, text: ok ? `구단주 목표 달성(${G0.text}): 지원금 ${rw.toLocaleString()}G` : `구단주 목표 실패(${G0.text}): 지원금 없음`, tid: t.id });
    }
  };


  // 이적 기간: 스플릿 개막 주(봄·여름)와 비시즌. 실제 리그처럼 스플릿 사이와 비시즌에만 선수가 움직인다 (방출은 언제나 가능)
  G.marketOpen = st => st.seasonOver || (G.isSplit(st) && st.week === 0 && !st.splitOver);
  G.marketWindow = st => ({ mid: Infinity, end: Infinity }); // (예전 시즌 중간 이적 기간, 더 이상 쓰지 않음)
  // 영입 불가 사유(없으면 null). G.sign 과 화면(이적시장 비교 칸)이 같은 검사를 쓴다
  G.signBlock = function (st, team, pid) {
    const p = st.players[pid];
    if (!G.marketOpen(st)) return '지금은 이적 기간이 아닙니다.';
    if (!p || p.teamId) return '이미 소속팀이 있는 선수입니다.';
    if (team.roster.length >= ROSTER_MAX) return `로스터는 최대 ${ROSTER_MAX}명입니다.`;
    const fee = G.signFee(p);
    if (team.budget < fee && team.roster.length >= ROSTER_MIN) return '예산이 부족합니다.';
    if (team.budget < fee && fee > 600) return '예산이 부족합니다. 선수가 모자랄 때는 영입료 600G 이하 선수를 빚으로 데려올 수 있습니다.';
    if (team.budget - fee < G.DEBT_LIMIT) return `빚 한도(${(-G.DEBT_LIMIT).toLocaleString()}G)를 넘어 영입할 수 없습니다. 선수가 모자라면 경기 직전에 가장 싼 선수가 자동으로 채워집니다.`;
    return null;
  };
  G.sign = function (st, team, pid) {
    const p = st.players[pid], no = G.signBlock(st, team, pid); if (no) return no;
    const fee = G.signFee(p);
    const sal = G.salaryOf(p); team.budget -= fee; p.teamId = team.id; team.roster.push(pid); p.contract = st.seasonOver ? 3 : 2; p.salary = sal; p.faWeeks = 0; // 비시즌 영입은 개막 때 한 시즌이 깎이므로 3
    return null;
  };
  // 다른 구단 선수 이적: 이적료는 판매 구단으로. 계약이 많이 남을수록, 어릴수록 비쌈
  G.transferFee = (p, st) => { const t = st && p.teamId && G.team(st, p.teamId), starter = t && t.roster.indexOf(p.id) < TEAM_SIZE && t.roster.indexOf(p.id) >= 0;
    return Math.round(G.signFee(p) * (2.5 + 0.5 * (p.contract ?? 2)) * (p.age <= 21 ? 1.2 : 1) * (starter ? 1.3 : 1) / 10) * 10; };
  G.transferBlock = function (st, buyer, p) { // 거절 사유, 없으면 null
    const seller = G.team(st, p.teamId);
    if (!seller) return '소속팀이 없는 선수입니다. 자유계약 목록에서 영입하세요.';
    if (seller.id === buyer.id) return '이미 우리 선수입니다.';
    if (seller.human) return '다른 감독이 운영하는 구단의 선수는 데려올 수 없습니다.';
    if ((p.traits || []).includes('loyal')) return `${p.name} 선수가 팀을 떠나지 않겠다고 합니다.`;
    const best = seller.roster.map(id => st.players[id]).sort((a, b) => G.overall(b) - G.overall(a))[0];
    if (best && best.id === p.id) return `${seller.name}: 팀의 간판 선수라 팔지 않습니다.`;
    if (seller.roster.length <= ROSTER_MIN) return `${seller.name}: 선수가 ${ROSTER_MIN}명뿐이라 보낼 수 없습니다.`;
    return null;
  };
  G.buyBlock = function (st, buyer, pid) { // 이적 제안 불가 사유(없으면 null). G.buyPlayer 와 화면이 같은 검사를 쓴다
    const p = st.players[pid]; if (!p) return '없는 선수입니다.';
    if (!G.marketOpen(st)) return '지금은 이적 기간이 아닙니다.';
    const no = G.transferBlock(st, buyer, p); if (no) return no;
    if (buyer.roster.length >= ROSTER_MAX) return `로스터는 최대 ${ROSTER_MAX}명입니다.`;
    const fee = G.transferFee(p, st); if (buyer.budget < fee) return '예산이 부족합니다.';
    return null;
  };
  G.buyPlayer = function (st, buyer, pid) {
    const p = st.players[pid], no = G.buyBlock(st, buyer, pid); if (no) return no;
    const fee = G.transferFee(p, st);
    const seller = G.team(st, p.teamId);
    buyer.budget -= fee; seller.budget += fee;
    seller.roster = seller.roster.filter(id => id !== pid); if (seller.train) delete seller.train[pid];
    p.teamId = buyer.id; buyer.roster.push(pid); p.contract = st.seasonOver ? 3 : 2; p.salary = G.salaryOf(p);
    st.news.push({ week: st.week, text: `${buyer.name}, ${seller.name}에서 ${p.name} 영입 (이적료 ${fee.toLocaleString()}G)` });
    return null;
  };
  // 재계약: 계약금(주급 3주치)을 내고 2시즌 연장. 시즌 종료 후 다음 시즌 시작 전까지 가능
  G.resignFee = p => G.salaryOf(p) * 3;
  G.resign = function (st, team, pid) {
    const p = st.players[pid];
    if (!p || p.teamId !== team.id) return '우리 선수가 아닙니다.';
    if ((p.contract ?? 2) > 1) return '아직 계약이 남아 있습니다.';
    const fee = G.resignFee(p);
    if (team.budget < fee) return '예산이 부족합니다.';
    team.budget -= fee; p.contract = (p.contract ?? 1) + 2; p.salary = G.salaryOf(p); // 새 계약은 지금 실력 기준 주급
    return null;
  };

  // ---------- 구단 시설 ----------
  G.FACILITIES = {
    train: { label: '훈련장', desc: lv => `훈련 성장 +${lv * 12}%` },
    dorm: { label: '숙소', desc: lv => `휴식 회복 +${lv * 4}, 매주 컨디션 +${lv}` },
    lab: { label: '분석실', desc: lv => `경기·영웅 훈련 숙련 상승 +${lv * 30}%` },
  };
  G.FAC_COST = [1500, 3000, 5000]; G.FAC_UPKEEP = 40; // 단계별 공사비, 단계당 주간 유지비
  G.facLv = (t, k) => (t.fac && t.fac[k]) || 0;
  G.upgradeFacility = function (team, k) {
    const lv = G.facLv(team, k); if (!G.FACILITIES[k]) return '없는 시설입니다.';
    if (lv >= G.FAC_COST.length) return '이미 최고 단계입니다.';
    const cost = G.FAC_COST[lv]; if (team.budget < cost) return '예산이 부족합니다.';
    team.budget -= cost; team.fac = { ...(team.fac || {}), [k]: lv + 1 };
    return null;
  };
  G.weeklyCost = (st, t) => t.roster.reduce((a, id) => a + st.players[id].salary, 0) + Object.keys(G.FACILITIES).reduce((a, k) => a + G.facLv(t, k) * G.FAC_UPKEEP, 0);

  // ---------- 스폰서 ----------
  const BRANDS = ['번개라면', '청춘에너지', '바람통신', '달빛가구', '꿀잠침대', '다람쥐마트', '별빛안경', '구름택시', '파도수산', '햇살우유', '참새방앗간', '모래시계'];
  G.sponsorOffers = function (rng) {
    const pick = () => BRANDS[Math.floor(rng() * BRANDS.length)];
    const a = pick(); let b = pick(); while (b === a) b = pick(); let c = pick(); while (c === a || c === b) c = pick();
    return [
      { name: a, kind: '안정형', weekly: 380 + ri(rng, 0, 4) * 10, win: 0, champ: 0 },
      { name: b, kind: '성과형', weekly: 200 + ri(rng, 0, 4) * 10, win: 260 + ri(rng, 0, 4) * 10, champ: 0 },
      { name: c, kind: '우승 도전형', weekly: 280, win: 60, champ: 3000 + ri(rng, 0, 4) * 250 },
    ];
  };
  // 리그 물가: 지금 리그 구단 주전 주급 평균 ÷ 첫 시즌 평균 (1~2.2). 스폰서·AI 지원금·구단주 지원금이 따라 오른다
  G.econF = st => { const pay = st.teams.map(t => G.starters(st, t).reduce((a, p) => a + p.salary, 0)), avg = pay.reduce((a, b) => a + b, 0) / Math.max(1, pay.length); if (!st.econBase) st.econBase = avg || 1; return Math.max(1, Math.min(2.2, avg / st.econBase)); };
  G.DEBT_LIMIT = -2000;
  G.sponsorOf = t => t.sponsor || (t.offers && t.offers[0]) || { name: '기본 후원', weekly: 380, win: 0, champ: 0 };
  const avgOvr = (st, t) => { const ps = t.roster.map(id => st.players[id]).sort((a, b) => G.overall(b) - G.overall(a)).slice(0, TEAM_SIZE); return ps.reduce((a, p) => a + G.overall(p), 0) / Math.max(1, ps.length); };
  function dealSponsors(st) {
    for (const t of st.teams) {
      const rng = G.weekRng(st, 'sponsor' + t.id);
      t.offers = G.sponsorOffers(rng);
      // 지난 시즌 성적(봄·여름 중 더 나은 정규 순위)과 리그 물가로 제안 금액을 조정: 1위 ×1.25 … 6위 ×0.75
      const hs = (st.honors || []).filter(h => h.season === st.season - 1 && h.table), best = Math.min(...hs.map(h => h.table.indexOf(t.id)).filter(x => x >= 0), 99);
      const ef = G.econF(st), m = (best < 99 ? 1.25 - best * 0.1 : 1) * (1 + (ef - 1) * (best <= 1 ? 1 : best <= 3 ? 0.5 : 0)); // 물가 상승분은 상위권 구단만 받는다(하위권이 돈만 쌓는 것을 막음)
      const dm = m * G.divPay(t);
      for (const o of t.offers) { o.weekly = Math.round(o.weekly * dm / 10) * 10; o.win = Math.round(o.win * dm / 10) * 10; o.champ = Math.round(o.champ * dm / 50) * 50; }
      // AI: 약한 팀은 안정형, 강한 팀은 성과형·우승 도전형을 주로 고른다
      if (t.human) t.sponsor = null;
      else { const rank = [...st.teams].sort((a, b) => avgOvr(st, b) - avgOvr(st, a)).indexOf(t), r = rng(); t.sponsor = t.offers[rank >= 3 ? (r < 0.8 ? 0 : 1) : rank === 0 ? (r < 0.5 ? 2 : 1) : (r < 0.4 ? 0 : r < 0.8 ? 1 : 2)]; }
    }
  }
  G.dealSponsors = dealSponsors;
  // 방출 위약금: 남은 계약 시즌 × 주급 4주치 (계약 만료 시즌이면 절반)
  G.releaseFee = p => Math.round(p.salary * 4 * Math.max(0.5, (p.contract ?? 1) - 0.5) / 10) * 10;
  G.release = function (st, team, pid) {
    if (!st.players[pid] || !team.roster.includes(pid)) return '우리 선수가 아닙니다.';
    if (team.roster.length <= ROSTER_MIN) return `로스터는 최소 ${ROSTER_MIN}명이어야 합니다.`;
    const fee = G.releaseFee(st.players[pid]);
    if (team.budget < fee) return `위약금 ${fee}G가 부족합니다.`;
    team.budget -= fee;
    team.roster = team.roster.filter(id => id !== pid); st.players[pid].teamId = null; delete team.train[pid];
    return null;
  };

  // 시즌별 영웅 통계: 픽·밴·승
  G.heroStats = function (st, season, excludeTeam) {
    const out = {}; G.HEROES.forEach(h => (out[h.id] = { picks: 0, wins: 0, bans: 0 }));
    for (const r of st.results) {
      if (r.season !== season || !r.specA) continue;
      [[r.specA, r.a], [r.specB, r.b]].forEach(([sp, tid]) => {
        if (excludeTeam && (excludeTeam instanceof Set ? excludeTeam.has(tid) : tid === excludeTeam)) return;
        sp.picks.forEach(p => { const o = out[p.heroId]; if (!o) return; o.picks++; if (r.winner === tid) o.wins++; });
        (sp.bans || []).forEach(id => { if (out[id]) out[id].bans++; });
      });
    }
    return out;
  };
  // 시즌 패치: 승률이 높은 영웅은 약하게, 낮은 영웅은 강하게 (표본 6판 이상)
  G.makePatch = function (st, minPicks = 10, maxChanges = 8) {
    // 패치는 리그 전체 메타 기준: 사람 구단 경기의 픽은 빼고 본다(내가 키운 영웅만 깎이는 일을 막음)
    const hs = G.heroStats(st, st.season, new Set(st.teams.filter(t => t.human).map(t => t.id))), notes = [];
    st.patch = st.patch || {};
    // 표본이 충분한 영웅 중 승률이 가장 크게 벗어난 순서로 몇 명만 손본다 (한 번에 메타를 다 뒤집지 않게)
    // 하향과 상향을 반씩 나눠 뽑는다(센 영웅은 많이 뽑혀 표본이 커서 하향만 몰리기 쉽다). 약한 영웅은 덜 뽑히므로 표본 기준을 절반으로
    const all = G.HEROES.map(h => { const o = hs[h.id]; return { h, o, wr: o.picks ? o.wins / o.picks : 0.5 }; }), score = c => Math.abs(c.wr - 0.5) * Math.sqrt(c.o.picks);
    const nerf = all.filter(c => c.o.picks >= minPicks && c.wr >= 0.55).sort((a, b) => score(b) - score(a));
    const buff = all.filter(c => c.o.picks >= Math.max(5, Math.ceil(minPicks * 0.6)) && c.wr <= 0.45).sort((a, b) => score(b) - score(a));
    const half = Math.ceil(maxChanges / 2), nb = Math.min(buff.length, maxChanges - Math.min(nerf.length, half)), nn = Math.min(nerf.length, maxChanges - nb);
    const cand = [...nerf.slice(0, nn), ...buff.slice(0, nb)];
    for (const { h, wr, o } of cand) {
      // 조정 폭은 승률이 벗어난 만큼(최소 3%, 최대 12%). 성능 배율은 0.5~1.5 안에서. 실제로 바뀐 만큼만 패치 노트에 적는다
      const want = Math.max(-0.12, Math.min(0.12, (0.5 - wr) * 0.6)), step = Math.sign(want) * Math.max(0.03, Math.abs(want));
      const cur = st.patch[h.id] || 1, next = Math.round(Math.max(0.5, Math.min(1.5, cur + step)) * 100) / 100, d = Math.round((next - cur) * 100) / 100;
      if (!d) continue;
      st.patch[h.id] = next;
      notes.push(`${h.name} ${d > 0 ? '상향' : '하향'} (승률 ${Math.round(wr * 100)}%, 성능 ×${next})`);
      (notes.items = notes.items || []).push({ id: h.id, up: d > 0, wr: Math.round(wr * 100), v: next, d: Math.round(d * 100), n: o.picks });
    }
    return notes;
  };

  // 비시즌: 계약 만료로 떠나는 선수, 은퇴, 빈자리 긴급 영입
  // AI 구단 주급 상한: 스폰서 주급 + 평균 경기 수당 정도. 넘으면 비싼 선수를 못 잡는다
  const payOf = (st, t) => t.roster.reduce((a, id) => a + st.players[id].salary, 0);
  G.MATCH_PAY = [240, 80];
  G.AI_SUBSIDY = 260; // AI 구단은 모기업 지원금을 매주 받는다(사람 구단은 스폰서·상금으로만 운영)
  // 예상 주간 수입(스폰서 + 승리 보너스 절반 + 평균 수당 + 저축 일부) − 시설 유지비
  const aiCap = t => { const sp = G.sponsorOf(t); return sp.weekly + G.AI_SUBSIDY * (t._ef || 1) * G.divPay(t) + (sp.win || 0) * 0.5 + 120 * G.divPay(t) + Math.max(-250, (t.budget - 2000) / 40) - Object.keys(G.FACILITIES).reduce((a, k) => a + G.facLv(t, k) * G.FAC_UPKEEP, 0); }; // 모아 둔 돈은 한 해쯤에 걸쳐 주급으로 쓴다
  function offseason(st) {
    const rng = G.weekRng(st, 'offseason'), news = [];
    { const ef = G.econF(st); for (const t of st.teams) t._ef = ef; }
    // 0) 적자 정리: AI는 모기업이 빚을 떠안는 대신 가장 비싼 선수를 판다. 사람 구단은 빚이 남으면 최고 연봉 선수가 떠난다
    for (const t of st.teams) if (t.budget < 0) {
      const ex = [...t.roster].sort((a, b) => st.players[b].salary - st.players[a].salary)[0];
      if (ex && t.roster.length > (t.human ? 1 : ROSTER_MIN)) { t.roster = t.roster.filter(id => id !== ex); st.players[ex].teamId = null; st.players[ex].contract = 0; delete t.train[ex]; news.push(t.human ? `${t.name}, 빚(${(-t.budget).toLocaleString()}G)이 남아 연봉이 밀리자 ${st.players[ex].name} 선수가 팀을 떠났습니다` : `${t.name}, 재정난으로 ${st.players[ex].name} 방출`); }
      if (!t.human) { news.push(`${t.name}, 모기업 긴급 지원으로 빚 ${(-t.budget).toLocaleString()}G 정리`); t.budget = 800; }
    }
    // 1) 계약 만료: AI는 주전(종합 상위 3명)은 주급 상한 안에서 반드시 붙잡고, 나머지는 쓸 만하면 대체로 붙잡는다
    for (const t of st.teams) {
      const top5 = [...t.roster].sort((a, b) => G.overall(st.players[b]) - G.overall(st.players[a])).slice(0, TEAM_SIZE);
      const avg = t.roster.reduce((a, id) => a + G.overall(st.players[id]), 0) / Math.max(1, t.roster.length);
      for (const id of [...t.roster]) {
        const p = st.players[id];
        p.contract = (p.contract ?? 2) - 1;
        if (p.contract > 0) continue;
        if (!t.human) {
          const ns = G.salaryOf(p), over = payOf(st, t) - p.salary + ns - aiCap(t), fits = over <= 0 || (top5.slice(0, 2).includes(id) && over <= aiCap(t) * 0.15);
          const keep = top5.includes(id) ? fits : (G.overall(p) >= avg - 2 || p.age < 23) && fits && rng() < 0.7;
          if (keep) { p.contract = 2; p.salary = ns; continue; }
        }
        t.roster = t.roster.filter(x => x !== id); p.teamId = null; delete t.train[id]; p.contract = 0;
        news.push(`${t.name}의 ${p.name}, 계약 만료로 자유계약 시장행`);
      }
    }
    for (const p of Object.values(st.players)) {
      // 두 해 가까이 아무 구단도 부르지 않은 자유계약 선수는 절반 확률로 선수 생활을 접는다(시장이 끝없이 불어나지 않게)
      if (!p.retired && !p.teamId && (p.faWeeks || 0) >= 40 && p.age >= 21 && rng() < 0.5) { p.retired = true; p.retiredSeason = st.season; continue; }
      if (p.retired) continue; G.growOf(p);
      // 은퇴: 나이만이 아니라 노쇠 진행(decAge 이후 햇수)·실력으로. 30세 이상은 조금 더. 노쇠 전이면 은퇴하지 않음
      const yd = p.age - p.decAge; if (yd < 0 && p.age < 30) continue;
      const pr = Math.min(0.9, Math.max(0, yd + 1) * 0.12 + Math.max(0, p.age - 27) * 0.1 + (G.overall(p) < 45 ? 0.15 : 0)); // 28세부터 조금씩, 30세 이상 드묾
      if (rng() >= pr) continue;
      const t = p.teamId && G.team(st, p.teamId);
      if (t) { t.roster = t.roster.filter(x => x !== p.id); delete t.train[p.id]; }
      p.retired = true; p.retiredSeason = st.season; p.teamId = null;
      if (t && (t.human || G.overall(p) >= 58)) news.push(`${p.name}(${p.age}세${t ? ', ' + t.name : ''}) 은퇴`);
    }
    // 2) 다른 지역 팀: 은퇴로 빈 역할을 신인으로 채우고, 수준을 우리 리그 상위권에 맞춘다(지역 1번 시드는 상위 3팀 평균 +2, 2번 시드는 -2)
    if (st.world && st.world.teams) {
      const aiOff = (G.DIFFICULTY[st.difficulty] || G.DIFFICULTY.normal).ai, usedN = new Set(Object.values(st.players).map(p => p.name));
      const avg5 = t => { const ps = t.roster.map(id => st.players[id]).sort((a, b) => G.overall(b) - G.overall(a)).slice(0, TEAM_SIZE); return ps.reduce((a, p) => a + G.overall(p), 0) / Math.max(1, ps.length); };
      const dom = G.divTeams(st, 1).map(avg5).sort((a, b) => b - a), domTop = (dom[0] + dom[1] + dom[2]) / 3;
      st.world.teams.forEach((t, i) => {
        t.roster = t.roster.filter(id => st.players[id] && !st.players[id].retired);
        for (const r of ['TANK', 'FIGHTER', 'ASSASSIN', 'MARKSMAN', 'MAGE', 'SUPPORT']) {
          if (t.roster.some(id => st.players[id].role === r)) continue;
          const p = makePlayer(rng, usedN, 52 + aiOff + ri(rng, 0, 8) - (i % 2) * 3, r);
          p.teamId = t.id; p.foreign = true; p.age = ri(rng, 18, 21); p.potential = Math.max(p.potential, Math.min(99, G.overall(p) + 10)); st.players[p.id] = p; t.roster.push(p.id);
        }
        const target = domTop + aiOff * 0.4 + ((i === 0 || i === 2 || i === 4) ? 2 : -2) + (rng() * 4 - 2), d = Math.max(-6, Math.min(8, target - avg5(t)));
        for (const id of t.roster) { const p = st.players[id]; for (const k of ['mech', 'team']) p[k] = Math.max(20, Math.min(95, +(p[k] + d).toFixed(1))); for (const h in p.mastery) p.mastery[h] = Math.max(20, Math.min(95, p.mastery[h] + d * 0.6)); }
      });
    }
    // 3) 빈자리 충원(AI만, 약한 팀부터 6명까지). 사람 구단은 개막 주 이적 기간에 직접 고른다
    const ids = []; for (let d = G.DIVS; d >= 1; d--) { const tab = st.div && st.div[d] ? st.div[d].regTable : G.divTeams(st, d).map(t => t.id); ids.push(...[...tab].reverse()); } // 아래 리그·하위 팀부터
    for (const t of st.teams) if (!ids.includes(t.id)) ids.push(t.id);
    const order = ids.map(id => G.team(st, id)).filter(t => t && !t.human);
    for (const t of order) {
      while (t.roster.length < ROSTER_BASE) {
        const fa = G.freeAgents(st).sort((a, b) => G.overall(b) - G.overall(a)), room = aiCap(t) - payOf(st, t);
        const p = fa.find(x => G.signFee(x) <= t.budget && G.salaryOf(x) <= room) || fa.sort((a, b) => G.salaryOf(a) - G.salaryOf(b))[0]; // 상한을 넘으면 가장 싼 선수로라도 기본 인원을 맞춘다(이적 시장이 돌게)
        if (!p) break;
        const sal = G.salaryOf(p); t.budget -= Math.min(t.budget, G.signFee(p)); p.teamId = t.id; t.roster.push(p.id); p.contract = 2; p.salary = sal; p.faWeeks = 0;
        if (t.roster.length <= ROSTER_MIN) news.push(`${t.name}, 빈자리에 ${p.name} 영입`);
      }
    }
    for (const t of st.teams) if (t.human && t.roster.length < ROSTER_MIN) news.push(`${t.name}: 선수가 ${t.roster.length}명입니다. 개막 주 이적 기간에 ${ROSTER_MIN}명 이상으로 채워야 경기에 나설 수 있습니다`);
    st.offseasonNews = news;
  }
  // 시즌 시상: 우리 리그 선수(해외 팀 제외) 중 올해의 선수·신인·최다 처치. 이름과 구단은 그때 값으로 남긴다
  G.seasonAwards = function (st) {
    const ps = Object.values(st.players).filter(p => p.teamId && !p.foreign && !p.retired && p.season && p.season.games > 0);
    const maxG = Math.max(0, ...ps.map(p => p.season.games)), minG = Math.max(1, Math.ceil(maxG / 3));
    const pool = ps.filter(p => p.season.games >= minG), kda = p => (p.season.k + p.season.a) / Math.max(1, p.season.d);
    const pick = (arr, f) => arr.slice().sort((a, b) => f(b) - f(a))[0];
    const rec = p => p && { id: p.id, name: p.name, role: p.role, teamId: p.teamId, teamName: (G.team(st, p.teamId) || {}).name || '', k: p.season.k, line: `${p.season.games}경기 ${p.season.k}/${p.season.d}/${p.season.a} · MVP ${p.season.mvp}회` };
    const mvp = pick(pool, p => p.season.mvp * 10 + kda(p));
    const rookie = pick(pool.filter(p => !(p.career && p.career.seasons) && p.age <= 21 && p !== mvp), p => p.season.mvp * 10 + kda(p) + G.overall(p) / 10);
    const killer = pick(pool, p => p.season.k);
    return { season: st.season, mvp: rec(mvp), rookie: rec(rookie), kills: rec(killer) };
  };
  // 명예의 전당: 은퇴 선수 중 통산 MVP·수상·결승 MVP를 점수로 따져 기준(G.HOF_MIN점)을 넘으면 오른다
  G.hofScore = (st, p) => { const c = p.career || {}, aw = st.awards || [], fin = (st.honors || []).filter(h => h.mvp === p.id).length;
    return (c.mvp || 0) + aw.filter(a => a.mvp && a.mvp.id === p.id).length * 10 + aw.filter(a => a.kills && a.kills.id === p.id).length * 3 + fin * 5; };
  // 승강 적용(비시즌): 직행 승격·강등 + 승강전 결과
  G.applyPromotion = function (st) {
    const P = st.promo, out = []; if (!P) return out;
    const mv = (id, d, why) => { const t = G.team(st, id); if (!t || G.divOf(t) === d) return; const up = d < G.divOf(t); t.div = d; out.push({ text: `${t.name} ${G.DIV_NAMES[d]} ${up ? '승격' : '강등'}${why ? ` (${why})` : ''}`, tid: t.human ? t.id : undefined }); };
    for (const id of P.up) mv(id, G.divOf(G.team(st, id)) - 1, '정규 1위');
    for (const id of P.down) mv(id, G.divOf(G.team(st, id)) + 1, '최하위');
    for (const p of P.po) { const w = p.winner || p.upper, l = w === p.upper ? p.lower : p.upper; mv(w, p.div, '승강전 승리'); mv(l, p.div + 1, '승강전 패배'); }
    // 강등 매각(AI): 내려간 구단은 가장 잘하는 선수를 윗리그에서 전력이 가장 약한 AI 구단에 판다. 리그 간 전력 차가 해마다 좁아지는 것을 막는다
    const str = t => G.starters(st, t).reduce((a, p) => a + G.overall(p), 0);
    for (const id of [...P.down, ...P.po.map(p => (p.winner || p.upper) === p.upper ? p.lower : p.upper)]) {
      const t = G.team(st, id); if (!t || t.human || G.divOf(t) === 1 || t.roster.length <= ROSTER_MIN + 1) continue;
      const p = st.players[[...t.roster].sort((a, b) => G.overall(st.players[b]) - G.overall(st.players[a]))[0]], fee = G.signFee(p);
      const buyer = G.divTeams(st, G.divOf(t) - 1).filter(b => !b.human && b.budget >= fee).sort((a, b) => str(a) - str(b))[0];
      if (!buyer || Math.min(...G.starters(st, buyer).map(G.overall)) >= G.overall(p)) continue;
      t.roster = t.roster.filter(x => x !== p.id); delete t.train[p.id]; t.budget += fee; buyer.budget -= fee;
      p.teamId = buyer.id; buyer.roster.push(p.id); p.contract = Math.max(p.contract || 0, 2);
      if (buyer.roster.length > ROSTER_MAX) { const ex = [...buyer.roster].sort((a, b) => G.overall(st.players[a]) - G.overall(st.players[b]))[0]; buyer.roster = buyer.roster.filter(x => x !== ex); st.players[ex].teamId = null; delete buyer.train[ex]; }
      out.push({ text: `강등된 ${t.name}, 간판 ${p.name}을(를) ${buyer.name}에 매각 (${fee.toLocaleString()}G)` });
    }
    return out;
  };
  G.HOF_MIN = 40;
  G.newSeason = function (st) {
    const aw = G.seasonAwards(st); if (aw.mvp) (st.awards = st.awards || []).push(aw);
    const goalNews = (st.news || []).filter(n => /^구단주 목표/.test(n.text) && n.tid);
    // 비시즌 패치 되돌림: 누적 조정 폭의 1/4을 1.0 쪽으로 돌린다(여러 해가 지나도 성능 배율이 한쪽 끝에 몰리지 않게)
    let eased = 0;
    for (const id in (st.patch || {})) { const v = st.patch[id], n = Math.round((1 + (v - 1) * 0.75) * 100) / 100; if (n !== v) eased++; if (Math.abs(n - 1) < 0.005) delete st.patch[id]; else st.patch[id] = n; }
    const patchNotes = G.makePatch(st);
    st.lastPatch = { season: st.season + 1, week: 0, items: patchNotes.items || [] };
    offseason(st);
    const promoNews = G.applyPromotion(st);
    st.season++; st.week = 0; st.seasonOver = false; st.splitOver = false; st.phase = 'spring'; st.points = {}; st.worldSeeds = null; st.promo = null;
    for (const p of Object.values(st.players)) p.condition = Math.max(p.condition, 85); // 비시즌 휴식
    st.news = []; // 지난 시즌 소식은 비운다(개막 화면에 섞이지 않게)
    G.trimResults(st);
    for (const t of [...st.teams, ...((st.world && st.world.teams) || [])]) { t.w = 0; t.l = 0; t.kd = 0; t.towers = 0; t.sw = 0; t.sl = 0; }
    const grng = G.weekRng(st, 'grow');
    for (const p of Object.values(st.players)) {
      { const c = p.career = p.career || { seasons: 0, games: 0, k: 0, d: 0, a: 0, mvp: 0 }; if (p.season.games) { c.seasons++; for (const k of ['games', 'k', 'd', 'a', 'mvp']) c[k] += p.season[k]; } }
      p.age++; p.season = { games: 0, k: 0, d: 0, a: 0, mvp: 0 };
      G.growOf(p);
      // 노쇠: 나이 일괄이 아니라 선수마다 다른 시작 나이(decAge)·속도(dec). 반응 속도(피지컬)가 먼저, 판단력은 늦게 떨어진다(Thompson 외 2014, StarCraft 2 반응 시간 연구)
      if (p.age >= p.decAge) { const y = p.age - p.decAge, d = p.dec * (0.8 + 0.4 * y) * ((p.traits || []).includes('veteran') ? 0.5 : 1);
        for (const [k, w] of [['mech', 1.4], ['team', 0.6]]) { const v = d * w * (0.7 + grng() * 0.6); p[k] = Math.max(20, Math.round(p[k] - v)); } }
      // 정체기: 23세 이하도 15% 확률로 한 해 성장이 더딤(개발자 21번 '어린 선수도 정체기')
      if (p.age <= 23 && grng() < G.GROW.slowP) p.slow = st.season; else delete p.slow; // 이 루프는 st.season++ 뒤
      // 비시즌 감각 저하: 아주 높은 숙련은 조금 깎인다(몇 년 지나면 전원 99가 되는 것을 막음)
      for (const h in p.mastery) if (p.mastery[h] > 60) p.mastery[h] = +(p.mastery[h] - (p.mastery[h] - 60) * 0.15).toFixed(1);
      if (!p.teamId) p.salary = G.salaryOf(p); // 계약 중인 선수의 주급은 계약 때 정한 대로
    }
    const hofNews = [];
    for (const p of Object.values(st.players)) if (p.retired && p.retiredSeason === st.season - 1 && !p.foreign && !p.hof) {
      const sc = G.hofScore(st, p); if (sc < G.HOF_MIN) continue;
      p.hof = true; const c = p.career || {};
      (st.hof = st.hof || []).push({ id: p.id, name: p.name, role: p.role, season: st.season - 1, score: sc, line: `${c.seasons || 0}시즌 ${c.games || 0}경기 ${c.k || 0}/${c.d || 0}/${c.a || 0} · MVP ${c.mvp || 0}회` });
      hofNews.push(`명예의 전당 입성: ${p.name} (${c.seasons || 0}시즌 · 통산 MVP ${c.mvp || 0}회)`);
    }
    // 은퇴한 지 두 시즌 지난 선수는 지운다(명예의 전당·시상 기록에 남은 선수는 둔다). 온라인 문서 크기 관리
    { const keep = new Set((st.awards || []).flatMap(a => [a.mvp, a.rookie, a.kills].filter(Boolean).map(r => r.id)));
      for (const p of Object.values(st.players)) if (p.retired && !p.hof && p.retiredSeason < st.season - 2 && !keep.has(p.id)) delete st.players[p.id]; }
    const rng = G.weekRng(st, 'rookies'); const used = new Set(Object.values(st.players).map(p => p.name));
    for (let i = 0; i < 12; i++) { const p = makePlayer(rng, used, ri(rng, 34, 52)); p.age = ri(rng, 17, 19); p.potential = Math.min(99, G.overall(p) + G.potGap(rng, p.age) + (rng() < 0.12 ? 8 : 0)); st.players[p.id] = p; } // 신인: 나이에 맞는 잠재 폭, 12%는 대형 유망주(+8)
    st.schedule = divSchedule(st, rng); st.regLen = st.schedule.length; st.div = {};
    st.news.push({ week: 0, text: `시즌 ${st.season} 개막 · 신인 12명 FA 시장 등장` });
    if (aw.mvp) st.news.push({ week: 0, text: `시즌 ${aw.season} 시상: 올해의 선수 ${aw.mvp.name}(${aw.mvp.teamName})${aw.rookie ? ` · 신인왕 ${aw.rookie.name}(${aw.rookie.teamName})` : ''} · 최다 처치 ${aw.kills.name}(${aw.kills.k}처치)`, off: true });
    for (const n of promoNews) st.news.push({ week: 0, off: true, ...n });
    for (const text of hofNews) st.news.push({ week: 0, text, off: true });
    for (const n of goalNews) st.news.push({ week: 0, off: true, text: n.text, tid: n.tid });
    G.setGoals(st);
    for (const text of st.offseasonNews || []) st.news.push({ week: 0, text, off: true });
    dealSponsors(st);
    st.news.push({ week: 0, text: patchNotes.length ? `시즌 개막 패치: 영웅 ${patchNotes.length}명 조정` : '시즌 개막 패치: 변경 없음' });
    if (eased) st.news.push({ week: 0, text: `비시즌 조정: 지난 패치로 바뀐 영웅 ${eased}명의 성능을 기본값 쪽으로 1/4 되돌림`, off: true });
    // 비시즌 자유계약 선수는 사람이 개막 주에 먼저 볼 수 있고, AI는 개막 주 경기가 끝날 때(endWeek) 움직인다
  };

  // 이번 주 경기 전부 진행 (skipTeamId 구단의 경기는 제외: 혼자 모드에서 직접 밴픽한 경기)
  // 한 경기(정규) 또는 3판 2선승(플레이오프)을 AI끼리 치른다. 마지막 세트 기록을 돌려준다(r.series = [a 승, b 승])
  // 선수가 최소 인원(3명) 미만인 구단은 경기 전에 가장 싼 자유계약 선수를 빚으로라도 채운다(경기가 멈추지 않게)
  function ensureFive(st, t) {
    while (t.roster.length < ROSTER_MIN) {
      const p = G.freeAgents(st).sort((a, b) => G.salaryOf(a) - G.salaryOf(b))[0]; if (!p) break;
      const sal = G.salaryOf(p); t.budget -= G.signFee(p); p.teamId = t.id; t.roster.push(p.id); p.contract = 1; p.salary = sal; p.faWeeks = 0;
      st.news.push({ week: st.week, text: `${t.name}, 선수가 모자라 ${p.name} 긴급 계약` });
    }
  }
  // 긴급 계약 미리 보기(상태를 바꾸지 않음): ensureFive 가 고를 선수와 같은 순서·같은 이적료
  G.emergencyPlan = function (st, t) {
    const need = Math.max(0, ROSTER_MIN - t.roster.length); if (!need) return null;
    const list = G.freeAgents(st).sort((a, b) => G.salaryOf(a) - G.salaryOf(b)).slice(0, need)
      .map(p => ({ id: p.id, name: p.name, role: p.role, age: p.age, ovr: G.overall(p), salary: G.salaryOf(p), fee: G.signFee(p) }));
    const fee = list.reduce((s, x) => s + x.fee, 0);
    return { need, short: need - list.length, list, fee, pay: list.reduce((s, x) => s + x.salary, 0), after: t.budget - fee };
  };
  G.ensureFive = ensureFive; // 혼자 하기: 선수가 모자란 채로 경기를 시작하면 같은 규칙으로 채움(화면이 막히지 않게)
  // 시리즈 끝(BO3): 정규 리그 승패, 경기 수당·스폰서 승리금은 시리즈당 1번. wins = [ta 세트 승, tb 세트 승]
  // 결과 기록 보기: BO3 는 세트마다 기록이 있고 세트마다 블루(a)·레드(b)가 바뀐다. 시리즈 하나 = end 표시된 마지막 세트(예전 기록은 그대로 하나)
  G.isSerEnd = r => !r.best || !!r.end;
  G.isPair = (r, a, b) => (r.a === a && r.b === b) || (r.a === b && r.b === a);
  G.serScore = (r, a) => { const v = r.series || r.score, k = r.a === a ? 0 : 1; return [v[k], v[1 - k]]; }; // a 구단 기준 [내 세트, 상대 세트]
  // 경기 출전 경험치(보조): 두 능력치에 조금씩. 잘했다고 더 주지 않는다(개발자 21번)
  G.matchXp = (st, p) => { if (!p) return; const v = G.GROW.match * G.growK(st, p); for (const k of ['mech', 'team']) G.addXp(p, k, v); if (G.overall(p) > p.potential) p.potential = G.overall(p); };
  G.finishSeries = function (st, ta, tb, wins) {
    const win = wins[0] > wins[1] ? ta : tb, lose = win === ta ? tb : ta;
    if (!G.isPlayoffWeek(st)) { win.w++; lose.l++; }
    { // 시리즈 MVP: 이긴 팀 선수 중 세트 점수 합 1위 → 시즌 MVP 횟수 +1, 마지막 세트 기록에 smvp
      const key = [ta.id, tb.id].sort().join('|'), o = (st.serAcc || {})[key] || {}; let best = null, bs = -1e9;
      for (const [pid, v] of Object.entries(o)) { const p = st.players[pid]; if (p && p.teamId === win.id && v > bs) { bs = v; best = p; } }
      if (best) { best.season.mvp++; const r = st.results[st.results.length - 1]; if (r && [r.a, r.b].sort().join('|') === key) r.smvp = best.id; }
      for (const pid of Object.keys(o)) G.matchXp(st, st.players[pid]); // 경기 경험: 시리즈당 한 번(세트 수와 무관)
      if (st.serAcc) { delete st.serAcc[key]; if (!Object.keys(st.serAcc).length) delete st.serAcc; }
    }
    win.budget += Math.round(G.MATCH_PAY[0] * G.divPay(win)) + (G.sponsorOf(win).win || 0); lose.budget += Math.round(G.MATCH_PAY[1] * G.divPay(lose));
  };
  // 한 세트의 블루(선픽)·레드: 1세트 = 일정의 홈(a), 이후 = 앞 세트 패자가 고름(AI 는 블루). 사람 쪽 선택은 화면에서 S.blue 로
  G.seriesDraftOpt = (best, set, used) => ({ order: best > 1 ? G.draftOrderFor(set) : undefined, locked: used });
  G.playFixture = function (st, ta, tb) {
    ensureFive(st, ta); ensureFive(st, tb);
    if (st.bo3) { // BO3/BO5 + 하드 피어리스
      const best = G.seriesBest(st), need = Math.ceil(best / 2), wins = [0, 0], used = []; let rec = null, set = 0, blue = 0;
      while (wins[0] < need && wins[1] < need) {
        set++;
        const [A, B] = blue === 0 ? [ta, tb] : [tb, ta];
        const rng = G.weekRng(st, 'auto' + ta.id + tb.id + (set > 1 ? 's' + set : ''));
        const sp = G.autoMatchSpecs(st, A, B, rng, null, null, G.seriesDraftOpt(best, set, used));
        const seed = rng() * 1e9 >>> 0;
        const res = new G.Sim(sp.a, sp.b, seed).run();
        const wT = res.winner === 0 ? A : B; wins[wT === ta ? 0 : 1]++;
        used.push(...sp.draft.picks[0], ...sp.draft.picks[1]);
        const end = wins[0] >= need || wins[1] >= need, sr = blue === 0 ? [...wins] : [wins[1], wins[0]];
        rec = G.applyResult(st, A, B, res, sp.a, sp.b, seed, { set, series: sr, best, end });
        blue = wT === ta ? 1 : 0; // 진 팀이 다음 세트 블루
      }
      G.finishSeries(st, ta, tb, wins);
      return rec;
    }
    const po = G.isPlayoffWeek(st), need = Math.ceil(G.seriesBest(st) / 2), wins = [0, 0];
    let rec = null, set = 0;
    while (wins[0] < need && wins[1] < need) {
      const rng = G.weekRng(st, 'auto' + ta.id + tb.id + (set ? 's' + set : ''));
      const sp = G.autoMatchSpecs(st, ta, tb, rng);
      const seed = rng() * 1e9 >>> 0;
      const res = new G.Sim(sp.a, sp.b, seed).run();
      wins[res.winner]++; set++;
      rec = G.applyResult(st, ta, tb, res, sp.a, sp.b, seed, po ? { set, series: [...wins] } : null);
    }
    return rec;
  };
  G.playWeek = function (st, skipTeamId) {
    const out = [];
    for (const [a, b] of G.thisWeekMatches(st)) {
      if (skipTeamId && (a === skipTeamId || b === skipTeamId)) continue;
      out.push(G.playFixture(st, G.team(st, a), G.team(st, b)));
    }
    return out;
  };
  // 문서 크기를 줄이기 위해 지난 시즌 결과의 스냅샷은 지운다
  G.trimResults = function (st) {
    st.results = st.results.filter(r => r.season >= st.season - 1); // 두 시즌 전 결과는 지운다(순위·기록은 honors·career에 남음)
    for (const r of st.results) if (r.season < st.season) { delete r.specA; delete r.specB; delete r.tacticLog; }
  };


  // ---------- 감독 행동 (온라인: 모든 사람이 같은 순서로 같은 행동을 적용해 같은 상태를 얻는다) ----------
  // 각 함수는 { ok, msg } 를 돌려준다. 입력은 남이 보낸 값일 수 있으므로 모두 검사한다.
  const R = (ok, msg) => ({ ok, msg });
  const mine = (t, pid) => typeof pid === 'string' && t.roster.includes(pid);
  G.ACTS = {
    sign(st, t, a) { const p = st.players[a.pid]; if (!p) return R(false, '없는 선수입니다.'); const fee = G.signFee(p), e = G.sign(st, t, a.pid); return e ? R(false, e) : R(true, `${p.name} 선수를 영입했습니다. (−${fee}G)`); },
    release(st, t, a) { const p = st.players[a.pid]; if (!p || !mine(t, a.pid)) return R(false, '우리 선수가 아닙니다.'); const fee = G.releaseFee(p), e = G.release(st, t, a.pid); return e ? R(false, e) : R(true, `${p.name} 선수를 방출했습니다. 위약금 −${fee}G`); },
    resign(st, t, a) { const p = st.players[a.pid]; if (!p) return R(false, '없는 선수입니다.'); const fee = G.resignFee(p), e = G.resign(st, t, a.pid); return e ? R(false, e) : R(true, `${p.name} 선수와 2시즌 재계약했습니다. (−${fee}G)`); },
    buy(st, t, a) { const p = st.players[a.pid]; if (!p) return R(false, '없는 선수입니다.'); const fee = G.transferFee(p, st), e = G.buyPlayer(st, t, a.pid); return e ? R(false, e) : R(true, `${p.name} 선수를 데려왔습니다. (이적료 −${fee.toLocaleString()}G)`); },
    facUp(st, t, a) { if (!G.FACILITIES[a.k]) return R(false, '없는 시설입니다.'); const e = G.upgradeFacility(t, a.k); return e ? R(false, e) : R(true, `${G.FACILITIES[a.k].label} ${G.facLv(t, a.k)}단계 완공`); },
    sponsor(st, t, a) { const i = a.i | 0; if (t.sponsor || !t.offers || !t.offers[i]) return R(false, '이미 스폰서가 있습니다.'); t.sponsor = t.offers[i]; return R(true, `${t.sponsor.name}(${t.sponsor.kind})과 스폰서 계약을 맺었습니다.`); },
    move(st, t, a) { const i = t.roster.indexOf(a.pid), j = a.dir === 'up' ? i - 1 : i + 1; if (i < 0 || j < 0 || j >= t.roster.length) return R(false, ''); [t.roster[i], t.roster[j]] = [t.roster[j], t.roster[i]]; return R(true, ''); },
    train(st, t, a) {
      if (!mine(t, a.pid) || !(a.focus in G.TRAIN_OPTIONS)) return R(false, '');
      const cur = t.train[a.pid] || {}, nx = { ...cur, focus: a.focus };
      if (a.hero && G.HERO_BY_ID[a.hero]) nx.hero = a.hero;
      if (nx.focus === 'hero' && !nx.hero) nx.hero = G.topHeroes(st.players[a.pid], 1)[0]?.[0];
      t.train[a.pid] = nx; return R(true, '');
    },
    rename(st, t, a) { const p = st.players[a.pid], n = String(a.name || '').replace(/\s+/g, ' ').trim();
      if (!p || !mine(t, a.pid)) return R(false, '우리 선수가 아닙니다.'); if (!n || [...n].length > 12) return R(false, '이름은 1~12자로 정해 주세요.');
      if (Object.values(st.players).some(o => o !== p && !o.retired && o.name === n)) return R(false, '같은 이름의 선수가 있습니다.');
      const old = p.name; p.name = n; return R(true, `${old} → ${n} 이름을 바꿨습니다.`); },
    color(st, t, a) { if (!G.TEAM_COLORS.includes(a.color) || G.divTeams(st, G.divOf(t)).some(x => x !== t && x.color === a.color)) return R(false, '다른 구단이 쓰는 색입니다.'); t.color = a.color; return R(true, ''); },
  };
  // 온라인 참가: 빈 AI 구단 하나를 맡는다. 첫 시즌 개막 전이면 방장과 같은 조건(종합 48 안팎 6명, 스폰서 직접 선택)으로 새로 꾸린다
  G.joinTeam = function (st, uid, name) {
    if (st.teams.some(t => t.owner === uid)) return R(false, '');
    const t = [...st.teams].sort((a, b) => G.divOf(b) - G.divOf(a)).find(t => !t.human); if (!t) return R(false, '남은 구단이 없습니다.'); // 3부부터 채운다
    t.human = true; t.owner = uid; t.tactic = 'balanced'; t.train = {};
    const nm = String(name || '').trim().slice(0, 16);
    if (nm && !st.teams.some(x => x !== t && x.name === nm)) t.name = nm;
    if (st.season === 1 && st.week === 0 && G.phaseOf(st) === 'spring' && !st.results.length) {
      const rng = G.weekRng(st, 'join' + uid), used = new Set(Object.values(st.players).map(p => p.name));
      t.roster.forEach(id => delete st.players[id]); t.roster = [];
      // 3대3: 혼자 하기 새 리그와 같게 5명(역할 하나를 무작위로 비움), 종합 높은 순(앞 3명 주전)
      const roles = ['TANK', 'FIGHTER', 'ASSASSIN', 'MARKSMAN', 'MAGE', 'SUPPORT'], skip = roles[Math.floor(rng() * roles.length)];
      for (const r of roles) { if (r === skip) continue; const p = makePlayer(rng, used, 48, r); p.teamId = t.id; st.players[p.id] = p; t.roster.push(p.id); }
      t.roster.sort((a, b) => G.overall(st.players[b]) - G.overall(st.players[a]));
      t.budget = 2500; t.sponsor = null;
    }
    if (st.week === 0 && G.phaseOf(st) === 'spring' && !st.results.some(r => r.season === st.season)) G.setGoals(st);
    t.roster.sort((a, b) => G.overall(st.players[b]) - G.overall(st.players[a]));
    st.news.push({ week: st.week, text: `${t.name} 감독이 리그에 합류했습니다.` });
    return R(true, `이제 ${t.name} 감독입니다.`);
  };
  // 행동 하나 적용 (ctx.clock: 지금 주차 번호)
  G.applyAct = function (st, act, ctx) {
    if (!act || typeof act.type !== 'string') return R(false, '');
    const a = act.args || {};
    if (act.type === 'join') return G.joinTeam(st, act.by, a.name);
    const t = st.teams.find(t => t.human && t.owner === act.by); if (!t) return R(false, '');
    if (act.type === 'ready') { t.ready = typeof a.on === 'boolean' ? (a.on ? ctx.clock : -1) : (t.ready === ctx.clock ? -1 : ctx.clock); return R(true, ''); } // on 이 있으면 원하는 상태로(두 번 눌러도 같은 결과), 예전 기록은 뒤집기
    const f = G.ACTS[act.type]; if (!f) return R(false, '');
    try { return f(st, t, a); } catch (e) { return R(false, ''); }
  };
  // 리그를 떠난 감독의 구단은 AI가 맡는다
  G.releaseAbsent = function (st, memberUids) {
    for (const t of st.teams) if (t.human && t.owner && !memberUids.includes(t.owner)) {
      t.human = false; delete t.owner; delete t.prefs; t.tactic = 'balanced';
      st.news.push({ week: st.week, text: `${t.name} 감독이 리그를 떠나 코치진이 구단을 맡습니다.` });
    }
  };

  // 순위: BO3 = 시리즈 승 → 세트 득실 → 상대 전적(이번 단계 정규 리그 맞대결 시리즈 승) → 처치 득실. 예전 = 승 → 처치 득실 → 포탑
  const h2h = (st, a, b) => { let n = 0; for (const r of st.results) if (r.end && !r.playoff && r.season === st.season && (r.phase || 'spring') === G.phaseOf(st) && ((r.a === a.id && r.b === b.id) || (r.a === b.id && r.b === a.id))) n += r.winner === a.id ? 1 : -1; return n; };
  G.standings = (st, d) => G.divTeams(st, d || G.myDiv(st)).sort(st.bo3 ? (a, b) => b.w - a.w || ((b.sw || 0) - (b.sl || 0)) - ((a.sw || 0) - (a.sl || 0)) || h2h(st, b, a) || b.kd - a.kd || b.towers - a.towers
    : (a, b) => b.w - a.w || b.kd - a.kd || b.towers - a.towers);
  G.thisWeekMatches = st => st.schedule[st.week] || [];
})(typeof window !== 'undefined' ? (window.G = window.G || {}) : (globalThis.G = globalThis.G || {}));
