// 화면 UI (빌드 도구 없는 순수 JS)
(function (G) {
  const SAVE_KEY = 'bladebridge_league_v1';
  const app = { st: null, tab: 'home', screen: 'start', draft: null, match: null, hover: null, flash: '' };
  const $app = document.getElementById('app');
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const SIDE_COLORS = ['#3f86ff', '#ff4a3d'];

  // 상태 변경: 온라인 리그면 Firestore 트랜잭션, 혼자 모드면 로컬 저장. fn은 문자열을 돌려주면 안내 문구로 표시
  async function act(fn) {
    if (app.online) {
      try { const msg = await G.Online.mutate(app.online.id, st => fn(st)); if (msg) { app.flash = esc(msg); render(); } }
      catch (e) { app.flash = esc(e.message || String(e)); render(); }
      return;
    }
    const msg = fn(app.st); if (msg) app.flash = esc(msg); save(); render();
  }
  function save() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(app.st)); } catch (e) { console.warn(e); } }
  function load() { try { const s = localStorage.getItem(SAVE_KEY); return s ? JSON.parse(s) : null; } catch (e) { return null; } }

  // ---------- 공용 조각 ----------
  // 영웅 초상화(역할색 테두리). 이미지가 없으면 onerror로 지워져 글자가 보임
  // 전신 도트 캐릭터 (24x32 원본을 정수 배율로). 그림이 없으면 초상 아이콘
  const unitPic = (h, k = 2, flip = false) => `<span class="unitpic" style="width:${24 * k}px;height:${32 * k}px"><img src="${G.UNIT_IMG_DIR || 'img/units/'}${h.id}.png" alt="${h.name}" style="width:${24 * k}px;height:${32 * k}px;${flip ? 'transform:scaleX(-1)' : ''}" onerror="this.replaceWith(Object.assign(document.createElement('img'),{src:'${G.HERO_IMG_DIR || 'img/heroes/'}${h.id}.webp',style:'width:100%;margin-top:30%'}))"></span>`;
  const glyph = (h, size = 34) => `<span class="glyph" title="${h.name}" style="background:${G.ROLE_COLOR[h.role]};width:${size}px;height:${size}px;font-size:${Math.round(size * 0.44)}px;position:relative;overflow:hidden;flex:none">${h.glyph}<img src="${G.HERO_IMG_DIR || 'img/heroes/'}${h.id}.webp" alt="" loading="lazy" onerror="this.remove()" style="position:absolute;left:0;top:0;width:100%;height:calc(100% - 3px);object-fit:cover;object-position:top"></span>`;
  const sbar = v => `<span class="statbar"><i style="width:${Math.min(100, v)}%;background:${v >= 70 ? '#7fc97f' : v >= 50 ? '#ece6d8' : '#6f685b'}"></i></span>${Math.round(v)}`;
  const roleLabel = r => G.ROLES[r].label;
  // ---- 도트 아이콘 (10x10 격자 → 캔버스 → data URL) ----
  const ICON_SRC = {
    coin: ['..aaaaaa..', '.abbbbbba.', 'abbccccbba', 'abcbbbbcba', 'abcbbbbcba', 'abcbbbbcba', 'abcbbbbcba', 'abbccccbba', '.abbbbbba.', '..aaaaaa..'],
    cup: ['aaaaaaaaaa', 'abbbbbbbba', 'abccbbbbba', '.abcbbbba.', '..abbbba..', '...abba...', '....ba....', '...abba...', '..aaaaaa..', '..abbbba..'],
    cal: ['.a..a..a..', 'aaaaaaaaaa', 'abbbbbbbba', 'acccccccca', 'acbcbcbcca', 'acccccccca', 'acbcbcbcca', 'acccccccca', 'acbcbccbca', 'aaaaaaaaaa'],
    sword: ['........aa', '.......aba', '......aba.', '.....aba..', 'a...aba...', '.a.aba....', '..aba.....', '..ca......', '.c.ca.....', 'c...c.....'],
    star: ['....a.....', '....a.....', '...aba....', 'aaabbbaaa.', '.abbbbba..', '..abbba...', '..abaaba..', '.aba..aba.', '.a......a.', '..........'],
    heart: ['.aa...aa..', 'abba.abba.', 'abbbabbba.', 'abbbbbbba.', '.abbbbba..', '..abbba...', '...aba....', '....a.....', '..........', '..........'],
    flag: ['aa........', 'abaaaaaa..', 'abbbbbbba.', 'abbbbbbba.', 'abbbbbba..', 'aaaaaaaa..', 'a.........', 'a.........', 'a.........', 'a.........'],
  };
  const ICON_COL = { coin: ['#6b4a12', '#f2c14e', '#fff0a8'], cup: ['#6b4a12', '#f2c14e', '#fff0a8'], cal: ['#3a3440', '#ff7a2a', '#efe6d6'], sword: ['#3a3440', '#d8d8e0', '#8a5a2a'], star: ['#6b4a12', '#f2c14e', '#fff'], heart: ['#5a1616', '#ff5d5d', '#fff'], flag: ['#3a3440', '#ff7a2a', '#fff'] };
  const ICONS = {};
  function iconUrl(name) {
    if (ICONS[name]) return ICONS[name];
    const g = ICON_SRC[name], c = document.createElement('canvas'); c.width = c.height = 10; const x = c.getContext('2d');
    g.forEach((row, y) => [...row].forEach((ch, i) => { const k = 'abc'.indexOf(ch); if (k >= 0) { x.fillStyle = ICON_COL[name][k]; x.fillRect(i, y, 1, 1); } }));
    return (ICONS[name] = c.toDataURL());
  }
  const icon = n => `<img class="ic" src="${iconUrl(n)}" alt="">`;
  // ---- 구단 문장 (팀색 방패 + 머리글자) ----
  const CRESTS = {};
  function crestUrl(t) {
    const key = t.name + t.color; if (CRESTS[key]) return CRESTS[key];
    const c = document.createElement('canvas'); c.width = c.height = 24; const x = c.getContext('2d');
    const rows = [[3, 20], [2, 22], [2, 22], [2, 22], [2, 22], [2, 22], [2, 22], [2, 22], [2, 22], [2, 22], [2, 22], [2, 22], [3, 21], [3, 21], [4, 20], [5, 19], [6, 18], [7, 17], [8, 16], [10, 14], [11, 13]];
    rows.forEach(([a, b], y) => { x.fillStyle = '#0b0a0c'; x.fillRect(a - 1, y + 1, b - a + 2, 1); });
    rows.forEach(([a, b], y) => { x.fillStyle = t.color; x.fillRect(a, y + 1, b - a, 1); });
    x.fillStyle = 'rgba(255,255,255,0.25)'; rows.slice(0, 10).forEach(([a, b], y) => x.fillRect(a, y + 1, 2, 1)); x.fillRect(3, 1, 17, 1);
    x.fillStyle = 'rgba(0,0,0,0.25)'; rows.forEach(([a, b], y) => x.fillRect(b - 2, y + 1, 2, 1));
    x.fillStyle = 'rgba(0,0,0,0.35)'; x.fillRect(5, 4, 14, 1); x.fillRect(12, 4, 1, 15);
    x.fillStyle = '#0b0a0c'; x.font = 'bold 12px Galmuri11, monospace'; x.textAlign = 'center'; x.fillText(t.name.trim()[0], 12.5, 16);
    x.fillStyle = '#fff'; x.fillText(t.name.trim()[0], 12, 15);
    return (CRESTS[key] = c.toDataURL());
  }
  const teamOf = (name, side) => (app.st && app.st.teams.find(t => t.name === name)) || { name, color: SIDE_COLORS[side] };
  const roleBadge = r => `<span class="role" style="--rc:${G.ROLE_COLOR[r]}">${roleLabel(r)}</span>`;
  const ovr = v => `<span class="ovr ${v >= 70 ? 'hi' : v >= 55 ? 'mid' : 'lo'}">${v}</span>`;
  const rankBadge = i => `<span class="rank r${i}">${i + 1}</span>`;
  const avatar = p => { const hid = G.topHeroes(p, 1)[0]?.[0]; return hid ? glyph(G.HERO_BY_ID[hid], 32) : ''; };
  // 경기 MVP 카드: 전신 스프라이트 3배 + 기록
  function mvpCard(p, res) {
    const h = res.heroes.find(x => x.playerId === p.id); if (!h) return `<p>MVP: <b>${esc(p.name)}</b></p>`;
    const def = G.HERO_BY_ID[h.heroId];
    return `<div class="mvp"><div class="mvp-art"><img src="${G.UNIT_IMG_DIR || 'img/units/'}${def.id}.png" onerror="this.style.display='none'" alt=""></div>
      <div><div class="mvp-tag">MVP</div><b style="font-size:24px">${esc(p.name)}</b><div class="dim">${def.name} · ${def.title || ''}</div>
      <div style="margin-top:6px">${icon('sword')}${h.k}/${h.d}/${h.a} &nbsp; 피해 ${h.dmg.toLocaleString()} &nbsp; ${icon('coin')}${h.gold.toLocaleString()}</div></div></div>`;
  }
  // 대진 포스터: 문장 + 이름 + 전적 + 주전들의 주력 영웅 얼굴
  function patchCard() {
    const P = app.st.lastPatch; if (!P || !P.items || !P.items.length || P.season !== app.st.season) return '';
    return `<div class="patch"><h3>${P.week ? '시즌 중간 패치' : '시즌 개막 패치'} <span class="dim" style="font-weight:400">${P.week ? P.week + '주' : ''}</span></h3>
      <div class="patch-list">${P.items.map(it => { const h = G.HERO_BY_ID[it.id]; return `<div class="pi ${it.up ? 'up' : 'down'}">${glyph(h, 28)}<b>${h.name}</b><span>${it.up ? '▲ 상향' : '▼ 하향'}</span><span class="dim">승률 ${it.wr}%</span></div>`; }).join('')}</div></div>`;
  }
  function poster(a, b) {
    const side = t => {
      const faces = G.starters(app.st, t).slice(0, 5).map(p => { const hid = G.topHeroes(p, 1)[0]?.[0]; return hid ? unitPic(G.HERO_BY_ID[hid], 2, t === b) : ''; }).join('');
      return `<div class="side">${crest(t, 48)}<b style="font-size:24px;color:${t.color};text-shadow:2px 2px 0 #0b0a0c">${esc(t.name)}</b><div class="dim">${t.w}승 ${t.l}패${t.human && t !== human() ? ' · 친구 구단' : ''}</div><div class="faces">${faces}</div></div>`;
    };
    return `<div class="poster">${side(a)}<div class="vs">VS</div>${side(b)}</div>`;
  }
  const crest = (t, size = 48, inline = false) => `<img class="crest" src="${crestUrl(t)}" style="width:${size}px;height:${size}px${inline ? `;display:inline-block;vertical-align:${-Math.round(size / 4)}px;margin:0 6px 0 0` : ''}" alt="">`;
  function skillText(h) {
    const s = h.skill;
    const m = {
      stun: `대상에게 피해 ${s.dmg}, ${s.stun / 10}초 기절`, nuke: `대상에게 피해 ${s.dmg}`, aoe: `범위 피해 ${s.dmg}`,
      aoestun: `범위 피해 ${s.dmg}, ${s.stun / 10}초 기절`, dash: `돌진해 피해 ${s.dmg}${s.stun ? `, ${s.stun / 10}초 기절` : ''}`,
      blink: `체력 낮은 적에게 순간이동해 피해 ${s.dmg}`, spin: `주변 적에게 피해 ${s.dmg}${s.stun ? `, ${s.stun / 10}초 기절` : ''}`,
      drain: `주변 피해 ${s.dmg}, 자신 회복`, heal: `아군 하나 회복 ${s.heal}`, teamheal: `주변 아군 모두 회복 ${s.heal}`,
      shield: `아군 하나에게 보호막 ${s.shield}`, teamshield: `주변 아군에게 보호막 ${s.shield}`, rally: `주변 아군 공격력 +${Math.round((s.mult - 1) * 100)}%`,
      haste: `공격 속도 ×${s.mult}${s.heal ? `, 체력 ${s.heal} 회복` : ''}`, hook: `적을 끌어와 피해 ${s.dmg}, 기절`,
      execute: `잃은 체력 비례 처형 피해`, siphon: `피해 ${s.dmg}, 준 피해 일부 흡혈`,
    }[s.kind] || '';
    return `${s.name}: ${m} (재사용 ${s.cd / 10}초)`;
  }
  const human = () => G.humanTeam(app.st);
  const traitTags = p => (p.traits || []).map(k => G.TRAITS[k] ? ` <span class="tag" title="${G.TRAITS[k].desc}" style="color:${G.TRAITS[k].bad ? 'var(--red)' : 'var(--gold)'}">${G.TRAITS[k].label}</span>` : '').join('');
  // 특성 사전 (로스터 탭)
  const traitDict = () => {
    const cats = {};
    for (const [k, x] of Object.entries(G.TRAITS)) (cats[x.cat || '기타'] = cats[x.cat || '기타'] || []).push(x);
    return `<details class="help"><summary>특성 ${Object.keys(G.TRAITS).length}종</summary>${Object.entries(cats).map(([c, list]) => `<p><b>${c}</b> ${list.map(x => `<span class="${x.bad ? 'red' : 'gold'}">${x.label}</span> ${x.desc}`).join(' · ')}</p>`).join('')}</details>`;
  };
  // 경기 기록표: 선수별 K/D/A, 피해, 회복, 골드
  function statsTable(res, sa, sb) {
    const maxD = Math.max(1, ...res.heroes.map(h => h.dmg));
    const row = h => `<tr><td>${glyph(G.HERO_BY_ID[h.heroId], 20)} ${esc(h.player)}</td><td>${h.k}/${h.d}/${h.a}</td>
      <td><span class="statbar" style="width:80px"><i style="width:${h.dmg / maxD * 100}%;background:${h.team ? 'var(--red)' : 'var(--accent)'}"></i></span>${h.dmg.toLocaleString()}</td><td>${h.heal.toLocaleString()}</td><td class="gold">${h.gold.toLocaleString()}</td></tr>`;
    return [0, 1].map(t => `<h3 style="margin-top:10px;color:${t ? 'var(--red)' : 'var(--blue)'}">${esc(t ? sb.name : sa.name)}${res.winner === t ? ' (승)' : ''}</h3>
      <table><tr><th>선수</th><th>K/D/A</th><th>영웅 피해</th><th>회복</th><th>골드</th></tr>${res.heroes.filter(h => h.team === t).map(row).join('')}</table>`).join('');
  }

  // ---------- 렌더 진입점 ----------
  function render() {
    if (app.screen === 'start') return renderStart();
    if (app.screen === 'draft') return renderDraft();
    if (app.screen === 'assign') return renderAssign();
    if (app.screen === 'match') return renderMatch();
    renderMain();
  }

  function onlineStartHtml() {
    const O = G.Online;
    if (!O.configured()) return '';
    if (!O.ready) return '<div class="panel"><h3>친구와 온라인 리그</h3><p class="dim">불러오는 중…</p></div>';
    if (!O.user) return `<div class="panel"><h3>친구와 온라인 리그</h3><p class="dim">친구마다 구단 하나씩. Google 계정으로 들어옵니다.</p><button class="primary" data-act="login">Google로 로그인</button></div>`;
    const last = O.lastLeague();
    return `<div class="panel"><h3>친구와 온라인 리그 <span class="dim" style="font-size:12px">${esc(O.user.displayName || '')}</span></h3>
      ${last ? `<button class="primary" data-act="openLeague" data-id="${esc(last)}">리그 ${esc(last)} 이어하기</button> ` : ''}
      <button data-act="createLeague">리그 개설 (방장)</button>
      <div class="row" style="margin-top:10px"><input id="joinCode" maxlength="6" placeholder="초대 코드" style="width:110px;margin:0"><button data-act="joinLeague">참가</button></div>
      <details class="help"><summary>규칙</summary><p>구단 이름은 위 칸에 적은 이름을 씁니다. 방장이 한 주씩 경기를 돌리고, 그 전까지 각 감독이 로스터·훈련·밴픽 순서·전술을 정해 둡니다.</p></details>
      <button data-act="logout" style="font-size:12px">로그아웃</button></div>`;
  }
  function renderStart() {
    const has = !!load();
    $app.innerHTML = `<div class="title-bg"><canvas id="demo" width="${G.MAP.W}" height="${G.MAP.H + 40}"></canvas></div>
      <div class="start"><div class="panel">
        <div class="logo">칼날다리 리그<small>E-SPORTS MANAGER</small></div>
        <p class="dim" style="margin:14px 0 16px">외길 전장 5대5. 선수 사 오고, 굴리고, 밴픽 짜고, 벤치에서 본다.</p>
        <label>구단 이름</label>
        <input id="teamName" maxlength="16" placeholder="예: 우리동네 FC" value="">
        <div class="row">
          <button class="primary" data-act="new">새 리그 시작</button>
          ${has ? '<button data-act="continue">이어하기</button>' : ''}
        </div>
        <p class="dim" style="margin-top:14px">혼자 하기 기록은 이 브라우저에만 남습니다.</p>
      </div>${onlineStartHtml()}</div>`;
    startDemo();
  }
  // 타이틀 뒤에서 도는 AI 시범 경기
  function startDemo() {
    if (app.demo && app.demo.running) return;
    const mkSpec = (name, ids, tactic) => ({ name, tactic, picks: ids.map((id, i) => ({ heroId: id, player: { id: name + i, name: ['Rora', 'Kum', 'Yer', 'Dul', 'Nado', 'Tel', 'Zex', 'Wolo', 'Kal', 'Pam'][i + (name === 'B' ? 5 : 0)], mech: 60, sense: 60, team: 60, condition: 80, mastery: { [id]: 60 } } })) });
    const newSim = () => {
      const r = G.makeRng(Date.now() & 0xffff), byRole = role => G.HEROES.filter(h => h.role === role).sort(() => r() - 0.5);
      const pick = () => ['TANK', 'FIGHTER', 'MARKSMAN', 'MAGE', 'SUPPORT'].map(role => byRole(role)[0].id);
      return new G.Sim(mkSpec('A', pick(), 'balanced'), mkSpec('B', pick(), 'dive'), (Math.random() * 1e9) >>> 0);
    };
    const D = app.demo = { running: true, sim: newSim(), fx: G.newMatchFx(), acc: 0, last: performance.now() };
    const tick = () => {
      if (app.screen !== 'start') { D.running = false; return; }
      const cv = document.getElementById('demo'); const now = performance.now();
      D.acc += Math.min(100, now - D.last) * G.TPS * 1.5 / 1000; D.last = now;
      while (D.acc >= 1 && !D.sim.ended) { D.sim.step(); D.acc -= 1; }
      if (D.sim.ended) { D.sim = newSim(); D.fx = G.newMatchFx(); }
      if (cv) G.drawSim(cv.getContext('2d'), D.sim, SIDE_COLORS, { fx: D.fx, alpha: D.acc, now, noNames: true });
      requestAnimationFrame(tick);
    };
    tick();
  }

  function topBar() {
    const t = human(), st = app.st;
    const tabs = app.online ? { home: '홈', prep: '경기 준비', roster: '로스터', training: '훈련', market: '이적시장', league: '리그', heroes: '영웅 도감' }
      : { home: '홈', roster: '로스터', training: '훈련', market: '이적시장', league: '리그', heroes: '영웅 도감' };
    return `<div class="top">
      <span class="brand">칼날다리 리그</span>
      <span class="stat">${crest(t, 24, true)}<b style="color:${t.color}">${esc(t.name)}</b></span>
      <span class="stat">${icon('cal')}시즌 <b>${st.season}</b> · ${st.seasonOver ? '<b>시즌 종료</b>' : G.isPlayoffWeek(st) ? `<b class="gold">${weekLabel(st)}</b>` : `<b>${st.week + 1}</b>/${st.regLen || st.schedule.length}주`}</span>
      <span class="stat">${icon('cup')}<b>${t.w}승 ${t.l}패</b></span>
      <span class="stat">${icon('coin')}<b class="gold">${t.budget.toLocaleString()}G</b></span>
      ${app.online ? `<span class="stat">온라인 리그 <b>${esc(app.online.id)}</b></span>` : ''}
      <span class="spacer"></span>
      <div class="nav">${Object.entries(tabs).map(([k, v]) => `<button data-tab="${k}" class="${app.tab === k ? 'on' : ''}">${v}</button>`).join('')}</div>
    </div>`;
  }

  function renderMain() {
    const body = { home: tabHome, prep: tabPrep, roster: tabRoster, training: tabTraining, market: tabMarket, league: tabLeague, heroes: tabHeroes }[app.tab]();
    $app.innerHTML = topBar() + `<div class="wrap">${app.flash ? `<div class="panel hot flash">${app.flash}</div>` : ''}${body}</div>`;
    app.flash = '';
  }

  const weekLabel = (st, w = st.week) => st.regLen != null && w >= st.regLen ? (w === st.regLen ? '준결승' : '결승') : `${w + 1}주`;
  function honorsPanel() {
    const H = app.st.honors || []; if (!H.length) return '';
    return `<div class="panel"><h2>역대 우승</h2><div class="honors">${H.slice().reverse().map(h => { const c = G.team(app.st, h.champ), m = h.mvp && app.st.players[h.mvp];
      return `<div class="honor"><img src="${iconUrl('cup')}" alt="" class="cup"><div><span class="dim">시즌 ${h.season}</span><div>${c ? crest(c, 20, true) : ''}<b style="color:${c ? c.color : 'inherit'}">${esc(h.champName)}</b></div>
        <span class="dim" style="font-size:12px">준우승 ${esc(h.runnerName)}${m ? ` · 결승 MVP ${esc(m.name)}` : ''}</span></div></div>`; }).join('')}</div></div>`;
  }
  // ---------- 홈 ----------
  function myMatch() {
    const t = human();
    const m = G.thisWeekMatches(app.st).find(([a, b]) => a === t.id || b === t.id);
    return m ? { a: G.team(app.st, m[0]), b: G.team(app.st, m[1]), side: m[0] === t.id ? 0 : 1 } : null;
  }
  function tabHome() {
    const st = app.st, t = human();
    if (st.seasonOver) {
      const table = G.standings(st);
      const rank = table.indexOf(t) + 1, hon = (st.honors || []).find(h => h.season === st.season);
      const champ = hon ? G.team(st, hon.champ) : table[0], mine = champ === t;
      return `<div class="panel champ-banner ${mine ? 'mine' : ''}"><div class="cb-in">${crest(champ, 72)}<div><span class="dim">시즌 ${st.season} 우승</span><h2 style="color:${champ.color};font-size:30px">${esc(champ.name)}</h2>
        ${mine ? '<p class="gold"><b>우리 구단이 우승했습니다!</b></p>' : ''}</div>
        <div class="faces">${G.starters(st, champ).slice(0, 5).map(p => { const hid = G.topHeroes(p, 1)[0]?.[0]; return hid ? unitPic(G.HERO_BY_ID[hid], 2) : ''; }).join('')}</div></div></div>
        <div class="panel"><h2>시즌 ${st.season} 종료</h2>
        <p>정규 리그 <b>${rank}위</b> (${t.w}승 ${t.l}패)${hon ? ` · 준우승 ${esc(hon.runnerName)}` : ''}</p>
        <p class="dim">비시즌: 전원 한 살 추가, 신인 FA 등장, 밸런스 패치.</p>
        <button class="primary" data-act="newSeason">다음 시즌 시작</button></div>` + standingsPanel() + honorsPanel();
    }
    if (app.online) return onlineHome();
    const mm = myMatch();
    const opp = mm ? (mm.side === 0 ? mm.b : mm.a) : null;
    const lineupOk = t.roster.length >= 5;
    const oppTop = opp ? G.starters(st, opp).map(p => `${esc(p.name)} <span class="dim">(${roleLabel(p.role)} ${G.overall(p)})</span>`).join(', ') : '';
    const news = st.news.slice(-10).reverse();
    return `<div class="grid2">
      <div class="panel"><h2>${G.isPlayoffWeek(app.st) ? `<span class="gold">${weekLabel(app.st)}</span>` : '이번 주 경기'}</h2>
        ${opp ? `${poster(t, opp)}
        <p class="dim">상대 주전: ${oppTop}</p>
        <p class="dim">${mm.side === 0 ? '블루 진영 · 선밴 선픽' : '레드 진영 · 막픽'}</p>
        <button class="primary" data-act="toDraft" ${lineupOk ? '' : 'disabled'}>밴픽 들어가기</button>
        <button data-act="autoMatch" ${lineupOk ? '' : 'disabled'}>코치에게 맡기기</button>` : (G.isPlayoffWeek(st) ? `<p>${weekLabel(st)}에 오르지 못했습니다. 다른 구단 경기를 지켜봅니다.</p>` : '<p>이번 주는 경기가 없습니다.</p>') + '<button class="primary" data-act="skipWeek">다음 주로</button>'}
      </div>
      <div class="panel">${patchCard()}<h2>소식</h2><ul class="news">${news.map(n => `<li><span class="dim">${n.week}주</span> ${esc(n.text)}</li>`).join('')}</ul></div>
    </div>` + standingsPanel();
  }

  function resultsList(recs) {
    const st = app.st;
    return recs.map(r => {
      const i = st.results.indexOf(r), ta = G.team(st, r.a), tb = G.team(st, r.b);
      const mini = t => crest(t, 20, true);
      return `<div class="row resrow"><span style="color:${ta.color};${r.winner === r.a ? '' : 'opacity:.6'}">${mini(ta)} ${r.winner === r.a ? '<b>' + esc(ta.name) + '</b>' : esc(ta.name)}</span>
        <span class="score-chip">${r.score[0]} : ${r.score[1]}</span>
        <span style="color:${tb.color};${r.winner === r.b ? '' : 'opacity:.6'}">${r.winner === r.b ? '<b>' + esc(tb.name) + '</b>' : esc(tb.name)} ${mini(tb)}</span>
        <span class="dim">${r.minutes}분</span>${r.specA ? `<button data-act="replay" data-i="${i}">다시보기</button>` : ''}</div>`;
    }).join('');
  }
  function onlineHome() {
    const st = app.st, me = human(), O = app.online;
    const mm = myMatch(), opp = mm ? (mm.side === 0 ? mm.b : mm.a) : null;
    const humans = st.teams.filter(t => t.human);
    const ready = humans.map(t => `<span class="tag" style="color:${t.readyWeek === st.week ? 'var(--green)' : 'var(--dim)'}">${esc(t.name)} ${t.readyWeek === st.week ? '준비 완료' : '준비 중'}</span>`).join(' ');
    const last = st.results.filter(r => r.season === st.season && r.week === st.week - 1);
    const news = st.news.slice(-10).reverse();
    const isOwner = O.owner === G.Online.uid();
    return `<div class="grid2">
      <div class="panel"><h2>${G.isPlayoffWeek(app.st) ? `<span class="gold">${weekLabel(app.st)}</span>` : '이번 주 경기'}</h2>
        ${opp ? poster(me, opp) : '<p>이번 주는 경기가 없습니다.</p>'}
        <p>${ready}</p>
        <button data-tab="prep">경기 준비하기</button>
        <button class="${me.readyWeek === st.week ? '' : 'primary'}" data-act="ready">${me.readyWeek === st.week ? '준비 취소' : '준비 완료'}</button>
        ${isOwner ? `<p style="margin-top:12px"><button class="primary" data-act="advance">이번 주 경기 진행 (방장)</button></p><p class="dim" style="font-size:12px">준비 안 한 구단은 지난 설정과 코치 판단으로 뜁니다.</p>` : '<p class="dim">방장이 돌리면 결과가 여기 뜹니다.</p>'}
        <p class="dim" style="font-size:12px">친구 초대 코드: <b>${esc(O.id)}</b></p>
      </div>
      <div class="panel"><h2>지난주 결과</h2>${resultsList(last) || '<p class="dim">아직 없습니다.</p>'}
        <h3 style="margin-top:12px">소식</h3><ul class="news">${news.map(n => `<li><span class="dim">${n.week}주</span> ${esc(n.text)}</li>`).join('')}</ul></div>
    </div>` + standingsPanel();
  }

  // ---------- 경기 준비 (온라인: 밴·픽 우선순위와 전술을 미리 정해 둠) ----------
  function tabPrep() {
    const t = human(), prefs = t.prefs || { bans: [], picks: [] };
    const starters = G.starters(app.st, t);
    const sel = (kind, i) => {
      const cur = (prefs[kind] || [])[i] || '';
      const opts = G.HEROES.slice().sort((a, b) => Math.max(...starters.map(p => G.mastery(p, b.id))) - Math.max(...starters.map(p => G.mastery(p, a.id))))
        .map(h => `<option value="${h.id}" ${cur === h.id ? 'selected' : ''}>${h.name} (${roleLabel(h.role)}, 우리 최고 숙련 ${Math.round(Math.max(...starters.map(p => G.mastery(p, h.id))))})</option>`).join('');
      return `<div style="margin-bottom:6px">${i + 1}순위 <select data-pref="${kind}" data-i="${i}"><option value="">코치 판단</option>${opts}</select></div>`;
    };
    return `<div class="grid2">
      <div class="panel"><h2>밴 우선순위</h2><p class="dim">위에서부터, 남아 있는 영웅을 밴.</p>${[0, 1, 2].map(i => sel('bans', i)).join('')}
        <h2 style="margin-top:14px">전술</h2>
        ${Object.entries(G.TACTICS).map(([k, x]) => `<label style="display:block;margin-bottom:8px"><input type="radio" name="teamTactic" value="${k}" ${t.tactic === k ? 'checked' : ''}> <b>${x.label}</b> <span class="dim">${x.desc}</span></label>`).join('')}
      </div>
      <div class="panel"><h2>픽 우선순위</h2><p class="dim">위에서부터, 남아 있는 영웅을 픽. 다 막히면 코치 판단. 포지션 배정은 숙련도 합이 가장 높게 자동.</p>${[0, 1, 2, 3, 4, 5, 6, 7].map(i => sel('picks', i)).join('')}</div>
    </div>`;
  }

  function standingsPanel() {
    const st = app.st, me = human();
    return `<div class="panel"><h2>순위</h2><table><tr><th>#</th><th>구단</th><th>승</th><th>패</th><th>킬 득실</th><th>포탑</th><th>예산</th></tr>
      ${G.standings(st).map((t, i) => `<tr class="${t === me ? 'me' : ''}"><td>${rankBadge(i)}</td><td>${crest(t, 20, true)}<span style="color:${t.color}">${esc(t.name)}</span></td><td>${t.w}</td><td>${t.l}</td><td>${t.kd > 0 ? '+' : ''}${t.kd}</td><td>${t.towers}</td><td class="dim">${t.budget.toLocaleString()}</td></tr>`).join('')}
    </table></div>`;
  }

  // ---------- 로스터 ----------
  function playerRow(p, i, opts = {}) {
    const top = G.topHeroes(p, 3).map(([id, v]) => `${glyph(G.HERO_BY_ID[id], 24)} <span class="dim">${Math.round(v)}</span>`).join(' ');
    return `<tr>
      ${opts.order ? `<td>${i < 5 ? '<span class="tag" style="color:var(--green)">주전</span>' : '<span class="tag">후보</span>'}</td>` : ''}
      <td><div style="display:flex;align-items:center;gap:8px">${avatar(p)}<div><b>${esc(p.name)}</b>${traitTags(p)}</div></div></td><td>${p.age}</td><td>${roleBadge(p.role)}</td>
      <td>${sbar(p.mech)}</td><td>${sbar(p.sense)}</td><td>${sbar(p.team)}</td>
      <td>${ovr(G.overall(p))}</td><td class="dim">${opts.scout ? '?' : p.potential}</td>
      <td>${sbar(p.condition)}</td><td class="gold">${p.salary}</td><td>${top}</td>
      ${opts.order ? `<td><button data-act="up" data-id="${p.id}" ${i === 0 ? 'disabled' : ''}>▲</button> <button data-act="down" data-id="${p.id}">▼</button> <button class="danger" data-act="release" data-id="${p.id}">방출</button></td>` : ''}
      ${opts.sign ? `<td><button class="primary" data-act="sign" data-id="${p.id}">영입 ${G.signFee(p)}G</button></td>` : ''}
    </tr>`;
  }
  const playerHead = (extra = '', order = false) => `<tr>${order ? '<th></th>' : ''}<th>선수</th><th>나이</th><th>포지션</th><th>피지컬</th><th>판단력</th><th>팀워크</th><th>종합</th><th>잠재력</th><th>컨디션</th><th>주급</th><th>주력 영웅(숙련)</th>${extra}</tr>`;

  function tabRoster() {
    const t = human(), ps = t.roster.map(id => app.st.players[id]);
    const pay = ps.reduce((a, p) => a + p.salary, 0);
    return `<div class="panel"><h2>로스터 (${ps.length}/${G.ROSTER_MAX})</h2>
      <div class="lineup starters">${ps.slice(0, 5).map(p => { const hid = G.topHeroes(p, 1)[0]?.[0], h = hid && G.HERO_BY_ID[hid];
        return `<div class="lu" style="--rc:${G.ROLE_COLOR[p.role] || '#888'}"><div class="lu-stage">${h ? unitPic(h, 3) : ''}<span class="lu-ovr">${ovr(G.overall(p))}</span></div>
          <b>${esc(p.name)}</b><span>${roleBadge(p.role)} <span class="dim">${p.age}세</span></span><div style="min-height:20px">${traitTags(p)}</div>
          <div class="lu-m"><i style="width:${p.condition}%;background:var(--green)"></i></div><span class="dim" style="font-size:11px">컨디션 ${Math.round(p.condition)}</span></div>`; }).join('')}</div>
      <p class="dim" style="margin-top:12px">위 5명 주전 · 주급 합계 <b class="gold">${pay}G</b> / 주</p>
      <div style="overflow:auto"><table>${playerHead('<th></th>', true)}${ps.map((p, i) => playerRow(p, i, { order: true })).join('')}</table></div>
      <details class="help"><summary>규칙</summary><p><b>피지컬</b> 공격력, 스킬 피해, 쿨다운. <b>판단력</b> 빠질 타이밍, 스킬 대상, 여러 명 맞히기. <b>팀워크</b> 같은 적 같이 치기. <b>숙련</b> 그 영웅 성능. <b>컨디션</b> 전체 성능 조금.<br>수입: 스폰서 300G/주, 승리 500G, 패배 200G.</p></details>
      ${traitDict()}
    </div>`;
  }

  // ---------- 훈련 ----------
  function tabTraining() {
    const t = human();
    const rows = t.roster.map(id => {
      const p = app.st.players[id], plan = t.train[id] || { focus: 'rest' };
      const heroOpts = G.HEROES.slice().sort((a, b) => G.mastery(p, b.id) - G.mastery(p, a.id))
        .map(h => `<option value="${h.id}" ${plan.hero === h.id ? 'selected' : ''}>${h.name} (${Math.round(G.mastery(p, h.id))})</option>`).join('');
      return `<tr><td><b>${esc(p.name)}</b> <span class="dim">${roleLabel(p.role)} · ${p.age}세 · 잠재력 ${p.potential}</span></td>
        <td>${sbar(p.condition)}</td>
        <td><select data-train="${id}">${Object.entries(G.TRAIN_OPTIONS).map(([k, v]) => `<option value="${k}" ${plan.focus === k ? 'selected' : ''}>${v}</option>`).join('')}</select></td>
        <td>${plan.focus === 'hero' ? `<select data-trainhero="${id}">${heroOpts}</select>` : ''}</td></tr>`;
    }).join('');
    return `<div class="panel"><h2>주간 훈련 계획</h2>
      <details class="help"><summary>규칙</summary><p>경기 끝날 때마다 한 번 적용. 어리고 잠재력 남은 선수가 많이 큽니다. 훈련은 컨디션 +3, 휴식 +18, 출전 -6.</p></details>
      <table><tr><th>선수</th><th>컨디션</th><th>훈련</th><th>영웅</th></tr>${rows}</table></div>`;
  }

  // ---------- 이적시장 ----------
  function tabMarket() {
    const fa = G.freeAgents(app.st).sort((a, b) => G.overall(b) - G.overall(a));
    return `<div class="panel"><h2>자유계약 시장</h2>
      <p class="dim">이적료 = 주급 ×4 · 로스터 ${G.ROSTER_MIN}~${G.ROSTER_MAX}명 · 잠재력은 영입 후 공개</p>
      <div style="overflow:auto"><table>${playerHead('<th></th>')}${fa.map((p, i) => playerRow(p, i, { sign: true, scout: true })).join('') || '<tr><td class="dim">남은 FA 없음</td></tr>'}</table></div></div>`;
  }

  // ---------- 리그 ----------
  function tabLeague() {
    const st = app.st;
    const sched = st.schedule.map((wk, wi) => `<tr><td class="${G.isPlayoffWeek(st, wi) ? 'gold' : 'dim'}">${weekLabel(st, wi)}</td>${wk.map(([a, b]) => {
      const r = st.results.find(r => r.season === st.season && r.week === wi && r.a === a && r.b === b);
      const ta = G.team(st, a), tb = G.team(st, b);
      const nm = (t) => `${crest(t, 16, true)}<span style="color:${t.color}">${esc(t.name)}</span>`;
      return `<td>${r ? (r.winner === a ? `<b>${nm(ta)}</b>` : nm(ta)) + ` <span class="dim">${r.score[0]}:${r.score[1]}</span> ` + (r.winner === b ? `<b>${nm(tb)}</b>` : nm(tb)) : nm(ta) + ' <span class="dim">vs</span> ' + nm(tb)}</td>`;
    }).join('')}</tr>`).join('');
    const ps = Object.values(st.players).filter(p => p.teamId && p.season.games > 0)
      .sort((a, b) => (b.season.k + b.season.a) / Math.max(1, b.season.d) - (a.season.k + a.season.a) / Math.max(1, a.season.d)).slice(0, 10);
    const mine = st.results.filter(r => r.season === st.season && (r.a === human().id || r.b === human().id)).slice(-10).reverse();
    return standingsPanel() + honorsPanel() + (mine.length ? `<div class="panel"><h2>우리 경기 다시보기</h2>${resultsList(mine)}</div>` : '') + `<div class="panel"><h2>일정</h2><div style="overflow:auto"><table>${sched}</table></div></div>
      <div class="panel"><h2>KDA 상위 선수</h2><table><tr><th>선수</th><th>구단</th><th>경기</th><th>K/D/A</th><th>KDA</th><th>MVP</th></tr>
      ${ps.map(p => `<tr><td>${esc(p.name)}</td><td>${esc(G.team(st, p.teamId).name)}</td><td>${p.season.games}</td><td>${p.season.k}/${p.season.d}/${p.season.a}</td><td>${((p.season.k + p.season.a) / Math.max(1, p.season.d)).toFixed(2)}</td><td>${p.season.mvp}</td></tr>`).join('')}</table></div>`;
  }

  // ---------- 영웅 도감 ----------
  function tabHeroes() {
    const R = G.ROLES, st = app.st, hs = G.heroStats(st, st.season), patch = st.patch || {};
    const games = st.results.filter(r => r.season === st.season).length;
    const card = h => { const o = hs[h.id], wr = o.picks ? Math.round(o.wins / o.picks * 100) : null, pm = patch[h.id];
      return `<div class="hcard" style="--rc:${G.ROLE_COLOR[h.role]}"><div class="hc-stage">${unitPic(h, 3)}</div>
        <div class="hc-body"><div><b>${h.name}</b> <span class="dim">${h.title || ''}</span></div><div class="rl">${skillText(h)}</div>
        <div class="hc-st"><span>픽 <b>${o.picks}</b></span><span>밴 <b>${o.bans}</b></span><span>승률 <b>${wr === null ? '-' : wr + '%'}</b></span>${pm ? `<span class="${pm > 1 ? 'green' : 'red'}">패치 ×${pm}</span>` : ''}</div></div></div>`; };
    const byRole = Object.keys(R).map(r => `<h3>${roleBadge(r)} ${G.HEROES.filter(h => h.role === r).length}명 <span class="dim" style="font-weight:400">체력 ${R[r].hp} · 공격 ${R[r].atk} · 사거리 ${R[r].range} · 방어 ${R[r].armor} · 이동 ${R[r].spd}</span></h3>
      <div class="hgrid">${G.HEROES.filter(h => h.role === r).map(card).join('')}</div>`).join('');
    const statRows = G.HEROES.slice().sort((a, b) => (hs[b.id].picks + hs[b.id].bans) - (hs[a.id].picks + hs[a.id].bans)).map(h => {
      const o = hs[h.id], wr = o.picks ? Math.round(o.wins / o.picks * 100) : null, pm = patch[h.id];
      return `<tr><td>${glyph(h, 24)} <b>${h.name}</b> <span class="dim" style="font-size:12px">${h.title || ''}</span></td><td>${roleBadge(h.role)}</td><td>${o.picks}</td><td>${o.bans}</td><td>${wr === null ? '-' : wr + '%'}</td><td>${pm ? `<span class="${pm > 1 ? 'green' : 'red'}">×${pm}</span>` : '-'}</td></tr>`;
    }).join('');
    return `<div class="panel"><h2>영웅 도감 <span class="dim" style="font-size:12px">${G.HEROES.length}명 · 시즌 ${st.season} ${games}경기 기준</span></h2>${byRole}
      <details class="help"><summary>픽·밴 순위표</summary><p class="dim">비시즌 패치: 6판 이상 나온 영웅 중 승률 높으면 너프, 낮으면 버프 (3~6%).</p>
      <table><tr><th>영웅</th><th>역할</th><th>픽</th><th>밴</th><th>승률</th><th>패치</th></tr>${statRows}</table></details></div>`;
  }

  // ---------- 밴픽 ----------
  function startDraft() {
    const mm = myMatch(); if (!mm) return;
    const me = human(), opp = mm.side === 0 ? mm.b : mm.a;
    app.draft = { d: G.newDraft(), side: mm.side, a: mm.a, b: mm.b, me, opp, rng: G.weekRng(app.st, 'draft' + mm.a.id + mm.b.id), done: false };
    app.screen = 'draft'; render(); aiDraftTick();
  }
  function aiDraftTick() {
    const D = app.draft; if (!D || app.screen !== 'draft') return;
    const step = G.DRAFT_ORDER[D.d.step];
    if (!step) { setTimeout(toAssign, 600); return; }
    const [kind, side] = step;
    if (side === D.side) return; // 사람 차례
    setTimeout(() => {
      const my = G.starters(app.st, D.opp), their = G.starters(app.st, D.me);
      D.intel = D.intel || G.draftIntel(app.st, D.me.id);
      const id = G.aiDraftAction(D.d, side, my, their, D.rng, null, D.intel);
      const arr = D.d[kind === 'ban' ? 'bans' : 'picks'][side]; arr.push(id); D.d.step++;
      D.lastLock = kind === 'pick' ? side + ':' + (arr.length - 1) : null; D.lastBan = kind === 'ban' ? side + ':' + (arr.length - 1) : null;
      render(); aiDraftTick();
    }, 550);
  }
  function humanDraft(heroId) {
    const D = app.draft, step = G.DRAFT_ORDER[D.d.step];
    if (!step || step[1] !== D.side || G.draftTaken(D.d).has(heroId)) return;
    const arr = D.d[step[0] === 'ban' ? 'bans' : 'picks'][D.side]; arr.push(heroId); D.d.step++;
    D.lastLock = step[0] === 'pick' ? D.side + ':' + (arr.length - 1) : null; D.lastBan = step[0] === 'ban' ? D.side + ':' + (arr.length - 1) : null;
    render(); aiDraftTick();
  }
  function tooltipHtml() {
    const hv = app.hover && G.HERO_BY_ID[app.hover];
    if (!hv) return '카드 오른쪽 위 숫자 = 우리 주전 최고 숙련. 올려 보면 스킬이 나옵니다.';
    const myStarters = G.starters(app.st, app.draft.me);
    return `<div class="tt-in">${unitPic(hv, 2)}<div><b style="font-size:15px">${hv.name}</b> <span class="dim">${hv.title || ''} · ${roleLabel(hv.role)}</span><div style="margin:4px 0">${skillText(hv)}</div><span class="dim">우리 주전 숙련:</span> ${myStarters.map(p => `${esc(p.name)} <b class="gold">${Math.round(G.mastery(p, hv.id))}</b>`).join(' · ')}</div></div>`;
  }
  function renderDraft() {
    const D = app.draft, d = D.d, step = G.DRAFT_ORDER[d.step];
    const taken = G.draftTaken(d);
    const myStarters = G.starters(app.st, D.me);
    const teams = [D.a, D.b];
    const sidePanel = (s) => {
      const t = teams[s], picks = d.picks[s], bans = d.bans[s];
      const activePick = step && step[0] === 'pick' && step[1] === s ? picks.length : -1;
      return `<div class="side ${s ? 'red' : 'blue'}"><h3 style="color:${SIDE_COLORS[s]}">${esc(t.name)}${t === D.me ? ' <span class="tag">우리</span>' : ''}</h3>
        <div class="bans">${[0, 1].map(i => `<div class="ban ${bans[i] && D.lastBan === s + ':' + i ? 'stamped' : ''}">${bans[i] ? glyph(G.HERO_BY_ID[bans[i]], 32) : ''}</div>`).join('')}</div>
        ${[0, 1, 2, 3, 4].map(i => { const h = picks[i] && G.HERO_BY_ID[picks[i]]; return `<div class="slot ${h ? 'filled' : ''} ${i === activePick ? 'active' : ''} ${h && D.lastLock === s + ':' + i ? 'locked' : ''}" style="--rc:${h ? G.ROLE_COLOR[h.role] : 'transparent'}">${h ? unitPic(h, 2, s === 1) + `<div><b>${h.name}</b><div class="dim" style="font-size:12px">${h.title || ''}</div><div class="role-l">${roleLabel(h.role)}</div></div>` : '<span class="dim">픽 ' + (i + 1) + '</span>'}</div>`; }).join('')}
      </div>`;
    };
    const myTurn = step && step[1] === D.side;
    const turnText = !step ? '밴픽 완료' : `${myTurn ? '우리' : '상대'} ${step[0] === 'ban' ? '밴' : '픽'}`;
    const pool = G.HEROES.map(h => {
      const best = Math.max(...myStarters.map(p => G.mastery(p, h.id)));
      return `<div class="hero ${taken.has(h.id) ? 'taken' : ''}" data-hero="${h.id}">
        <span class="ms" title="우리 주전 최고 숙련">${Math.round(best)}</span>${glyph(h, 48)}<div class="nm">${h.name}</div><div class="rl">${roleLabel(h.role)}</div></div>`;
    }).join('');
    $app.innerHTML = `<div class="wrap"><div class="draft">
      ${sidePanel(0)}
      <div><div class="turn ${myTurn ? 'mine' : ''}">${turnText}</div>
        <div class="pool">${pool}</div>
        <div class="tooltip">${tooltipHtml()}</div>
      </div>
      ${sidePanel(1)}
    </div></div>`;
  }

  // ---------- 선수 배정 + 전술 ----------
  function toAssign() {
    const D = app.draft; if (!D) return;
    const starters = G.starters(app.st, D.me);
    D.myPicks = D.d.picks[D.side];
    D.assign = G.bestAssign(starters, D.myPicks);
    D.tactic = D.me.tactic || 'balanced';
    app.screen = 'assign'; render();
  }
  function renderAssign() {
    const D = app.draft, starters = G.starters(app.st, D.me);
    const opp = D.d.picks[1 - D.side].map(id => G.HERO_BY_ID[id]);
    const cards = D.myPicks.map((hid, i) => {
      const h = G.HERO_BY_ID[hid], p = app.st.players[D.assign[i]], m = p ? Math.round(G.mastery(p, hid)) : 0;
      return `<div class="lu" style="--rc:${G.ROLE_COLOR[h.role]}"><div class="lu-stage">${unitPic(h, 3)}</div>
        <b>${h.name}</b><span class="dim">${roleLabel(h.role)}</span>
        <select data-assign="${i}">${starters.map(p => `<option value="${p.id}" ${D.assign[i] === p.id ? 'selected' : ''}>${esc(p.name)} · ${Math.round(G.mastery(p, hid))}</option>`).join('')}</select>
        <div class="lu-m"><i style="width:${m}%"></i></div><span class="dim" style="font-size:11px">숙련 ${m}</span></div>`;
    }).join('');
    const dup = new Set(D.assign).size !== D.assign.length;
    $app.innerHTML = `<div class="wrap assign">
      <div class="panel"><h2>출전 명단</h2><div class="lineup">${cards}</div>${dup ? '<p class="red">한 선수가 두 영웅을 맡을 수 없습니다.</p>' : ''}
        <div class="opp"><span class="dim">상대</span> ${opp.map(h => unitPic(h, 1, true) + `<span class="dim" style="margin-right:10px">${h.name}</span>`).join('')}</div></div>
      <div class="panel"><h2>전술</h2><div class="tacs">
        ${Object.entries(G.TACTICS).map(([k, t]) => `<label class="tac"><input type="radio" name="tactic" value="${k}" ${D.tactic === k ? 'checked' : ''}><b>${t.label}</b><span class="dim">${t.desc}</span></label>`).join('')}</div>
        <div style="text-align:right;margin-top:12px"><button class="primary big" data-act="startMatch" ${dup ? 'disabled' : ''}>경기 시작 ▶</button></div>
      </div></div>`;
  }

  // ---------- 경기 ----------
  function startMatch(specs) {
    const D = app.draft;
    const seed = G.weekRng(app.st, 'match' + D.a.id + D.b.id)() * 1e9 >>> 0;
    let sa, sb;
    if (specs) ({ a: sa, b: sb } = specs);
    else {
      const mySpec = G.buildSpec(app.st, D.me, D.myPicks, D.assign, D.tactic, D.d.bans[D.side]);
      const oppPlayers = G.starters(app.st, D.opp), oppPicks = D.d.picks[1 - D.side];
      const oppSpec = G.buildSpec(app.st, D.opp, oppPicks, G.bestAssign(oppPlayers, oppPicks), G.aiTactic(oppPicks, D.rng), D.d.bans[1 - D.side]);
      [sa, sb] = D.side === 0 ? [mySpec, oppSpec] : [oppSpec, mySpec];
      D.me.tactic = D.tactic;
    }
    app.match = { sim: new G.Sim(sa, sb, seed), sa, sb, seed, speed: 2, acc: 0, last: performance.now(), raf: 0, applied: false, fx: G.newMatchFx(), intro: { until: performance.now() + 2600, dur: 2600, specs: [sa, sb] } };
    app.screen = 'match'; render(); loop();
  }
  function loop() {
    const M = app.match; if (!M || app.screen !== 'match') return;
    const now = performance.now(), dt = Math.min(100, now - M.last); M.last = now;
    const playing = !(M.intro && now < M.intro.until);
    const slow = M.fx && now < M.fx.slowUntil ? 0.3 : 1;
    if (playing && !M.sim.ended) {
      M.acc += dt * G.TPS * M.speed * slow / 1000;
      while (M.acc >= 1 && !M.sim.ended) { M.sim.step(); M.acc -= 1; }
    }
    if (M.sim.ended && !M.outro) setOutro(M, now);
    drawMatch();
    if (M.sim.ended && !M.applied && now - M.outro.born > 1400) finishMatch();
    M.raf = requestAnimationFrame(loop);
  }
  function setOutro(M, now) {
    const res = M.sim.result(), wn = res.winner === 0 ? M.sa.name : M.sb.name;
    let good = null, text = `${wn} 승리`;
    if (!M.replay && app.draft) { good = res.winner === app.draft.side; text = good ? '승리' : '패배'; }
    M.outro = { born: now, winner: res.winner, text, good, sub: good === null ? res.reason : `${wn} · ${res.reason}` };
  }
  function renderMatch() {
    const M = app.match, sim = M.sim;
    $app.innerHTML = `<div class="wrap match">
      <div class="score">
        <div class="tn" style="color:${SIDE_COLORS[0]}">${crest(teamOf(M.sa.name, 0), 32)}${esc(M.sa.name)} <span class="dim" style="font-size:12px;text-shadow:none">${G.TACTICS[M.sa.tactic].label}</span></div>
        <div><div class="mid" id="mScore"></div><div class="clock" id="mClock"></div></div>
        <div class="tn" style="color:${SIDE_COLORS[1]}"><span class="dim" style="font-size:12px;text-shadow:none">${G.TACTICS[M.sb.tactic].label}</span> ${esc(M.sb.name)}${crest(teamOf(M.sb.name, 1), 32)}</div>
      </div>
      <div class="cv-wrap"><canvas id="cv" width="${G.MAP.W}" height="${130 * 3}"></canvas></div>
      <div class="row" style="margin:10px 0">
        ${[1, 2, 4, 8].map(s => `<button data-speed="${s}" class="${M.speed === s ? 'primary' : ''}">${s}배속</button>`).join('')}
        <button data-act="skip">결과로 건너뛰기</button><span class="spacer"></span>
        ${!M.replay && app.draft ? `<span class="dim">감독 지시:</span> ${Object.entries(G.TACTICS).map(([k, x]) => `<button data-livetac="${k}" title="${x.desc}" class="${M.sim.teams[app.draft.side].spec.tactic === k ? 'primary' : ''}">${x.label}</button>`).join('')}` : ''}
      </div>
      <div id="mResult"></div>
      <div class="teams2">${[0, 1].map(t => `<div class="tpanel t${t}" style="--tc:${SIDE_COLORS[t]}">${sim.heroes.filter(h => h.team === t).map(h => `
        <div class="pr" id="pr${h.id}">${glyph(h.def, 32)}
          <div class="pn"><b>${esc(h.player.name)}</b><span class="dim">${h.def.name}</span><span class="it" id="it${h.id}"></span></div>
          <div class="bars"><i class="hp"><u id="hp${h.id}"></u><s id="sh${h.id}"></s></i><i class="sk"><u id="sk${h.id}"></u></i></div>
          <div class="kda" id="kd${h.id}"></div><div class="rs" id="rs${h.id}"></div></div>`).join('')}</div>`).join('')}</div>
      <details class="panel feedbox"><summary>전투 기록</summary><div class="feed" id="mFeed"></div></details>
      </div>`;
    drawMatch(true);
  }
  function drawMatch(full) {
    const M = app.match, sim = M.sim;
    const cv = document.getElementById('cv'); if (!cv) return;
    G.drawSim(cv.getContext('2d'), sim, SIDE_COLORS, { fx: M.fx, alpha: M.acc, now: performance.now(), intro: M.intro, outro: M.outro, zoom: 3, top: 8 });
    const sec = Math.floor(sim.tick / G.TPS);
    document.getElementById('mScore').innerHTML = `<span style="color:${SIDE_COLORS[0]}">${sim.teams[0].kills}</span> : <span style="color:${SIDE_COLORS[1]}">${sim.teams[1].kills}</span>`;
    document.getElementById('mClock').textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')} · 포탑 ${sim.teams[0].towers} : ${sim.teams[1].towers}`;
    M.skMax = M.skMax || {};
    for (const h of sim.heroes) {
      const el = document.getElementById('pr' + h.id); if (!el) continue;
      const mx = M.skMax[h.id] = Math.max(M.skMax[h.id] || 1, h.skillT);
      if (h.skillT >= mx - 1) M.skMax[h.id] = Math.max(1, h.skillT);
      const hp = h.dead ? 0 : h.hp / h.maxHp;
      document.getElementById('hp' + h.id).style.width = (hp * 100).toFixed(1) + '%';
      document.getElementById('hp' + h.id).className = hp < 0.3 ? 'low' : '';
      document.getElementById('sh' + h.id).style.width = (Math.min(1 - hp, h.shield / h.maxHp) * 100).toFixed(1) + '%';
      const sk = document.getElementById('sk' + h.id); sk.style.width = ((1 - h.skillT / M.skMax[h.id]) * 100).toFixed(0) + '%'; sk.className = h.skillT <= 0 ? 'ready' : '';
      if (full || sim.tick % 5 === 0) {
        el.classList.toggle('dead', !!h.dead);
        el.classList.toggle('hit', h.hitT != null && sim.tick - h.hitT < 3);
        document.getElementById('kd' + h.id).textContent = `${h.st.k}/${h.st.d}/${h.st.a}`;
        document.getElementById('it' + h.id).textContent = h.itemLv ? '★'.repeat(h.itemLv) : '';
        document.getElementById('rs' + h.id).textContent = h.dead ? Math.ceil((h.respawnAt - sim.tick) / G.TPS) : '';
      }
    }
    if (full || sim.tick % 5 === 0) {
      document.getElementById('mFeed').innerHTML = sim.feed.slice(-40).reverse().map(f => {
        const s = Math.floor(f.t / G.TPS);
        return `<div style="${f.big ? 'font-weight:700' : ''}"><span class="dim">${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}</span> <span style="color:${SIDE_COLORS[f.team]}">■</span> ${esc(f.text)}</div>`;
      }).join('');
    }
  }
  function startReplay(i) {
    const rec = app.st.results[i]; if (!rec || !rec.specA) return;
    app.match = { sim: G.replaySim(rec), sa: rec.specA, sb: rec.specB, seed: rec.seed, speed: 4, acc: 0, last: performance.now(), raf: 0, applied: false, replay: true, fx: G.newMatchFx(), intro: { until: performance.now() + 2000, dur: 2000, specs: [rec.specA, rec.specB] } };
    app.screen = 'match'; render(); loop();
  }
  function finishMatch() {
    const M = app.match; if (M.applied) return; M.applied = true;
    if (M.replay) {
      const res = M.sim.result();
      document.getElementById('mResult').innerHTML = `<div class="result flash"><h2>${esc(res.winner === 0 ? M.sa.name : M.sb.name)} 승리 <span class="dim" style="font-size:12px">${res.reason} · ${(res.ticks / G.TPS / 60).toFixed(1)}분</span></h2><button class="primary" data-act="toHome">돌아가기</button>${statsTable(res, M.sa, M.sb)}</div>`;
      drawMatch(true); return;
    }
    const D = app.draft, res = M.sim.result();
    const rec = G.applyResult(app.st, D.a, D.b, res, M.sa, M.sb, M.seed);
    const others = playOtherMatches();
    G.endWeek(app.st); save();
    const won = rec.winner === D.me.id;
    const mvp = rec.mvp ? app.st.players[rec.mvp] : null;
    document.getElementById('mResult').innerHTML = `<div class="result flash ${won ? 'win' : 'lose'}">
      <h2 style="color:${won ? 'var(--gold)' : '#ff8a7d'}">${won ? '승리' : '패배'} <span class="dim" style="font-size:12px">${res.reason} · ${rec.minutes}분</span></h2>
      ${mvp ? mvpCard(mvp, res) : ''}
      <p class="dim">다른 경기: ${others.map(r => `${esc(G.team(app.st, r.winner).name)} 승`).join(', ') || '없음'}</p>
      <button class="primary" data-act="toHome">계속</button>${statsTable(res, M.sa, M.sb)}</div>`;
    drawMatch(true); document.getElementById('mResult').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function playOtherMatches() {
    const st = app.st, me = human(), out = [];
    for (const [a, b] of G.thisWeekMatches(st)) {
      if (a === me.id || b === me.id) continue;
      const ta = G.team(st, a), tb = G.team(st, b), rng = G.weekRng(st, 'auto' + a + b);
      const { a: sa, b: sb } = G.autoMatchSpecs(st, ta, tb, rng);
      const seed = rng() * 1e9 >>> 0;
      const res = new G.Sim(sa, sb, seed).run();
      out.push(G.applyResult(st, ta, tb, res, sa, sb, seed));
    }
    return out;
  }
  function autoMatch() {
    const mm = myMatch(); if (!mm) return;
    const st = app.st, rng = G.weekRng(st, 'auto' + mm.a.id + mm.b.id);
    const specs = G.autoMatchSpecs(st, mm.a, mm.b, rng);
    const me = human(), opp = mm.side === 0 ? mm.b : mm.a;
    app.draft = { d: specs.draft, side: mm.side, a: mm.a, b: mm.b, me, opp, rng };
    startMatch(specs);
    app.match.speed = 8; render();
  }

  // ---------- 이벤트 ----------
  $app.addEventListener('click', e => {
    const b = e.target.closest('[data-act],[data-tab],[data-hero],[data-speed],[data-livetac]'); if (!b) return;
    if (b.dataset.tab) { app.tab = b.dataset.tab; return render(); }
    if (b.dataset.hero) return humanDraft(b.dataset.hero);
    if (b.dataset.livetac) {
      const M = app.match; if (!M || M.replay || !app.draft) return;
      M.sim.setTactic(app.draft.side, b.dataset.livetac);
      document.querySelectorAll('[data-livetac]').forEach(x => x.classList.toggle('primary', x === b));
      return;
    }
    if (b.dataset.speed) { app.match.speed = +b.dataset.speed; document.querySelectorAll('[data-speed]').forEach(x => x.classList.toggle('primary', x === b)); return; }
    const act = b.dataset.act, id = b.dataset.id, t = app.st && human();
    switch (act) {
      case 'new': {
        const name = (document.getElementById('teamName').value || '').trim() || '우리동네 FC';
        if (load() && !confirmNew()) return;
        app.st = G.newLeague({ teamName: name }); save(); app.screen = 'main'; app.tab = 'home'; return render();
      }
      case 'continue': app.st = load(); app.screen = 'main'; return render();
      case 'toDraft': return startDraft();
      case 'autoMatch': return autoMatch();
      case 'startMatch': return startMatch();
      case 'skip': { const M = app.match; M.intro = null; while (!M.sim.ended) M.sim.step(); M.sim.events.length = 0; setOutro(M, performance.now() - 1400); drawMatch(true); return finishMatch(); }
      case 'toHome': cancelAnimationFrame(app.match?.raf); app.match = null; app.draft = null; app.screen = 'main'; app.tab = 'home'; return render();
      case 'skipWeek': return doAct(st => { G.playWeek(st, human().id); G.endWeek(st); });
      case 'newSeason': return doAct(st => { if (st.seasonOver) G.newSeason(st); });
      case 'up': case 'down': return doAct(st => {
        const t = G.humanTeam(st), i = t.roster.indexOf(id), j = act === 'up' ? i - 1 : i + 1;
        if (i < 0 || j < 0 || j >= t.roster.length) return;
        [t.roster[i], t.roster[j]] = [t.roster[j], t.roster[i]];
      });
      case 'release': return doAct(st => { const p = st.players[id]; return G.release(st, G.humanTeam(st), id) || `${p.name} 선수를 방출했습니다.`; });
      case 'sign': return doAct(st => { const p = st.players[id]; return G.sign(st, G.humanTeam(st), id) || `${p.name} 선수를 영입했습니다. (−${G.signFee(p)}G)`; });
      case 'replay': return startReplay(+b.dataset.i);
      case 'ready': return doAct(st => { const t = G.humanTeam(st); t.readyWeek = t.readyWeek === st.week ? -1 : st.week; });
      case 'advance': return doAct(st => {
        if (st.seasonOver) return '시즌 종료. 홈에서 다음 시즌을 여세요.';
        const recs = G.playWeek(st); G.endWeek(st);
        return `${recs.length}경기를 진행했습니다.`;
      });
      case 'login': return G.Online.signIn().then(render, e => { app.flash = esc(e.message); renderStart(); });
      case 'logout': return G.Online.signOut().then(render);
      case 'createLeague': {
        const name = (document.getElementById('teamName').value || '').trim() || '우리동네 FC';
        return G.Online.createLeague(name).then(openLeague, e => alertStart(e));
      }
      case 'joinLeague': {
        const name = (document.getElementById('teamName').value || '').trim();
        const code = (document.getElementById('joinCode').value || '').trim();
        if (!code) return;
        return G.Online.joinLeague(code, name).then(openLeague, e => alertStart(e));
      }
      case 'openLeague': return openLeague(id);
    }
  });
  const doAct = fn => act(fn);
  function alertStart(e) {
    const box = document.querySelector('.start .panel'); if (!box) return;
    const p = document.createElement('p'); p.className = 'red'; p.textContent = e.message || String(e); box.appendChild(p);
  }
  // 온라인 리그 열기: 문서를 구독해서 바뀔 때마다 화면 갱신
  function openLeague(id) {
    if (app.unwatch) app.unwatch();
    app.unwatch = G.Online.watch(id, data => {
      const uid = G.Online.uid();
      if (!data.members[uid]) { app.flash = '이 리그 멤버가 아닙니다. 초대 코드로 들어오세요.'; app.online = null; app.screen = 'start'; return render(); }
      app.online = { id, owner: data.owner, names: data.names };
      G.myTeamId = data.members[uid];
      app.st = data.st;
      if (app.screen === 'start') { app.screen = 'main'; app.tab = 'home'; }
      if (app.screen === 'main') render();
    }, e => { app.flash = esc(e.message); app.screen = 'start'; render(); });
  }
  // 새 리그 덮어쓰기 확인은 페이지 안에서 처리 (브라우저 confirm 대화상자 미사용)
  let confirmArmed = false;
  function confirmNew() {
    if (confirmArmed) return true;
    confirmArmed = true;
    const btn = document.querySelector('[data-act="new"]'); if (btn) btn.textContent = '한 번 더 누르면 기존 기록을 지웁니다';
    return false;
  }
  $app.addEventListener('mouseover', e => {
    const h = e.target.closest('[data-hero]');
    if (app.screen === 'draft' && h && h.dataset.hero !== app.hover) { app.hover = h.dataset.hero; const tt = document.querySelector('.tooltip'); if (tt) tt.innerHTML = tooltipHtml(); }
  });
  $app.addEventListener('change', e => {
    const el = e.target, t = app.st && human();
    if (el.dataset.train) {
      const pid = el.dataset.train, v = el.value;
      doAct(st => { const tt = G.humanTeam(st); tt.train[pid] = { ...(tt.train[pid] || {}), focus: v }; if (v === 'hero' && !tt.train[pid].hero) tt.train[pid].hero = G.topHeroes(st.players[pid], 1)[0]?.[0]; });
    }
    else if (el.dataset.trainhero) { const pid = el.dataset.trainhero, v = el.value; doAct(st => { const tt = G.humanTeam(st); tt.train[pid] = { ...(tt.train[pid] || { focus: 'hero' }), hero: v }; }); }
    else if (el.dataset.pref) {
      const k = el.dataset.pref, i = +el.dataset.i, v = el.value || null;
      doAct(st => { const tt = G.humanTeam(st); tt.prefs = tt.prefs || { bans: [], picks: [] }; tt.prefs[k] = tt.prefs[k] || []; tt.prefs[k][i] = v; });
    }
    else if (el.name === 'teamTactic') { const v = el.value; doAct(st => { G.humanTeam(st).tactic = v; }); }
    else if (el.dataset.assign !== undefined) { app.draft.assign[+el.dataset.assign] = el.value; render(); }
    else if (el.name === 'tactic') { app.draft.tactic = el.value; }
  });

  render();
  if (G.Online && G.Online.configured()) {
    G.Online.onAuth = () => { if (app.screen === 'start') render(); };
    G.Online.init().then(() => { if (app.screen === 'start') render(); }, e => console.warn('Firebase 초기화 실패', e));
  }
})(window.G);
