// 오리지널 게임 데이터: 영웅, 역할, 전술, 이름 생성
(function (G) {
  // ---- 결정론적 난수 ----
  G.makeRng = function (seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  G.hashStr = function (s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return h >>> 0;
  };

  // ---- 역할 기본 능력치 (as = 공격 간격 틱, spd = 틱당 이동) ----
  G.ROLES = {
    TANK:     { label: '탱커',   hp: 1550, atk: 46, range: 42,  as: 12, armor: 45, spd: 3.3, front: true },
    FIGHTER:  { label: '전사',   hp: 1200, atk: 62, range: 45,  as: 10, armor: 28, spd: 3.6, front: true },
    ASSASSIN: { label: '암살자', hp: 980,  atk: 76, range: 40,  as: 9,  armor: 22, spd: 4.1, front: true },
    MARKSMAN: { label: '사수',   hp: 780,  atk: 66, range: 165, as: 10, armor: 12, spd: 3.4, front: false },
    MAGE:     { label: '마법사', hp: 760,  atk: 48, range: 150, as: 13, armor: 12, spd: 3.4, front: false },
    SUPPORT:  { label: '서포터', hp: 900,  atk: 34, range: 140, as: 13, armor: 18, spd: 3.4, front: false },
  };

  // ---- 영웅 30명 (전부 오리지널) ----
  // skill.kind: stun, aoestun, aoe, nuke, execute, siphon, dash, blink, spin, drain, heal, teamheal, shield, teamshield, rally, haste, hook
  G.HEROES = [
    { id: 'ironward',  name: '무겸', title: '철갑수호자', glyph: '무', role: 'TANK',     skill: { kind: 'stun',       name: '방패 강타',   cd: 90,  dmg: 90,  stun: 14, range: 70 } },
    { id: 'boulder',   name: '바우', title: '바위주먹', glyph: '바', role: 'TANK',     skill: { kind: 'aoestun',    name: '지면 붕괴',   cd: 120, dmg: 70,  stun: 12, radius: 70, range: 60 } },
    { id: 'frostwall', name: '설하', title: '서리방벽', glyph: '설', role: 'TANK',     skill: { kind: 'teamshield', name: '얼음 장막',   cd: 130, shield: 180, radius: 150, dur: 40 } },
    { id: 'redaxe',    name: '홍도', title: '붉은도끼', glyph: '홍', role: 'FIGHTER',  skill: { kind: 'spin',       name: '회오리 도끼', cd: 80,  dmg: 120, radius: 70 } },
    { id: 'twinblade', name: '쌍월', title: '쌍칼낭인', glyph: '쌍', role: 'FIGHTER',  skill: { kind: 'dash',       name: '질풍 베기',   cd: 75,  dmg: 170, range: 230 } },
    { id: 'lancer',    name: '창곤', title: '돌격창기사', glyph: '창', role: 'FIGHTER',  skill: { kind: 'dash',       name: '돌격',       cd: 110, dmg: 90,  stun: 10, range: 260 } },
    { id: 'monk',      name: '혜각', title: '대지수도승', glyph: '혜', role: 'FIGHTER',  skill: { kind: 'drain',      name: '기공 파동',   cd: 100, dmg: 90,  heal: 130, radius: 90 } },
    { id: 'shade',     name: '묵영', title: '그림자', glyph: '묵', role: 'ASSASSIN', skill: { kind: 'blink',      name: '암영 습격',   cd: 90,  dmg: 260, range: 320 } },
    { id: 'viper',     name: '독고', title: '독니', glyph: '독', role: 'ASSASSIN', skill: { kind: 'nuke',       name: '맹독 비수',   cd: 70,  dmg: 160, range: 120 } },
    { id: 'gale',      name: '풍랑', title: '바람검객', glyph: '풍', role: 'ASSASSIN', skill: { kind: 'dash',       name: '칼바람 일섬', cd: 80,  dmg: 150, range: 250 } },
    { id: 'hawkeye',   name: '해동', title: '매의눈', glyph: '해', role: 'MARKSMAN', skill: { kind: 'nuke',       name: '저격',       cd: 110, dmg: 230, range: 320 } },
    { id: 'repeater',  name: '연노', title: '연발석궁', glyph: '연', role: 'MARKSMAN', skill: { kind: 'haste',      name: '속사',       cd: 120, mult: 2.1, dur: 40 } },
    { id: 'arrowrain', name: '우전', title: '화살비', glyph: '우', role: 'MARKSMAN', skill: { kind: 'aoe',        name: '화살 폭우',   cd: 100, dmg: 105, radius: 80, range: 260 } },
    { id: 'pyro',      name: '화린', title: '불꽃술사', glyph: '화', role: 'MAGE',     skill: { kind: 'aoe',        name: '화염구',     cd: 75,  dmg: 140, radius: 70, range: 230 } },
    { id: 'storm',     name: '뇌진', title: '번개술사', glyph: '뇌', role: 'MAGE',     skill: { kind: 'stun',       name: '낙뢰',       cd: 90,  dmg: 170, stun: 10, range: 240 } },
    { id: 'frostwitch',name: '빙희', title: '얼음마녀', glyph: '빙', role: 'MAGE',     skill: { kind: 'aoestun',    name: '빙결',       cd: 130, dmg: 110, stun: 14, radius: 75, range: 220 } },
    { id: 'starlight', name: '별하', title: '별빛치유사', glyph: '별', role: 'SUPPORT',  skill: { kind: 'heal',       name: '별빛 치유',   cd: 70,  heal: 320, range: 230 } },
    { id: 'drummer',   name: '북채', title: '전쟁북', glyph: '북', role: 'SUPPORT',  skill: { kind: 'rally',      name: '진격의 북',   cd: 120, mult: 1.5, radius: 220, dur: 60 } },
    { id: 'spirit',    name: '누리', title: '수호정령', glyph: '누', role: 'SUPPORT',  skill: { kind: 'shield',     name: '정령의 가호', cd: 60,  shield: 260, dur: 40, range: 240 } },
    { id: 'chainer',   name: '철쇄', title: '사슬술사', glyph: '철', role: 'SUPPORT',  skill: { kind: 'hook',       name: '쇠사슬',     cd: 160, dmg: 40,  stun: 6, range: 280 } },
    { id: 'turtle',    name: '거암', title: '거북요새', glyph: '거', role: 'TANK',     skill: { kind: 'spin',       name: '등껍질 충격', cd: 110, dmg: 60,  stun: 10, radius: 80 } },
    { id: 'steelbear', name: '곰쇠', title: '강철곰', glyph: '곰', role: 'TANK',     skill: { kind: 'drain',      name: '포효',       cd: 100, dmg: 60,  heal: 200, radius: 85 } },
    { id: 'berserker', name: '광혈', title: '광전사', glyph: '광', role: 'FIGHTER',  skill: { kind: 'haste',      name: '광폭화',     cd: 100, mult: 2.0, dur: 45, heal: 180 } },
    { id: 'moonshade', name: '월영', title: '달그림자', glyph: '월', role: 'ASSASSIN', skill: { kind: 'execute',    name: '월식 처형',   cd: 90,  dmg: 90,  exec: 0.35, range: 110 } },
    { id: 'jester',    name: '깨비', title: '가면광대', glyph: '깨', role: 'ASSASSIN', skill: { kind: 'blink',      name: '깜짝 상자',   cd: 95,  dmg: 170, range: 280 } },
    { id: 'gunner',    name: '천둥', title: '포병', glyph: '천', role: 'MARKSMAN', skill: { kind: 'aoe',        name: '포격',       cd: 120, dmg: 125, radius: 60, range: 340 } },
    { id: 'hunter',    name: '산이', title: '사냥꾼', glyph: '산', role: 'MARKSMAN', skill: { kind: 'execute',    name: '마무리 사격', cd: 80,  dmg: 80,  exec: 0.2, range: 260 } },
    { id: 'sandmage',  name: '황진', title: '모래술사', glyph: '황', role: 'MAGE',     skill: { kind: 'aoestun',    name: '모래 폭풍',   cd: 120, dmg: 90,  stun: 12, radius: 85, range: 230 } },
    { id: 'soulmage',  name: '귀령', title: '혼령술사', glyph: '귀', role: 'MAGE',     skill: { kind: 'siphon',     name: '영혼 흡수',   cd: 80,  dmg: 185, heal: 0.6, range: 220 } },
    { id: 'blossom',   name: '다솜', title: '꽃의무녀', glyph: '다', role: 'SUPPORT',  skill: { kind: 'teamheal',   name: '꽃비',       cd: 120, heal: 180, radius: 170 } },
  ];
  // 같은 역할 안에서도 영웅마다 기본 능력치가 다르게: 스킬 성격에 따른 기울기 + 이름 해시로 작은 개성
  const SKILL_LEAN = {
    heal: { atk: 0.9, hp: 1.05 }, teamheal: { atk: 0.88, hp: 1.08, spd: 0.97 }, shield: { hp: 1.1, atk: 0.92 }, teamshield: { hp: 1.12, atk: 0.9, armor: 1.1 },
    aoe: { range: 1.1, atk: 0.95, hp: 0.95 }, aoestun: { range: 1.05, hp: 1.04, atk: 0.92 }, nuke: { atk: 1.1, hp: 0.92 }, execute: { atk: 1.08, as: 0.94, hp: 0.94 },
    siphon: { atk: 1.04, hp: 0.97, armor: 1.08 }, dash: { spd: 1.07, hp: 1.03, armor: 0.94 }, blink: { spd: 1.08, hp: 0.9, atk: 1.06 }, hook: { hp: 1.08, range: 1.1, atk: 0.9 },
    stun: { hp: 1.08, armor: 1.08, atk: 0.93 }, spin: { hp: 1.05, armor: 1.05, spd: 0.96 }, drain: { hp: 1.06, atk: 0.97, as: 1.04 }, rally: { as: 0.92, hp: 1.02, atk: 0.95 }, haste: { as: 0.9, atk: 1.05, hp: 0.95 },
  };
  const hh = (str, k) => { let x = 2166136261; for (const c of str + k) x = Math.imul(x ^ c.charCodeAt(0), 16777619); return ((x >>> 0) % 1000) / 1000; };
  G.HEROES.forEach(h => {
    const L = SKILL_LEAN[h.skill.kind] || {}, r = G.ROLES[h.role], m = {};
    for (const k of ['hp', 'atk', 'range', 'as', 'armor', 'spd']) m[k] = (L[k] || 1) * (1 + (hh(h.id, k) - 0.5) * 0.08);
    h.stats = { hp: Math.round(r.hp * m.hp / 10) * 10, atk: Math.round(r.atk * m.atk), range: Math.round(r.range * m.range), as: +(r.as * m.as).toFixed(1), armor: Math.round(r.armor * m.armor), spd: +(r.spd * m.spd).toFixed(2) };
  });
  G.HERO_BY_ID = {};
  G.HEROES.forEach(h => (G.HERO_BY_ID[h.id] = h));

  // ---- 전술 ----
  G.TACTICS = {
    // 수치는 tools/tactics.js(실제 밴픽)와 같은 능력치·무작위 조합 시험으로 맞춤(12-12): 네 전술 평균 승률 48~54%, 상성 쪽은 약 60~68%
    balanced: { label: '균형',  desc: '무난하게 싸우고 밀어냅니다. 크게 유리한 상대도, 불리한 상대도 없습니다.', retreat: 0.04, aggro: 0, siege: 25, dive: false, kite: false, focus: 0 },
    dive:     { label: '돌격',  desc: '빠르게 파고들어 적 후열을 먼저 노립니다. 거리를 벌리려는 견제형 팀에 강하고, 자기 넥서스를 끼고 받아치는 팀에는 약합니다.', retreat: 0.05, aggro: 30, siege: -10, dive: false, kite: false, focus: 20, back: 30, haste: 0.15 },
    poke:     { label: '포킹',  desc: '원거리 영웅이 거리를 두고 견제하며, 근접 적이 붙으면 뒷걸음질칩니다. 느리게 밀고 들어오는 팀에 강하고, 한꺼번에 파고드는 팀에는 약합니다.', retreat: 0.05, aggro: 40, siege: 0, dive: false, kite: true, focus: 0 },
    siege:    { label: '운영',  desc: '정면 교전을 피하고 빈틈이 보이면 넥서스를 먼저 치며, 싸움은 우리 넥서스 근처에서 받습니다. 파고드는 팀에 강하고, 멀리서 깎는 팀에는 약합니다.', retreat: 0.02, aggro: -40, siege: 35, dive: false, kite: false, focus: 0 },
  };
  // 전술 상성(조합 이론의 돌진 > 견제 > 받아치기 > 돌진): 유리한 쪽이 교전에서 얻는 이점
  G.TAC_EDGE = { dive: 'poke', poke: 'siege', siege: 'dive' };

  // ---- 선수 특성 (경기·성장에 영향) ----
  G.TRAITS = {
    // 전투
    teamfight:  { cat: '전투', label: '한타 장인', desc: '주변에 적 영웅이 3명 이상이면 피해 +8%', rare: true },
    clutch:     { cat: '전투', label: '클러치',   desc: '체력 35% 미만일 때 피해 +12%', rare: true },
    siege:      { cat: '전투', label: '공성 전문', desc: '넥서스 피해 +25%' },
    hunter:     { cat: '전투', label: '마무리',   desc: '체력 30% 미만 적 영웅에게 피해 +12%' },
    caster:     { cat: '전투', label: '스킬 장인', desc: '스킬 재사용 대기시간 -12%' },
    duelist:    { cat: '전투', label: '솔로킬 장인', desc: '주변에 아군 영웅이 없을 때 적 영웅에게 피해 +15%', rare: true },
    earlygame:  { cat: '전투', label: '초반 강자', desc: '경기 시작 8분까지 피해 +10%' },
    lategame:   { cat: '전투', label: '후반 캐리', desc: '경기 10분 이후 피해 +10%' },
    comeback:   { cat: '전투', label: '역전의 명수', desc: '팀 처치가 3 이상 뒤질 때 피해 +10%' },
    sturdy:     { cat: '전투', label: '맷집',     desc: '받는 피해 -5%' },
    healer:     { cat: '전투', label: '치유 손길', desc: '주는 회복·보호막 +25%' },
    swift:      { cat: '전투', label: '날쌘 발',   desc: '이동 속도 +3%' },
    charger:    { cat: '전투', label: '돌격대장', desc: '피해 +8%, 대신 후퇴를 늦게 해 위험을 감수' },
    farmer:     { cat: '전투', label: '파밍 장인', desc: '시간당 골드 +50%' },
    // 판단·팀
    survivor:   { cat: '판단', label: '생존왕',   desc: '조금 더 일찍 후퇴해 덜 죽음' },
    shotcaller: { cat: '판단', label: '오더',     desc: '살아 있는 동안 팀 전체 피해 +4%', rare: true },
    specialist: { cat: '판단', label: '원챔 장인', desc: '숙련도 80 이상 영웅으로 출전하면 실력 +6%', rare: true },
    flexible:   { cat: '판단', label: '만능형',   desc: '안 해본 영웅도 기본 숙련도 40 (보통 25)' },
    // 멘탈·관리
    steady:     { cat: '멘탈', label: '강철 멘탈', desc: '경기 출전 시 컨디션이 절반만 떨어짐' },
    leader:     { cat: '멘탈', label: '리더십',   desc: '같이 출전한 동료의 컨디션 하락 -2', rare: true },
    veteran:    { cat: '멘탈', label: '노련함',   desc: '노쇠기 능력치 하락이 절반' },
    // 성장·계약
    grower:     { cat: '성장', label: '노력파',   desc: '훈련 성장량 +40%' },
    mentor:     { cat: '성장', label: '멘토',     desc: '같은 팀 22세 이하 선수의 훈련 성장량 +15%', rare: true },
    loyal:      { cat: '계약', label: '원클럽맨', desc: '주급 -20%, 다른 구단의 이적 제안을 거절' },
    // 나쁜 특성
    tilt:       { cat: '멘탈', label: '유리 멘탈', desc: '처치 수가 5 이상 뒤지면 피해 -8%', bad: true },
    choke:      { cat: '멘탈', label: '새가슴',   desc: '체력 35% 미만일 때 피해 -10%', bad: true },
    slowstart:  { cat: '전투', label: '슬로 스타터', desc: '경기 시작 5분까지 피해 -10%', bad: true },
    greedy:     { cat: '판단', label: '욕심쟁이', desc: '후퇴가 늦어 자주 끊김', bad: true },
    erratic:    { cat: '멘탈', label: '기복',     desc: '경기마다 실력이 -8%~+8% 사이로 흔들림', bad: true },
    lazy:       { cat: '성장', label: '게으름',   desc: '훈련 성장량 -35%', bad: true },
    pricey:     { cat: '계약', label: '돈 밝힘',  desc: '주급 +25%', bad: true },
  };

  // ---- 이름 생성 ----
  // 프로게이머 닉네임처럼 짧은 영문 핸들 위주, 가끔 한글 별명
  const SYL = ['ka', 'ro', 'mi', 'zu', 'te', 'do', 'ri', 'na', 'vo', 'shi', 'ku', 'ye', 'lo', 'pa', 'ze', 'gu', 'ha', 'ji', 'bo', 'le', 'ma', 'si', 'ra', 'du', 'ne', 'ky', 'ta', 'po', 'chi', 'wo'];
  const END = ['', '', '', 'n', 'x', 'k', 's', 'r', 'y', 'm', 'l'];
  const KOR = ['새우깡', '눈사람', '라면왕', '감자', '형광펜', '오징어', '두부', '찹쌀떡', '고등어', '호빵', '양말', '꿀벌', '물개', '곶감', '참치캔', '미역'];
  const cap = w => w[0].toUpperCase() + w.slice(1);
  G.makeNick = function (rng, used) {
    const pick = a => a[Math.floor(rng() * a.length)];
    for (let i = 0; i < 80; i++) {
      const r = rng();
      let n;
      if (r < 0.12) n = pick(KOR);
      else {
        let w = pick(SYL) + (rng() < 0.55 ? pick(SYL) : '') + pick(END);
        if (w.length < 3) w += pick(SYL);
        if (rng() < 0.12) w = w.toLowerCase();
        else if (rng() < 0.06) w = w.toUpperCase();
        else w = cap(w);
        if (rng() < 0.08) w += pick(['7', '99', '0', '1']);
        n = w;
      }
      if (!used.has(n)) { used.add(n); return n; }
    }
    return 'Player' + Math.floor(rng() * 9999);
  };
  // 가상의 후원사 + 팀 이름 (실제 기업·구단과 무관)
  const CITY = ['새벽우유', '동남해운', '청솔식품', '미리내제과', '고래방앗간', '백두정밀', '산들은행', '용궁PC방', '두꺼비보험', '한밭철강', '노을택배', '솔개항공', '은하택시', '바다약국', '들꽃제약', '구름제빵', '호랑이운수', '금강전자', '소금창고', '파도식당', '청기와건설', '까마귀상회', '느티나무신협', '남산통신', '두루미여객', '모래시계', '갈매기수산', '삼거리정육'];
  const MASCOT = ['게이밍', 'e스포츠', '레드윙', '블랙독', '불나방', 'RX', '팔팔', '번개', '까치', 'NOVA', '해적단', '독수리', '울프', '스톰', '타이거즈', '팔콘', '레이븐', '크루', '다이브', '히트', '블레이즈', '포스', '윙스', '고블린', '도깨비', '너구리', '삵', '수달'];
  G.makeTeamName = function (rng, used) {
    for (let i = 0; i < 50; i++) {
      const c = CITY[Math.floor(rng() * CITY.length)];
      const n = c + ' ' + MASCOT[Math.floor(rng() * MASCOT.length)];
      const m = n.slice(c.length + 1);
      if (![...used].some(u => u.startsWith(c + ' ') || u.endsWith(' ' + m))) { used.add(n); return n; } // 도시·별명 둘 다 겹치지 않게
    }
    return '무명 구단';
  };
  // ---------- 숨은 상성 (화면에 표로 보여 주지 않음. 경기를 보며 알아내는 요소) ----------
  // 스킬과 역할에서 성향 태그를 뽑고, 태그끼리의 규칙으로 영웅 쌍마다 유불리 점수(-2~+2)를 만든다.
  const TAGS = {};
  for (const h of G.HEROES) {
    const k = h.skill.kind, t = new Set();
    if (['stun', 'aoestun', 'hook'].includes(k) || h.skill.stun) t.add('cc');
    if (['blink', 'dash'].includes(k)) t.add('dive');
    if (['nuke', 'blink', 'execute'].includes(k) || (h.skill.dmg || 0) >= 170) t.add('burst');
    if ((h.role === 'MARKSMAN' || h.role === 'MAGE') && (h.skill.range || 0) >= 230 && !t.has('cc')) t.add('poke');
    if (['heal', 'teamheal', 'drain', 'siphon'].includes(k) || (k === 'haste' && h.skill.heal)) t.add('sustain');
    if (['shield', 'teamshield'].includes(k)) t.add('guard');
    if (k === 'haste' || k === 'rally') t.add('dps');
    if (h.role === 'TANK') t.add('front');
    if (h.role === 'MARKSMAN' || h.role === 'MAGE') t.add('squishy');
    TAGS[h.id] = t;
  }
  // [공격 쪽 태그, 받는 쪽 태그, 점수]
  const RULES = [['cc', 'dive', 1], ['dive', 'squishy', 1], ['guard', 'burst', 1], ['front', 'burst', 1], ['burst', 'sustain', 1],
    ['poke', 'front', 1], ['sustain', 'poke', 1], ['dps', 'front', 1], ['cc', 'dps', 1], ['dive', 'poke', 1]];
  const raw = (a, b) => RULES.reduce((n, [x, y, v]) => n + (TAGS[a].has(x) && TAGS[b].has(y) ? v : 0), 0);
  G.COUNTER = {};
  for (const a of G.HEROES) { G.COUNTER[a.id] = {}; for (const b of G.HEROES) G.COUNTER[a.id][b.id] = Math.max(-2, Math.min(2, raw(a.id, b.id) - raw(b.id, a.id))); }
  G.COUNTER_K = 0.25; // 유불리 1점당 피해 배율
  // 숨은 조합 시너지: 같은 팀에 [태그A, 태그B]가 함께 있으면 그 둘이 주는 피해가 오른다
  const SYN = [['cc', 'burst'], ['rally', 'dps'], ['guard', 'squishy'], ['sustain', 'front'], ['front', 'poke'], ['cc', 'poke']];
  for (const h of G.HEROES) if (h.skill.kind === 'rally') TAGS[h.id].add('rally');
  G.synergyOf = function (ids) { // 영웅 id 배열 → 각 영웅의 시너지 짝 수
    const out = {};
    for (const a of ids) { let n = 0; for (const b of ids) if (a !== b) for (const [x, y] of SYN) if ((TAGS[a].has(x) && TAGS[b].has(y)) || (TAGS[a].has(y) && TAGS[b].has(x))) { n++; break; } out[a] = Math.min(3, n); }
    return out;
  };
  G.SYN_K = 0.08; // 시너지 짝 하나당 피해 배율
  G.HERO_TAGS = TAGS;
  G.TEAM_COLORS = ['#5b8fd9', '#d9604f', '#d8ab4a', '#78b06a', '#9f86d1', '#d4849f', '#55aea5', '#df8a46'];
})(typeof window !== 'undefined' ? (window.G = window.G || {}) : (globalThis.G = globalThis.G || {}));
