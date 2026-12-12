// 화면 UI (빌드 도구 없는 순수 JS)
(function (G) {
  const OLD_KEY = 'bladebridge_league_v1', SLOT_KEY = i => 'bladebridge_slot_' + i, SET_KEY = 'bladebridge_settings', SLOTS = [1, 2, 3];
  const app = G.__app = { st: null, tab: 'home', screen: 'boot', draft: null, match: null, hover: null, flash: '', slot: 1, back: 'menu', overlay: null };
  const MENU_SCREENS = new Set(['title', 'menu', 'newgame', 'slots', 'settings', 'help', 'credits', 'online']);
  try { const o = localStorage.getItem(OLD_KEY); if (o && !localStorage.getItem(SLOT_KEY(1))) localStorage.setItem(SLOT_KEY(1), o); if (o) localStorage.removeItem(OLD_KEY); } catch (e) { /* 저장소 없음 */ }
  try { Object.assign(G.SETTINGS, JSON.parse(localStorage.getItem(SET_KEY) || '{}')); } catch (e) { /* 기본값 */ }
  const saveSettings = () => { try { localStorage.setItem(SET_KEY, JSON.stringify(G.SETTINGS)); } catch (e) { /* 무시 */ } };
  const $app = document.getElementById('app');
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const SIDE_COLORS = ['#3f86ff', '#ff4a3d'];
  // 안내 문구는 4초 동안 유지(온라인에서 다른 사람의 저장으로 화면이 다시 그려져도 사라지지 않게)
  function flashTick() {
    if (app.flash && app.flash !== app.flashShown) { app.flashShown = app.flash; app.flashUntil = Date.now() + 4000; clearTimeout(app.flashT); app.flashT = setTimeout(() => { if (Date.now() >= app.flashUntil) { app.flash = ''; app.flashShown = ''; document.querySelectorAll('.toast').forEach(x => x.remove()); } }, 4100); }
  }

  // 상태 변경: 온라인 리그면 Firestore 트랜잭션, 혼자 모드면 로컬 저장. fn은 문자열을 돌려주면 안내 문구로 표시
  function act(fn) {
    if (app.online) return; // 온라인 리그는 doMove(행동 기록)와 방장 진행(G.Online.step)으로만 상태가 바뀐다
    const msg = fn(app.st); if (msg) app.flash = esc(msg); save(); render();
  }
  // 감독 행동(영입·방출·훈련 등): 혼자 하기는 바로 적용, 온라인은 행동을 서버에 남기고 모두가 같은 규칙으로 적용한다
  async function doMove(type, args, after) {
    if (app.online) {
      const trial = JSON.parse(JSON.stringify(app.st)), tt = G.humanTeam(trial);
      const r = tt ? G.ACTS[type](trial, tt, args) : { ok: false, msg: '구단 배정을 기다리는 중입니다.' };
      if (!r.ok) { if (r.msg) app.flash = esc(r.msg); return render(); }
      if (app.busy) return; app.busy = true;
      try { await G.Online.send(app.online.id, type, args); if (r.msg) app.flash = esc(r.msg); if (after) after(); }
      catch (e) { app.flash = esc(e.message || String(e)); }
      app.busy = false; return render();
    }
    const r = G.ACTS[type](app.st, G.humanTeam(app.st), args); if (r.msg) app.flash = esc(r.msg); if (r.ok && after) after(); save(); render();
  }
  function save() { if (!app.st || app.online) return; try { app.st.savedAt = Date.now(); localStorage.setItem(SLOT_KEY(app.slot), JSON.stringify(app.st)); app.saveErr = false; } catch (e) { console.warn(e); if (!app.saveErr) { app.saveErr = true; app.flash = '저장하지 못했습니다. 브라우저 저장 공간이 꽉 찼을 수 있습니다. 다른 저장 슬롯을 지우거나 사이트 데이터 용량을 확인하세요.'; } } }
  // 저장이 깨졌으면 { broken: true } (슬롯 화면에 '손상된 저장'으로 보이고 지울 수 있음)
  function loadSlot(i) { let s; try { s = localStorage.getItem(SLOT_KEY(i)); } catch (e) { return null; } if (!s) return null; try { const st = JSON.parse(s); return st && Array.isArray(st.teams) && st.teams.length && st.players && st.schedule ? st : { broken: true }; } catch (e) { return { broken: true }; } }
  const slotsInfo = () => SLOTS.map(i => ({ i, st: loadSlot(i) }));
  const latestSlot = () => { const s = slotsInfo().filter(x => x.st && !x.st.broken).sort((a, b) => (b.st.savedAt || 0) - (a.st.savedAt || 0))[0]; return s ? s.i : null; };
  function openSlot(i) { const st = loadSlot(i); if (!st || st.broken) return; app.slot = i; app.st = st; app.online = null; G.myTeamId = G.onlineUid = null; app.screen = 'main'; app.tab = 'home'; render(); }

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
    const ch = (t.mark || '').trim() || t.name.trim()[0] || '?', shape = t.shape || 'shield';
    const key = ch + t.color + shape; if (CRESTS[key]) return CRESTS[key];
    const c = document.createElement('canvas'); c.width = c.height = 24; const x = c.getContext('2d');
    // 줄마다 칠할 구간 목록 [[시작, 끝], ...]
    const rows = shape === 'round' ? Array.from({ length: 21 }, (_, y) => { const dy = y - 10, w = Math.round(Math.sqrt(Math.max(0, 108 - dy * dy))); return [[12 - w, 12 + w]]; })
      : shape === 'banner' ? Array.from({ length: 21 }, (_, y) => y < 15 ? [[3, 21]] : [[3, 12 - (y - 14) * 1.5 | 0], [12 + (y - 14) * 1.5 | 0, 21]])
      : [[3, 20], [2, 22], [2, 22], [2, 22], [2, 22], [2, 22], [2, 22], [2, 22], [2, 22], [2, 22], [2, 22], [2, 22], [3, 21], [3, 21], [4, 20], [5, 19], [6, 18], [7, 17], [8, 16], [10, 14], [11, 13]].map(r => [r]);
    const each = f => rows.forEach((segs, y) => segs.forEach(([a, b]) => b > a && f(a, b, y)));
    each((a, b, y) => { x.fillStyle = '#0b0a0c'; x.fillRect(a - 1, y + 1, b - a + 2, 1); });
    x.fillStyle = '#0b0a0c'; each((a, b, y) => { if (y === 0 || y === rows.length - 1) x.fillRect(a, y + (y ? 2 : 0), b - a, 1); });
    each((a, b, y) => { x.fillStyle = t.color; x.fillRect(a, y + 1, b - a, 1); });
    x.fillStyle = 'rgba(255,255,255,0.25)'; each((a, b, y) => { if (y < 10) x.fillRect(a, y + 1, 2, 1); });
    x.fillStyle = 'rgba(0,0,0,0.25)'; each((a, b, y) => x.fillRect(b - 2, y + 1, 2, 1));
    x.fillStyle = '#0b0a0c'; x.font = 'bold 12px Galmuri11, monospace'; x.textAlign = 'center'; x.fillText(ch, 12.5, 16);
    x.fillStyle = '#fff'; x.fillText(ch, 12, 15);
    return (CRESTS[key] = c.toDataURL());
  }
  const teamOf = (name, side) => (app.st && app.st.teams.find(t => t.name === name)) || { name, color: SIDE_COLORS[side] };
  const roleBadge = r => `<span class="role" style="--rc:${G.ROLE_COLOR[r]}">${roleLabel(r)}</span>`;
  const ovr = v => `<span class="ovr ${v >= 70 ? 'hi' : v >= 55 ? 'mid' : 'lo'}">${v}</span>`;
  const rankBadge = i => `<span class="rank r${i}">${i + 1}</span>`;
  const avatar = p => { const hid = G.topHeroes(p, 1)[0]?.[0]; return hid ? glyph(G.HERO_BY_ID[hid], 32) : ''; };
  // 경기 MVP 카드: 전신 스프라이트 3배 + 기록
  // 경기 요약: 왜 이기고 졌는지 짚어 주는 몇 줄 (상성 수치는 말하지 않음)
  function matchNotes(res, side, sa, sb) {
    const me = side === 0 ? sa : sb, op = side === 0 ? sb : sa, out = [], sg = side === 0 ? 1 : -1;
    const mmss = t => `${Math.floor(t / 600)}:${String(Math.floor(t / 10) % 60).padStart(2, '0')}`;
    { const W = res.winner, us = W === side, T = res.teams, tw = T[W].towers, tl = T[1 - W].towers;
      out.push(res.reason === '코어 파괴' ? `${us ? '우리가' : '상대가'} 포탑 ${tw}개를 부수고 코어까지 무너뜨렸습니다${tl ? ` (진 쪽은 포탑 ${tl}개)` : ''}.` : `시간 안에 코어가 깨지지 않아 판정으로 끝났습니다(부순 포탑 수 → 킬 수 순서). 포탑 ${T[side].towers}:${T[1 - side].towers}.`);
      const kw = T[0].kills === T[1].kills ? -1 : T[0].kills > T[1].kills ? 0 : 1;
      if (kw >= 0 && kw !== W) out.push(`킬은 ${kw === side ? '우리가' : '상대가'} ${T[kw].kills}:${T[1 - kw].kills}로 앞섰지만 승패는 코어로 갈립니다. 싸움에서 이긴 뒤 포탑을 밀지 못하면 소용이 없습니다.`); }
    if (res.firstBlood) out.push(`첫 킬은 ${res.firstBlood.team === side ? '우리' : '상대'}가 가져갔습니다 (${mmss(res.firstBlood.t)}).`);
    const gl = (res.goldLog || []).map(v => v * sg);
    if (gl.length) {
      const mx = Math.max(...gl), mn = Math.min(...gl), end = gl[gl.length - 1], won = res.winner === side;
      if (won && mn < -1500) out.push(`한때 골드가 ${(-mn).toLocaleString()} 뒤졌지만 뒤집었습니다.`);
      else if (!won && mx > 1500) out.push(`한때 골드를 ${mx.toLocaleString()} 앞섰지만 지켜 내지 못했습니다.`);
      else out.push(`끝날 때 골드 차이는 ${end >= 0 ? '우리가' : '상대가'} ${Math.abs(end).toLocaleString()} 앞섰습니다.`);
    }
    if (G.TAC_EDGE[me.tactic] === op.tactic) out.push(`우리 ${G.TACTICS[me.tactic].label} 전술이 상대 ${G.TACTICS[op.tactic].label} 전술을 상대하기 좋은 구도였습니다.`);
    else if (G.TAC_EDGE[op.tactic] === me.tactic) out.push(`상대 ${G.TACTICS[op.tactic].label} 전술이 우리 ${G.TACTICS[me.tactic].label} 전술을 상대하기 좋은 구도였습니다.`);
    const weak = me.picks.filter(pk => G.mastery(pk.player, pk.heroId) < 40);
    if (weak.length) out.push(`손에 익지 않은 영웅을 맡은 선수: ${weak.map(pk => `${esc(pk.player.name)}(${G.HERO_BY_ID[pk.heroId].name} 숙련 ${Math.round(G.mastery(pk.player, pk.heroId))})`).join(', ')}.`);
    const tired = me.picks.filter(pk => (pk.player.condition ?? 80) < 45);
    if (tired.length) out.push(`컨디션이 낮았던 선수: ${tired.map(pk => esc(pk.player.name)).join(', ')}.`);
    return `<div class="rs-notes"><h3>경기 요약</h3>${out.map(x => `<p>· ${x}</p>`).join('')}</div>`;
  }
  function mvpCard(p, res) {
    const h = res.heroes.find(x => x.playerId === p.id); if (!h) return `<p>MVP: <b>${esc(p.name)}</b></p>`;
    const def = G.HERO_BY_ID[h.heroId];
    return `<div class="mvp"><div class="mvp-art"><img src="${G.UNIT_IMG_DIR || 'img/units/'}${def.id}.png" onerror="this.style.display='none'" alt=""></div>
      <div><div class="mvp-tag">MVP</div><b style="font-size:24px">${esc(p.name)}</b><div class="dim">${def.name} · ${def.title || ''}</div>
      <div style="margin-top:6px">${icon('sword')}${h.k}/${h.d}/${h.a} &nbsp; 피해 ${h.dmg.toLocaleString()} &nbsp; ${icon('coin')}${h.gold.toLocaleString()}</div></div></div>`;
  }
  // 대진 포스터: 문장 + 이름 + 전적 + 주전들의 주력 영웅 얼굴
  function patchCard() {
    const P = app.st.lastPatch; if (!P || !P.items || !P.items.length || P.season !== app.st.season || app.st.week - (P.week || 0) > 2 || (P.phase && P.phase !== G.phaseOf(app.st))) return '';
    return `<div class="patch"><h3>${P.week ? '시즌 중간 패치' : '시즌 개막 패치'} <span class="dim" style="font-weight:400">${P.week ? P.week + '주' : ''}</span></h3>
      <div class="patch-list">${P.items.map(it => { const h = G.HERO_BY_ID[it.id]; return `<div class="pi ${it.up ? 'up' : 'down'}">${glyph(h, 28)}<b>${h.name}</b><span>${it.up ? '▲ 상향' : '▼ 하향'}${it.d != null ? ` ${it.d > 0 ? '+' : ''}${it.d}%` : ''}</span><span class="dim">${it.v != null ? `전체 성능 ${Math.round(it.v * 100)}% · ` : ''}승률 ${it.wr}%${it.n ? ` (${it.n}경기)` : ''}</span></div>`; }).join('')}</div></div>`;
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
  const statLine = h => { const s = h.stats || G.ROLES[h.role]; return `<div class="hstat"><span>체력 <b>${s.hp}</b></span><span>공격 <b>${s.atk}</b></span><span>사거리 <b>${s.range}</b></span><span>방어 <b>${s.armor}</b></span><span>이동 <b>${(+s.spd).toFixed(1)}</b></span></div>`; };
  const traitTags = p => (p.traits || []).map(k => G.TRAITS[k] ? ` <span class="tag" title="${G.TRAITS[k].desc}" style="color:${G.TRAITS[k].bad ? 'var(--red)' : 'var(--gold)'}">${G.TRAITS[k].bad ? '▼ ' : ''}${G.TRAITS[k].label}</span>` : '').join('');
  // 특성 사전 (로스터 탭)
  const traitDict = () => {
    const cats = {};
    for (const [k, x] of Object.entries(G.TRAITS)) (cats[x.cat || '기타'] = cats[x.cat || '기타'] || []).push(x);
    return `<details class="help"><summary>특성 ${Object.keys(G.TRAITS).length}종</summary>${Object.entries(cats).map(([c, list]) => `<p><b>${c}</b> ${list.map(x => `<span class="${x.bad ? 'red' : 'gold'}">${x.bad ? '▼ ' : ''}${x.label}</span> ${x.desc}`).join(' · ')}</p>`).join('')}</details>`;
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
  // 키보드 사용자: 화면을 다시 그려도 같은 조작 요소에 포커스를 되돌린다
  const FOCUS_ATTRS = ['data-act', 'data-id', 'data-tab', 'data-hero', 'data-k', 'data-pref', 'data-i', 'data-train', 'data-trainhero', 'data-set', 'data-vol', 'data-speed', 'data-livetac', 'data-ng', 'name', 'value', 'id'];
  function focusKey(el) {
    if (!el || el === document.body || !$app.contains(el)) return null;
    const parts = FOCUS_ATTRS.filter(a => el.hasAttribute(a) && !(a === 'value' && el.tagName === 'INPUT' && el.type !== 'radio')).map(a => `[${a}="${CSS.escape(el.getAttribute(a))}"]`);
    return parts.length ? el.tagName.toLowerCase() + parts.join('') : null;
  }
  // 버튼이 아닌 눌리는 요소(선수 이름, 밴픽 영웅 칸)도 Tab으로 가고 Enter·Space로 누를 수 있게
  function decorate() {
    const inDraft = app.screen === 'draft';
    $app.querySelectorAll('a.pname, [data-hero]').forEach(el => { if (!el.hasAttribute('tabindex')) { el.tabIndex = el.classList.contains('taken') || (inDraft && el.matches('a.pname')) ? -1 : 0; el.setAttribute('role', 'button'); } });
    $app.querySelectorAll('[data-hero]').forEach(el => { const h = G.HERO_BY_ID[el.dataset.hero]; if (h) el.setAttribute('aria-label', `${h.name} (${roleLabel(h.role)})${el.classList.contains('taken') ? ' 이미 선택됨' : ''}`); });
    if ((app.confirmRelease || app.armClose || app.armLeave || app.armKick || app.armGive) && !app.armAt) app.armAt = Date.now();
    // 두 번 눌러 확정하는 버튼: 무장된 버튼에 안내 표시
    if (app.arm && Date.now() - app.arm.t < 6000) { const el = $app.querySelector(`[data-act="${app.arm.act}"][data-id="${CSS.escape(app.arm.id || '')}"]`); if (el) { el.classList.add('armed'); el.insertAdjacentHTML('beforeend', '<span class="arm-tip">한 번 더 누르면 확정</span>'); } }
  }
  function render() {
    const fk = focusKey(document.activeElement), sy = window.scrollY;
    renderScreen(); decorate();
    // 안내 문구: 화면 위에 떠 있는 알림(스크롤 위치와 상관없이 보이게), 4초 유지
    if (app.flash) { flashTick(); $app.insertAdjacentHTML('beforeend', `<div class="toast" role="status" aria-live="polite">${app.flash}</div>`); }
    // 모달이 열려 있으면 그 안으로, 아니면 이전 요소로 포커스
    const modal = $app.querySelector('.pl-ov .panel, .sys-ov .panel');
    if (modal && !modal.contains(document.activeElement)) { const el = (fk && modal.querySelector(fk)) || modal.querySelector('button, [tabindex="0"], select, input'); if (el) el.focus({ preventScroll: true }); }
    else if (fk) {
      let el = $app.querySelector(fk);
      if (el && el.classList.contains('taken')) { const all = [...$app.querySelectorAll('[data-hero]')], i = all.indexOf(el); el = all.slice(i + 1).concat(all.slice(0, i)).find(x => !x.classList.contains('taken')) || el; } // 고른 영웅 다음 칸으로
      if (el && el !== document.activeElement) { el.focus({ preventScroll: true }); if (window.scrollY !== sy) window.scrollTo(0, sy); }
    }
  }
  function renderScreen() {
    if (app.screen === 'start') app.screen = 'menu';
    if (app.screen === 'boot') return renderBoot();
    if (MENU_SCREENS.has(app.screen)) return renderMenuScreen();
    if (app.screen === 'draft') return renderDraft();
    if (app.screen === 'assign') return renderAssign();
    if (app.screen === 'match') return renderMatch();
    renderMain();
  }

  function onlineStartHtml() {
    const O = G.Online;
    if (!O.configured()) return '';
    if (!O.ready) return O.failed ? '<div class="panel"><h3>친구와 온라인 리그</h3><p class="red">온라인 서버에 연결하지 못했습니다. 인터넷 연결이나 광고 차단 확장을 확인해 주세요.</p><button data-act="retryOnline">다시 시도</button></div>' : '<div class="panel"><h3>친구와 온라인 리그</h3><p class="dim">불러오는 중…</p></div>';
    if (!O.user) return `<div class="panel"><h3>친구와 온라인 리그</h3><p class="dim">친구마다 구단 하나씩. Google 계정으로 들어옵니다.</p><button class="primary" data-act="login">Google로 로그인</button></div>`;
    const last = O.lastLeague();
    return `<div class="panel"><h3>친구와 온라인 리그 <span class="dim" style="font-size:12px">${esc(O.user.displayName || '')}</span></h3>
      ${last ? `<button class="primary" data-act="openLeague" data-id="${esc(last)}">리그 ${esc(last)} 이어하기</button> ` : ''}
      <button data-act="createLeague">리그 개설 (방장)</button>
      <div class="row" style="margin-top:10px"><input id="joinCode" maxlength="6" placeholder="초대 코드" style="width:110px;margin:0"><button data-act="joinLeague">참가</button></div>
      <details class="help"><summary>규칙</summary><p>구단 이름은 위 칸에 적은 이름을 씁니다. 매주 마감 시각까지 각 감독이 로스터·훈련·밴픽 순서·전술을 정해 두고, 마감이 지나면 방장이 경기를 진행합니다. 밴픽·전술은 마감 전에는 방장을 포함해 아무도 볼 수 없습니다. 방장이 마감 뒤 이틀 넘게 진행하지 않으면 다른 감독이 방장을 넘겨받을 수 있습니다.</p></details>
      <button data-act="logout" style="font-size:12px">로그아웃</button></div>`;
  }
  // ---------- 부팅(불러오기) ----------
  function renderBoot() {
    $app.innerHTML = `<div class="boot"><div class="logo">칼날다리 리그<small>E-SPORTS MANAGER</small></div>
      <div class="loadbar"><i id="loadFill"></i></div><div class="dim" id="loadTxt">불러오는 중</div></div>`;
    const ids = G.HEROES.map(h => h.id), jobs = [];
    const img = src => new Promise(r => { const im = new Image(); im.onload = im.onerror = r; im.src = src; });
    ids.forEach(id => { jobs.push(img((G.HERO_IMG_DIR || 'img/heroes/') + id + '.webp')); jobs.push(img((G.UNIT_IMG_DIR || 'img/units/') + id + '.png')); });
    if (document.fonts) jobs.push(document.fonts.load('12px Galmuri11'), document.fonts.load('bold 12px Galmuri11'));
    let done = 0; const t0 = performance.now();
    jobs.forEach(j => Promise.resolve(j).then(() => { done++; const f = document.getElementById('loadFill'); if (f) f.style.width = Math.round(done / jobs.length * 100) + '%'; }));
    Promise.all(jobs.map(j => Promise.resolve(j).catch(() => null))).then(() => {
      const wait = Math.max(0, 700 - (performance.now() - t0));
      setTimeout(() => { if (app.screen === 'boot') { app.screen = 'title'; render(); } }, wait);
    });
  }

  // ---------- 타이틀·메인 메뉴·구단 만들기·저장 슬롯·설정·도움말·크레딧 ----------
  const PALETTE = G.TEAM_COLORS;
  const slotLine0 = x => x.st && x.st.broken ? '<span class="red">손상된 저장 · 불러올 수 없음 (지우고 새로 시작하세요)</span>' : x.st ? (() => { const t = x.st.teams.find(t => t.human) || x.st.teams[0];
    return `${crest(t, 20, true)}<b style="color:${t.color}">${esc(t.name)}</b> <span class="dim">시즌 ${x.st.season} · ${x.st.seasonOver ? '시즌 종료' : x.st.splitOver ? G.PHASE_NAMES[G.phaseOf(x.st)] + ' 종료' : G.phaseOf(x.st) === 'qual' ? weekLabel(x.st) : G.PHASE_NAMES[G.phaseOf(x.st)] + ' ' + weekLabel(x.st)}${G.isSplit(x.st) && !x.st.seasonOver ? ` · ${t.w}승&nbsp;${t.l}패` : ''}${x.st.savedAt ? ' · ' + new Date(x.st.savedAt).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''}</span>`; })() : '<span class="dim">빈 슬롯</span>';
  const slotLine = x => { try { return slotLine0(x); } catch (e) { return '<span class="red">손상된 저장 · 불러올 수 없음</span>'; } };
  function renderMenuScreen() {
    const S = app.screen, back = app.back === 'main' && app.st && ['help', 'settings', 'credits'].includes(S) ? `<button data-act="setBack">◀ 게임으로</button>` : `<button data-act="goMenu">◀ 뒤로</button>`;
    let inner = '';
    if (S === 'title') {
      inner = `<div class="title-card"><div class="logo big">칼날다리 리그</div><div class="press">아무 키나 누르세요</div></div>
        <div class="foot"><span>v0.20</span><span>© 칼날다리 리그 팀</span></div>`;
    } else if (S === 'menu') {
      const last = latestSlot(), lx = last && { i: last, st: loadSlot(last) };
      const n = slotsInfo().filter(x => x.st).length;
      inner = `<div class="mm"><div class="logo">칼날다리 리그</div>
        <nav class="mm-list">
          ${lx ? `<button class="mm-i" data-act="continue">이어하기<small>${slotLine(lx)}</small></button>` : ''}
          <button class="mm-i" data-act="goScreen" data-id="newgame">새 게임</button>
          <button class="mm-i" data-act="goScreen" data-id="slots" ${n ? '' : 'disabled'}>불러오기${n ? `<small>${n}/3</small>` : ''}</button>
          <button class="mm-i" ${G.Online && G.Online.configured() ? 'data-act="goScreen" data-id="online"' : 'disabled'}>온라인 리그${G.Online && G.Online.configured() ? '' : '<small>준비 중</small>'}</button>
          <i class="mm-gap"></i>
          <button class="mm-i sm" data-act="goScreen" data-id="settings">설정</button>
          <button class="mm-i sm" data-act="goScreen" data-id="help">도움말</button>
          <button class="mm-i sm" data-act="goScreen" data-id="credits">만든 사람들</button>
        </nav></div><div class="foot"><span>v0.20</span><span>© 칼날다리 리그 팀</span></div>`;
    } else if (S === 'newgame') {
      const ng = app.ng = app.ng || { name: '', mark: '', color: PALETTE[0], shape: 'shield', diff: 'normal', slot: (slotsInfo().find(x => !x.st) || { i: 1 }).i, ok: false };
      const occupied = !!loadSlot(ng.slot);
      inner = `<div class="panel newgame"><h2>구단 만들기</h2>
        <div class="ng-grid"><div class="ng-prev"><img id="ngCrest" class="crest" src="${crestUrl(ngTeam())}" style="width:120px;height:120px"><b id="ngName" style="color:${ng.color}">${esc(ng.name || '우리동네 FC')}</b><div class="ng-sq" style="--c:${ng.color}">${['TANK', 'FIGHTER', 'MARKSMAN', 'MAGE', 'SUPPORT'].map(r => G.HEROES.find(h => h.role === r)).filter(Boolean).map(h => unitPic(h, 2)).join('')}</div><span class="dim" style="font-size:11px">시즌 1 · ${G.DIFFICULTY[ng.diff].label}</span></div>
        <div class="ng-form">
          <label>구단 이름</label><input id="teamName" data-ng="name" maxlength="16" placeholder="예: 우리동네 FC" value="${esc(ng.name)}">
          <label>문장 글자</label><input data-ng="mark" maxlength="1" style="width:60px" placeholder="${esc(ngTeam().name[0])}" value="${esc(ng.mark)}">
          <label>구단 색</label><div class="swatches">${PALETTE.map(c => `<button class="sw ${ng.color === c ? 'on' : ''}" data-act="ngSet" data-k="color" data-id="${c}" style="--c:${c}" aria-label="구단 색 ${PALETTE.indexOf(c) + 1}번${ng.color === c ? ' (선택됨)' : ''}"></button>`).join('')}</div>
          <label>문장 모양</label><div class="row">${[['shield', '방패'], ['round', '원형'], ['banner', '깃발']].map(([k, v]) => `<button class="${ng.shape === k ? 'primary' : ''}" data-act="ngSet" data-k="shape" data-id="${k}">${v}</button>`).join('')}</div>
          <label>난이도</label><div class="row">${Object.entries(G.DIFFICULTY).map(([k, v]) => `<button class="${ng.diff === k ? 'primary' : ''}" data-act="ngSet" data-k="diff" data-id="${k}">${v.label}</button>`).join('')}</div><p class="dim" style="font-size:12px;margin-top:4px">${{ easy: '다른 구단 선수 능력치 -5', normal: '기본', hard: '다른 구단 선수 능력치 +5' }[ng.diff || 'normal']}</p>
          <label>저장 슬롯</label><div class="row">${SLOTS.map(i => `<button class="${ng.slot === i ? 'primary' : ''}" data-act="ngSet" data-k="slot" data-id="${i}">슬롯 ${i}${loadSlot(i) ? ' (사용 중)' : ''}</button>`).join('')}</div>
          ${occupied ? `<label class="warn"><input type="checkbox" data-ng="ok" ${ng.ok ? 'checked' : ''}> 슬롯 ${ng.slot}의 기존 기록을 지우고 새로 시작합니다</label>` : ''}
        </div></div>
        <div class="row" style="margin-top:16px">${back}<span class="spacer"></span><button class="primary big" data-act="new" ${occupied && !ng.ok ? 'disabled' : ''}>리그 시작 ▶</button></div></div>`;
    } else if (S === 'slots') {
      inner = `<div class="panel"><h2>불러오기</h2><div class="slots">${slotsInfo().map(x => `<div class="slot-row"><span class="sn">슬롯 ${x.i}</span><span class="sl">${slotLine(x)}</span>
        ${x.st ? `${x.st.broken ? '' : `<button class="primary" data-act="loadSlot" data-id="${x.i}">불러오기</button>`}${app.delArm === x.i ? `<button class="danger" data-act="delSlot" data-id="${x.i}">정말 지우기</button>` : `<button data-act="delSlot" data-id="${x.i}">지우기</button>`}` : ''}</div>`).join('')}</div>
        <p class="dim" style="margin-top:10px">혼자 하기 기록은 이 브라우저에 자동 저장됩니다.</p><div class="row" style="margin-top:12px">${back}</div></div>`;
    } else if (S === 'settings') {
      const T = G.SETTINGS, tg = (k, l, d) => `<label class="tg"><input type="checkbox" data-set="${k}" ${T[k] ? 'checked' : ''}><span><b>${l}</b><span class="dim">${d}</span></span></label>`;
      inner = `<div class="panel"><h2>설정</h2>
        <label>경기 기본 배속</label><div class="row" style="margin-bottom:14px">${[1, 2, 4, 8].map(v => `<button class="${T.speed === v ? 'primary' : ''}" data-act="setSpeed" data-id="${v}">${v}배속</button>`).join('')}</div>
        ${tg('shake', '화면 흔들림', '처치·포탑 파괴 때 화면이 흔들립니다')}${tg('flash', '화면 번쩍임', '코어·포탑 파괴 때 화면이 밝게 번쩍입니다. 빛에 민감하면 끄세요')}
        ${tg('nums', '피해 숫자', '큰 피해가 들어가면 숫자가 뜹니다')}${tg('names', '선수 이름표', '전장 유닛 아래 선수 이름')}
        ${tg('sound', '효과음', '타격·처치·포탑 파괴·버튼 소리')}
        <label>음량 <span class="dim">${Math.round((T.vol ?? 0.6) * 100)}%</span></label><input type="range" min="0" max="100" value="${Math.round((T.vol ?? 0.6) * 100)}" data-vol="1" style="width:240px"><div class="row" style="margin-top:12px"><button data-act="setBack">◀ 돌아가기</button></div></div>`;
    } else if (S === 'help') {
      const H = [['한 시즌의 흐름', '한 해는 봄 시즌, 여름 시즌, 천하제일전(세계 대회) 순서입니다. 봄과 여름은 리그마다 6개 구단이 10주 동안 두 번씩 맞붙은 뒤 계단식 플레이오프를 3판 2선승으로 치릅니다(3위와 4위가 준플레이오프, 승자가 2위와 플레이오프, 마지막 승자가 1위와 결승). 정규 1위는 상금 600G를 받고 결승에 직행합니다. 플레이오프 순위대로 포인트가 쌓이고(여름이 더 큼), 1부 리그의 여름 우승팀과 포인트 1위가 천하제일전에 나가며 다음 두 팀은 대표 선발전으로 마지막 자리를 다툽니다. 천하제일전은 다른 지역 강팀 5팀과 함께 8팀이 조별 리그를 치르고, 4강은 3판 2선승, 결승은 5판 3선승입니다. 이적 기간은 봄·여름 개막 주와 비시즌뿐입니다.'],
        ['리그와 승강', '1부·2부·3부 리그가 있고 리그마다 6개 구단입니다. 새 구단은 3부에서 시작합니다(온라인 리그도 친구들이 모두 3부에서 출발). 한 해가 끝나면 연간 포인트(같으면 여름 정규 순위)로 순위를 매겨, 아래 리그 1위는 바로 승격하고 위 리그 6위는 바로 강등됩니다. 아래 리그 2위와 위 리그 5위는 대표 선발전 주에 승강전(3판 2선승)을 치릅니다. 윗리그일수록 상대 선수가 강하고, 스폰서·상금·경기 수당도 큽니다(1부 기준 2부 75%, 3부 55%). 천하제일전은 1부 리그 구단만 나갑니다. 리그 탭에서 다른 리그 순위도 볼 수 있습니다.'],
        ['밴픽', '각 팀이 2명씩 밴하고 5명씩 고릅니다. 영웅끼리는 상성과 조합이 있지만 어디에도 표로 나오지 않습니다. 경기를 보고, 리그 탭과 영웅 도감의 승률을 보고 알아내세요. 선수마다 영웅 숙련이 달라서, 잘 다루는 영웅을 고르는 것도 중요합니다.'],
        ['조작 키', 'Tab·Shift+Tab으로 버튼과 칸을 옮겨 다니고 Enter나 Space로 누릅니다(밴픽 영웅 칸, 선수 이름 포함). 운영 화면에서 Esc는 메뉴, 경기 중 Esc는 일시정지, 밴픽 중 Esc를 두 번 누르면 밴픽 취소입니다. 메인 메뉴는 위아래 방향키로 고릅니다. 돈이 드는 결정(스폰서, 시설, 영입, 이적, 재계약)과 방출은 같은 버튼을 한 번 더 눌러야 확정됩니다.'],
        ['경기', '외길 다리 위에서 5대5로 싸우고, 상대 코어를 먼저 부수면 이깁니다. 바깥 포탑부터 차례로 부숴야 합니다. 경기 중에는 감독 지시(균형·돌격·포킹·운영)만 바꿀 수 있습니다.'],
        ['선수와 훈련', '피지컬·판단력·팀워크·영웅 숙련이 성능을 정합니다. 어린 선수일수록 잘 크고, 27세부터 조금씩 떨어집니다. 컨디션이 낮으면 휴식시키세요. 특성은 로스터 탭 아래 사전에서 볼 수 있습니다.'],
        ['영입과 이적', '이적시장 탭에서 자유계약 선수는 이적료(주급 4주치)만 내면 데려옵니다. 다른 구단 선수도 살 수 있지만 더 비싸고, 이적료는 그 구단이 가져갑니다. 간판 선수, 원클럽맨 특성 선수, 5명뿐인 팀의 선수는 팔지 않습니다. 오래 팔리지 않은 자유계약 선수는 주마다 몸값(주급·이적료)을 조금씩 낮추고(최대 45%), 두 해 가까이 아무도 부르지 않으면 은퇴할 수 있습니다. 선수 이름을 누르면 상세 정보가 열립니다.'],
        ['돈', '시즌마다 스폰서 제안 세 개 중 하나를 고릅니다. 안정형은 매주 많이, 성과형은 이길 때마다, 우승 도전형은 여름 시즌이나 천하제일전에서 우승하면 크게 줍니다(봄 우승은 해당 없음). 경기 수당은 1부 기준 세트마다 승리 240G, 패배 80G입니다. 선수 주급은 계약(영입·재계약) 때 그 시점 실력으로 정해지고 종합이 높을수록 가파르게 비쌉니다. 빚이 2,000G를 넘으면 영입할 수 없고, 3,000G를 넘으면 구단주가 연봉이 가장 높은 선수를 정리합니다. 상금은 1부 기준 봄·여름 우승 1,500G, 준우승 600G, 정규 1위 600G(아래 리그는 줄어듦), 천하제일전 우승 3,000G, 준우승 1,200G입니다. 주급과 시설 유지비는 매주 나갑니다. 계약이 남은 선수를 방출하면 위약금을 냅니다.']];
      inner = `<div class="panel help-pg"><h2>도움말</h2>${H.map(([h, t]) => `<h3>${h}</h3><p>${t}</p>`).join('')}<div class="row" style="margin-top:12px">${back}</div></div>`;
    } else if (S === 'credits') {
      inner = `<div class="panel credits"><div class="logo">칼날다리 리그</div>
        <h3>기획·감독</h3><p>칼날다리 리그 팀</p><h3>개발 지원</h3><p>Claude (Anthropic)</p>
        <h3>캐릭터 그림</h3><p>Nano Banana로 생성한 원본을 도트로 다듬음</p>
        <h3>글꼴</h3><p>Galmuri (quiple, SIL Open Font License 1.1)</p>
        <h3>효과음</h3><p>코드로 직접 합성 (WebAudio)</p><h3>온라인</h3><p>Firebase (Google)</p><div class="row" style="margin-top:12px">${back}</div></div>`;
    } else if (S === 'online') {
      inner = `<div class="panel"><h2>친구와 온라인 리그</h2><label>구단 이름</label><input id="teamName" maxlength="16" placeholder="예: 우리동네 FC" value="">${onlineStartHtml().replace(/^<div class="panel"><h3>친구와 온라인 리그/, '<div><h3 class="dim" style="font-size:13px">')}<div class="row" style="margin-top:12px">${back}</div></div>`;
    }
    $app.innerHTML = `<div class="title-bg"><div class="sky" style="background-image:url(${titleSky()})"></div><canvas id="demo" width="${G.MAP.W}" height="${G.MAP.H + 40}"></canvas></div><div class="start ${S}">${inner}</div>`;
    if (S === 'menu') document.querySelector('.mm-i:not(:disabled)')?.focus({ preventScroll: true });
    startDemo();
  }
  function ngTeam() { const ng = app.ng || {}; return { name: (ng.name || '우리동네 FC').trim() || '우리동네 FC', color: ng.color || PALETTE[0], mark: ng.mark, shape: ng.shape }; }
  function renderStart() { app.screen = 'menu'; render(); }
  // 타이틀 하늘: 밤하늘, 달, 먼 산과 성채 (320x200 도트, 한 번만 굽기)
  let skyUrl = null;
  function titleSky() {
    if (skyUrl) return skyUrl;
    const W = 320, H = 132, HOR = 128, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
    const r = G.makeRng(20261211), px = (X, Y, w, h, col) => { x.fillStyle = col; x.fillRect(X, Y, w, h); };
    const bands = ['#09070e', '#0e0a15', '#140e1c', '#1b1223', '#251629', '#33192b', '#46202d'];
    const bayer = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
    for (let y = 0; y < HOR; y++) {
      const t = Math.pow(y / HOR, 1.6) * (bands.length - 1), i = Math.floor(t), f = t - i;
      for (let X = 0; X < W; X++) px(X, y, 1, 1, bands[Math.min(bands.length - 1, i + (f * 16 > bayer[y % 4][X % 4] ? 1 : 0))]);
    }
    for (let i = 0; i < 90; i++) { const X = Math.floor(r() * W), Y = Math.floor(r() * HOR * 0.7), b = r(); px(X, Y, 1, 1, b > 0.85 ? '#efe6d6' : b > 0.5 ? '#9a8f9e' : '#4a4152');
      if (b > 0.96) { px(X - 1, Y, 3, 1, '#9a8f9e'); px(X, Y - 1, 1, 3, '#9a8f9e'); px(X, Y, 1, 1, '#ffffff'); } }
    const mx = 262, my = 60, mr = 12;
    for (let y = -mr - 6; y <= mr + 6; y++) for (let X = -mr - 6; X <= mr + 6; X++) { const d = Math.hypot(X, y);
      if (d <= mr) px(mx + X, my + y, 1, 1, Math.hypot(X + 4, y - 3) < 4 || Math.hypot(X - 5, y + 4) < 2.5 || Math.hypot(X - 3, y - 6) < 2 ? '#cfc2aa' : X + y > 10 ? '#dcd0b8' : '#efe6d6');
      else if (d <= mr + 6 && (X + y) % 2 === 0 && d <= mr + 3 + r() * 3) px(mx + X, my + y, 1, 1, '#2a1f33'); }
    const ridge = (base, amp, step, col, seed) => { const q = G.makeRng(seed); let h = base;
      for (let X = 0; X < W; X++) { if (X % step === 0) h = Math.max(base - amp, Math.min(base, h + Math.floor(q() * 5) - 2)); px(X, h, 1, HOR - h + 1, col); } };
    ridge(HOR - 14, 18, 3, '#2a1a2b', 5); ridge(HOR - 6, 10, 2, '#1c1320', 9);
    // 성채 실루엣과 불 켜진 창
    for (const [X, w, h] of [[38, 10, 26], [50, 6, 18], [58, 12, 34], [72, 6, 16], [196, 8, 22], [206, 14, 30], [222, 6, 14]]) {
      px(X, HOR - h, w, h, '#140e18'); for (let k = 0; k < w; k += 3) px(X + k, HOR - h - 2, 2, 2, '#140e18');
      for (let k = 0; k < Math.floor(h / 8); k++) if (r() < 0.6) px(X + 2 + Math.floor(r() * (w - 4)), HOR - h + 4 + k * 7, 1, 2, r() < 0.5 ? '#ff7a2a' : '#ffb347');
    }
    px(63, HOR - 44, 1, 10, '#140e18'); px(64, HOR - 44, 5, 3, '#b84a12'); px(212, HOR - 40, 1, 10, '#140e18'); px(213, HOR - 40, 5, 3, '#3f5f9f');
    px(0, HOR, W, H - HOR, '#0c0a10');
    return (skyUrl = c.toDataURL());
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
      if (!MENU_SCREENS.has(app.screen)) { D.running = false; return; }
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
    const tabs = app.online ? { home: '홈', prep: '경기 준비', roster: '로스터', training: '훈련', market: '이적시장', club: '구단', league: '리그', heroes: '영웅 도감' }
      : { home: '홈', roster: '로스터', training: '훈련', market: '이적시장', club: '구단', league: '리그', heroes: '영웅 도감' };
    return `<div class="top">
      <span class="brand">칼날다리 리그</span>
      <span class="stat">${crest(t, 24, true)}<b style="color:${t.color}">${esc(t.name)}</b></span>
      <span class="stat">${icon('cal')}시즌 <b>${st.season}</b> · ${human() ? G.DIV_NAMES[G.myDiv(st)] + ' · ' : ''}${st.seasonOver ? '<b>비시즌</b>' : st.splitOver ? `<b>${phaseLabel(st)} 종료</b>` : (G.phaseOf(st) === 'qual' ? '' : `${phaseLabel(st)} `) + (G.isPlayoffWeek(st) || !G.isSplit(st) ? `<b class="gold">${weekLabel(st)}</b>` : `<b>${st.week + 1}</b>/${st.regLen || st.schedule.length}주`)}</span>
      ${G.isSplit(st) && !st.splitOver ? `<span class="stat">${icon('cup')}<b>${t.w}승 ${t.l}패</b></span>` : G.phaseOf(st) === 'worlds' && !st.seasonOver && (st.world.entrants || []).includes(t.id) ? `<span class="stat">${icon('cup')}<b>${worldStatus(st, t)}</b></span>` : ''}
      <span class="stat">${icon('coin')}<b class="gold">${t.budget.toLocaleString()}G</b></span>${t.sponsor ? `<span class="stat dim" title="스폰서">${esc(t.sponsor.name)}</span>` : ''}
      ${app.online ? `<span class="stat">온라인 리그 <b>${esc(app.online.id)}</b></span>` : ''}
      <span class="spacer"></span>
      <div class="nav">${Object.entries(tabs).map(([k, v]) => `<button data-tab="${k}" class="${app.tab === k ? 'on' : ''}">${v}</button>`).join('')}<button data-act="sysMenu" class="sysbtn" title="메뉴 (Esc)">≡ 메뉴</button></div>
    </div>`;
  }

  function renderMain() {
    if (app.online && !human()) { $app.innerHTML = `<div class="wrap"><div class="panel"><h2>구단 배정 중</h2><p class="dim">리그 ${esc(app.online.id)}에서 맡을 구단을 정하고 있습니다. 오래 걸리면 새로고침하세요.</p><button data-act="toMainMenu">메인 메뉴로</button></div></div>`; return; }
    const body = { home: tabHome, prep: tabPrep, roster: tabRoster, training: tabTraining, market: tabMarket, club: tabClub, league: tabLeague, heroes: tabHeroes }[app.tab]();
    const sys = app.overlay === 'sys' ? `<div class="sys-ov"><div class="panel menu"><h2>메뉴</h2><div class="menu-list">
      <button class="primary mi" data-act="sysMenu"><b>계속하기</b></button>
      <button class="mi" data-act="goScreen" data-id="settings"><b>설정</b></button>
      <button class="mi" data-act="goScreen" data-id="help"><b>도움말</b></button>
      <button class="mi" data-act="toMainMenu"><b>${app.online ? '메인 메뉴로' : '저장하고 메인 메뉴로'}</b><span class="dim">${app.online ? '리그는 서버에서 계속됩니다. 탈퇴는 홈 화면에서' : `슬롯 ${app.slot}에 자동 저장됨`}</span></button></div></div></div>` : '';
    const pov = app.overlay && app.overlay.startsWith('player:') && app.st.players[app.overlay.slice(7)] ? playerCard(app.st.players[app.overlay.slice(7)]) : '';
    const cel = celebration();
    $app.innerHTML = topBar() + `<div class="wrap">${body}</div>` + sys + pov + cel;
  }

  // 시즌 종료 연출: 우승·준우승이면 한 번만 전체 화면으로
  const TROPHY = (() => { const rows = ['..XXXXXXXX..', 'XXYYYYYYYYXX', 'X.YYWYYYYY.X', 'X.YYWYYYYY.X', '.XYYYYYYYYX.', '..XYYYYYYX..', '...XYYYYX...', '....XYYX....', '.....YY.....', '....XYYX....', '...XYYYYX...', '..XXXXXXXX..', '..XOOOOOOX..', '..XXXXXXXX..'];
    const C = { X: '#7a4a12', Y: '#f2c14e', W: '#fff3c4', O: '#ff7a2a' }; let r = '';
    rows.forEach((row, y) => [...row].forEach((c, x) => { if (C[c]) r += `<rect x="${x}" y="${y}" width="1" height="1" fill="${C[c]}"/>`; }));
    return `<svg class="trophy" viewBox="0 0 12 14" shape-rendering="crispEdges">${r}</svg>`; })();
  function celebration() {
    const st = app.st, t = human(); if (!(st.seasonOver || st.splitOver) || app.online) return '';
    const H = st.honors || [], hon = H.filter(h => h.season === st.season && (h.kind === 'worlds' || (h.div || 1) === G.myDiv(st))).pop(); if (!hon || (st.celebrated || 0) >= H.length || (hon.champ !== t.id && hon.runner !== t.id)) return '';
    const champ = hon.champ === t.id, m = hon.mvp && st.players[hon.mvp];
    if (!app.celebSfx) { app.celebSfx = true; G.SFX && G.SFX.play(champ ? 'win' : 'lose'); }
    const conf = champ ? Array.from({ length: 40 }, (_, i) => `<i style="left:${(i * 37) % 100}%;animation-delay:${(i * 0.13) % 2.4}s;background:${['#f2c14e', '#ff7a2a', '#efe6d6', t.color][i % 4]}"></i>`).join('') : '';
    return `<div class="celeb ${champ ? 'gold' : ''}"><div class="confetti">${conf}</div><div class="cel-in">
      ${champ ? TROPHY : crest(t, 96)}
      <span class="dim">시즌 ${st.season} ${kindName(hon)} ${champ ? '결승 승리' : '결승 패배'}</span>
      <h1 style="color:${t.color}">${esc(t.name)}</h1>
      <h2>${champ ? '우승' : '준우승'}</h2>
      <p>${(() => { const w = hon.kind === 'worlds', f = w ? 1 : G.divPay(t), prize = champ ? Math.round((w ? 3000 : 1500) * f) + ((w || hon.kind === 'summer') ? (G.sponsorOf(t).champ || 0) : 0) : Math.round((w ? 1200 : 600) * f); return `상금 <b class="gold">${prize.toLocaleString()}G</b>${champ ? (hon.kind !== 'worlds' ? ` · 포인트 +${G.SPLIT_POINTS[hon.kind][0]}` : '') : ` · 우승 ${esc(hon.champName)}`}`; })()}${m ? ` · 결승 MVP <b>${esc(m.name)}</b>` : ''}</p>
      <div class="faces">${G.starters(st, t).slice(0, 5).map(p => { const hid = G.topHeroes(p, 1)[0]?.[0]; return `<div class="cf">${hid ? unitPic(G.HERO_BY_ID[hid], 3) : ''}<b>${esc(p.name)}</b></div>`; }).join('')}</div>
      <button class="primary" data-act="closeCeleb">계속 ▶</button></div></div>`;
  }

  const weekLabel = (st, w = st.week) => {
    const ph = G.phaseOf(st);
    if (ph === 'qual') { const t = human(); return t && st.promo && st.promo.po.some(p => p.upper === t.id || p.lower === t.id) ? '승강전' : '대표 선발전'; }
    if (ph === 'worlds') return w < st.regLen ? `조별 리그 ${w + 1}일차` : (w === st.regLen ? '4강' : '결승');
    return st.regLen != null && w >= st.regLen ? (G.PO_NAMES[w - st.regLen] || '결승') : `${w + 1}주`;
  };
  const phaseLabel = st => G.PHASE_NAMES[G.phaseOf(st)];
  // 소식 앞 꼬리표: 비시즌 / 지난 단계 이름(본문에 이미 있으면 생략) / 개막 / 이번 단계 주차
  const newsLabel = n => { if (n.off) return '비시즌'; if (/개막/.test(n.text)) return '개막';
    if (n.p && n.p !== G.phaseOf(app.st)) return n.text.includes(G.PHASE_NAMES[n.p]) ? '' : G.PHASE_NAMES[n.p];
    const w = weekLabel(app.st, n.week); return n.text.startsWith(w) ? '' : w; };
  function expiringPanel() {
    const t = human(), ps = t.roster.map(id => app.st.players[id]).filter(p => (p.contract ?? 2) <= 1);
    if (!ps.length) return '<h3>계약</h3><p class="dim">이번 비시즌에 계약이 끝나는 선수가 없습니다.</p>';
    return `<h3>계약 만료 예정</h3><p class="dim">재계약 안 하면 다음 시즌 FA · 29세부터 은퇴 가능</p>
      <div class="expiring">${ps.map(p => `<div class="exp-row">${avatar(p)}<b>${esc(p.name)}</b>${roleBadge(p.role)}<span class="dim">${p.age}세</span>${ovr(G.overall(p))}<span class="gold">주급 ${p.salary}</span><span class="spacer"></span>${human().budget >= G.resignFee(p) ? `<button class="primary" data-act="resign" data-id="${p.id}">재계약 2시즌 (${G.resignFee(p)}G · 새 주급 ${G.salaryOf(p)})</button>` : `<button disabled title="예산 부족">재계약 ${G.resignFee(p)}G · 예산 부족</button>`}</div>`).join('')}</div>`;
  }
  // 주간 결산: 경기 전후 스냅샷 비교 (돈, 성장, 컨디션, 순위)
  function snapWeek() {
    const st = app.st, t = human();
    return { week: st.week, label: G.phaseOf(st) === 'qual' ? weekLabel(st) : `${phaseLabel(st)} ${weekLabel(st)}`, budget: t.budget, rank: G.isSplit(st) && st.teams.some(x => x.w + x.l > 0) ? G.standings(st).indexOf(t) + 1 : 0, ps: Object.fromEntries(t.roster.map(id => { const p = st.players[id]; return [id, { o: G.overall(p), c: Math.round(p.condition), s: p.mech + p.sense + p.team, m: { ...p.mastery } }]; })) };
  }
  function makeReport(before, rec) {
    const st = app.st, t = human(), after = snapWeek();
    const grow = t.roster.filter(id => before.ps[id] && G.overall(st.players[id]) > before.ps[id].o).map(id => ({ p: st.players[id], from: before.ps[id].o }));
    const tired = t.roster.slice(0, 5).map(id => st.players[id]).filter(p => p.condition < 45);
    const mast = []; for (const id of t.roster) { const b = before.ps[id]; if (!b || !b.m) continue; const p = st.players[id]; for (const [h, v] of Object.entries(p.mastery)) { const v0 = b.m[h] ?? 25; if (Math.floor(v) > Math.floor(v0)) mast.push({ p, h, from: Math.floor(v0), to: Math.floor(v) }); } }
    mast.sort((a, b) => (b.to - b.from) - (a.to - a.from));
    const statGain = +t.roster.reduce((a, id) => { const b = before.ps[id], p = st.players[id]; return a + (b && b.s != null ? p.mech + p.sense + p.team - b.s : 0); }, 0).toFixed(1);
    app.report = { week: before.week, label: before.label, statGain, rec, money: after.budget - before.budget, rank: [before.rank, after.rank], grow, tired, mast: mast.slice(0, 6) };
  }
  function weekReport() {
    const R = app.report; if (!R) return '';
    const st = app.st, t = human(), won = R.rec && R.rec.winner === t.id;
    return `<div class="panel wrep"><div class="wr-h"><h2>${R.label || weekLabel(st, R.week)} 결산</h2><button data-act="closeReport">확인</button></div><div class="wr-grid">
      <div><span class="dim">경기</span><b class="${R.rec ? (won ? 'gold' : 'red') : 'dim'}">${R.rec ? (won ? '승리' : '패배') + `${R.rec.series ? ` <span style="font-size:13px">세트 ${R.rec.a === t.id ? R.rec.series[0] + ' : ' + R.rec.series[1] : R.rec.series[1] + ' : ' + R.rec.series[0]}</span>` : ''} <span class="dim" style="font-size:12px">${R.rec.series ? '마지막 세트 ' : ''}킬 ${R.rec.a === t.id ? R.rec.score[0] + ' : ' + R.rec.score[1] : R.rec.score[1] + ' : ' + R.rec.score[0]}</span>` : '없음'}</b></div>
      ${R.rank[1] ? `<div><span class="dim">순위</span><b>${R.rank[1]}위</b>${R.rank[0] && R.rank[0] !== R.rank[1] ? `<span class="${R.rank[1] < R.rank[0] ? 'green' : 'red'}">${R.rank[1] < R.rank[0] ? '▲' : '▼'}${Math.abs(R.rank[1] - R.rank[0])}</span>` : ''}</div>` : ''}
      <div><span class="dim">예산</span><b class="${R.money >= 0 ? 'green' : 'red'}">${R.money >= 0 ? '+' : ''}${R.money.toLocaleString()}G</b></div>
      <div class="wr-wide"><span class="dim">능력치</span>${R.grow.length ? R.grow.map(g => `<span>${esc(g.p.name)} 종합 <b class="green">${g.from}→${G.overall(g.p)}</b></span>`).join(' · ') : (R.statGain > 0 ? `<span class="dim">종합이 오른 선수 없음 · 훈련으로 능력치 합 <b class="green">+${R.statGain}</b> 쌓임 (종합 1 = 능력치 합 3)</span>` : (R.mast || []).length ? '<span class="dim">이번 주는 영웅 숙련만 올랐습니다</span>' : '<span class="red">이번 주 능력치가 오른 선수 없음 (훈련 탭에서 계획 확인)</span>')}</div>
      ${(R.mast || []).length ? `<div class="wr-wide"><span class="dim">영웅 숙련</span>${R.mast.map(x => `<span>${esc(x.p.name)} ${G.HERO_BY_ID[x.h] ? G.HERO_BY_ID[x.h].name : ''} <b class="green">${x.from}→${x.to}</b></span>`).join(' · ')}</div>` : ''}
      ${R.tired.length ? `<div class="wr-wide"><span class="dim">지친 주전</span><span class="red">${R.tired.map(p => `${esc(p.name)} ${Math.round(p.condition)}`).join(' · ')}</span> <button data-tab="training">훈련 탭</button></div>` : ''}
    </div></div>`;
  }
  // 우리 구단의 한 해 성적(스플릿·천하제일전 기록에서)
  function ourPlace(h, t) {
    if (h.kind === 'worlds') return h.champ === t.id ? '우승' : h.runner === t.id ? '준우승' : (h.semis || []).includes(t.id) ? '4강' : (h.entrants || []).includes(t.id) ? '조별 리그 탈락' : '진출 실패';
    const reg = h.table ? `정규 ${h.table.indexOf(t.id) + 1}위` : '';
    const po = h.champ === t.id ? '우승' : h.runner === t.id ? '준우승' : h.third === t.id ? '플레이오프 3위' : h.fourth === t.id ? '준플레이오프 탈락' : '';
    return [reg, po].filter(Boolean).join(' · ');
  }
  function ourYear(st, t, season = st.season, pts = true) {
    const all = (st.honors || []).filter(h => h.season === season), inDiv1 = all.some(h => h.kind !== 'worlds' && (h.div || 1) === 1 && (h.table || []).includes(t.id));
    const hs = all.filter(h => h.kind === 'worlds' ? inDiv1 : (h.table || []).includes(t.id));
    if (!hs.length) return '';
    const P = season === st.season && st.promo, pr = P ? promoOf(st, t) : '';
    return `<div class="our-yr">${hs.map(h => `<div><span class="dim">${kindName(h)}</span><b>${ourPlace(h, t)}</b></div>`).join('')}${pts ? `<div><span class="dim">${G.divOf(t) === 1 ? '천하제일전 포인트' : '연간 포인트'}</span><b class="gold">${(st.points || {})[t.id] || 0}</b></div>` : ''}${pr ? `<div><span class="dim">승강</span><b class="${/승격|잔류/.test(pr) ? 'green' : /강등/.test(pr) ? 'red' : ''}">${pr}</b></div>` : ''}</div>`;
  }
  // 첫 주 안내: 처음 하는 감독이 순서대로 따라 할 세 가지 + 밴픽 요령. 닫거나 3주차가 되면 사라짐
  function guidePanel() {
    const st = app.st, t = human(), g = st.guide;
    if (!g || !g.on || app.online || st.season > 1 || st.week >= 3 || G.phaseOf(st) !== 'spring') return '';
    const played = st.results.some(r => r.a === t.id || r.b === t.id);
    if (played && t.sponsor && g.train) return ''; // 세 단계를 다 했으면 숨김
    const step = (done, title, body, btn) => `<li class="${done ? 'done' : ''}"><b>${done ? '✓' : '○'} ${title}</b><span>${body}</span>${btn && !done ? btn : ''}</li>`;
    return `<div class="panel guide"><div class="wr-h"><h2>감독 첫 주 안내</h2><button data-act="closeGuide">안내 닫기</button></div><ol>
      ${step(!!t.sponsor, '스폰서 고르기', '아래 세 제안 중 하나. 안정형은 매주 많이, 성과형은 이길 때마다, 우승 도전형은 큰 우승 보너스.', '')}
      ${step(!!g.train, '훈련 확인', "기본은 '코치 맡김'(가장 낮은 능력치를 훈련, 지치면 휴식). 특정 선수만 바꾸고 싶을 때 손대면 됩니다.", '<button data-tab="training">훈련 탭 ▸</button>')}
      ${step(played, '첫 경기: 밴픽 → 배정 → 관전', '양 팀이 번갈아 2개씩 밴하고 5명씩 픽합니다. 영웅 칸 숫자는 지금 고르면 그 영웅을 맡을 우리 선수의 숙련이고, 25는 거의 안 해 본 영웅입니다. 선수 포지션은 익숙한 영웅 쪽일 뿐 출전 제약이 아닙니다. 픽이 끝나면 누가 어떤 영웅을 맡을지와 전술을 정하고, 경기는 자동으로 진행되며 관전합니다.', '')}
    </ol><p class="dim">이기는 요령: 우리 선수들이 숙련 높은 영웅을 나눠 맡게 픽하고(한 선수의 주력만 연달아 고르면 마지막 선수가 낯선 영웅을 맡게 됨), 상대 주력(◆)은 밴하거나 먼저 가져오세요. 코어를 먼저 부순 팀이 이깁니다. 킬이 많아도 포탑과 코어를 못 지키면 집니다.</p></div>`;
  }
  // 이번 주 할 일: 경기 전에 손볼 곳을 한 줄로
  function todoStrip() {
    const st = app.st, t = human(); if (st.seasonOver) return '';
    const items = [];
    if (!t.sponsor && t.offers) items.push(['warn', '스폰서 미선택', null]);
    if (t.goal && t.goal.season === st.season) items.push(['', `구단주 목표: ${G.GOALS[t.goal.kind].text}`, null]);
    const tired = t.roster.slice(0, 5).filter(id => st.players[id].condition < 45).length;
    if (tired) items.push(['warn', `지친 주전 ${tired}명`, 'roster']);
    const idle = t.roster.filter(id => (t.train[id] || {}).focus === 'rest' && st.players[id].condition >= 70).length;
    if (idle) items.push(['warn', `컨디션이 충분한데 휴식 중 ${idle}명`, 'training']);
    if (G.marketOpen(st)) items.push(['ok', `이적 기간 (${phaseLabel(st)} 개막 주)`, 'market']);
    else items.push(['', G.phaseOf(st) === 'spring' ? '다음 이적 기간: 여름 시즌 개막' : '다음 이적 기간: 비시즌', null]);
    const fresh = t.roster.slice(5).map(id => st.players[id]).filter(p => G.overall(p) > Math.min(...t.roster.slice(0, 5).map(id => G.overall(st.players[id]))) + 3);
    if (fresh.length) items.push(['warn', `주전보다 강한 후보: ${fresh.map(p => esc(p.name)).join(', ')}`, 'roster']);
    if (t.roster.length < 5) items.push(['warn', `선수 부족 ${t.roster.length}/5`, 'market']);
    return items.length ? `<div class="todo">${items.map(([k, txt, tab]) => tab ? `<button class="td ${k}" data-tab="${tab}">${txt} ▸</button>` : `<span class="td ${k}">${txt}</span>`).join('')}</div>` : '';
  }
  function sponsorCard() {
    const t = human(); if (t.sponsor || !t.offers) return '';
    return `<div class="panel sponsor"><h2>스폰서 계약 <span class="dim" style="font-size:12px">첫 경기 전까지 · 미선택 시 안정형</span></h2><div class="offers">${t.offers.map((o, i) => `
      <button class="offer" data-act="sponsor" data-id="${i}"><span class="dim">${o.kind}</span><b>${esc(o.name)}</b>
        <span>매주 <b class="gold">${o.weekly}G</b></span>${o.win ? `<span>승리마다 <b class="gold">+${o.win}G</b></span>` : '<span class="dim">승리 보너스 없음</span>'}${o.champ ? `<span>여름 시즌·천하제일전 우승 시 <b class="gold">+${o.champ.toLocaleString()}G</b></span>` : ''}</button>`).join('')}</div></div>`;
  }
  // 경기가 없는 주: 직행해서 기다리는지, 탈락했는지, 진출하지 못했는지 구분
  // 천하제일전 우리 상태: 조별 리그 중이면 승패, 이후엔 진출·탈락
  function worldStatus(st, t) {
    const R = st.regLen, w = st.week;
    if (w < R) return `${t.w}승 ${t.l}패`;
    const inRound = k => (st.schedule[k] || []).some(m => m.includes(t.id));
    if (w === R) return inRound(R) ? '4강 진출' : '조별 리그 탈락';
    if (inRound(R + 1)) return '결승 진출';
    return inRound(R) ? '4강 탈락' : '조별 리그 탈락';
  }
  // 천하제일전 지난 경기 결과(관전용)
  function worldDay(st) {
    if (!st.week) return '';
    const ph = G.phaseOf(st), last = {}; for (const r of st.results || []) if (r.season === st.season && r.phase === ph && r.week === st.week - 1) last[r.a + '|' + r.b] = r; // 시리즈는 마지막 세트만
    const rs = Object.values(last);
    if (!rs.length) return '';
    return `<p class="dim" style="margin-top:8px">${weekLabel(st, st.week - 1)} 결과</p><div class="wday">${rs.map(r => { const a = G.team(st, r.a), b = G.team(st, r.b), sc = r.series ? r.series : r.winner === r.a ? [1, 0] : [0, 1]; return `<div><b style="color:${a.color}" class="${r.winner === r.a ? '' : 'dim'}">${esc(a.name)}</b> ${sc[0]} : ${sc[1]} <b style="color:${b.color}" class="${r.winner === r.b ? '' : 'dim'}">${esc(b.name)}</b></div>`; }).join('')}</div>`;
  }
  function byeText(st, t) {
    const ph = G.phaseOf(st);
    if (ph === 'worlds') return (st.world.entrants || []).includes(t.id) ? `<p>우리 구단 천하제일전 성적: <b>${worldStatus(st, t)}</b>. 남은 ${weekLabel(st)} 경기를 지켜봅니다.</p>${worldDay(st)}` : `<p>이번 천하제일전에는 나가지 못했습니다. 다른 지역 강팀들의 경기를 지켜봅니다.</p>${worldDay(st)}`;
    if (ph === 'qual') { const P = st.promo || { up: [], down: [] }, d = G.divOf(t);
      return (st.worldSeeds || []).includes(t.id) ? '<p class="gold">천하제일전 진출 확정. 선발전 결과를 기다립니다.</p>'
        : P.up.includes(t.id) ? `<p class="gold">${G.DIV_NAMES[d - 1]} 승격 확정. 다음 시즌은 윗리그에서 뜁니다.</p>`
        : P.down.includes(t.id) ? `<p class="red">${G.DIV_NAMES[d + 1]} 강등이 정해졌습니다.</p>`
        : d === 1 ? '<p>천하제일전 진출권을 얻지 못했습니다. 1부 잔류는 확정입니다.</p>' : `<p>올해는 승격하지 못했습니다. 다음 시즌도 ${G.DIV_NAMES[d]}에서 뜁니다.</p>`; }
    const seeds = divSeeds(st);
    if (G.isPlayoffWeek(st) && seeds) {
      const i = seeds.indexOf(t.id), k = st.week - st.regLen;
      if (i === 0 && k < 2) return `<p class="gold">정규 1위로 결승 직행. ${k === 0 ? '준플레이오프와 플레이오프' : '플레이오프'} 승자를 기다립니다.</p><p class="dim">쉬는 동안 훈련 계획을 손보거나 상대가 될 팀의 경기를 확인하세요.</p>${worldDay(st)}`;
      if (i === 1 && k < 1) return '<p class="gold">정규 2위로 플레이오프 직행. 준플레이오프 승자를 기다립니다.</p>' + worldDay(st);
      return `<p>${i >= 0 ? '플레이오프에서 탈락했습니다.' : '플레이오프에 오르지 못했습니다.'} '다음 주로'를 누르면 남은 경기 결과가 소식과 순위에 나옵니다.</p>`;
    }
    return '<p>이번 주는 경기가 없습니다.</p>';
  }
  function seasonAwards() {
    const st = app.st, ps = Object.values(st.players).filter(p => p.teamId && !p.foreign && p.season && p.season.games > 0);
    if (!ps.length) return '';
    const top = (f, min = 0) => ps.filter(p => p.season.games >= min).sort((a, b) => f(b) - f(a))[0];
    const hs = G.heroStats(st, st.season), hero = G.HEROES.slice().sort((a, b) => (hs[b.id].picks + hs[b.id].bans) - (hs[a.id].picks + hs[a.id].bans))[0];
    const A = G.seasonAwards(st), P = r => r && st.players[r.id]; // 기록실에 남는 시상과 같은 계산
    const aw = [['올해의 선수', P(A.mvp), p => `MVP ${p.season.mvp}회`], ['신인왕', P(A.rookie), p => `${p.age}세 · MVP ${p.season.mvp}회`], ['최다 처치', P(A.kills), p => `${p.season.k}처치`], ['도움왕', top(p => p.season.a), p => `${p.season.a}도움`],
      ['KDA 1위', top(p => (p.season.k + p.season.a) / Math.max(1, p.season.d), 5), p => ((p.season.k + p.season.a) / Math.max(1, p.season.d)).toFixed(2)]];
    return `<h3>시즌 시상</h3><div class="awards">${aw.filter(a => a[1]).map(([l, p, v]) => { const t = G.team(st, p.teamId), hid = G.topHeroes(p, 1)[0]?.[0];
      return `<div class="award">${hid ? unitPic(G.HERO_BY_ID[hid], 2) : ''}<div><span class="dim">${l}</span><b>${esc(p.name)}</b><span style="color:${t.color};font-size:12px">${esc(t.name)}</span><span class="gold" style="font-size:12px">${v(p)}</span></div></div>`; }).join('')}
      ${hero ? `<div class="award">${unitPic(hero, 2)}<div><span class="dim">시즌의 영웅</span><b>${hero.name}</b><span class="dim" style="font-size:12px">픽 ${hs[hero.id].picks} · 밴 ${hs[hero.id].bans}</span></div></div>` : ''}</div>`;
  }
  // 연간 포인트(봄·여름 플레이오프 순위로 쌓임): 1부는 천하제일전 진출, 2·3부는 승격 경쟁. 승강 구역 표시
  const divSeeds = st => ((st.div || {})[G.myDiv(st)] || {}).seeds || st.seeds;
  const viewDiv = st => { const d = app.divView || G.myDiv(st); return d >= 1 && d <= G.DIVS ? d : G.myDiv(st); };
  // 우리 구단 승강 결과(승강 확정 뒤)
  function promoOf(st, t) {
    const P = st.promo; if (!P) return ''; const d = G.divOf(t);
    if (P.up.includes(t.id)) return `${G.DIV_NAMES[d - 1]} 승격`;
    if (P.down.includes(t.id)) return `${G.DIV_NAMES[d + 1]} 강등`;
    const po = P.po.find(p => p.upper === t.id || p.lower === t.id);
    if (po) return !po.winner ? '승강전' : po.winner === t.id ? (po.lower === t.id ? `승강전 승리 · ${G.DIV_NAMES[po.div]} 승격` : '승강전 승리 · 잔류') : (po.upper === t.id ? `승강전 패배 · ${G.DIV_NAMES[po.div + 1]} 강등` : '승강전 패배 · 잔류');
    return '잔류';
  }
  // 연간 순위 i(0부터)의 승강 구역
  const zoneOf = (d, i) => d > 1 && i === 0 ? ['up', '승격'] : d > 1 && i === 1 ? ['po', '승강전'] : d < G.DIVS && i === 4 ? ['po', '승강전'] : d < G.DIVS && i === 5 ? ['down', '강등'] : null;
  // 승강 결과판(승강 확정 뒤 ~ 다음 시즌 개막 전)
  function promoBoard(st) {
    const P = st.promo; if (!P) return ''; const me = human(), nm = id => { const t = G.team(st, id); return `${crest(t, 16, true)}<span style="color:${t.color}${t === me ? ';font-weight:700' : ''}">${esc(t.name)}</span>`; };
    return `<h3>승강</h3><div class="promo">${P.po.map((po, i) => `<div class="pr-row"><span class="dim">${G.DIV_NAMES[po.div]} ↔ ${G.DIV_NAMES[po.div + 1]}</span>
      <span>승격 ${nm(P.up[i])}</span><span>강등 ${nm(P.down[i])}</span>
      <span>승강전 ${nm(po.upper)} <span class="dim">vs</span> ${nm(po.lower)}${po.winner ? ` <span class="dim">→</span> <b>${esc(G.team(st, po.winner).name)}</b> ${po.winner === po.upper ? '잔류' : '승격'}` : ' <span class="dim">(대표 선발전 주에 3판 2선승)</span>'}</span></div>`).join('')}</div>`;
  }
  function divTabs(st, d) {
    return `<div class="div-tabs">${Array.from({ length: G.DIVS }, (_, k) => k + 1).map(k => `<button class="${k === d ? 'on' : ''}" data-act="divView" data-d="${k}">${G.DIV_NAMES[k]}${k === G.myDiv(st) ? ' ·우리' : ''}</button>`).join('')}</div>`;
  }
  function pointsPanel(d) {
    const st = app.st, me = human(), pts = st.points || {};
    if (G.phaseOf(st) === 'spring' && !st.splitOver && !Object.keys(pts).length) return '';
    d = d || viewDiv(st);
    const rows = G.annualRank(st, d).map(id => G.team(st, id)), seeds = st.worldSeeds || [], P = st.promo;
    const note = d === 1 ? '여름 우승팀이 1번 시드, 남은 팀 중 포인트 1위가 2번 시드, 다음 두 팀은 대표 선발전으로 3번 시드를 다툽니다. 5위는 2부 2위와 승강전, 6위는 2부로 내려갑니다.'
      : `1위는 ${G.DIV_NAMES[d - 1]}로 바로 올라가고, 2위는 ${G.DIV_NAMES[d - 1]} 5위와 승강전(3판 2선승)을 치릅니다.${d < G.DIVS ? ` 5위는 ${G.DIV_NAMES[d + 1]} 2위와 승강전, 6위는 ${G.DIV_NAMES[d + 1]}로 내려갑니다.` : ''}`;
    return `<div class="panel"><h2>${d === 1 ? '천하제일전 진출 · 잔류 경쟁' : `${G.DIV_NAMES[d]} 승격 경쟁`}</h2><p class="dim">한 해 포인트(봄 우승 60 · 40 · 30 · 20 / 여름 우승 100 · 70 · 50 · 30)로 순위를 매기고, 같으면 여름 정규 순위로 가립니다. ${note}</p>
      <div class="pts">${rows.map((t, i) => { const z = zoneOf(d, i), pr = P ? promoOf(st, t) : '';
        return `<div class="pt ${t === me ? 'me' : ''} ${z ? 'z-' + z[0] : ''}"><span class="dim pt-n">${i + 1}</span>${crest(t, 18, true)}<span style="color:${t.color}">${esc(t.name)}</span><b>${pts[t.id] || 0}</b>${d === 1 && seeds.includes(t.id) ? `<span class="gold">${seeds.indexOf(t.id) + 1}번 시드</span>` : ''}${pr && pr !== '잔류' ? `<span class="zt">${pr}</span>` : z ? `<span class="zt">${z[1]} 구역</span>` : ''}</div>`; }).join('')}</div></div>`;
  }
  const KIND_LABEL = { spring: '봄 시즌', summer: '여름 시즌', worlds: '천하제일전' };
  const kindName = h => `${h.kind !== 'worlds' ? G.DIV_NAMES[h.div || 1] + ' ' : ''}${KIND_LABEL[h.kind] || ''}`;
  function honorsPanel() {
    const me = human(), H = (app.st.honors || []).filter(h => h.kind === 'worlds' || (h.div || 1) === 1 || (me && (h.champ === me.id || h.runner === me.id))); if (!H.length) return '';
    return `<div class="panel"><h2>역대 우승</h2><p class="dim">천하제일전과 1부 리그, 그리고 우리 구단이 결승에 오른 아래 리그 기록입니다.</p><div class="honors">${H.slice().reverse().map(h => { const c = G.team(app.st, h.champ), m = h.mvp && app.st.players[h.mvp];
      return `<div class="honor"><img src="${iconUrl('cup')}" alt="" class="cup"><div><span class="dim">시즌 ${h.season} ${kindName(h)}</span><div>${c ? crest(c, 20, true) : ''}<b style="color:${c ? c.color : 'inherit'}">${esc(h.champName)}</b>${h.champRegion ? ` <span class="dim">${h.champRegion}</span>` : ''}</div>
        <span class="dim" style="font-size:12px">준우승 ${esc(h.runnerName)}${m ? ` · 결승 MVP ${esc(m.name)}` : ''}</span></div></div>`; }).join('')}</div></div>`;
  }
  // 구단주 목표 한 줄. done=true면 시즌 결산(달성 여부 미리 보기)
  function goalLine(t, done) {
    const g = t.goal; if (!g || g.season !== app.st.season) return '';
    const G0 = G.GOALS[g.kind];
    if (done) { const ok = G.goalMet(app.st, t); return `<p class="goal ${ok ? 'green' : 'red'}"><b>구단주 목표 ${ok ? '달성' : '실패'}</b> · ${G0.text}${ok ? ` · 다음 시즌 개막 때 지원금 ${G0.reward.toLocaleString()}G` : ''}</p>`; }
    return `<p class="goal"><b>구단주 목표</b> · ${G0.text} <span class="dim">(개막 전력 ${g.rank}위 기준 · 달성하면 다음 시즌 개막 때 ${G0.reward.toLocaleString()}G)</span></p>`;
  }
  // 기록실: 시즌 시상(올해의 선수·신인왕·최다 처치)과 명예의 전당
  function recordsPanel() {
    const st = app.st, A = (st.awards || []).slice().reverse(), F = (st.hof || []).slice().reverse();
    if (!A.length && !F.length) return `<div class="panel"><h2>기록실</h2><p class="dim">시즌이 끝나면 올해의 선수·신인왕·최다 처치를 시상하고, 은퇴한 선수 중 큰 업적을 남긴 선수는 명예의 전당에 오릅니다.</p></div>`;
    const who = r => r ? `<a class="pname" data-act="player" data-id="${r.id}">${esc(r.name)}</a> <span class="dim" style="font-size:12px">${esc(r.teamName)}</span>` : '<span class="dim">없음</span>';
    return `<div class="panel"><h2>기록실</h2>
      ${F.length ? `<h3>명예의 전당 <span class="dim" style="font-size:12px">${F.length}명</span></h3><div class="hof">${F.map(h => `<div class="hof-i">${roleBadge(h.role)}<a class="pname" data-act="player" data-id="${h.id}">${esc(h.name)}</a><span class="dim" style="font-size:12px">시즌 ${h.season} 은퇴 · ${esc(h.line)}</span></div>`).join('')}</div>` : ''}
      ${A.length ? `<h3>시즌 시상</h3><div style="overflow:auto"><table><tr><th>시즌</th><th>올해의 선수</th><th>신인왕</th><th>최다 처치</th></tr>${A.map(a => `<tr><td class="dim">${a.season}</td><td>${who(a.mvp)}</td><td>${who(a.rookie)}</td><td>${who(a.kills)}${a.kills ? ` <span class="dim" style="font-size:12px">${a.kills.k}</span>` : ''}</td></tr>`).join('')}</table></div>` : ''}</div>`;
  }
  // ---------- 홈 ----------
  function myMatch() {
    const t = human();
    const m = G.thisWeekMatches(app.st).find(([a, b]) => a === t.id || b === t.id);
    return m ? { a: G.team(app.st, m[0]), b: G.team(app.st, m[1]), side: m[0] === t.id ? 0 : 1 } : null;
  }
  // 시즌 개막: 비시즌에 일어난 일 → 개막 패치 → 스폰서 → 시작
  function openingScreen() {
    const st = app.st, t = human(), from = st.news.map(n => /^(시즌 \d+ (봄 시즌 )?개막|여름 시즌 개막)/.test(n.text)).lastIndexOf(true), news = st.news.filter((n, i) => (i > from || n.off) && (!n.tid || n.tid === t.id)).map(n => n.text).filter(x => !/^(시즌 \d+ (봄 시즌 )?개막|여름 시즌 개막|시즌 개막 패치)/.test(x));
    const rookies = G.freeAgents(st).filter(p => p.age <= 19 && !(p.career && p.career.games)).length;
    return `<div class="panel opening"><div class="op-h"><span class="dim">시즌 ${st.season} · ${G.DIV_NAMES[G.divOf(t)]}</span><h2>${phaseLabel(st)} 개막</h2></div>
      ${G.phaseOf(st) === 'summer' ? `<h3>우리 구단 봄 시즌</h3>${ourYear(st, t)}` : st.season > 1 ? `<h3>지난 시즌 우리 구단</h3>${ourYear(st, t, st.season - 1, false)}` : ''}
      <div class="op-grid"><div><h3>${G.phaseOf(st) === 'summer' ? '봄 시즌 이후' : '비시즌'}</h3>${(() => { const li = x => `<li${/선수가 \d명입니다/.test(x) ? ' class="red"' : ''}>${esc(x)}</li>`, mine = x => x.includes(t.name) || (!/은퇴$/.test(x) && /^(시즌 \d+ 시상|구단주 목표|명예의 전당|비시즌 조정)/.test(x) || !st.teams.some(o => o !== t && x.includes(o.name))), A = news.filter(mine), B = news.filter(x => !mine(x));
          return `<ul class="news">${A.map(li).join('') || '<li class="dim">우리 구단 변동 없음</li>'}</ul>${B.length ? `<details class="help"><summary>다른 구단 소식 ${B.length}건</summary><ul class="news">${B.map(li).join('')}</ul></details>` : ''}`; })()}
        <p class="dim">자유계약 시장 ${G.freeAgents(st).length}명 (경기 경험 없는 신인 ${rookies}명) · 개막 주는 이적 기간</p></div>
      <div>${patchCard() || (G.phaseOf(st) === 'summer' ? '<h3>밸런스 패치</h3><p class="dim">여름 개막에는 패치가 없습니다. 봄 시즌 중 패치가 그대로 이어집니다.</p>' : '<h3>개막 패치</h3><p class="dim">이번 개막에는 조정된 영웅이 없습니다.</p>')}</div></div>
      ${goalLine(t)}
      ${sponsorCard()}
      <div class="row" style="justify-content:flex-end;margin-top:12px"><button data-tab="market">이적시장 먼저 보기</button><button class="primary" data-act="closeOpening">${phaseLabel(st)} 시작 ▶</button></div></div>`;
  }
  function tabHome() {
    const st = app.st, t = human();
    if (st.seasonOver || st.splitOver) {
      const ph = G.phaseOf(st), kind = st.seasonOver ? 'worlds' : ph;
      const hon = (st.honors || []).filter(h => h.season === st.season && (h.kind || 'spring') === kind && (kind === 'worlds' || (h.div || 1) === G.myDiv(st))).pop();
      const table = G.standings(st), champ = hon ? G.team(st, hon.champ) : table[0], mine = champ === t;
      const banner = `<div class="panel champ-banner ${mine ? 'mine' : ''}"><div class="cb-in">${crest(champ, 72)}<div><span class="dim">시즌 ${st.season} ${hon ? kindName(hon) : KIND_LABEL[kind]} 우승${champ.region ? ` · ${champ.region}` : ''}</span><h2 style="color:${champ.color};font-size:30px">${esc(champ.name)}</h2>
        ${mine ? '<p class="gold"><b>우리 구단이 우승했습니다!</b></p>' : ''}</div>
        <div class="faces">${G.starters(st, champ).slice(0, 5).map(p => { const hid = G.topHeroes(p, 1)[0]?.[0]; return hid ? unitPic(G.HERO_BY_ID[hid], 2) : ''; }).join('')}</div></div></div>`;
      if (st.splitOver) {
        const place = hon && hon.champ === t.id ? '우승' : hon && hon.runner === t.id ? '준우승' : (divSeeds(st) || []).includes(t.id) ? '플레이오프 진출' : `정규 ${table.indexOf(t) + 1}위`;
        return banner + `<div class="panel"><h2>${phaseLabel(st)} 종료</h2>
          <p>우리 구단: <b>${G.DIV_NAMES[G.divOf(t)]} ${place}</b> (정규 ${t.w}승 ${t.l}패) · ${G.divOf(t) === 1 ? '천하제일전' : '연간'} 포인트 <b class="gold">${(st.points || {})[t.id] || 0}</b></p>
          ${ph === 'spring' ? '<p class="dim">다음은 여름 시즌입니다. 개막 주에 이적 기간이 열리고, 여름 성적은 포인트가 더 큽니다.</p>' + (app.online ? onlineStepBox() : '<button class="primary" data-act="nextStage">여름 시즌 시작 ▶</button>') : `<p class="dim">${G.divOf(t) === 1 ? '여름 우승팀과 포인트 상위 팀이 천하제일전에 나가고, 다음 두 팀은 대표 선발전을 치릅니다. 1부 5위는 2부 2위와 승강전을 치릅니다.' : '연간 포인트로 승강이 정해집니다. 1위는 바로 승격, 2위는 윗리그 5위와 승강전을 치릅니다.'}</p>` + (app.online ? onlineStepBox() : `<button class="primary" data-act="nextStage">${G.divOf(t) === 1 ? '천하제일전 진출팀 발표' : '승강 결과 발표'} ▶</button>`)}</div>` + standingsPanel() + honorsPanel();
      }
      const yr = (st.honors || []).filter(h => h.season === st.season && (h.kind === 'worlds' || (h.div || 1) === 1 || (h.div || 1) === G.myDiv(st)));
      return banner + `<div class="panel"><h2>시즌 ${st.season} 결산</h2><h3>우리 구단</h3>${ourYear(st, t)}${promoBoard(st)}<h3>우승팀</h3>
        <div class="yr">${yr.map(h => { const c = G.team(st, h.champ); return `<div class="yr-i"><span class="dim">${kindName(h)}</span>${c ? crest(c, 18, true) : ''}<b style="color:${c ? c.color : 'inherit'}">${esc(h.champName)}</b>${h.champ === t.id ? ' <span class="gold">우리</span>' : ''}</div>`; }).join('')}</div>
        ${goalLine(t, true)}${seasonAwards()}${expiringPanel()}
        <p class="dim">비시즌: 승강 반영, 전원 한 살 추가, 신인 FA 등장, 밸런스 패치. 계약이 끝난 선수는 다음 시즌 개막 주 이적 시장에 나옵니다. 다음 시즌은 봄 시즌부터 다시 시작하며, 이번 시즌 경기 다시보기는 지워집니다(기록과 순위는 남음).</p>
        ${app.online ? onlineStepBox() : '<button class="primary" data-act="newSeason">다음 시즌 시작</button>'}</div>` + honorsPanel();
    }
    if ((app.opening || st.openingPending) && !app.online) return openingScreen();
    if (app.online) return onlineHome();
    const mm = myMatch();
    const opp = mm ? (mm.side === 0 ? mm.b : mm.a) : null;
    const lineupOk = t.roster.length >= 5;
    const oppTop = opp ? G.starters(st, opp).map(p => `${esc(p.name)} <span class="dim">(${roleLabel(p.role)} ${G.overall(p)})</span>`).join(', ') : '';
    const news = st.news.slice(-10).reverse();
    // 1280x720에서 이번 주 경기 버튼이 첫 화면에 보이도록 경기 카드를 먼저, 결산·안내·스폰서는 그 아래
    return todoStrip() + `<div class="grid2">
      <div class="panel"><h2>${G.isPlayoffWeek(app.st) || !G.isSplit(app.st) ? `<span class="gold">${weekLabel(app.st)}</span>` : '이번 주 경기'}</h2>
        ${opp ? `${poster(t, opp)}
        ${st.series && st.series.set > 1 ? (() => { const sw = st.series.wins; return `<p class="rs-set" style="margin:6px 0">진행 중인 시리즈 · 세트 ${sw[mm.side]} : ${sw[1 - mm.side]} · 다음 ${st.series.set}세트 (${G.seriesBest(st)}판 ${Math.ceil(G.seriesBest(st) / 2)}선승)</p>`; })() : G.seriesBest(st) > 1 ? `<p class="rs-set" style="margin:6px 0">${G.seriesBest(st)}판 ${Math.ceil(G.seriesBest(st) / 2)}선승 · 세트마다 밴픽을 새로 합니다</p>` : ''}
        <p class="dim">상대 주전: ${oppTop}</p>
        ${(() => { const rs = st.results.filter(r => r.season === st.season && (r.a === opp.id || r.b === opp.id) && r.specA).slice(-3).reverse(); return rs.length ? `<p class="dim">상대 최근 경기: ${rs.map(r => { const sp = r.a === opp.id ? r.specA : r.specB; return `${r.winner === opp.id ? '<span class="green">승</span>' : '<span class="red">패</span>'} ${G.TACTICS[sp.tactic]?.label || ''}`; }).join(' · ')}</p>` : ''; })()}
        <p class="dim">${mm.side === 0 ? '블루 진영 · 선밴 선픽' : '레드 진영 · 막픽'}</p>
        <button class="primary" data-act="toDraft" ${lineupOk ? '' : 'disabled'}>${st.lockedMatch ? '중단된 경기 이어 보기' : '밴픽 들어가기'}</button>
        <button data-act="autoMatch" ${lineupOk ? '' : 'disabled'}>코치에게 맡기기</button>` : (byeText(st, t)) + '<button class="primary" data-act="skipWeek">다음 주로</button>' + (!G.isSplit(st) && !app.online ? ' <button data-act="skipToEnd" title="우리 경기가 다시 나오면 멈춥니다">천하제일전 끝까지 건너뛰기</button>' : '')}
      </div>
      <div class="panel">${patchCard()}${(() => { const ms = (st.seasonOver ? [] : G.thisWeekMatches(st)).filter(([a, b]) => a !== t.id && b !== t.id && (!G.isSplit(st) || G.divOf(G.team(st, a)) === G.myDiv(st))); const tn = id => { const x = G.team(st, id); return `${crest(x, 16, true)}<span style="color:${x.color}">${esc(x.name)}</span>`; };
        return ms.length ? `<h2>${weekLabel(st)} 다른 경기</h2><div class="wk-others">${ms.map(([a, b]) => `<p>${tn(a)} <span class="dim">vs</span> ${tn(b)}</p>`).join('')}</div>` : ''; })()}
        <h2>소식</h2><ul class="news">${news.map(n => `<li><span class="dim">${newsLabel(n)}</span> ${esc(n.text)}</li>`).join('')}</ul></div>
    </div>` + weekReport() + guidePanel() + sponsorCard() + standingsPanel();
  }

  function resultsList(recs) {
    const st = app.st;
    return recs.map(r => {
      const i = st.results.indexOf(r), ta = G.team(st, r.a), tb = G.team(st, r.b);
      const mini = t => crest(t, 20, true);
      return `<div class="row resrow"><span style="color:${ta.color};${r.winner === r.a ? '' : 'opacity:.6'}">${mini(ta)} ${r.winner === r.a ? '<b>' + esc(ta.name) + '</b><span class="res-win">승</span>' : esc(ta.name)}</span>
        <span class="score-chip" title="킬 수">킬 ${r.score[0]} : ${r.score[1]}</span>
        <span style="color:${tb.color};${r.winner === r.b ? '' : 'opacity:.6'}">${r.winner === r.b ? '<span class="res-win">승</span><b>' + esc(tb.name) + '</b>' : esc(tb.name)} ${mini(tb)}</span>
        <span class="dim">${r.minutes}분</span>${r.specA && !r.mini ? `<button data-act="replay" data-i="${i}">다시보기</button>` : ''}</div>`;
    }).join('');
  }
  // 상대 정보(혼자 하기 홈과 온라인 경기 준비에서 같이 씀)
  function oppInfo(st, mm, opp) {
    const oppTop = G.starters(st, opp).map(p => `${esc(p.name)} <span class="dim">(${roleLabel(p.role)} ${G.overall(p)})</span>`).join(', ');
    const rs = st.results.filter(r => r.season === st.season && (r.a === opp.id || r.b === opp.id) && r.specA).slice(-3).reverse();
    const heroes = {}; st.results.filter(r => r.season === st.season && r.specA && (r.a === opp.id || r.b === opp.id)).forEach(r => (r.a === opp.id ? r.specA : r.specB).picks.forEach(p => { heroes[p.heroId] = (heroes[p.heroId] || 0) + 1; }));
    const fav = Object.entries(heroes).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([id, n]) => `${G.HERO_BY_ID[id].name} ${n}회`).join(', ');
    return `<p class="dim">상대 주전: ${oppTop}</p>
      ${rs.length ? `<p class="dim">상대 최근 경기: ${rs.map(r => { const sp = r.a === opp.id ? r.specA : r.specB; return `${r.winner === opp.id ? '<span class="green">승</span>' : '<span class="red">패</span>'} ${G.TACTICS[sp.tactic]?.label || ''}`; }).join(' · ')}</p>` : ''}
      ${fav ? `<p class="dim">상대가 이번 시즌 자주 고른 영웅: ${fav}</p>` : ''}
      <p class="dim">${mm.side === 0 ? '블루 진영 · 선밴 선픽' : '레드 진영 · 막픽'}</p>`;
  }
  const fmtTime = ms => { const d = new Date(ms); return `${d.getMonth() + 1}월 ${d.getDate()}일 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const fmtLeft = ms => { const m = Math.max(0, Math.round(ms / 60000)); return m >= 60 * 24 ? `${Math.floor(m / 1440)}일 ${Math.floor(m % 1440 / 60)}시간` : m >= 60 ? `${Math.floor(m / 60)}시간 ${m % 60}분` : `${m}분`; };
  const managerOf = t => { const O = app.online; if (!O || !t || !t.human || !t.owner) return ''; return O.names[t.owner] || '감독'; };
  // 방장 진행 버튼 이름: 주간 경기 / 여름 시즌 / 천하제일전 발표 / 다음 시즌
  const stepLabel = st => st.seasonOver ? '다음 시즌 시작' : st.splitOver ? (G.phaseOf(st) === 'spring' ? '여름 시즌 시작' : '천하제일전 진출팀 발표') : `${weekLabel(st)} 경기 진행`;
  // 온라인 진행 상자: 마감 시각, 방장 버튼, 방장 넘겨받기
  function onlineStepBox() {
    const st = app.st, O = app.online, now = Date.now(), closed = O.closed || now >= O.deadline, isOwner = O.owner === G.Online.uid();
    const hours = app.dlHours || 24;
    let h = `<p>${closed ? `<b class="gold">마감됨</b> <span class="dim">(${fmtTime(O.deadline)})</span> · 이제 바꿀 수 없습니다.` : `마감 <b>${fmtTime(O.deadline)}</b> <span class="dim">· 남은 시간 ${fmtLeft(O.deadline - now)}</span>`}</p>`;
    if (isOwner) {
      const sel = [1, 6, 24, 48].map(x => `<button class="${hours === x ? 'primary' : ''}" data-act="dlHours" data-id="${x}" style="font-size:12px;padding:3px 8px">${x < 24 ? x + '시간' : x / 24 + '일'}</button>`).join('');
      h += closed
        ? `<p style="margin-top:10px"><button class="primary" data-act="advance" ${app.busy ? 'disabled' : ''}>${stepLabel(st)} (방장)</button></p><p class="dim" style="font-size:12px">다음 마감: 진행 시각부터 ${sel}<br>이적 기간이 열리는 주와 시즌이 바뀌는 때는 최소 이틀을 줍니다. 준비하지 않은 구단은 지난 설정과 코치 판단으로 뜁니다.</p>`
        : (() => { const allReady = st.teams.filter(t => t.human).every(t => t.ready === O.clock), longWeek = G.marketOpen(st) || st.seasonOver;
          return longWeek && !allReady ? `<p class="dim" style="font-size:12px;margin-top:10px">이적 기간·재계약 기간에는 모든 감독이 '준비 완료'를 눌러야 마감을 앞당길 수 있습니다.</p>`
            : `<p style="margin-top:10px"><button data-act="closeNow">${app.armClose ? '정말 지금 마감할까요? 한 번 더 누르세요' : '지금 마감하기 (방장)'}</button></p><p class="dim" style="font-size:12px">마감하면 모든 감독(방장 포함)의 이번 주 준비가 잠기고, 그때부터 진행할 수 있습니다.</p>`; })();
    } else {
      h += `<p class="dim">방장(${esc(O.names[O.owner] || '감독')})이 마감 뒤에 진행합니다.</p>`;
      if (now > O.deadline + 48 * 3600e3) h += `<p><button data-act="takeOwner">방장 넘겨받기</button> <span class="dim" style="font-size:12px">마감 뒤 이틀 넘게 진행이 없어 넘겨받을 수 있습니다.</span></p>`;
    }
    return h;
  }
  function hostStep() {
    const O = app.online; if (!O || app.busy) return;
    app.busy = true; render();
    return G.Online.step(O.id, O.clock, Date.now() + (app.dlHours || 24) * 3600e3).then(msg => { app.busy = false; app.flash = esc(msg + ' 완료'); render(); }, e => { app.busy = false; app.flash = esc(e.message || String(e)); render(); });
  }
  function onlineHome() {
    const st = app.st, me = human(), O = app.online;
    if (!me) return `<div class="panel"><h2>구단 배정 중</h2><p class="dim">잠시만 기다려 주세요. 오래 걸리면 새로고침하세요.</p></div>`;
    const mm = myMatch(), opp = mm ? (mm.side === 0 ? mm.b : mm.a) : null;
    const humans = st.teams.filter(t => t.human), isOwner = O.owner === G.Online.uid(), myUid = G.Online.uid();
    const ph = G.phaseOf(st), last = st.week > 0 ? st.results.filter(r => r.season === st.season && r.phase === ph && r.week === st.week - 1 && (!G.isSplit(st) || G.divOf(G.team(st, r.a)) === G.divOf(me))) : [];
    const news = st.news.filter(n => !n.tid || n.tid === me.id).slice(-10).reverse();
    const mgr = humans.map(t => { const u = t.owner, rd = t.ready === O.clock;
      const ctl = isOwner && u !== myUid ? ` <button data-act="giveOwner" data-id="${esc(u)}" style="font-size:11px;padding:2px 6px">${app.armGive === u ? '확인: 방장 넘기기' : '방장 넘기기'}</button> <button data-act="kick" data-id="${esc(u)}" style="font-size:11px;padding:2px 6px">${app.armKick === u ? '확인: 내보내기' : '내보내기'}</button>` : '';
      return `<div class="row" style="margin:3px 0">${crest(t, 18, true)}<b style="color:${t.color}">${esc(t.name)}</b> <span class="dim">${G.DIV_NAMES[G.divOf(t)]} · ${esc(managerOf(t))}${u === O.owner ? ' · 방장' : ''}</span> <span class="tag" style="color:${rd ? 'var(--green)' : 'var(--dim)'}">${rd ? '준비 완료' : '준비 중'}</span>${ctl}</div>`; }).join('');
    return sponsorCard() + `<div class="grid2">
      <div class="panel"><h2>${G.isPlayoffWeek(app.st) || !G.isSplit(app.st) ? `<span class="gold">${weekLabel(app.st)}</span>` : '이번 주 경기'}</h2>
        ${onlineStepBox()}
        ${opp ? poster(me, opp) + oppInfo(st, mm, opp) : byeText(st, me)}
        <p style="margin-top:10px"><button data-tab="prep">경기 준비하기</button>
        <button class="${me.ready === O.clock ? '' : 'primary'}" data-act="ready" ${O.closed || Date.now() >= O.deadline ? 'disabled' : ''}>${me.ready === O.clock ? '준비 취소' : '준비 완료'}</button></p>
        <p class="dim" style="font-size:12px">${O.closed || Date.now() >= O.deadline ? '이번 주 준비는 마감됐습니다. 방장이 진행하면 다음 주 준비가 열립니다.' : "'준비 완료'는 다른 감독에게 보이는 표시입니다. 마감 전까지는 계속 고칠 수 있습니다."}</p>
        <h3 style="margin-top:12px">감독들</h3>${mgr}
        <p class="dim" style="font-size:12px;margin-top:8px">친구 초대 코드: <b>${esc(O.id)}</b> (최대 6명)</p>
        ${isOwner ? '' : `<p><button data-act="leaveLeague" style="font-size:12px">${app.armLeave ? '정말 나갈까요? 구단은 코치진이 맡습니다' : '리그 탈퇴'}</button></p>`}
      </div>
      <div class="panel"><h2>지난주 결과</h2>${resultsList(last) || '<p class="dim">아직 없습니다.</p>'}
        <h3 style="margin-top:12px">소식</h3><ul class="news">${news.map(n => `<li><span class="dim">${newsLabel(n)}</span> ${esc(n.text)}</li>`).join('')}</ul></div>
    </div>` + standingsPanel();
  }

  // ---------- 경기 준비 (온라인: 밴·픽 우선순위와 전술을 미리 정해 둠. 마감 전엔 나만 봄) ----------
  function myPrep() { const p = app.prepLocal || app.prep || {}; return { bans: (p.bans || []).slice(), picks: (p.picks || []).slice(), tactic: p.tactic || 'balanced' }; }
  function savePrep(pr) {
    app.prepLocal = pr; render();
    G.Online.savePrep(app.online.id, pr).then(() => { }, e => { app.prepLocal = null; app.flash = esc(e.message); render(); });
  }
  function tabPrep() {
    const t = human(), prefs = myPrep(), locked = app.online.closed || Date.now() >= app.online.deadline;
    const starters = G.starters(app.st, t), mm = myMatch(), opp = mm ? (mm.side === 0 ? mm.b : mm.a) : null;
    const dis = locked ? 'disabled' : '';
    const sel = (kind, i) => {
      const cur = (prefs[kind] || [])[i] || '';
      const ROLE_ORDER = Object.keys(G.ROLES), best = id => Math.max(...starters.map(p => G.mastery(p, id)));
      const opts = G.HEROES.slice().sort(kind === 'bans' ? (a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) || best(a.id) - best(b.id) : (a, b) => best(b.id) - best(a.id))
        .map(h => `<option value="${h.id}" ${cur === h.id ? 'selected' : ''}>${h.name} (${roleLabel(h.role)}, 우리 최고 숙련 ${Math.round(Math.max(...starters.map(p => G.mastery(p, h.id))))})</option>`).join('');
      return `<div style="margin-bottom:6px">${i + 1}순위${kind === 'bans' && i === 2 ? ' <span class="dim">(예비)</span>' : ''} <select data-pref="${kind}" data-i="${i}" ${dis}><option value="">코치 판단</option>${opts}</select></div>`;
    };
    return `${locked ? '<div class="panel hot"><b>이번 주 준비가 마감되었습니다.</b> <span class="dim">방장이 진행하면 이 설정으로 경기를 치르고, 다음 주 준비가 열립니다.</span></div>' : `<p class="dim">여기서 정한 밴픽·전술은 마감(${fmtTime(app.online.deadline)}) 전까지 나만 볼 수 있습니다. ${app.prep ? '<span class="green">고르는 즉시 저장됩니다 ✓</span>' : '아직 저장한 준비가 없어 코치가 판단합니다.'}</p>`}
      ${opp ? `<div class="panel"><h2>이번 상대: <span style="color:${opp.color}">${esc(opp.name)}</span></h2>${oppInfo(app.st, mm, opp)}</div>` : ''}
      <div class="grid2">
      <div class="panel"><h2>밴 우선순위</h2><p class="dim">팀당 2명을 밴합니다. 위에서부터 남아 있는 영웅을 밴하고, 3순위는 앞의 영웅이 이미 밴·픽됐을 때 쓰는 예비입니다. 목록은 포지션 순, 우리가 익숙한 영웅은 아래쪽.</p>${(() => { const both = (prefs.bans || []).filter(id => id && (prefs.picks || []).includes(id)); return both.length ? `<p class="red">밴과 픽에 같은 영웅이 있습니다: ${both.map(id => G.HERO_BY_ID[id].name).join(', ')}. 밴하면 우리도 고를 수 없습니다.</p>` : ''; })()}${[0, 1, 2].map(i => sel('bans', i)).join('')}
        <h2 style="margin-top:14px">전술</h2>
        ${Object.entries(G.TACTICS).map(([k, x]) => `<label style="display:block;margin-bottom:8px"><input type="radio" name="teamTactic" value="${k}" ${prefs.tactic === k ? 'checked' : ''} ${dis}> <b>${x.label}</b> <span class="dim">${x.desc}</span></label>`).join('')}
      </div>
      <div class="panel"><h2>픽 우선순위</h2><p class="dim">위에서부터, 남아 있는 영웅을 픽. 다 막히면 코치 판단. 포지션 배정은 숙련도 합이 가장 높게 자동.</p>${[0, 1, 2, 3, 4, 5, 6, 7].map(i => sel('picks', i)).join('')}</div>
    </div>`;
  }

  function standingsPanel() {
    const st = app.st, me = human();
    if (G.phaseOf(st) === 'worlds' && st.world && st.world.groups) return `<div class="panel"><h2>천하제일전 조별 리그</h2><div class="grid2">${['A', 'B'].map(g => `<div><h3>${g}조</h3><table><tr><th>#</th><th>구단</th><th>지역</th><th>승</th><th>패</th><th>킬 득실</th></tr>${G.groupTable(st, g).map((t, i) => `<tr class="${t === me ? 'me' : ''}"><td>${rankBadge(i)}</td><td>${crest(t, 20, true)}<span style="color:${t.color}">${esc(t.name)}</span></td><td class="dim">${t.region || '칼날다리 리그'}</td><td>${t.w}</td><td>${t.l}</td><td>${t.kd > 0 ? '+' : ''}${t.kd}</td></tr>`).join('')}</table></div>`).join('')}</div><p class="dim">각 조 1·2위가 4강(3판 2선승)에 오르고, 결승은 5판 3선승입니다.</p></div>` + pointsPanel();
    const d = viewDiv(st);
    return divTabs(st, d) + pointsPanel(d) + `<div class="panel"><h2>${G.DIV_NAMES[d]} ${G.phaseOf(st) === 'qual' ? '여름 시즌 최종' : phaseLabel(st)} 순위</h2><table><tr><th>#</th><th>구단</th><th>승</th><th>패</th><th>킬 득실</th><th>포탑</th><th>예산</th></tr>
      ${(() => { const started = st.teams.some(x => x.w + x.l > 0); return G.standings(st, d).map((t, i) => `<tr class="${t === me ? 'me' : ''}"><td>${started ? rankBadge(i) : '<span class="dim">–</span>'}</td><td>${crest(t, 20, true)}<span style="color:${t.color}">${esc(t.name)}</span>${managerOf(t) ? ` <span class="dim" style="font-size:11px">${esc(managerOf(t))}</span>` : ''}</td><td>${t.w}</td><td>${t.l}</td><td>${t.kd > 0 ? '+' : ''}${t.kd}</td><td>${t.towers}</td><td class="dim">${t.budget.toLocaleString()}</td></tr>`).join(''); })()}
    </table></div>`;
  }

  // ---------- 로스터 ----------
  function playerRow(p, i, opts = {}) {
    const top = G.topHeroes(p, 3).map(([id, v]) => `${glyph(G.HERO_BY_ID[id], 24)} <span class="dim">${Math.round(v)}</span>`).join(' ');
    return `<tr>
      ${opts.order ? `<td>${i < 5 ? '<span class="tag" style="color:var(--green)">주전</span>' : '<span class="tag">후보</span>'}</td>` : ''}
      <td><div style="display:flex;align-items:center;gap:8px">${avatar(p)}<div><a class="pname" data-act="player" data-id="${p.id}">${esc(p.name)}</a>${opts.club ? `<span class="dim" style="display:block;font-size:11px">${esc(G.team(app.st, p.teamId).name)}</span>` : ''}${traitTags(p)}</div></div></td><td>${p.age}</td><td>${roleBadge(p.role)}</td>
      <td>${sbar(p.mech)}</td><td>${sbar(p.sense)}</td><td>${sbar(p.team)}</td>
      <td>${ovr(G.overall(p))}</td><td class="dim">${opts.scout || opts.club ? '?' : Math.max(p.potential, G.overall(p))}</td>
      <td>${sbar(p.condition)}</td><td class="gold">${p.salary}</td>${opts.order ? `<td>${(p.contract ?? 2) <= 1 ? '<span class="red">올해까지</span>' : `${p.contract}시즌`}</td>` : ''}<td>${top}</td>
      ${opts.order ? `<td><button data-act="up" data-id="${p.id}" ${i === 0 ? 'disabled' : ''}>▲</button> <button data-act="down" data-id="${p.id}">▼</button></td>` : ''}
      ${opts.club ? (() => { const no = G.transferBlock(app.st, human(), p), fee = G.transferFee(p, app.st); return `<td>${no ? `<span class="dim" style="font-size:11px">${(p.traits || []).includes('loyal') ? '원클럽맨' : '협상 불가'}</span>` : `<button class="${human().budget >= fee ? 'primary' : ''}" data-act="buy" data-id="${p.id}" ${G.marketOpen(app.st) ? '' : 'disabled'} title="이적 제안">이적 제안 ${fee.toLocaleString()}G<span style="display:block;font-size:11px;opacity:.85">계약 시 주급 ${G.salaryOf(p)}</span></button>`}</td>`; })() : ''}
      ${opts.sign ? `<td><button class="primary" data-act="sign" data-id="${p.id}" ${G.marketOpen(app.st) ? '' : 'disabled'}>영입 ${G.signFee(p)}G<span style="display:block;font-size:11px;opacity:.85">계약 시 주급 ${G.salaryOf(p)}${G.faDiscount(p) < 1 ? ` · 몸값 −${Math.round((1 - G.faDiscount(p)) * 100)}%` : ''}</span></button></td>` : ''}
    </tr>`;
  }
  const playerHead = (extra = '', order = false) => `<tr>${order ? '<th></th>' : ''}<th>선수</th><th>나이</th><th title="익숙한 영웅 쪽. 어떤 영웅이든 맡을 수 있음">주 포지션</th><th>피지컬</th><th>판단력</th><th>팀워크</th><th>종합</th><th>잠재력</th><th>컨디션</th><th>주급</th>${order ? '<th>계약</th>' : ''}<th>주력 영웅(숙련)</th>${extra}</tr>`;

  function tabRoster() {
    const t = human(), ps = t.roster.map(id => app.st.players[id]);
    const pay = ps.reduce((a, p) => a + p.salary, 0);
    return `<div class="panel"><h2>로스터 (${ps.length}/${G.ROSTER_MAX})</h2>
      <div class="lineup starters">${ps.slice(0, 5).map(p => { const hid = G.topHeroes(p, 1)[0]?.[0], h = hid && G.HERO_BY_ID[hid];
        return `<div class="lu" style="--rc:${G.ROLE_COLOR[p.role] || '#888'}"><div class="lu-stage">${h ? unitPic(h, 3) : ''}<span class="lu-ovr">${ovr(G.overall(p))}</span></div>
          <a class="pname" data-act="player" data-id="${p.id}">${esc(p.name)}</a><span>${roleBadge(p.role)} <span class="dim">${p.age}세</span></span><div style="min-height:20px">${traitTags(p)}</div>
          <div class="lu-m"><i style="width:${p.condition}%;background:var(--green)"></i></div><span class="dim" style="font-size:11px">컨디션 ${Math.round(p.condition)}</span></div>`; }).join('')}</div>
      <p class="dim" style="margin-top:12px">위 5명 주전 · 주급 합계 <b class="gold">${pay}G</b> / 주 · 재계약·방출은 선수 이름을 눌러서</p>
      <div style="overflow:auto"><table>${playerHead('<th></th>', true)}${ps.map((p, i) => playerRow(p, i, { order: true })).join('')}</table></div>
      <details class="help"><summary>규칙</summary><p><b>피지컬</b> 공격력, 스킬 피해, 쿨다운. <b>판단력</b> 빠질 타이밍, 스킬 대상, 여러 명 맞히기. <b>팀워크</b> 연계 피해: 아군과 같은 적을 함께 칠 때 피해가 늘어남(50 미만이면 오히려 줄어듦), 집중 공격을 더 잘 맞춤. <b>숙련</b> 그 영웅 성능. <b>컨디션</b> 전체 성능 조금.<br>수입: 고른 스폰서 금액, 경기 수당 승리 ${G.MATCH_PAY[0]}G·패배 ${G.MATCH_PAY[1]}G. 방출하면 위약금.</p></details>
      ${traitDict()}
    </div>`;
  }

  // ---------- 구단 운영: 시설·재정 ----------
  function facArt(k, lv) { // 시설 도트 그림 (단계가 오를수록 커지고 불이 켜짐)
    const c = document.createElement('canvas'); c.width = 48; c.height = 32; const x = c.getContext('2d');
    x.fillStyle = '#16121c'; x.fillRect(0, 0, 48, 32); x.fillStyle = '#2b2433'; x.fillRect(0, 26, 48, 6);
    const col = { train: '#ff7a2a', dorm: '#7fc97f', lab: '#5a8ed6' }[k], w = 16 + lv * 6, h = 10 + lv * 3, X = 24 - w / 2, Y = 26 - h;
    x.fillStyle = '#5f564c'; x.fillRect(X, Y, w, h); x.fillStyle = '#756a5d'; x.fillRect(X, Y, w, 1);
    x.fillStyle = col; x.fillRect(X - 2, Y - 3, w + 4, 3); x.fillStyle = 'rgba(0,0,0,.3)'; x.fillRect(X - 2, Y - 1, w + 4, 1);
    for (let i = 0; i < 1 + lv; i++) { x.fillStyle = lv ? '#ffd34d' : '#2a2622'; x.fillRect(X + 3 + i * 6, Y + 3, 3, 3); }
    x.fillStyle = '#3a2f26'; x.fillRect(22, Y + h - 5, 4, 5);
    return c.toDataURL();
  }
  function tabClub() {
    const st = app.st, t = human(), sp = G.sponsorOf(t);
    const pay = t.roster.reduce((a, id) => a + st.players[id].salary, 0), up = Object.keys(G.FACILITIES).reduce((a, k) => a + G.facLv(t, k) * G.FAC_UPKEEP, 0);
    const net = sp.weekly - pay - up;
    const cards = Object.entries(G.FACILITIES).map(([k, f]) => {
      const lv = G.facLv(t, k), max = lv >= G.FAC_COST.length, cost = G.FAC_COST[lv];
      return `<div class="fac"><img src="${facArt(k, lv)}" alt=""><div class="fac-b"><b>${f.label}</b><div class="pips">${G.FAC_COST.map((_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')}</div>
        <span>${lv ? f.desc(lv) : '<span class="dim">아직 없음</span>'}</span>${max ? '<span class="dim">최고 단계</span>' : `<span class="dim">다음: ${f.desc(lv + 1)}</span>`}
        ${max ? '' : `<button class="${t.budget >= cost ? 'primary' : ''}" data-act="facUp" data-id="${k}" ${t.budget >= cost ? '' : 'disabled'}>${lv ? '증축' : '짓기'} ${cost.toLocaleString()}G</button>`}<span class="dim" style="font-size:11px">유지비 단계당 주 ${G.FAC_UPKEEP}G</span></div></div>`;
    }).join('');
    const colorPick = app.online ? `<div class="panel"><h2>구단 색</h2><p class="dim">같은 리그의 다른 구단이 쓰지 않는 색만 고를 수 있습니다.</p><div class="row">${G.TEAM_COLORS.map(c => { const used = G.divTeams(st, G.divOf(t)).some(x => x !== t && x.color === c); return `<button data-act="teamColor" data-id="${c}" ${used ? 'disabled' : ''} title="${used ? '사용 중' : ''}" style="width:34px;height:26px;padding:0;background:${c};${t.color === c ? 'outline:2px solid var(--fg);outline-offset:2px' : ''};opacity:${used ? 0.25 : 1}"></button>`; }).join('')}</div></div>` : '';
    return colorPick + `<div class="panel"><h2>시설</h2><div class="facs">${cards}</div></div>
      <div class="panel"><h2>재정 <span class="dim" style="font-size:12px">한 주 기준</span></h2><table class="fin">
        <tr><td>스폰서 ${esc(sp.name)}${sp.kind ? ` <span class="dim">(${sp.kind})</span>` : ''}</td><td class="green">+${sp.weekly}</td></tr>
        ${sp.win ? `<tr><td>스폰서 승리 보너스 <span class="dim">(이길 때마다)</span></td><td class="green">+${sp.win}</td></tr>` : ''}${sp.champ ? `<tr><td>스폰서 우승 보너스 <span class="dim">(여름 시즌·천하제일전 우승 때)</span></td><td class="green">+${sp.champ.toLocaleString()}</td></tr>` : ''}
        <tr><td>경기 수당 <span class="dim">(세트마다 승 240 / 패 80)</span></td><td class="green">+80~240</td></tr>
        <tr><td>주급 <span class="dim">(${t.roster.length}명)</span></td><td class="red">−${pay}</td></tr>
        ${up ? `<tr><td>시설 유지비</td><td class="red">−${up}</td></tr>` : ''}
        <tr class="sum"><td><b>고정 수입 − 고정 지출</b> <span class="dim">(경기 수당·보너스 제외)</span></td><td class="${net >= 0 ? 'green' : 'red'}"><b>${net >= 0 ? '+' : '−'}${Math.abs(net)}</b></td></tr></table></div>` + forecastPanel(st, t, net);
  }
  // 예산 전망: 남은 정규 경기 수당은 이번 단계 승률로 어림, 시즌 말 재계약 비용, 최근 예산 추이
  function forecastPanel(st, t, net) {
    // 시즌 끝(천하제일전 종료)까지: 정규 시즌 경기 주에는 수당이 들어오고, 플레이오프·선발전·천하제일전처럼 우리 경기가 없을 수 있는 주는 고정 수지만 계산
    const sp = G.sponsorOf(t), ph = G.phaseOf(st), reg = st.regLen || 10, PO = 3, QW = 6; // 플레이오프 3주, 선발전+천하제일전 약 6주
    const split = G.isSplit(st);
    const regLeft = split && !st.splitOver ? Math.max(0, reg - st.week) : 0;
    const myRegLeft = split && !st.splitOver ? st.schedule.slice(st.week, reg).filter(r => r.some(m => m.includes(t.id))).length : 0;
    const later = ph === 'spring' ? (st.splitOver ? 0 : PO) + reg + PO + QW : ph === 'summer' ? (st.splitOver ? 0 : PO) + QW : ph === 'qual' ? QW - 1 : Math.max(0, 5 - st.week);
    const weeks = st.seasonOver ? 0 : regLeft + later, matches = myRegLeft + (ph === 'spring' ? reg : 0);
    const wr = (t.w + t.l) ? t.w / (t.w + t.l) : 0.5, perMatch = Math.round(wr * (G.MATCH_PAY[0] + (sp.win || 0)) + (1 - wr) * G.MATCH_PAY[1]);
    const end = t.budget + weeks * net + matches * perMatch;
    const exp = t.roster.map(id => st.players[id]).filter(p => (p.contract ?? 2) <= 1);
    const reFee = exp.reduce((a, p) => a + G.resignFee(p), 0), rePay = exp.reduce((a, p) => a + G.salaryOf(p) - p.salary, 0);
    let broke = null; { let b = t.budget, m = matches; for (let w = 1; w <= weeks; w++) { b += net + (m > 0 ? perMatch : 0); m--; if (b < 0) { broke = w; break; } } } // 수당을 앞당겨 넣는 낙관적 어림이라 실제는 더 이를 수 있음
    const h = [...(t.hist || []), t.budget].slice(-24), H = 52, W = 216, lo = Math.min(...h), hi = Math.max(...h), span = Math.max(1, hi - lo), X = i => h.length > 1 ? Math.round(i / (h.length - 1) * (W - 4)) + 2 : W / 2, Y = v => Math.round(H - 4 - (v - lo) / span * (H - 8));
    const zero = lo < 0 && hi > 0 ? `<line x1="0" x2="${W}" y1="${Y(0)}" y2="${Y(0)}" stroke="#c8473b" stroke-width="1" stroke-dasharray="3 3"/>` : '';
    const bars = zero + `<polyline fill="none" stroke="#f2c14e" stroke-width="2" points="${h.map((v, i) => `${X(i)},${Y(v)}`).join(' ')}"/>` + h.map((v, i) => i === h.length - 1 ? `<rect x="${X(i) - 2}" y="${Y(v) - 2}" width="4" height="4" fill="#f2c14e"/>` : '').join('');
    return `<div class="panel"><h2>예산 전망</h2><div class="fc-grid">
      <div><table class="fin">
        <tr><td>지금 예산</td><td>${t.budget.toLocaleString()}</td></tr>
        ${st.seasonOver ? `<tr><td colspan="2" class="dim">시즌이 끝났습니다. 한 주 고정 수지는 ${net >= 0 ? '+' : '−'}${Math.abs(net)}입니다.</td></tr>` : `<tr><td>시즌 끝까지 약 ${weeks}주 고정 수지 <span class="dim">(주 ${net >= 0 ? '+' : '−'}${Math.abs(net)}, 경기 없는 주 포함)</span></td><td class="${net >= 0 ? 'green' : 'red'}">${net >= 0 ? '+' : '−'}${Math.abs(weeks * net).toLocaleString()}</td></tr>
        <tr><td>남은 정규 경기 ${matches}번 수당·보너스 <span class="dim">(지금 승률 ${Math.round(wr * 100)}%로 어림, 플레이오프 수당 제외)</span></td><td class="green">+${(matches * perMatch).toLocaleString()}</td></tr>
        <tr class="sum"><td><b>시즌 끝 예상 예산</b> <span class="dim">(천하제일전 종료 시점)</span></td><td class="${end >= 0 ? 'green' : 'red'}"><b>${end.toLocaleString()}</b></td></tr>`}
        ${exp.length ? `<tr><td>시즌 말 계약 만료 ${exp.length}명 모두 재계약하면 <span class="dim">(${exp.map(p => esc(p.name)).join(', ')})</span></td><td class="red">−${reFee.toLocaleString()}<span style="display:block;font-size:11px" class="dim">주급 ${rePay >= 0 ? '+' : '−'}${Math.abs(rePay)}/주</span></td></tr>` : ''}
      </table>
      ${broke ? `<p class="red">이대로면 약 ${broke}주 뒤 예산이 바닥납니다. 적자가 되면 선수 컨디션이 떨어지고, 비시즌에 빚이 남아 있으면 주급이 가장 높은 선수가 떠납니다.</p>` : ''}</div>
      <div class="fc-hist"><span class="dim">최근 ${h.length}주 예산</span><span class="dim" style="font-size:11px">최고 ${hi.toLocaleString()} · 최저 ${lo.toLocaleString()}</span><svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="최근 예산 추이"><rect x="0" y="0" width="${W}" height="${H}" fill="rgba(255,255,255,.03)"/>${bars}</svg></div></div></div>`;
  }

  // ---------- 훈련 ----------
  function tabTraining() {
    const t = human(), dorm = G.facLv(t, 'dorm');
    const eff = { mech: '피지컬 ▲', sense: '판단력 ▲', team: '팀워크 ▲', hero: '숙련 ▲', rest: `컨디션 +${18 + dorm * 4}` };
    const cards = t.roster.map(id => {
      const p = app.st.players[id], plan = t.train[id] || { focus: 'auto' }, ap = G.planOf(t, id, p), top = G.topHeroes(p, 6);
      const h0 = G.HERO_BY_ID[(plan.focus === 'hero' && plan.hero) || top[0]?.[0]];
      const room = Math.max(0, p.potential - G.overall(p));
      return `<div class="tr-card" style="--rc:${G.ROLE_COLOR[p.role] || '#888'}">
        <div class="tr-stage">${h0 ? unitPic(h0, 2) : ''}</div>
        <div class="tr-id"><a class="pname" data-act="player" data-id="${p.id}">${esc(p.name)}</a> <span class="dim">${roleLabel(p.role)} · ${p.age}세</span>
          <div class="tr-cond"><span class="dim">컨디션</span> ${sbar(p.condition)}</div>
          <div class="dim" style="font-size:11px">성장 여지 ${room >= 15 ? '<b class="green">큼</b>' : room >= 6 ? '<b>보통</b>' : '<b class="red">거의 없음</b>'}</div></div>
        <div class="tr-opts">${Object.entries(G.TRAIN_OPTIONS).map(([k, v]) => `<button class="${plan.focus === k ? 'on' : ''}" data-act="trainSet" data-id="${id}" data-k="${k}">${v}</button>`).join('')}
          ${plan.focus === 'hero' ? `<div class="tr-heroes">${top.map(([hid, m]) => `<button class="${plan.hero === hid ? 'on' : ''}" data-act="trainHero" data-id="${id}" data-k="${hid}" title="${G.HERO_BY_ID[hid].name}">${glyph(G.HERO_BY_ID[hid], 26)}<span>${Math.round(m)}</span></button>`).join('')}</div>` : ''}
          <div class="tr-eff">${plan.focus === 'auto' ? `이번 주 코치 계획: ${G.TRAIN_OPTIONS[ap.focus]} · ` : ''}${eff[ap.focus]}${ap.focus !== 'rest' ? ` · 컨디션 +${2 + dorm}` : ''}</div></div>
      </div>`;
    }).join('');
    return `<div class="panel"><h2>주간 훈련</h2><div class="tr-list">${cards}</div>
      <details class="help"><summary>규칙</summary><p>매주 한 번 적용(경기가 없는 주도 포함). 기본값 '코치 맡김'은 컨디션 55 미만이면 휴식, 아니면 세 능력치 중 가장 낮은 것을 훈련합니다. 종합은 세 능력치의 평균이라, 능력치가 소수점 단위로 쌓여 몇 주에 1씩 오릅니다. 어리고 잠재력 남은 선수가 많이 큽니다. 훈련은 컨디션 +2(숙소 단계마다 +1), 휴식 +18(숙소 단계마다 +4), 경기 출전 세트마다 -6. 컨디션이 낮으면 경기력이 크게 떨어집니다(50이면 약 -7%), 적자일 때 매주 -4.</p></details></div>`;
  }

  // ---------- 이적시장 ----------
  function tabMarket() {
    const fa = G.freeAgents(app.st).sort((a, b) => G.overall(b) - G.overall(a));
    const st0 = app.st, open = G.marketOpen(st0), w = G.marketWindow(st0);
    const banner = `<div class="mk-state ${open ? 'open' : ''}">${open ? `<b>이적 기간</b> <span class="dim">${st0.seasonOver ? '비시즌' : `${phaseLabel(st0)} 개막 주 · 다른 구단은 개막 주 경기가 끝날 때 보강합니다`}</span>` : `<b>이적 기간 아님</b> <span class="dim">다음: ${G.phaseOf(st0) === 'spring' ? '여름 시즌 개막 주' : '비시즌'} · 방출은 언제나 가능</span>`}</div>`;
    return banner + `<div class="panel"><h2>자유계약 시장</h2>
      <p class="dim">이적료 = 주급 ×4 · 로스터 ${G.ROSTER_MIN}~${G.ROSTER_MAX}명 · 잠재력은 영입 후 공개</p>
      <div style="overflow:auto"><table>${playerHead('<th></th>')}${fa.map((p, i) => playerRow(p, i, { sign: true, scout: true })).join('') || '<tr><td class="dim">남은 FA 없음</td></tr>'}</table></div></div>
      ${clubMarket()}`;
  }
  function clubMarket() {
    const st = app.st, me = human(), f = app.mkRole || 'all';
    const ps = st.teams.filter(t => t !== me && !t.human).flatMap(t => t.roster.map(id => st.players[id]))
      .filter(p => f === 'all' || p.role === f).sort((a, b) => G.overall(b) - G.overall(a));
    return `<div class="panel"><h2>다른 구단 선수</h2>
      <details class="help"><summary>규칙</summary><p>이적료는 판매 구단이 받습니다. 계약이 많이 남았거나 21세 이하면 비싸고, 주전은 더 비쌉니다. 간판 선수, 원클럽맨 특성 선수, 5명뿐인 팀의 선수는 팔지 않습니다. 영입하면 계약 2시즌.</p></details>
      <div class="row" style="margin-bottom:8px">${[['all', '전체'], ...Object.keys(G.ROLES).map(r => [r, roleLabel(r)])].map(([k, l]) => `<button class="${f === k ? 'primary' : ''}" data-act="mkRole" data-id="${k}">${l}</button>`).join('')}</div>
      <div style="overflow:auto"><table>${playerHead('<th>이적료</th>')}${ps.map((p, i) => playerRow(p, i, { club: true })).join('')}</table></div></div>`;
  }
  // ---------- 선수 상세 ----------
  function playerCard(p) {
    const st = app.st, me = human(), mine = p.teamId === me.id, tm = p.teamId && G.team(st, p.teamId);
    const s = p.season || { games: 0, k: 0, d: 0, a: 0, mvp: 0 }, c = p.career || { seasons: 0, games: 0, k: 0, d: 0, a: 0, mvp: 0 };
    const kda = x => ((x.k + x.a) / Math.max(1, x.d)).toFixed(2);
    const titles = (st.honors || []).filter(h => h.mvp === p.id).length;
    const ms = Object.entries(p.mastery).sort((a, b) => b[1] - a[1]);
    const hrec = id => { const r = s.h && s.h[id]; return r ? `${r[1]}승 ${r[0] - r[1]}패` : ''; };
    const top = ms[0] && G.HERO_BY_ID[ms[0][0]];
    let action = '';
    if (mine) action = `<button class="danger" data-act="release" data-id="${p.id}">${app.confirmRelease === p.id ? `정말 방출할까요? 위약금 ${G.releaseFee(p)}G · 한 번 더 누르기` : `방출 (위약금 ${G.releaseFee(p)}G)`}</button>${(p.contract ?? 2) <= 1 ? ` <button data-act="resign" data-id="${p.id}" ${human().budget >= G.resignFee(p) ? '' : 'disabled'}>재계약 ${G.resignFee(p)}G · 새 주급 ${G.salaryOf(p)}${human().budget >= G.resignFee(p) ? '' : ' · 예산 부족'}</button>` : ''}`;
    else if (!p.teamId) action = `<button class="primary" data-act="sign" data-id="${p.id}" ${G.marketOpen(app.st) ? '' : 'disabled'}>영입 ${G.signFee(p)}G</button>`;
    else { const no = G.transferBlock(st, me, p); action = no ? `<span class="dim">${esc(no)}</span>` : `<button class="primary" data-act="buy" data-id="${p.id}" ${G.marketOpen(app.st) ? '' : 'disabled'}>이적 제안 ${G.transferFee(p, app.st).toLocaleString()}G · 계약 시 주급 ${G.salaryOf(p)}</button>`; }
    return `<div class="sys-ov pl-ov" data-act="closeOv"><div class="panel pcard" data-stop="1">
      <button class="pc-x" data-act="closeOv" title="닫기 (Esc)">✕</button>
      <div class="pc-head" style="--rc:${G.ROLE_COLOR[p.role] || '#888'}"><div class="pc-stage">${top ? unitPic(top, 3) : ''}</div>
        <div class="pc-id"><h2>${esc(p.name)} ${ovr(G.overall(p))}</h2>
          <p>${roleBadge(p.role)} <span class="dim">${p.age}세 · ${tm ? `${crest(tm, 16, true)}${esc(tm.name)}` : p.retired ? '은퇴' : '자유계약'}</span></p>
          <p class="dim">주급 <b class="gold">${p.salary}G</b>${p.teamId ? ` · 계약 ${(p.contract ?? 2) <= 1 ? '<span class="red">올해까지</span>' : `${p.contract}시즌 남음`}` : ''}</p>
          <div>${traitTags(p) || '<span class="dim">특성 없음</span>'}</div></div></div>
      <div class="pc-grid"><div>
        <h3>능력치</h3><table class="pc-stats">
          <tr><td>피지컬</td><td>${sbar(p.mech)}</td></tr><tr><td>판단력</td><td>${sbar(p.sense)}</td></tr><tr><td>팀워크</td><td>${sbar(p.team)}</td></tr>
          <tr><td>잠재력</td><td>${mine ? sbar(Math.max(p.potential, G.overall(p))) : '<span class="dim">? 영입 후 공개</span>'}</td></tr><tr><td>컨디션</td><td>${sbar(p.condition)}</td></tr></table>
        ${(p.traits || []).length ? `<h3>특성</h3>${p.traits.map(k => G.TRAITS[k] ? `<p><b class="${G.TRAITS[k].bad ? 'red' : 'gold'}">${G.TRAITS[k].bad ? '▼ 단점 ' : ''}${G.TRAITS[k].label}</b> <span class="dim">${G.TRAITS[k].desc}</span></p>` : '').join('')}` : ''}
        <h3>기록</h3><table class="pc-rec"><tr><th></th><th>경기</th><th>K/D/A</th><th>KDA</th><th>MVP</th></tr>
          <tr><td>이번 시즌</td><td>${s.games}</td><td>${s.k}/${s.d}/${s.a}</td><td>${kda(s)}</td><td>${s.mvp}</td></tr>
          <tr><td>통산${c.seasons ? ` <span class="dim">${c.seasons}시즌</span>` : ''}</td><td>${c.games + s.games}</td><td>${c.k + s.k}/${c.d + s.d}/${c.a + s.a}</td><td>${kda({ k: c.k + s.k, d: c.d + s.d, a: c.a + s.a })}</td><td>${c.mvp + s.mvp}</td></tr></table>
        ${titles ? `<p class="gold">결승 MVP ${titles}회</p>` : ''}
        ${(() => { const aw = (app.st.awards || []).flatMap(a => [['mvp', '올해의 선수'], ['rookie', '신인왕'], ['kills', '최다 처치']].filter(([k]) => a[k] && a[k].id === p.id).map(([, l]) => `시즌 ${a.season} ${l}`)); return (p.hof ? '<p class="gold"><b>명예의 전당</b></p>' : '') + (aw.length ? `<p class="gold">${aw.join(' · ')}</p>` : ''); })()}
      </div><div>
        <h3>영웅 숙련 <span class="dim" style="font-size:11px">이번 시즌 전적</span></h3>
        <div class="pc-heroes">${ms.map(([id, v]) => { const h = G.HERO_BY_ID[id]; return h ? `<div class="pc-h">${glyph(h, 26)}<span class="pc-hn">${h.name}</span><span class="statbar" style="width:70px"><i style="width:${v}%;background:${G.ROLE_COLOR[h.role]}"></i></span><b>${Math.round(v)}</b><span class="dim">${hrec(id)}</span></div>` : ''; }).join('')}</div>
      </div></div>
      <div class="row" style="margin-top:12px;justify-content:flex-end;align-items:center;gap:8px">${action}<button data-act="closeOv">닫기</button></div>
    </div></div>`;
  }

  // ---------- 리그 ----------
  function tabLeague() {
    const st = app.st;
    const vd = viewDiv(st), inV = ([a]) => !G.isSplit(st) || G.divOf(G.team(st, a)) === vd;
    const sched = st.schedule.map((wk, wi) => `<tr><td class="${G.isPlayoffWeek(st, wi) ? 'gold' : 'dim'}">${weekLabel(st, wi)}</td>${wk.filter(inV).map(([a, b]) => {
      const r = st.results.filter(r => r.season === st.season && (r.phase || 'spring') === G.phaseOf(st) && r.week === wi && r.a === a && r.b === b).pop();
      const ta = G.team(st, a), tb = G.team(st, b);
      const nm = (t) => `${crest(t, 16, true)}<span style="color:${t.color}">${esc(t.name)}</span>`;
      return `<td>${r ? (r.winner === a ? `<b>${nm(ta)}</b>` : nm(ta)) + ` <span class="dim">${r.series ? `세트 ${r.series[0]}:${r.series[1]}` : `${r.score[0]}:${r.score[1]}`}</span> ` + (r.winner === b ? `<b>${nm(tb)}</b>` : nm(tb)) : nm(ta) + ' <span class="dim">vs</span> ' + nm(tb)}</td>`;
    }).join('')}</tr>`).join('');
    const maxG = Math.max(0, ...Object.values(st.players).map(p => p.season.games)), minG = Math.max(1, Math.ceil(maxG / 3));
    const ps = Object.values(st.players).filter(p => p.teamId && !p.foreign && p.season.games >= minG)
      .sort((a, b) => (b.season.k + b.season.a) / Math.max(1, b.season.d) - (a.season.k + a.season.a) / Math.max(1, a.season.d)).slice(0, 10);
    const mine = st.results.filter(r => r.season === st.season && (r.a === human().id || r.b === human().id)).slice(-10).reverse();
    return standingsPanel() + honorsPanel() + recordsPanel() + (mine.length ? `<div class="panel"><h2>우리 경기 다시보기</h2>${resultsList(mine)}</div>` : '') + `<div class="panel"><h2>${G.isSplit(st) ? G.DIV_NAMES[vd] + ' ' : ''}일정</h2><div style="overflow:auto"><table>${sched}</table></div></div>
      <div class="panel"><h2>KDA 상위 선수 <span class="dim" style="font-size:12px">${minG}경기 이상</span></h2><table><tr><th>선수</th><th>구단</th><th>경기</th><th>K/D/A</th><th>KDA</th><th>MVP</th></tr>
      ${ps.length ? '' : '<tr><td colspan="6" class="dim">첫 경기가 끝나면 집계됩니다.</td></tr>'}${ps.map(p => `<tr><td><a class="pname" data-act="player" data-id="${p.id}">${esc(p.name)}</a></td><td>${esc(G.team(st, p.teamId).name)}</td><td>${p.season.games}</td><td>${p.season.k}/${p.season.d}/${p.season.a}</td><td>${((p.season.k + p.season.a) / Math.max(1, p.season.d)).toFixed(2)}</td><td>${p.season.mvp}</td></tr>`).join('')}</table></div>`;
  }

  // ---------- 영웅 도감 ----------
  function tabHeroes() {
    const R = G.ROLES, st = app.st, hs = G.heroStats(st, st.season), patch = st.patch || {};
    const games = st.results.filter(r => r.season === st.season).length;
    const card = h => { const o = hs[h.id], wr = o.picks ? Math.round(o.wins / o.picks * 100) : null, pm = patch[h.id];
      return `<div class="hcard" style="--rc:${G.ROLE_COLOR[h.role]}"><div class="hc-stage">${unitPic(h, 3)}</div>
        <div class="hc-body"><div><b>${h.name}</b> <span class="dim">${h.title || ''}</span></div><div class="rl">${skillText(h)}</div>${statLine(h)}
        <div class="hc-st"><span>픽 <b>${o.picks}</b></span><span>밴 <b>${o.bans}</b></span><span>승률 <b>${wr === null ? '-' : wr + '%'}</b></span>${pm ? `<span class="${pm > 1 ? 'green' : 'red'}">패치 ×${pm}</span>` : ''}</div></div></div>`; };
    const byRole = Object.keys(R).map(r => `<h3>${roleBadge(r)} ${G.HEROES.filter(h => h.role === r).length}명</h3>
      <div class="hgrid">${G.HEROES.filter(h => h.role === r).map(card).join('')}</div>`).join('');
    const statRows = G.HEROES.slice().sort((a, b) => (hs[b.id].picks + hs[b.id].bans) - (hs[a.id].picks + hs[a.id].bans)).map(h => {
      const o = hs[h.id], wr = o.picks ? Math.round(o.wins / o.picks * 100) : null, pm = patch[h.id];
      return `<tr><td>${glyph(h, 24)} <b>${h.name}</b> <span class="dim" style="font-size:12px">${h.title || ''}</span></td><td>${roleBadge(h.role)}</td><td>${o.picks}</td><td>${o.bans}</td><td>${wr === null ? '-' : wr + '%'}</td><td>${pm ? `<span class="${pm > 1 ? 'green' : 'red'}">×${pm}</span>` : '-'}</td></tr>`;
    }).join('');
    return `<div class="panel"><h2>영웅 도감 <span class="dim" style="font-size:12px">${G.HEROES.length}명 · 시즌 ${st.season} ${games}경기 기준</span></h2>${byRole}
      <details class="help"><summary>픽·밴 순위표</summary><p class="dim">밸런스 패치는 봄·여름 정규 시즌 중간(5주차)과 비시즌에 있습니다. 표본이 충분한 영웅 중 승률이 높으면 너프, 낮으면 버프하고, 폭은 승률이 벗어난 만큼(3~12%)이고 공격·스킬 위력, 체력, 스킬 대기시간, 기절 시간에 함께 걸립니다.</p>
      <table><tr><th>영웅</th><th>역할</th><th>픽</th><th>밴</th><th>승률</th><th>패치</th></tr>${statRows}</table></details></div>`;
  }

  // ---------- 밴픽 ----------
  // 플레이오프 3판 2선승: 세트 사이에 상태를 들고 있는다
  function seriesFor(mm, auto) {
    if (!G.isPlayoffWeek(app.st)) { app.st.series = null; return null; }
    const key = `${app.st.season}-${app.st.week}-${mm.a.id}-${mm.b.id}`;
    if (!app.st.series || app.st.series.key !== key) app.st.series = { key, wins: [0, 0], set: 1, auto };
    app.st.series.auto = auto;
    return app.st.series;
  }
  const setSalt = () => app.st.series && app.st.series.set > 1 ? 's' + app.st.series.set : '';
  // 경기를 시작한 뒤 새로고침해도 결과를 무를 수 없게, 시작한 경기의 명단·시드를 저장해 둔다
  const lockKey = mm => `${app.st.season}-${app.st.week}-${mm.a.id}-${mm.b.id}-${app.st.series ? app.st.series.set : 1}`;
  function resumeLocked(mm) {
    const L = app.st.lockedMatch; if (!L || L.key !== lockKey(mm)) return false;
    const me = human(), opp = mm.side === 0 ? mm.b : mm.a;
    app.draft = { d: G.newDraft(), side: mm.side, a: mm.a, b: mm.b, me, opp, rng: G.makeRng(1) };
    startMatch({ a: L.sa, b: L.sb }, L.seed, L.tac || []); app.flash = ''; if (app.match) { app.match.resumed = true; render(); } return true;
  }
  function startDraft() {
    const mm = myMatch(); if (!mm) return;
    seriesFor(mm, false);
    if (resumeLocked(mm)) return;
    const me = human(), opp = mm.side === 0 ? mm.b : mm.a;
    app.draft = { d: G.newDraft(), side: mm.side, a: mm.a, b: mm.b, me, opp, rng: G.weekRng(app.st, 'draft' + mm.a.id + mm.b.id + setSalt() + 't' + (app.st.draftTry = (app.st.draftTry || 0) + 1)), done: false }; save(); // 다시 들어오면 AI 밴픽도 달라짐(나갔다 들어와 정찰 방지)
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
    if (!hv) return '<span class="tt-empty">—</span>';
    const myStarters = G.starters(app.st, app.draft.me);
    const D = app.draft, mine = D.d.picks[D.side], oppSt = G.starters(app.st, D.opp);
    let who = '';
    const banPhase = G.DRAFT_ORDER[D.d.step] && G.DRAFT_ORDER[D.d.step][0] === 'ban';
    if (!banPhase && !mine.includes(hv.id) && mine.length < 5) { const picks = [...mine, hv.id], as = G.bestAssign(myStarters, picks), p = app.st.players[as[picks.length - 1]], m = p ? Math.round(G.mastery(p, hv.id)) : 0;
      who = p ? `<div class="tt-who">맡을 선수 <b>${esc(p.name)}</b> <span class="dim">${roleLabel(p.role)}</span> 숙련 <b class="${m < 40 ? 'red' : m >= 65 ? 'green' : ''}">${m}</b>${m < 40 ? ' <span class="red">· 손에 익지 않은 영웅</span>' : ''}</div>` : ''; }
    const oppMain = oppSt.filter(p => G.mastery(p, hv.id) >= 60).map(p => `${esc(p.name)} <b>${Math.round(G.mastery(p, hv.id))}</b>`);
    return `<div class="tt-in">${unitPic(hv, 2)}<div><b style="font-size:15px">${hv.name}</b> <span class="dim">${hv.title || ''} · ${roleLabel(hv.role)}</span><div style="margin:4px 0">${skillText(hv)}</div>${statLine(hv)}${who}
      ${oppMain.length ? `<div class="tt-who"><span class="red">상대 주력</span> ${oppMain.join(' · ')}</div>` : ''}</div></div>`;
  }
  function renderDraft() {
    const D = app.draft, d = D.d, step = G.DRAFT_ORDER[d.step];
    if (!D.scrolled) { D.scrolled = true; window.scrollTo(0, 0); }
    const taken = G.draftTaken(d);
    const myStarters = G.starters(app.st, D.me);
    const teams = [D.a, D.b];
    const sidePanel = (s) => {
      const t = teams[s], picks = d.picks[s], bans = d.bans[s];
      const activePick = step && step[0] === 'pick' && step[1] === s ? picks.length : -1;
      const st5 = G.starters(app.st, t), asg = picks.length ? G.bestAssign(st5, picks) : [];
      const roster = `<div class="d-roster">${st5.map(p => { const k = asg.indexOf(p.id), got = k >= 0 && G.HERO_BY_ID[picks[k]]; return `<div class="dr ${got ? 'used' : ''}"><span class="dr-n">${esc(p.name)} <i>${roleLabel(p.role)}</i>${got ? ` <b class="dr-got">→ ${got.name}</b>` : ''}</span><span class="dr-h">${G.topHeroes(p, 3).map(([id, v]) => { const h = G.HERO_BY_ID[id]; return `<span class="${taken.has(id) ? 'gone' : ''}" title="${h.name} 숙련 ${Math.round(v)}">${glyph(h, 20)}<b>${Math.round(v)}</b></span>`; }).join('')}</span></div>`; }).join('')}</div>`;
      return `<div class="side ${s ? 'red' : 'blue'}"><h3 style="color:${SIDE_COLORS[s]}">${esc(t.name)}${t === D.me ? ' <span class="tag">우리</span>' : ''}</h3>
        <div class="bans">${[0, 1].map(i => `<div class="ban ${bans[i] && D.lastBan === s + ':' + i ? 'stamped' : ''}">${bans[i] ? glyph(G.HERO_BY_ID[bans[i]], 32) : ''}</div>`).join('')}</div>
        ${[0, 1, 2, 3, 4].map(i => { const h = picks[i] && G.HERO_BY_ID[picks[i]]; return `<div class="slot ${h ? 'filled' : ''} ${i === activePick ? 'active' : ''} ${h && D.lastLock === s + ':' + i ? 'locked' : ''}" style="--rc:${h ? G.ROLE_COLOR[h.role] : 'transparent'}">${h ? unitPic(h, 2, s === 1) + `<div><b>${h.name}</b><div class="role-l">${roleLabel(h.role)}</div>${(() => { const p = app.st.players[asg[i]]; if (!p) return ''; const m = Math.round(G.mastery(p, h.id)); return `<div class="slot-p">${esc(p.name)} <b class="${m < 40 ? 'red' : m >= 65 ? 'green' : ''}">${m}</b></div>`; })()}</div>` : '<span class="sn">' + (i + 1) + '</span>'}</div>`; }).join('')}
      ${roster}</div>`;
    };
    const myTurn = step && step[1] === D.side;
    const turnText = (app.st.series ? `${weekLabel(app.st)} ${app.st.series.set}세트 (${app.st.series.wins[D.side]}:${app.st.series.wins[1 - D.side]}) · ` : '') + (!step ? '밴픽 완료' : `${myTurn ? '우리' : '상대'} ${step[0] === 'ban' ? '밴' : '픽'}`);
    const rf = app.draftRole || 'all';
    // 순서 트랙: 밴 4칸 + 픽 10칸, 지나간 칸에는 고른 영웅
    const cnt = { ban: [0, 0], pick: [0, 0] };
    const track = G.DRAFT_ORDER.map(([k, s], i) => { const hid = (k === 'ban' ? d.bans : d.picks)[s][cnt[k][s]++], h = hid && G.HERO_BY_ID[hid];
      return `<i class="tk ${s ? 'r' : 'b'} ${k} ${i === d.step ? 'now' : ''} ${i < d.step ? 'done' : ''}">${h ? `<img src="${G.HERO_IMG_DIR || 'img/heroes/'}${h.id}.webp" alt="">` : k === 'ban' ? '밴' : '픽'}</i>`; }).join('');
    const banTurn = myTurn && step[0] === 'ban'; // 우리 밴 차례엔 숫자 = 상대 선수의 최고 숙련
    const pool = G.HEROES.filter(h => rf === 'all' || h.role === rf).map(h => {
      const mine = d.picks[D.side], best = (() => { if (mine.length >= 5 || mine.includes(h.id)) return Math.max(...myStarters.map(p => G.mastery(p, h.id))); const picks = [...mine, h.id], p = app.st.players[G.bestAssign(myStarters, picks)[picks.length - 1]]; return p ? G.mastery(p, h.id) : 0; })(), oppBest = Math.max(...G.starters(app.st, D.opp).map(p => G.mastery(p, h.id)));
      return `<div class="hero ${taken.has(h.id) ? 'taken' : ''}" data-hero="${h.id}" style="--rc:${G.ROLE_COLOR[h.role]}">
        <span class="ms ${(banTurn ? oppBest : best) >= 70 ? 'hi' : ''}">${Math.round(banTurn ? oppBest : best)}</span>${oppBest >= 65 ? '<span class="om" title="상대 주력 영웅">◆</span>' : ''}${glyph(h, 48)}<div class="nm">${h.name}</div><div class="rl">${roleLabel(h.role)}</div><span class="rk" aria-hidden="true">${roleLabel(h.role)[0]}</span></div>`;
    }).join('');
    $app.innerHTML = `<div class="wrap"><div class="draft">
      ${sidePanel(0)}
      <div><div class="dhead"><button class="d-leave" data-act="leaveDraft" title="Esc">← 나가기</button><div class="turn ${myTurn ? 'mine' : ''} ${step ? (step[1] ? 'r' : 'b') : ''}">${turnText}</div><div class="track">${track}</div></div>
        <div class="dfilt">${[['all', '전체'], ...Object.keys(G.ROLES).map(r => [r, roleLabel(r)])].map(([k, l]) => `<button class="${rf === k ? 'on' : ''}" data-act="dRole" data-id="${k}">${l}</button>`).join('')}<span class="dim">${banTurn ? '<b>밴 차례</b>: 숫자 = 상대 선수 중 그 영웅을 가장 잘 다루는 숙련' : '숫자 = 지금 고르면 맡을 우리 선수의 숙련'}(25 = 거의 안 해 본 영웅) · <span class="red">◆</span> 상대 주력 · 포지션은 출전 제약이 아님</span></div>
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
        <div class="lu-m"><i style="width:${m}%;${m < 40 ? 'background:var(--red)' : ''}"></i></div><span class="${m < 40 ? 'red' : 'dim'}" style="font-size:11px">숙련 ${m}${m < 40 ? ' · 손에 익지 않음' : ''}</span></div>`;
    }).join('');
    const dup = new Set(D.assign).size !== D.assign.length;
    $app.innerHTML = `<div class="wrap assign">
      <div class="panel"><h2>출전 명단</h2><div class="lineup">${cards}</div>${dup ? '<p class="red">한 선수가 두 영웅을 맡을 수 없습니다.</p>' : ''}
        <div class="opp"><span class="dim">상대</span> ${opp.map(h => unitPic(h, 1, true) + `<span class="dim" style="margin-right:10px">${h.name}</span>`).join('')}</div></div>
      <div class="panel"><h2>전술</h2><div class="tacs">
        ${Object.entries(G.TACTICS).map(([k, t]) => `<label class="tac"><input type="radio" name="tactic" value="${k}" ${D.tactic === k ? 'checked' : ''}><b>${t.label}</b><span class="dim">${t.desc}</span></label>`).join('')}</div>
        <div class="row" style="margin-top:12px"><button data-act="leaveDraft" title="Esc">← 나가기 (밴픽 취소)</button><span class="spacer"></span><button class="primary big" data-act="startMatch" ${dup ? 'disabled' : ''}>경기 시작 ▶</button></div>
      </div></div>`;
  }

  // ---------- 경기 ----------
  // 상대 전술은 실시간 경기에서 1분(600틱) 뒤에 드러남. 다시보기는 처음부터 공개
  const TAC_REVEAL = 600;
  const tacLabel = (M, s) => { const hide = !M.replay && app.draft && s !== app.draft.side && M.sim.tick < TAC_REVEAL; return hide ? '전술 ?' : G.TACTICS[M.sim.teams[s].spec.tactic].label; };
  function startMatch(specs, lockedSeed, lockedTac) {
    const D = app.draft;
    const seed = lockedSeed ?? (G.weekRng(app.st, 'match' + D.a.id + D.b.id + setSalt())() * 1e9 >>> 0);
    let sa, sb;
    if (specs) ({ a: sa, b: sb } = specs);
    else {
      const mySpec = G.buildSpec(app.st, D.me, D.myPicks, D.assign, D.tactic, D.d.bans[D.side]);
      const oppPlayers = G.starters(app.st, D.opp), oppPicks = D.d.picks[1 - D.side];
      const oppSpec = G.buildSpec(app.st, D.opp, oppPicks, G.bestAssign(oppPlayers, oppPicks), G.aiTactic(oppPicks, D.rng, D.me.lastTac), D.d.bans[1 - D.side]);
      [sa, sb] = D.side === 0 ? [mySpec, oppSpec] : [oppSpec, mySpec];
      D.me.tactic = D.tactic;
    }
    if (!app.online && !lockedTac) { app.st.lockedMatch = { key: lockKey({ a: D.a, b: D.b }), sa, sb, seed, tac: [] }; save(); }
    app.match = { sim: new G.Sim(sa, sb, seed, { tacticLog: lockedTac || [], react: 1 - D.side }), sa, sb, seed, speed: G.SETTINGS.speed || 2, acc: 0, last: performance.now(), raf: 0, applied: false, fx: Object.assign(G.newMatchFx(), { sfx: true }), intro: { until: performance.now() + 2600, dur: 2600, specs: [sa, sb], hide: 1 - D.side } };
    app.screen = 'match'; render(); loop();
  }
  function loop() {
    const M = app.match; if (!M || app.screen !== 'match') return;
    const now = performance.now(), dt = Math.min(100, now - M.last); M.last = now;
    const playing = !(M.intro && now < M.intro.until);
    const slow = M.fx && now < M.fx.slowUntil ? 0.3 : 1;
    if (playing && !M.sim.ended && !M.paused) {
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
    if (G.SFX && good !== null) G.SFX.play(good ? 'win' : 'lose');
  }
  function renderMatch() {
    const M = app.match, sim = M.sim;
    $app.innerHTML = `<div class="wrap match">
      <div class="score">
        <div class="tn" style="color:${SIDE_COLORS[0]}">${!M.replay && app.draft && app.draft.side === 0 ? '<span class="us-tag">우리</span>' : ''}${crest(teamOf(M.sa.name, 0), 32)}${esc(M.sa.name)} <span class="dim tac-l" data-side="0" style="font-size:12px;text-shadow:none">${tacLabel(M, 0)}</span></div>
        <div><div class="mid" id="mScore"></div><div class="clock" id="mClock"></div></div>
        <div class="tn" style="color:${SIDE_COLORS[1]}"><span class="dim tac-l" data-side="1" style="font-size:12px;text-shadow:none">${tacLabel(M, 1)}</span> ${esc(M.sb.name)}${crest(teamOf(M.sb.name, 1), 32)}${!M.replay && app.draft && app.draft.side === 1 ? '<span class="us-tag">우리</span>' : ''}</div>
      </div>
      <div class="cv-wrap"><canvas id="cv" width="${G.MAP.W}" height="${130 * 3}"></canvas>
        <div class="pause-ov" id="pauseOv" hidden><div class="panel"><h2>일시정지</h2>
          ${[['sound', '효과음'], ['shake', '화면 흔들림'], ['flash', '화면 번쩍임'], ['nums', '피해 숫자'], ['names', '선수 이름표']].map(([k, l]) => `<label class="tg"><input type="checkbox" data-set="${k}" ${G.SETTINGS[k] ? 'checked' : ''}><span><b>${l}</b></span></label>`).join('')}
          <div class="row" style="margin-top:12px"><button class="primary" data-act="pause">계속 ▶</button><button data-act="skip">결과로 건너뛰기</button></div></div></div></div>
      ${M.resumed ? '<div class="resumed">중단됐던 경기입니다. 그때까지 내린 감독 지시대로 처음부터 다시 재생되며, 이 경기에서는 지시를 더 바꿀 수 없습니다.</div>' : ''}
      <div class="row ctl" style="margin:10px 0">
        ${[1, 2, 4, 8].map(s => `<button data-speed="${s}" class="${M.speed === s ? 'primary' : ''}">${s}배속</button>`).join('')}
        <button data-act="pause">일시정지 Ⅱ</button><button data-act="skip">결과로 건너뛰기</button><span class="dim legend" title="선수 칸 설명">★ 아이템 단계 · 초상화 위 숫자 = 부활까지 남은 초 · 전장에 뜨는 숫자 = 피해량</span><span class="spacer"></span>
        ${!M.replay && app.draft ? `<span class="dim">감독 지시:</span> ${Object.entries(G.TACTICS).map(([k, x]) => `<button data-livetac="${k}" title="${x.desc}" class="${M.sim.teams[app.draft.side].spec.tactic === k ? 'primary' : ''}" ${M.resumed ? 'disabled' : ''}>${x.label}</button>`).join('')}` : ''}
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
    document.querySelectorAll('.tac-l').forEach(el => { const v = tacLabel(M, +el.dataset.side); if (el.textContent !== v) el.textContent = v; });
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
    const rec = app.st.results[i]; if (!rec || !rec.specA || rec.mini) return;
    app.match = { sim: G.replaySim(rec), sa: rec.specA, sb: rec.specB, seed: rec.seed, speed: 4, acc: 0, last: performance.now(), raf: 0, applied: false, replay: true, fx: Object.assign(G.newMatchFx(), { sfx: true }), intro: { until: performance.now() + 2000, dur: 2000, specs: [rec.specA, rec.specB] } };
    app.screen = 'match'; render(); loop();
  }
  function finishMatch() {
    const M = app.match; if (M.applied) return; M.applied = true;
    if (M.replay) {
      const res = M.sim.result();
      document.getElementById('mResult').innerHTML = `<div class="result flash"><h2>${esc(res.winner === 0 ? M.sa.name : M.sb.name)} 승리 <span class="dim" style="font-size:12px">${res.reason} · ${(res.ticks / G.TPS / 60).toFixed(1)}분</span></h2><button class="primary" data-act="toHome">돌아가기</button>${statsTable(res, M.sa, M.sb)}</div>`;
      drawMatch(true); return;
    }
    const D = app.draft, res = M.sim.result(), S = app.st.series;
    delete app.st.lockedMatch;
    if (!S || S.set === 1) app.weekBefore = app.st.weekBefore = snapWeek();
    if (S) S.wins[res.winner]++;
    const rec = G.applyResult(app.st, D.a, D.b, res, M.sa, M.sb, M.seed, S ? { set: S.set, series: [...S.wins] } : null);
    const need = Math.ceil(G.seriesBest(app.st) / 2), more = S && S.wins[0] < need && S.wins[1] < need;
    let others = [];
    if (more) { S.set++; save(); }
    else { others = playOtherMatches(); G.endWeek(app.st); makeReport(app.weekBefore || app.st.weekBefore || snapWeek(), rec); app.st.series = null; delete app.st.weekBefore; save(); }
    const won = rec.winner === D.me.id;
    const serTxt = S ? `<div class="rs-set">세트 ${S.wins[D.side]} : ${S.wins[1 - D.side]}${more ? '' : (S.wins[D.side] > S.wins[1 - D.side] ? ' · 시리즈 승리' : ' · 시리즈 패배')}</div>` : '';
    const mvp = rec.mvp ? app.st.players[rec.mvp] : null;
    const tn = id => { const t = G.team(app.st, id); return `${crest(t, 16, true)}<span style="color:${t.color}">${esc(t.name)}</span>`; };
    document.querySelector('.wrap.match')?.classList.add('over');
    document.getElementById('mResult').innerHTML = `<div class="result flash ${won ? 'win' : 'lose'}">
      <div class="rs-head"><div class="rs-big">${won ? '승리' : '패배'}${serTxt}</div>
        <div class="rs-sc"><div><span class="rs-lab">우리</span><b style="color:${SIDE_COLORS[D.side]}">${res.teams[D.side].kills}</b> : <b style="color:${SIDE_COLORS[1 - D.side]}">${res.teams[1 - D.side].kills}</b><span class="rs-lab">상대</span></div><span>킬 · ${res.reason} · ${rec.minutes}분 · 포탑 ${res.teams[D.side].towers} : ${res.teams[1 - D.side].towers}</span></div>
        ${more ? `<button class="primary" data-act="nextSet">${S.set}세트 ${S.auto ? '진행' : '밴픽'} ▶</button>` : '<button class="primary" data-act="toHome">계속 ▶</button>'}</div>
      <div class="rs-body">${mvp ? mvpCard(mvp, res) : '<div></div>'}
        ${matchNotes(res, D.side, M.sa, M.sb)}<div class="rs-others" ${more ? 'hidden' : ''}><h3>같은 주 다른 경기</h3>${more ? '' : others.map(r => `<p>${tn(r.a)} <span class="dim">${r.series ? `세트 ${r.series[0]} : ${r.series[1]}` : `${r.score[0]} : ${r.score[1]}`}</span> ${tn(r.b)} <span class="dim">· ${G.team(app.st, r.winner).name} 승</span></p>`).join('') || '<p class="dim">없음</p>'}</div></div>
      ${statsTable(res, M.sa, M.sb)}</div>`;
    drawMatch(true); { const el = document.getElementById('mResult'); window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + window.scrollY - 12), behavior: 'smooth' }); }
  }
  function playOtherMatches() {
    const st = app.st, me = human(), out = [];
    for (const [a, b] of G.thisWeekMatches(st)) {
      if (a === me.id || b === me.id) continue;
      out.push(G.playFixture(st, G.team(st, a), G.team(st, b)));
    }
    return out;
  }
  function autoMatch() {
    const mm = myMatch(); if (!mm) return;
    seriesFor(mm, true);
    if (resumeLocked(mm)) { app.match.speed = 8; return render(); }
    const st = app.st, rng = G.weekRng(st, 'auto' + mm.a.id + mm.b.id + setSalt());
    const specs = G.autoMatchSpecs(st, mm.a, mm.b, rng);
    const me = human(), opp = mm.side === 0 ? mm.b : mm.a;
    app.draft = { d: specs.draft, side: mm.side, a: mm.a, b: mm.b, me, opp, rng };
    startMatch(specs);
    app.match.speed = 8; render();
  }

  // ---------- 이벤트 ----------
  $app.addEventListener('click', e => {
    const b = e.target.closest('[data-act],[data-tab],[data-hero],[data-speed],[data-livetac]'); if (!b) return;
    if (b.dataset.tab) { app.tab = b.dataset.tab; if (app.tab === 'training' && app.st && app.st.guide && !app.st.guide.train) { app.st.guide.train = true; save(); } return render(); }
    if (b.dataset.hero) return humanDraft(b.dataset.hero);
    if (b.dataset.livetac) {
      const M = app.match; if (!M || M.replay || M.resumed || !app.draft) return;
      const c = M.sim.setTactic(app.draft.side, b.dataset.livetac);
      if (app.st.lockedMatch && !app.online) { (app.st.lockedMatch.tac = app.st.lockedMatch.tac || []).push(c); save(); } // 새로고침해도 같은 지시가 그대로 재생되게
      document.querySelectorAll('[data-livetac]').forEach(x => x.classList.toggle('primary', x === b));
      return;
    }
    if (b.dataset.speed) { app.match.speed = +b.dataset.speed; document.querySelectorAll('[data-speed]').forEach(x => x.classList.toggle('primary', x === b)); return; }
    const act = b.dataset.act, id = b.dataset.id, t = app.st && human();
    // 되돌릴 수 없는 결정은 두 번 눌러 확정(6초 안에 같은 버튼). 다른 곳을 누르거나 시간이 지나면 풀린다
    const SELF_ARM = ['release', 'closeNow', 'leaveLeague', 'kick', 'giveOwner'];
    if (!SELF_ARM.includes(act) || Date.now() - (app.armAt || 0) > 6000) { app.confirmRelease = app.armClose = app.armLeave = app.armKick = app.armGive = null; app.armAt = 0; }
    if (act && ['sponsor', 'facUp', 'buy', 'sign', 'resign', 'leaveDraft'].includes(act)) {
      const k = id || '';
      if (!app.arm || app.arm.act !== act || app.arm.id !== k || Date.now() - app.arm.t > 6000) { app.arm = { act, id: k, t: Date.now() }; return render(); }
      app.arm = null;
    } else if (act || b.dataset.tab) app.arm = null;
    if (G.SFX) G.SFX.play(act === 'player' ? 'open' : ['sign', 'buy', 'facUp', 'sponsor'].includes(act) ? 'coin' : 'click');
    switch (act) {
      case 'new': {
        const ng = app.ng || {}, tm = ngTeam();
        if (loadSlot(ng.slot || 1) && !ng.ok) return;
        app.slot = ng.slot || 1; app.online = null; G.myTeamId = G.onlineUid = null;
        app.st = G.newLeague({ teamName: tm.name, teamColor: tm.color, mark: (ng.mark || '').trim() || undefined, shape: tm.shape, difficulty: ng.diff || 'normal' });
        app.ng = null; save(); app.screen = 'main'; app.tab = 'home'; return render();
      }
      case 'continue': return openSlot(latestSlot());
      case 'goMenu': app.screen = 'menu'; app.delArm = null; return render();
      case 'goScreen': app.back = app.screen === 'main' ? 'main' : 'menu'; app.screen = id; app.overlay = null; app.delArm = null; return render();
      case 'ngSet': { const k = b.dataset.k; app.ng[k] = k === 'slot' ? +id : id; if (k === 'slot') app.ng.ok = false; return render(); }
      case 'loadSlot': return openSlot(+id);
      case 'delSlot': if (app.delArm === +id) { try { localStorage.removeItem(SLOT_KEY(+id)); } catch (e) { /* 무시 */ } app.delArm = null; } else app.delArm = +id; return render();
      case 'setSpeed': G.SETTINGS.speed = +id; saveSettings(); return render();
      case 'player': app.overlay = 'player:' + id; return render();
      case 'closeOv': if (b.classList.contains('pl-ov') && e.target.closest('[data-stop]')) return; app.overlay = null; return render();
      case 'mkRole': app.mkRole = id; return render();
      case 'dRole': app.draftRole = id; return render();
      case 'trainSet': return doMove('train', { pid: id, focus: b.dataset.k });
      case 'trainHero': return doMove('train', { pid: id, focus: 'hero', hero: b.dataset.k });
      case 'buy': return doMove('buy', { pid: id }, () => { app.overlay = null; });
      case 'setBack': app.screen = app.back || 'menu'; return render();
      case 'sysMenu': app.overlay = app.overlay === 'sys' ? null : 'sys'; return render();
      case 'toMainMenu': save(); if (app.unwatch) { app.unwatch(); app.unwatch = null; } app.online = null; G.myTeamId = G.onlineUid = null; app.overlay = null; app.screen = 'menu'; return render();
      case 'pause': return togglePause();
      case 'toDraft': return startDraft();
      case 'autoMatch': return autoMatch();
      case 'leaveDraft': app.draft = null; app.screen = 'main'; app.tab = 'home'; return render();
      case 'nextSet': cancelAnimationFrame(app.match?.raf); app.match = null; window.scrollTo(0, 0); return app.st.series && app.st.series.auto ? autoMatch() : startDraft();
      case 'startMatch': return startMatch();
      case 'skip': { const M = app.match; M.intro = null; M.paused = false; const ov = document.getElementById('pauseOv'); if (ov) ov.hidden = true; while (!M.sim.ended) M.sim.step(); M.sim.events.length = 0; setOutro(M, performance.now() - 1400); drawMatch(true); return finishMatch(); }
      case 'toHome': window.scrollTo(0, 0); cancelAnimationFrame(app.match?.raf); app.match = null; app.draft = null; app.screen = 'main'; app.tab = 'home'; return render();
      case 'skipWeek': { const before = app.online ? null : snapWeek(); return doAct(st => { G.playWeek(st, human().id); G.endWeek(st); if (before) makeReport(before, null); }); }
      case 'closeReport': app.report = null; return render();
      case 'nextStage': app.report = null; window.scrollTo(0, 0); if (app.online) return hostStep(); return doAct(st => { if (st.splitOver) { G.nextStage(st); if (G.phaseOf(st) === 'summer') { app.opening = true; st.openingPending = true; } } });
      case 'newSeason': app.report = null; window.scrollTo(0, 0); if (app.online) return hostStep(); return doAct(st => { if (st.seasonOver) { G.newSeason(st); app.opening = true; st.openingPending = true; } });
      case 'skipToEnd': app.report = null; return doAct(st => { const me = G.humanTeam(st); let g = 0; while (g++ < 20 && !st.seasonOver && !G.isSplit(st)) { if ((st.schedule[st.week] || []).some(m => m.includes(me.id))) break; G.playWeek(st, me.id); G.endWeek(st); } });
      case 'closeGuide': if (app.st && app.st.guide) { app.st.guide.on = false; save(); } return render();
      case 'closeOpening': app.opening = false; if (app.st) { delete app.st.openingPending; save(); } window.scrollTo(0, 0); return render();
      case 'up': case 'down': return doMove('move', { pid: id, dir: act });
      case 'divView': app.divView = +b.dataset.d; return render();
      case 'closeCeleb': app.st.celebrated = (app.st.honors || []).length; app.celebSfx = false; save(); return render();
      case 'retryOnline': G.initOnline(); return render();
      case 'release': if (app.confirmRelease !== id) { app.confirmRelease = id; return render(); } app.confirmRelease = null; return doMove('release', { pid: id }, () => { app.overlay = null; });
      case 'sign': return doMove('sign', { pid: id });
      case 'replay': return startReplay(+b.dataset.i);
      case 'facUp': return doMove('facUp', { k: id });
      case 'resign': return doMove('resign', { pid: id });
      case 'sponsor': return doMove('sponsor', { i: +id });
      case 'ready': if (!app.online) return; return G.Online.send(app.online.id, 'ready', {}).catch(e => { app.flash = esc(e.message); render(); });
      case 'advance': return hostStep();
      case 'closeNow': if (app.armClose !== true) { app.armClose = true; return render(); } app.armClose = false; return G.Online.closeNow(app.online.id).then(() => { app.flash = '이번 주 준비를 마감했습니다. 이제 진행할 수 있습니다.'; render(); }, e => { app.flash = esc(e.message); render(); });
      case 'dlHours': app.dlHours = +id; return render();
      case 'teamColor': return doMove('color', { color: id });
      case 'leaveLeague': if (app.armLeave !== true) { app.armLeave = true; return render(); } app.armLeave = false; return G.Online.leave(app.online.id).then(() => { if (app.unwatch) app.unwatch(); app.unwatch = null; app.online = null; G.myTeamId = G.onlineUid = null; app.screen = 'menu'; app.flash = '리그에서 나왔습니다. 구단은 코치진이 맡습니다.'; render(); }, e => { app.flash = esc(e.message); render(); });
      case 'kick': if (app.armKick !== id) { app.armKick = id; return render(); } app.armKick = null; return G.Online.kick(app.online.id, id).then(() => { app.flash = '내보냈습니다. 다음 진행 때 그 구단은 코치진이 맡습니다.'; render(); }, e => { app.flash = esc(e.message); render(); });
      case 'giveOwner': if (app.armGive !== id) { app.armGive = id; return render(); } app.armGive = null; return G.Online.setOwner(app.online.id, id).then(() => { app.flash = '방장을 넘겼습니다.'; render(); }, e => { app.flash = esc(e.message); render(); });
      case 'takeOwner': return G.Online.setOwner(app.online.id, G.Online.uid()).then(() => { app.flash = '방장을 넘겨받았습니다. 이제 경기를 진행할 수 있습니다.'; render(); }, e => { app.flash = esc(e.message); render(); });
      case 'login': return G.Online.signIn().then(render, e => { app.flash = esc(e.message); render(); });
      case 'logout': return G.Online.signOut().then(render);
      case 'createLeague': {
        const name = (document.getElementById('teamName').value || '').trim() || '우리동네 FC';
        return G.Online.createLeague(name).then(openLeague, e => alertStart(e));
      }
      case 'joinLeague': {
        const name = (document.getElementById('teamName').value || '').trim();
        const code = (document.getElementById('joinCode').value || '').trim();
        if (!code) return alertStart(new Error('초대 코드를 입력하세요. 방장에게 받은 6자리 코드입니다.'));
        return G.Online.joinLeague(code, name).then(openLeague, e => alertStart(e));
      }
      case 'openLeague': return openLeague(id);
    }
  });
  const doAct = fn => act(fn);
  function alertStart(e) {
    const box = document.querySelector('.start .panel'); if (!box) return;
    box.querySelectorAll('p.start-err').forEach(x => x.remove()); // 이전 오류는 지운다
    const p = document.createElement('p'); p.className = 'red start-err'; p.setAttribute('role', 'alert'); p.textContent = e.message || String(e); box.appendChild(p);
  }
  // 온라인 리그 열기: 리그 문서·이번 주 행동·내 준비 내용을 구독해서 바뀔 때마다 화면 갱신
  function openLeague(id) {
    if (app.unwatch) app.unwatch();
    app.prep = null; app.prepLocal = null; app.seenActs = null; app.joinSent = false;
    app.unwatch = G.Online.watch(id, data => {
      const uid = G.Online.uid();
      if (!data.members.includes(uid)) { app.flash = '이 리그 멤버가 아닙니다. 초대 코드로 들어오세요.'; if (app.unwatch) app.unwatch(); app.unwatch = null; app.online = null; G.myTeamId = G.onlineUid = null; app.screen = 'online'; return render(); }
      app.online = { id, owner: data.owner, names: data.names, clock: data.clock, deadline: data.deadline, closed: data.closed, members: data.members };
      G.onlineUid = uid;
      const mine = data.st.teams.find(t => t.human && t.owner === uid);
      G.myTeamId = mine ? mine.id : null;
      if (!mine && !app.joinSent && !data.acts.some(a => a.by === uid && a.type === 'join')) { app.joinSent = true; G.Online.send(id, 'join', {}).catch(() => { }); }
      // 내 행동이 다른 사람과 겹쳐 실패했으면 알려 준다(예: 같은 자유계약 선수를 먼저 데려감)
      const mineActs = data.acts.filter(a => a.by === uid && !a.pending);
      if (app.seenActs) for (const a of mineActs) if (!app.seenActs.has(a.id) && !a.ok && a.msg) app.flash = esc('실패: ' + a.msg);
      app.seenActs = new Set(mineActs.map(a => a.id));
      if (app.prepClock !== data.clock) { app.prepLocal = null; app.prepClock = data.clock; }
      app.prep = data.prep;
      app.st = data.st;
      if (app.screen === 'online') { app.screen = 'main'; app.tab = 'home'; } // 처음 열 때만 리그 화면으로(도움말 등을 보는 중엔 끌고 가지 않음)
      if (app.screen === 'main' && !editing()) render(); else app.dirty = true;
    }, e => { app.flash = esc(e.message); app.screen = 'online'; render(); });
    // 마감 시각이 지나면 버튼 상태가 바뀌도록 1분마다 다시 그림
    clearInterval(app.tick); app.tick = setInterval(() => { if (app.online && app.screen === 'main' && !editing()) render(); }, 60000);
  }
  // 입력 중(드롭다운을 펼친 채 등)에는 다시 그리지 않는다. 포커스가 빠지면 밀린 화면을 그린다
  const editing = () => { const a = document.activeElement; return a && ['SELECT', 'INPUT', 'TEXTAREA'].includes(a.tagName) && $app.contains(a); };
  document.addEventListener('focusout', () => setTimeout(() => { if (app.dirty && !editing() && app.screen === 'main') { app.dirty = false; render(); } }, 0));
  const heroHover = e => {
    const h = e.target.closest && e.target.closest('[data-hero]');
    if (app.screen === 'draft' && h && h.dataset.hero !== app.hover) { app.hover = h.dataset.hero; const tt = document.querySelector('.tooltip'); if (tt) tt.innerHTML = tooltipHtml(); }
  };
  $app.addEventListener('mouseover', heroHover);
  $app.addEventListener('focusin', heroHover); // 키보드로 영웅 칸에 가도 설명이 나온다
  $app.addEventListener('change', e => {
    const el = e.target, t = app.st && human();
    if (el.dataset.train) {
      const pid = el.dataset.train, v = el.value;
      doMove('train', { pid, focus: v });
    }
    else if (el.dataset.trainhero) { const pid = el.dataset.trainhero, v = el.value; doMove('train', { pid, focus: (t.train[pid] || {}).focus || 'hero', hero: v }); }
    else if (el.dataset.pref) {
      const k = el.dataset.pref, i = +el.dataset.i, v = el.value || '';
      const pr = myPrep(); pr[k] = (pr[k] || []).slice(); while (pr[k].length < i) pr[k].push(''); pr[k][i] = v; savePrep(pr);
    }
    else if (el.name === 'teamTactic') { const pr = myPrep(); pr.tactic = el.value; savePrep(pr); }
    else if (el.dataset.assign !== undefined) { app.draft.assign[+el.dataset.assign] = el.value; render(); }
    else if (el.name === 'tactic') { app.draft.tactic = el.value; }
  });

  // 타이틀: 클릭·키 입력으로 메뉴 / 경기 중 Esc: 일시정지 / 운영 화면 Esc: 시스템 메뉴
  $app.addEventListener('click', e => { if (app.screen === 'title') { app.screen = 'menu'; render(); } }, true);
  document.addEventListener('keydown', e => {
    if (app.screen === 'title') { e.preventDefault(); app.screen = 'menu'; return render(); }
    const ae = document.activeElement;
    if ((e.key === 'Enter' || e.key === ' ') && ae && ae.getAttribute('role') === 'button' && ae.tagName !== 'BUTTON' && $app.contains(ae)) { e.preventDefault(); return ae.click(); }
    if (e.key === 'Tab') { // 모달 안에서만 Tab이 돈다
      const modal = $app.querySelector('.pl-ov .panel, .sys-ov .panel'); if (!modal) return;
      const f = [...modal.querySelectorAll('button:not(:disabled), [tabindex="0"], select, input, a[href]')]; if (!f.length) return;
      const i = f.indexOf(ae); if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && (i < 0 || i === f.length - 1)) { e.preventDefault(); f[0].focus(); }
      return;
    }
    if (app.screen === 'menu' && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      const it = [...document.querySelectorAll('.mm-i:not(:disabled)')], i = it.indexOf(document.activeElement);
      e.preventDefault(); return it[(i + (e.key === 'ArrowDown' ? 1 : it.length - 1) + (i < 0 && e.key === 'ArrowDown' ? 0 : 0)) % it.length]?.focus();
    }
    if (e.key !== 'Escape') return;
    if (app.screen === 'match') return togglePause();
    if (app.screen === 'draft' || app.screen === 'assign') { // 밴픽 중 Esc: 한 번 더 눌러야 취소
      if (app.escArm && Date.now() - app.escArm < 4000) { app.escArm = 0; app.flash = ''; app.draft = null; app.screen = 'main'; app.tab = 'home'; return render(); }
      app.escArm = Date.now(); app.flash = 'Esc를 한 번 더 누르면 밴픽을 취소하고 홈으로 나갑니다.'; return render(); }
    if (app.screen === 'main') { app.overlay = app.overlay ? null : 'sys'; return render(); }
    if (['help', 'credits'].includes(app.screen) && app.back === 'main' && app.st) { app.screen = 'main'; return render(); }
    if (['newgame', 'slots', 'help', 'credits', 'online'].includes(app.screen)) { app.screen = 'menu'; return render(); }
    if (app.screen === 'settings') { app.screen = app.back || 'menu'; return render(); }
  });
  $app.addEventListener('input', e => {
    const k = e.target.dataset.ng; if (!k || k === 'ok' || !app.ng) return;
    app.ng[k] = e.target.value;
    const im = document.getElementById('ngCrest'), nm = document.getElementById('ngName');
    if (im) im.src = crestUrl(ngTeam()); if (nm) nm.textContent = ngTeam().name;
  });
  $app.addEventListener('change', e => {
    const el = e.target;
    if (el.dataset.ng === 'ok' && app.ng) { app.ng.ok = el.checked; return render(); }
    if (el.dataset.set) { G.SETTINGS[el.dataset.set] = el.checked; saveSettings(); }
    if (el.dataset.vol) { G.SETTINGS.vol = el.value / 100; saveSettings(); if (G.SFX) G.SFX.play('kill'); render(); }
  });
  function togglePause() {
    const M = app.match; if (!M || app.screen !== 'match') return;
    M.paused = !M.paused; M.last = performance.now();
    const ov = document.getElementById('pauseOv'); if (ov) ov.hidden = !M.paused;
    document.querySelectorAll('.ctl [data-act="pause"]').forEach(pb => (pb.textContent = M.paused ? '계속 ▶' : '일시정지 Ⅱ'));
  }

  render();
  if (G.Online && G.Online.configured()) {
    G.Online.onAuth = () => { if (app.screen === 'online' || app.screen === 'menu') render(); };
    G.initOnline = () => { G.Online.failed = false; G.Online.init().then(() => { if (app.screen === 'online' || app.screen === 'menu') render(); }, e => { console.warn('Firebase 초기화 실패', e); G.Online.failed = true; if (app.screen === 'online') render(); }); }; G.initOnline();
  }
})(window.G);
