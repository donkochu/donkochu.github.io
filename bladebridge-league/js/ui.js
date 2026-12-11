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
  const glyph = (h, size = 34) => `<span class="glyph" title="${h.name}" style="background:${G.ROLE_COLOR[h.role]};width:${size}px;height:${size}px;font-size:${Math.round(size * 0.44)}px;position:relative;overflow:hidden;flex:none">${h.glyph}<img src="${G.HERO_IMG_DIR || 'img/heroes/'}${h.id}.webp" alt="" loading="lazy" onerror="this.remove()" style="position:absolute;inset:2px;width:calc(100% - 4px);height:calc(100% - 4px);border-radius:50%;object-fit:cover"></span>`;
  const sbar = v => `<span class="statbar"><i style="width:${Math.min(100, v)}%;background:${v >= 70 ? '#7fc97f' : v >= 50 ? '#ece6d8' : '#6f685b'}"></i></span>${Math.round(v)}`;
  const roleLabel = r => G.ROLES[r].label;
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
    $app.innerHTML = `
      <div class="start panel">
        <h1>칼날다리 리그</h1>
        <p class="dim" style="margin-top:0">외길 전장 5대5. 선수 사 오고, 굴리고, 밴픽 짜고, 벤치에서 본다.</p>
        <label>구단 이름</label>
        <input id="teamName" maxlength="16" placeholder="예: 우리동네 FC" value="">
        <div class="row">
          <button class="primary" data-act="new">새 리그 시작</button>
          ${has ? '<button data-act="continue">이어하기</button>' : ''}
        </div>
        <p class="dim" style="margin-top:14px;font-size:12px">혼자 하기 기록은 이 브라우저에만 남습니다.</p>
      </div><div class="start" style="margin-top:-40px">${onlineStartHtml()}</div>`;
  }

  function topBar() {
    const t = human(), st = app.st;
    const tabs = app.online ? { home: '홈', prep: '경기 준비', roster: '로스터', training: '훈련', market: '이적시장', league: '리그', heroes: '영웅 도감' }
      : { home: '홈', roster: '로스터', training: '훈련', market: '이적시장', league: '리그', heroes: '영웅 도감' };
    return `<div class="top">
      <span class="brand">칼날다리 리그</span>
      <span class="stat"><b style="color:${t.color}">${esc(t.name)}</b></span>
      <span class="stat">시즌 <b>${st.season}</b> · ${st.seasonOver ? '<b>시즌 종료</b>' : `<b>${st.week + 1}</b>/${st.schedule.length}주`}</span>
      <span class="stat">전적 <b>${t.w}승 ${t.l}패</b></span>
      <span class="stat">예산 <b class="gold">${t.budget.toLocaleString()}G</b></span>
      ${app.online ? `<span class="stat">온라인 리그 <b>${esc(app.online.id)}</b></span>` : ''}
      <span class="spacer"></span>
      <div class="nav">${Object.entries(tabs).map(([k, v]) => `<button data-tab="${k}" class="${app.tab === k ? 'on' : ''}">${v}</button>`).join('')}</div>
    </div>`;
  }

  function renderMain() {
    const body = { home: tabHome, prep: tabPrep, roster: tabRoster, training: tabTraining, market: tabMarket, league: tabLeague, heroes: tabHeroes }[app.tab]();
    $app.innerHTML = topBar() + `<div class="wrap">${app.flash ? `<div class="panel" style="border-top:3px solid var(--gold)">${app.flash}</div>` : ''}${body}</div>`;
    app.flash = '';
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
      const rank = table.indexOf(t) + 1;
      return `<div class="panel"><h2>시즌 ${st.season} 종료</h2>
        <p>최종 순위 <b>${rank}위</b> (${t.w}승 ${t.l}패). 우승: <b>${esc(table[0].name)}</b></p>
        <p class="dim">비시즌: 전원 한 살 추가, 신인 FA 등장, 밸런스 패치.</p>
        <button class="primary" data-act="newSeason">다음 시즌 시작</button></div>` + standingsPanel();
    }
    if (app.online) return onlineHome();
    const mm = myMatch();
    const opp = mm ? (mm.side === 0 ? mm.b : mm.a) : null;
    const lineupOk = t.roster.length >= 5;
    const oppTop = opp ? G.starters(st, opp).map(p => `${esc(p.name)} <span class="dim">(${roleLabel(p.role)} ${G.overall(p)})</span>`).join(', ') : '';
    const news = st.news.slice(-10).reverse();
    return `<div class="grid2">
      <div class="panel"><h2>이번 주 경기</h2>
        ${opp ? `<p style="font-size:16px"><b style="color:${t.color}">${esc(t.name)}</b> vs <b style="color:${opp.color}">${esc(opp.name)}</b> <span class="dim">(${opp.w}승 ${opp.l}패)</span></p>
        <p class="dim">상대 주전: ${oppTop}</p>
        <p class="dim">${mm.side === 0 ? '블루 진영 · 선밴 선픽' : '레드 진영 · 막픽'}</p>
        <button class="primary" data-act="toDraft" ${lineupOk ? '' : 'disabled'}>밴픽 들어가기</button>
        <button data-act="autoMatch" ${lineupOk ? '' : 'disabled'}>코치에게 맡기기</button>` : '<p>이번 주는 경기가 없습니다.</p><button class="primary" data-act="skipWeek">다음 주로</button>'}
      </div>
      <div class="panel"><h2>소식</h2><ul class="news">${news.map(n => `<li><span class="dim">${n.week}주</span> ${esc(n.text)}</li>`).join('')}</ul></div>
    </div>` + standingsPanel();
  }

  function resultsList(recs) {
    const st = app.st;
    return recs.map(r => {
      const i = st.results.indexOf(r), ta = G.team(st, r.a), tb = G.team(st, r.b);
      return `<div class="row" style="margin-bottom:6px"><span style="color:${ta.color}">${r.winner === r.a ? '<b>' + esc(ta.name) + '</b>' : esc(ta.name)}</span>
        <span class="dim">${r.score[0]} : ${r.score[1]}</span>
        <span style="color:${tb.color}">${r.winner === r.b ? '<b>' + esc(tb.name) + '</b>' : esc(tb.name)}</span>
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
      <div class="panel"><h2>이번 주 경기</h2>
        ${opp ? `<p style="font-size:16px"><b style="color:${me.color}">${esc(me.name)}</b> vs <b style="color:${opp.color}">${esc(opp.name)}</b> <span class="dim">(${opp.w}승 ${opp.l}패${opp.human ? ', 친구 구단' : ''})</span></p>` : '<p>이번 주는 경기가 없습니다.</p>'}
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
      ${G.standings(st).map((t, i) => `<tr class="${t === me ? 'me' : ''}"><td>${i + 1}</td><td><span style="color:${t.color}">●</span> ${esc(t.name)}</td><td>${t.w}</td><td>${t.l}</td><td>${t.kd > 0 ? '+' : ''}${t.kd}</td><td>${t.towers}</td><td class="dim">${t.budget.toLocaleString()}</td></tr>`).join('')}
    </table></div>`;
  }

  // ---------- 로스터 ----------
  function playerRow(p, i, opts = {}) {
    const top = G.topHeroes(p, 3).map(([id, v]) => `${glyph(G.HERO_BY_ID[id], 20)} <span class="dim">${Math.round(v)}</span>`).join(' ');
    return `<tr>
      ${opts.order ? `<td>${i < 5 ? '<span class="tag" style="color:var(--green)">주전</span>' : '<span class="tag">후보</span>'}</td>` : ''}
      <td><b>${esc(p.name)}</b>${traitTags(p)}</td><td>${p.age}</td><td>${roleLabel(p.role)}</td>
      <td>${sbar(p.mech)}</td><td>${sbar(p.sense)}</td><td>${sbar(p.team)}</td>
      <td><b>${G.overall(p)}</b></td><td class="dim">${opts.scout ? '?' : p.potential}</td>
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
      <p class="dim">위 5명 주전 · 주급 합계 <b class="gold">${pay}G</b> / 주</p>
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
    const sched = st.schedule.map((wk, wi) => `<tr><td class="dim">${wi + 1}주</td>${wk.map(([a, b]) => {
      const r = st.results.find(r => r.season === st.season && r.week === wi && r.a === a && r.b === b);
      const ta = G.team(st, a), tb = G.team(st, b);
      const nm = (t) => `<span style="color:${t.color}">${esc(t.name)}</span>`;
      return `<td>${r ? (r.winner === a ? `<b>${nm(ta)}</b>` : nm(ta)) + ` <span class="dim">${r.score[0]}:${r.score[1]}</span> ` + (r.winner === b ? `<b>${nm(tb)}</b>` : nm(tb)) : nm(ta) + ' <span class="dim">vs</span> ' + nm(tb)}</td>`;
    }).join('')}</tr>`).join('');
    const ps = Object.values(st.players).filter(p => p.teamId && p.season.games > 0)
      .sort((a, b) => (b.season.k + b.season.a) / Math.max(1, b.season.d) - (a.season.k + a.season.a) / Math.max(1, a.season.d)).slice(0, 10);
    const mine = st.results.filter(r => r.season === st.season && (r.a === human().id || r.b === human().id)).slice(-10).reverse();
    return standingsPanel() + (mine.length ? `<div class="panel"><h2>우리 경기 다시보기</h2>${resultsList(mine)}</div>` : '') + `<div class="panel"><h2>일정</h2><div style="overflow:auto"><table>${sched}</table></div></div>
      <div class="panel"><h2>KDA 상위 선수</h2><table><tr><th>선수</th><th>구단</th><th>경기</th><th>K/D/A</th><th>KDA</th><th>MVP</th></tr>
      ${ps.map(p => `<tr><td>${esc(p.name)}</td><td>${esc(G.team(st, p.teamId).name)}</td><td>${p.season.games}</td><td>${p.season.k}/${p.season.d}/${p.season.a}</td><td>${((p.season.k + p.season.a) / Math.max(1, p.season.d)).toFixed(2)}</td><td>${p.season.mvp}</td></tr>`).join('')}</table></div>`;
  }

  // ---------- 영웅 도감 ----------
  function tabHeroes() {
    const byRole = Object.keys(G.ROLES).map(r => `<h3>${roleLabel(r)}</h3><div class="pool" style="grid-template-columns:repeat(auto-fill,minmax(260px,1fr));margin-bottom:14px">
      ${G.HEROES.filter(h => h.role === r).map(h => `<div class="hero" style="text-align:left;cursor:default;display:flex;gap:10px;align-items:center">${glyph(h)}<div><b>${h.name}</b> <span class="dim" style="font-size:11px">${h.title || ""}</span><div class="rl">${skillText(h)}</div></div></div>`).join('')}</div>`).join('');
    const R = G.ROLES, st = app.st, hs = G.heroStats(st, st.season), patch = st.patch || {};
    const games = st.results.filter(r => r.season === st.season).length;
    const statRows = G.HEROES.slice().sort((a, b) => (hs[b.id].picks + hs[b.id].bans) - (hs[a.id].picks + hs[a.id].bans)).map(h => {
      const o = hs[h.id], wr = o.picks ? Math.round(o.wins / o.picks * 100) : null, pm = patch[h.id];
      return `<tr><td>${glyph(h, 20)} ${h.name} <span class="dim" style="font-size:11px">${h.title || ''}</span></td><td>${roleLabel(h.role)}</td><td>${o.picks}</td><td>${o.bans}</td><td>${wr === null ? '-' : wr + '%'}</td><td>${pm ? `<span class="${pm > 1 ? 'green' : 'red'}">×${pm}</span>` : '-'}</td></tr>`;
    }).join('');
    const statsPanel = `<div class="panel"><h2>시즌 ${st.season} 영웅 통계 <span class="dim" style="font-size:13px">${games}경기 기준</span></h2>
      <p class="dim">비시즌 패치: 6판 이상 나온 영웅 중 승률 높으면 너프, 낮으면 버프 (3~6%).</p>
      <div style="overflow:auto;max-height:420px"><table><tr><th>영웅</th><th>역할</th><th>픽</th><th>밴</th><th>승률</th><th>패치</th></tr>${statRows}</table></div></div>`;
    return statsPanel + `<div class="panel"><h2>영웅 도감 (${G.HEROES.length}명)</h2>
      <table style="margin-bottom:14px"><tr><th>역할</th><th>체력</th><th>공격력</th><th>사거리</th><th>방어</th><th>이동</th></tr>
      ${Object.entries(R).map(([k, r]) => `<tr><td>${r.label}</td><td>${r.hp}</td><td>${r.atk}</td><td>${r.range}</td><td>${r.armor}</td><td>${r.spd}</td></tr>`).join('')}</table>${byRole}</div>`;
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
      const id = G.aiDraftAction(D.d, side, my, their, D.rng);
      D.d[kind === 'ban' ? 'bans' : 'picks'][side].push(id); D.d.step++;
      render(); aiDraftTick();
    }, 550);
  }
  function humanDraft(heroId) {
    const D = app.draft, step = G.DRAFT_ORDER[D.d.step];
    if (!step || step[1] !== D.side || G.draftTaken(D.d).has(heroId)) return;
    D.d[step[0] === 'ban' ? 'bans' : 'picks'][D.side].push(heroId); D.d.step++;
    render(); aiDraftTick();
  }
  function tooltipHtml() {
    const hv = app.hover && G.HERO_BY_ID[app.hover];
    if (!hv) return '카드 오른쪽 위 숫자 = 우리 주전 최고 숙련. 올려 보면 스킬이 나옵니다.';
    const myStarters = G.starters(app.st, app.draft.me);
    return `<b>${hv.name}</b> <span class="dim">${hv.title || ''} · ${roleLabel(hv.role)}</span> — ${skillText(hv)}<br>우리 주전 숙련: ${myStarters.map(p => `${esc(p.name)} ${Math.round(G.mastery(p, hv.id))}`).join(', ')}`;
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
        <div class="bans">${[0, 1].map(i => `<div class="ban">${bans[i] ? glyph(G.HERO_BY_ID[bans[i]], 30) : ''}</div>`).join('')}</div>
        ${[0, 1, 2, 3, 4].map(i => { const h = picks[i] && G.HERO_BY_ID[picks[i]]; return `<div class="slot ${i === activePick ? 'active' : ''}">${h ? glyph(h) + `<div><b>${h.name}</b><div class="dim" style="font-size:11px">${roleLabel(h.role)}</div></div>` : '<span class="dim">픽 ' + (i + 1) + '</span>'}</div>`; }).join('')}
      </div>`;
    };
    const myTurn = step && step[1] === D.side;
    const turnText = !step ? '밴픽 완료' : `${myTurn ? '우리' : '상대'} ${step[0] === 'ban' ? '밴' : '픽'}`;
    const pool = G.HEROES.map(h => {
      const best = Math.max(...myStarters.map(p => G.mastery(p, h.id)));
      return `<div class="hero ${taken.has(h.id) ? 'taken' : ''}" data-hero="${h.id}">
        <span class="ms" title="우리 주전 최고 숙련">${Math.round(best)}</span>${glyph(h)}<div class="nm">${h.name}</div><div class="rl">${roleLabel(h.role)}</div></div>`;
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
    const rows = D.myPicks.map((hid, i) => {
      const h = G.HERO_BY_ID[hid];
      return `<tr><td>${glyph(h)} <b>${h.name}</b> <span class="dim">${roleLabel(h.role)}</span></td>
        <td><select data-assign="${i}">${starters.map(p => `<option value="${p.id}" ${D.assign[i] === p.id ? 'selected' : ''}>${esc(p.name)} (숙련 ${Math.round(G.mastery(p, hid))})</option>`).join('')}</select></td></tr>`;
    }).join('');
    const dup = new Set(D.assign).size !== D.assign.length;
    $app.innerHTML = `<div class="wrap"><div class="grid2">
      <div class="panel"><h2>선수 배정</h2><table>${rows}</table>${dup ? '<p class="red">한 선수가 두 영웅을 맡을 수 없습니다.</p>' : ''}
        <p class="dim">상대 조합: ${opp.map(h => h.name).join(', ')}</p></div>
      <div class="panel"><h2>전술</h2>
        ${Object.entries(G.TACTICS).map(([k, t]) => `<label style="display:block;margin-bottom:8px"><input type="radio" name="tactic" value="${k}" ${D.tactic === k ? 'checked' : ''}> <b>${t.label}</b> <span class="dim">${t.desc}</span></label>`).join('')}
        <button class="primary" data-act="startMatch" ${dup ? 'disabled' : ''}>경기 시작</button>
      </div></div></div>`;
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
    app.match = { sim: new G.Sim(sa, sb, seed), sa, sb, seed, speed: 2, acc: 0, last: performance.now(), raf: 0, applied: false };
    app.screen = 'match'; render(); loop();
  }
  function loop() {
    const M = app.match; if (!M || app.screen !== 'match') return;
    const now = performance.now(), dt = Math.min(100, now - M.last); M.last = now;
    M.acc += dt * G.TPS * M.speed / 1000;
    while (M.acc >= 1 && !M.sim.ended) { M.sim.step(); M.acc -= 1; }
    drawMatch();
    if (M.sim.ended) { finishMatch(); return; }
    M.raf = requestAnimationFrame(loop);
  }
  function renderMatch() {
    const M = app.match, sim = M.sim;
    $app.innerHTML = `<div class="wrap match">
      <div class="score">
        <div class="tn" style="color:${SIDE_COLORS[0]}">${esc(M.sa.name)} <span class="dim" style="font-size:12px">${G.TACTICS[M.sa.tactic].label}</span></div>
        <div><div class="mid" id="mScore"></div><div class="clock" id="mClock"></div></div>
        <div class="tn" style="color:${SIDE_COLORS[1]};text-align:right"><span class="dim" style="font-size:12px">${G.TACTICS[M.sb.tactic].label}</span> ${esc(M.sb.name)}</div>
      </div>
      <canvas id="cv" width="${G.MAP.W}" height="${G.MAP.H + 40}"></canvas>
      <div class="row" style="margin:10px 0">
        ${[1, 2, 4, 8].map(s => `<button data-speed="${s}" class="${M.speed === s ? 'primary' : ''}">${s}배속</button>`).join('')}
        <button data-act="skip">결과로 건너뛰기</button><span class="spacer"></span>
        ${!M.replay && app.draft ? `<span class="dim">감독 지시:</span> ${Object.entries(G.TACTICS).map(([k, x]) => `<button data-livetac="${k}" title="${x.desc}" class="${M.sim.teams[app.draft.side].spec.tactic === k ? 'primary' : ''}">${x.label}</button>`).join('')}` : ''}
      </div>
      <div class="grid2">
        <div class="panel"><div id="mHeroes"></div></div>
        <div class="panel"><h3>전투 기록</h3><div class="feed" id="mFeed"></div><div id="mResult"></div></div>
      </div></div>`;
    drawMatch(true);
  }
  function drawMatch(full) {
    const M = app.match, sim = M.sim;
    const cv = document.getElementById('cv'); if (!cv) return;
    G.drawSim(cv.getContext('2d'), sim, SIDE_COLORS);
    const sec = Math.floor(sim.tick / G.TPS);
    document.getElementById('mScore').innerHTML = `<span style="color:${SIDE_COLORS[0]}">${sim.teams[0].kills}</span> : <span style="color:${SIDE_COLORS[1]}">${sim.teams[1].kills}</span>`;
    document.getElementById('mClock').textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')} · 포탑 ${sim.teams[0].towers} : ${sim.teams[1].towers}`;
    if (full || sim.tick % 5 === 0) {
      document.getElementById('mHeroes').innerHTML = [0, 1].map(t => `<div class="heroes-row" style="margin-bottom:6px">${sim.heroes.filter(h => h.team === t).map(h => `
        <div class="hc ${h.dead ? 'dead' : ''}" style="border-left:3px solid ${SIDE_COLORS[t]}">${glyph(h.def, 20)} <b>${esc(h.player.name)}</b><br>
        <span class="dim">${h.def.name}</span><br>${h.st.k}/${h.st.d}/${h.st.a} ${h.itemLv ? `<span class="gold">★${h.itemLv}</span>` : ''}${h.dead ? ` <span class="red">${Math.ceil((h.respawnAt - sim.tick) / G.TPS)}초</span>` : ''}</div>`).join('')}</div>`).join('');
      document.getElementById('mFeed').innerHTML = sim.feed.slice(-40).reverse().map(f => {
        const s = Math.floor(f.t / G.TPS);
        return `<div style="${f.big ? 'font-weight:700' : ''}"><span class="dim">${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}</span> <span style="color:${SIDE_COLORS[f.team]}">■</span> ${esc(f.text)}</div>`;
      }).join('');
    }
  }
  function startReplay(i) {
    const rec = app.st.results[i]; if (!rec || !rec.specA) return;
    app.match = { sim: G.replaySim(rec), sa: rec.specA, sb: rec.specB, seed: rec.seed, speed: 4, acc: 0, last: performance.now(), raf: 0, applied: false, replay: true };
    app.screen = 'match'; render(); loop();
  }
  function finishMatch() {
    const M = app.match; if (M.applied) return; M.applied = true;
    if (M.replay) {
      const res = M.sim.result();
      document.getElementById('mResult').innerHTML = `<div style="margin-top:10px;padding:10px;background:var(--panel2);border-top:3px solid var(--accent)"><h2>${esc(res.winner === 0 ? M.sa.name : M.sb.name)} 승리 <span class="dim" style="font-size:13px">${res.reason} · ${(res.ticks / G.TPS / 60).toFixed(1)}분</span></h2><button class="primary" data-act="toHome">돌아가기</button>${statsTable(res, M.sa, M.sb)}</div>`;
      drawMatch(true); return;
    }
    const D = app.draft, res = M.sim.result();
    const rec = G.applyResult(app.st, D.a, D.b, res, M.sa, M.sb, M.seed);
    const others = playOtherMatches();
    G.endWeek(app.st); save();
    const won = rec.winner === D.me.id;
    const mvp = rec.mvp ? app.st.players[rec.mvp] : null;
    document.getElementById('mResult').innerHTML = `<div style="margin-top:10px;padding:10px;border-radius:8px;background:${won ? '#123323' : '#3a1717'}">
      <h2>${won ? '승리!' : '패배'} <span class="dim" style="font-size:13px">${res.reason} · ${rec.minutes}분</span></h2>
      ${mvp ? `<p>MVP: <b>${esc(mvp.name)}</b></p>` : ''}
      <p class="dim">다른 경기: ${others.map(r => `${esc(G.team(app.st, r.winner).name)} 승`).join(', ') || '없음'}</p>
      <button class="primary" data-act="toHome">계속</button>${statsTable(res, M.sa, M.sb)}</div>`;
    drawMatch(true);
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
      case 'skip': { const M = app.match; while (!M.sim.ended) M.sim.step(); drawMatch(true); return finishMatch(); }
      case 'toHome': cancelAnimationFrame(app.match?.raf); app.match = null; app.draft = null; app.screen = 'main'; app.tab = 'home'; return render();
      case 'skipWeek': return doAct(st => { G.endWeek(st); });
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
