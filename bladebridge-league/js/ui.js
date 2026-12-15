// 화면 UI (빌드 도구 없는 순수 JS)
(function (G) {
  const OLD_KEY = 'bladebridge_league_v1', SLOT_KEY = i => 'bladebridge_slot_' + i, SET_KEY = 'bladebridge_settings', SLOTS = [1, 2, 3];
  const app = G.__app = { st: null, tab: 'home', screen: 'boot', draft: null, match: null, hover: null, flash: '', slot: 1, back: 'menu', overlay: null };
  const MENU_SCREENS = new Set(['title', 'menu', 'newgame', 'slots', 'settings', 'help', 'credits', 'online']);
  try { const o = localStorage.getItem(OLD_KEY); if (o && !localStorage.getItem(SLOT_KEY(1))) localStorage.setItem(SLOT_KEY(1), o); if (o) localStorage.removeItem(OLD_KEY); } catch (e) { /* 저장소 없음 */ }
  try { Object.assign(G.SETTINGS, JSON.parse(localStorage.getItem(SET_KEY) || '{}')); } catch (e) { /* 기본값 */ }
  const saveSettings = () => { try { localStorage.setItem(SET_KEY, JSON.stringify(G.SETTINGS)); } catch (e) { /* 무시 */ } };
  const $app = document.getElementById('app');
  G.textW = t => [...String(t || '')].reduce((a, c) => a + (/[\u3131-\uD79D]/.test(c) ? 2 : 1), 0); // 이름 폭 어림(한글 2·영문 1)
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
  function loadSlot(i) { let s; try { s = localStorage.getItem(SLOT_KEY(i)); } catch (e) { return null; } if (!s) return null; try { const raw = JSON.parse(s), old = raw && Array.isArray(raw.teams) && raw.teamSize !== G.TEAM_SIZE, st = G.migrate(raw); if (old && st) Object.defineProperty(st, '_old', { value: true }); return st && Array.isArray(st.teams) && st.teams.length && st.players && st.schedule ? st : { broken: true }; } catch (e) { return { broken: true }; } }
  const slotsInfo = () => SLOTS.map(i => ({ i, st: loadSlot(i) }));
  const latestSlot = () => { const s = slotsInfo().filter(x => x.st && !x.st.broken).sort((a, b) => (b.st.savedAt || 0) - (a.st.savedAt || 0))[0]; return s ? s.i : null; };
  function openSlot(i) { const st = loadSlot(i); if (!st || st.broken) return; app.slot = i; app.st = st; app.online = null; G.myTeamId = G.onlineUid = null; app.screen = 'main'; app.tab = 'home'; render(); }

  // ---------- 공용 조각 ----------
  // 영웅 초상화(역할색 테두리). 이미지가 없으면 onerror로 지워져 글자가 보임
  // 전신 도트 캐릭터: 표시 사양(G.unitSpec)의 첫 프레임을 k배(64px 세트는 scale 0.5 라 k=2 가 원본 1배)로. 가로로 이어 붙인 프레임 띠도 첫 칸만 보이게 자름
  const unitPic = (h, k = 2, flip = false) => { const sp = G.unitSpec ? G.unitSpec(h.id) : { fw: 24, fh: 32 }, m = k * (sp.scale || 1); return `<span class="unitpic" style="width:${sp.fw * m}px;height:${sp.fh * m}px;overflow:hidden"><img src="${G.unitDir ? G.unitDir(h.id) : 'img/units/'}${h.id}.png" alt="${h.name}" style="height:${sp.fh * m}px;width:auto;max-width:none;${flip ? `transform:scaleX(-1);transform-origin:${sp.fw * m / 2}px 50%` : ''}" onerror="this.replaceWith(Object.assign(document.createElement('img'),{src:'${G.porSrc(h.id)}',style:'width:100%;margin-top:30%'}))"></span>`; };
  const glyph = (h, size = 34) => `<span class="glyph" title="${h.name}" style="background:${G.ROLE_COLOR[h.role]};width:${size}px;height:${size}px;font-size:${Math.round(size * 0.44)}px;position:relative;overflow:hidden;flex:none">${h.glyph}<img src="${G.porSrc(h.id)}" alt="" loading="lazy" onerror="this.remove()" style="position:absolute;left:0;top:0;width:100%;height:calc(100% - 3px);object-fit:cover;object-position:top"></span>`;
  const sbar = v => `<span class="statbar ${v >= 70 ? 'hi' : v >= 50 ? 'mid' : 'lo'}"><i style="width:${Math.min(100, v)}%"></i></span>${Math.round(v)}`;
  const roleLabel = r => G.ROLES[r].label;
  // ---- 도트 아이콘 (10x10 격자 → 캔버스 → data URL) ----
  const ICON_SRC = {
    coin: ['..aaaaaa..', '.abbbbbba.', 'abbccccbba', 'abcbbbbcba', 'abcbbbbcba', 'abcbbbbcba', 'abcbbbbcba', 'abbccccbba', '.abbbbbba.', '..aaaaaa..'],
    cup: ['aaaaaaaaaa', 'abbbbbbbba', 'abccbbbbba', '.abcbbbba.', '..abbbba..', '...abba...', '....ba....', '...abba...', '..aaaaaa..', '..abbbba..'],
    cal: ['.a..a..a..', 'aaaaaaaaaa', 'abbbbbbbba', 'acccccccca', 'acbcbcbcca', 'acccccccca', 'acbcbcbcca', 'acccccccca', 'acbcbccbca', 'aaaaaaaaaa'],
    sword: ['........aa', '.......aba', '......aba.', '.....aba..', 'a...aba...', '.a.aba....', '..aba.....', '..ca......', '.c.ca.....', 'c...c.....'],
    star: ['....a.....', '....a.....', '...aba....', 'aaabbbaaa.', '.abbbbba..', '..abbba...', '..abaaba..', '.aba..aba.', '.a......a.', '..........'],
    heart: ['.aa...aa..', 'abba.abba.', 'abbbabbba.', 'abbbbbbba.', '.abbbbba..', '..abbba...', '...aba....', '....a.....', '..........', '..........'],
    home: ['....aa....', '...abba...', '..abbbba..', '.abbbbbba.', 'aaaaaaaaaa', '.acccccca.', '.acaaacca.', '.acabacca.', '.acabacca.', '.aaaaaaaa.'],
    people: ['..aa..aa..', '.abba.bba.', '.abba.bba.', '..aa..aa..', '.aaaa.aaaa', 'abbbbabbba', 'abbbbabbba', 'abbbbabbba', 'aaaaaaaaaa', '..........'],
    book: ['aaaaaaaaa.', 'abbbbbbbaa', 'abccccbbab', 'abbbbbbbab', 'abccccbbab', 'abbbbbbbab', 'abbbbbbbab', 'aaaaaaaaab', '.accccccca', '..aaaaaaaa'],
    flag: ['aa........', 'abaaaaaa..', 'abbbbbbba.', 'abbbbbbba.', 'abbbbbba..', 'aaaaaaaa..', 'a.........', 'a.........', 'a.........', 'a.........'],
    dumb: ['..........', '.aa....aa.', 'abba..abba', 'abbaaaabba', 'abbccccbba', 'abbaaaabba', 'abba..abba', '.aa....aa.', '..........', '..........'],
    eye: ['..........', '...aaaa...', '.aabbbbaa.', 'abbbccbbba', 'abbcaacbba', 'abbbccbbba', '.aabbbbaa.', '...aaaa...', '..........', '..........'],
    bed: ['..........', '..........', 'a.........', 'abb.......', 'abbccccccc', 'accccccccc', 'aaaaaaaaaa', 'a........a', 'a........a', '..........'],
    clip: ['...aaaa...', '.aaaccaaa.', '.abbbbbba.', '.abaaaaba.', '.abbbbbba.', '.abaaaaba.', '.abbbbbba.', '.abaaabba.', '.abbbbbba.', '.aaaaaaaa.'],
    bag: ['..aaaaaa..', '...abba...', '....aa....', '..aabbaa..', '.abbbbbba.', 'abbbccbbba', 'abbcbbbbba', 'abbbbcbbba', 'abbbccbbba', '.aaaaaaaa.'],
  };
  const ICON_COL = { eye: ['#141217', '#efe6d6', '#4a8ad0'], bed: ['#3a3440', '#efe6d6', '#5a8acb'], clip: ['#3a3440', '#efe6d6', '#c9a24a'], home: ['#141217', '#c9a24a', '#5f6b78'], people: ['#141217', '#d8d0c0', '#000'], book: ['#141217', '#b8362b', '#efe6d6'], coin: ['#6b4a12', '#f2c14e', '#fff0a8'], cup: ['#6b4a12', '#f2c14e', '#fff0a8'], cal: ['#3a3440', '#ff7a2a', '#efe6d6'], sword: ['#3a3440', '#d8d8e0', '#8a5a2a'], star: ['#6b4a12', '#f2c14e', '#fff'], heart: ['#5a1616', '#ff5d5d', '#fff'], flag: ['#3a3440', '#ff7a2a', '#fff'], dumb: ['#141217', '#9aa3ad', '#5f6b78'], bag: ['#4a2f12', '#c9924a', '#f2d27a'] };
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
  function crestUrl(t, size = 48) {
    { const u = !G.LOOKS_OFF && G.crestDataUrl && G.crestDataUrl(t, size); if (u) return u; } // 12-14 GPT 문장(그림이 다 오기 전엔 아래 글자 문장)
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
  // 역할 아이콘: 7x7 도트(색 대신 모양으로 역할 구분)
  const ROLE_PX = { TANK: ['XXXXXXX', 'XXXXXXX', 'XX...XX', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...'], FIGHTER: ['......X', '.....X.', '....X..', 'X..X...', '.XX....', '.XX....', 'X..X...'],
    ASSASSIN: ['...X...', '..XXX..', '..XXX..', '..XXX..', '.XXXXX.', '...X...', '..XXX..'], MARKSMAN: ['..XX...', '....X..', '.....X.', 'XXXXXXX', '.....X.', '....X..', '..XX...'],
    MAGE: ['...X...', '...X...', 'XXXXXXX', '.XXXXX.', '..XXX..', '.XX.XX.', 'X.....X'], SUPPORT: ['..XXX..', '..XXX..', 'XXXXXXX', 'XXXXXXX', 'XXXXXXX', '..XXX..', '..XXX..'] };
  const ROLE_SVG = {}; for (const [k, rows] of Object.entries(ROLE_PX)) { let r = ''; rows.forEach((row, y) => [...row].forEach((c, x) => { if (c === 'X') r += `<rect x="${x}" y="${y}" width="1" height="1"/>`; })); ROLE_SVG[k] = `<svg class="ri" viewBox="0 0 7 7" shape-rendering="crispEdges" aria-hidden="true">${r}</svg>`; }
  const roleIcon = r => ROLE_SVG[r] || '';
  const roleBadge = r => `<span class="role">${roleIcon(r)}${roleLabel(r)}</span>`;
  const ovr = v => `<span class="ovr ${v >= 70 ? 'hi' : v >= 55 ? 'mid' : 'lo'}">${v}</span>`;
  const rankBadge = i => `<span class="rank r${i}">${i + 1}</span>`;
  const avatar = p => { const u = !G.LOOKS_OFF && G.playerPic && G.playerPic(p, 'face'); if (u) return `<img class="pav" src="${u}" width="32" height="32" alt="">`; const hid = G.topHeroes(p, 1)[0]?.[0]; return hid ? glyph(G.HERO_BY_ID[hid], 32) : ''; }; // 12-14 선수 외형(얼굴 32px), 그림 전엔 주력 영웅
  const playerBody = (p, k = 2) => { const u = !G.LOOKS_OFF && G.playerPic && G.playerPic(p, 'full'); return u ? `<img class="pbody" src="${u}" style="width:${48 * k}px;height:${64 * k}px" alt="">` : null; };
  // 경기 MVP 카드: 전신 스프라이트 3배 + 기록
  // 경기 요약: 왜 이기고 졌는지 짚어 주는 몇 줄 (상성 수치는 말하지 않음)
  function matchNotes(res, side, sa, sb) {
    const me = side === 0 ? sa : sb, op = side === 0 ? sb : sa, out = [], sg = side === 0 ? 1 : -1, who = s => s === side ? '우리' : '상대';
    const mmss = t => `${Math.floor(t / 600)}:${String(Math.floor(t / 10) % 60).padStart(2, '0')}`;
    { const W = res.winner, T = res.teams;
      const kw = T[0].kills === T[1].kills ? -1 : T[0].kills > T[1].kills ? 0 : 1;
      if (kw >= 0 && kw !== W) out.push(['처치와 승패', `처치는 ${who(kw)} ${T[kw].kills} : ${T[1 - kw].kills}, ${res.fm && res.fm.arena ? '넥서스는' : '포탑은'} ${who(W)}`]); }
    if (res.firstBlood) out.push(['첫 처치', `${who(res.firstBlood.team)} ${mmss(res.firstBlood.t)}`]);
    const gl = (res.goldLog || []).map(v => v * sg);
    if (gl.length) {
      const mx = Math.max(...gl), mn = Math.min(...gl), end = gl[gl.length - 1], won = res.winner === side;
      if (won && mn < -1500) out.push(['역전', `골드 ${fmtN(-mn)} 열세를 뒤집음`]);
      else if (!won && mx > 1500) out.push(['역전패', `골드 ${fmtN(mx)} 앞서다 내줌`]);
      else out.push(['골드 차', `${end >= 0 ? '우리' : '상대'} +${fmtN(Math.abs(end))}`]);
    }
    if (G.TAC_EDGE[me.tactic] === op.tactic) out.push(['전술', `우리 ${G.TACTICS[me.tactic].label}이 상대 ${G.TACTICS[op.tactic].label}에 유리`]);
    else if (G.TAC_EDGE[op.tactic] === me.tactic) out.push(['전술', `상대 ${G.TACTICS[op.tactic].label}이 우리 ${G.TACTICS[me.tactic].label}에 유리`]);
    else out.push(['전술', `우리 ${G.TACTICS[me.tactic].label}, 상대 ${G.TACTICS[op.tactic].label}`]);
    const weak = me.picks.filter(pk => G.mastery(pk.player, pk.heroId) < 40);
    if (weak.length) out.push(['숙련 부족', weak.map(pk => `${esc(pk.player.name)}(${G.HERO_BY_ID[pk.heroId].name} ${Math.round(G.mastery(pk.player, pk.heroId))})`).join(', ')]);
    const tired = me.picks.filter(pk => (pk.player.condition ?? 80) < 45);
    if (tired.length) out.push(['지친 선수', tired.map(pk => esc(pk.player.name)).join(', ')]);
    return `<div class="rs-notes"><h3>경기 기록</h3><table class="rs-kv">${out.map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`).join('')}</table></div>`;
  }
  function mvpCard(p, res) {
    const h = res.heroes.find(x => x.playerId === p.id); if (!h) return `<p>MVP: <b>${esc(p.name)}</b></p>`;
    const def = G.HERO_BY_ID[h.heroId];
    return `<div class="mvp"><div class="mvp-art"><img src="${G.unitDir ? G.unitDir(def.id) : 'img/units/'}${def.id}.png" onerror="if(!this.dataset.fb){this.dataset.fb=1;this.src='img/units/${def.id}.png'}else this.style.display='none'" alt=""></div>
      <div><div class="mvp-tag">MVP</div><b class="mvp-n">${esc(p.name)}</b><div class="mvp-t">${p.teamId ? esc(G.team(app.st, p.teamId).name) : ''}</div><div class="dim">${def.name}</div>
      <table class="mvp-s"><tr><th>K/D/A</th><td>${h.k}/${h.d}/${h.a}</td></tr><tr><th>피해</th><td>${h.dmg.toLocaleString()}</td></tr></table>${mvpWhy(h, res)}</div></div>`;
  }
  // MVP 선정 근거: league.js applyResult 와 같은 점수(킬×3 + 도움×1.5 − 죽음×1.5 + 피해/1000, 승리 팀 안에서 1위)와 팀 안 순위만 적는다
  function mvpWhy(h, res) {
    const mates = res.heroes.filter(o => o.team === h.team), sc = o => o.k * 3 + o.a * 1.5 - o.d * 1.5 + o.dmg / 1000, tk = res.teams[h.team].kills || 1;
    const rank = (f) => 1 + mates.filter(o => f(o) > f(h)).length, out = [`기여 점수 ${sc(h).toFixed(1)} · 승리 팀 1위`];
    out.push(`처치 관여 ${Math.round((h.k + h.a) / tk * 100)}%`);
    if (rank(o => o.dmg) === 1) out.push('팀 영웅 피해 1위'); if (h.heal && rank(o => o.heal) === 1) out.push('팀 회복 1위'); if (h.taken && rank(o => o.taken || 0) === 1) out.push('팀 받은 피해 1위');
    if (h.ults) out.push(`궁극기 ${h.ults}회`);
    return `<ul class="mvp-why">${out.map(t => `<li>${t}</li>`).join('')}</ul>`;
  }
  // 수치 표기 통일(GPT 10차): 1,000 미만은 정수, 이상은 소수 한 자리 k (예: 840, 1.9k, 26.7k)
  const fmtN = n => { n = Math.round(n); return Math.abs(n) >= 1000 ? (n / 1000).toFixed(1) + 'k' : String(n); }; G.fmtN = fmtN;
  // 받침 따라 조사(이/가, 을/를). 한글이 아니면 받침 없는 쪽
  const josa = (w, a, b) => { const c = String(w).trim().slice(-1).charCodeAt(0); return w + (c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? a : b); };
  const ro = w => { const c = String(w).slice(-1).charCodeAt(0), j = c >= 0xac00 && c <= 0xd7a3 ? (c - 0xac00) % 28 : 0; return `'${w}'` + (j && j !== 8 ? '으로' : '로'); };
  const mmssT = t => `${Math.floor(t / 600)}:${String(Math.floor(t / 10) % 60).padStart(2, '0')}`;
  // 골드 차 그래프(30초마다 기록, 우리 기준 위 = 우리 우세). 포탑 파괴 시점은 세로 눈금
  function goldGraph(res, side) {
    const gl = (res.goldLog || []).map(v => side === 1 ? -v : v); if (gl.length < 2) return '';
    const W = 560, H = 96, M = Math.max(1000, ...gl.map(Math.abs)), X = i => (i / (gl.length - 1)) * W, Y = v => H / 2 - v / M * (H / 2 - 6);
    const pt = f => gl.map((v, i) => `${X(i).toFixed(1)},${Y(f(v)).toFixed(1)}`).join(' '), pts = pt(v => v), ptsUp = pt(v => Math.max(0, v)), ptsDn = pt(v => Math.min(0, v)), endT = res.ticks, per = 300;
    const tw = (res.log || []).filter(f => /파괴/.test(f.text)).map(f => { const x = Math.min(W, f.t / per / (gl.length - 1) * W); return `<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${f.team === side ? 2 : H - 10}" y2="${f.team === side ? 10 : H - 2}" class="${f.team === side ? 'us' : 'op'}"/>`; }).join('');
    return `<figure class="rs-gold s${side}"><figcaption>골드 차 <span class="dim">위쪽이 우리 우세 · 최대 ${M.toLocaleString()}${res.fm && res.fm.arena ? '' : ' · 눈금 = 포탑 파괴(위 우리, 아래 상대)'}</span></figcaption>
      <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="골드 차 그래프">
      <line x1="0" x2="${W}" y1="${H / 2}" y2="${H / 2}" class="zero"/>
      <polygon points="0,${H / 2} ${ptsUp} ${W},${H / 2}" fill="${side ? "#a8302a" : "#2b579c"}" fill-opacity="0.38"/><polygon points="0,${H / 2} ${ptsDn} ${W},${H / 2}" fill="${side ? "#2b579c" : "#a8302a"}" fill-opacity="0.38"/>
      <polyline points="${pts}" class="ln"/>${tw}</svg><div class="rs-gold-x"><span>0:00</span><span>${mmssT(endT)}</span></div></figure>`;
  }
  // 주요 전환점: 경기 기록에서 확인되는 사실만(골드 우세가 넘어간 시점, 1분 사이 가장 큰 골드 변화, 포탑 파괴, 감독 전술 변경)
  function turningPoints(res, side) {
    const pick = turningData(res, side);
    return pick.length ? `<div class="rs-turn"><h3>흐름</h3><ol>${pick.slice(0, 8).map(([t, x]) => `<li><span class="dim">${mmssT(t)}</span> ${esc(x)}</li>`).join('')}</ol></div>` : '';
  }
  function turningData(res, side) {
    const who = t => t === side ? '우리' : '상대', gl = (res.goldLog || []).map(v => side === 1 ? -v : v), out = [];
    let lead = 0; gl.forEach((v, i) => { const s = Math.abs(v) < 800 ? 0 : Math.sign(v); if (s && s !== lead) { if (lead) out.push([i * 300, `골드 우세가 ${s > 0 ? '우리' : '상대'}에게 넘어감 (${s > 0 ? '+' : '-'}${Math.abs(v).toLocaleString()})`]); lead = s; } });
    let best = null; for (let i = 2; i < gl.length; i++) { const d = gl[i] - gl[i - 2]; if (!best || Math.abs(d) > Math.abs(best.d)) best = { i, d }; }
    if (best && Math.abs(best.d) >= 1000) out.push([(best.i - 2) * 300, `${mmssT(best.i * 300)}까지 1분 동안 골드 차 ${Math.abs(best.d).toLocaleString()}가 ${best.d > 0 ? '우리' : '상대'} 쪽으로 (경기 중 최대)`]);
    for (const f of res.log || []) if (/파괴/.test(f.text)) out.push([f.t, f.text]);
    for (const t of res.tacticLog || []) out.push([t.tick, `${who(t.team)} 감독 전술 변경 → ${G.TACTICS[t.tactic] ? G.TACTICS[t.tactic].label : t.tactic}`]);
    out.sort((a, b) => a[0] - b[0]);
    return out.length > 8 ? out.filter((x, i) => !/파괴/.test(x[1]) || i === out.findIndex(y => /파괴/.test(y[1])) || /코어/.test(x[1])) : out;
  }
  // 새 결과 화면(?ui=v2)용 전환점 3개: 기록에서 확인되는 사실만, 중요도 순으로 고른 뒤 시간순
  function turning3(res, side) {
    const gl = (res.goldLog || []).map(v => side === 1 ? -v : v), cand = [], tn = x => x ? '우리 팀' : '상대 팀';
    let best = null; for (let i = 2; i < gl.length; i++) { const d = gl[i] - gl[i - 2]; if (!best || Math.abs(d) > Math.abs(best.d)) best = { i, d }; }
    if (best && Math.abs(best.d) >= 800) { // 1분 사이 가장 큰 골드 변화: 그 전 상황에 따라 확대·만회·역전을 나눈다
      const pre = gl[best.i - 2], post = gl[best.i], up = best.d > 0, who = tn(up), n = fmtN(Math.abs(best.d));
      const preS = Math.abs(pre) < 300 ? 0 : Math.sign(pre), postS = Math.abs(post) < 300 ? 0 : Math.sign(post), me = up ? 1 : -1;
      const [k, x] = preS === -me && postS === me ? ['역전', `${josa(who, '이', '가')} 1분 동안 골드 ${n}를 몰아 얻어 격차를 뒤집었습니다.`]
        : preS === -me ? ['추격', `${josa(who, '이', '가')} 1분 동안 골드 격차를 ${n}만큼 만회했습니다.`]
        : ['격차 확대', `${josa(who, '이', '가')} 1분 동안 골드 격차를 ${n} 더 벌렸습니다.`];
      cand.push({ p: 3, t: best.i * 300, x, k }); } // 시각 = 1분 구간이 끝난 때(0:00 역전처럼 보이지 않게)
    let lead = 0, lastFlip = null; gl.forEach((v, i) => { const sg = Math.abs(v) < 800 ? 0 : Math.sign(v); if (sg && sg !== lead) { if (lead) lastFlip = { t: i * 300, x: `${josa(tn(sg > 0), '이', '가')} 골드 우세를 가져왔습니다(격차 ${fmtN(Math.abs(v))}).` }; lead = sg; } });
    if (lastFlip) cand.push({ p: 2, ...lastFlip, k: '우세 전환' });
    const said = f => { const m = /^(.*), (.*)의 (.*) 파괴$/.exec(f.text); return m ? `${josa(m[1], '이', '가')} ${m[2]}의 ${josa(m[3], '을', '를')} 파괴했습니다.` : f.text; };
    const logs = (res.log || []).filter(f => /파괴/.test(f.text)); const firstT = logs.find(f => !/코어|넥서스/.test(f.text));
    if (firstT) cand.push({ p: 2, t: firstT.t, x: said(firstT), k: '첫 포탑' });
    if (res.firstBlood) cand.push({ p: 1, t: res.firstBlood.t, x: `${josa(tn(res.firstBlood.team === side), '이', '가')} 첫 처치를 기록했습니다.`, k: '첫 처치' });
    for (const t of res.tacticLog || []) cand.push({ p: 1.5, t: t.tick, x: `${t.team === side ? '우리' : '상대'} 감독이 전술을 ${ro(G.TACTICS[t.tactic] ? G.TACTICS[t.tactic].label : t.tactic)} 바꿨습니다.`, k: '전술 변경' });
    const core = logs.find(f => /코어/.test(f.text)); if (core) cand.push({ p: 2.5, t: core.t, x: said(core), k: '결말' });
    return cand.sort((a, b) => b.p - a.p).slice(0, 3).sort((a, b) => a.t - b.t);
  }
  // 골드 차 그래프 v2: 0 기준선·시간축(2분 눈금)·우세 쪽 표시
  function goldGraphV2(res, side, marks = []) {
    const gl = (res.goldLog || []).map(v => side === 1 ? -v : v); if (gl.length < 2) return '<p class="dm">골드 기록이 없습니다</p>';
    const W = 880, H = 150, L = 50, B = 18, M = Math.max(1000, ...gl.map(Math.abs)), iw = W - L - 12, ih = H - B - 10, X = i => L + (i / (gl.length - 1)) * iw, Y = v => 10 + ih / 2 - v / M * (ih / 2 - 4);
    const XT = t => L + Math.min(1, t / 300 / (gl.length - 1)) * iw, mins = res.ticks / 600;
    // 0선을 지나는 곳에서 영역을 나눠 칠한다(교차점 보간)
    const seg = f => { const pts = [[X(0), Y(0)]]; for (let i = 0; i < gl.length; i++) { const v = f(gl[i]); if (i) { const a = gl[i - 1], c = gl[i]; if (a * c < 0) { const x = X(i - 1 + a / (a - c)); pts.push([x, Y(0)]); } } pts.push([X(i), Y(v)]); } pts.push([X(gl.length - 1), Y(0)]); return pts.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' '); };
    const ticks = []; for (let m = 0; m <= mins + 0.01; m += 2) { const x = XT(m * 600); ticks.push(`<line x1="${x.toFixed(0)}" x2="${x.toFixed(0)}" y1="10" y2="${10 + ih}" class="gx"/><text x="${x.toFixed(0)}" y="${H - 3}" text-anchor="middle">${m}분</text>`); }
    const tw = (res.log || []).filter(f => /파괴/.test(f.text) && !/코어|넥서스/.test(f.text)).map(f => { const x = XT(f.t), us = f.team === side; return `<rect x="${(x - 2).toFixed(0)}" y="${us ? 10 + ih - 10 : 10 + ih - 10}" width="4" height="8" class="${us ? 'us' : 'op'}"><title>${esc(f.text)}</title></rect>`; }).join('');
    const mk = marks.map((c, i) => { const x = XT(c.t); return `<line x1="${x.toFixed(0)}" x2="${x.toFixed(0)}" y1="22" y2="${10 + ih}" class="gm"/><rect x="${(x - 8).toFixed(0)}" y="10" width="16" height="14" class="gmb"/><text x="${x.toFixed(0)}" y="21" text-anchor="middle" class="gmt">${i + 1}</text>`; }).join('');
    const cu = side ? '#d9583b' : '#3fb6c4', co = side ? '#3fb6c4' : '#d9583b';
    return `<svg class="g2" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="골드 차 그래프" shape-rendering="crispEdges">
      ${ticks.join('')}<polygon points="${seg(v => Math.max(0, v))}" fill="${cu}" fill-opacity=".5"/><polygon points="${seg(v => Math.min(0, v))}" fill="${co}" fill-opacity=".5"/>
      <line x1="${L}" x2="${W - 12}" y1="${Y(0)}" y2="${Y(0)}" class="g0"/>
      <text x="${L - 8}" y="${Y(0) + 4}" text-anchor="end">0</text><text x="${L - 8}" y="20" text-anchor="end">+${(M / 1000).toFixed(1)}k</text><text x="${L - 8}" y="${6 + ih}" text-anchor="end">-${(M / 1000).toFixed(1)}k</text>
      <polyline points="${gl.map((v, i) => X(i).toFixed(1) + ',' + Y(v).toFixed(1)).join(' ')}" class="gl"/>${tw}${mk}
      <text x="${L + 8}" y="24" class="gk">▲ 우리 우세</text><text x="${L + 8}" y="${6 + ih}" class="gk">▼ 상대 우세</text></svg>
      <div class="g2-lg"><span><i class="lg-m"></i>번호 = 전환점</span>${res.fm && res.fm.arena ? '' : '<span><i class="lg-t us"></i>우리가 부순 포탑</span><span><i class="lg-t op"></i>상대가 부순 포탑</span>'}</div>`;
  }
  // 새 결과 화면 본문(?ui=v2). 경기 상단 점수판은 가린다(.mv2.over)
  function resultV2(o) {
    const { res, D, M, won, rec, mvp, serTxt, more, S, oth } = o, side = D.side, mmss = mmssT;
    const winS = won ? side : 1 - side, tm = s => { const sp = s ? M.sb : M.sa; return `<div class="r2-tm ${s ? 'r' : 'b'}${side === s ? ' us' : ''}${winS === s ? ' wn' : ' ls'}">${crest(teamOf(sp.name, s), 48)}<div><b>${esc(sp.name)}</b>${side === s ? '<em>우리</em>' : ''}</div>${winS === s ? '<span class="r2-stamp">승</span>' : ''}</div>`; };
    const h = mvp ? res.heroes.find(x => x.playerId === mvp.id) : null, def = h ? G.HERO_BY_ID[h.heroId] : null;
    const mvpBox = h ? `<div class="r2-mvp ${h.team ? 'r' : 'b'}"><div class="r2-mvp-art">${unitPic(def, innerHeight >= 1000 && innerWidth >= 1700 ? 5 : innerWidth <= 1400 ? 3 : 4)}</div><div class="r2-mvp-i"><span class="r2-lab">${rec.best ? '세트 MVP' : 'MVP'}</span><span class="r2-mt">${esc(h.team ? M.sb.name : M.sa.name)}</span><b class="r2-mvp-n">${esc(mvp.name)}</b><span class="dm">${esc(def.name)}</span>
        <div class="r2-kda"><span><b>${h.k}</b><small>처치</small></span><span><b>${h.d}</b><small>사망</small></span><span><b>${h.a}</b><small>도움</small></span></div>${mvpWhy(h, res)}</div></div>` : '<div class="r2-mvp none">MVP 없음</div>';
    const t3 = turning3(res, side);
    const notes = matchNotes(res, side, M.sa, M.sb).replace('<h3>경기 기록</h3>', '').replace('<table class="rs-kv">', '<dl class="r2-kv">').replace('</table>', '</dl>').replace(/<tr><th>(.*?)<\/th><td>(.*?)<\/td><\/tr>/g, '<dt>$1</dt><dd>$2</dd>')
      .replace('</dl>', (() => { const sum = (t, k) => res.heroes.filter(x => x.team === t).reduce((a, x) => a + (x[k] || 0), 0), op = 1 - side, gl = (res.goldLog || []).map(v => side === 1 ? -v : v);
        const mx = gl.reduce((a, v) => Math.abs(v) > Math.abs(a) ? v : a, 0); let r = `<dt>영웅 피해</dt><dd>우리 ${fmtN(sum(side, 'dmg'))} : 상대 ${fmtN(sum(op, 'dmg'))}</dd>`;
        if (res.heroes.some(x => x.ults != null)) r += `<dt>궁극기</dt><dd>우리 ${sum(side, 'ults')}회 : 상대 ${sum(op, 'ults')}회</dd>`;
        if (Math.abs(mx) >= 300) r += `<dt>최대 골드 차</dt><dd>${mx > 0 ? '우리' : '상대'} +${fmtN(Math.abs(mx))}</dd>`; return r + '</dl>'; })());
    const maxD = Math.max(1, ...res.heroes.map(x => x.dmg));
    const prow = x => `<div class="r2-p"><span class="r2-face">${glyph(G.HERO_BY_ID[x.heroId], 32)}</span><b>${esc(x.player)}</b><span class="r2-k">${x.k}/${x.d}/${x.a}</span>
        <span class="r2-bar" title="영웅 피해 ${x.dmg.toLocaleString()}"><i class="${x.team ? 'r' : 'b'}" style="width:${(x.dmg / maxD * 100).toFixed(1)}%"></i></span><span class="r2-dmg">${fmtN(x.dmg)}</span>${x.ults != null ? `<span class="r2-u" title="궁극기 사용">궁 ${x.ults}</span>` : ''}</div>`;
    return `<div class="r2 ${won ? 'win' : 'lose'}">
      <div class="r2-top"><div class="r2-word">${won ? '승리' : '패배'}</div><div class="r2-board">${tm(0)}${(() => { // 처치 점수 = 상대 영웅이 쓰러진 수(포탑·미니언 처치 포함), 포탑 수는 코어를 뺀 값(시뮬 기록의 towers 는 코어 포함)
        const hk = t => res.heroes.filter(x => x.team === t).reduce((a, x) => a + x.k, 0), ex = [0, 1].map(t => Math.max(0, res.teams[t].kills - hk(t)));
        const tw = t => res.teams[t].towers - (/^(코어|넥서스) 파괴$/.test(res.reason) && res.winner === t ? 1 : 0);
        const tip = [0, 1].map(t => `${esc(res.teams[t].name)} ${res.teams[t].kills} = 선수 처치 ${hk(t)}${ex[t] ? ` + 포탑·미니언 처치 ${ex[t]}` : ''}`).join('&#10;');
        return `<div class="r2-sc" title="${tip}"><small>처치</small><b class="b">${res.teams[0].kills}</b><i>:</i><b class="r">${res.teams[1].kills}</b><span><strong>${esc(res.reason)}</strong> · ${rec.minutes}분 · ${res.fm && res.fm.arena ? `넥서스 ${res.teams[0].nex ?? '-'}% : ${res.teams[1].nex ?? '-'}%` : `포탑 ${tw(0)} : ${tw(1)}`}${ex[0] + ex[1] ? ` · 포탑·미니언 처치 ${ex[0]} : ${ex[1]}` : ''}</span></div>`; })()}${tm(1)}</div>${serTxt ? `<div class="r2-set">${serTxt}</div>` : ''}</div>
      <div class="r2-mid">${mvpBox}<div class="r2-why"><h3>경기 요약</h3>${notes}<h3>전환점</h3><ol class="r2-t3">${t3.map((c, i) => `<li><span class="r2-tt"><em>${i + 1}</em>${mmss(c.t)}</span><span class="r2-tk">${c.k}</span>${esc(c.x)}</li>`).join('') || '<li class="dm">큰 흐름 변화 없이 끝난 경기</li>'}</ol></div></div>
      <div class="r2-tabs" role="tablist"><button class="pxb on" data-rtab="p" role="tab">선수 기록</button><button class="pxb" data-rtab="g" role="tab">골드 흐름</button><button class="pxb" data-rtab="d" role="tab">상세 통계</button><span class="spacer"></span>
        ${more ? nextSetBtns(S, 'pxb hot r2-go') : '<button class="pxb hot r2-go" data-act="toHome">계속</button>'}</div>
      <div class="r2-pane" data-pane="p"><div class="r2-ps">${[0, 1].map(t => `<div class="r2-col ${t ? 'r' : 'b'}"><div class="r2-ph"><span></span><span>선수</span><span>K/D/A</span><span>영웅에게 준 피해</span><span></span><span>궁</span></div>${res.heroes.filter(x => x.team === t).map(prow).join('')}</div>`).join('')}</div></div>
      <div class="r2-pane" data-pane="g" hidden>${goldGraphV2(res, side, t3)}</div>
      <div class="r2-pane" data-pane="d" hidden>${statsTable(res, M.sa, M.sb)}${oth}</div>
    </div>`;
  }
  // 대진 포스터: 문장 + 이름 + 전적 + 주전들의 주력 영웅 얼굴
  function patchCard() {
    const P = app.st.lastPatch; if (!P || !P.items || !P.items.length || P.season !== app.st.season || app.st.week - (P.week || 0) > 2 || (P.phase && P.phase !== G.phaseOf(app.st))) return '';
    return `<div class="patch"><h3>${P.week ? '시즌 중간 패치' : '시즌 개막 패치'} <span class="dim" style="font-weight:400">${P.week ? P.week + '주' : ''}</span></h3>
      <div class="patch-list">${P.items.map(it => { const h = G.HERO_BY_ID[it.id]; return `<div class="pi ${it.up ? 'up' : 'down'}">${glyph(h, 28)}<b>${h.name}</b><span>${it.up ? '▲ 상향' : '▼ 하향'}${it.d != null ? ` ${it.d > 0 ? '+' : ''}${it.d}%` : ''}</span><span class="dim">${it.v != null ? `전체 성능 ${Math.round(it.v * 100)}% · ` : ''}승률 ${it.wr}%${it.n ? ` (${it.n}경기)` : ''}</span></div>`; }).join('')}</div></div>`;
  }
  function poster(a, b) {
    const side = t => {
      const faces = G.starters(app.st, t).map(p => { const hid = G.topHeroes(p, 1)[0]?.[0]; return hid ? unitPic(G.HERO_BY_ID[hid], 2, t === b) : ''; }).join('');
      return `<div class="side">${crest(t, 48)}<b style="font-size:24px;color:${tcol(t.color)};text-shadow:2px 2px 0 #0b0a0c">${esc(t.name)}</b><div class="dim">${t.w}승 ${t.l}패${t.human && t !== human() ? ' · 친구 구단' : ''}</div><div class="faces">${faces}</div></div>`;
    };
    return `<div class="poster">${side(a)}<div class="vs">VS</div>${side(b)}</div>`;
  }
  // 팀 색 글자: 종이(밝은 바탕) 위에서는 어둡게 섞어 읽히게 한다(--tk는 .room에서 62%)
  const tcol = c => `color-mix(in srgb,${c} var(--tk,100%),#1a120c)`;
  const crest = (t, size = 48, inline = false) => `<img class="crest" src="${crestUrl(t, size)}" style="width:${size}px;height:${size}px${inline ? `;display:inline-block;vertical-align:${-Math.round(size / 4)}px;margin:0 6px 0 0` : ''}" alt="">`;
  // 패시브·궁극기 설명(G.ABIL_TEXT, abilities.js). 3대3 능력 경기에서만 동작하므로 설명도 그때만
  const abilOn = () => !!(G.ABIL_TEXT && G.FORMAT && G.FORMAT[G.TEAM_SIZE || 3] && G.FORMAT[G.TEAM_SIZE || 3].abil);
  const abilOf = h => { const t = abilOn() && G.ABIL_TEXT[h.id], u = G.ABIL && G.ABIL[h.id] && G.ABIL[h.id].ult; return t ? { pn: t.pn, pd: t.pd, un: u ? u.name : '궁극기', ud: t.ud } : null; };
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
    const maxD = Math.max(1, ...res.heroes.map(h => h.dmg)), heal = res.heroes.some(h => h.heal > 0), tk = res.heroes.some(h => h.taken != null), ul = res.heroes.some(h => h.ults != null);
    const row = h => `<tr><td>${glyph(G.HERO_BY_ID[h.heroId], 32)} ${esc(h.player)}</td><td>${h.k}/${h.d}/${h.a}</td>
      <td><span class="dmgbar ${h.team ? 'r' : 'b'}"><i style="width:${h.dmg / maxD * 100}%"></i></span>${h.dmg.toLocaleString()}</td>${heal ? `<td>${h.heal ? h.heal.toLocaleString() : '–'}</td>` : ''}${tk ? `<td>${(h.taken || 0).toLocaleString()}</td>` : ''}${ul ? `<td>${h.ults ?? ''}</td>` : ''}<td>${h.gold.toLocaleString()}</td></tr>`;
    return `<div class="rs-tables">${[0, 1].map(t => `<div><h3 class="${t ? 'ink-r' : 'ink-b'}">${esc(t ? sb.name : sa.name)}${res.winner === t ? ' <span class="won">승</span>' : ''}</h3>
      <table><tr><th>선수</th><th>K/D/A</th><th>영웅 피해</th>${heal ? '<th>회복</th>' : ''}${tk ? '<th>받은 피해</th>' : ''}${ul ? '<th>궁극기</th>' : ''}<th>골드</th></tr>${res.heroes.filter(h => h.team === t).map(row).join('')}</table></div>`).join('')}</div>`;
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
  // 운영 화면 배율(GPT 13차): 1280x720 무대를 1600x900 1.25 · 1080p 1.5 · 1440p 2배로 키운다. 경기 화면은 fitMatchCanvas 정수배 그대로.
  // CSS zoom 이라 글자는 큰 크기로 다시 그려지고, 도트 그림은 image-rendering: pixelated 로 최근접 확대된다. ?uiz=1 로 끄기
  const uiScale = () => { if (/[?&]uiz=1\b/.test(location.search)) return 1; const s = Math.min(innerWidth / 1280, innerHeight / 720); return s >= 2 ? 2 : s >= 1.5 ? 1.5 : s >= 1.25 ? 1.25 : 1; };
  const VW = () => innerWidth / (app.uiZ || 1), VH = () => innerHeight / (app.uiZ || 1); // 확대된 화면 안의 CSS 크기
  function applyZoom() {
    const z = app.screen === 'match' ? 1 : (G.UI_ZOOM || uiScale());
    if (app.uiZ === z) return; app.uiZ = z;
    $app.style.zoom = z === 1 ? '' : String(z);
    $app.style.setProperty('--vh', z === 1 ? '1vh' : `calc(1vh / ${z})`); $app.style.setProperty('--vw', z === 1 ? '1vw' : `calc(1vw / ${z})`);
  }
  G.uiZoom = () => app.uiZ || 1;
  window.addEventListener('resize', () => { if (app.screen === 'match' || app.screen === 'boot') return; const z0 = app.uiZ; applyZoom(); if (app.uiZ !== z0 || $app.querySelector('.proom')) render(); });
  function render() {
    applyZoom();
    const fk = focusKey(document.activeElement), sy = window.scrollY, rm = $app.querySelector('.room'), rs = rm ? [rm.className, rm.scrollTop] : null;
    renderScreen(); decorate(); paintRoom();
    { const r2 = $app.querySelector('.room'); if (r2 && rs && r2.className === rs[0] && !app.roomTop) r2.scrollTop = rs[1]; app.roomTop = false; } // 같은 탭이면 방 안 스크롤 위치 유지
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
    ids.forEach(id => { jobs.push(img(G.porSrc(id))); jobs.push(img((G.unitDir ? G.unitDir(id) : 'img/units/') + id + '.png')); });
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
    return `${crest(t, 20, true)}<b style="color:${tcol(t.color)}">${esc(t.name)}</b> <span class="dim">시즌 ${x.st.season} · ${x.st.seasonOver ? '시즌 종료' : x.st.splitOver ? G.PHASE_NAMES[G.phaseOf(x.st)] + ' 종료' : G.phaseOf(x.st) === 'qual' ? weekLabel(x.st) : G.PHASE_NAMES[G.phaseOf(x.st)] + ' ' + weekLabel(x.st)}${G.isSplit(x.st) && !x.st.seasonOver ? ` · ${t.w}승&nbsp;${t.l}패` : ''}${x.st.savedAt ? ' · ' + new Date(x.st.savedAt).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''}</span>`; })() : '<span class="dim">빈 슬롯</span>';
  const slotLine = x => { try { return slotLine0(x); } catch (e) { return '<span class="red">손상된 저장 · 불러올 수 없음</span>'; } };
  // 저장 화면 v2(⑨, GPT 24차): 슬롯만 보고 어떤 리그인지 구별(문장·이름·시즌·리그·주차·순위·승패·예산·저장 시각·자동 저장·구버전)
  const slotPhase = st => st.seasonOver ? '시즌 종료' : st.splitOver ? G.PHASE_NAMES[G.phaseOf(st)] + ' 끝' : G.phaseOf(st) === 'qual' ? weekLabel(st) : G.PHASE_NAMES[G.phaseOf(st)] + ' ' + weekLabel(st);
  const slotWho = x => { try { if (!x.st) return ''; if (x.st.broken) return `슬롯 ${x.i} · 손상된 저장`; const t = x.st.teams.find(t => t.human) || x.st.teams[0]; return `슬롯 ${x.i} · ${esc(t.name)} · 시즌 ${x.st.season} ${slotPhase(x.st)}`; } catch (e) { return `슬롯 ${x.i}`; } };
  function slotCard(x) {
    const i = x.i, s = x.st, arm = app.delArm === i;
    const del = arm ? `<div class="sv2-del"><p><b>${slotWho(x)}</b><br>기록을 지웁니다. 지운 기록은 되돌릴 수 없습니다.</p><button data-act="delCancel">취소</button><button class="danger" data-act="delSlot" data-id="${i}">지우기</button></div>` : '';
    if (!s) return `<div class="sv2-c empty"><span class="sv2-n">${i}</span><div class="sv2-i"><b>빈 슬롯</b><span class="dim">새 구단을 이 슬롯에 만들 수 있습니다</span></div><div class="sv2-a"><button data-act="newIn" data-id="${i}">새 게임</button></div></div>`;
    if (s.broken) return `<div class="sv2-c broken${arm ? ' arm' : ''}"><span class="sv2-n">${i}</span><div class="sv2-i"><b class="red">손상된 저장</b><span>기록을 읽을 수 없어 불러올 수 없습니다. 원본을 내려받아 두면 나중에 복구를 시도할 수 있습니다.</span></div><div class="sv2-a">${arm ? '' : `<button data-act="dlSlot" data-id="${i}">원본 내려받기</button><button data-act="delSlot" data-id="${i}">지우기</button>`}</div>${del}</div>`;
    let body;
    try {
      const t = s.teams.find(t => t.human) || s.teams[0], d = G.divOf(t);
      const live = G.isSplit(s) && !s.splitOver && !s.seasonOver, rank = live ? G.standings(s, d).findIndex(x => x.id === t.id) + 1 : 0;
      const h = live ? null : (s.honors || []).filter(h => h.season === s.season && (h.kind === 'worlds' || (h.div || 1) === d)).pop();
      const res = live ? `${rank}위 · ${t.w}승 ${t.l}패` : h ? `${kindName(h)} ${ourPlace(h, t)}` : '';
      const when = s.savedAt ? new Date(s.savedAt).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '시각 기록 없음';
      body = `<div class="sv2-cr">${crest(t, 40, true)}</div><div class="sv2-i"><b style="color:${tcol(t.color)}">${esc(t.name)}</b>${s._old ? '<em class="sv2-old" title="3대3 개편 이전에 저장된 기록입니다. 불러오면 로스터 앞 3명이 주전이 되고, 그 상태로 다시 저장됩니다.">구버전 저장 · 불러오면 3대3으로 변환</em>' : ''}
        <span>시즌 ${s.season} · ${G.DIV_NAMES[d]} · ${slotPhase(s)}</span><span class="sv2-r">${res ? `<b>${res}</b> · ` : ''}예산 <b class="${t.budget < 0 ? 'red' : ''}">${Math.round(t.budget).toLocaleString()}G</b></span></div>
        <div class="sv2-t"><span class="dim">마지막 저장</span><span>${when}</span><span class="dim">자동 저장</span></div>`;
    } catch (e) { body = `<div class="sv2-i"><b class="red">손상된 저장</b><span>일부 기록을 읽을 수 없습니다.</span></div>`; }
    return `<div class="sv2-c${arm ? ' arm' : ''}"><span class="sv2-n">${i}</span>${body}<div class="sv2-a">${arm ? '' : `<button class="primary" data-act="loadSlot" data-id="${i}">불러오기</button><button data-act="delSlot" data-id="${i}">지우기</button>`}</div>${del}</div>`;
  }
  const F3 = () => (G.FORMAT && G.FORMAT[3]) || {}; // 도움말 경기 규칙 수치: 현재 3대3 규칙(sim.js FORMAT_BO3)에서
  const hpMax = () => F3().maxMin || 20;
  const hpPad = () => { const p = F3().pads; return p ? `경기 시작 ${Math.round(p.first / 10)}초 뒤 처음 열리고, 쓰면 ${Math.round(p.cd / 10)}초 뒤 다시 열리며, 주변 아군 최대 체력의 ${Math.round(p.heal * 100)}%를 채웁니다.` : '없습니다.'; };
  const hpSiege = () => { const z = F3().siegeSteps || []; return z.length ? z.map(([m, k]) => `${m}분 +${Math.round((k - 1) * 100)}%`).join(', ') + '로' : '시간이 지날수록'; };
  const st0RegLen = () => (app.st && app.st.regLen) || 10; // 도움말: 정규 시즌 주 수(리그 6구단 두 번씩 = 10주)
  const verLabel = () => G.BUILD ? `${esc(G.BUILD.name)} ${esc(G.BUILD.date)}` : 'v0.20';
  function renderMenuScreen() {
    const S = app.screen, back = app.back === 'main' && app.st && ['help', 'settings', 'credits'].includes(S) ? `<button data-act="setBack">게임으로</button>` : `<button data-act="goMenu">뒤로</button>`;
    let inner = '';
    if (S === 'title') {
      inner = `<div class="title-card"><div class="logo big">칼날다리 리그</div><div class="press">아무 키나 누르세요</div></div>
        <div class="foot"><span>${verLabel()}</span><span>© 칼날다리 리그 팀</span></div>`;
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
        </nav></div><div class="foot"><span>${verLabel()}</span><span>© 칼날다리 리그 팀</span></div>`;
    } else if (S === 'newgame') {
      const ng = app.ng = app.ng || { name: '', mark: '', color: PALETTE[0], shape: 'shield', diff: 'normal', slot: app.ngSlot || (slotsInfo().find(x => !x.st) || { i: 1 }).i, ok: false }; app.ngSlot = null;
      const occupied = !!loadSlot(ng.slot);
      inner = `<div class="panel newgame"><h2>구단 만들기</h2>
        <div class="ng-grid"><div class="ng-prev"><img id="ngCrest" class="crest" src="${crestUrl(ngTeam(), 120)}" style="width:120px;height:120px"><b id="ngName" style="color:${tcol(ng.color)}">${esc(ng.name || '우리동네 FC')}</b><div class="ng-sq" style="--c:${ng.color}">${['TANK', 'FIGHTER', 'MARKSMAN', 'MAGE', 'SUPPORT'].map(r => G.HEROES.find(h => h.role === r)).filter(Boolean).map(h => unitPic(h, 2)).join('')}</div><span class="dim" style="font-size:11px">시즌 1 · ${G.DIFFICULTY[ng.diff].label}</span></div>
        <div class="ng-form">
          <label>구단 이름</label><input id="teamName" data-ng="name" maxlength="16" placeholder="예: 우리동네 FC" value="${esc(ng.name)}">
          ${G.EMBLEMS && G.LOOKS_READY && !G.LOOKS_OFF ? (() => { const cur = G.emblemOf(ngTeam()) || 'letter'; return `<label>문장 상징</label><div class="ng-emb" role="radiogroup" aria-label="문장 상징">${G.EMBLEMS.map(e => `<button class="${cur === e.key ? 'on' : ''}" data-act="ngSet" data-k="emblem" data-id="${e.key}" title="${e.ko}" aria-label="${e.ko}${cur === e.key ? ' (선택됨)' : ''}"><img src="${G.crestDataUrl({ name: e.ko, emblem: e.key, color: ng.color || PALETTE[0], shape: ng.shape }, 32, true)}" width="32" height="32" alt=""></button>`).join('')}<button class="ng-emb-l ${cur === 'letter' ? 'on' : ''}" data-act="ngSet" data-k="emblem" data-id="letter" title="이름 첫 글자 또는 고른 글자">글자</button></div>${cur === 'letter' ? `<input data-ng="mark" maxlength="1" style="width:60px;margin-top:6px" placeholder="${esc(ngTeam().name[0])}" value="${esc(ng.mark)}" aria-label="문장 글자">` : ''}`; })() : `<label>문장 글자</label><input data-ng="mark" maxlength="1" style="width:60px" placeholder="${esc(ngTeam().name[0])}" value="${esc(ng.mark)}">`}
          <label>구단 색</label><div class="swatches">${PALETTE.map(c => `<button class="sw ${ng.color === c ? 'on' : ''}" data-act="ngSet" data-k="color" data-id="${c}" style="--c:${c}" aria-label="구단 색 ${PALETTE.indexOf(c) + 1}번${ng.color === c ? ' (선택됨)' : ''}"></button>`).join('')}</div>
          <label>문장 모양</label><div class="row">${[['shield', '방패'], ['round', '원형'], ['banner', '깃발']].map(([k, v]) => `<button class="${ng.shape === k ? 'primary' : ''}" data-act="ngSet" data-k="shape" data-id="${k}">${v}</button>`).join('')}</div>
          <label>난이도</label><div class="row">${Object.entries(G.DIFFICULTY).map(([k, v]) => `<button class="${ng.diff === k ? 'primary' : ''}" data-act="ngSet" data-k="diff" data-id="${k}">${v.label}</button>`).join('')}</div><p class="dim" style="font-size:12px;margin-top:4px">${{ easy: '시작 선수단이 3부 상위권 · 시작 예산 2,500G', normal: '시작 선수단이 3부 중위권 · 시작 예산 1,750G', hard: '시작 선수단이 3부 중하위권 · 시작 예산 1,500G' }[ng.diff || 'normal']}</p>
          <label>저장 슬롯</label><div class="row">${SLOTS.map(i => `<button class="${ng.slot === i ? 'primary' : ''}" data-act="ngSet" data-k="slot" data-id="${i}">슬롯 ${i}${loadSlot(i) ? ' (사용 중)' : ''}</button>`).join('')}</div>
          ${occupied ? `<label class="warn"><input type="checkbox" data-ng="ok" ${ng.ok ? 'checked' : ''}> ${G.OPS_V2 ? `${slotWho({ i: ng.slot, st: loadSlot(ng.slot) })} 기록을 지우고 새로 시작합니다 (되돌릴 수 없음)` : `슬롯 ${ng.slot}의 기존 기록을 지우고 새로 시작합니다`}</label>` : ''}
        </div></div>
        <div class="row" style="margin-top:16px">${back}<span class="spacer"></span><button class="primary big" data-act="new" ${occupied && !ng.ok ? 'disabled' : ''}>리그 시작</button></div></div>`;
    } else if (S === 'slots' && G.OPS_V2) {
      inner = `<div class="panel sv2"><h2>불러오기</h2><div class="sv2-list">${slotsInfo().map(slotCard).join('')}</div>
        <p class="dim sv2-note">혼자 하기 기록은 이 브라우저에 자동 저장됩니다. 주가 넘어가거나 감독이 무언가를 바꿀 때마다 저장되고, 저장 슬롯은 3개입니다.</p><div class="row">${back}</div></div>`;
    } else if (S === 'slots') {
      inner = `<div class="panel"><h2>불러오기</h2><div class="slots">${slotsInfo().map(x => `<div class="slot-row"><span class="sn">슬롯 ${x.i}</span><span class="sl">${slotLine(x)}</span>
        ${x.st ? `${x.st.broken ? '' : `<button class="primary" data-act="loadSlot" data-id="${x.i}">불러오기</button>`}${app.delArm === x.i ? `<button class="danger" data-act="delSlot" data-id="${x.i}">정말 지우기</button>` : `<button data-act="delSlot" data-id="${x.i}">지우기</button>`}` : ''}</div>`).join('')}</div>
        <p class="dim" style="margin-top:10px">혼자 하기 기록은 이 브라우저에 자동 저장됩니다.</p><div class="row" style="margin-top:12px">${back}</div></div>`;
    } else if (S === 'settings' && G.OPS_V2) { // ⑨ 설정 v2: 묶음별 정리, 바로 적용·저장, 기본값 되돌리기
      const T = G.SETTINGS, D = G.SETTINGS_DEFAULT || {}, tg = (k, l, d) => `<label class="tg st2-t"><input type="checkbox" data-set="${k}" ${T[k] ? 'checked' : ''}><em class="st2-oo${T[k] ? ' on' : ''}">${T[k] ? '켬' : '끔'}</em><span><b>${l}${T[k] !== D[k] ? ' <i class="st2-ch">바꿈</i>' : ''}</b><span class="dim">${d}</span></span></label>`;
      const vol = Math.round((T.vol ?? 0.6) * 100), same = Object.keys(D).every(k => T[k] === D[k]);
      inner = `<div class="panel st2"><h2>설정</h2><div class="st2-cols">
        <section class="st2-g"><h3>경기 화면</h3><label class="st2-l">경기 기본 배속${T.speed !== D.speed ? ' <i class="st2-ch">바꿈</i>' : ''}</label><div class="row st2-sp">${[1, 2, 4, 8].map(v => `<button class="${T.speed === v ? 'primary' : ''}" data-act="setSpeed" data-id="${v}">${v}배속</button>`).join('')}</div>
          ${tg('shake', '화면 흔들림', '처치·넥서스 파괴·일부 궁극기 때 화면이 흔들립니다')}${tg('flash', '화면 번쩍임', '넥서스 파괴 때 화면이 밝게 번쩍입니다. 빛에 민감하면 끄세요')}
          ${tg('nums', '피해 숫자', '큰 피해가 들어가면 숫자가 뜹니다')}${tg('names', '선수 이름 항상 표시', '끄면 체력바만 보이고, 마우스를 올리거나 선수를 고르면 이름이 뜹니다')}</section>
        <div><section class="st2-g"><h3>소리</h3>${tg('sound', '효과음', '타격·처치·넥서스 파괴·버튼 소리')}
          <label class="st2-l">음량 <b>${vol}%</b>${T.vol !== D.vol ? ' <i class="st2-ch">바꿈</i>' : ''}</label><input class="st2-vol" type="range" min="0" max="100" value="${vol}" data-vol="1" aria-label="음량" ${T.sound ? '' : 'disabled'}>${T.sound ? '' : '<span class="dim st2-n">효과음이 꺼져 있어 음량은 쓰이지 않습니다</span>'}</section>
        <section class="st2-g"><h3>화면 크기</h3><p class="st2-n">운영 화면은 창 크기에 맞춰 1·1.25·1.5·2배로 자동 확대됩니다. 지금 <b>${app.uiZ || 1}배</b>. 경기 화면은 도트가 고르게 보이도록 정수배로 맞춥니다.</p></section></div></div>
        <p class="dim st2-n">바꾸면 바로 적용되고 이 브라우저에 저장됩니다(다시 켜도 유지). 경기 중 일시정지 화면에서도 바꿀 수 있습니다.</p>
        <div class="row">${back}<span class="spacer"></span><button class="${app.armReset ? 'danger' : ''}" data-act="resetSettings" ${same ? 'disabled' : ''}>${app.armReset ? '한 번 더 누르면 기본값으로 되돌립니다' : '기본값으로 되돌리기'}</button></div></div>`;
    } else if (S === 'settings') {
      const T = G.SETTINGS, tg = (k, l, d) => `<label class="tg"><input type="checkbox" data-set="${k}" ${T[k] ? 'checked' : ''}><span><b>${l}</b><span class="dim">${d}</span></span></label>`;
      inner = `<div class="panel"><h2>설정</h2>
        <label>경기 기본 배속</label><div class="row" style="margin-bottom:14px">${[1, 2, 4, 8].map(v => `<button class="${T.speed === v ? 'primary' : ''}" data-act="setSpeed" data-id="${v}">${v}배속</button>`).join('')}</div>
        ${tg('shake', '화면 흔들림', '처치·넥서스 파괴 때 화면이 흔들립니다')}${tg('flash', '화면 번쩍임', '넥서스 파괴 때 화면이 밝게 번쩍입니다. 빛에 민감하면 끄세요')}
        ${tg('nums', '피해 숫자', '큰 피해가 들어가면 숫자가 뜹니다')}${tg('names', '선수 이름 항상 표시', '끄면 체력바만 보이고, 유닛에 마우스를 올리거나 선수를 고르면 이름이 뜹니다')}
        ${tg('sound', '효과음', '타격·처치·넥서스 파괴·버튼 소리')}
        <label>음량 <span class="dim">${Math.round((T.vol ?? 0.6) * 100)}%</span></label><input type="range" min="0" max="100" value="${Math.round((T.vol ?? 0.6) * 100)}" data-vol="1" style="width:240px"><div class="row" style="margin-top:12px"><button data-act="setBack">돌아가기</button></div></div>`;
    } else if (S === 'help' && G.OPS_V2) { // ⑨ 도움말 v2: 왼쪽 주제 목록, 오른쪽 한 주제(스크롤 없이), 규칙 수치는 코드 값 그대로
      const D = G.DRAFT_ORDER || [], chip = ([k, s]) => `<i class="hp-ch ${s ? 'r' : 'b'} ${k}">${s ? '레드' : '블루'} ${k === 'ban' ? '밴' : '픽'}</i>`;
      const pay = G.MATCH_PAY || [240, 80], fc = G.FAC_COST || [1500, 3000, 5000];
      const HT = [
        ['흐름', '한 해의 흐름', `<div class="hp-first"><b>처음 할 일 3가지</b><ol><li>이번 주 화면에서 <b>스폰서 편지</b>를 열어 한 곳을 고릅니다. 한 해 수입이 여기서 정해집니다.</li><li><b>선수단</b>에서 주전 3명의 역할과 잘 다루는 영웅(숙련)을 봅니다. 훈련은 코치가 짜 주니 처음엔 그대로 둬도 됩니다.</li><li>이번 주 화면의 <b>밴픽 시작</b>을 누르고, 숙련이 높은 영웅을 선수마다 나눠 고른 뒤 전술을 정해 경기를 시작합니다.</li></ol></div><p>한 해는 <b>봄 시즌 → 여름 시즌 → 천하제일전(세계 대회) → 비시즌</b> 순서입니다.</p><ul>
          <li>봄·여름: 리그마다 6개 구단이 ${st0RegLen()}주 동안 두 번씩 맞붙고, 정규 4위까지 계단식 플레이오프를 치릅니다. 모든 대결은 <b>3판 2선승</b>, 결승만 <b>5판 3선승</b>입니다. 3위와 4위가 준플레이오프, 승자가 2위와 플레이오프, 마지막 승자가 정규 1위와 결승.</li>
          <li>플레이오프 순위대로 포인트가 쌓입니다(봄 60·40·30·20, 여름 100·70·50·30).</li>
          <li>1부 리그 여름 우승팀과 포인트 1위가 천하제일전에 나가고, 다음 두 팀이 대표 선발전으로 마지막 자리를 다툽니다. 천하제일전은 8팀 조별 리그 → 4강 → 결승(5판 3선승).</li>
          <li>이적 기간은 봄·여름 개막 주와 비시즌뿐입니다. 정규 시즌 ${Math.floor(st0RegLen() / 2)}주차와 비시즌에 밸런스 패치가 있습니다.</li></ul>`],
        ['경기', '3대3 경기와 판정', `<ul><li>바위·석벽·수풀이 흩어진 넓은 결투장에서 <b>3대3</b>으로 싸웁니다. 미니언과 포탑은 없고 진영마다 <b>넥서스 1개</b>만 있습니다. 상대 넥서스를 먼저 부수면 그 세트를 이깁니다.</li><li>가운데 광장과 위·아래 우회로가 있습니다. 장애물은 지나갈 수 없고 시야와 직선 공격을 막습니다. 수풀에 들어간 영웅은 상대에게 보이지 않습니다(같은 수풀·아주 가까이·공격하면 드러남).</li>
          <li>출전하는 주전은 선수단 순서 <b>앞 3명</b>입니다. 선수단은 3~5명(주전 3 + 후보 최대 2).</li>
          <li>기지 회복 샘은 없습니다. 영웅은 역할마다 아주 조금씩 스스로 회복하고(탱커가 가장 많이), 전장 가운데 위·아래의 <b>회복 발판</b>을 먼저 밟은 팀이 회복합니다. 발판은 ${hpPad()}</li>
          <li><b>결전의 시간</b>: ${hpSiege()} 넥서스가 받는 피해가 늘어납니다. 점수판 시계 옆에 현재 값이 보입니다.</li>
          <li>영웅마다 패시브·일반 스킬·궁극기가 있고 선수가 알아서 씁니다. 경기 중 감독은 지시(균형·돌격·포킹·운영)만 바꿀 수 있습니다.</li></ul>
          <h4>${hpMax()}분 안에 넥서스가 안 부서지면</h4><ol class="hp-ol"><li>넥서스 체력이 더 많이 남은 팀(2%p 이상 차이)</li><li>비슷하면 팀 처치 수가 많은 팀</li><li>그래도 같으면 영웅에게 준 피해가 많은 팀</li></ol>`],
        ['시리즈', '3판 2선승과 피어리스', `<ul><li>모든 대결은 <b>3판 2선승</b>(결승은 <b>5판 3선승</b>)입니다. 순위는 시리즈 승패 → 세트 득실 → 맞대결 순서로 정합니다.</li>
          <li><b>하드 피어리스</b>: 한 시리즈에서 어느 팀이든 한 번 고른 영웅은 남은 세트에서 양 팀 모두 다시 고를 수 없습니다. 밴픽 화면에 '사용' 표시로 잠깁니다.</li>
          <li><b>진영</b>: 1세트는 홈 팀이 블루. 2세트부터는 <b>앞 세트에서 진 팀</b>이 블루(선밴·선픽)와 레드(막픽) 중 고릅니다.</li>
          <li>5판 3선승의 밴: 1~3세트는 팀당 2밴, 4세트는 팀당 1밴, 5세트는 밴 없이 남은 영웅에서 3명씩 고릅니다.</li>
          <li>경기 수당과 스폰서 승리 보너스는 세트가 아니라 <b>시리즈마다 한 번</b> 받습니다.</li></ul>`],
['밴픽', '밴픽', `<p>각 팀이 <b>2명씩 밴</b>하고 <b>3명씩 고릅니다</b>. 블루 진영이 선밴·선픽, 레드 진영이 막픽입니다. 앞 세트에서 쓴 영웅은 피어리스로 잠깁니다.</p><div class="hp-seq">${D.map(chip).join('')}</div>
          <ul><li>영웅끼리 상성과 조합이 있지만 표로는 나오지 않습니다. 경기를 보고, 리그 탭과 영웅 도감의 승률로 알아내세요.</li>
          <li>선수마다 영웅 숙련이 다릅니다. 잘 다루는 영웅을 맡기면 더 잘 싸웁니다. 고를 때 툴팁에 우리 주전의 숙련이 보입니다.</li>
          <li>밴픽은 감독이 직접 합니다. 남은 영웅만 보기, 한 번 더 눌러 확정으로 빠르게 고를 수 있습니다.</li></ul>`],
        ['훈련', '선수와 훈련', `<p>피지컬·팀워크와 영웅 숙련이 경기력을 정합니다. 훈련 탭에서 선수마다 한 주의 훈련을 정하면 주가 끝날 때 반영됩니다.</p>
          <table class="hp-t"><tr><th>훈련</th><th>효과</th></tr><tr><td>코치 맡김</td><td>컨디션 55 미만이면 휴식, 아니면 가장 낮은 능력치</td></tr><tr><td>피지컬·팀워크</td><td>그 능력치가 오름. 컨디션 +2(숙소 단계마다 +1)</td></tr><tr><td>영웅 숙련</td><td>고른 영웅 숙련이 오름(분석실 단계마다 +30%)</td></tr><tr><td>휴식</td><td>컨디션 +18(숙소 단계마다 +4)</td></tr></table>
          <ul><li>어릴수록 잘 큽니다(20세 이하 가장 빠름). 잠재력에 닿으면 더 크지 않고, 27세부터는 해마다 조금씩 떨어집니다.</li><li>훈련장 단계마다 성장 +12%. 훈련 화면에 다음 주 예상 범위가 보입니다.</li></ul>`],
        ['이적', '영입과 이적', `<ul><li>자유계약 선수는 이적료(주급 4주치)만 내면 데려옵니다. 다른 구단 선수는 더 비싸고, 이적료는 그 구단이 가져갑니다.</li>
          <li>간판 선수, 원클럽맨 특성 선수, 최소 인원(3명)뿐인 팀의 선수는 팔지 않습니다.</li>
          <li>오래 팔리지 않은 자유계약 선수는 주마다 몸값을 조금씩 낮추고(최대 45%), 두 해 가까이 아무도 부르지 않으면 은퇴할 수 있습니다.</li>
          <li>계약이 남은 선수를 방출하면 위약금을 냅니다. 돈이 드는 결정과 방출은 같은 버튼을 한 번 더 눌러야 확정됩니다.</li></ul>`],
        ['재정', '돈과 시설', `<ul><li>시즌마다 스폰서 제안 셋 중 하나를 고릅니다. 안정형은 매주, 성과형은 이길 때마다, 우승 도전형은 여름 시즌·천하제일전 우승 때 크게 줍니다.</li>
          <li>경기 수당(1부 기준): 시리즈마다 승리 ${pay[0]}G, 패배 ${pay[1]}G. 상금(1부 기준): 봄·여름 우승 1,500G, 준우승 600G, 정규 1위 600G, 천하제일전 우승 3,000G·준우승 1,200G. 2부는 75%, 3부는 55%.</li>
          <li>매주 선수 주급과 시설 유지비(단계마다 ${G.FAC_UPKEEP || 40}G)가 나갑니다.</li>
          <li>시설 공사비: 1단계 ${fc[0].toLocaleString()}G · 2단계 ${fc[1].toLocaleString()}G · 3단계 ${fc[2].toLocaleString()}G. 훈련장(성장), 숙소(회복), 분석실(영웅 숙련).</li>
          <li>빚이 ${(-G.DEBT_LIMIT || 2000).toLocaleString()}G를 넘으면 영입할 수 없고, ${(-G.DEBT_LIMIT * 1.5 || 3000).toLocaleString()}G를 넘으면 구단주가 연봉이 가장 높은 선수를 정리합니다.</li></ul>`],
        ['승강', '리그와 승강', `<ul><li>1부·2부·3부 리그가 있고 리그마다 6개 구단입니다. 새 구단은 3부에서 시작합니다(온라인 리그도 모두 3부).</li>
          <li>한 해가 끝나면 연간 포인트(같으면 여름 정규 순위)로 순위를 매깁니다.</li>
          <li><b>아래 리그 1위는 바로 승격</b>, <b>위 리그 6위는 바로 강등</b>. 아래 리그 2위와 위 리그 5위는 대표 선발전 주에 승강전(3판 2선승)을 치릅니다.</li>
          <li>윗리그일수록 상대가 강하고 스폰서·상금·경기 수당도 큽니다. 천하제일전은 1부 구단만 나갑니다.</li></ul>`],
        ['조작', '조작 키', `<ul><li>Tab·Shift+Tab으로 버튼과 칸을 옮기고 Enter·Space로 누릅니다(밴픽 영웅 칸, 선수 이름 포함).</li><li>운영 화면 Esc = 메뉴, 경기 중 Esc = 일시정지, 밴픽 중 Esc 두 번 = 밴픽 취소.</li><li>메인 메뉴는 위아래 방향키로 고릅니다.</li></ul>`],
      ];
      const cur = HT.find(x => x[0] === app.helpTab) || HT[0];
      inner = `<div class="panel hp2"><h2>도움말</h2><div class="hp-cols"><nav class="hp-nav">${HT.map(([k, t]) => `<button class="${k === cur[0] ? 'on' : ''}" data-act="helpTab" data-id="${k}">${t}</button>`).join('')}</nav>
        <article class="hp-body"><h3>${cur[1]}</h3>${cur[2]}</article></div><div class="row">${back}</div></div>`;
    } else if (S === 'help') {
      const H = [['한 시즌의 흐름', '한 해는 봄 시즌, 여름 시즌, 천하제일전(세계 대회) 순서입니다. 봄과 여름은 리그마다 6개 구단이 10주 동안 두 번씩 맞붙은 뒤 계단식 플레이오프를 3판 2선승으로 치릅니다(3위와 4위가 준플레이오프, 승자가 2위와 플레이오프, 마지막 승자가 1위와 결승). 정규 1위는 상금 600G를 받고 결승에 직행합니다. 플레이오프 순위대로 포인트가 쌓이고(여름이 더 큼), 1부 리그의 여름 우승팀과 포인트 1위가 천하제일전에 나가며 다음 두 팀은 대표 선발전으로 마지막 자리를 다툽니다. 천하제일전은 다른 지역 강팀 5팀과 함께 8팀이 조별 리그를 치르고, 4강은 3판 2선승, 결승은 5판 3선승입니다. 이적 기간은 봄·여름 개막 주와 비시즌뿐입니다.'],
        ['리그와 승강', '1부·2부·3부 리그가 있고 리그마다 6개 구단입니다. 새 구단은 3부에서 시작합니다(온라인 리그도 친구들이 모두 3부에서 출발). 한 해가 끝나면 연간 포인트(같으면 여름 정규 순위)로 순위를 매겨, 아래 리그 1위는 바로 승격하고 위 리그 6위는 바로 강등됩니다. 아래 리그 2위와 위 리그 5위는 대표 선발전 주에 승강전(3판 2선승)을 치릅니다. 윗리그일수록 상대 선수가 강하고, 스폰서·상금·경기 수당도 큽니다(1부 기준 2부 75%, 3부 55%). 천하제일전은 1부 리그 구단만 나갑니다. 리그 탭에서 다른 리그 순위도 볼 수 있습니다.'],
        ['밴픽', '각 팀이 2명씩 밴하고 3명씩 고릅니다. 영웅끼리는 상성과 조합이 있지만 어디에도 표로 나오지 않습니다. 경기를 보고, 리그 탭과 영웅 도감의 승률을 보고 알아내세요. 선수마다 영웅 숙련이 달라서, 잘 다루는 영웅을 고르는 것도 중요합니다.'],
        ['조작 키', 'Tab·Shift+Tab으로 버튼과 칸을 옮겨 다니고 Enter나 Space로 누릅니다(밴픽 영웅 칸, 선수 이름 포함). 운영 화면에서 Esc는 메뉴, 경기 중 Esc는 일시정지, 밴픽 중 Esc를 두 번 누르면 밴픽 취소입니다. 메인 메뉴는 위아래 방향키로 고릅니다. 돈이 드는 결정(스폰서, 시설, 영입, 이적, 재계약)과 방출은 같은 버튼을 한 번 더 눌러야 확정됩니다.'],
        ['경기', '장애물과 수풀이 있는 넓은 결투장에서 3대3으로 싸우고, 상대 넥서스를 먼저 부수면 이깁니다. 미니언·포탑은 없습니다. 영웅마다 패시브·스킬·궁극기가 있고 선수가 알아서 씁니다(영웅 도감에서 설명을 볼 수 있습니다). 경기 중에는 감독 지시(균형·돌격·포킹·운영)만 바꿀 수 있습니다. 8분 안에 넥서스가 부서지지 않으면 넥서스 남은 체력, 비슷하면 팀 처치 수, 그래도 같으면 영웅에게 준 피해로 판정합니다.'],
        ['선수와 훈련', '피지컬·팀워크·영웅 숙련이 성능을 정합니다. 어린 선수일수록 잘 크고, 27세부터 조금씩 떨어집니다. 컨디션이 낮으면 휴식시키세요. 특성은 로스터 탭 아래 사전에서 볼 수 있습니다.'],
        ['영입과 이적', '이적시장 탭에서 자유계약 선수는 이적료(주급 4주치)만 내면 데려옵니다. 다른 구단 선수도 살 수 있지만 더 비싸고, 이적료는 그 구단이 가져갑니다. 간판 선수, 원클럽맨 특성 선수, 선수가 최소 인원(3명)뿐인 팀의 선수는 팔지 않습니다. 오래 팔리지 않은 자유계약 선수는 주마다 몸값(주급·이적료)을 조금씩 낮추고(최대 45%), 두 해 가까이 아무도 부르지 않으면 은퇴할 수 있습니다. 선수 이름을 누르면 상세 정보가 열립니다.'],
        ['돈', '시즌마다 스폰서 제안 세 개 중 하나를 고릅니다. 안정형은 매주 많이, 성과형은 이길 때마다, 우승 도전형은 여름 시즌이나 천하제일전에서 우승하면 크게 줍니다(봄 우승은 해당 없음). 경기 수당은 1부 기준 세트마다 승리 240G, 패배 80G입니다. 선수 주급은 계약(영입·재계약) 때 그 시점 실력으로 정해지고 종합이 높을수록 가파르게 비쌉니다. 빚이 2,000G를 넘으면 영입할 수 없고, 3,000G를 넘으면 구단주가 연봉이 가장 높은 선수를 정리합니다. 상금은 1부 기준 봄·여름 우승 1,500G, 준우승 600G, 정규 1위 600G(아래 리그는 줄어듦), 천하제일전 우승 3,000G, 준우승 1,200G입니다. 주급과 시설 유지비는 매주 나갑니다. 계약이 남은 선수를 방출하면 위약금을 냅니다.']];
      inner = `<div class="panel help-pg"><h2>도움말</h2>${H.map(([h, t]) => `<h3>${h}</h3><p>${t}</p>`).join('')}<div class="row" style="margin-top:12px">${back}</div></div>`;
    } else if (S === 'credits') {
      inner = `<div class="panel credits"><div class="logo">칼날다리 리그</div>
        <h3>기획·감독</h3><p>칼날다리 리그 팀</p><h3>개발 지원</h3><p>Claude (Anthropic)</p>
        <h3>그림</h3><p>영웅 얼굴·전투 도트: Google Gemini로 만든 원본을 줄여 도트로 다듬음<br>무겸·화린·우전 전투 도트: ChatGPT로 만든 원화를 보고 손으로 찍음<br>경기장: PixelLab으로 만든 원본을 손질 · 시설과 화면 무늬: 코드로 직접 찍은 도트</p>
        <h3>글꼴</h3><p>Galmuri (quiple, SIL Open Font License 1.1)</p>
        <h3>효과음</h3><p>코드로 직접 합성 (WebAudio)</p><h3>온라인</h3><p>Firebase (Google)</p><div class="row" style="margin-top:12px">${back}</div></div>`;
    } else if (S === 'online' && G.OPS_V2) { // ⑨ 온라인 대기실 v2: 로그인 상태 / 이어하기 / 새 리그 / 코드로 참가 / 규칙 요약
      const O = G.Online, ol = app.ol || {}, last = O && O.ready && O.user ? O.lastLeague() : null;
      let body;
      if (!O || !O.configured()) body = '<section class="ol2-c"><h3>온라인 리그를 쓸 수 없습니다</h3><p>이 빌드에는 온라인 서버 설정이 없습니다. 혼자 하기는 그대로 할 수 있습니다.</p></section>';
      else if (!O.ready) body = O.failed ? '<section class="ol2-c bad"><h3>온라인 서버에 연결하지 못했습니다</h3><p>인터넷 연결이나 광고 차단 확장을 확인한 뒤 다시 시도하세요. 혼자 하기 기록에는 영향이 없습니다.</p><button class="primary" data-act="retryOnline">다시 시도</button></section>' : '<section class="ol2-c"><h3>연결하는 중…</h3><p class="dim">온라인 서버를 불러오고 있습니다.</p></section>';
      else if (!O.user) body = '<section class="ol2-c"><h3>Google 계정으로 들어옵니다</h3><p>친구마다 구단 하나씩 맡습니다. 로그인하면 리그를 열거나 초대 코드로 참가할 수 있습니다.</p><button class="primary" data-act="login">Google로 로그인</button></section>';
      else body = `<div class="ol2-who"><span class="dim">로그인</span> <b>${esc(O.user.displayName || '감독')}</b><button data-act="logout">로그아웃</button></div>
        ${app.olLegacy ? `<section class="ol2-c ol2-up"><div><h3>이전 버전 리그 옮기기</h3><p>초대 코드 <b>${esc(app.olLegacy)}</b>는 5대5 시절(v0.20)에 만든 리그입니다. 새 버전(3대3)으로 옮기면 구단마다 주전 3명으로 바뀌고, 예전 게임으로는 더 열 수 없습니다. 되돌릴 수 없습니다.</p></div><button class="${app.armUp === app.olLegacy ? 'danger' : 'primary'}" data-act="upgradeLeague" data-id="${esc(app.olLegacy)}">${app.armUp === app.olLegacy ? '확인: 새 버전으로 옮기기' : '새 버전으로 옮기기'}</button></section>` : ''}
        ${last ? `<section class="ol2-c ol2-last"><div><h3>지난 리그 이어하기</h3><p>초대 코드 <b>${esc(last)}</b></p></div><button class="primary" data-act="openLeague" data-id="${esc(last)}">이어하기</button></section>` : ''}
        <label class="ol2-l" for="teamName">내 구단 이름 <span class="dim">(새 리그·참가 모두 이 이름을 씁니다)</span></label><input id="teamName" data-ol="name" maxlength="16" placeholder="예: 우리동네 FC" value="${esc(ol.name || '')}">
        <div class="ol2-cols"><section class="ol2-c"><h3>새 리그 열기</h3><p>방장이 됩니다. 만든 뒤 나오는 초대 코드 6자리를 친구에게 알려 주세요. 최대 6명.</p><button class="primary" data-act="createLeague">리그 개설</button></section>
          <section class="ol2-c"><h3>초대 코드로 참가</h3><p>방장에게 받은 코드를 넣으세요.</p><div class="row"><input id="joinCode" data-ol="code" maxlength="6" placeholder="초대 코드" value="${esc(ol.code || '')}"><button class="primary" data-act="joinLeague">참가</button></div></section></div>
        <ul class="ol2-rule"><li>매주 마감 시각까지 각자 선수단·훈련·밴픽 순서·전술을 정하고 '준비 완료'를 누릅니다. 마감 뒤 방장이 경기를 진행합니다.</li>
          <li>밴픽·전술은 마감 전까지 방장을 포함해 아무도 볼 수 없습니다. 경기는 3대3, 주전은 선수단 앞 3명입니다.</li>
          <li>방장이 마감 뒤 이틀 넘게 진행하지 않으면 다른 감독이 방장을 넘겨받을 수 있고, 리그를 떠난 감독의 구단은 코치진이 맡습니다.</li></ul>`;
      inner = `<div class="panel ol2"><h2>친구와 온라인 리그</h2>${body}<div class="row ol2-foot">${back}</div></div>`;
    } else if (S === 'online') {
      inner = `<div class="panel"><h2>친구와 온라인 리그</h2><label>구단 이름</label><input id="teamName" maxlength="16" placeholder="예: 우리동네 FC" value="">${onlineStartHtml().replace(/^<div class="panel"><h3>친구와 온라인 리그/, '<div><h3 class="dim" style="font-size:13px">')}<div class="row" style="margin-top:12px">${back}</div></div>`;
    }
    if (G.TITLE_V2 && S === 'title') inner = `<div class="title-card v2"><div class="press">아무 키나 누르세요</div></div><div class="foot"><span>${verLabel()}</span><span>© 칼날다리 리그 팀</span></div>`;
    if (G.TITLE_V2 && S === 'menu') inner = inner.replace('<div class="mm"><div class="logo">칼날다리 리그</div>', '<div class="mm v2">');
    $app.innerHTML = (G.TITLE_V2 ? `<div class="title-bg t2"><canvas id="tcv" width="640" height="360"></canvas></div>` : `<div class="title-bg"><div class="sky" style="background-image:url(${titleSky()})"></div><canvas id="demo" width="${G.MAP.W}" height="${G.MAP.H + 40}"></canvas></div>`)
      + `<div class="start ${S}${S === 'title' || S === 'menu' ? '' : ' ps'}">${inner}</div>`;
    if (S === 'menu') document.querySelector('.mm-i:not(:disabled)')?.focus({ preventScroll: true });
    if (G.TITLE_V2) startTitleV2(); else startDemo();
  }
  function ngTeam() { const ng = app.ng || {}; return { name: (ng.name || '우리동네 FC').trim() || '우리동네 FC', color: ng.color || PALETTE[0], mark: ng.mark, shape: ng.shape, emblem: ng.emblem, human: true }; }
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
  // 타이틀 v2(GPT 13차): 640x360 도트 장면(협곡 원경+경기장 다리+양 진영 포탑·코어, tools/title/compose.py) + 도트 로고(tools/title/logo.py)
  // 움직임 = 구름이 하늘 칸으로만 흐름 · 폭포 물줄기가 아래로 흐름 · 결정이 천천히 밝아졌다 돌아옴 · 다리 위 시범 영웅 3:3. 크기는 화면 정수배(작은 창은 위 기준 잘라 씀)
  const T2 = { W: 640, H: 360, floor: 292 };
  function titleV2Fit() {
    const cv = document.getElementById('tcv'); if (!cv) return;
    const z = app.uiZ || 1, s = Math.max(innerWidth / T2.W, innerHeight / T2.H), f = Math.floor(s);
    const k = f >= 1 && f * T2.W >= innerWidth * 0.9 && f * T2.H >= innerHeight * 0.9 ? f : Math.ceil(s) * T2.W <= innerWidth * 1.12 ? Math.ceil(s) : s; // 정수배 우선(테두리 10%까지·잘림 12%까지), 1600x900 처럼 둘 다 안 되면 화면에 맞춤
    const w = T2.W * k, h = T2.H * k, top = h > innerHeight ? -Math.min(h - innerHeight, 13 * k) : (innerHeight - h) / 2; // 넘치면 로고가 위 끝에 붙을 때까지만 올리고 나머지는 아래(다리 아치)를 자름
    Object.assign(cv.style, { width: w / z + 'px', height: h / z + 'px', left: (innerWidth - w) / 2 / z + 'px', top: top / z + 'px' });
    T2.k = k;
  }
  function t2Clouds() { // 노을 구름 3덩이(밝은 면·그늘 면 2색, 가장자리 디더)
    const mk = (w, h, seed) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'), r = G.makeRng(seed);
      const blobs = Array.from({ length: 5 }, (_, i) => { const rx = w * (0.1 + r() * 0.08), ry = h * (0.28 + r() * 0.14); return [Math.max(rx, Math.min(w - rx, w * (0.2 + 0.6 * i / 4) + (r() - 0.5) * 6)), h * (0.5 + (r() - 0.5) * 0.08), rx, ry]; }); // 덩이가 캔버스 밖으로 나가면 가장자리가 직선으로 잘려 보이므로(GPT 18차) 중심을 안쪽에 둔다
      for (let y = 0; y < h; y++) for (let X = 0; X < w; X++) { let v = 0; for (const [cx, cy, rx, ry] of blobs) v = Math.max(v, 1 - ((X - cx) / rx) ** 2 - ((y - cy) / ry) ** 2);
        if (v <= 0 || (v < 0.18 && (X + y) % 2)) continue; x.fillStyle = y > h * 0.62 ? '#c9786f' : v > 0.55 && y < h * 0.45 ? '#f6c39a' : '#e39a82'; x.fillRect(X, y, 1, 1); }
      return c; };
    return [[mk(96, 18, 3), 0, 52, 3.2], [mk(64, 14, 7), 230, 30, 4.4], [mk(120, 20, 11), 420, 78, 2.6], [mk(54, 12, 5), 560, 18, 5.0]];
  }
  function startTitleV2() {
    titleV2Fit(); if (T2.running) return;
    const ld = n => { const im = new Image(); im.src = 'img/title/' + n; return im; };
    T2.img = T2.img || { scene: ld('scene.png'), sky: ld('skymask.png'), fall: ld('fallmask.png'), cry: ld('crystal.png'), logo: ld('logo.png') };
    T2.clouds = T2.clouds || t2Clouds();
    if (!T2.off) { T2.off = document.createElement('canvas'); T2.off.width = T2.W; T2.off.height = T2.H; }
    T2.running = true; T2.t0 = T2.t0 || performance.now();
    const loop = () => { if (!MENU_SCREENS.has(app.screen) || !document.getElementById('tcv')) { T2.running = false; return; } drawTitleV2(); requestAnimationFrame(loop); };
    loop();
  }
  window.addEventListener('resize', () => { if (document.getElementById('tcv')) titleV2Fit(); });
  function drawTitleV2() {
    const cv = document.getElementById('tcv'), I = T2.img; if (!cv || !I.scene.complete) return;
    const x = cv.getContext('2d'), o = T2.off, ox = o.getContext('2d'), t = (performance.now() - T2.t0) / 1000, W = T2.W, H = T2.H;
    const still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    x.imageSmoothingEnabled = false; x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.drawImage(I.scene, 0, 0);
    const masked = (draw, mask, alpha) => { if (!mask.complete) return; ox.globalCompositeOperation = 'source-over'; ox.clearRect(0, 0, W, H); draw(ox);
      ox.globalCompositeOperation = 'destination-in'; ox.drawImage(mask, 0, 0); x.globalAlpha = alpha; x.drawImage(o, 0, 0); x.globalAlpha = 1; };
    const T = still ? 0 : t;
    // 구름: 하늘 칸에서만 보이게 천천히 오른쪽으로
    masked(c => { for (const [im, x0, y0, sp] of T2.clouds) { const span = W + im.width; c.drawImage(im, Math.floor(((x0 + T * sp) % span + span) % span) - im.width, y0); } }, I.sky, 0.85);
    // 폭포: 밝은 물줄기 점이 아래로 흐름(열마다 위상 다르게)
    masked(c => { c.fillStyle = '#ffffff'; for (let X = 0; X < W; X++) { const ph = (X * 37) % 11; for (let y = 40; y < H; y += 11) { const yy = y + Math.floor((T * 24 + ph) % 11); c.fillRect(X, yy, 1, 2); } } }, I.fall, 0.55);
    // 결정: 3초 주기로 살짝 밝아짐(발광 없이 색만)
    const pulse = still ? 0 : (0.5 - 0.5 * Math.cos(t * Math.PI * 2 / 3)) * 0.35;
    if (pulse > 0.01) masked(c => { c.fillStyle = '#ffffff'; c.fillRect(0, 0, W, H); }, I.cry, pulse);
    // 다리 위 시범 영웅: 블루 3명은 오른쪽을, 레드 3명은 왼쪽을 본다(32px 그림이 있는 영웅만)
    const ids = [...(G.UNIT_ART_IDS || [])].slice(0, 3);
    ids.forEach((id, i) => { const im = G.unitImg && G.unitImg(id); if (!im || !im.complete || !im.naturalWidth) return; const S = im.naturalWidth > 40 ? 0.5 : 1, w = im.naturalWidth * S, h = im.naturalHeight * S;
      const by = T2.floor - 8 + i * 9 - h, bob = still ? 0 : Math.floor((t * 1.6 + i * 0.7) % 2) * -1;
      x.drawImage(im, 228 - i * 26, by + bob, w, h);
      // 레드 쪽은 거울 복사처럼 보이지 않게 서는 자리·높이·숨쉬기 박자를 다르게(GPT 18차; 서로 다른 영웅 6명은 새 캐릭터 확정 뒤)
      const rx = W - (228 - i * 26) + [3, 9, 15][i], ry = by + [3, -3, 1][i], rb = still ? 0 : Math.floor((t * [1.3, 1.9, 1.5][i] + i * 1.3 + 0.4) % 2) * -1;
      x.save(); x.translate(rx, 0); x.scale(-1, 1); x.drawImage(im, 0, ry + rb, w, h); x.restore(); });
    if (I.logo.complete) x.drawImage(I.logo, Math.floor((W - I.logo.naturalWidth) / 2), 16);
    if (document.fonts && !T2.fontAsked) { T2.fontAsked = true; document.fonts.load('bold 12px Galmuri11'); } // 쓰는 곳이 캔버스뿐이면 글꼴을 내려받지 않아 안내 문구가 영영 안 나오던 문제
    if (app.screen === 'title' && document.fonts && document.fonts.check('bold 12px Galmuri11')) {
      if (!T2.press) { // 캔버스 글자는 가장자리가 반투명으로 번지므로 한 번 그려 알파를 0/255 로 잘라 도트 글자로 만든다
        const c = document.createElement('canvas'), q = c.getContext('2d'), txt = '아무 키나 누르세요'; q.font = 'bold 12px Galmuri11'; const tw = Math.ceil(q.measureText(txt).width);
        c.width = tw + 12; c.height = 18; q.font = 'bold 12px Galmuri11'; q.textBaseline = 'top'; q.fillStyle = '#fbf1df'; q.fillText(txt, 6, 3);
        const d = q.getImageData(0, 0, c.width, c.height), a = d.data; for (let i = 3; i < a.length; i += 4) a[i] = a[i] > 110 ? 255 : 0;
        q.putImageData(d, 0, 0); q.globalCompositeOperation = 'destination-over'; q.fillStyle = 'rgba(20,16,22,.82)'; q.fillRect(1, 1, c.width - 2, c.height - 2); q.fillStyle = '#5f6b78'; q.fillRect(0, 0, c.width, c.height); T2.press = c;
      }
      x.globalAlpha = still ? 1 : 0.6 + 0.4 * Math.round((0.5 + 0.5 * Math.cos(t * Math.PI * 2 / 1.6)) * 3) / 3; // 사라지지 않고 밝기만 4단계로 오르내림(GPT 18차)
      x.drawImage(T2.press, Math.floor((W - T2.press.width) / 2), 326); x.globalAlpha = 1;
    }
  }
  // 타이틀 뒤에서 도는 AI 시범 경기
  function startDemo() {
    if (app.demo && app.demo.running) return;
    const mkSpec = (name, ids, tactic) => ({ name, tactic, picks: ids.map((id, i) => ({ heroId: id, player: { id: name + i, name: ['Rora', 'Kum', 'Yer', 'Dul', 'Nado', 'Tel', 'Zex', 'Wolo', 'Kal', 'Pam'][i + (name === 'B' ? 5 : 0)], mech: 60, sense: 60, team: 60, condition: 80, mastery: { [id]: 60 } } })) });
    const newSim = () => {
      const r = G.makeRng(Date.now() & 0xffff), byRole = role => G.HEROES.filter(h => h.role === role).sort(() => r() - 0.5);
      const pick = () => ['TANK', 'FIGHTER', 'MARKSMAN', 'MAGE', 'SUPPORT'].sort(() => r() - 0.5).slice(0, G.TEAM_SIZE).map(role => byRole(role)[0].id);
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
    const when = st.seasonOver ? '비시즌' : st.splitOver ? `${phaseLabel(st)} 끝` : G.phaseOf(st) === 'qual' ? weekLabel(st) : G.isPlayoffWeek(st) || !G.isSplit(st) ? `${phaseLabel(st)} ${weekLabel(st)}` : `${phaseLabel(st)} ${st.week + 1}주차`;
    const rec = G.isSplit(st) && !st.splitOver ? `${t.w}승 ${t.l}패` : G.phaseOf(st) === 'worlds' && !st.seasonOver && (st.world.entrants || []).includes(t.id) ? worldStatus(st, t) : '';
    return `<header class="shelf">
      <span class="sh-team">${crest(t, 32)}<b class="tc-ink" style="--c:${t.color}">${esc(t.name)}</b></span>
      <span class="sh-when"><span>시즌 ${st.season}</span><b>${G.DIV_NAMES[G.myDiv(st)]}</b><span>${when}</span>${rec ? `<span>${rec}</span>` : ''}</span>
      <span class="spacer"></span>
      ${app.online ? `<span class="sh-code">리그 ${esc(app.online.id)}</span>` : ''}
      <span class="sh-money">${icon('coin')}<b>${t.budget.toLocaleString()}</b>G</span>
      <button data-act="sysMenu" class="sysbtn" title="메뉴 (Esc)">메뉴</button>
    </header>`;
  }
  function sideTabs() {
    const tabs = app.online ? { home: '이번 주', prep: '경기 준비', roster: '선수단', training: '훈련', market: '이적시장', club: '구단', league: '리그', heroes: '영웅 도감' }
      : { home: '이번 주', roster: '선수단', training: '훈련', market: '이적시장', club: '구단', league: '리그', heroes: '영웅 도감' };
    const TI = { home: 'home', prep: 'cal', roster: 'people', training: G.OPS_V2 ? 'dumb' : 'sword', market: G.OPS_V2 ? 'bag' : 'coin', club: 'flag', league: 'cup', heroes: 'book' };
    return `<nav class="nav">${Object.entries(tabs).map(([k, v]) => `<button data-tab="${k}" class="${app.tab === k ? 'on' : ''}" ${app.tab === k ? 'aria-current="page"' : ''}>${G.OPS_V2 ? icon(TI[k]) : ''}${v}</button>`).join('')}${G.OPS_V2 ? navFoot() : ''}</nav>`;
  }
  // 메뉴 아래 빈 자리: 이번 주 상대와 저장 상태(장식 없이 정보만)
  function navFoot() {
    const st = app.st, t = human(); if (!st || !t) return '';
    const mm = (() => { try { return myMatch(); } catch (e) { return null; } })(), o = mm ? (mm.side === 0 ? mm.b : mm.a) : null;
    const rk = o ? G.standings(st, G.divOf(o)).indexOf(o) + 1 : 0;
    const vs = o ? `<span class="nf-l">${esc(weekLabel(st))} 상대</span><b class="nf-o" title="${esc(o.name)} · ${rk}위 · ${o.w}승 ${o.l}패">${crest(o, 24)}<span>${esc(o.name)}</span></b><span class="nf-s">${rk}위 · ${o.w}승 ${o.l}패</span>`
      : st.seasonOver || st.splitOver ? `<span class="nf-l">시즌 ${st.season}</span><b class="nf-o">${st.seasonOver ? '시즌 종료' : `${esc(phaseLabel(st))} 끝`}</b>` : `<span class="nf-l">${esc(weekLabel(st))}</span><b class="nf-o">경기 없는 주</b>`;
    const at = st.savedAt ? new Date(st.savedAt) : null, hm = at ? `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}` : '';
    const sv = app.online ? '<span class="nf-l">저장</span><span class="nf-s">온라인 리그 · 서버에 저장</span>'
      : app.saveErr ? '<span class="nf-l">저장</span><span class="nf-s red">저장 실패 · 공간 확인</span>'
      : `<span class="nf-l">자동 저장</span><span class="nf-s" title="슬롯 ${app.slot}에 자동 저장됩니다">슬롯 ${app.slot}${hm ? ` · ${hm}` : ''}</span>`;
    return `<div class="nav-foot"><div class="nf-b">${vs}</div><div class="nf-b">${sv}</div></div>`;
  }

  function renderMain() {
    if (app.online && !human()) { $app.innerHTML = `<div class="wrap"><div class="panel"><h2>구단 배정 중</h2><p class="dim">리그 ${esc(app.online.id)}에서 맡을 구단을 정하고 있습니다. 오래 걸리면 새로고침하세요.</p><button data-act="toMainMenu">메인 메뉴로</button></div></div>`; return; }
    const body = { home: tabHome, prep: tabPrep, roster: tabRoster, training: tabTraining, market: tabMarket, club: tabClub, league: tabLeague, heroes: tabHeroes }[app.tab]();
    const sys = app.overlay === 'sys' ? `<div class="sys-ov ps"><div class="panel menu"><h2>메뉴</h2><div class="menu-list">
      <button class="primary mi" data-act="sysMenu"><b>계속하기</b></button>
      <button class="mi" data-act="goScreen" data-id="settings"><b>설정</b></button>
      <button class="mi" data-act="goScreen" data-id="help"><b>도움말</b></button>
      <button class="mi" data-act="toMainMenu"><b>${app.online ? '메인 메뉴로' : '저장하고 메인 메뉴로'}</b><span class="dim">${app.online ? '리그는 서버에서 계속됩니다. 탈퇴는 홈 화면에서' : `슬롯 ${app.slot}에 자동 저장됨`}</span></button></div></div></div>` : '';
    const pov = app.overlay && app.overlay.startsWith('player:') && app.st.players[app.overlay.slice(7)] ? playerCard(app.st.players[app.overlay.slice(7)]) : '';
    const cel = celebration(), emg = app.emerg ? emergBox() : '';
    $app.innerHTML = `<div class="desk${G.OPS_V2 ? ' o2' : ''}">${topBar()}${sideTabs()}<main class="room ps room-${app.tab}">${body}</main></div>` + sys + pov + cel + emg;
    fillRoom();
  }
  // 12-14 2차 피드백 2번: 화면이 세로로 길면(창 모드·16:10 등) 아래가 비었다 → 선수단은 남는 높이만큼 내용 전체를 키운다(카드·글자·그림 같이, 최대 1.35배). 훈련·도감은 폭이 빠듯해 CSS로 줄·칸을 늘린다(style.css '남는 높이')
  function fillRoom() {
    const room = document.querySelector('main.room'); if (!room || !/\broom-roster\b/.test(room.className)) return;
    const kids = [...room.children]; if (!kids.length) return;
    kids.forEach(k => { k.style.zoom = ''; });
    room.classList.add('fill-m'); // 늘이기를 끄고 내용 높이만 잰다
    const rr = room.getBoundingClientRect(), cs = getComputedStyle(room), z = rr.height / Math.max(1, room.offsetHeight); // 화면 px / CSS px(바깥 배율)
    const padT = parseFloat(cs.paddingTop) * z, padB = parseFloat(cs.paddingBottom) * z;
    const need = Math.max(...kids.map(k => k.getBoundingClientRect().bottom)) - rr.top - padT, avail = rr.height - padT - padB;
    room.classList.remove('fill-m');
    let f = Math.min(1.35, avail / Math.max(1, need)); if (f < 1.04) return;
    // 키우면 가로 폭이 줄어든다: 잘리거나 넘치는 요소 수가 원래보다 늘면(글자 잘림·칸 넘침) 배율을 낮춘다
    const els = kids.flatMap(k => [k, ...k.querySelectorAll('*')]), over = () => els.reduce((a, e) => a + (e.scrollWidth > e.clientWidth + 2 || e.scrollHeight > e.clientHeight + 2 ? 1 : 0), 0), base = over();
    for (let i = 0; i < 10; i++) { kids.forEach(k => { k.style.zoom = f.toFixed(3); }); if (room.scrollHeight <= room.clientHeight + 1 && over() <= base) break; f -= 0.04; if (f < 1.04) { kids.forEach(k => { k.style.zoom = ''; }); break; } }
  }
  window.addEventListener('resize', () => requestAnimationFrame(fillRoom));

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
    return `<div class="celeb ${champ ? 'gold' : ''}${G.OPS_V2 ? ' v2' : ''}"><div class="confetti">${conf}</div><div class="cel-in">
      ${champ ? TROPHY : crest(t, 96)}
      <span class="dim">시즌 ${st.season} ${kindName(hon)} ${champ ? '결승 승리' : '결승 패배'}</span>
      <h1 style="color:${tcol(t.color)}">${esc(t.name)}</h1>
      <h2>${champ ? '우승' : '준우승'}</h2>
      <p>${(() => { const w = hon.kind === 'worlds', f = w ? 1 : G.divPay(t), prize = champ ? Math.round((w ? 3000 : 1500) * f) + ((w || hon.kind === 'summer') ? (G.sponsorOf(t).champ || 0) : 0) : Math.round((w ? 1200 : 600) * f); return `상금 <b class="gold">${prize.toLocaleString()}G</b>${champ ? (hon.kind !== 'worlds' ? ` · 포인트 +${G.SPLIT_POINTS[hon.kind][0]}` : '') : ` · 우승 ${esc(hon.champName)}`}`; })()}${m ? ` · 결승 MVP <b>${esc(m.name)}</b>` : ''}</p>
      <div class="faces">${G.starters(st, t).map(p => { const hid = G.topHeroes(p, 1)[0]?.[0]; return `<div class="cf">${hid ? unitPic(G.HERO_BY_ID[hid], 3) : ''}<b>${esc(p.name)}</b></div>`; }).join('')}</div>
      <button class="primary" data-act="closeCeleb">계속</button></div></div>`;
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
  // 리그 소식: 저장된 경기 기록에서 매번 다시 만든다(저장 데이터는 바꾸지 않음)
  // 우리 경기 결과, 연승·연패, 순위 변화, 이변, 신인 활약, 주간 최다 처치 + 기존 행정 소식(이적·패치 등)
  function leagueNews(st, t, limit = 8) {
    const d = G.divOf(t), ph = G.phaseOf(st), ids = new Set(G.divTeams(st, d).map(x => x.id)), nm = id => G.team(st, id).name;
    const rs = st.results.filter(r => r.season === st.season && (r.phase || ph) === ph && ids.has(r.a) && G.isSerEnd(r));
    // 다전제는 마지막 세트 하나로 묶는다
    const games = []; { const by = new Map(); for (const r of rs) { const k = r.week + ':' + [r.a, r.b].sort().join(':'); by.set(k, r); } games.push(...by.values()); }
    const weeks = [...new Set(games.map(r => r.week))].sort((a, b) => a - b);
    const tableAt = w => { const T = {}; ids.forEach(id => (T[id] = { id, w: 0, l: 0, kd: 0 })); for (const r of games) if (r.week <= w && !r.playoff) { const L = r.winner === r.a ? r.b : r.a; T[r.winner].w++; T[L].l++; const s = r.series ? [r.series[0], r.series[1]] : r.score; T[r.a].kd += s[0] - s[1]; T[r.b].kd += s[1] - s[0]; }
      return Object.values(T).sort((a, b) => b.w - a.w || b.kd - a.kd); };
    const streak = (id, w) => { let n = 0, kind = null; for (const r of games.filter(g => g.week <= w && (g.a === id || g.b === id)).sort((a, b) => b.week - a.week)) { const won = r.winner === id; if (kind === null) kind = won; if (won !== kind) break; n++; } return [kind, n]; };
    const out = [];
    for (const w of weeks.slice(-3)) {
      const label = weekLabel(st, w), wk = games.filter(r => r.week === w), before = tableAt(w - 1), after = tableAt(w);
      const rank = (tab, id) => tab.findIndex(x => x.id === id) + 1;
      const mine = wk.find(r => r.a === t.id || r.b === t.id);
      if (mine) { const won = mine.winner === t.id, opp = mine.a === t.id ? mine.b : mine.a, s = mine.series || mine.score, me0 = mine.a === t.id ? 0 : 1, mvp = (mine.smvp || (mine.best ? null : mine.mvp)) && st.players[mine.smvp || mine.mvp];
        out.push({ w, us: true, text: `${won ? '승리' : '패배'}: ${nm(opp)}전 ${s[me0]} : ${s[1 - me0]}${won && mvp ? `, MVP ${mvp.name}${mvp.age <= 19 ? `(신인 ${mvp.age}세)` : ''}` : ''}` }); }
      const r0 = rank(before, t.id), r1 = rank(after, t.id);
      if (w > 0 && r0 !== r1) out.push({ w, us: true, text: `우리 순위 ${r0}위에서 ${r1}위로 ${r1 < r0 ? '올라감' : '내려감'}` });
      if (after[0].id !== before[0].id && w > 0) out.push({ w, us: after[0].id === t.id, text: `${nm(after[0].id)}, ${after[1] && after[1].w === after[0].w ? '공동' : '단독'} 선두` });
      for (const r of wk) { const L = r.winner === r.a ? r.b : r.a, rw = rank(before, r.winner), rl = rank(before, L);
        if (w > 0 && rw - rl >= 3 && r.a !== t.id && r.b !== t.id) out.push({ w, text: `이변: ${before.length}팀 중 ${rw}위 ${nm(r.winner)}, ${rl}위 ${nm(L)} 잡음` }); }
      for (const id of ids) { const [kind, n] = streak(id, w); if (n >= 3 && games.some(r => r.week === w && (r.a === id || r.b === id))) out.push({ w, us: id === t.id, text: `${nm(id)} ${n}연${kind ? '승' : '패'}` }); }
      // 신인(19세 이하) MVP
      for (const r of wk) { const id = r.smvp || (r.best ? null : r.mvp), p = id && st.players[id]; if (r === mine && mine.winner === t.id) continue; if (p && p.age <= 19 && p.teamId) out.push({ w, us: p.teamId === t.id, text: `신인 ${p.name}(${p.age}세, ${nm(p.teamId)}) 경기 MVP` }); }
    }
    // 행정 소식(이적·패치·승강 등): 이미 저장된 것 중 이번 단계 것
    for (const n of st.news.filter(n => (!n.tid || n.tid === t.id) && !/개막/.test(n.text) && !/(승리|패배) vs /.test(n.text)).slice(-6)) out.push({ w: n.week ?? 0, text: n.text, adm: true });
    return out.sort((a, b) => b.w - a.w || (b.us ? 1 : 0) - (a.us ? 1 : 0)).slice(0, limit);
  }
  function expiringPanel() {
    const t = human(), ps = t.roster.map(id => app.st.players[id]).filter(p => (p.contract ?? 2) <= 1);
    if (!ps.length) return '<h3>계약</h3><p class="dim">이번 비시즌에 계약이 끝나는 선수가 없습니다.</p>';
    return `<h3>계약 만료 예정</h3><p class="dim">재계약 안 하면 다음 시즌 FA · 29세부터 은퇴 가능</p>
      <div class="expiring">${ps.map(p => `<div class="exp-row">${avatar(p)}<b>${esc(p.name)}</b>${roleBadge(p.role)}<span class="dim">${p.age}세</span>${ovr(G.overall(p))}<span class="gold">주급 ${p.salary}</span><span class="spacer"></span>${human().budget >= G.resignFee(p) ? `<button class="primary" data-act="resign" data-id="${p.id}">재계약 2시즌 (${G.resignFee(p)}G · 새 주급 ${G.salaryOf(p)})</button>` : `<button disabled title="예산 부족">재계약 ${G.resignFee(p)}G · 예산 부족</button>`}</div>`).join('')}</div>`;
  }
  // 주간 결산: 경기 전후 스냅샷 비교 (돈, 성장, 컨디션, 순위)
  function snapWeek() {
    const st = app.st, t = human();
    return { week: st.week, label: G.phaseOf(st) === 'qual' ? weekLabel(st) : `${phaseLabel(st)} ${weekLabel(st)}`, budget: t.budget, rank: G.isSplit(st) && st.teams.some(x => x.w + x.l > 0) ? G.standings(st).indexOf(t) + 1 : 0, ps: Object.fromEntries(t.roster.map(id => { const p = st.players[id]; return [id, { o: G.overall(p), c: Math.round(p.condition), s: p.mech + p.team, m: { ...p.mastery } }]; })) };
  }
  function makeReport(before, rec) {
    const st = app.st, t = human(), after = snapWeek();
    const grow = t.roster.filter(id => before.ps[id] && G.overall(st.players[id]) > before.ps[id].o).map(id => ({ p: st.players[id], from: before.ps[id].o }));
    const tired = t.roster.slice(0, G.TEAM_SIZE).map(id => st.players[id]).filter(p => p.condition < 45);
    const mast = []; for (const id of t.roster) { const b = before.ps[id]; if (!b || !b.m) continue; const p = st.players[id]; for (const [h, v] of Object.entries(p.mastery)) { const v0 = b.m[h] ?? 25; if (Math.floor(v) > Math.floor(v0)) mast.push({ p, h, from: Math.floor(v0), to: Math.floor(v) }); } }
    mast.sort((a, b) => (b.to - b.from) - (a.to - a.from));
    const statGain = +t.roster.reduce((a, id) => { const b = before.ps[id], p = st.players[id]; return a + (b && b.s != null ? p.mech + p.team - b.s : 0); }, 0).toFixed(1);
    app.report = { week: before.week, label: before.label, statGain, rec, money: after.budget - before.budget, rank: [before.rank, after.rank], grow, tired, mast: mast.slice(0, 6) };
  }
  function weekReport() {
    const R = app.report; if (!R) return '';
    const st = app.st, t = human(), won = R.rec && R.rec.winner === t.id;
    return `<div class="panel wrep"><div class="wr-h"><h2>${R.label || weekLabel(st, R.week)} 결산</h2></div><div class="wr-grid">
      <div><span class="dim">경기</span><b class="${R.rec ? (won ? 'gold' : 'red') : 'dim'}">${R.rec ? (won ? '승리' : '패배') + `${R.rec.series ? ` <span style="font-size:13px">세트 ${R.rec.a === t.id ? R.rec.series[0] + ' : ' + R.rec.series[1] : R.rec.series[1] + ' : ' + R.rec.series[0]}</span>` : ''} <span class="dim" style="font-size:12px">${R.rec.series ? '마지막 세트 ' : ''}처치 ${R.rec.a === t.id ? R.rec.score[0] + ' : ' + R.rec.score[1] : R.rec.score[1] + ' : ' + R.rec.score[0]}</span>` : '없음'}</b></div>
      ${R.rank[1] ? `<div><span class="dim">순위</span><b>${R.rank[1]}위</b>${R.rank[0] && R.rank[0] !== R.rank[1] ? `<span class="${R.rank[1] < R.rank[0] ? 'green' : 'red'}">${R.rank[1] < R.rank[0] ? '▲' : '▼'}${Math.abs(R.rank[1] - R.rank[0])}</span>` : ''}</div>` : ''}
      <div><span class="dim">예산</span><b class="${R.money >= 0 ? 'green' : 'red'}">${R.money >= 0 ? '+' : ''}${R.money.toLocaleString()}G</b></div>
      <div class="wr-wide"><span class="dim">능력치</span>${R.grow.length ? R.grow.map(g => `<span>${esc(g.p.name)} 종합 <b class="green">${g.from}→${G.overall(g.p)}</b></span>`).join(' · ') : (R.statGain > 0 ? '<span class="dim">종합이 오른 선수는 없지만 훈련 성과가 쌓이고 있습니다</span>' : (R.mast || []).length ? '<span class="dim">이번 주는 영웅 숙련만 올랐습니다</span>' : '<span class="red">이번 주 능력치가 오른 선수 없음 (훈련 탭에서 계획 확인)</span>')}</div>
      ${(R.mast || []).length ? `<div class="wr-wide"><span class="dim">영웅 숙련</span>${R.mast.map(x => `<span>${esc(x.p.name)} ${G.HERO_BY_ID[x.h] ? G.HERO_BY_ID[x.h].name : ''} <b class="green">${x.from}→${x.to}</b></span>`).join(' · ')}</div>` : ''}
      ${R.tired.length ? `<div class="wr-wide"><span class="dim">지친 주전</span><span class="red">${R.tired.map(p => `${esc(p.name)} ${Math.round(p.condition)}`).join(' · ')}</span> <button data-tab="training">훈련 탭</button></div>` : ''}
    </div><div class="wr-foot"><button class="primary" data-act="closeReport">확인</button></div></div>`;
  }
  // 우리 구단의 한 해 성적(스플릿·천하제일전 기록에서)
  function ourPlace(h, t) {
    if (h.kind === 'worlds') return h.champ === t.id ? '우승' : h.runner === t.id ? '준우승' : (h.semis || []).includes(t.id) ? '4강' : (h.entrants || []).includes(t.id) ? '조별 리그 탈락' : '진출 실패';
    const reg = h.table ? `정규 ${h.table.indexOf(t.id) + 1}위` : '';
    const po = h.champ === t.id ? '우승' : h.runner === t.id ? '준우승' : h.third === t.id ? '플레이오프 3위' : h.fourth === t.id ? '플레이오프 4위' : '';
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
  function guidePanel() { return ''; }
  // 첫 주 코치 메모(노란 쪽지): 세 가지만, 한 줄씩
  function guideNote(st, t) {
    const g = st.guide;
    if (!g || !g.on || app.online || st.season > 1 || st.week >= 3 || G.phaseOf(st) !== 'spring') return '';
    const played = st.results.some(r => r.a === t.id || r.b === t.id);
    if (played && t.sponsor && g.train) return '';
    const li = (done, txt) => `<li class="${done ? 'done' : ''}">${txt}</li>`;
    return `<div class="note sticky"><img class="pin" src="img/ui/pin-red.png" alt=""><h3>코치 메모</h3><ul>
      ${!t.sponsor ? li(false, '스폰서 편지부터 열어 보세요.') : ''}
      ${!g.train ? li(false, '훈련은 코치가 알아서 짭니다. 바꾸고 싶을 때만 <a data-tab="training">훈련</a>.') : ''}
      ${!played ? li(false, '밴픽 칸의 별은 그 영웅을 맡을 선수의 숙련입니다(은별 60+, 금별 80+). 별 있는 영웅을 나눠 고르세요.') : ''}
    </ul><button class="note-x" data-act="closeGuide">떼기</button></div>`;
  }
  // 이번 주 할 일: 경기 전에 손볼 곳을 한 줄로
  function todoStrip() { return ''; } // 이번 주 할 일은 코르크판 쪽지로 옮김(todoItems)
  function todoItems(st, t) {
    if (st.seasonOver) return [];
    const items = [];
    if (t.roster.length < G.TEAM_SIZE) { const em = G.emergencyPlan(st, t);
      items.push(['warn', `선수 부족 ${t.roster.length}/${G.TEAM_SIZE} · ${app.online ? '이대로 진행되면' : '이대로 경기를 시작하면'} ${em && em.list.length ? `${em.list.map(x => esc(x.name)).join('·')} 선수와 긴급 계약(이적료 ${em.fee.toLocaleString()}G, 계약 후 예산 ${em.after.toLocaleString()}G)` : '가장 싼 선수와 긴급 계약'}`, 'market']); } // 경기가 막히는 문제라 맨 앞
    if (!t.sponsor && t.offers) items.push(['warn', '스폰서를 아직 안 골랐습니다', null]);
    if (t.goal && t.goal.season === st.season) items.push(['', `구단주 목표<br><b>${G.GOALS[t.goal.kind].text}</b>`, null]);
    const tired = t.roster.slice(0, G.TEAM_SIZE).filter(id => st.players[id].condition < 45).length;
    if (tired) items.push(['warn', `지친 주전 ${tired}명`, 'roster']);
    const idle = t.roster.filter(id => (t.train[id] || {}).focus === 'rest' && st.players[id].condition >= 70).length;
    if (idle) items.push(['warn', `컨디션이 충분한데 휴식 중 ${idle}명`, 'training']);
    if (G.marketOpen(st)) items.push(['ok', '이번 주는 이적 기간입니다', 'market']);
    const fresh = t.roster.slice(G.TEAM_SIZE).map(id => st.players[id]).filter(p => G.overall(p) > Math.min(...t.roster.slice(0, G.TEAM_SIZE).map(id => G.overall(st.players[id]))) + 3);
    if (fresh.length) items.push(['warn', `주전보다 강한 후보: ${fresh.map(p => esc(p.name)).join(', ')}`, 'roster']);
    return items;
  }
  // 스폰서 제안: 편지 세 통. 홈에서는 고르기 전까지 위에 펼쳐지고, '나중에'로 접을 수 있다
  const LETTER_TONE = { '안정형': 'l-plain', '성과형': 'l-grid', '우승 도전형': 'l-gold' };
  function letters(t) {
    // 12-14 P3(개발자 8번): 세 편지 같은 크기, 조건 네 줄(기본 지원금·성과 보상·우승 보너스·계약 기간)을 같은 자리에. 종류별 표지(동전·깃발·트로피)와 띠 색
    const IC = { '안정형': 'coin', '성과형': 'flag', '우승 도전형': 'cup' }, no = '<b class="l-no">없음</b>';
    return `<div class="letters">${t.offers.map((o, i) => `<button class="letter ${LETTER_TONE[o.kind] || ''}" data-act="sponsor" data-id="${i}">
      <span class="l-head"><span class="l-logo">${icon(IC[o.kind] || 'coin')}</span><span><span class="l-from">${esc(o.name)}</span><span class="l-kind">${o.kind}</span></span></span>
      <span class="l-terms"><span>기본 지원금</span><b>매주 ${o.weekly.toLocaleString()}G</b><span>성과 보상</span>${o.win ? `<b>시리즈 승리마다 ${o.win.toLocaleString()}G</b>` : no}<span>우승 보너스</span>${o.champ ? `<b>${o.champ.toLocaleString()}G</b>` : no}<span>계약 기간</span><b>이번 시즌(봄·여름)</b></span>
      ${o.champ ? '<span class="l-note dim">여름 시즌이나 천하제일전 우승 때</span>' : '<span class="l-note"></span>'}
      <span class="l-sign">이 제안 받기</span></button>`).join('')}</div>`;
  }
  function sponsorCard() {
    const t = human(); if (t.sponsor || !t.offers) return '';
    return `<div class="sponsor-in"><h3>스폰서 제안</h3><p class="dim">첫 경기 전까지 고르지 않으면 첫 번째 제안으로 계약합니다.</p>${letters(t)}</div>`;
  }
  function sponsorLetters() {
    const t = human(); if (t.sponsor || !t.offers || app.letterLater) return '';
    return `<div class="letter-ov"><div class="letter-desk"><h2>스폰서 제안이 왔습니다</h2>${letters(t)}<p class="dim">첫 경기 전까지 고르지 않으면 첫 번째 제안으로 계약합니다.</p><button data-act="letterLater">나중에 고르기</button></div></div>`;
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
    return `<p class="dim" style="margin-top:8px">${weekLabel(st, st.week - 1)} 결과</p><div class="wday">${rs.map(r => { const a = G.team(st, r.a), b = G.team(st, r.b), sc = r.series ? r.series : r.winner === r.a ? [1, 0] : [0, 1]; return `<div><b style="color:${tcol(a.color)}" class="${r.winner === r.a ? '' : 'dim'}">${esc(a.name)}</b> ${sc[0]} : ${sc[1]} <b style="color:${tcol(b.color)}" class="${r.winner === r.b ? '' : 'dim'}">${esc(b.name)}</b></div>`; }).join('')}</div>`;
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
      return `<div class="award">${hid ? unitPic(G.HERO_BY_ID[hid], 2) : ''}<div><span class="dim">${l}</span><b>${esc(p.name)}</b><span style="color:${tcol(t.color)};font-size:12px">${esc(t.name)}</span><span class="gold" style="font-size:12px">${v(p)}</span></div></div>`; }).join('')}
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
    const P = st.promo; if (!P) return ''; const me = human(), nm = id => { const t = G.team(st, id); return `${crest(t, 16, true)}<span style="color:${tcol(t.color)}${t === me ? ';font-weight:700' : ''}">${esc(t.name)}</span>`; };
    return `<h3>승강</h3><div class="promo">${P.po.map((po, i) => `<div class="pr-row${me && [P.up[i], P.down[i], po.upper, po.lower].includes(me.id) ? ' me' : ''}"><span class="dim">${G.DIV_NAMES[po.div]} ↔ ${G.DIV_NAMES[po.div + 1]}</span>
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
    return `<div class="board pts-b"><h2>${d === 1 ? '천하제일전 진출과 잔류' : `${G.DIV_NAMES[d]} 승격 경쟁`}</h2><p class="dim">한 해 포인트(봄 우승 60 · 40 · 30 · 20 / 여름 우승 100 · 70 · 50 · 30)로 순위를 매기고, 같으면 여름 정규 순위로 가립니다. ${note}</p>
      <div class="pts">${rows.map((t, i) => { const z = zoneOf(d, i), pr = P ? promoOf(st, t) : '';
        return `<div class="pt ${t === me ? 'me' : ''} ${z ? 'z-' + z[0] : ''}"><span class="dim pt-n">${i + 1}</span>${crest(t, 18, true)}<span style="color:${tcol(t.color)}">${esc(t.name)}</span><b>${pts[t.id] || 0}</b>${d === 1 && seeds.includes(t.id) ? `<span class="gold">${seeds.indexOf(t.id) + 1}번 시드</span>` : ''}${pr && pr !== '잔류' ? `<span class="zt">${pr}</span>` : z ? `<span class="zt">${z[1]} 구역</span>` : ''}</div>`; }).join('')}</div></div>`;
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
    if (!A.length && !F.length) return '';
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
  // ---------- ⑧ 개막식·시상식·시즌 결산(GPT 13·22차) ----------
  // 한 해 시작 때 우리 선수단·예산을 적어 둔다(결산의 능력 변화·재정, 다음 개막의 새 얼굴). 시뮬에는 쓰지 않는다
  // 온라인은 상태를 모두가 같이 쓰므로 우리 구단 기록은 이 브라우저에만(리그별) 둔다
  const OL_SNAP = id => 'bladebridge_ol_snap_' + id, OL_OPEN = id => 'bladebridge_ol_open_' + id;
  const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* 무시 */ } };
  function snapYear(st) { const t = app.online ? human() : st.teams.find(x => x.human); if (!t) return;
    const y = { season: st.season, budget: t.budget, players: Object.fromEntries(t.roster.map(id => { const p = st.players[id]; return [id, { o: G.overall(p), n: p.name }]; })) };
    if (app.online) { app.olSnapY = y; lsSet(OL_SNAP(app.online.id), JSON.stringify(y)); } else st.snapY = y; }
  const snapOf = st => app.online ? app.olSnapY || null : st.snapY;
  // 온라인 개막 화면: 봄·여름 첫 주(아직 경기 없음)에 이 브라우저에서 한 번
  const olOpenKey = st => `${st.season}:${G.phaseOf(st)}`;
  const olOpening = st => app.online && G.OPS_V2 && G.isSplit(st) && st.week === 0 && !st.splitOver && !st.seasonOver && !st.results.some(r => r.season === st.season && (r.phase || 'spring') === G.phaseOf(st)) && lsGet(OL_OPEN(app.online.id)) !== olOpenKey(st) && !!human();
  const heroOf = p => { const hid = G.topHeroes(p, 1)[0]?.[0]; return hid ? G.HERO_BY_ID[hid] : null; };
  function openingV2() {
    const st = app.st, t = human(), ph = G.phaseOf(st), d = G.divOf(t);
    const from = st.news.map(n => /^(시즌 \d+ (봄 시즌 )?개막|여름 시즌 개막)/.test(n.text)).lastIndexOf(true), news = st.news.filter((n, i) => (i > from || n.off) && (!n.tid || n.tid === t.id)).map(n => n.text).filter(x => !/^(시즌 \d+ (봄 시즌 )?개막|여름 시즌 개막|시즌 개막 패치)/.test(x));
    const mine = x => x.includes(t.name) || (!/은퇴$/.test(x) && /^(시즌 \d+ 시상|구단주 목표|명예의 전당|비시즌 조정)/.test(x) || !st.teams.some(o => o !== t && x.includes(o.name))), A = news.filter(mine), B = news.filter(x => !mine(x));
    const lastYr = x => { const hs = (st.honors || []).filter(h => h.season === st.season - (ph === 'summer' ? 0 : 1) && h.kind !== 'worlds' && (h.table || []).includes(x.id)); const h = hs[hs.length - 1]; return h ? `${kindName(h)} ${ourPlace(h, x)}` : '기록 없음'; };
    const pw = x => G.starters(st, x).reduce((a, p) => a + G.overall(p), 0), order = G.divTeams(st, d).slice().sort((a, b) => pw(b) - pw(a));
    const sy = snapOf(st), prev = sy && sy.season < st.season ? sy.players : null, fresh = prev ? t.roster.filter(id => !prev[id]) : [];
    const card = (p, tag) => { const h = heroOf(p); return `<div class="op2-p">${h ? `<span class="op2-u">${unitPic(h, 2)}</span>` : ''}<div><b>${esc(p.name)}</b><span class="dim">${p.age}세 · 종합 ${G.overall(p)}${h ? ' · ' + h.name : ''}</span>${tag ? `<em>${tag}</em>` : ''}</div></div>`; };
    const starters = G.starters(st, t), others = t.roster.map(id => st.players[id]).filter(p => !starters.includes(p));
    const g = t.goal && t.goal.season === st.season ? t.goal : null, G0 = g && G.GOALS[g.kind];
    const LP = st.lastPatch, isNow = LP && LP.season === st.season && (!LP.phase || LP.phase === ph) && !LP.week;
    // 여름 개막엔 새 패치가 없으므로 가장 최근 패치(봄 시즌 중간)를 그대로 보여 준다
    const P = LP && (isNow || (ph === 'summer' && LP.season === st.season)) ? LP.items || [] : [], recent = P.length && !isNow ? `<p class="dim op2-pn">여름 개막에는 새 패치가 없습니다. 위 목록은 지금 적용 중인 ${KIND_LABEL[LP.phase] || ''} 중간 패치입니다.</p>` : '';
    const ourMain = id => starters.filter(p => heroOf(p)?.id === id).map(p => p.name);
    const patch = P.length ? `<div class="op2-patch">${P.map(it => { const h = G.HERO_BY_ID[it.id], us = ourMain(it.id); return `<div class="${it.up ? 'up' : 'down'}${us.length ? ' ours' : ''}" title="지난 승률 ${it.wr}%${it.n ? ` (${it.n}경기)` : ''}"><span class="op2-pu">${unitPic(h, 1)}</span><b>${h.name}</b>${us.length ? `<em>우리 ${esc(us.join('·'))} 주력</em>` : ''}<span>${it.up ? '▲' : '▼'} ${it.d != null ? `${it.d > 0 ? '+' : ''}${it.d}%` : ''}</span></div>`; }).join('')}</div>${recent}<p class="dim op2-pn">% = 공격·스킬 위력 조정 폭입니다. 체력은 그 절반만큼, 스킬 재사용 대기시간도 함께 바뀝니다. 지난 경기 승률이 50%에서 멀수록 크게 조정합니다.</p>` : `<p class="dim">${ph === 'summer' ? '여름 개막에는 패치가 없습니다. 봄 시즌 중 패치가 이어집니다.' : st.season === 1 && ph === 'spring' ? '첫 시즌이라 아직 조정된 영웅이 없습니다. 5주차 경기가 끝나면 첫 밸런스 패치가 나옵니다.' : '이번 개막에 조정된 영웅이 없습니다.'}</p>`;
    return `<div class="op2"><section class="op2-top"><div class="op2-tt"><span>시즌 ${st.season} · ${G.DIV_NAMES[d]}</span><h1>${phaseLabel(st)} 개막</h1><p>${G.isSplit(st) ? `정규 ${st.regLen || 10}주 · 4위까지 플레이오프` : ''}</p></div>
        <img class="op2-cup" src="img/ui/trophy.png" alt="우승 트로피">
        <div class="op2-teams" style="grid-template-columns:repeat(${Math.min(order.length, 8)}, auto)">${order.map((x, i) => `<span class="${x === t ? 'me' : ''}" title="${esc(x.name)}&#10;개막 전력 ${i + 1}위&#10;${ph === 'summer' ? '봄 시즌' : '지난 시즌'}: ${esc(lastYr(x))}">${crest(x, 36)}<i>${i + 1}</i></span>`).join('')}<small>참가 구단 · 개막 전력 순</small></div></section>
      <div class="op2-cols"><section class="op2-c"><h2>우리 선수단</h2>${starters.map(p => card(p, fresh.includes(p.id) ? '새 얼굴' : '')).join('')}${others.length ? `<div class="op2-bench"><span class="op2-bl">후보</span>${others.map(p => card(p, fresh.includes(p.id) ? '새 얼굴' : '')).join('')}</div>` : ''}</section>
        <section class="op2-c"><h2>구단주 목표</h2>${G0 ? `<p class="op2-goal">${G0.text.replace(/\(.*\)$/, '')}</p>${/\(.*\)$/.test(G0.text) ? `<p class="dim">${G0.text.match(/\((.*)\)$/)[1]}</p>` : ''}<div class="op2-rw"><span>달성 보상</span><b>${G0.reward.toLocaleString()}G</b><small>다음 시즌 개막 때 지급 · 개막 전력 ${g.rank}위 기준 목표</small></div>` : '<p class="dim">이번 단계 목표 없음</p>'}
          <h2>${ph === 'summer' ? '봄 시즌 이후' : st.season === 1 ? '창단' : '비시즌'} 우리 소식</h2><ul class="op2-news">${A.slice(-5).map(x => `<li${/선수가 \d명입니다/.test(x) ? ' class="red"' : ''}>${esc(x)}</li>`).join('') || (st.season === 1 && ph === 'spring' ? `<li>창단 첫 시즌, 선수 ${t.roster.length}명으로 출발합니다.</li>` : '<li class="dim">변동 없음</li>')}</ul>${B.length ? `<details class="help"><summary>다른 구단 소식 ${B.length}건</summary><ul class="news">${B.map(x => `<li>${esc(x)}</li>`).join('')}</ul></details>` : ''}</section>
        <section class="op2-c"><h2>${ph === 'summer' ? '밸런스 패치' : '개막 패치'}</h2>${patch}<p class="dim op2-fa">자유계약 시장 ${G.freeAgents(st).length}명 · 개막 주는 이적 기간${t.sponsor ? '' : ' · 스폰서 제안은 개막 뒤 편지로 옵니다'}</p></section></div>
      <div class="op2-go"><button data-tab="market">이적시장 먼저 보기</button><button class="primary" data-act="closeOpening">${phaseLabel(st)} 시작</button></div></div>`;
  }
  // 시상식 → 시즌 결산. 연출은 카드가 차례로 놓이는 것 하나(건너뛰기·동작 줄이기 설정 존중)
  function seasonEndV2(st, t, champ, hon) {
    const view = app.endView || 'awards', mineC = champ === t;
    const cup = `시즌 ${st.season} ${hon ? kindName(hon) : '천하제일전'} 우승${champ.region ? ` · ${champ.region}` : ''}`;
    const top = view === 'review' ? `<section class="se2-top">${crest(t, 56)}<div><span>${cup} · ${crest(champ, 16, true)}${esc(champ.name)}</span><h1>${esc(t.name)} 시즌 ${st.season} 결산</h1></div>`
      : `<section class="se2-top ${mineC ? 'mine' : ''}">${crest(champ, 56)}<div><span>${cup}</span><h1 class="se2-champ">${esc(champ.name)}</h1>${mineC ? '<b class="gold">우리 구단 우승!</b>' : ''}</div>`;
    const tabs = `
      <div class="se2-tabs"><button class="${view === 'awards' ? 'on' : ''}" data-act="endView" data-id="awards">시상식</button><button class="${view === 'review' ? 'on' : ''}" data-act="endView" data-id="review">시즌 결산</button></div></section>`;
    const next = `<div class="op2-go">${view === 'awards' ? `${app.awSkip ? '' : '<button data-act="awSkip">연출 건너뛰기</button>'}<button class="primary" data-act="endView" data-id="review">시즌 결산 보기</button>` : `${expiringNote(st, t)}${app.online ? `<div class="olg">${onlineStepBox()}</div>` : '<button class="primary" data-act="newSeason">다음 시즌 시작</button>'}`}</div>`;
    return `<div class="se2">${top}${tabs}${view === 'awards' ? awardsV2(st, champ) : reviewV2(st, t)}${next}</div>`;
  }
  function expiringNote(st, t) { const n = t.roster.map(id => st.players[id]).filter(p => (p.contract ?? 2) <= 0).length; return n ? `<span class="dim se2-exp">계약 끝난 선수 ${n}명은 다음 시즌 개막 주 이적 시장에 나옵니다</span>` : ''; }
  // 금 별(7x7 도트): 결산에서 한 해 가장 많이 성장한 선수
  const pstar = () => `<svg class="pstar" viewBox="0 0 7 7" width="14" height="14" shape-rendering="crispEdges"><path fill="#0b0a0c" d="M3 0h1v1h-1zM2 1h3v1h-3zM0 2h7v1h-7zM1 3h5v1h-5zM1 4h5v1h-5zM0 5h3v1h-3zM4 5h3v1h-3z"/><path fill="#e8c15a" d="M3 1h1v1h-1zM1 2h5v1h-5zM2 3h3v1h-3zM2 4h1v1h-1zM4 4h1v1h-1z"/></svg>`;
  function awardsV2(st, champ) {
    const ps = Object.values(st.players).filter(p => p.teamId && !p.foreign && p.season && p.season.games > 0);
    if (!ps.length) return '<section class="aw2"><p class="dim">이번 시즌 기록이 없습니다.</p></section>';
    const top = (f, min = 0) => ps.filter(p => p.season.games >= min).sort((a, b) => f(b) - f(a))[0];
    const A = G.seasonAwards(st), P = r => r && st.players[r.id]; // 기록실과 같은 시상 계산
    const hs = G.heroStats(st, st.season), hero = G.HEROES.slice().sort((a, b) => (hs[b.id].picks + hs[b.id].bans) - (hs[a.id].picks + hs[a.id].bans))[0];
    const mvp = P(A.mvp), list = [['신인왕', P(A.rookie), p => `${p.age}세 · MVP ${p.season.mvp}회`], ['최다 처치', P(A.kills), p => `${p.season.k}처치`], ['도움왕', top(p => p.season.a), p => `${p.season.a}도움`],
      ['KDA 1위', top(p => (p.season.k + p.season.a) / Math.max(1, p.season.d), 5), p => ((p.season.k + p.season.a) / Math.max(1, p.season.d)).toFixed(2)]].filter(a => a[1]);
    // 개인상: 선수 얼굴 그림이 없으므로 선수 이름패(구단 문장+이름)가 중심, 주력 영웅은 작은 초상으로만. 전신 도트는 시즌의 영웅 칸만
    const me = human(), pc = (l, p, v, i) => { const tm = G.team(st, p.teamId), h = heroOf(p); return `<div class="aw2-c ${tm === me ? 'me' : ''}" style="--i:${i}"><span class="aw2-l">${l}</span>${tm === me ? '<em class="aw2-me">우리 팀</em>' : ''}<div class="aw2-np">${crest(tm, 40)}</div><b>${esc(p.name)}</b><span class="aw2-t">${esc(tm.name)}</span><span class="gold">${v(p)}</span>${h ? `<span class="aw2-h" title="주력 영웅">${glyph(h, 20)}${h.name}</span>` : ''}</div>`; };
    const mt = mvp && G.team(st, mvp.teamId), mh = mvp && heroOf(mvp), ci = list.length + 1;
    const flag = side => champ ? `<div class="aw2-flag ${side}" style="--fc:${champ.color}" title="${esc(champ.name)} 우승">${crest(champ, 40)}</div>` : '';
    // 금 종이 조각: 올해의 선수가 놓이는 순간 한 번(건너뛰기·동작 줄이기면 없음)
    const conf = app.awSkip ? '' : `<div class="aw2-conf" aria-hidden="true">${Array.from({ length: 18 }, (_, k) => `<i style="--x:${(k * 37) % 100}%;--d:${(k * 7) % 5 * 0.06}s;--h:${90 + (k * 53) % 60}px"></i>`).join('')}</div>`;
    return `<section class="aw2 ${app.awSkip ? 'skip' : ''}" style="--ci:${ci}">${flag('l')}${flag('r')}${mvp ? `<div class="aw2-mvp ${mt === me ? 'me' : ''}" style="--i:${ci}">${conf}<span class="aw2-l">올해의 선수</span>
        <img class="aw2-cup" src="img/ui/trophy.png" alt="우승 트로피">
        <div class="aw2-ped"><div class="t1"></div><div class="t2"><b>${esc(mvp.name)}</b>${mt === me ? '<em class="aw2-me">우리 팀</em>' : ''}</div>
          <div class="t3">${crest(mt, 20, true)}<span>${esc(mt.name)}</span><span class="aw2-s">MVP ${mvp.season.mvp}회 · 처치 ${mvp.season.k} · 사망 ${mvp.season.d} · 도움 ${mvp.season.a}</span>${mh ? `<span class="aw2-h">${glyph(mh, 20)}주력 ${mh.name}</span>` : ''}</div></div></div>` : ''}
      <div class="aw2-row">${list.map(([l, p, v], i) => pc(l, p, v, i)).join('')}${hero ? `<div class="aw2-c hz" style="--i:${list.length}"><span class="aw2-l">시즌의 영웅</span><div class="aw2-u">${unitPic(hero, 2)}</div><b>${hero.name}</b><span class="aw2-t">가장 많이 뽑히고 막힘</span><span class="gold">픽 ${hs[hero.id].picks} · 밴 ${hs[hero.id].bans}</span></div>` : ''}</div></section>`;
  }
  // 봄·여름 시즌 종료(GPT ⑧ 판정): 결산과 같은 틀. 왼쪽 순위·우승·플레이오프 / 가운데 우리 선수 활약·기억할 경기 / 오른쪽 연간 포인트·다음 일정·이적·재정
  function splitEndV2(st, t, champ, hon, place) {
    const ph = G.phaseOf(st), d = G.divOf(t), table = G.standings(st), seeds = divSeeds(st) || [], mineC = champ === t, started = table.some(x => x.w + x.l > 0);
    const stamp = x => hon && hon.champ === x.id ? '<i class="sp2-s gold">우승</i>' : hon && hon.runner === x.id ? '<i class="sp2-s">준우승</i>' : hon && hon.third === x.id ? '<i class="sp2-s">3위</i>' : hon && hon.fourth === x.id ? '<i class="sp2-s">4위</i>' : seeds.includes(x.id) ? '<i class="sp2-s po">PO</i>' : '';
    const top = `<section class="se2-top ${mineC ? 'mine' : ''}">${crest(champ, 56)}<div><span>시즌 ${st.season} · ${G.DIV_NAMES[d]} ${phaseLabel(st)} 우승</span><h1 class="se2-champ">${esc(champ.name)}</h1>${mineC ? '<b class="gold">우리 구단 우승!</b>' : ''}</div>
      <div class="sp2-our"><span>우리 구단</span><b>${place}</b><small>정규 ${t.w}승 ${t.l}패 · 처치 차 ${t.kd > 0 ? '+' : ''}${t.kd}</small></div></section>`;
    const tbl = `<table class="sp2-t"><tr><th>#</th><th>구단</th><th>승</th><th>패</th><th>처치 차</th><th></th></tr>${table.map((x, i) => `<tr class="${x === t ? 'me' : ''}"><td>${started ? i + 1 : '–'}</td><td>${crest(x, 16, true)}<span style="color:${tcol(x.color)}">${esc(x.name)}</span></td><td>${x.w}</td><td>${x.l}</td><td class="dim">${x.kd > 0 ? '+' : ''}${x.kd}</td><td>${stamp(x)}</td></tr>`).join('')}</table>`;
    const res = st.results.filter(r => r.season === st.season && (r.phase || 'spring') === ph), { growth, mem } = yearBits(st, t, res);
    const ar = G.annualRank(st, d), pts = st.points || {}, myR = ar.indexOf(t.id) + 1, net = G.sponsorOf(t).weekly - G.weeklyCost(st, t), { graph, n: hn } = budgetGraph(t);
    const ptsInfo = d === 1 ? '여름 우승팀과 포인트 상위 팀이 천하제일전에 나갑니다' : '연간 1위는 바로 승격, 2위는 윗리그 5위와 승강전';
    const next = ph === 'spring' ? `<ol class="sp2-ol"><li>개막 주: 이적 기간 (패치 없음)</li><li>정규 ${st.regLen || 10}주 · ${Math.floor((st.regLen || 10) / 2)}주차 밸런스 패치</li><li>4위까지 플레이오프 → ${d === 1 ? '천하제일전·선발전' : '승강 결정'}</li></ol><p class="dim">여름 성적은 봄보다 포인트가 큽니다.</p>`
      : `<p>${G.divOf(t) === 1 ? '여름 우승팀과 포인트 상위 팀이 천하제일전에 나가고, 다음 두 팀은 대표 선발전을 치릅니다. 1부 5위는 2부 2위와 승강전을 치릅니다.' : '연간 포인트로 승강이 정해집니다. 1위는 바로 승격, 2위는 윗리그 5위와 승강전을 치릅니다.'}</p>`;
    const body = `<div class="rv2 sp2"><section class="rv2-c"><h2>${G.DIV_NAMES[d]} ${phaseLabel(st)} 순위</h2>${tbl}${hon ? `<p class="dim sp2-po">플레이오프: 우승 ${esc(hon.champName)}${hon.runnerName ? ` · 준우승 ${esc(hon.runnerName)}` : ''}</p>` : ''}</section>
      <section class="rv2-c"><h2>우리 선수 ${ph === 'spring' ? '봄 시즌' : '시즌 누적'} 활약 <span class="dim">종합 = 시즌 시작 → 지금</span></h2>${growth}<h2>기억할 경기</h2>${mem}</section>
      <section class="rv2-c"><h2>${d === 1 ? '천하제일전 포인트' : '연간 포인트'}</h2><div class="sp2-pt"><b class="gold">${pts[t.id] || 0}</b><span>${G.DIV_NAMES[d]} ${myR}위 / ${ar.length}</span></div><p class="dim">${ptsInfo}</p>
        <h2>${ph === 'spring' ? '여름 시즌 일정' : '다음 단계'}</h2>${next}
        <h2>이적 · 재정</h2><p>자유계약 시장 ${G.freeAgents(st).length}명${ph === 'spring' ? ' · 여름 개막 주에 이적 가능' : ''}</p><div class="rv2-fin"><div><span class="dim">지금 예산</span><b class="${t.budget < 0 ? 'red' : ''}">${t.budget.toLocaleString()}G</b></div><div><span class="dim">주간 수지</span><b class="${net < 0 ? 'red' : 'green'}" title="스폰서 고정 수입 − (주급 + 시설 유지비), 경기 수당 제외">${net >= 0 ? '+' : '−'}${Math.abs(net).toLocaleString()}G</b></div></div><h3>최근 ${hn}주 예산</h3>${graph}</section></div>`;
    const btn = ph === 'spring' ? '여름 시즌 준비' : G.divOf(t) === 1 ? '천하제일전 진출팀 발표' : '승강 결과 발표';
    return `<div class="se2">${top}${body}${app.online ? `<div class="op2-go olg">${onlineStepBox()}</div>` : `<div class="op2-go"><button class="primary" data-act="nextStage">${btn}</button></div>`}</div>`;
  }
  // 예산 그래프(최근 24주): 시작·최고·지금 표지
  function budgetGraph(t) {
    const h = [...(t.hist || []), t.budget].slice(-24), lo = Math.min(...h), hi = Math.max(...h), span = Math.max(1, hi - lo), GW = 220, GH = 48, X = i => h.length > 1 ? Math.round(i / (h.length - 1) * (GW - 4)) + 2 : GW / 2, Y = v => Math.round(GH - 4 - (v - lo) / span * (GH - 8));
    const graph = `<svg viewBox="0 0 ${GW} ${GH}" preserveAspectRatio="none" class="se2-svg">${lo < 0 && hi > 0 ? `<line x1="0" x2="${GW}" y1="${Y(0)}" y2="${Y(0)}" stroke="#a8321f" stroke-dasharray="3 3"/>` : ''}<polyline fill="none" stroke="#8a6412" stroke-width="2" points="${h.map((v, i) => X(i) + ',' + Y(v)).join(' ')}"/>${[[0, '#3b6ea8'], [h.indexOf(hi), '#c9a24a'], [h.length - 1, '#1a120c']].map(([i, c]) => `<line x1="${X(i)}" x2="${X(i)}" y1="${Y(h[i]) - 5}" y2="${Y(h[i]) + 5}" stroke="${c}" stroke-width="4" vector-effect="non-scaling-stroke"/>`).join('')}</svg>
      <div class="se2-gl"><span><i style="background:#3b6ea8"></i>${h.length > 1 ? `${h.length}주 전` : '시작'} ${h[0].toLocaleString()}G</span><span><i style="background:#c9a24a"></i>최고 ${hi.toLocaleString()}G</span><span><i style="background:#1a120c"></i>지금 ${h[h.length - 1].toLocaleString()}G</span></div>`;
    return { graph, n: h.length };
  }
  // 결산·봄 종료 공용: 우리 선수 한 해(시즌 시작 → 지금)와 기억할 경기(최고의 경기·이변)
  function yearBits(st, t, res) {
    const d = G.divOf(t), sy = snapOf(st), snap = sy && sy.season === st.season ? sy : null;
    // 능력 변화: 한 해 시작 때 기록 대비
    const ch = t.roster.map(id => st.players[id]).map(p => ({ p, o0: snap && snap.players[p.id] ? snap.players[p.id].o : null, o1: G.overall(p) })).sort((a, b) => (b.o1 - (b.o0 ?? b.o1)) - (a.o1 - (a.o0 ?? a.o1)));
    const topG = Math.max(0, ...ch.filter(c => c.o0 != null).map(c => c.o1 - c.o0)), nTop = topG > 0 ? ch.filter(c => c.o0 != null && c.o1 - c.o0 === topG).length : 0;
    const sr = p => p.season && p.season.games ? `<td class="dim">${p.season.games}경기 · ${p.season.k}/${p.season.d}/${p.season.a}${p.season.mvp ? ` · MVP ${p.season.mvp}` : ''}</td>` : '<td class="dim">출전 없음</td>';
    const growth = snap ? `<table class="se2-g"><tr><th>선수</th><th>시즌 기록 (처치/사망/도움)</th><th colspan="4">종합</th></tr>${ch.map(({ p, o0, o1 }) => { const top = o0 != null && o1 > o0 && o1 - o0 === topG; return `<tr${top ? ' class="se2-top1"' : ''}><td>${top ? `<span title="${nTop > 1 ? `한 해 가장 많이 성장 (공동 ${nTop}명)` : '한 해 가장 많이 성장'}">${pstar()}</span>` : ''}<a class="pname" data-act="player" data-id="${p.id}">${esc(p.name)}</a></td>${sr(p)}<td class="dim">${o0 == null ? '새 얼굴' : o0}</td><td>→</td><td><b>${o1}</b></td><td class="${o0 == null ? 'dim' : o1 > o0 ? 'green' : o1 < o0 ? 'red' : 'dim'}">${o0 == null ? '' : (o1 > o0 ? '+' : '') + (o1 - o0)}</td></tr>`; }).join('')}</table>` : '<p class="dim">이 저장은 시즌 중간부터 기록해 비교할 시작 값이 없습니다. 다음 시즌부터 보입니다.</p>';
    // 최고의 경기(우리가 이긴 경기 중 가장 강한 상대, 같으면 점수 차가 작은 경기)와 이변(아래 순위 팀이 위 팀을 이김)
    const rank = id => { const tm = G.team(st, id); return G.annualRank(st, G.divOf(tm)).indexOf(id); };
    const ours = res.filter(r => (r.a === t.id || r.b === t.id) && r.winner === t.id && r.score);
    const best = ours.slice().sort((x, y) => rank(x.a === t.id ? x.b : x.a) - rank(y.a === t.id ? y.b : y.a) || Math.abs(x.score[0] - x.score[1]) - Math.abs(y.score[0] - y.score[1]))[0];
    const ups = res.filter(r => r.winner && r.score && G.isSerEnd(r) && G.divOf(G.team(st, r.a)) === d && G.divOf(G.team(st, r.b)) === d).map(r => { const l = r.winner === r.a ? r.b : r.a; return { r, gap: rank(r.winner) - rank(l), l }; }).filter(x => x.gap >= 3).sort((x, y) => y.gap - x.gap)[0];
    const mline = (r, lead) => { const a = G.team(st, r.a), b = G.team(st, r.b), ri = st.results.indexOf(r), win = x => r.winner === x.id ? '<i class="se2-w" title="승리">승</i>' : '';
      // score = [a 구단 처치, b 구단 처치](포탑·미니언 처치 포함, 다시보기와 같은 순서). 플레이오프는 마지막 세트 기록이라 세트 스코어를 함께
      return `<div class="se2-m"><span class="dim">${lead}</span><span>${crest(a, 16, true)}<b style="color:${tcol(a.color)}">${esc(a.name)}</b>${win(a)} <span class="se2-sc"><small>처치</small> ${r.score[0]} : ${r.score[1]}</span> ${crest(b, 16, true)}<b style="color:${tcol(b.color)}">${esc(b.name)}</b>${win(b)}</span><span class="dim">${KIND_LABEL[r.phase || 'spring'] || ''} ${weekLabel(st, r.week)} · ${r.reason === '코어 파괴' ? '코어 파괴 승리' : '시간 종료 판정승'}${r.series ? ` · 세트 ${r.series[0]}:${r.series[1]}` : ''}</span>${r.specA && !r.mini ? `<button data-act="replay" data-i="${ri}">다시보기</button>` : ''}</div>`; };
    return { snap, growth, mem: `${best ? mline(best, '최고의 경기') : '<p class="dim">이긴 경기가 없습니다.</p>'}${ups ? mline(ups.r, `이변 · 연간 ${rank(ups.r.winner) + 1}위가 ${rank(ups.l) + 1}위를 잡음`) : ''}` };
  }
  function reviewV2(st, t) {
    const d = G.divOf(t), sy = snapOf(st), snap = sy && sy.season === st.season ? sy : null, res = st.results.filter(r => r.season === st.season);
    const { growth, mem } = yearBits(st, t, res);
    const { graph, n: hn } = budgetGraph(t);
    return `<div class="rv2"><section class="rv2-c"><h2>우리 구단 성적</h2>${ourYear(st, t)}${promoBoard(st) ? `<div class="rv2-promo">${promoBoard(st)}</div>` : ''}${goalLine(t, true)}
        <h3>지난 시즌과 비교</h3>${st.season > 1 ? ourYear(st, t, st.season - 1, false) || '<p class="dim">기록 없음</p>' : '<p class="dim">첫 시즌입니다.</p>'}</section>
      <section class="rv2-c"><h2>우리 선수 한 해 <span class="dim">종합 = 시즌 시작 → 지금</span></h2>${growth}<h2>기억할 경기</h2>${mem}</section>
      <section class="rv2-c"><h2>재정</h2><div class="rv2-fin"><div><span class="dim">시즌 시작</span><b>${snap ? snap.budget.toLocaleString() + 'G' : '–'}</b></div><div><span class="dim">지금</span><b class="${t.budget < 0 ? 'red' : ''}">${t.budget.toLocaleString()}G</b></div>${snap ? `<div><span class="dim">한 해 수지</span><b class="${t.budget >= snap.budget ? 'green' : 'red'}">${t.budget >= snap.budget ? '+' : '−'}${Math.abs(t.budget - snap.budget).toLocaleString()}G</b></div>` : ''}</div><h3>최근 ${hn}주 예산</h3>${graph}<h2>구단 시설</h2><p>${Object.keys(G.FACILITIES).map(k => `${G.FACILITIES[k].label} ${G.facLv(t, k)}단계`).join(' · ')} <span class="dim">(최대 3단계)</span></p></section></div>`;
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
      <div class="row" style="justify-content:flex-end;margin-top:12px"><button data-tab="market">이적시장 먼저 보기</button><button class="primary" data-act="closeOpening">${phaseLabel(st)} 시작</button></div></div>`;
  }
  function tabHome() {
    const st = app.st, t = human();
    if (st.seasonOver || st.splitOver) {
      const ph = G.phaseOf(st), kind = st.seasonOver ? 'worlds' : ph;
      const hon = (st.honors || []).filter(h => h.season === st.season && (h.kind || 'spring') === kind && (kind === 'worlds' || (h.div || 1) === G.myDiv(st))).pop();
      const table = G.standings(st), champ = hon ? G.team(st, hon.champ) : table[0], mine = champ === t;
      const banner = `<div class="panel champ-banner ${mine ? 'mine' : ''}"><div class="cb-in">${crest(champ, 72)}<div><span class="dim">시즌 ${st.season} ${hon ? kindName(hon) : KIND_LABEL[kind]} 우승${champ.region ? ` · ${champ.region}` : ''}</span><h2 style="color:${tcol(champ.color)};font-size:30px">${esc(champ.name)}</h2>
        ${mine ? '<p class="gold"><b>우리 구단이 우승했습니다!</b></p>' : ''}</div>
        <div class="faces">${G.starters(st, champ).map(p => { const hid = G.topHeroes(p, 1)[0]?.[0]; return hid ? unitPic(G.HERO_BY_ID[hid], 2) : ''; }).join('')}</div></div></div>`;
      if (st.splitOver) {
        const place = hon && hon.champ === t.id ? '우승' : hon && hon.runner === t.id ? '준우승' : (divSeeds(st) || []).includes(t.id) ? '플레이오프 진출' : `정규 ${table.indexOf(t) + 1}위`;
        if (G.OPS_V2) return splitEndV2(st, t, champ, hon, hon && hon.table ? ourPlace(hon, t) : place);
        return banner + `<div class="panel"><h2>${phaseLabel(st)} 종료</h2>
          <p>우리 구단: <b>${G.DIV_NAMES[G.divOf(t)]} ${place}</b> (정규 ${t.w}승 ${t.l}패) · ${G.divOf(t) === 1 ? '천하제일전' : '연간'} 포인트 <b class="gold">${(st.points || {})[t.id] || 0}</b></p>
          ${ph === 'spring' ? '<p class="dim">다음은 여름 시즌입니다. 개막 주에 이적 기간이 열리고, 여름 성적은 포인트가 더 큽니다.</p>' + (app.online ? onlineStepBox() : '<button class="primary" data-act="nextStage">여름 시즌 시작</button>') : `<p class="dim">${G.divOf(t) === 1 ? '여름 우승팀과 포인트 상위 팀이 천하제일전에 나가고, 다음 두 팀은 대표 선발전을 치릅니다. 1부 5위는 2부 2위와 승강전을 치릅니다.' : '연간 포인트로 승강이 정해집니다. 1위는 바로 승격, 2위는 윗리그 5위와 승강전을 치릅니다.'}</p>` + (app.online ? onlineStepBox() : `<button class="primary" data-act="nextStage">${G.divOf(t) === 1 ? '천하제일전 진출팀 발표' : '승강 결과 발표'}</button>`)}</div>` + standingsPanel() + honorsPanel();
      }
      if (G.OPS_V2) return seasonEndV2(st, t, champ, hon);
      const yr = (st.honors || []).filter(h => h.season === st.season && (h.kind === 'worlds' || (h.div || 1) === 1 || (h.div || 1) === G.myDiv(st)));
      return banner + `<div class="panel"><h2>시즌 ${st.season} 결산</h2><h3>우리 구단</h3>${ourYear(st, t)}${promoBoard(st)}<h3>우승팀</h3>
        <div class="yr">${yr.map(h => { const c = G.team(st, h.champ); return `<div class="yr-i"><span class="dim">${kindName(h)}</span>${c ? crest(c, 18, true) : ''}<b style="color:${c ? c.color : 'inherit'}">${esc(h.champName)}</b>${h.champ === t.id ? ' <span class="gold">우리</span>' : ''}</div>`; }).join('')}</div>
        ${goalLine(t, true)}${seasonAwards()}${expiringPanel()}
        <p class="dim">비시즌: 승강 반영, 전원 한 살 추가, 신인 FA 등장, 밸런스 패치. 계약이 끝난 선수는 다음 시즌 개막 주 이적 시장에 나옵니다. 다음 시즌은 봄 시즌부터 다시 시작하며, 이번 시즌 경기 다시보기는 지워집니다(기록과 순위는 남음).</p>
        ${app.online ? onlineStepBox() : '<button class="primary" data-act="newSeason">다음 시즌 시작</button>'}</div>` + honorsPanel();
    }
    if ((app.opening || st.openingPending) && !app.online) return G.OPS_V2 ? openingV2() : openingScreen();
    if (olOpening(st)) return openingV2();
    if (app.online) return onlineHome();
    const mm = myMatch();
    const opp = mm ? (mm.side === 0 ? mm.b : mm.a) : null;
    const lineupOk = t.roster.length >= G.TEAM_SIZE;
    const title = G.isPlayoffWeek(st) || !G.isSplit(st) ? weekLabel(st) : `${st.week + 1}주차 경기`;
    const series = !opp ? '' : st.series && st.series.set > 1 ? `세트 ${st.series.wins[mm.side]} : ${st.series.wins[1 - mm.side]}, 다음은 ${st.series.set}세트` : G.seriesBest(st) > 1 ? `${G.seriesBest(st)}판 ${Math.ceil(G.seriesBest(st) / 2)}선승` : '';
    const oppForm = opp ? st.results.filter(r => r.season === st.season && (r.a === opp.id || r.b === opp.id) && r.specA).slice(-3).reverse() : [];
    const fixture = nextMatchCard(st, t, mm, opp, title, series, oppForm, lineupOk);
    const pop = app.report ? `<div class="hp-ov">${weekReport()}</div>` : app.homePop === 'match' ? `<div class="hp-ov" data-act="homePop">${fixture}</div>`
      : app.homePop === 'news' ? `<div class="hp-ov" data-act="homePop">${newsSheet(st, t, 10)}</div>` : app.homePop === 'todo' ? `<div class="hp-ov" data-act="homePop">${todoNotes(st, t)}</div>` : '';
    return `<div class="home3" style="--hs:${roomScale()}"><div class="hp-wrap">${practiceRoom(st, t, mm, opp, title)}${pop}</div>${homeStrip(st, t, mm, opp, title, lineupOk)}</div>` + sponsorLetters();
  }
  // ---------- 연습실(홈 장면) ----------
  // 그림: img/room/practice-full.png(344x192, 선수 5명 앉음) 위에 빈자리·소파·구단 색을 덧그린다. 좌표는 그림 픽셀 기준
  // 벽의 사물이 정보판: 화이트보드 = 리그 순위, 포스터 두 장 자리 = 다음 경기 대진 포스터
  const ROOM = { seats: [[37, 87], [87, 136], [136, 184], [184, 232], [232, 282]], head: [66, 109, 159, 205, 250], plate: [62, 112, 161, 208, 256],
    sofaOne: [298, 111], sofaBoth: [255, 102], subHead: [[318, 104], [276, 96]], board: [76, 44, 66, 36], poster: [192, 41, 66, 41], sched: [186, 84, 78, 10] };
  // 27-2 시설 단계 방(GPT 그림 room27, 344x192 같은 원점): 시설이 하나라도 1단계 이상이면 새 방. 모두 0단계면 위 예전 방 그대로(전달본 지시). ?room=old = 항상 예전
  // 의자 중심 x 47·108·169, 선수 뒷모습 32x40 좌상단 (31|92|153, 104), 생활 공간 x 203~284, 분석석 x 288~338. 순위판·포스터·일정은 그림에 굽지 않았으므로 양쪽 벽에 붙임
  const ROOM27 = { seats: [[17, 78], [78, 139], [139, 200]], plate: [47, 108, 169], back: [31, 92, 153], ana: [288, 338], subs: [214, 250], board: [10, 30, 66, 36], poster: [262, 28, 66, 41], sched: [256, 72, 78, 10] };
  const room27 = t => { if (!G.OPS_V2 || /[?&]room=old\b/.test(location.search)) return null; const tr = G.facLv(t, 'train'), d = G.facLv(t, 'dorm'), l = G.facLv(t, 'lab'); if (!(tr || d || l)) return null;
    const c = v => Math.max(0, Math.min(3, v)); return { b: c(Math.max(1, Math.round((tr + d + l) / 3))), d: c(d), l: c(l), t: c(Math.max(1, tr)) }; };
  // 방 배율: 남는 공간에 맞는 가장 큰 정수배(위아래 여백과 아래 띠 자리 84px 남김)
  // 확대 화면에서는 실제 화면 픽셀 기준 정수배 E 를 고르고 CSS 배율 S = E / zoom 으로 그린다(도트가 고르게 커지도록)
  const roomScale = () => { const z = app.uiZ || 1, w = innerWidth - (132 + 24) * z, h = innerHeight - (56 + 84) * z; const E = Math.max(2, Math.min(z > 1 ? 6 : 4, Math.floor(w / 344), Math.floor(h / 192))); return E / z; };
  // 구단 운영이 방에 남기는 물건: 분석실 1단계 이상 = 벽걸이 화면, 숙소 1단계 이상 = 간식장, 우승 기록 = 트로피 선반
  const ROOM_OBJ = { tv: { pos: [305, 25] }, snack: { pos: [0, 124] }, trophy: { pos: [151, 52] } };
  const roomObjects = (st, t) => [G.facLv(t, 'lab') >= 1 && 'tv', G.facLv(t, 'dorm') >= 1 && 'snack', (st.honors || []).some(h => h.champ === t.id) && 'trophy'].filter(Boolean);
  const ROOM_IMG = {};
  const roomImg = n => { if (!ROOM_IMG[n]) { const im = new Image(); im.src = `img/room/${n}.png`; ROOM_IMG[n] = im; } return ROOM_IMG[n]; };
  // 12-14 P3 트로피 진열(개발자 20번 '구단 전체 … 트로피 진열'): 실제 우승 기록만. 정규 리그(봄·여름, 1~3부)·천하제일전·올해의 선수(지금 우리 선수). 최대 7개
  const trophies27 = (st, t) => { const h = (st.honors || []).filter(x => x.champ === t.id).map(x => x.kind === 'worlds' ? 'world' : 'league');
    const m = (st.awards || []).filter(a => a.mvp && t.roster.includes(a.mvp.id)).map(() => 'mvp'); return [...h.filter(k => k === 'world'), ...h.filter(k => k === 'league'), ...m].slice(0, 7); };
  const trophyHit = (st, t, S) => { const n = trophies27(st, t).length; if (!n) return ''; const w = n * 26, x = 175 - w / 2;
    const L = (st.honors || []).filter(x => x.champ === t.id).map(x => `시즌 ${x.season} ${x.kind === 'worlds' ? '천하제일전' : (G.DIV_NAMES[x.div || 1] || '') + ' ' + (x.kind === 'spring' ? '봄' : '여름')} 우승`);
    return `<button class="pr-tro" style="left:${x * S}px;top:${62 * S}px;width:${w * S}px;height:${26 * S}px" data-tab="club" title="${esc(L.join(' · ') || '올해의 선수')}"></button>`; };
  function practiceRoom(st, t, mm, opp, title) {
    const S = roomScale(), xs = G.starters(st, t), subs = t.roster.slice(G.TEAM_SIZE).map(id => st.players[id]), R27 = room27(t), RM = R27 ? ROOM27 : ROOM;
    const at = (x, y) => `left:${x * S}px;top:${y * S}px`, box = ([x, y, w, h]) => `${at(x, y)};width:${w * S}px;height:${h * S}px`;
    const cond = c => c < 45 ? 'lo' : c < 70 ? 'mid' : 'hi', condWord = c => c < 45 ? '지침' : c < 70 ? '보통' : '좋음';
    const seat = (p, i) => {
      const [a, b] = RM.seats[i], c = Math.round(p.condition), top = G.topHeroes(p, 1)[0], h = top && G.HERO_BY_ID[top[0]];
      return `<button class="pr-hit" style="${at(a, 72)};width:${(b - a) * S}px;height:${112 * S}px" data-act="player" data-id="${p.id}">
        ${c < 45 ? `<span class="pr-bub" style="left:${((R27 ? RM.plate[i] : ROOM.head[i]) - a) * S}px">지침</span>` : ''}
        <span class="pr-tip" style="left:${(RM.plate[i] - a) * S}px">${roleLabel(p.role)} · 종합 ${G.overall(p)}<br>컨디션 ${c} (${condWord(c)})${h ? `<br>주력 ${h.name}` : ''}</span>
        <span class="pr-plate" style="left:${(RM.plate[i] - a) * S}px">${roleIcon(p.role)}<b>${esc(p.name)}</b><i class="pr-c ${cond(c)}" title="컨디션 ${c}">${[0, 1, 2, 3, 4].map(k => `<i class="${c > k * 20 + 4 ? 'on' : ''}"></i>`).join('')}</i></span></button>`;
    };
    // 3대3이라 비는 4·5번 책상: 감독 분석석. 누르면 다음 상대 분석(상대가 없으면 리그 기록)
    const anaSeat = n => !G.OPS_V2 || n >= 5 ? '' : (() => { const [a, b] = R27 ? RM.ana : [ROOM.seats[n][0], ROOM.seats[4][1]];
      return `<button class="pr-hit pr-ana" style="${at(a, 72)};width:${(b - a) * S}px;height:${112 * S}px" ${opp ? 'data-act="homePop" data-id="match"' : 'data-tab="league"'} title="${opp ? '다음 상대 분석' : '리그 기록'}">
        <span class="pr-tip ana" style="left:${((a + b) / 2 - a) * S}px">${opp ? `${esc(opp.name)} 주전·최근 경기·전술 보기` : '리그 순위·기록 보기'}</span>
        <span class="pr-plate ana" style="left:${((a + b) / 2 - a) * S}px">분석석</span></button>`; })(); // 12-14 P3(개발자 10번): 이름표를 줄임, 상대 이름은 설명 풍선에
    const nSofa = Math.min(2, subs.length), sofa = subs.slice(0, 2).map((p, i) => { const x = R27 ? (RM.subs[0] + RM.subs[1]) / 2 : 302, y = 172 - (nSofa - 1 - i) * 7; // 2차 피드백 4번: 두 이름표를 나란히 두면 긴 이름이 겹치거나 방 밖으로 잘려서 소파 가운데에 위아래로 쌓음
      const c = Math.round(p.condition), top = G.topHeroes(p, 1)[0], h = top && G.HERO_BY_ID[top[0]];
      // 12-14 P3(개발자 9번): 후보도 주전과 같은 이름표·컨디션 칸·설명, 누르면 같은 선수 상태창
      return `<button class="pr-sub" style="${at(x, y)}" data-act="player" data-id="${p.id}" title="후보 ${esc(p.name)} · ${roleLabel(p.role)} · 종합 ${G.overall(p)} · 컨디션 ${c} (${condWord(c)})${h ? ` · 주력 ${h.name}` : ''} — 눌러서 선수 정보"><span class="pr-tip">후보 · ${roleLabel(p.role)} · 종합 ${G.overall(p)}<br>컨디션 ${c} (${condWord(c)})${h ? `<br>주력 ${h.name}` : ''}</span>${roleIcon(p.role)}<b>${esc(p.name)}</b><i class="pr-c ${cond(c)}" title="컨디션 ${c}">${[0, 1, 2, 3, 4].map(k => `<i class="${c > k * 20 + 4 ? 'on' : ''}"></i>`).join('')}</i></button>`; }).join('');
    const more = subs.length > 2 ? `<button class="pr-sub pr-more" style="${at(302, 187)}" data-tab="roster">후보 ${subs.length}명 모두 보기</button>` : '';
    // 화이트보드: 우리 리그 순위(마커 글씨)
    const tab = G.standings(st), started = st.teams.some(x => x.w + x.l > 0);
    const board = `<button class="pr-board" style="${box(RM.board)}" data-tab="league" title="리그 전체 보기"><span class="pb-h">${G.DIV_NAMES[G.myDiv(st)]} 순위</span>
      ${tab.map((x, i) => `<span class="pb-r ${x === t ? 'me' : ''} ${i === 3 ? 'cut' : ''}"><i>${started ? i + 1 : '·'}</i><b>${esc(x.name)}</b><em>${x.w}-${x.l}</em></span>`).join('')}</button>`;
    // 포스터: 다음 경기 대진
    const poster = opp ? `<button class="pr-poster" style="${box(RM.poster)};--a:${tcol(t.color)};--b:${tcol(opp.color)}" data-act="homePop" data-id="match" title="상대 정보">
      <span class="pp-h">${title}</span><span class="pp-vs">${crest(t, 10 * S)}<i>대</i>${crest(opp, 10 * S)}</span><span class="pp-n">${esc(opp.name)}</span></button>`
      : `<span class="pr-poster quiet" style="${box(RM.poster)}"><span class="pp-h">${title}</span><span class="pp-n">경기 없음</span></span>`;
    // 포스터 아래 일정 띠: 이번 주부터 3주, 상대 문장과 짧은 이름(전체 이름·순위는 title)
    const sched = !G.OPS_V2 ? '' : (() => { const stand = G.standings(st), short = n => esc(n.split(' ').pop().slice(0, 4));
      const cells = [0, 1, 2].map(k => { const w = st.week + k, ms = st.schedule && st.schedule[w], lab = k === 0 ? '이번 주' : k === 1 ? '다음 주' : weekLabel(st, w);
        if (!ms) return `<span class="ps-c none"><i>${lab}</i><b>${k === 0 ? '경기 없음' : '–'}</b></span>`;
        const m = ms.find(x => x.includes(t.id)); if (!m) return `<span class="ps-c none"><i>${lab}</i><b>쉬는 주</b></span>`;
        const o = G.team(st, m[0] === t.id ? m[1] : m[0]), r = stand.indexOf(o);
        return `<button class="ps-c ${k === 0 ? 'now' : ''}" ${k === 0 ? 'data-act="homePop" data-id="match"' : 'data-tab="league"'} title="${esc(o.name)}${r >= 0 ? ` · ${r + 1}위` : ''} · ${o.w}승 ${o.l}패"><i>${lab}</i><b>${crest(o, 12)}${short(o.name)}</b></button>`; });
      return `<div class="pr-sched" style="${box(RM.sched)}">${cells.join('')}</div>`; })();
    return `<div class="proom" data-e="${Math.round(S * (app.uiZ || 1))}" style="--s:${S};width:${344 * S}px;height:${192 * S}px">
      <canvas class="pr-cv" width="344" height="192" data-c="${t.color}" data-n="${xs.length}" data-sub="${Math.min(2, subs.length)}" data-obj="${roomObjects(st, t).join(' ')}" data-pa="${opp ? t.color : ''}" data-pb="${opp ? opp.color : ''}"${R27 ? ` data-r27="${R27.b},${R27.d},${R27.l},${R27.t}" data-ps="${xs.map(p => p.id).join(',')}" data-tr="${trophies27(st, t).join(',')}"` : ''}></canvas>${R27 ? trophyHit(st, t, S) : ''}
      ${board}${poster}${sched}${xs.map(seat).join('')}${anaSeat(xs.length)}${sofa}${more}</div>`;
  }
  // 방 아래 띠: 최근 소식 두 줄 · 할 일 · 경기 버튼
  function homeStrip(st, t, mm, opp, title, lineupOk) {
    // 남는 세로 공간만큼 띠를 키우고 그만큼 줄을 더 보여 준다(넓은 화면 빈 공간 방지)
    const S = roomScale(), Hmax = Math.max(64, Math.min(170, VH() - 56 - 18 - 192 * S - 14)), L = Math.max(2, Math.floor((Hmax - 18) / 18));
    const news = leagueNews(st, t, L), todo = todoItems(st, t), g = st.guide, guideOn = g && g.on && !app.online && st.season === 1 && st.week < 3 && G.phaseOf(st) === 'spring' && !t.sponsor;
    const nl = n => `<li class="${n.us ? 'us' : ''}">${n.adm ? '' : `<i>${weekLabel(st, n.w)}</i>`}${esc(n.text)}</li>`;
    const td = ([k, txt0, tab]) => { const txt = txt0.replace('<br>', ' '); return `<li class="${k === 'warn' ? 'warn' : ''}" title="${txt.replace(/<[^>]+>/g, '')}">${tab ? `<button class="note-go" data-tab="${tab}">${txt}</button>` : txt}</li>` };
    const act = opp ? `${G.COACH_TEST ? `<button data-act="autoMatch" ${lineupOk || !app.online ? '' : 'disabled'} ${lineupOk ? '' : 'title="선수가 모자라면 가장 싼 자유계약 선수와 긴급 계약한 뒤 시작합니다"'}>코치에게 맡기기</button>` : ''}<button class="primary stamp" data-act="toDraft" ${lineupOk || !app.online ? '' : 'disabled'} ${lineupOk ? '' : 'title="선수가 모자라면 가장 싼 자유계약 선수와 긴급 계약한 뒤 시작합니다"'}>${st.lockedMatch ? '경기 이어 보기' : '밴픽 시작'}</button>`
      : `${!G.isSplit(st) && !app.online ? '<button data-act="skipToEnd" title="우리 경기가 다시 나오면 멈춥니다">천하제일전 끝까지</button>' : ''}<button class="primary stamp" data-act="skipWeek">다음 주로</button>`;
    const shown = Math.max(news.length, Math.min(L, todo.length + (guideOn ? 1 : 0)), 2), H = Math.max(64, Math.min(Hmax, shown * 18 + 22));
    return `<div class="hstrip" style="height:${H}px">
      <button class="hs-news" data-act="homePop" data-id="news" title="소식 전부 보기"><span class="hs-k">리그<br>소식</span><ul>${news.length ? news.map(nl).join('') : '<li class="dim">첫 경기 결과가 여기에 실립니다</li>'}</ul></button>
      <div class="hs-todo"><span class="hs-k">할 일</span><ul>${guideOn ? '<li class="warn"><button class="note-go" data-act="letterOpen">스폰서 편지 읽고 계약하기</button></li>' : ''}${todo.filter(x => !(guideOn && /스폰서/.test(x[1]))).slice(0, guideOn ? L - 1 : L).map(td).join('') || '<li class="dim">급한 일 없음</li>'}</ul>${todo.length > L ? `<button class="hs-more" data-act="homePop" data-id="todo">전부 ${todo.length}개</button>` : ''}</div>
      <div class="hs-act"><span class="hs-t">${opp ? `${title} · ${esc(opp.name)}전 · ${mm.side === 0 ? '블루' : '레드'}` : title}</span><div>${act}</div></div></div>`;
  }
  // 그림 그리기: 픽셀을 읽지 않고(파일로 열어도 되게) 합성만 쓴다
  // 27-2 방 합성: 배경 → 숙소 → 분석실 → 훈련장 → 선수 뒷모습(구단 유니폼) → 등받이 → 대진 포스터 종이
  function paintRoom27(cv) {
    const [b, d, l, t] = cv.dataset.r27.split(',').map(Number), names = [`room_base_${b}`, d && `room_dorm_${d}`, l && `room_lab_${l}`, `room_train_${t}`, `room_seats_${t}`].filter(Boolean);
    const ims = names.map(n => roomImg('../room27/' + n)), wait = ims.filter(im => !im.complete);
    if (wait.length) { if (!paintRoom.pending) { paintRoom.pending = true; Promise.all(wait.map(im => im.decode().catch(() => {}))).then(() => { paintRoom.pending = false; paintRoom(); }); } return; }
    const x = cv.getContext('2d'); x.imageSmoothingEnabled = false; x.clearRect(0, 0, 344, 192);
    ims.slice(0, -1).forEach(im => x.drawImage(im, 0, 0));
    { const tr = (cv.dataset.tr || '').split(',').filter(Boolean); if (tr.length && b < 3) { const ti = tr.map(k => roomImg('../room27/trophy_' + k)); // 배경 3은 진열장이 그림에 있음
        if (ti.every(im => im.complete && im.naturalWidth)) { const x0 = 175 - tr.length * 13; if (b === 2) { x.fillStyle = 'rgba(20,12,8,.35)'; x.fillRect(x0 - 2, 84, tr.length * 26 + 6, 2); x.fillStyle = '#5a3a22'; x.fillRect(x0 - 3, 81, tr.length * 26 + 6, 3); x.fillStyle = '#9a6a3a'; x.fillRect(x0 - 3, 81, tr.length * 26 + 6, 1); } // 배경 2: 벽돌 벽에 나무 선반
          tr.forEach((k, i) => x.drawImage(ti[i], x0 + i * 26 + 1, b === 1 ? 64 : 58)); } else Promise.all(ti.map(im => im.decode().catch(() => {}))).then(paintRoom); } }
    const ps = (cv.dataset.ps || '').split(',').filter(Boolean).map(id => G.__app.st.players[id]).filter(Boolean);
    ps.slice(0, 3).forEach((p, i) => { const c = G.playerCanvas && G.playerCanvas(p, 'b'); if (c) x.drawImage(c, ROOM27.back[i], 104); });
    x.drawImage(ims[ims.length - 1], 0, 0);
    { const [px, py, pw, ph] = ROOM27.poster, pa = cv.dataset.pa, pb = cv.dataset.pb, top = 9, bot = 9;
      x.fillStyle = 'rgba(30,20,12,.35)'; x.fillRect(px + 1, py + 1, pw, ph);
      x.fillStyle = '#3a2a1c'; x.fillRect(px - 1, py - 1, pw + 2, ph + 2); x.fillStyle = pa ? '#e9dcbc' : '#d9cba8'; x.fillRect(px, py, pw, ph);
      if (pa) { const h = ph - top - bot, w = pw - 4;
        for (let r = 0; r < h; r++) { const cut = Math.round(w * (1 - r / (h - 1))); x.fillStyle = pa; x.fillRect(px + 2, py + top + r, cut, 1); x.fillStyle = pb; x.fillRect(px + 2 + cut, py + top + r, w - cut, 1); x.fillStyle = '#2a211a'; x.fillRect(px + 2 + Math.min(cut, w - 1), py + top + r, 1, 1); } }
      for (const tx0 of [px + 2, px + pw - 4]) { x.fillStyle = '#c8463a'; x.fillRect(tx0, py + 1, 2, 2); x.fillStyle = '#7c2219'; x.fillRect(tx0 + 1, py + 2, 1, 1); } }
  }
  function paintRoom() {
    const cv = $app.querySelector('.pr-cv'); if (!cv) return;
    if (cv.dataset.r27) return paintRoom27(cv);
    const names = ['practice', 'practice-full', 'screens', 'analysis', 'accent-1', 'accent-2', 'accent-3', 'sofa-one', 'sofa-both', ...['l', 'r'].flatMap(s => [1, 2, 3].map(k => `jersey-${s}-${k}`))];
    const ims = names.map(roomImg), wait = ims.filter(im => !im.complete);
    if (wait.length) { if (!paintRoom.pending) { paintRoom.pending = true; Promise.all(wait.map(im => im.decode().catch(() => {}))).then(() => { paintRoom.pending = false; paintRoom(); }); } return; }
    const I = Object.fromEntries(names.map((n, i) => [n, ims[i]])), x = cv.getContext('2d'), n = +cv.dataset.n, sub = +cv.dataset.sub;
    x.imageSmoothingEnabled = false; x.drawImage(I['practice-full'], 0, 0);
    for (let i = n; i < 5; i++) { const [a, b] = ROOM.seats[i]; x.drawImage(I.practice, a, 84, b - a, 86, a, 84, b - a, 86); } // 빈자리
    for (let i = 0; i < n; i++) { const [a, b] = ROOM.seats[i]; x.drawImage(I.screens, a, 90, b - a, 24, a, 90, b - a, 24); } // 앉은 자리 모니터만 켠다
    if (G.OPS_V2) for (let i = n; i < 5; i++) { const [a, b] = ROOM.seats[i]; x.drawImage(I.analysis, a, 90, b - a, 24, a, 90, b - a, 24); } // 빈 책상 = 분석석(기록 화면)
    if (G.OPS_V2 && n <= 3) { // 분석석 소품: 서류 더미·커피잔(4번 책상), 메모지·클립보드(5번 책상). 1픽셀 단위로 직접 찍는다
      const px = (c, X, Y, w = 1, h = 1) => { x.fillStyle = c; x.fillRect(X, Y, w, h); };
      px('#2a1a12', 219, 115, 9, 5); px('#e9e2cc', 220, 116, 7, 3); px('#d8ccae', 221, 115, 6, 1); px('#9c8a64', 221, 117, 5, 1); px('#2a1a12', 221, 114, 6, 1);
      px('#2a1a12', 228, 114, 5, 6); px('#efe6d6', 229, 115, 3, 4); px('#4a2a18', 229, 115, 3, 1); px('#c8b89a', 231, 116, 1, 3); px('#efe6d6', 233, 116, 1, 2); px('#2a1a12', 234, 116, 1, 2);
      px('#2a1a12', 266, 115, 9, 6); px('#c9a24a', 267, 116, 7, 4); px('#efe6d6', 268, 117, 5, 3); px('#9c8a64', 269, 118, 3, 1); px('#6e5320', 269, 115, 3, 2);
      px('#6e5320', 262, 95, 5, 5); px('#f2d27a', 262, 95, 4, 4); px('#c9a24a', 263, 97, 2, 1);
    }
    for (const o of (cv.dataset.obj || '').split(' ').filter(k => ROOM_OBJ[k])) { const im = roomImg('obj-' + o); if (im.complete && im.naturalWidth) x.drawImage(im, ...ROOM_OBJ[o].pos); else im.decode().then(paintRoom, () => {}); }
    { // 대진 포스터: 종이, 가운데 두 구단 색 사선 분할(1픽셀 계단), 압정 둘, 오른쪽 아래 그림자
      const [px, py, pw, ph] = ROOM.poster, pa = cv.dataset.pa, pb = cv.dataset.pb, top = 9, bot = 9;
      x.fillStyle = 'rgba(60,36,20,.35)'; x.fillRect(px + 1, py + 1, pw, ph);
      x.fillStyle = '#3a2a1c'; x.fillRect(px - 1, py - 1, pw + 2, ph + 2); x.fillStyle = pa ? '#e9dcbc' : '#d9cba8'; x.fillRect(px, py, pw, ph);
      if (pa) { const h = ph - top - bot, w = pw - 4;
        for (let r = 0; r < h; r++) { const cut = Math.round(w * (1 - r / (h - 1))); x.fillStyle = pa; x.fillRect(px + 2, py + top + r, cut, 1); x.fillStyle = pb; x.fillRect(px + 2 + cut, py + top + r, w - cut, 1); x.fillStyle = '#2a211a'; x.fillRect(px + 2 + Math.min(cut, w - 1), py + top + r, 1, 1); }
        x.fillStyle = 'rgba(0,0,0,.18)'; x.fillRect(px + 2, py + top + h - 1, w, 1); }
      for (const tx0 of [px + 2, px + pw - 4]) { x.fillStyle = '#c8463a'; x.fillRect(tx0, py + 1, 2, 2); x.fillStyle = '#7c2219'; x.fillRect(tx0 + 1, py + 2, 1, 1); }
    }
    if (sub >= 2) x.drawImage(I['sofa-both'], ...ROOM.sofaBoth); else if (sub === 1) x.drawImage(I['sofa-one'], ...ROOM.sofaOne);
    // 구단 색: 밝음·보통·어두움 3단 마스크를 색으로 칠해 덮는다
    const c = cv.dataset.c, hex = [1, 3, 5].map(k => parseInt(c.slice(k, k + 2), 16)), rgb = a => `rgb(${a.map(v => Math.max(0, Math.min(255, Math.round(v)))).join(',')})`;
    const ramp = { 3: rgb(hex.map(v => v * 1.12 + 18)), 2: rgb(hex.map(v => v * 0.8)), 1: rgb(hex.map(v => v * 0.45)) };
    const tmp = document.createElement('canvas'); tmp.width = 344; tmp.height = 192; const tx = tmp.getContext('2d');
    const masks = k => [`accent-${k}`].concat(sub >= 1 ? [`jersey-r-${k}`] : []).concat(sub >= 2 ? [`jersey-l-${k}`] : []);
    for (const k of [1, 2, 3]) for (const m of masks(k)) {
      tx.globalCompositeOperation = 'source-over'; tx.clearRect(0, 0, 344, 192); tx.drawImage(I[m], 0, 0);
      tx.globalCompositeOperation = 'source-in'; tx.fillStyle = ramp[k]; tx.fillRect(0, 0, 344, 192);
      if (m.startsWith('accent')) { tx.globalCompositeOperation = 'destination-out'; for (let i = n; i < 5; i++) { const [a, b] = ROOM.seats[i]; tx.fillRect(a, 84, b - a, 86); } } // 빈자리는 원래 그림 그대로
      x.drawImage(tmp, 0, 0);
      if (G.OPS_V2 && m.startsWith('accent') && n < 5) { // 분석석 의자는 금색 띠(선수 의자와 구분)
        tx.globalCompositeOperation = 'source-over'; tx.clearRect(0, 0, 344, 192); tx.drawImage(I[m], 0, 0);
        tx.globalCompositeOperation = 'destination-in'; tx.fillStyle = '#000'; tx.beginPath(); for (let i = n; i < 5; i++) { const [a, b] = ROOM.seats[i]; tx.rect(a, 84, b - a, 86); } tx.fill();
        tx.globalCompositeOperation = 'source-in'; tx.fillStyle = ({ 3: '#f2d27a', 2: '#c9a24a', 1: '#6e5320' })[k]; tx.fillRect(0, 0, 344, 192); x.drawImage(tmp, 0, 0); }
    }
  }
  // 다음 경기: 경기표 한 장
  function nextMatchCard(st, t, mm, opp, title, series, oppForm, lineupOk) {
    if (!opp) return `<section class="sheet nm"><div class="fx-h"><h2>${title}</h2></div><div class="fx-bye">${byeText(st, t)}</div>
      <div class="fx-act">${!G.isSplit(st) && !app.online ? '<button data-act="skipToEnd" title="우리 경기가 다시 나오면 멈춥니다">천하제일전 끝까지</button>' : ''}<button class="primary stamp" data-act="skipWeek">다음 주로</button></div></section>`;
    const tm = (x, me) => `<div class="nm-t ${me ? 'me' : ''}">${crest(x, 40)}<b style="color:${tcol(x.color)}">${esc(x.name)}</b><span class="dim">${x.w}승 ${x.l}패</span></div>`;
    return `<section class="sheet nm"><div class="fx-h"><h2>${title}</h2>${series ? `<span class="fx-tag">${series}</span>` : ''}</div>
      <div class="nm-vs">${tm(t, true)}<span class="nm-x">대</span>${tm(opp)}</div>
      <table class="fx-opp"><tr><th>상대 주전</th><td>${G.starters(st, opp).map(p => `<span class="fx-p">${roleIcon(p.role)}${esc(p.name)} <i>${G.overall(p)}</i></span>`).join('')}</td></tr>
      ${oppForm.length ? `<tr><th>상대 최근</th><td>${oppForm.map(r => { const sp = r.a === opp.id ? r.specA : r.specB; return `<span class="fx-p">${r.winner === opp.id ? '<b class="win">승</b>' : '<b class="loss">패</b>'} ${esc(G.team(st, r.a === opp.id ? r.b : r.a).name)}전 <i class="dim">${G.TACTICS[sp.tactic]?.label || ''} 전술</i></span>`; }).join('')}</td></tr>` : ''}
      <tr><th>진영</th><td>${mm.side === 0 ? '블루, 먼저 밴하고 먼저 고름' : '레드, 마지막 픽'}</td></tr></table>
      <div class="fx-act">${G.COACH_TEST ? `<button data-act="autoMatch" ${lineupOk || !app.online ? '' : 'disabled'} ${lineupOk ? '' : 'title="선수가 모자라면 가장 싼 자유계약 선수와 긴급 계약한 뒤 시작합니다"'}>코치에게 맡기기</button>` : ''}<button class="primary stamp" data-act="toDraft" ${lineupOk || !app.online ? '' : 'disabled'} ${lineupOk ? '' : 'title="선수가 모자라면 가장 싼 자유계약 선수와 긴급 계약한 뒤 시작합니다"'}>${st.lockedMatch ? '경기 이어 보기' : '밴픽 시작'}</button></div></section>`;
  }
  // 리그 소식: 경기 기록에서 만든 기사(leagueNews) + 행정 소식
  function newsSheet(st, t, n = 5) {
    const items = leagueNews(st, t, n);
    return `<section class="sheet paper-news"><h3>리그 소식</h3>${items.length ? `<ul>${items.map(n => `<li class="${n.us ? 'us' : ''}">${n.adm ? '' : `<i>${weekLabel(st, n.w)}</i>`}${esc(n.text)}</li>`).join('')}</ul>` : '<p class="dim">아직 치른 경기가 없습니다. 첫 경기가 끝나면 결과와 순위 변화가 여기에 실립니다.</p>'}</section>`;
  }
  // 할 일·코치 메모·패치: 쪽지
  function todoNotes(st, t) {
    const todo = todoItems(st, t), pc = patchCard();
    const li = ([k, txt, tab]) => `<li class="${k === 'warn' ? 'warn' : ''}">${tab ? `<button class="note-go" data-tab="${tab}">${txt}</button>` : txt}</li>`;
    return `<section class="notes">${guideNote(st, t)}${todo.length ? `<div class="note todo"><h3>이번 주 할 일</h3><ul>${todo.map(li).join('')}</ul></div>` : ''}${pc ? `<div class="note print">${pc}</div>` : ''}</section>`;
  }

  // 코르크판: 할 일 쪽지(빨강 압정), 코치 메모(노란 쪽지), 패치 출력물, 소식 쪽지
  function corkBoard(st, t, extra = '') {
    const todo = todoItems(st, t), news = st.news.filter(n => !n.tid || n.tid === t.id).slice(-6).reverse();
    const note = (cls, pin, body, tab) => `<div class="note ${cls}"><img class="pin" src="img/ui/pin-${pin}.png" alt="">${tab ? `<button class="note-go" data-tab="${tab}">${body}</button>` : body}</div>`;
    return `<section class="cork">
      ${extra}${guideNote(st, t)}
      ${todo.map(([k, txt, tab]) => note(k === 'warn' ? 'warn' : '', k === 'warn' ? 'red' : 'blue', txt, tab)).join('')}
      ${patchCard() ? `<div class="note print"><img class="pin" src="img/ui/pin-yellow.png" alt="">${patchCard()}</div>` : ''}
      <div class="note slips"><img class="pin" src="img/ui/pin-blue.png" alt=""><h3>소식</h3><ul class="news">${news.map(n => `<li>${newsLabel(n) ? `<i>${newsLabel(n)}</i> ` : ''}${esc(n.text)}</li>`).join('')}</ul></div>
    </section>`;
  }
  // 화이트보드: 우리 리그 순위(4위까지 플레이오프)와 이번 주 다른 경기
  function miniBoard(st, t) {
    const started = st.teams.some(x => x.w + x.l > 0), tab = G.standings(st);
    const ms = st.seasonOver ? [] : G.thisWeekMatches(st).filter(([a, b]) => a !== t.id && b !== t.id && (!G.isSplit(st) || G.divOf(G.team(st, a)) === G.myDiv(st)));
    const tn = id => { const x = G.team(st, id); return `${crest(x, 16, true)}<span style="color:${tcol(x.color)}">${esc(x.name)}</span>`; };
    return `<section class="board"><h3>${G.DIV_NAMES[G.myDiv(st)]} 순위</h3><table class="mini">${tab.map((x, i) => `<tr class="${x === t ? 'me' : ''} ${i === 3 ? 'cut' : ''}"><td>${started ? i + 1 : ''}</td><td>${crest(x, 16, true)}<span style="color:${tcol(x.color)}">${esc(x.name)}</span></td><td>${x.w}-${x.l}</td></tr>`).join('')}</table>
      ${ms.length ? `<h3>이번 주 다른 경기</h3>${ms.map(([a, b]) => `<p class="mt">${tn(a)} <i>대</i> ${tn(b)}</p>`).join('')}` : ''}<button class="board-go" data-tab="league">리그 전체 보기</button></section>`;
  }
  function resultsList(recs) {
    const st = app.st;
    return recs.map(r => {
      const i = st.results.indexOf(r), ta = G.team(st, r.a), tb = G.team(st, r.b);
      const mini = t => crest(t, 20, true);
      return `<div class="row resrow"><span style="color:${tcol(ta.color)};${r.winner === r.a ? '' : 'opacity:.6'}">${mini(ta)} ${r.winner === r.a ? '<b>' + esc(ta.name) + '</b><span class="res-win">승</span>' : esc(ta.name)}</span>
        <span class="score-chip" title="팀 처치 수">처치 ${r.score[0]} : ${r.score[1]}</span>
        <span style="color:${tcol(tb.color)};${r.winner === r.b ? '' : 'opacity:.6'}">${r.winner === r.b ? '<span class="res-win">승</span><b>' + esc(tb.name) + '</b>' : esc(tb.name)} ${mini(tb)}</span>
        <span class="dim">${r.best && r.set ? `${r.set}세트 · ` : ''}${r.minutes}분</span>${r.specA && !r.mini ? `<button data-act="replay" data-i="${i}">다시보기</button>` : ''}</div>`;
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
    if (app.pendingN || (typeof navigator !== 'undefined' && navigator.onLine === false)) h += `<p class="red ol-pend"><b>연결 대기 중</b> · ${app.pendingN ? `보낸 행동 ${app.pendingN}개가 아직 서버에 닿지 않았습니다. ` : '인터넷 연결이 끊겼습니다. '}연결되면 자동으로 보냅니다. 그 전까지 다른 감독에게는 보이지 않습니다.</p>`;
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
      return `<div class="row" style="margin:3px 0">${crest(t, 18, true)}<b style="color:${tcol(t.color)}">${esc(t.name)}</b> <span class="dim">${G.DIV_NAMES[G.divOf(t)]} · ${esc(managerOf(t))}${u === O.owner ? ' · 방장' : ''}</span> <span class="tag" style="color:${rd ? 'var(--green)' : 'var(--dim)'}">${rd ? '준비 완료' : '준비 중'}</span>${ctl}</div>`; }).join('');
    const closed = O.closed || Date.now() >= O.deadline, title = G.isPlayoffWeek(st) || !G.isSplit(st) ? weekLabel(st) : `${st.week + 1}주차 경기`;
    const fixture = `<section class="sheet fixture"><div class="fx-h"><h2>${title}</h2></div>
        ${onlineStepBox()}
        ${opp ? poster(me, opp) + oppInfo(st, mm, opp) : `<div class="fx-bye">${byeText(st, me)}</div>`}
        <div class="fx-act"><button data-tab="prep">밴픽·전술 정하기</button><button class="${me.ready === O.clock ? '' : 'primary stamp'}" data-act="ready" ${closed || app.readyBusy ? 'disabled' : ''}>${me.ready === O.clock ? '준비 취소' : '준비 완료'}</button></div>
        <p class="dim" style="text-align:right">${closed ? '이번 주 준비는 마감됐습니다. 방장이 진행하면 다음 주가 열립니다.' : '마감 전까지는 계속 고칠 수 있습니다.'}</p></section>`;
    const lastSheet = last.length ? `<section class="sheet"><h3>지난주 결과</h3>${resultsList(last)}</section>` : '';
    const mgrNote = `<div class="note slips"><img class="pin" src="img/ui/pin-red.png" alt=""><h3>감독들</h3>${mgr}
      <p class="dim" style="margin-top:6px">초대 코드 <b>${esc(O.id)}</b>, 최대 6명</p>${isOwner ? '' : `<button data-act="leaveLeague">${app.armLeave ? '정말 나갈까요? 구단은 코치진이 맡습니다' : '리그 탈퇴'}</button>`}</div>`;
    if (G.OPS_V2) {
      // ⑩ 온라인 홈 v2: 코르크판·화이트보드 대신 크림 기록지 두 장(감독·알림 / 순위·소식), 페이지 세로 스크롤 없음
      const todo = todoItems(st, me), pc = patchCard(), tab = G.standings(st), started = st.teams.some(x => x.w + x.l > 0);
      const mgr2 = humans.map(t => { const u = t.owner, rd = t.ready === O.clock;
        const ctl = isOwner && u !== myUid ? `<span class="olh-ctl"><button data-act="giveOwner" data-id="${esc(u)}">${app.armGive === u ? '확인: 방장 넘기기' : '방장 넘기기'}</button><button data-act="kick" data-id="${esc(u)}">${app.armKick === u ? '확인: 내보내기' : '내보내기'}</button></span>` : '';
        return `<div class="olh-m ${t === me ? 'me' : ''}">${crest(t, 24)}<span class="olh-mn"><b style="color:${tcol(t.color)}">${esc(t.name)}${u === O.owner ? '<i class="olh-own" title="리그 진행·감독 관리 권한">방장</i>' : ''}${t === me ? '<i class="olh-me">나</i>' : ''}</b><span class="dim">${G.DIV_NAMES[G.divOf(t)]} · 감독 ${esc(managerOf(t))}</span></span><i class="olh-rd ${rd ? 'on' : ''}">${rd ? '준비 완료' : '준비 중'}</i>${ctl}</div>`; }).join('');
      const side = `<section class="sheet olh-a"><h3>감독들 <span class="dim">초대 코드 <b>${esc(O.id)}</b> · 최대 6명</span></h3>${mgr2}
          ${isOwner ? '' : `<p class="olh-leave"><button data-act="leaveLeague">${app.armLeave ? '정말 나갈까요? 구단은 코치진이 맡습니다' : '리그 탈퇴'}</button></p>`}
          ${todo.length || pc ? `<h3>이번 주 할 일</h3><ul class="olh-todo">${todo.map(([k, txt, tb]) => `<li class="${k === 'warn' ? 'warn' : ''}">${tb ? `<button class="note-go" data-tab="${tb}">${txt}</button>` : txt}</li>`).join('')}</ul>${pc ? `<div class="olh-patch">${pc}</div>` : ''}` : ''}</section>
        <section class="sheet olh-b"><h3>${G.DIV_NAMES[G.myDiv(st)]} 순위 <button class="olh-go" data-tab="league">리그 전체</button></h3>
          <table class="olh-std">${tab.map((x, i) => `<tr class="${x === me ? 'me' : ''} ${i === 3 ? 'cut' : ''}"><td>${started ? i + 1 : ''}</td><td>${crest(x, 16, true)}${esc(x.name)}</td><td>${x.w}-${x.l}</td></tr>`).join('')}</table>
          <h3>소식</h3><ul class="olh-news no-clip-check">${news.slice(0, 8).map(n => `<li>${newsLabel(n) ? `<i>${newsLabel(n)}</i> ` : ''}${esc(n.text)}</li>`).join('')}</ul></section>`;
      return `<div class="home olh"><div class="home-l">${fixture}${lastSheet}</div><div class="home-r">${side}</div></div>` + sponsorLetters();
    }
    return `<div class="home"><div class="home-l">${fixture}${lastSheet}</div><div class="home-r">${corkBoard(st, me, mgrNote)}${miniBoard(st, me)}</div></div>` + sponsorLetters();
  }

  // ---------- 경기 준비 (온라인: 밴·픽 우선순위와 전술을 미리 정해 둠. 마감 전엔 나만 봄) ----------
  function myPrep() { const p = app.prepLocal || app.prep || {}; return { bans: (p.bans || []).slice(), picks: (p.picks || []).slice(), tactic: p.tactic || 'balanced', absent: p.absent === 'ai' ? 'ai' : 'last' }; }
  function savePrep(pr) {
    pr.clock = app.online.clock; app.prepLocal = pr; render();
    G.Online.savePrep(app.online.id, pr).then(() => { }, e => { app.prepLocal = null; app.flash = esc(e.message); render(); });
  }
  // GPT 25차 온라인 경기 준비 v2: 밴픽 v4와 같은 먹색 석재 + 크림 기록지. 왼쪽 우선순위 칸(밴 3·픽 8)과 전술, 오른쪽 영웅 30명(역할 필터)
  // 칸을 고르고 영웅을 누르면 들어감. 숫자 = 픽 칸이면 우리 주전 최고 숙련, 밴 칸이면 상대 주전 최고 숙련(공개 정보만). 마감 전엔 나만 봄
  function tabPrepV2() {
    const st = app.st, t = human(), pr = myPrep(), O = app.online, locked = O.closed || Date.now() >= O.deadline;
    const starters = G.starters(st, t), mm = myMatch(), opp = mm ? (mm.side === 0 ? mm.b : mm.a) : null, oppSt = opp ? G.starters(st, opp) : [];
    const cur = app.ppSlot && (app.ppSlot.k === 'bans' ? app.ppSlot.i < 3 : app.ppSlot.i < 8) ? app.ppSlot : { k: 'picks', i: Math.max(0, Math.min(7, (pr.picks || []).findIndex(x => !x) < 0 ? (pr.picks || []).length : (pr.picks || []).findIndex(x => !x))) };
    const ours = id => Math.round(Math.max(...starters.map(p => G.mastery(p, id)))), theirs = id => oppSt.length ? Math.round(Math.max(...oppSt.map(p => G.mastery(p, id)))) : 0;
    const where = id => { const b = (pr.bans || []).indexOf(id), k = (pr.picks || []).indexOf(id); return b >= 0 ? ['ban', b] : k >= 0 ? ['pick', k] : null; };
    const ms = n => mstar(n);
    const slot = (k, i) => { const id = (pr[k] || [])[i], h = id && G.HERO_BY_ID[id], on = cur.k === k && cur.i === i;
      return `<div class="pp2-s ${k} ${on && !locked ? 'on' : ''} ${h ? '' : 'empty'}"><button data-act="ppSlot" data-k="${k}" data-i="${i}" ${locked ? 'disabled' : ''} aria-pressed="${on}" title="${k === 'bans' ? '밴' : '픽'} ${i + 1}순위${h ? ' · ' + h.name : ' · 비어 있으면 코치 판단'}"><i>${i + 1}</i>${h ? glyph(h, 32) + `<b>${h.name}</b>${ms(k === 'bans' ? theirs(id) : ours(id))}` : `<span class="dim">${k === 'bans' && i === 2 ? '예비' : '코치 판단'}</span>`}</button>${h && !locked ? `<button class="pp2-x" data-act="ppClear" data-k="${k}" data-i="${i}" title="비우기" aria-label="${k === 'bans' ? '밴' : '픽'} ${i + 1}순위 비우기">×</button>` : ''}</div>`; };
    const RF = app.draftRole || '';
    const cell = h => { const w = where(h.id), n = cur.k === 'bans' ? theirs(h.id) : ours(h.id);
      return `<button class="hero pp2-h ${w ? (w[0] === 'ban' ? 'ban' : 'pick b') : ''}" data-act="ppHero" data-id="${h.id}" ${locked ? 'disabled' : ''} title="${h.name} · 우리 최고 숙련 ${ours(h.id)}${opp ? ` · 상대 최고 숙련 ${theirs(h.id)}` : ''}">${glyph(h, 48)}<span class="nm">${h.name}${ms(n)}</span>${w ? `<span class="tkn">${w[0] === 'ban' ? '밴' : '픽'} ${w[1] + 1}</span>` : ''}</button>`; };
    const pool = Object.keys(G.ROLES).map(r => `<section class="dp-role ${RF && RF !== r ? 'off' : ''}"><h4>${roleIcon(r)}${roleLabel(r)}</h4><div class="dp-row">${G.HEROES.filter(h => h.role === r).map(cell).join('')}</div></section>`).join('');
    const rfilter = `<span class="dp-rf" role="group" aria-label="역할 필터">${[['', '전체'], ...Object.keys(G.ROLES).map(r => [r, roleLabel(r)])].map(([r, l]) => `<button data-act="draftRole" data-id="${r}" class="${RF === r ? 'on' : ''}">${r ? roleIcon(r) : ''}${l}</button>`).join('')}</span>`;
    const tac = Object.entries(G.TACTICS).map(([k, x]) => `<label class="as2-t ${pr.tactic === k ? 'on' : ''}" title="${x.desc}"><input type="radio" name="teamTactic" value="${k}" ${pr.tactic === k ? 'checked' : ''} ${locked ? 'disabled' : ''}><b>${x.label}</b><span>${x.desc}</span></label>`).join('');
    const same = (a, b) => !!a && !!b && ['bans', 'picks'].every(k => (a[k] || []).filter(Boolean).join() === (b[k] || []).filter(Boolean).join() && (a[k] || []).join().replace(/,+$/, '') === (b[k] || []).join().replace(/,+$/, '')) && (a.tactic || 'balanced') === (b.tactic || 'balanced') && (a.absent || 'last') === (b.absent || 'last');
    const saved = app.prepLocal && !same(app.prepLocal, app.prep) ? '<span class="pp2-sv">저장 중…</span>' : app.prep ? '<span class="pp2-sv ok">저장됨</span>' : '<span class="pp2-sv">아직 정하지 않음 · 코치 판단</span>';
    const head = `<section class="sheet pp2-top">${opp ? `${crest(opp, 32)}<div class="pp2-op"><span class="dim">${mm.side === 0 ? '블루 진영 · 선밴 선픽' : '레드 진영 · 막픽'}</span><b style="color:${tcol(opp.color)}">${esc(opp.name)}</b><span class="dim">주전 ${oppSt.map(p => `${esc(p.name)}(${roleLabel(p.role)} ${G.overall(p)})`).join(' · ')}</span></div>` : '<div class="pp2-op"><b>이번 주 경기 없음</b></div>'}
      <div class="pp2-st ${locked ? 'lk' : ''}">${locked ? '<b>마감됨 · 잠김</b><span class="dim">방장이 진행하면 이 설정으로 경기를 치릅니다</span>' : `<b>마감 ${fmtTime(O.deadline)}</b><span class="dim">그 전까지 나만 볼 수 있음 · ${fmtLeft(O.deadline - Date.now())} 남음</span>`}${saved}</div></section>`;
    const both = (pr.bans || []).filter(id => id && (pr.picks || []).includes(id));
    return `<div class="pp2 ps dv4">${head}
      <div class="pp2-body"><section class="sheet pp2-l"><h3>밴 우선순위 <span class="dim">팀당 2명 · 3순위는 예비</span></h3><div class="pp2-bans">${[0, 1, 2].map(i => slot('bans', i)).join('')}</div>
          <h3>픽 우선순위 <span class="dim">남은 영웅을 1순위부터</span></h3><div class="pp2-picks">${[0, 1, 2, 3, 4, 5, 6, 7].map(i => slot('picks', i)).join('')}</div>
          ${both.length ? `<p class="red pp2-w">${both.map(id => G.HERO_BY_ID[id].name).join(', ')}: 밴과 픽에 모두 들어 있습니다</p>` : ''}
          <h3>전술</h3><div class="pp2-tac">${tac}</div>
          <div class="pp2-abs" role="radiogroup" aria-label="준비를 못 낸 주의 처리"><span title="마감까지 이번 주 준비를 저장하지 않았을 때">준비 못 낸 주</span>${[['last', '지난 준비 그대로', '밴·픽 우선순위와 전술을 그대로 씁니다. 쓸 수 없는 영웅은 코치가 채웁니다'], ['ai', 'AI 코치에게 맡김', '코치가 상대와 숙련을 보고 정합니다']].map(([k, l, d]) => `<label class="pp2-ab ${pr.absent === k ? 'on' : ''}" title="${d}"><input type="radio" name="prepAbsent" value="${k}" ${pr.absent === k ? 'checked' : ''} ${locked ? 'disabled' : ''}>${l}</label>`).join('')}</div>
          </section>
        <section class="sheet pp2-r"><p class="dp-key">${rfilter}<span class="dp-leg">${locked ? '마감되어 바꿀 수 없음 · 별 = 우리 주전 최고 숙련' : cur.k === 'bans' ? `밴 ${cur.i + 1}순위 고르는 중 · 별 = 상대 주전 최고 숙련` : `픽 ${cur.i + 1}순위 고르는 중 · 별 = 우리 주전 최고 숙련`} · <i class="mst s">★</i>60+ <i class="mst g">★</i>80+ · 마우스를 올리면 수치</span></p>
          <div class="dp-grid">${pool}</div></section></div></div>`;
  }
  function tabPrep() {
    if (G.OPS_V2) return tabPrepV2();
    const t = human(), prefs = myPrep(), locked = app.online.closed || Date.now() >= app.online.deadline;
    const starters = G.starters(app.st, t), mm = myMatch(), opp = mm ? (mm.side === 0 ? mm.b : mm.a) : null;
    const dis = locked ? 'disabled' : '';
    const sel = (kind, i) => {
      const cur = (prefs[kind] || [])[i] || '';
      const ROLE_ORDER = Object.keys(G.ROLES), best = id => Math.max(...starters.map(p => G.mastery(p, id)));
      const opts = G.HEROES.slice().sort(kind === 'bans' ? (a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) || best(a.id) - best(b.id) : (a, b) => best(b.id) - best(a.id))
        .map(h => `<option value="${h.id}" ${cur === h.id ? 'selected' : ''}>${h.name} (${roleLabel(h.role)})${mstarT(Math.max(...starters.map(p => G.mastery(p, h.id))))}</option>`).join('');
      return `<div style="margin-bottom:6px">${i + 1}순위${kind === 'bans' && i === 2 ? ' <span class="dim">(예비)</span>' : ''} <select data-pref="${kind}" data-i="${i}" ${dis}><option value="">코치 판단</option>${opts}</select></div>`;
    };
    return `${locked ? '<div class="panel hot"><b>이번 주 준비가 마감되었습니다.</b> <span class="dim">방장이 진행하면 이 설정으로 경기를 치르고, 다음 주 준비가 열립니다.</span></div>' : `<p class="dim">여기서 정한 밴픽·전술은 마감(${fmtTime(app.online.deadline)}) 전까지 나만 볼 수 있습니다. ${app.prep ? '<span class="green">고르는 즉시 저장됩니다 ✓</span>' : '아직 저장한 준비가 없어 코치가 판단합니다.'}</p>`}
      ${opp ? `<div class="panel"><h2>이번 상대: <span style="color:${tcol(opp.color)}">${esc(opp.name)}</span></h2>${oppInfo(app.st, mm, opp)}</div>` : ''}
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
    if (G.phaseOf(st) === 'worlds' && st.world && st.world.groups) return `<div class="panel"><h2>천하제일전 조별 리그</h2><div class="grid2">${['A', 'B'].map(g => `<div><h3>${g}조</h3><table><tr><th>#</th><th>구단</th><th>지역</th><th>승</th><th>패</th><th>처치 득실</th></tr>${G.groupTable(st, g).map((t, i) => `<tr class="${t === me ? 'me' : ''}"><td>${rankBadge(i)}</td><td>${crest(t, 20, true)}<span style="color:${tcol(t.color)}">${esc(t.name)}</span></td><td class="dim">${t.region || '칼날다리 리그'}</td><td>${t.w}</td><td>${t.l}</td><td>${t.kd > 0 ? '+' : ''}${t.kd}</td></tr>`).join('')}</table></div>`).join('')}</div><p class="dim">각 조 1·2위가 4강(3판 2선승)에 오르고, 결승은 5판 3선승입니다.</p></div>` + pointsPanel();
    const d = viewDiv(st);
    return divTabs(st, d) + pointsPanel(d) + `<div class="board standings"><h2>${G.DIV_NAMES[d]} ${G.phaseOf(st) === 'qual' ? '여름 시즌 최종' : phaseLabel(st)} 순위</h2><table><tr><th>#</th><th>구단</th><th>승</th><th>패</th><th>처치 득실</th>${st.bo3 ? '<th>세트</th>' : '<th>포탑</th>'}<th>예산</th></tr>
      ${(() => { const started = st.teams.some(x => x.w + x.l > 0); return G.standings(st, d).map((t, i) => `<tr class="${t === me ? 'me' : ''}"><td>${started ? rankBadge(i) : '<span class="dim">–</span>'}</td><td>${crest(t, 20, true)}<span style="color:${tcol(t.color)}">${esc(t.name)}</span>${managerOf(t) ? ` <span class="dim" style="font-size:11px">${esc(managerOf(t))}</span>` : ''}</td><td>${t.w}</td><td>${t.l}</td><td>${t.kd > 0 ? '+' : ''}${t.kd}</td><td>${st.bo3 ? `${t.sw || 0}:${t.sl || 0}` : t.towers}</td><td class="dim">${t.budget.toLocaleString()}</td></tr>`).join(''); })()}
    </table></div>`;
  }

  // ---------- 로스터 ----------
  function playerRow(p, i, opts = {}) {
    const top = G.topHeroes(p, 3).map(([id, v]) => `${glyph(G.HERO_BY_ID[id], 24)} <span class="dim">${Math.round(v)}</span>`).join(' ');
    return `<tr>
      ${opts.order ? `<td>${i < G.TEAM_SIZE ? '<span class="tag" style="color:var(--green)">주전</span>' : '<span class="tag">후보</span>'}</td>` : ''}
      <td><div style="display:flex;align-items:center;gap:8px">${avatar(p)}<div><a class="pname" data-act="player" data-id="${p.id}">${esc(p.name)}</a>${opts.club ? `<span class="dim" style="display:block;font-size:11px">${esc(G.team(app.st, p.teamId).name)}</span>` : ''}${(p.traits || []).length ? `<div class="trs">${traitTags(p)}</div>` : ''}</div></div></td><td>${p.age}</td><td>${roleBadge(p.role)}</td>
      <td>${sbar(p.mech)}</td><td>${sbar(p.team)}</td>
      <td>${ovr(G.overall(p))}</td><td class="dim">${opts.scout || opts.club ? '?' : Math.max(p.potential, G.overall(p))}</td>
      <td>${sbar(p.condition)}</td><td class="gold">${p.salary}</td>${opts.order ? `<td>${(p.contract ?? 2) <= 1 ? '<span class="red">올해까지</span>' : `${p.contract}시즌`}</td>` : ''}<td>${top}</td>
      ${opts.order ? `<td><button data-act="up" data-id="${p.id}" ${i === 0 ? 'disabled' : ''}>▲</button> <button data-act="down" data-id="${p.id}">▼</button></td>` : ''}
      ${opts.club ? (() => { const no = G.transferBlock(app.st, human(), p), fee = G.transferFee(p, app.st); return `<td>${no ? `<span class="dim" style="font-size:11px">${(p.traits || []).includes('loyal') ? '원클럽맨' : '협상 불가'}</span>` : `<button class="${human().budget >= fee ? 'primary' : ''}" data-act="buy" data-id="${p.id}" ${G.marketOpen(app.st) ? '' : 'disabled'} title="이적 제안">이적 제안 ${fee.toLocaleString()}G<span style="display:block;font-size:11px;opacity:.85">계약 시 주급 ${G.salaryOf(p)}</span></button>`}</td>`; })() : ''}
      ${opts.sign ? `<td><button class="primary" data-act="sign" data-id="${p.id}" ${G.marketOpen(app.st) ? '' : 'disabled'}>영입 ${G.signFee(p)}G<span style="display:block;font-size:11px;opacity:.85">계약 시 주급 ${G.salaryOf(p)}${G.faDiscount(p) < 1 ? ` · 몸값 −${Math.round((1 - G.faDiscount(p)) * 100)}%` : ''}</span></button></td>` : ''}
    </tr>`;
  }
  const playerHead = (extra = '', order = false) => `<tr>${order ? '<th></th>' : ''}<th>선수</th><th>나이</th><th title="익숙한 영웅 쪽. 어떤 영웅이든 맡을 수 있음">주 포지션</th><th>피지컬</th><th>팀워크</th><th>종합</th><th>잠재력</th><th>컨디션</th><th>주급</th>${order ? '<th>계약</th>' : ''}<th>주력 영웅(숙련)</th>${extra}</tr>`;

  // 선수단 v2: 선수 한 명 = 카드 한 장(초상·이름·나이·종합·컨디션·주력 영웅 3·대표 특성·주전/후보). 상세 수치는 이름을 눌러 선수 창, 또는 '능력치 표'
  function rosterCards(ps) {
    const N = G.TEAM_SIZE, n = ps.length;
    const card = (p, i) => {
      const tops = G.topHeroes(p, 3), h = tops[0] && G.HERO_BY_ID[tops[0][0]], c = Math.round(p.condition), tr = (p.traits || []).filter(k => G.TRAITS[k]), T = tr[0] && G.TRAITS[tr[0]];
      const cc = c < 45 ? 'lo' : c < 70 ? 'mid' : 'hi', last = (p.contract ?? 2) <= 1;
      return `<div class="rc2 ${i < N ? 'st' : 'sb'}" style="--rc:${G.ROLE_COLOR[p.role] || '#888'}" data-act="player" data-id="${p.id}" title="${esc(p.name)} 상두 능력치·계약 보기">
        <div class="rc2-stage">${playerBody(p, 2) || (h ? unitPic(h, 3) : '')}<span class="rc2-pos">${i < N ? `주전 ${i + 1}` : '후보'}</span><span class="rc2-ovr" title="종합 능력"><small>종합</small>${G.overall(p)}</span>${last ? `<span class="rc2-ct" title="이번 시즌이 끝나면 계약 만료. 카드를 눌러 재계약">${HOURGLASS}올해까지</span>` : ''}</div>
        <span class="rc2-n${G.textW ? (G.textW(p.name) > 18 ? ' xl' : G.textW(p.name) > 13 ? ' l' : '') : ''}" title="${esc(p.name)}">${esc(p.name)}</span>
        <span class="rc2-r">${roleBadge(p.role)}<span>${p.age}세</span><span>${(p.contract ?? 2) <= 1 ? '' : `계약 ${p.contract}시즌`}</span></span>
        <div class="rc2-c" title="컨디션 ${c}"><span>컨디션</span><i class="rc2-bar ${cc}"><i style="width:${c}%"></i></i><b>${c}</b></div>
        <div class="rc2-h">${tops.map(([id, v]) => `<span>${glyph(G.HERO_BY_ID[id], 24)}<i>${Math.round(v)}</i></span>`).join('')}</div>
        <div class="rc2-s" title="이번 시즌 경기 기록">${p.season && p.season.games ? `시즌 <b>${p.season.games}</b>경기 · <b>${p.season.k}/${p.season.d}/${p.season.a}</b>${p.season.mvp ? ` · MVP <b>${p.season.mvp}</b>` : ''}` : '<span class="dim">이번 시즌 출전 없음</span>'}</div>
        <div class="rc2-t">${T ? `<span class="tag ${T.bad ? 'bad' : ''}" title="${T.desc}">${T.bad ? '▼ ' : ''}${T.label}</span>` : '<span class="dim">특성 없음</span>'}${tr.length > 1 ? `<span class="dim" title="${tr.slice(1).map(k => G.TRAITS[k].label).join(', ')}">+${tr.length - 1}</span>` : ''}</div>
        <div class="rc2-mv"><button data-act="up" data-id="${p.id}" ${i === 0 ? 'disabled' : ''} title="앞으로">◀</button><button data-act="down" data-id="${p.id}" ${i === n - 1 ? 'disabled' : ''} title="뒤로">▶</button></div>
      </div>`; };
    const cols = `repeat(${Math.min(N, n)}, minmax(0, 1fr))${n > N ? ` 10px repeat(${n - N}, minmax(0, 1fr))` : ''}`;
    return `<div class="rc2-row" style="grid-template-columns:${cols}">${ps.slice(0, N).map(card).join('')}${n > N ? '<i class="rc2-gap"></i>' : ''}${ps.slice(N).map((p, j) => card(p, j + N)).join('')}</div>`;
  }
  // 계약 만료 표시용 모래시계(8x10 도트)
  const HOURGLASS = '<svg class="ico" viewBox="0 0 8 10" width="8" height="10" shape-rendering="crispEdges" aria-hidden="true"><path fill="currentColor" d="M0 0h8v1H0zM0 9h8v1H0zM1 1h1v2H1zM6 1h1v2H6zM2 3h1v1H2zM5 3h1v1H5zM3 4h2v2H3zM2 6h1v1H2zM5 6h1v1H5zM1 7h1v2H1zM6 7h1v2H6zM2 7h4v2H2z"/></svg>';
  // 숙련 별(12-14 개발자 지시): 밴픽·출전 명단·온라인 준비에서는 숫자·막대 대신 60~79 은별, 80~100 금별. 마우스를 올리면 정확한 수치. 선수단·훈련은 숫자 그대로
  const mstar = (m, lbl = '숙련') => { m = Math.round(m); return m >= 80 ? `<i class="mst g" title="${lbl} ${m}">★</i>` : m >= 60 ? `<i class="mst s" title="${lbl} ${m}">★</i>` : ''; };
  const mstarT = m => m >= 80 ? ' ★' : m >= 60 ? ' ☆' : ''; // 글자만 되는 곳(선택 목록): ★ 금 80+ · ☆ 은 60+
  // 주전 영웅 폭: 역할마다 주전 중 최고 숙련이 높은 영웅 2명(밴픽 준비용)
  function rosterPool(ps) {
    const S = ps.slice(0, G.TEAM_SIZE); if (!S.length) return '';
    const best = h => S.reduce((b, p) => { const v = G.mastery(p, h.id); return v > b.v ? { v, p } : b; }, { v: -1, p: null });
    const cells = Object.keys(G.ROLES).map(r => {
      const hs = G.HEROES.filter(h => h.role === r).map(h => ({ h, ...best(h) })).sort((a, b) => b.v - a.v).slice(0, 2);
      return `<div class="rp2-c${!hs.length || hs[0].v < 40 ? ' weak' : ''}"><span class="rp2-r">${roleBadge(r)}</span>${hs.map(x => `<span class="rp2-h" title="${x.h.name}: ${esc(x.p.name)} 숙련 ${Math.round(x.v)}">${glyph(x.h, 24)}<i>${Math.round(x.v)}</i></span>`).join('')}${!hs.length || hs[0].v < 40 ? `<span class="rp2-one" title="주전 3명 모두 이 역할 영웅의 숙련이 40 미만입니다">손에 익은 영웅 없음</span>` : hs.length === 2 && hs[1].v >= 40 && hs[0].p === hs[1].p ? `<span class="rp2-one" title="두 영웅 모두 ${esc(hs[0].p.name)} 선수의 주력이라 한 경기에 함께 쓰기 어렵습니다">한 선수에 몰림</span>` : ''}</div>`; // GPT 18차: 숙련 40 미만(밴픽의 '손에 익지 않음'과 같은 선)은 몰림 대신 공백으로 표시
    }).join('');
    return `<div class="rp2"><h3>주전이 잘 다루는 영웅 <span class="dim">역할마다 주전 3명 중 가장 높은 숙련</span></h3><div class="rp2-g">${cells}</div></div>`;
  }
  function tabRoster() {
    const t = human(), ps = t.roster.map(id => app.st.players[id]);
    const pay = ps.reduce((a, p) => a + p.salary, 0);
    if (G.OPS_V2 && app.rosterView !== 'table') return `<div class="panel rs2"><div class="rs2-h"><h2>선수단 <span class="dim">${ps.length}/${G.ROSTER_MAX}</span></h2>
        <span class="rs2-sum">주전 평균 종합 <b>${Math.round(ps.slice(0, G.TEAM_SIZE).reduce((a, p) => a + G.overall(p), 0) / Math.max(1, Math.min(G.TEAM_SIZE, ps.length)))}</b><span>주급 합계 <b class="gold">${pay}G</b> / 주</span></span>
        <span class="rs2-v"><button class="on" data-act="rosterView" data-id="cards">카드</button><button data-act="rosterView" data-id="table">능력치 표</button></span></div>
      ${rosterCards(ps)}
      <p class="dim rs2-note">앞 ${G.TEAM_SIZE}명이 주전입니다. ◀ ▶ 로 순서를 바꾸고, 카드를 누르면 능력치·재계약·방출을 봅니다.</p>
      ${rosterPool(ps)}
      <details class="help"><summary>규칙</summary><p><b>피지컬</b> 공격력, 스킬 피해, 쿨다운. <b>팀워크</b> 함께 싸우는 힘과 판단: 아군과 같은 적을 함께 칠 때 피해가 늘어남(50 미만이면 오히려 줄어듦), 집중 공격, 빠질 타이밍, 스킬 대상·여러 명 맞히기. <b>숙련</b> 그 영웅 성능. <b>컨디션</b> 전체 성능 조금.<br>수입: 고른 스폰서 금액, 경기 수당 승리 ${G.MATCH_PAY[0]}G·패배 ${G.MATCH_PAY[1]}G. 방출하면 위약금.</p></details>
      ${traitDict()}</div>`;
    return `<div class="panel"><h2>로스터 (${ps.length}/${G.ROSTER_MAX})${G.OPS_V2 ? ' <span class="rs2-v"><button data-act="rosterView" data-id="cards">카드</button><button class="on" data-act="rosterView" data-id="table">능력치 표</button></span>' : ''}</h2>
      ${G.OPS_V2 ? '' : `<div class="lineup starters">${ps.slice(0, G.TEAM_SIZE).map(p => { const hid = G.topHeroes(p, 1)[0]?.[0], h = hid && G.HERO_BY_ID[hid];
        return `<div class="lu" style="--rc:${G.ROLE_COLOR[p.role] || '#888'}"><div class="lu-stage">${h ? unitPic(h, 3) : ''}<span class="lu-ovr">${ovr(G.overall(p))}</span></div>
          <a class="pname" data-act="player" data-id="${p.id}">${esc(p.name)}</a><span>${roleBadge(p.role)} <span class="dim">${p.age}세</span></span><div style="min-height:20px">${traitTags(p)}</div>
          <div class="lu-m"><i style="width:${p.condition}%;background:var(--green)"></i></div><span class="dim" style="font-size:11px">컨디션 ${Math.round(p.condition)}</span></div>`; }).join('')}</div>`}
      <p class="dim" style="margin-top:12px">위 ${G.TEAM_SIZE}명 주전 · 주급 합계 <b class="gold">${pay}G</b> / 주 · 재계약·방출은 선수 이름을 눌러서</p>
      <div style="overflow:auto"><table>${playerHead('<th></th>', true)}${ps.map((p, i) => playerRow(p, i, { order: true })).join('')}</table></div>
      <details class="help"><summary>규칙</summary><p><b>피지컬</b> 공격력, 스킬 피해, 쿨다운. <b>팀워크</b> 함께 싸우는 힘과 판단: 아군과 같은 적을 함께 칠 때 피해가 늘어남(50 미만이면 오히려 줄어듦), 집중 공격, 빠질 타이밍, 스킬 대상·여러 명 맞히기. <b>숙련</b> 그 영웅 성능. <b>컨디션</b> 전체 성능 조금.<br>수입: 고른 스폰서 금액, 경기 수당 승리 ${G.MATCH_PAY[0]}G·패배 ${G.MATCH_PAY[1]}G. 방출하면 위약금.</p></details>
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
    const ledgerHtml = `<div class="panel ledger"><h2>장부 <span class="dim" style="font-size:12px">한 주 기준</span></h2><table class="fin">
        <tr><td>스폰서 ${esc(sp.name)}${sp.kind ? ` <span class="dim">(${sp.kind})</span>` : ''}</td><td class="green">+${sp.weekly}</td></tr>
        ${sp.win ? `<tr><td>스폰서 승리 보너스 <span class="dim">(이길 때마다)</span></td><td class="green">+${sp.win}</td></tr>` : ''}${sp.champ ? `<tr><td>스폰서 우승 보너스 <span class="dim">(여름 시즌·천하제일전 우승 때)</span></td><td class="green">+${sp.champ.toLocaleString()}</td></tr>` : ''}
        <tr><td>경기 수당 <span class="dim">(세트마다 승 ${Math.round(G.MATCH_PAY[0] * G.divPay(t))} / 패 ${Math.round(G.MATCH_PAY[1] * G.divPay(t))})</span></td><td class="green">+${Math.round(G.MATCH_PAY[1] * G.divPay(t))}~${Math.round(G.MATCH_PAY[0] * G.divPay(t))}</td></tr>
        <tr><td>주급 <span class="dim">(${t.roster.length}명)</span></td><td class="red">−${pay}</td></tr>
        ${up ? `<tr><td>시설 유지비</td><td class="red">−${up}</td></tr>` : ''}
        <tr class="sum"><td><b>고정 수입 − 고정 지출</b> <span class="dim">(경기 수당·보너스 제외)</span></td><td class="${net >= 0 ? 'green' : 'red'}"><b>${net >= 0 ? '+' : '−'}${Math.abs(net)}</b></td></tr></table></div>`;
    if (G.OPS_V2) return colorPick + clubV3(st, t, ledgerHtml + forecastPanel(st, t, net));
    return colorPick + `<div class="club"><div class="club-l">` + ledgerHtml + forecastPanel(st, t, net) + `</div><div class="panel facs-p"><h2>시설</h2><div class="facs">${cards}</div></div></div>`;
  }
  // 구단 v3(GPT 13·20차 ⑦): 시설이 자라는 모습을 크게 보여 주는 위 칸 + 장부·예산 전망 아래 칸
  const FAC_TIER = [[0, '동네 연습실'], [3, '정식 훈련 시설'], [6, '프로 구단 본부'], [9, '명문 구단 본부']];
  const facImg = (k, lv) => `img/fac/${k}${lv}.png`; // 96x56 손 도트(tools/ui/fac_art.py, GPT 22차). 예전 코드 그림 facArt2는 남겨 둠
  function facArt2(k, lv) { // 64x40 도트(화면 3배). 단계마다 층·창문·간판이 늘고, 최고 단계는 깃발
    const c = document.createElement('canvas'); c.width = 64; c.height = 40; const x = c.getContext('2d'), R = (cl, a, b, w, h) => { x.fillStyle = cl; x.fillRect(a, b, w, h); };
    R('#1c1b22', 0, 0, 64, 40); R('#23212b', 0, 18, 64, 16); for (let i = 0; i < 64; i += 9) R('#2c2a35', i, 28 - (i % 4), 5, 6 + (i % 4)); // 먼 건물 실루엣
    R('#3a3328', 0, 34, 64, 6); R('#4a4234', 0, 34, 64, 1); for (let i = 2; i < 64; i += 6) R('#2e2820', i, 37, 3, 1);
    const P = { train: ['#6b5f52', '#d9682e', '#8f3a16'], dorm: ['#6d6a58', '#5e9a52', '#3d6a34'], lab: ['#5a6070', '#4a7bc0', '#2f5590'] }[k];
    if (!lv) { // 빈 터: 점선 윤곽 + 말뚝 + 공사 예정 팻말
      for (let i = 14; i < 50; i += 3) { R('#5a5246', i, 18, 2, 1); R('#5a5246', i, 33, 2, 1); } for (let j = 18; j < 34; j += 3) { R('#5a5246', 14, j, 1, 2); R('#5a5246', 49, j, 1, 2); }
      R('#7a6a4c', 30, 26, 1, 8); R('#c9b98f', 25, 22, 12, 5); R('#5a4632', 27, 24, 8, 1); return c.toDataURL(); }
    const w = 22 + lv * 8, h = 9 + lv * 6, X = 32 - (w >> 1), Y = 34 - h;
    R(P[0], X, Y, w, h); R('rgba(255,255,255,.12)', X, Y, w, 1); R('rgba(0,0,0,.25)', X + w - 2, Y, 2, h);
    if (k === 'dorm') for (let i = 0; i <= w + 1; i++) { const hh = Math.floor(Math.min(i, w + 1 - i) / 2.5); R(i % 3 ? P[1] : P[2], X - 1 + i, Y - hh - 1, 1, hh + 1); } // 박공지붕
    else { R(P[1], X - 1, Y - 3, w + 2, 3); R(P[2], X - 1, Y - 1, w + 2, 1); }
    if (k === 'lab' && lv >= 2) { R('#9aa3b4', X + w - 8, Y - 8, 1, 5); R('#c8d0de', X + w - 11, Y - 10, 7, 2); R('#c8d0de', X + w - 10, Y - 11, 5, 1); } // 안테나 접시
    if (k === 'train') { R('#2a211a', X + 4, Y - 7, 9, 3); R('#e8dcc0', X + 5, Y - 6, 7, 1); R('#2a211a', X + 3, Y - 8, 2, 5); R('#2a211a', X + 12, Y - 8, 2, 5); } // 아령 간판
    for (let r = 0; r < lv; r++) for (let i = 0; i < 2 + lv; i++) { const wx = X + 3 + i * Math.floor((w - 6) / (2 + lv)), wy = Y + 3 + r * 6; if (wx + 3 > X + w - 3) continue; R((r + i) % 3 === 2 ? '#3a3440' : '#ffd34d', wx, wy, 3, 3); }
    R('#3a2f26', 30, 34 - 6, 4, 6); R('#ffd34d', 33, 31, 1, 1);
    if (lv >= 3) { const fx = X + 2, fy = Y - (k === 'dorm' ? 14 : 12); R('#cfc6b2', fx, fy, 1, 9); R('#f2c14e', fx + 1, fy, 6, 3); R('#c9962a', fx + 1, fy + 2, 6, 1); }
    return c.toDataURL();
  }
  function clubV3(st, t, money) {
    const tot = Object.keys(G.FACILITIES).reduce((a, k) => a + G.facLv(t, k), 0), max = Object.keys(G.FACILITIES).length * G.FAC_COST.length;
    const tier = FAC_TIER.filter(([n]) => tot >= n).pop()[1], nextT = FAC_TIER.find(([n]) => n > tot);
    const net0 = G.sponsorOf(t).weekly - G.weeklyCost(st, t), fb = fcBase(st, t);
    const cards = Object.entries(G.FACILITIES).map(([k, f]) => { const lv = G.facLv(t, k), mx = lv >= G.FAC_COST.length, cost = G.FAC_COST[lv], can = t.budget >= cost;
      // 증축 미리보기(GPT 22차): 공사 직후 잔액·유지비 변화·시즌 말 어림, 적자면 경고
      const after = t.budget - cost, endAfter = after + fb.weeks * (net0 - G.FAC_UPKEEP) + fb.matches * fb.perMatch;
      const prev = mx || !can ? '' : `<p class="cl3-prev ${endAfter < 0 ? 'bad' : ''}">지으면 ${after.toLocaleString()}G 남음 · 시즌 말 약 ${endAfter.toLocaleString()}G${endAfter < 0 ? ' · 적자 예상' : ''}</p>`;
      return `<div class="cl3-f ${lv ? '' : 'zero'}"><div class="cl3-art"><img src="${facImg(k, lv)}" alt="${f.label} ${lv}단계">${lv >= 2 ? `<span class="cl3-crest">${crest(t, 24)}</span>` : ''}</div><div class="cl3-fb"><div class="cl3-fn"><b>${f.label}</b><span class="cl3-lv">${G.FAC_COST.map((_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')}</span><span class="dim">${lv ? lv + '단계' : '미건설'}</span></div>
        <p class="cl3-now">${lv ? f.desc(lv) : '<span class="dim">효과 없음</span>'}</p>${mx ? '<p class="cl3-next gold">최고 단계</p>' : `<p class="cl3-next"><span class="dim">다음</span> ${f.desc(lv + 1)}</p>`}
        ${mx ? '' : `<button class="cl3-go ${can ? '' : 'no'}" data-act="facUp" data-id="${k}" ${can ? '' : 'disabled'}>${lv ? '증축' : '짓기'} ${cost.toLocaleString()}G</button>${can ? '' : `<span class="cl3-need">${(cost - t.budget).toLocaleString()}G 부족</span>`}`}
        <span class="dim cl3-up">유지비 주 ${lv * G.FAC_UPKEEP}G${mx ? '' : ` → ${(lv + 1) * G.FAC_UPKEEP}G`}</span>${prev}</div></div>`; }).join('');
    return `<div class="club3"><section class="cl3-top"><div class="cl3-h"><h2>구단 시설</h2><span class="cl3-tier">${tier}</span><span class="cl3-tot">${Array.from({ length: max }, (_, i) => `<i class="${i < tot ? 'on' : ''}"></i>`).join('')}<b>${tot}/${max}</b></span>${nextT ? `<span class="dim">${nextT[0] - tot}단계 더 지으면 '${nextT[1]}'</span>` : ''}</div><div class="cl3-fs">${cards}</div></section>
      <section class="cl3-money">${money}</section></div>`;
  }
  // 예산 전망: 남은 정규 경기 수당은 이번 단계 승률로 어림, 시즌 말 재계약 비용, 최근 예산 추이
  function fcBase(st, t) { // 시즌 끝까지 남은 주·경기 수·경기당 어림 수당(예산 전망과 시설 증축 미리보기가 같이 씀)
    const sp = G.sponsorOf(t), ph = G.phaseOf(st), reg = st.regLen || 10, PO = 3, QW = 6;
    const split = G.isSplit(st);
    const regLeft = split && !st.splitOver ? Math.max(0, reg - st.week) : 0;
    const myRegLeft = split && !st.splitOver ? st.schedule.slice(st.week, reg).filter(r => r.some(m => m.includes(t.id))).length : 0;
    const later = ph === 'spring' ? (st.splitOver ? 0 : PO) + reg + PO + QW : ph === 'summer' ? (st.splitOver ? 0 : PO) + QW : ph === 'qual' ? QW - 1 : Math.max(0, 5 - st.week);
    const weeks = st.seasonOver ? 0 : regLeft + later, matches = myRegLeft + (ph === 'spring' ? reg : 0);
    const wr = (t.w + t.l) ? t.w / (t.w + t.l) : 0.5, perMatch = Math.round(wr * (G.MATCH_PAY[0] * G.divPay(t) + (sp.win || 0)) + (1 - wr) * G.MATCH_PAY[1] * G.divPay(t));
    return { weeks, matches, perMatch };
  }
  function forecastPanel(st, t, net) {
    // 시즌 끝(천하제일전 종료)까지: 정규 시즌 경기 주에는 수당이 들어오고, 플레이오프·선발전·천하제일전처럼 우리 경기가 없을 수 있는 주는 고정 수지만 계산
    const sp = G.sponsorOf(t), ph = G.phaseOf(st), reg = st.regLen || 10, PO = 3, QW = 6; // 플레이오프 3주, 선발전+천하제일전 약 6주
    const split = G.isSplit(st);
    const regLeft = split && !st.splitOver ? Math.max(0, reg - st.week) : 0;
    const myRegLeft = split && !st.splitOver ? st.schedule.slice(st.week, reg).filter(r => r.some(m => m.includes(t.id))).length : 0;
    const later = ph === 'spring' ? (st.splitOver ? 0 : PO) + reg + PO + QW : ph === 'summer' ? (st.splitOver ? 0 : PO) + QW : ph === 'qual' ? QW - 1 : Math.max(0, 5 - st.week);
    const weeks = st.seasonOver ? 0 : regLeft + later, matches = myRegLeft + (ph === 'spring' ? reg : 0);
    const wr = (t.w + t.l) ? t.w / (t.w + t.l) : 0.5, perMatch = Math.round(wr * (G.MATCH_PAY[0] * G.divPay(t) + (sp.win || 0)) + (1 - wr) * G.MATCH_PAY[1] * G.divPay(t));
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
  // 훈련 v3(GPT 13차 ⑥): 선택지마다 대표 아이콘, 이번 주 예상 성장 범위·컨디션 변화, 코치 맡김(코치가 고른 항목 점선)과 직접 지정 구분, 전원 일괄 변경
  const TRAIN_IC = { auto: 'clip', all: 'star', mech: 'dumb', sense: 'eye', team: 'people', hero: 'sword', rest: 'bed' };
  // 훈련 v4(12-14 P2·개발자 5·11·21번): 선수 한 줄씩 한 화면에 비교. 얼굴·이름·컨디션(다음 주)·훈련 선택·능력치별 누적 경험치 막대(100 = +1)·다음 +1까지 남은 주.
  // 코치 맡김 없음. 일괄: 전원 고른 훈련·전원 휴식·지친 선수(60 미만)만 휴식
  function trainingV4() {
    const t = human(), st = app.st, ATTR = { mech: '피지컬', team: '팀워크' }, SH = { mech: '피', team: '팀' };
    const fac = ['train', 'dorm', 'lab'].map(k => { const lv = G.facLv(t, k); return `<span class="tv4-fac ${lv ? '' : 'zero'}" title="${G.FACILITIES[k].desc(lv)}">${G.FACILITIES[k].label} <b>${lv ? lv + '단계' : '없음'}</b></span>`; }).join('');
    const focusOf = id => (G.planOf(t, id, st.players[id]) || {}).focus;
    const allIs = k => t.roster.every(id => focusOf(id) === k), tired = t.roster.filter(id => st.players[id].condition < 60).length;
    const head = `<div class="tv4-top"><h2>주간 훈련</h2><span class="dim tv4-note">주가 끝날 때 적용 · 경험치 100마다 능력치 +1 · 시리즈 출전마다 경험치 조금</span>${fac}
      <span class="tv4-all"><button class="${allIs('all') ? 'on' : ''}" data-act="trainAll" data-id="all">${icon('star')}전원 고른 훈련</button><button class="${allIs('rest') ? 'on' : ''}" data-act="trainAll" data-id="rest">${icon('bed')}전원 휴식</button><button ${tired ? '' : 'disabled'} data-act="trainTired">${icon('bed')}지친 선수만 휴식${tired ? ` (${tired})` : ''}</button></span></div>`;
    const rows = t.roster.map((id, i) => {
      const p = G.growOf(st.players[id]), plan = G.planOf(t, id, p), top = G.topHeroes(p, 6), R = G.trainRange(st, t, p, plan);
      const c = Math.round(p.condition), cc = c < 45 ? 'lo' : c < 70 ? 'mid' : 'hi', nx = Math.round(R.cond);
      const xpw = plan.focus === 'rest' ? { mech: 0, team: 0 } : G.planXp(st, t, p, plan, 1), mx = G.GROW.match * G.growK(st, p);
      const bars = ['mech', 'team'].map(k => { const x = p.xp[k] || 0, w = xpw[k], wk = w > 0.5 ? Math.ceil((G.GROW.XP - x) / w) : 0;
        return `<span class="tv4-xp ${w > 0.5 ? 'on' : ''}" title="${ATTR[k]} ${Math.round(p[k])} · 경험치 ${Math.floor(x)}/100${w > 0.5 ? ` · 이번 계획 주당 +${Math.round(w)} · 약 ${wk}주 뒤 +1` : ''}"><small>${ATTR[k]}</small><b>${Math.round(p[k])}</b><i><u style="width:${Math.min(100, x)}%"></u>${w > 0.5 ? `<em style="left:${Math.min(100, x)}%;width:${Math.min(100 - Math.min(100, x), w)}%"></em>` : ''}</i></span>`; }).join('');
      const gap = p.potential - G.overall(p), room = gap >= 12 ? '<b class="green">큼</b>' : gap >= 5 ? '<b>보통</b>' : gap > 0 ? '<b class="red">적음</b>' : '<b class="red">한계</b>';
      const wkTxt = (() => { if (plan.focus === 'rest') return `<b>휴식</b> 컨디션 ${c} → ${nx}`; if (plan.focus === 'hero') return R.hero ? `<b>${esc(G.HERO_BY_ID[R.hero].name)}</b> 숙련 +${R.lo.toFixed(1)}~${R.hi.toFixed(1)}` : '';
        const ks = Object.keys(xpw).filter(k => xpw[k] > 0.5); if (!ks.length) return '<b class="red">능력치 경험치 거의 없음</b> 잠재력 한계';
        const soon = Math.min(...ks.map(k => Math.ceil((G.GROW.XP - (p.xp[k] || 0)) / xpw[k])));
        return `주당 경험치 <b>+${Math.round(Math.max(...ks.map(k => xpw[k])))}</b>${ks.length > 1 ? '×' + ks.length : ''} · 다음 +1 약 <b>${soon}주</b>`; })();
      const opts = Object.entries(G.TRAIN_OPTIONS).map(([k, v]) => `<button class="${plan.focus === k ? 'on' : ''}" data-act="trainSet" data-id="${id}" data-k="${k}" title="${v}" aria-label="${esc(p.name)} ${v}">${icon(TRAIN_IC[k])}<span>${({ all: '고른', hero: '영웅' })[k] || v}</span></button>`).join('');
      const heroSel = plan.focus === 'hero' && top.length ? `<select class="tv4-hero" data-trainhero="${id}" aria-label="숙련 올릴 영웅">${top.map(([hid, m]) => `<option value="${hid}" ${(plan.hero || top[0][0]) === hid ? 'selected' : ''}>${esc(G.HERO_BY_ID[hid].name)} ${Math.round(m)}</option>`).join('')}</select>` : '';
      return `<div class="tv4-r ${i < G.TEAM_SIZE ? 'st' : 'sub'}" style="--rc:${G.ROLE_COLOR[p.role] || '#888'}">
        <span class="tv4-face">${avatar(p)}</span>
        <span class="tv4-id"><a class="pname" data-act="player" data-id="${p.id}">${esc(p.name)}</a><small class="dim">${i < G.TEAM_SIZE ? '주전' : '후보'} · ${roleLabel(p.role)} · ${p.age}세 · 종합 ${G.overall(p)}</small></span>
        <span class="tv4-cond ${cc}" title="컨디션: 지금 → 다음 주(경기 출전 세트마다 더 떨어짐)"><b>${c}</b><i><u style="width:${c}%"></u></i><small>→ ${nx}</small></span>
        <span class="tv4-opts">${opts}</span>
        <span class="tv4-grow">${bars}<span class="tv4-wk"><span class="dim">성장 여지 ${room}</span> · ${wkTxt}${heroSel}</span></span>
      </div>`;
    }).join('');
    return `<div class="panel tv4">${head}<div class="tv4-hd dim"><span></span><span>선수</span><span>컨디션</span><span>이번 주 훈련</span><span>누적 경험치 (막대 = 다음 +1까지, 밝은 칸 = 이번 주 예상)</span></div><div class="tv4-list">${rows}</div>
      <details class="help"><summary>규칙</summary><p>훈련은 고른 능력치에 경험치를 쌓고, 100이 차면 그 능력치가 1 오릅니다. 고른 훈련은 두 능력치에 나눠(합계는 집중보다 조금 적게) 쌓습니다. 성장 속도는 선수마다 다르고, 나이·잠재력까지 남은 폭·컨디션·훈련장·특성에 따라 달라집니다. 어린 선수도 한 해 성장이 더딘 정체기가 올 수 있습니다. 시리즈에 출전하면 두 능력치에 경험치가 조금 쌓이며, 세트 수나 활약과는 상관없습니다. 영웅 숙련은 능력치보다 빨리 오릅니다. 휴식은 컨디션 +18(숙소 단계마다 +4).</p></details></div>`;
  }
  function trainingV3() {
    const t = human(), st = app.st, ATTR = { mech: '피지컬', team: '팀워크' };
    const fac = ['train', 'dorm', 'lab'].map(k => { const lv = G.facLv(t, k); return `<span class="tv3-fac ${lv ? '' : 'zero'}" title="${G.FACILITIES[k].desc(lv)}"><small>${G.FACILITIES[k].label}</small>${lv ? `<b>${lv}단계</b><i>${G.FACILITIES[k].desc(lv)}</i>` : '<b>미건설</b>'}</span>`; }).join('');
    const allAuto = t.roster.every(id => !t.train[id] || t.train[id].focus === 'auto'), allRest = t.roster.every(id => t.train[id] && t.train[id].focus === 'rest');
    const head = `<div class="tv3-top"><h2>주간 훈련</h2><span class="dim tv3-note">매주 끝날 때 한 번 적용 · 경기 출전 세트마다 컨디션 −6</span>${fac}
      <span class="tv3-all"><span class="dim">전원</span><button class="${allAuto ? 'on' : ''}" data-act="trainAll" data-id="auto">${icon('clip')}코치 맡김</button><button class="${allRest ? 'on' : ''}" data-act="trainAll" data-id="rest">${icon('bed')}휴식</button></span></div>`;
    const rows = t.roster.map((id, i) => {
      const p = st.players[id], plan = t.train[id] || { focus: 'auto' }, auto = plan.focus === 'auto', ap = G.planOf(t, id, p), top = G.topHeroes(p, 6);
      const h0 = G.HERO_BY_ID[(ap.focus === 'hero' && ap.hero) || top[0]?.[0]], room = Math.max(0, p.potential - G.overall(p)), R = G.trainRange(st, t, p, ap);
      const c = Math.round(p.condition), cc = c < 45 ? 'lo' : c < 70 ? 'mid' : 'hi';
      const f1 = v => v < 0.05 ? '0' : v.toFixed(1);
      const gain = R.stat ? (R.hi < 0.05 ? `<b class="dim">${ATTR[R.stat]} 오르지 않음</b><i class="red">잠재력 한계 · 영웅 숙련 훈련은 오릅니다</i>` : `<b>${ATTR[R.stat]} +${f1(R.lo)}~${f1(R.hi)}</b>`) : R.hero ? `<b>${G.HERO_BY_ID[R.hero].name} 숙련 +${f1(R.lo)}~${f1(R.hi)}</b>` : '<b>능력치 변화 없음</b>';
      const opts = Object.entries(G.TRAIN_OPTIONS).map(([k, v]) => `<button class="${plan.focus === k ? 'on' : ''} ${auto && k === ap.focus ? 'coach' : ''}" data-act="trainSet" data-id="${id}" data-k="${k}" title="${k === 'auto' ? '컨디션 55 미만이면 휴식, 아니면 두 능력치 중 가장 낮은 것' : v}">${icon(TRAIN_IC[k])}<span>${v}</span></button>`).join('');
      return `<div class="tv3-r ${auto ? 'auto' : 'man'}" style="--rc:${G.ROLE_COLOR[p.role] || '#888'}">
        <div class="tv3-stage">${h0 ? unitPic(h0, 2) : ''}</div>
        <div class="tv3-id"><a class="pname" data-act="player" data-id="${p.id}">${esc(p.name)}</a><span class="dim">${i < G.TEAM_SIZE ? '주전' : '후보'} · ${roleLabel(p.role)} · ${p.age}세</span>
          <span class="tv3-cond ${cc}"><small>컨디션</small><b>${c}</b><i>→ ${Math.round(R.cond)}</i></span>
          <span class="dim tv3-room">성장 여지 ${room >= 15 ? '<b class="green">큼</b>' : room >= 6 ? '<b>보통</b>' : '<b class="red">거의 없음</b>'}</span></div>
        <div class="tv3-opts">${opts}
          ${ap.focus === 'hero' && !auto ? `<div class="tv3-heroes"><span class="dim">숙련 올릴 영웅</span>${top.map(([hid, m]) => `<button class="${(plan.hero || top[0][0]) === hid ? 'on' : ''}" data-act="trainHero" data-id="${id}" data-k="${hid}" title="${G.HERO_BY_ID[hid].name}">${glyph(G.HERO_BY_ID[hid], 24)}<span>${Math.round(m)}</span></button>`).join('')}</div>` : ''}</div>
        <div class="tv3-prev"><span class="tv3-who">${auto ? '코치 계획' : '직접 지정'}</span><span class="tv3-what">${icon(TRAIN_IC[ap.focus])}${G.TRAIN_OPTIONS[ap.focus]}</span>${gain}</div>
      </div>`;
    }).join('');
    return `<div class="panel tv3">${head}<div class="tv3-list">${rows}</div>
      <details class="help"><summary>규칙</summary><p>코치 맡김은 컨디션 55 미만이면 휴식, 아니면 두 능력치 중 가장 낮은 것을 훈련합니다. 성장 범위는 나이·잠재력까지 남은 폭·컨디션·훈련장 단계·특성으로 정해지고, 실제 값은 그 안에서 무작위입니다. 종합은 피지컬·팀워크의 평균이라 몇 주에 1씩 오릅니다. 훈련은 컨디션 +2(숙소 단계마다 +1), 휴식 +18(숙소 단계마다 +4).</p></details></div>`;
  }
  function tabTraining() {
    if (G.OPS_V2) return trainingV4();
    const t = human(), dorm = G.facLv(t, 'dorm');
    const eff = { all: '두 능력치 ▲', mech: '피지컬 ▲', team: '팀워크 ▲', hero: '숙련 ▲', rest: `컨디션 +${18 + dorm * 4}` };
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
      <details class="help"><summary>규칙</summary><p>매주 한 번 적용(경기가 없는 주도 포함). 기본값 '코치 맡김'은 컨디션 55 미만이면 휴식, 아니면 두 능력치 중 가장 낮은 것을 훈련합니다. 종합은 피지컬·팀워크의 평균이라, 능력치가 소수점 단위로 쌓여 몇 주에 1씩 오릅니다. 어리고 잠재력 남은 선수가 많이 큽니다. 훈련은 컨디션 +2(숙소 단계마다 +1), 휴식 +18(숙소 단계마다 +4), 경기 출전 세트마다 -6. 컨디션이 낮으면 경기력이 크게 떨어집니다(50이면 약 -7%), 적자일 때 매주 -4.</p></details></div>`;
  }

  // ---------- 이적시장 ----------
  // 이적시장 v3(GPT 13·18차 ⑥): 위 = 이적 기간·예산·주간 수지·로스터, 왼쪽 = 자유계약/다른 구단 목록(안에서만 스크롤), 오른쪽 = 고른 선수와 우리 같은 역할 선수 비교 + 비용·영입 후 잔액·불가 사유
  function marketV3() {
    const st = app.st, me = human(), open = G.marketOpen(st), src = app.mkSrc === 'club' ? 'club' : 'fa', f = app.mkRole || 'all';
    const fa = G.freeAgents(st), club = st.teams.filter(t => t !== me && !t.human).flatMap(t => t.roster.map(id => st.players[id]));
    const list = (src === 'fa' ? fa : club).filter(p => f === 'all' || p.role === f);
    const sortK = app.mkSort || 'ovr', fee = p => src === 'fa' ? G.signFee(p) : G.transferFee(p, st);
    list.sort((a, b) => sortK === 'age' ? a.age - b.age || G.overall(b) - G.overall(a) : sortK === 'fee' ? fee(a) - fee(b) : G.overall(b) - G.overall(a));
    const sel = list.find(p => p.id === app.mkSel) || list[0];
    const cost = G.weeklyCost(st, me), inc = G.sponsorOf(me).weekly, n = me.roster.length;
    const top = `<div class="mk3-top"><span class="mk3-win ${open ? 'open' : ''}">${open ? '이적 기간' : '이적 기간 아님'}</span>
      <span class="dim mk3-wtx">${open ? (st.seasonOver ? '비시즌 · 개막 전까지' : `${phaseLabel(st)} 개막 주 · 다른 구단은 개막 주 경기 뒤 보강`) : `다음: ${G.phaseOf(st) === 'spring' ? '여름 시즌 개막 주' : '비시즌'} · 방출은 언제나 가능`}</span>
      <span class="mk3-num" title="지금 가진 돈"><small>보유</small><b class="${me.budget < 0 ? 'red' : 'gold'}">${me.budget.toLocaleString()}G</b></span>
      <span class="mk3-num" title="주급 합계 + 시설 유지비 / 스폰서 고정 수입"><small>주간 지출</small><b>${cost.toLocaleString()}G</b><small>스폰서 +${inc}G</small></span>
      <span class="mk3-num" title="로스터 ${G.ROSTER_MIN}~${G.ROSTER_MAX}명"><small>로스터</small><b class="${n >= G.ROSTER_MAX ? 'red' : ''}">${n}/${G.ROSTER_MAX}</b></span></div>`;
    const tabs = `<div class="mk3-bar"><span class="rs2-v mk3-src"><button class="${src === 'fa' ? 'on' : ''}" data-act="mkSrc" data-id="fa">자유계약 <small>${fa.length}</small></button><button class="${src === 'club' ? 'on' : ''}" data-act="mkSrc" data-id="club">다른 구단 <small>${club.length}</small></button></span>
      <span class="dp-rf mk3-rf">${[['all', '전체'], ...Object.keys(G.ROLES).map(r => [r, roleLabel(r)])].map(([k, l]) => `<button class="${f === k ? 'on' : ''}" data-act="mkRole" data-id="${k}">${k !== 'all' ? roleIcon(k) : ''}${l}</button>`).join('')}</span>
      <span class="mk3-sort"><span class="dim">정렬</span>${[['ovr', '종합'], ['age', '나이'], ['fee', src === 'fa' ? '영입료' : '이적료']].map(([k, l]) => `<button class="${sortK === k ? 'on' : ''}" data-act="mkSort" data-id="${k}">${l}</button>`).join('')}</span></div>`;
    const row = p => { const o = G.overall(p), no = src === 'club' && G.transferBlock(st, me, p);
      return `<button class="mk3-r ${sel && p.id === sel.id ? 'on' : ''} ${no ? 'no' : ''}" data-act="mkSel" data-id="${p.id}" title="${esc(p.name)} 비교해 보기">
        <span class="mk3-av">${avatar(p)}</span><span class="mk3-nm"><b>${esc(p.name)}</b><i>${src === 'club' ? esc(G.team(st, p.teamId).name) : (p.traits || []).filter(k => G.TRAITS[k]).map(k => G.TRAITS[k].label).join(' · ')}</i></span>
        <span class="mk3-role">${roleIcon(p.role)}</span><span class="mk3-age">${p.age}세</span><span class="mk3-o">${ovr(o)}</span>
        <span class="mk3-hs">${G.topHeroes(p, 3).map(([id, v]) => `<span>${glyph(G.HERO_BY_ID[id], 24)}<i>${Math.round(v)}</i></span>`).join('')}</span>
        <span class="mk3-st"><i>피${Math.round(p.mech)}</i><i>팀${Math.round(p.team)}</i></span>
        <span class="mk3-fee">${no ? '<em>협상 불가</em>' : `<b>${fee(p).toLocaleString()}G</b><i>주급 ${G.salaryOf(p)}</i>`}</span></button>`; };
    const listHtml = list.length ? list.map(row).join('') : `<p class="dim mk3-empty">${src === 'fa' ? '남은 자유계약 선수가 없습니다.' : '조건에 맞는 선수가 없습니다.'}${f !== 'all' ? ' 역할 필터를 풀어 보세요.' : ''}</p>`;
    // 비교 칸
    const cmp = (() => { if (!sel) return '<div class="mk3-cmp"><p class="dim">선수를 고르면 우리 선수와 비교합니다.</p></div>';
      const mine = me.roster.map(id => st.players[id]), same = mine.filter(q => q.role === sel.role).sort((a, b) => G.overall(b) - G.overall(a));
      const pick = mine.find(q => q.id === app.mkVs);
      const vs = pick || same[0] || G.starters(st, me).slice().sort((a, b) => G.overall(a) - G.overall(b))[0];
      const vsNote = pick ? '직접 고름' : same[0] ? `우리 ${roleLabel(sel.role)} 중 최고` : `우리 ${roleLabel(sel.role)} 없음 · 가장 약한 주전`;
      const vsPick = `<div class="mk3-vsp"><span class="dim">비교</span><button class="${pick ? '' : 'on'}" data-act="mkVs" data-id="">자동</button>${mine.map(q => `<button class="${pick === q ? 'on' : ''}" data-act="mkVs" data-id="${q.id}" title="${esc(q.name)} · ${roleLabel(q.role)} · 종합 ${G.overall(q)}"><span>${esc(q.name)}</span></button>`).join('')}</div>`;
      const line = (l, a, b) => { const d = Math.round(a) - Math.round(b); return `<div class="mk3-ln"><span>${l}</span><span class="mk3-v">${sbar(a)}</span><span class="mk3-d ${d > 0 ? 'up' : d < 0 ? 'dn' : ''}">${d > 0 ? '▲' + d : d < 0 ? '▼' + (-d) : '='}</span><span class="mk3-v them">${vs ? sbar(b) : ''}</span></div>`; };
      const heroes = q => G.topHeroes(q, 3).map(([id, v]) => `<span title="${G.HERO_BY_ID[id].name} 숙련 ${Math.round(v)}">${glyph(G.HERO_BY_ID[id], 24)}<i>${Math.round(v)}</i></span>`).join('');
      const F = fee(sel), sal = G.salaryOf(sel), after = me.budget - F, cost2 = cost + sal, net0 = inc - cost, net1 = inc - cost2, sg = v => (v >= 0 ? '+' : '−') + Math.abs(v).toLocaleString();
      const full = n >= G.ROSTER_MAX, relFee = vs ? G.releaseFee(vs) : 0;
      const no = src === 'fa' ? G.signBlock(st, me, sel.id) : G.buyBlock(st, me, sel.id);
      const h = G.topHeroes(sel, 1)[0], H = h && G.HERO_BY_ID[h[0]];
      return `<div class="mk3-cmp"><div class="mk3-who">${(() => { const u = !G.LOOKS_OFF && G.playerPic && G.playerPic(sel, 'por'); return u ? `<span class="mk3-pic pp"><img src="${u}" width="96" height="96" alt=""></span>` : H ? `<span class="mk3-pic">${unitPic(H, 2)}</span>` : ''; })()}<div><a class="pname" data-act="player" data-id="${sel.id}">${esc(sel.name)}</a>
          <span class="dim">${roleLabel(sel.role)} · ${sel.age}세${src === 'club' ? ' · ' + esc(G.team(st, sel.teamId).name) : ''}</span>${(sel.traits || []).length ? `<div class="trs">${traitTags(sel)}</div>` : ''}</div></div>
        ${vsPick}<div class="mk3-vs"><span></span><span>${esc(sel.name)}</span><span></span><span>${vs ? esc(vs.name) : '-'}<small>${vsNote}</small></span></div>
        ${line('종합', G.overall(sel), vs ? G.overall(vs) : 0)}${line('피지컬', sel.mech, vs ? vs.mech : 0)}${line('팀워크', sel.team, vs ? vs.team : 0)}
        <div class="mk3-ln"><span>잠재력</span><span class="mk3-v dim">영입 후 공개</span><span></span><span class="mk3-v them">${vs ? Math.max(vs.potential, G.overall(vs)) : ''}</span></div>
        <div class="mk3-hr"><span class="mk3-hs">${heroes(sel)}</span><span class="mk3-hs">${vs ? heroes(vs) : ''}</span></div>
        <div class="mk3-cost"><div><small>${src === 'fa' ? '영입료' : '이적료'}</small><b>${F.toLocaleString()}G</b></div><div><small>계약 시 주급</small><b>${sal}G</b>${src === 'fa' && G.faDiscount(sel) < 1 ? `<i>몸값 −${Math.round((1 - G.faDiscount(sel)) * 100)}%</i>` : ''}</div>
          <div><small>영입 후 보유</small><b class="${after < 0 ? 'red' : ''}">${after.toLocaleString()}G</b></div><div title="스폰서 고정 수입 − (주급 + 시설 유지비), 경기 수당 제외"><small>주간 수지</small><b><span class="${net0 < 0 ? 'red' : ''}">${sg(net0)}</span> → <span class="${net1 < 0 ? 'red' : ''}">${sg(net1)}G</span></b></div></div>
        ${no ? `<p class="mk3-no">${esc(no)}${no.startsWith('로스터는 최대') ? ` <button data-tab="roster">선수단에서 방출</button>` : ''}</p>${full && vs && no.startsWith('로스터는 최대') ? `<p class="dim mk3-rel">${esc(vs.name)} 방출 시 위약금 ${relFee.toLocaleString()}G · ${n - 1}명(최소 ${G.ROSTER_MIN}명) · 영입까지 하면 보유 ${(me.budget - relFee - F).toLocaleString()}G${me.budget - relFee - F < 0 ? ' <b class="red">부족</b>' : ''}</p>` : ''}` : `<button class="mk3-go" data-act="${src === 'fa' ? 'sign' : 'buy'}" data-id="${sel.id}">${src === 'fa' ? '영입' : '이적 제안'} ${F.toLocaleString()}G</button>`}
        <p class="dim mk3-rule">${src === 'fa' ? `영입료 = 주급 ×4 · 계약 ${st.seasonOver ? 3 : 2}시즌` : '이적료는 판매 구단이 받습니다 · 남은 계약·나이·주전 여부로 정해짐 · 계약 2시즌'}</p></div>`; })();
    return `<div class="mk3">${top}${tabs}<div class="mk3-body"><div class="mk3-list">${listHtml}</div>${cmp}</div></div>`;
  }
  function tabMarket() {
    if (G.OPS_V2) return marketV3();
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
      <details class="help"><summary>규칙</summary><p>이적료는 판매 구단이 받습니다. 계약이 많이 남았거나 21세 이하면 비싸고, 주전은 더 비쌉니다. 간판 선수, 원클럽맨 특성 선수, 선수가 최소 인원(3명)뿐인 팀의 선수는 팔지 않습니다. 영입하면 계약 2시즌.</p></details>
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
    return `<div class="sys-ov pl-ov ps" data-act="closeOv"><div class="panel pcard" data-stop="1">
      <button class="pc-x" data-act="closeOv" title="닫기 (Esc)">✕</button>
      <div class="pc-head" style="--rc:${G.ROLE_COLOR[p.role] || '#888'}"><div class="pc-stage">${playerBody(p, 2) || (top ? unitPic(top, 3) : '')}</div>
        <div class="pc-id">${mine && app.renaming === p.id ? `<div class="pc-ren"><input id="renameIn" maxlength="12" value="${esc(p.name)}" aria-label="새 이름" data-renamein="${p.id}"><button class="primary" data-act="renameGo" data-id="${p.id}">저장</button><button data-act="renameNo">취소</button></div>` : `<h2>${esc(p.name)} ${ovr(G.overall(p))}${mine ? ` <button class="pc-renb" data-act="renameOpen" data-id="${p.id}" title="이름 바꾸기(기록·계약·다시보기는 그대로)">이름 바꾸기</button>` : ''}</h2>`}
          <p>${roleBadge(p.role)} <span class="dim">${p.age}세 · ${tm ? `${crest(tm, 16, true)}${esc(tm.name)}` : p.retired ? '은퇴' : '자유계약'}</span></p>
          <p class="dim">주급 <b class="gold">${p.salary}G</b>${p.teamId ? ` · 계약 ${(p.contract ?? 2) <= 1 ? '<span class="red">올해까지</span>' : `${p.contract}시즌 남음`}` : ''}</p>
          <div>${traitTags(p) || '<span class="dim">특성 없음</span>'}</div></div></div>
      <div class="pc-grid"><div>
        <h3>능력치</h3><table class="pc-stats">
          <tr><td>피지컬</td><td>${sbar(p.mech)}</td></tr><tr><td>팀워크</td><td>${sbar(p.team)}</td></tr>
          <tr><td>잠재력</td><td>${mine ? sbar(Math.max(p.potential, G.overall(p))) : '<span class="dim">? 영입 후 공개</span>'}</td></tr><tr><td>컨디션</td><td>${sbar(p.condition)}</td></tr></table>
        ${mine ? (() => { G.growOf(p); return `<p class="dim pc-xp">누적 경험치(100 = +1) 피지컬 <b>${Math.floor(p.xp.mech)}</b> · 팀워크 <b>${Math.floor(p.xp.team)}</b></p>`; })() : ''}
        ${(p.traits || []).length ? `<h3>특성</h3>${p.traits.map(k => G.TRAITS[k] ? `<p><b class="${G.TRAITS[k].bad ? 'red' : 'gold'}">${G.TRAITS[k].bad ? '▼ 단점 ' : G.TRAITS[k].rare ? '◆ 희귀 ' : ''}${G.TRAITS[k].label}</b> <span class="dim">${G.TRAITS[k].desc}</span></p>` : '').join('')}` : ''}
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
  // 리그 v3(GPT 13·20차 ⑦): 왼쪽 순위 기록지(플레이오프 진출선·연간 승강 구역), 오른쪽 탭(우리 일정·전체 일정·개인 순위·기록). 페이지 스크롤 없음
  function leagueV3() {
    const st = app.st, me = human(), d = viewDiv(st), myD = G.myDiv(st), ph = G.phaseOf(st), reg = st.regLen || 10;
    const rows = G.standings(st, d), started = rows.some(x => x.w + x.l > 0), mi = rows.indexOf(me);
    const scoreOf = (r, id) => { const k = r.a === id ? 0 : 1, v = r.series || r.score; return `${r.series ? '세트 ' : ''}${v[k]}:${v[1 - k]}`; };
    const form = t => st.results.filter(r => r.season === st.season && (r.phase || 'spring') === ph && (r.a === t.id || r.b === t.id) && G.isSerEnd(r)).slice(-5).map(r => { const w = r.winner === t.id; return `<i class="${w ? 'w' : 'l'}" title="${weekLabel(st, r.week)} ${w ? '승' : '패'} · ${esc(G.team(st, r.a === t.id ? r.b : r.a).name)} 상대 ${scoreOf(r, t.id)}">${w ? '승' : '패'}</i>`; }).join('');
    const left = (t) => st.schedule.slice(Math.min(st.week, reg), reg).filter(w => w.some(m => m.includes(t.id))).length;
    // 긴장감 한 줄: 플레이오프 진출선(4위)까지
    const line = (() => { if (d !== myD || mi < 0) return `<span class="dim">${G.DIV_NAMES[d]} 보기 · 우리 구단은 ${G.DIV_NAMES[myD]}</span>`;
      if (!started) return `<b>개막 전</b> · 정규 ${reg}주 중 4위 안에 들면 플레이오프 · 남은 경기 ${left(me)}`;
      const n = left(me), c4 = rows[3], c5 = rows[4];
      if (st.splitOver || ph === 'qual' || ph === 'worlds') return `<b>${phaseLabel(st)} 정규 ${mi + 1}위</b>로 마감`;
      return mi <= 3 ? `<b>${mi + 1}위</b> · 플레이오프 진출선 안 · 5위와 ${me.w - c5.w}승 차 · 남은 경기 ${n}` : `<b>${mi + 1}위</b> · 플레이오프 진출선(4위)까지 <b class="red">${c4.w - me.w}승</b> · 남은 경기 ${n}`; })();
    const fate = t => { if (!started || st.splitOver || d !== G.divOf(t)) return '';
      const mx = x => x.w + left(x), others = rows.filter(x => x !== t);
      if (others.filter(x => mx(x) >= t.w).length < 4) return '<em class="lg3-st ok">진출 확정</em>';
      if (others.filter(x => x.w > mx(t)).length >= 4) return '<em class="lg3-st out">탈락</em>';
      return ''; };
    const table = `<table class="lg3-t"><tr><th>#</th><th>구단</th><th>승</th><th>패</th><th>처치 득실</th>${st.bo3 ? '<th title="세트 승:패 (같은 승패면 세트 득실로 순위)">세트</th>' : '<th>포탑</th>'}<th title="정규 시즌 남은 경기">남은</th><th>최근 5경기</th></tr>${rows.map((t, i) => `<tr class="${t === me ? 'me' : ''} ${i === 3 ? 'cut' : ''} ${i < 4 ? 'po' : ''}"><td>${started ? `<span class="lg3-rk">${i + 1}</span>` : '<span class="dim">–</span>'}</td>
      <td class="lg3-nm">${crest(t, 20, true)}<span style="color:${tcol(t.color)}">${esc(t.name)}</span>${managerOf(t) ? ` <span class="dim" style="font-size:10px">${esc(managerOf(t))}</span>` : ''}${fate(t)}</td><td>${t.w}</td><td>${t.l}</td><td>${t.kd > 0 ? '+' : ''}${t.kd}</td><td>${st.bo3 ? `${t.sw || 0}:${t.sl || 0}` : t.towers}</td><td class="dim">${st.splitOver ? '-' : left(t)}</td><td class="lg3-f">${form(t) || '<span class="dim">-</span>'}</td></tr>`).join('')}</table>`;
    // 이번 주 맞대결: 두 팀의 지금 순위로 판세를 보여 준다
    const wkM = (st.schedule[st.week] || []).filter(([a]) => G.divOf(G.team(st, a)) === d);
    const rk = t => rows.indexOf(t) + 1;
    const wkBox = !st.splitOver && wkM.length ? `<div class="lg3-wkb"><h3>${weekLabel(st)} 맞대결</h3>${wkM.map(([a, b]) => { const ta = G.team(st, a), tb = G.team(st, b), hot = started && rk(ta) <= 5 && rk(tb) <= 5 && Math.abs(rk(ta) - rk(tb)) <= 2 && (rk(ta) <= 4) !== (rk(tb) <= 4);
      return `<div class="lg3-vs ${a === me.id || b === me.id ? 'me' : ''}"><span class="r">${started ? rk(ta) + '위' : ''}</span><span class="lg3-tn">${crest(ta, 16, true)}<span style="color:${tcol(ta.color)}">${esc(ta.name)}</span></span><span class="dim">vs</span><span class="lg3-tn">${crest(tb, 16, true)}<span style="color:${tcol(tb.color)}">${esc(tb.name)}</span></span><span class="r">${started ? rk(tb) + '위' : ''}</span>${hot ? '<em>진출선 다툼</em>' : ''}</div>`; }).join('')}</div>` : '';
    // 연간 포인트와 승강 구역
    const pts = st.points || {}, ar = G.annualRank(st, d).map(id => G.team(st, id)), P = st.promo;
    const tallied = Object.values(pts).some(v => v) || !!P;
    const zones = `<div class="lg3-z ${tallied ? '' : 'pre'}"><h3>${d === 1 ? '한 해 포인트 · 천하제일전과 잔류' : '한 해 포인트 · 승격 경쟁'}${tallied ? '' : ' <span class="lg3-pre">집계 전</span>'}</h3><div class="lg3-zr">${ar.map((t, i) => { const z = tallied ? zoneOf(d, i) : null, pr = P ? promoOf(st, t) : '';
      return `<span class="lg3-zc ${t === me ? 'me' : ''} ${z ? 'z-' + z[0] : ''}" title="${esc(t.name)} ${pts[t.id] || 0}점${z ? ' · ' + z[1] + ' 구역' : ''}"><i>${tallied ? i + 1 : '–'}</i>${crest(t, 16, true)}<b>${pts[t.id] || 0}</b><small>${pr && pr !== '잔류' ? pr : z ? z[1] : ''}</small></span>`; }).join('')}</div>
      <p class="dim lg3-note">${Object.values(pts).some(v => v) ? '' : '아직 0점 · 봄 플레이오프가 끝나면 매겨집니다. '}봄 우승 60·40·30·20 / 여름 100·70·50·30점. ${d > 1 ? `1위 승격 · 2위 승강전` : '1·2번 시드 천하제일전'}${d < G.DIVS ? ' · 5위 승강전 · 6위 강등' : ''}</p></div>`;
    // 오른쪽 탭
    const tab = app.lgTab || 'mine';
    const nm = t => `<span class="lg3-tn">${crest(t, 16, true)}<span style="color:${tcol(t.color)}">${esc(t.name)}</span></span>`;
    const mineRows = st.schedule.map((wk, wi) => { const m = wk.find(x => x.includes(me.id)); if (!m) return ''; const o = G.team(st, m[0] === me.id ? m[1] : m[0]), r = st.results.filter(r => r.season === st.season && (r.phase || 'spring') === ph && r.week === wi && (r.a === me.id || r.b === me.id) && G.isSerEnd(r)).pop(), ri = r ? st.results.indexOf(r) : -1;
      const orank = G.standings(st, G.divOf(o)).indexOf(o) + 1;
      return `<div class="lg3-m ${wi === st.week ? 'now' : ''} ${r ? (r.winner === me.id ? 'w' : 'l') : ''}"><span class="lg3-wk ${G.isPlayoffWeek(st, wi) ? 'gold' : ''}">${weekLabel(st, wi)}</span>${nm(o)}<span class="dim">${started ? orank + '위' : ''}</span>
        ${r ? `<span class="lg3-res"><i class="wl">${r.winner === me.id ? '승' : '패'}</i> <span class="dim">${r.series ? `세트 ${r.series[r.a === me.id ? 0 : 1]}:${r.series[r.a === me.id ? 1 : 0]}` : `${r.score[r.a === me.id ? 0 : 1]}:${r.score[r.a === me.id ? 1 : 0]}`}</span></span>${r.specA && !r.mini ? `<button data-act="replay" data-i="${ri}">다시보기</button>` : ''}` : wi === st.week ? '<span class="lg3-res gold">이번 주</span>' : ''}</div>`; }).join('');
    const nextOpp = (() => { for (let wi = st.week; wi < st.schedule.length; wi++) { const m = (st.schedule[wi] || []).find(x => x.includes(me.id)); if (m) return { o: G.team(st, m[0] === me.id ? m[1] : m[0]), wi }; } return null; })();
    const scout = nextOpp ? (() => { const o = nextOpp.o, h2h = st.results.filter(r => G.isPair(r, me.id, o.id) && G.isSerEnd(r)), hw = h2h.filter(r => r.winner === me.id).length;
      const last = h2h[h2h.length - 1], of = form(o);
      return `<div class="lg3-next"><h3>다음 상대 · ${weekLabel(st, nextOpp.wi)}</h3><div class="lg3-nx">${crest(o, 32)}<div><b style="color:${tcol(o.color)}">${esc(o.name)}</b><span class="dim">${started ? (G.standings(st, G.divOf(o)).indexOf(o) + 1) + '위 · ' : ''}${o.w}승 ${o.l}패</span></div>
        <dl><dt>맞대결</dt><dd>${h2h.length ? `${hw}승 ${h2h.length - hw}패${last ? ` <span class="dim">(최근 ${last.season}시즌 ${last.winner === me.id ? '승' : '패'} ${scoreOf(last, me.id)})</span>` : ''}` : '<span class="dim">처음 만남</span>'}</dd><dt>최근</dt><dd class="lg3-f">${of || '<span class="dim">경기 없음</span>'}</dd></dl></div></div>`; })() : '';
    const vd = d, inV = ([a]) => !G.isSplit(st) || G.divOf(G.team(st, a)) === vd;
    const allRows = st.schedule.map((wk, wi) => `<div class="lg3-aw ${wi === st.week ? 'now' : ''}"><span class="lg3-wk ${G.isPlayoffWeek(st, wi) ? 'gold' : ''}">${weekLabel(st, wi)}</span><div>${wk.filter(inV).map(([a, b]) => { const r = st.results.filter(r => r.season === st.season && (r.phase || 'spring') === ph && r.week === wi && G.isPair(r, a, b) && G.isSerEnd(r)).pop(), ta = G.team(st, a), tb = G.team(st, b);
      return `<span class="lg3-pair ${a === me.id || b === me.id ? 'me' : ''}">${r && r.winner === a ? `<b>${nm(ta)}</b>` : nm(ta)} <span class="dim">${r ? G.serScore(r, a).join(':') : 'vs'}</span> ${r && r.winner === b ? `<b>${nm(tb)}</b>` : nm(tb)}</span>`; }).join('')}</div></div>`).join('');
    const maxG = Math.max(0, ...Object.values(st.players).map(p => p.season.games)), minG = Math.max(1, Math.ceil(maxG / 3));
    const ps = Object.values(st.players).filter(p => p.teamId && !p.foreign && p.season.games >= minG && (!G.isSplit(st) || G.divOf(G.team(st, p.teamId)) === d)).sort((a, b) => (b.season.k + b.season.a) / Math.max(1, b.season.d) - (a.season.k + a.season.a) / Math.max(1, a.season.d)).slice(0, 10);
    const kda = ps.length ? `<table class="lg3-k"><tr><th>#</th><th>선수</th><th>구단</th><th>K/D/A</th><th>KDA</th><th>MVP</th></tr>${ps.map((p, i) => `<tr class="${p.teamId === me.id ? 'me' : ''}"><td>${i + 1}</td><td><a class="pname" data-act="player" data-id="${p.id}">${esc(p.name)}</a></td><td class="dim">${esc(G.team(st, p.teamId).name)}</td><td>${p.season.k}/${p.season.d}/${p.season.a}</td><td><b>${((p.season.k + p.season.a) / Math.max(1, p.season.d)).toFixed(2)}</b></td><td>${p.season.mvp}</td></tr>`).join('')}</table><p class="dim lg3-note">${G.DIV_NAMES[d]} · ${minG}경기 이상 뛴 선수</p>` : '<p class="dim lg3-empty">첫 경기가 끝나면 집계됩니다.</p>';
    const rec = (honorsPanel() + recordsPanel()) || '<p class="dim lg3-empty">아직 역대 우승·시상 기록이 없습니다. 첫 시즌이 끝나면 쌓입니다.</p>';
    const TABS = [['mine', '우리 일정'], ['all', '전체 일정'], ['kda', '개인 순위'], ['rec', '기록실']];
    const body = { mine: `<div class="lg3-ml">${mineRows}</div>${scout}`, all: allRows, kda, rec }[tab] || mineRows;
    return `<div class="lg3"><div class="lg3-l">${divTabs(st, d)}<div class="lg3-sheet"><div class="lg3-h"><h2>${G.DIV_NAMES[d]} ${ph === 'qual' ? '여름 시즌 최종' : phaseLabel(st)} 순위</h2><span class="lg3-line">${line}</span></div>${table}
      <p class="dim lg3-note">4위까지 플레이오프(3판 2선승) · ${st.bo3 ? '같은 승수면 세트 득실, 상대 전적, 처치 득실 순' : '같은 승수면 처치 득실, 포탑 순'}</p>${wkBox}${zones}</div></div>
      <div class="lg3-r"><div class="rs2-v lg3-tabs">${TABS.map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" data-act="lgTab" data-id="${k}">${l}</button>`).join('')}</div><div class="lg3-body lg3-${tab}">${body}</div></div></div>`;
  }
  function tabLeague() {
    if (G.OPS_V2 && G.phaseOf(app.st) !== 'worlds') return leagueV3();
    const st = app.st;
    const vd = viewDiv(st), inV = ([a]) => !G.isSplit(st) || G.divOf(G.team(st, a)) === vd;
    const sched = st.schedule.map((wk, wi) => `<tr><td class="${G.isPlayoffWeek(st, wi) ? 'gold' : 'dim'}">${weekLabel(st, wi)}</td>${wk.filter(inV).map(([a, b]) => {
      const r = st.results.filter(r => r.season === st.season && (r.phase || 'spring') === G.phaseOf(st) && r.week === wi && G.isPair(r, a, b) && G.isSerEnd(r)).pop();
      const ta = G.team(st, a), tb = G.team(st, b);
      const nm = (t) => `${crest(t, 16, true)}<span style="color:${tcol(t.color)}">${esc(t.name)}</span>`;
      return `<td>${r ? (r.winner === a ? `<b>${nm(ta)}</b>` : nm(ta)) + ` <span class="dim">${r.series ? `세트 ${G.serScore(r, a).join(':')}` : `${r.score[0]}:${r.score[1]}`}</span> ` + (r.winner === b ? `<b>${nm(tb)}</b>` : nm(tb)) : nm(ta) + ' <span class="dim">vs</span> ' + nm(tb)}</td>`;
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
  // 영웅 도감: 왼쪽 초상 목록(역할별), 오른쪽 고른 영웅 한 장
  function tabHeroes() {
    const R = G.ROLES, st = app.st, hs = G.heroStats(st, st.season), patch = st.patch || {};
    const sel = G.HERO_BY_ID[app.heroSel] || G.HEROES[0], o = hs[sel.id], wr = o.picks ? Math.round(o.wins / o.picks * 100) : null, pm = patch[sel.id];
    const list = Object.keys(R).map(r => `<div class="cx-role"><span class="cx-rl">${roleBadge(r)}</span><div class="cx-row">${G.HEROES.filter(h => h.role === r).map(h => `<button class="cx-h ${h === sel ? 'on' : ''}" data-act="heroSel" data-id="${h.id}" title="${h.name}">${glyph(h, 40)}<span>${h.name}</span></button>`).join('')}</div></div>`).join('');
    const rank = G.HEROES.slice().sort((a, b) => (hs[b.id].picks + hs[b.id].bans) - (hs[a.id].picks + hs[a.id].bans)).map(h => h.id).indexOf(sel.id) + 1;
    // 도감 v3(GPT 20차): 큰 원화 칸 + 전투 도트 미리보기. 원화가 없는 영웅은 기존 초상으로 대체
    const art = G.HERO_ART && G.HERO_ART.has(sel.id);
    // 원화가 없는 영웅은 큰 빈칸을 만들지 않고 초상+확대 전투 도트 중심(GPT 22차)
    const top = G.OPS_V2 ? `<div class="cx3-top ${art ? 'has-art' : 'no-art'}">${art ? `<figure class="cx3-art"><img src="img/art/${sel.id}.png" alt="${sel.name} 원화"></figure>` : `<figure class="cx3-por"><img class="px" src="${G.porSrc(sel.id, true)}" alt="${sel.name} 초상"></figure>`}
        <figure class="cx3-dot"><div class="cx3-floor">${unitPic(sel, 3)}</div><div class="cx3-small">${unitPic(sel, 1)}${unitPic(sel, 1, true)}</div></figure>
        <div class="cx3-name"><span class="dim">${sel.title || ''}</span><h2>${sel.name}</h2>${roleBadge(sel.role)}${statLine(sel)}</div></div>` : '';
    return `<div class="codex${G.OPS_V2 ? ' cx3' : ''}"><div class="panel cx-list"><h2>영웅 도감</h2>${list}</div>
      <div class="panel cx-page" style="--rc:${G.ROLE_COLOR[sel.role]}">${G.OPS_V2 ? top : `<div class="cx-top"><div class="cx-stage">${unitPic(sel, 4)}</div>
        <div><span class="dim">${sel.title || ''}</span><h2>${sel.name}</h2>${roleBadge(sel.role)}</div></div>`}
        ${(a => G.OPS_V2 && a ? `<div class="cx3-ab"><section class="ab-p"><h4>패시브</h4><b>${esc(a.pn)}</b><p>${esc(a.pd)}</p></section><section class="ab-s"><h4>스킬</h4><p>${skillText(sel)}</p></section><section class="ab-u"><h4>궁극기</h4><b>${esc(a.un)}</b><p>${esc(a.ud)}</p><p class="dim ab-n">게이지가 차면 선수가 판단해 자동으로 씁니다.</p></section></div>` : a ? `<h3>패시브 · ${esc(a.pn)}</h3><p>${esc(a.pd)}</p><h3>스킬</h3><p>${skillText(sel)}</p><h3>궁극기 · ${esc(a.un)}</h3><p>${esc(a.ud)}</p><p class="dim" style="font-size:12px">궁극기는 게이지가 차면 선수가 판단해 자동으로 씁니다.</p>` : `<h3>스킬</h3><p>${skillText(sel)}</p>`)(abilOf(sel))}
        ${G.OPS_V2 ? '' : `<h3>능력치</h3>${statLine(sel)}`}
        <h3>시즌 ${st.season}</h3><table class="cx-st"><tr><td>픽</td><td><b>${o.picks}</b></td><td>밴</td><td><b>${o.bans}</b></td><td>승률</td><td><b>${wr === null ? '-' : wr + '%'}</b></td></tr>
        <tr><td>관심도</td><td colspan="3">30명 중 ${o.picks + o.bans ? rank + '위' : '-'}</td><td>패치</td><td>${pm ? `<b class="${pm > 1 ? 'green' : 'red'}">×${pm}</b>` : '없음'}</td></tr></table>
        <details class="help"><summary>밸런스 패치</summary><p class="dim">봄·여름 정규 시즌 5주차와 비시즌에 있습니다. 표본이 충분한 영웅 중 승률이 높으면 약하게, 낮으면 강하게 바뀝니다.</p></details></div></div>`;
  }


  // 다음 세트 버튼: 앞 세트에서 우리가 졌으면 진영을 고른다(블루 = 선밴·선픽, 레드 = 마지막 픽). 이겼으면 상대(AI)가 블루
  function nextSetBtns(S, cls) {
    const lbl = `${S.set}세트 ${S.auto ? '진행' : '밴픽'}`;
    if (!S.used || S.loser !== S.me) return `<button class="${cls}" data-act="nextSet">${lbl}${S.used ? ' <small>(상대가 블루 선택)</small>' : ''}</button>`;
    return `<span class="ns-side"><small>진영 선택</small><button class="${cls}" data-act="nextSet" data-side="0" title="밴과 픽을 먼저 합니다">블루로 ${lbl}</button><button class="${cls.replace(' hot', '').replace('primary ', '')}" data-act="nextSet" data-side="1" title="마지막 픽을 가져갑니다">레드로</button></span>`;
  }
  // ---------- 밴픽 ----------
  // 플레이오프 3판 2선승: 세트 사이에 상태를 들고 있는다
  // BO3 개편(st.bo3): 정규 리그도 시리즈. wins·blue·me 는 일정 순서(mm.a=0, mm.b=1) 기준, blue = 이번 세트 블루(선픽) 팀의 일정 번호, used = 하드 피어리스로 막힌 영웅
  function seriesFor(mm, auto) {
    if (!app.st.bo3 && !G.isPlayoffWeek(app.st)) { app.st.series = null; return null; }
    const key = `${app.st.season}-${app.st.week}-${mm.a.id}-${mm.b.id}`;
    if (!app.st.series || app.st.series.key !== key) app.st.series = app.st.bo3 ? { key, wins: [0, 0], set: 1, auto, me: mm.side, blue: 0, used: [], best: G.seriesBest(app.st), ids: [mm.a.id, mm.b.id] } : { key, wins: [0, 0], set: 1, auto };
    app.st.series.auto = auto;
    return app.st.series;
  }
  const setSalt = () => app.st.series && app.st.series.set > 1 ? 's' + app.st.series.set : '';
  // 이번 세트의 [블루, 레드] 팀과 우리 쪽 진영(0 블루 / 1 레드), 밴픽 순서·피어리스 잠금
  const setSides = mm => { const S = app.st.series, flip = !!(S && S.blue === 1), a = flip ? mm.b : mm.a, b = flip ? mm.a : mm.b; return { a, b, side: a === human() ? 0 : 1 }; };
  const setDraftOpt = () => { const S = app.st.series; return S && S.used ? G.seriesDraftOpt(S.best, S.set, S.used) : {}; };
  const serMe = (S, D) => S.me ?? D.side; // 화면 표시용: 우리 세트 승 = S.wins[serMe]
  // 경기를 시작한 뒤 새로고침해도 결과를 무를 수 없게, 시작한 경기의 명단·시드를 저장해 둔다
  const lockKey = mm => `${app.st.season}-${app.st.week}-${mm.a.id}-${mm.b.id}-${app.st.series ? app.st.series.set : 1}`;
  function resumeLocked(mm) {
    const L = app.st.lockedMatch; if (!L || L.key !== lockKey(mm)) return false;
    const me = human(), opp = mm.side === 0 ? mm.b : mm.a, ss = setSides(mm);
    app.draft = { d: G.newDraft(setDraftOpt()), side: ss.side, a: ss.a, b: ss.b, me, opp, rng: G.makeRng(1) };
    startMatch({ a: L.sa, b: L.sb }, L.seed, L.tac || []); app.flash = ''; if (app.match) { app.match.resumed = true; render(); } return true;
  }
  function startDraft() {
    const mm = myMatch(); if (!mm) return;
    seriesFor(mm, false);
    if (resumeLocked(mm)) return;
    const me = human(), opp = mm.side === 0 ? mm.b : mm.a, ss = setSides(mm);
    app.draft = { d: G.newDraft(setDraftOpt()), side: ss.side, a: ss.a, b: ss.b, me, opp, rng: G.weekRng(app.st, 'draft' + mm.a.id + mm.b.id + setSalt() + 't' + (app.st.draftTry = (app.st.draftTry || 0) + 1)), done: false }; save(); // 다시 들어오면 AI 밴픽도 달라짐(나갔다 들어와 정찰 방지)
    app.draft.t0 = Date.now(); // 밴픽 실제 시간 측정(P1): 시작~출전 명단까지 초, 최근 40개만 저장
    app.screen = 'draft'; render(); aiDraftTick();
  }
  function aiDraftTick() {
    const D = app.draft; if (!D || app.screen !== 'draft') return;
    const step = G.stepOf(D.d);
    if (!step) { setTimeout(toAssign, 600); return; }
    const [kind, side] = step;
    if (side === D.side) return; // 사람 차례
    setTimeout(() => {
      const my = G.starters(app.st, D.opp), their = G.starters(app.st, D.me);
      if (D.intel === undefined) D.intel = G.aiIntel(app.st, D.opp, D.me.id); // 리그 자동 경기와 같은 판단력(난이도·부)
      const id = G.aiDraftAction(D.d, side, my, their, D.rng, null, D.intel);
      const arr = D.d[kind === 'ban' ? 'bans' : 'picks'][side]; arr.push(id); D.d.step++;
      D.lastLock = kind === 'pick' ? side + ':' + (arr.length - 1) : null; D.lastBan = kind === 'ban' ? side + ':' + (arr.length - 1) : null;
      render(); aiDraftTick();
    }, 550);
  }
  function humanDraft(heroId) {
    const D = app.draft, step = G.stepOf(D.d);
    if (!step || step[1] !== D.side || G.draftTaken(D.d).has(heroId)) return;
    if (G.OPS_V2 && D.sel !== heroId) { D.sel = heroId; return render(); } // GPT 18차: 잘못 누름 방지 — 처음 누르면 고르기만, 같은 영웅을 한 번 더(또는 확정 버튼) 누르면 확정
    D.sel = null;
    const arr = D.d[step[0] === 'ban' ? 'bans' : 'picks'][D.side]; arr.push(heroId); D.d.step++;
    D.lastLock = step[0] === 'pick' ? D.side + ':' + (arr.length - 1) : null; D.lastBan = step[0] === 'ban' ? D.side + ':' + (arr.length - 1) : null;
    render(); aiDraftTick();
  }
  function tooltipHtml() {
    const hv = app.hover && G.HERO_BY_ID[app.hover];
    if (!hv) return '<span class="tt-empty">영웅에 마우스를 올리면 스킬과 맡을 선수가 보입니다.</span>';
    const myStarters = G.starters(app.st, app.draft.me);
    const D = app.draft, mine = D.d.picks[D.side], oppSt = G.starters(app.st, D.opp);
    let who = '', whoId = null, whoM = 0;
    const banPhase = G.stepOf(D.d) && G.stepOf(D.d)[0] === 'ban';
    if (!banPhase && !mine.includes(hv.id) && mine.length < G.TEAM_SIZE) { const picks = [...mine, hv.id], as = G.bestAssign(myStarters, picks), p = app.st.players[as[picks.length - 1]], m = p ? Math.round(G.mastery(p, hv.id)) : 0; whoId = p && p.id; whoM = m;
      who = p ? `<div class="tt-who">맡을 선수 <b>${esc(p.name)}</b> <span class="dim">${roleLabel(p.role)}</span> 숙련 <b>${m}</b>${mstar(m)}</div>` : ''; }
    const oppMain = oppSt.filter(p => G.mastery(p, hv.id) >= 60).map(p => `${esc(p.name)} <b>${Math.round(G.mastery(p, hv.id))}</b>`);
    return `<div class="tt-in">${unitPic(hv, 2)}<div><b style="font-size:15px">${hv.name}</b> <span class="dim">${hv.title || ''}</span> ${roleBadge(hv.role)}${(a => a ? `<div class="tt-ab"><p><b>패시브</b> ${esc(a.pn)}: ${esc(a.pd)}</p><p><b>스킬</b> ${skillText(hv)}</p><p><b>궁극기</b> ${esc(a.un)}: ${esc(a.ud)}</p></div>` : `<div style="margin:4px 0">${skillText(hv)}</div>`)(abilOf(hv))}${statLine(hv)}${G.OPS_V2 ? '' : who}
      ${G.OPS_V2 ? `<div class="tt-who tt-ours"><span class="dim">우리 주전 숙련</span>${(() => { const cur = mine.length ? G.bestAssign(myStarters, mine) : [], best = Math.max(...myStarters.map(p => G.mastery(p, hv.id)));
        return myStarters.map(p => { const m = Math.round(G.mastery(p, hv.id)), me = who && p.id === whoId, k = cur.indexOf(p.id), busy = k >= 0 && !me ? G.HERO_BY_ID[mine[k]] : null, top = G.mastery(p, hv.id) === best && best > 25;
          return `<span class="${me ? 'as' : ''} ${busy ? 'busy' : ''} ${top ? 'top' : ''}" title="${me ? '지금 고르면 이 선수가 맡습니다' : busy ? `이미 ${busy.name}을(를) 맡음` : top ? '이 영웅 숙련이 가장 높은 선수' : ''}">${esc(p.name)} <b>${m}</b>${mstar(m)}${me ? ' 맡음' : busy ? ` <i>${busy.name} 맡음</i>` : ''}</span>`; }).join(''); })()}${oppMain.length ? `<span class="tt-opp"><span class="red">상대 주력</span> ${oppMain.join(', ')}</span>` : ''}</div>` : ''}
      ${oppMain.length && !G.OPS_V2 ? `<div class="tt-who"><span class="red">상대 주력</span> ${oppMain.join(', ')}</div>` : ''}</div></div>`;
  }
  // 경기장 위쪽 나무 선반(밴픽·배정·경기 공통)
  const arenaTop = (left, mid, right = '') => `<header class="ar-top">${left}<div class="ar-mid">${mid}</div>${right}</header>`;
  function renderDraft() {
    const D = app.draft, d = D.d, step = G.stepOf(d);
    const taken = G.draftTaken(d);
    const myStarters = G.starters(app.st, D.me);
    const teams = [D.a, D.b];
    const mcls = m => m < 40 ? 'lo' : m >= 65 ? 'hi' : '';
    // 팀 기록지: 밴 2칸 + 선수 3명(맡은 영웅 또는 주력 영웅)
    const sideSheet = (s) => {
      const t = teams[s], picks = d.picks[s], bans = d.bans[s];
      const st5 = G.starters(app.st, t), asg = picks.length ? G.bestAssign(st5, picks) : [];
      const now = step && step[1] === s ? step[0] : '';
      const rows = st5.map(p => {
        const k = asg.indexOf(p.id), h = k >= 0 && G.HERO_BY_ID[picks[k]], lock = h && D.lastLock === s + ':' + k;
        const body = h ? `<div class="ds-hero"><b>${h.name}</b> ${mstar(G.mastery(p, h.id))}</div>`
          : `<div class="ds-top">${G.topHeroes(p, 3).map(([id, v]) => { const x = G.HERO_BY_ID[id]; return `<span class="${taken.has(id) ? 'gone' : ''}" title="${x.name} 숙련 ${Math.round(v)}">${glyph(x, 32)}${mstar(v)}</span>`; }).join('')}</div>`;
        const slot = G.OPS_V2 ? `<div class="ds-slot27 ${s ? 'r' : 'b'}">${h ? `<img class="pt" src="${G.porSrc(h.id)}" alt="${h.name}">` : ''}</div>` : `<div class="ds-slot">${h ? unitPic(h, 2, s === 1) : ''}</div>`;
        return `<div class="ds-p ${h ? 'got' : ''} ${lock ? 'locked' : ''}${G.OPS_V2 ? ' s27' : ''}">${slot}<div class="ds-info"><div class="ds-n"><b>${esc(p.name)}</b> ${roleIcon(p.role)}</div>${body}</div></div>`;
      }).join('');
      return `<section class="dsheet ${s ? 'ink-r' : 'ink-b'} ${now ? 'turn-now' : ''}">
        <div class="ds-h">${crest(t, 32)}<b>${esc(t.name)}</b>${t === D.me ? '<span class="ds-us">우리</span>' : ''}</div>
        <div class="ds-bans"><span>밴</span>${[0, 1].map(i => `<i class="ban ${bans[i] && D.lastBan === s + ':' + i ? 'stamped' : ''} ${now === 'ban' && i === bans.length ? 'next' : ''}">${bans[i] ? glyph(G.HERO_BY_ID[bans[i]], 32) : ''}</i>`).join('')}</div>
        ${rows}</section>`;
    };
    const myTurn = step && step[1] === D.side;
    const banTurn = myTurn && step[0] === 'ban'; // 우리 밴 차례엔 숫자 = 상대 선수의 최고 숙련
    const turnText = !step ? '밴픽 끝' : `${myTurn ? '우리' : '상대'} ${step[0] === 'ban' ? '밴' : '픽'}`;
    const setText = app.st.series ? `${weekLabel(app.st)} ${app.st.series.set}세트 <b>${app.st.series.wins[serMe(app.st.series, D)]} : ${app.st.series.wins[1 - serMe(app.st.series, D)]}</b>` : weekLabel(app.st);
    const cnt = { ban: [0, 0], pick: [0, 0] };
    const track = (d.order || G.DRAFT_ORDER).map(([k, s], i) => { const hid = (k === 'ban' ? d.bans : d.picks)[s][cnt[k][s]++], h = hid && G.HERO_BY_ID[hid];
      return `<i class="tk ${s ? 'r' : 'b'} ${k} ${i === d.step ? 'now' : ''} ${i < d.step ? 'done' : ''} ${G.OPS_V2 && i === d.step - 1 ? 'just' : ''}" title="${i + 1}. ${teams[s].name} ${k === 'ban' ? '밴' : '픽'}${h ? ' · ' + h.name : ''}">${h ? `<img src="${G.porSrc(h.id)}" alt="">` : k === 'ban' ? '밴' : '픽'}</i>`; }).join('');
    const trackWrap = G.OPS_V2 ? `<span class="tk-team b" title="${esc(teams[0].name)}">${crest(teams[0], 24)}</span>${track}<span class="tk-team r" title="${esc(teams[1].name)}">${crest(teams[1], 24)}</span>` : track;
    const oppSt = G.starters(app.st, D.opp), mine = d.picks[D.side];
    const byWho = {}; [0, 1].forEach(s => { d.bans[s].forEach(id => byWho[id] = ['ban', s]); d.picks[s].forEach(id => byWho[id] = ['pick', s]); });
    const cell = h => {
      const best = (() => { if (mine.length >= G.TEAM_SIZE || mine.includes(h.id)) return Math.max(...myStarters.map(p => G.mastery(p, h.id))); const picks = [...mine, h.id], p = app.st.players[G.bestAssign(myStarters, picks)[picks.length - 1]]; return p ? G.mastery(p, h.id) : 0; })();
      const oppBest = Math.max(...oppSt.map(p => G.mastery(p, h.id))), n = Math.round(banTurn ? oppBest : best);
      const fl = !byWho[h.id] && d.locked && d.locked.includes(h.id); // 하드 피어리스: 앞 세트에서 쓰인 영웅
      const flSet = fl && app.st.series && app.st.series.used ? Math.floor(app.st.series.used.indexOf(h.id) / (2 * G.TEAM_SIZE)) + 1 : 0; // 몇 세트에 쓰였나
      const bw = G.OPS_V2 && byWho[h.id], bwc = bw ? ` ${bw[0]} ${bw[1] ? 'r' : 'b'}` : fl ? ' fl' : '', bwt = bw ? `<span class="tkn" title="${esc(teams[bw[1]].name)} ${bw[0] === 'ban' ? '밴' : '픽'}">${bw[0] === 'ban' ? '밴' : '픽'}</span>` : fl ? `<img class="lk27" src="img/fx27/draft_lock.png" alt=""><span class="tkn fl27" title="하드 피어리스: 이 시리즈 ${flSet || '앞'}세트에서 쓰인 영웅은 다시 고를 수 없습니다">${flSet ? flSet + '세트' : '사용'}</span>` : '';
      if (G.OPS_V2 && app.draftLeft && (bw || fl)) return '';
      const mbar = '';
      return `<div class="hero ${taken.has(h.id) ? 'taken' : ''}${bwc}${myTurn && D.sel === h.id ? ' sel' : ''}" data-hero="${h.id}">${glyph(h, 64)}${mbar}<span class="nm">${h.name}${!bw && !fl ? mstar(n, banTurn ? '상대 선수 최고 숙련' : '맡을 우리 선수 숙련') : ''}</span>${oppBest >= 65 && !bw ? '<span class="om" title="상대 주력 영웅">◆</span>' : ''}${bwt}</div>`;
    };
    // 상대 최근 경기: 이번 시즌 상대가 실제로 쓴 영웅(밴픽 준비용 정찰)
    const scout = app.st.results.filter(r => r.season === app.st.season && r.specA && (r.a === D.opp.id || r.b === D.opp.id)).slice(-3).reverse().map(r => {
      const mineA = r.a === D.opp.id, sp = mineA ? r.specA : r.specB, vs = G.team(app.st, mineA ? r.b : r.a), won = r.winner === D.opp.id;
      return `<div class="sc-r"><span class="sc-w ${won ? 'w' : 'l'}">${won ? '승' : '패'}</span><span class="sc-vs">${esc(vs.name)}전</span>${sp.picks.map(x => G.HERO_BY_ID[x.heroId] ? glyph(G.HERO_BY_ID[x.heroId], 32) : '').join('')}</div>`; }).join('');
    const RF = G.OPS_V2 ? (app.draftRole || '') : '';
    const selH = G.OPS_V2 && myTurn && D.sel && !taken.has(D.sel) && G.HERO_BY_ID[D.sel];
    const selBar = selH ? `<span class="dp-sel ${step[0]}">${glyph(selH, 24)}<b>${selH.name}</b>${step[0] === 'ban' ? '밴할까요?' : '고를까요?'}<button class="ok" data-act="draftOk">${step[0] === 'ban' ? '밴 확정' : '픽 확정'}</button><button data-act="draftCancel">취소</button><span class="dim">한 번 더 눌러도 확정</span></span>` : '';
    const pool = Object.keys(G.ROLES).map(r => `<section class="dp-role ${RF && RF !== r ? 'off' : ''}"><h4>${roleIcon(r)}${roleLabel(r)}</h4><div class="dp-row">${G.HEROES.filter(h => h.role === r).map(cell).join('')}</div></section>`).join('');
    const rfilter = G.OPS_V2 ? `<span class="dp-rf" role="group" aria-label="역할 필터">${[['', '전체'], ...Object.keys(G.ROLES).map(r => [r, roleLabel(r)])].map(([r, l]) => `<button data-act="draftRole" data-id="${r}" class="${RF === r ? 'on' : ''}">${r ? roleIcon(r) : ''}${l}</button>`).join('')}<button data-act="draftLeft" class="dp-left ${app.draftLeft ? 'on' : ''}" aria-pressed="${!!app.draftLeft}" title="밴·픽·피어리스로 막힌 영웅을 숨깁니다">남은 영웅만</button></span>` : '';
    // 기록이 없을 때 정찰(GPT 20차): 오른쪽 패널과 겹치지 않게 공개 선수 정보에서 계산한 요약만. 숨은 상성은 쓰지 않음
    const scoutEmpty = G.OPS_V2 ? (() => {
      const roles = Object.keys(G.ROLES).map(r => [r, oppSt.filter(p => p.role === r).length]).filter(([, c]) => c);
      const mains = oppSt.flatMap(p => G.topHeroes(p, 3).map(([id, v]) => ({ id, v, p }))).sort((a, b) => b.v - a.v).filter((x, i, a) => a.findIndex(y => y.id === x.id) === i).slice(0, 3);
      const dep = oppSt.map(p => { const t2 = G.topHeroes(p, 2); return t2.length > 1 ? { p, h: t2[0][0], gap: t2[0][1] - t2[1][1] } : null; }).filter(x => x && x.gap >= 15).sort((a, b) => b.gap - a.gap)[0];
      return `<p class="dim sc-note" title="이번 시즌 경기가 쌓이면 상대가 실제로 쓴 밴·픽이 보입니다">기록 없음 · 공개된 선수 정보로 본 요약</p><div class="sc-sum">
        <span class="sc-g"><span class="sc-k">역할</span>${roles.map(([r, c]) => `<span>${roleIcon(r)}${roleLabel(r)}${c > 1 ? '×' + c : ''}</span>`).join('')}</span>
        <span class="sc-g"><span class="sc-k">주력</span>${mains.map(x => `<span class="sc-h ${taken.has(x.id) ? 'gone' : ''}" title="${G.HERO_BY_ID[x.id].name} · ${esc(x.p.name)} 숙련 ${Math.round(x.v)}">${glyph(G.HERO_BY_ID[x.id], 24)}${mstar(x.v)}</span>`).join('')}</span>
        <span class="sc-g"><span class="sc-k">의존</span>${dep ? `<span title="1순위 영웅 숙련이 2순위보다 ${Math.round(dep.gap)} 높음"><b>${esc(dep.p.name)}</b>→${G.HERO_BY_ID[dep.h].name}</span>` : '<span class="dim">쏠린 선수 없음</span>'}</span></div>`; })() : '<p class="dim">이번 시즌에 치른 경기가 아직 없습니다.</p>';
    $app.innerHTML = `<div class="arena ps${G.OPS_V2 ? ' dv4' : ''}">
      ${arenaTop(`<button class="ar-leave" data-act="leaveDraft" title="Esc">나가기</button><span class="ar-set">${setText}</span>`, `<div class="turn ${myTurn ? 'mine' : ''}">${turnText}</div><div class="track${G.OPS_V2 ? ' v3' : ''}">${trackWrap}</div>`)}
      <div class="draft">
        ${sideSheet(0)}
        <section class="dpool sheet"><p class="dp-key">${rfilter}${selBar || (G.OPS_V2 ? `<span class="dp-leg">${banTurn ? '별 = 상대 선수 최고 숙련' : '별 = 고르면 맡을 우리 선수 숙련'} · <i class="mst s">★</i>60+ <i class="mst g">★</i>80+ · 마우스를 올리면 수치 · <span class="om">◆</span> 상대 주력</span>` : `<span>${banTurn ? '별은 상대 선수 가운데 가장 잘 다루는 사람의 숙련입니다(은 60+, 금 80+).' : '별은 지금 고르면 맡게 될 우리 선수의 숙련입니다(은 60+, 금 80+).'} <span class="om">◆</span> 상대 주력</span>`)}</p>
          <div class="dp-grid">${pool}</div>
          <div class="scout${G.OPS_V2 && !scout ? ' v3' : ''}"><h4>${esc(D.opp.name)} 최근 경기${D.opp.human ? '' : ` <span class="sc-sty" title="${G.aiStyle(D.opp).desc}">감독 성향 <b>${G.aiStyle(D.opp).label}</b></span>`}</h4>${scout || scoutEmpty}</div>
          <div class="tooltip">${tooltipHtml()}</div></section>
        ${sideSheet(1)}
      </div></div>`;
  }

  // ---------- 선수 배정 + 전술 ----------
  function toAssign() {
    const D = app.draft; if (!D) return;
    const starters = G.starters(app.st, D.me);
    D.myPicks = D.d.picks[D.side];
    D.assign = G.bestAssign(starters, D.myPicks);
    D.tactic = D.me.tactic || 'balanced';
    if (D.t0 && !D.logged) { D.logged = 1; const L = app.st.draftLog || (app.st.draftLog = []); L.push(Math.round((Date.now() - D.t0) / 1000)); if (L.length > 40) L.shift(); }
    app.screen = 'assign'; render();
  }
  // 출전 명단 v2(⑩): 밴픽 v4와 같은 먹색 석재 바깥 + 크림 기록지. 선수 고르기는 버튼(다른 영웅에 있던 선수면 서로 바꿈)
  function renderAssignV2() {
    const D = app.draft, starters = G.starters(app.st, D.me), mc = m => m < 40 ? 'lo' : m >= 65 ? 'hi' : '';
    const oppT = D.opp, oppPicks = D.d.picks[1 - D.side], oppSt = G.starters(app.st, oppT), oppAsg = G.bestAssign(oppSt, oppPicks);
    const cards = D.myPicks.map((hid, i) => {
      const h = G.HERO_BY_ID[hid], p = app.st.players[D.assign[i]], m = p ? Math.round(G.mastery(p, hid)) : 0;
      const rows = starters.map(q => { const v = Math.round(G.mastery(q, hid)), on = D.assign[i] === q.id, j = D.assign.indexOf(q.id);
        const other = !on && j >= 0 ? G.HERO_BY_ID[D.myPicks[j]] : null;
        return `<button class="as2-p ${on ? 'on' : ''}" data-act="asgPick" data-i="${i}" data-id="${q.id}" aria-pressed="${on}" title="${other ? `고르면 ${esc(q.name)}와 ${esc(p ? p.name : '')}의 영웅을 서로 바꿉니다` : esc(q.name) + ' 숙련 ' + v}">
          <span class="as2-pn">${esc(q.name)} ${roleIcon(q.role)}</span><span class="as2-pv">${mstar(v)}</span>${other ? `<span class="as2-now">지금 ${other.name}</span>` : ''}</button>`; }).join('');
      return `<div class="as2-c">
        <div class="as2-stage">${unitPic(h, 3)}</div>
        <div class="as2-h"><b>${h.name}</b>${roleBadge(h.role)}</div>
        <div class="as2-who">${p ? `<b>${esc(p.name)}</b> ${mstar(m)}` : '맡을 선수 없음'}</div>
        <div class="as2-ps" role="group" aria-label="${h.name} 맡을 선수">${rows}</div></div>`;
    }).join('');
    const dup = new Set(D.assign).size !== D.assign.length;
    const S = app.st.series, setText = S ? `${weekLabel(app.st)} ${S.set}세트 <b>${S.wins[serMe(S, D)]} : ${S.wins[1 - serMe(S, D)]}</b>` : weekLabel(app.st);
    const oppRows = oppPicks.map((hid, k) => { const h = G.HERO_BY_ID[hid], q = app.st.players[oppAsg[k]], v = q ? Math.round(G.mastery(q, hid)) : 0;
      return `<div class="as2-o"><span class="as2-os">${unitPic(h, 2, true)}</span><span class="as2-oi"><b>${h.name}</b>${roleBadge(h.role)}<span>${q ? esc(q.name) : '–'} ${mstar(v)}</span></span></div>`; }).join('');
    const tac = Object.entries(G.TACTICS).map(([k, t]) => `<label class="as2-t ${D.tactic === k ? 'on' : ''}"><input type="radio" name="tactic" value="${k}" ${D.tactic === k ? 'checked' : ''}><b>${t.label}</b><span>${t.desc}</span></label>`).join('');
    $app.innerHTML = `<div class="arena ps dv4 as2">
      ${arenaTop(`<button class="ar-leave" data-act="leaveDraft" title="Esc">밴픽 취소</button><span class="ar-set">${setText}</span>`, `<span class="ar-title">출전 명단과 전술</span>`, `<button class="primary stamp" data-act="startMatch" ${dup ? 'disabled' : ''}>경기 시작</button>`)}
      <div class="as2-body">
        <section class="sheet as2-line"><div class="as2-hd">${crest(D.me, 32)}<b>${esc(D.me.name)}</b><span class="ds-us">우리</span><span class="dim">영웅마다 맡을 선수를 고르세요 · 다른 영웅에 있던 선수를 고르면 서로 바뀝니다</span></div>
          <div class="as2-cards">${cards}</div>${dup ? '<p class="red">한 선수가 두 영웅을 맡을 수 없습니다.</p>' : ''}</section>
        <section class="sheet as2-opp"><div class="as2-hd">${crest(oppT, 32)}<b>${esc(oppT.name)}</b></div>${oppRows}
          <p class="dim as2-note">맡은 선수는 숙련이 가장 높은 배정으로 본 예상입니다. 상대 전술은 경기 1:00에 공개됩니다.</p></section>
        <section class="sheet as2-tac"><h3>전술</h3><div class="as2-tacs">${tac}</div></section>
      </div></div>`;
  }
  function renderAssign() {
    if (G.OPS_V2) return renderAssignV2();
    const D = app.draft, starters = G.starters(app.st, D.me);
    const opp = D.d.picks[1 - D.side].map(id => G.HERO_BY_ID[id]);
    const cards = D.myPicks.map((hid, i) => {
      const h = G.HERO_BY_ID[hid], p = app.st.players[D.assign[i]], m = p ? Math.round(G.mastery(p, hid)) : 0;
      return `<div class="lu"><div class="lu-stage">${unitPic(h, 3)}</div>
        <b class="lu-h">${h.name}</b><span class="lu-r">${roleBadge(h.role)}</span>
        <select data-assign="${i}" aria-label="${h.name} 맡을 선수">${starters.map(p => `<option value="${p.id}" ${D.assign[i] === p.id ? 'selected' : ''}>${esc(p.name)}${mstarT(G.mastery(p, hid))}</option>`).join('')}</select>
        <div class="lu-st">${mstar(m)}</div></div>`;
    }).join('');
    const dup = new Set(D.assign).size !== D.assign.length;
    const S = app.st.series, setText = S ? `${weekLabel(app.st)} ${S.set}세트 <b>${S.wins[serMe(S, D)]} : ${S.wins[1 - serMe(S, D)]}</b>` : weekLabel(app.st);
    $app.innerHTML = `<div class="arena ps">
      ${arenaTop(`<button class="ar-leave" data-act="leaveDraft" title="Esc">밴픽 취소</button><span class="ar-set">${setText}</span>`, `<span class="ar-title">출전 명단과 전술</span>`, `<button class="primary stamp" data-act="startMatch" ${dup ? 'disabled' : ''}>경기 시작</button>`)}
      <div class="assign">
        <section class="sheet as-line"><div class="lineup">${cards}</div>${dup ? '<p class="red">한 선수가 두 영웅을 맡을 수 없습니다.</p>' : ''}
          <div class="opp"><span>상대 픽</span>${opp.map(h => `<span class="opp-h">${unitPic(h, 1, true)}${h.name}</span>`).join('')}</div></section>
        <section class="sheet as-tac"><h3>전술</h3><div class="tacs">
          ${Object.entries(G.TACTICS).map(([k, t]) => `<label class="tac"><input type="radio" name="tactic" value="${k}" ${D.tactic === k ? 'checked' : ''}><b>${t.label}</b><span>${t.desc}</span></label>`).join('')}</div></section>
      </div></div>`;
  }

  // ---------- 경기 ----------
  // 상대 전술은 실시간 경기에서 1분(600틱) 뒤에 드러남. 다시보기는 처음부터 공개
  const TAC_REVEAL = 600;
  const tacLabel = (M, s) => { const hide = !M.replay && app.draft && s !== app.draft.side && M.sim.tick < TAC_REVEAL; return hide ? '전술 1:00에 공개' : G.TACTICS[M.sim.teams[s].spec.tactic].label; };
  function startMatch(specs, lockedSeed, lockedTac) {
    const D = app.draft;
    const seed = lockedSeed ?? (G.weekRng(app.st, 'match' + D.a.id + D.b.id + setSalt())() * 1e9 >>> 0);
    let sa, sb;
    if (specs) ({ a: sa, b: sb } = specs);
    else {
      const mySpec = G.buildSpec(app.st, D.me, D.myPicks, D.assign, D.tactic, D.d.bans[D.side]);
      const oppPlayers = G.starters(app.st, D.opp), oppPicks = D.d.picks[1 - D.side];
      const oppSpec = G.buildSpec(app.st, D.opp, oppPicks, G.bestAssign(oppPlayers, oppPicks), G.aiTactic(oppPicks, D.rng, D.me.lastTac, G.aiStyle(D.opp)), D.d.bans[1 - D.side]);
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
    if (M.sim.ended && !M.outro) setOutro(M, now + (M.sim.field && M.sim.field.arena ? 1200 : 0)); // 넥서스 전장: 넥서스가 무너지는 장면을 1.2초 보여 준 뒤 결과 띠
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
  // 새 경기 UI(12-14, GPT 8차): 주소 ?ui=v2 또는 G.UI_V2 일 때만. 기존 UI는 그대로 둔다
  const UI_V2 = () => !!(G.UI_V2 || /[?&]ui=v2\b/.test(location.search));
  function renderMatch() {
    if (UI_V2()) return renderMatchV2();
    const M = app.match, sim = M.sim, us = !M.replay && app.draft ? app.draft.side : -1;
    const tn = s => { const sp = s ? M.sb : M.sa; return `<div class="tn ${s ? 'ink-r' : 'ink-b'}">${crest(teamOf(sp.name, s), 32)}<span class="tn-n">${esc(sp.name)}${us === s ? ' <span class="ds-us">우리</span>' : ''}</span><span class="tac-l" data-side="${s}">${tacLabel(M, s)}</span></div>`; };
    $app.innerHTML = `<div class="arena ps match-scr">
      <header class="ar-top sc-top">${tn(0)}<div class="sc-mid"><div class="mid" id="mScore"></div><div class="clock" id="mClock"></div></div>${tn(1)}</header>
      <div class="m-body">
      <div class="cv-wrap"><canvas id="cv" width="${G.MAP.W}" height="${130 * 3}"></canvas>
        <div class="pause-ov" id="pauseOv" hidden><div class="sheet"><h2>일시정지</h2>
          ${[['sound', '효과음'], ['shake', '화면 흔들림'], ['flash', '화면 번쩍임'], ['nums', '피해 숫자'], ['names', '선수 이름 항상 표시']].map(([k, l]) => `<label class="tg"><input type="checkbox" data-set="${k}" ${G.SETTINGS[k] ? 'checked' : ''}><span><b>${l}</b></span></label>`).join('')}
          <div class="row" style="margin-top:12px"><button class="primary" data-act="pause">계속</button><button data-act="skip">결과로 건너뛰기</button></div></div></div></div>
      ${M.resumed ? '<div class="resumed">중단됐던 경기를 처음부터 다시 재생합니다. 그때 내린 지시대로 흘러가고, 지시는 더 바꿀 수 없습니다.</div>' : ''}
      <div class="row ctl">
        <span class="seg">${[1, 2, 4, 8].map(s => `<button data-speed="${s}" class="${M.speed === s ? 'on' : ''}">${s}배속</button>`).join('')}</span>
        <button data-act="pause">일시정지</button><button data-act="skip">결과로 건너뛰기</button><span class="spacer"></span>
        ${us >= 0 ? `<span class="ctl-l">감독 지시</span><span class="seg">${Object.entries(G.TACTICS).map(([k, x]) => `<button data-livetac="${k}" title="${x.desc}" class="${M.sim.teams[us].spec.tactic === k ? 'on' : ''}" ${M.resumed ? 'disabled' : ''}>${x.label}</button>`).join('')}</span>` : ''}
      </div>
      <div class="teams2">${[0, 1].map(t => `<div class="tpanel t${t}">${sim.heroes.filter(h => h.team === t).map(h => `
        <div class="pr" id="pr${h.id}">${glyph(h.def, 32)}
          <div class="pn"><b>${esc(h.player.name)}</b><span class="dim">${h.def.name}</span><span class="it" id="it${h.id}" title="아이템 단계"></span></div>
          <div class="bars"><i class="hp"><u id="hp${h.id}"></u><s id="sh${h.id}"></s></i><i class="sk"><u id="sk${h.id}"></u></i>${G.ABIL && G.ABIL[h.def.id] && sim.fm && sim.fm.abil ? `<i class="ul" title="궁극기 ${G.ABIL[h.def.id].ult.name}"><u id="ul${h.id}"></u></i>` : ''}</div>
          <div class="sti" id="st${h.id}" title="걸린 상태 이상"></div><div class="kda"><b id="kd${h.id}" title="처치/사망/도움"></b><small id="dm${h.id}" title="영웅에게 준 피해"></small></div><div class="rs" id="rs${h.id}" title="부활까지 남은 초"></div></div>`).join('')}</div>`).join('')}</div>
      <details class="feedbox"><summary>전투 기록</summary><div class="feed" id="mFeed"></div></details>
      </div>
      <div id="mResult" class="m-result"></div>
      </div>`;
    // 유닛 고르기: 전장에서 마우스를 올리면 이름, 누르면 선택(다시 누르면 해제). 하단 선수 줄을 눌러도 선택
    const cv = document.getElementById('cv');
    const pos = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * cv.width / r.width, y: (e.clientY - r.top) * cv.height / r.height }; };
    cv.addEventListener('mousemove', e => { M.hover = pos(e); });
    cv.addEventListener('mouseleave', () => { M.hover = null; });
    const pick = id => { M.sel = M.sel === id ? null : id; document.querySelectorAll('.pr').forEach(el => el.classList.toggle('sel', M.sel != null && el.id === 'pr' + M.sel)); };
    cv.addEventListener('click', () => { if (M.fx.hoverId != null) pick(M.fx.hoverId); });
    document.querySelectorAll('.teams2 .pr').forEach(el => el.addEventListener('click', () => pick(+el.id.slice(2))));
    if (M.sel != null) pick(M.sel), pick(M.sel);
    fitMatchCanvas();
    drawMatch(true);
  }
  // 선수 카드 6장(블루 왼쪽 3·레드 오른쪽 3, 좌우 대칭) + 가운데 최근 사건 4줄. id 는 기존 UI와 같아서 drawMatch 가 그대로 갱신한다
  // 점수판 아이콘(도트, SVG 사각형만): 금화 10x10, 포탑 10x12
  const pxsvg = (w, h, rects) => `<svg class="pxi" width="${w * 2}" height="${h * 2}" viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges" aria-hidden="true">${rects.map(([x, y, rw, rh, c]) => `<rect x="${x}" y="${y}" width="${rw}" height="${rh}" fill="${c}"/>`).join('')}</svg>`;
  const IC_GOLD = pxsvg(8, 8, [[2, 0, 4, 1, '#0b0a0c'], [1, 1, 6, 6, '#0b0a0c'], [0, 2, 8, 4, '#0b0a0c'], [2, 7, 4, 1, '#0b0a0c'], [2, 1, 4, 6, '#c9a24a'], [1, 2, 6, 4, '#c9a24a'], [2, 1, 3, 1, '#f0d58a'], [1, 2, 1, 3, '#f0d58a'], [3, 3, 2, 2, '#8a6a2a'], [5, 5, 1, 1, '#6e5320']]);
  const IC_TOW = pxsvg(8, 10, [[0, 0, 2, 3, '#0b0a0c'], [3, 0, 2, 3, '#0b0a0c'], [6, 0, 2, 3, '#0b0a0c'], [0, 2, 8, 2, '#0b0a0c'], [1, 3, 6, 7, '#0b0a0c'], [1, 1, 1, 2, '#c3ccd3'], [4, 1, 0, 0, '#c3ccd3'], [3, 1, 2, 2, '#c3ccd3'], [6, 1, 1, 2, '#c3ccd3'], [1, 3, 6, 1, '#c3ccd3'], [2, 4, 4, 5, '#8d98a2'], [3, 5, 2, 2, '#0b0a0c']]);
  // 주요 장면 사건 아이콘(GPT 10차): 7x7 도트를 2배로, 색은 CSS currentColor. 사건 종류는 기록 문장으로 구분(시뮬은 건드리지 않음)
  const EV_IC = { kill: 'k.....k.k...k...k.k.....k.....k.k...k...k.k.....k', tower: 'w.w.w.wwwwwwww.wwwww..ww.ww..wwwww..wwwww.wwwwwww', core: '...w.....www...wwwww.wwwwwww.wwwww...www.....w...', ult: '...w......w.....www..wwwwwww..www.....w......w...', tac: 'w......wwwww..wwwwww.wwwww..w......w......w......', bounty: '..www...wwwww.wwwwwwwwwwwwwwwwwwwww.wwwww...www..' };
  const evIcon = k => { const g = EV_IC[k]; let r = ''; for (let i = 0; i < 49; i++) if (g[i] !== '.') r += `<rect x="${i % 7}" y="${Math.floor(i / 7)}" width="1" height="1"/>`; return `<svg class="evi ${k}" viewBox="0 0 7 7" width="14" height="14" shape-rendering="crispEdges" fill="currentColor">${r}</svg>`; };
  // 720p 카드 폭에 맞춘 짧은 문장(전체 문장은 마우스를 올리면): 선수 이름을 빼고 영웅 이름만
  const evShort = t => { let m;
    if ((m = t.match(/\(([^)]+)\) 궁극기/))) return `${m[1]} 궁극기 발동`;
    if ((m = t.match(/^(?:\S+\(([^)]+)\)|처형) ▶ \S+\(([^)]+)\)$/))) return `${m[1] || '처형'} ▶ ${m[2]}`;
    if ((m = t.match(/의 (\S+(?: 포탑)?|코어) 파괴$/))) return `${m[1]} 파괴`;
    if ((m = t.match(/전술 변경: (.+)$/))) return `전술: ${m[1]}`;
    if ((m = t.match(/^(\S+) 연속 처치 저지 \(현상금 (\d+)G\)/))) return `${m[1]} 저지 +${m[2]}G`;
    return t; };
  const evKind = t => /궁극기/.test(t) ? 'ult' : /(코어|넥서스) 파괴/.test(t) ? 'core' : /파괴/.test(t) ? 'tower' : /▶/.test(t) ? 'kill' : /전술 변경/.test(t) ? 'tac' : /저지/.test(t) ? 'bounty' : 'kill';
  function renderMatchV2() {
    const M = app.match, sim = M.sim, us = !M.replay && app.draft ? app.draft.side : -1; M.v2 = true;
    const ab = h => G.ABIL && G.ABIL[h.def.id] && sim.fm && sim.fm.abil;
    const card = h => `<div class="mc t${h.team}" id="pr${h.id}" title="${esc(h.player.name)} · ${esc(h.def.name)}">
        <div class="mc-face">${glyph(h.def, 48)}${ab(h) ? '<i class="mc-uli" title="궁극기 준비"></i>' : ''}</div>
        <div class="mc-info"><div class="mc-nm"><b>${esc(h.player.name)}</b><span class="it" id="it${h.id}"></span></div><div class="mc-hn">${esc(h.def.name)}</div>
          <div class="bars"><i class="hp"><u id="hp${h.id}"></u><s id="sh${h.id}"></s><b class="rs" id="rs${h.id}"></b></i>${ab(h) ? `<i class="ul" title="궁극기 ${esc(G.ABIL[h.def.id].ult.name)}"><u id="ul${h.id}"></u></i>` : ''}<i class="sk" title="일반 스킬"><u id="sk${h.id}"></u></i></div>
          ${ab(h) ? `<div class="mc-ul" id="un${h.id}">${esc(G.ABIL[h.def.id].ult.name)}</div>` : ''}</div>
        <div class="mc-ft"><b class="kda" id="kd${h.id}" title="처치/죽음/도움"></b><small id="dm${h.id}" title="영웅에게 준 피해"></small><small class="gd" id="gd${h.id}" title="번 골드"></small><div class="sti" id="st${h.id}"></div></div></div>`;
    const tn = s => { const sp = s ? M.sb : M.sa; return `<div class="sb-team ${s ? 'r' : 'b'}">${crest(teamOf(sp.name, s), 40)}<div class="sb-tn"><div class="sb-nr"><b title="${esc(sp.name)}">${esc(sp.name)}</b>${us === s ? '<em>우리</em>' : ''}</div><span class="tac-l" data-side="${s}">${tacLabel(M, s)}</span></div></div>`; };
    const AR = !!(sim.field && sim.field.arena); // 31차 넥서스 전장: 포탑 없음 → 넥서스 체력
    const st = s => `<div class="sb-st ${s ? 'r' : 'b'}"><span title="팀 골드">${IC_GOLD}<b id="mG${s}">0</b></span>${AR ? `<span title="넥서스 체력" class="sb-nx"><i class="nx-ic"></i><b id="mN${s}">100%</b></span>` : `<span title="파괴한 포탑">${IC_TOW}<b id="mT${s}">0</b></span>`}</div>`;
    $app.innerHTML = `<div class="arena match-scr mv2">
      <header class="sb">${tn(0)}${st(0)}<div class="sb-plate"><div class="sb-score" id="mScore"></div><div class="sb-clock" id="mClock"></div></div>${st(1)}${tn(1)}</header>
      <div class="m-body">
      <div class="cv-wrap"><canvas id="cv" width="${G.MAP.W}" height="${130 * 3}"></canvas>
        <div class="pause-ov" id="pauseOv" hidden><div class="pz"><h2>일시정지</h2>
          ${[['sound', '효과음'], ['shake', '화면 흔들림'], ['flash', '화면 번쩍임'], ['nums', '피해 숫자'], ['names', '선수 이름 항상 표시']].map(([k, l]) => `<label class="tg"><input type="checkbox" data-set="${k}" ${G.SETTINGS[k] ? 'checked' : ''}><span class="box"></span><span><b>${l}</b></span></label>`).join('')}
          <div class="row"><button class="pxb hot" data-act="pause">계속</button><button class="pxb" data-act="skip">결과로 건너뛰기</button></div></div></div></div>
      ${M.resumed ? '<div class="resumed">중단됐던 경기를 처음부터 다시 재생합니다. 그때 내린 지시대로 흘러가고, 지시는 더 바꿀 수 없습니다.</div>' : ''}
      <div class="ctl">
        <span class="pxseg">${[1, 2, 4, 8].map(s => `<button class="pxb${M.speed === s ? ' on' : ''}" data-speed="${s}">${s}배속</button>`).join('')}</span>
        <button class="pxb" data-act="pause">일시정지</button><button class="pxb" data-act="skip">결과로 건너뛰기</button>${AR ? `<button class="pxb" data-act="cam" title="전체: 전장 전체를 한 화면에 고정 / 따라가기: 큰 싸움을 크게 따라감">카메라: ${(G.SETTINGS.arenaCam || 'B') === 'A' ? '전체' : '따라가기'}</button>` : ''}<span class="spacer"></span>
        ${us >= 0 ? `<span class="ctl-l">감독 지시</span><span class="pxseg">${Object.entries(G.TACTICS).map(([k, x]) => `<button class="pxb${M.sim.teams[us].spec.tactic === k ? ' on' : ''}" data-livetac="${k}" title="${x.desc}" ${M.resumed ? 'disabled' : ''}>${x.label}</button>`).join('')}</span>` : ''}
      </div>
      <div class="mv2-bot"><div class="mc-row b">${sim.heroes.filter(h => h.team === 0).map(card).join('')}</div>
        <div class="ev"><div class="ev-h">주요 장면</div><div id="mFeed"></div></div>
        <div class="mc-row r">${sim.heroes.filter(h => h.team === 1).map(card).join('')}</div></div>
      </div>
      <div id="mResult" class="m-result"></div>
      </div>`;
    const cv = document.getElementById('cv');
    const pos = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * cv.width / r.width, y: (e.clientY - r.top) * cv.height / r.height }; };
    cv.addEventListener('mousemove', e => { M.hover = pos(e); });
    cv.addEventListener('mouseleave', () => { M.hover = null; });
    const pick = id => { M.sel = M.sel === id ? null : id; document.querySelectorAll('.mc').forEach(el => el.classList.toggle('sel', M.sel != null && el.id === 'pr' + M.sel)); };
    cv.addEventListener('click', () => { if (M.fx.hoverId != null) pick(M.fx.hoverId); });
    document.querySelectorAll('.mv2 .mc').forEach(el => el.addEventListener('click', () => pick(+el.id.slice(2))));
    if (M.sel != null) pick(M.sel), pick(M.sel);
    fitMatchCanvas();
    drawMatch(true);
  }
  // 경기 캔버스를 화면에 보이는 크기 그대로(CSS 늘리기 없음) 만들고, 확대 배율은 정수로 고른다.
  // 높이 여유가 있으면 Z4(1080p 기준: 영웅 64px 원본 → 128px, 배경 2배), 아니면 Z3(720p: 96px).
  // 세로로 보이는 줄 수가 버퍼(150줄)와 다르면 가운데 맞춤(T0) — 음수면 버퍼 위아래 바깥을 경기장 그림이 채운다
  const STATUS_KO = { stun: '기절', root: '속박', fear: '공포', conf: '혼란', inv: '무적', taunt: '도발', slow: '둔화', mark: '낙인', burn: '화상', poison: '중독', healcut: '회복 감소' }, stUrl = {};
  const statusUrl = k => stUrl[k] || (stUrl[k] = G.statusIcon(k).toDataURL());
  function fitMatchCanvas() {
    const M = app.match, cv = document.getElementById('cv'); if (!M || !cv) return;
    const wrap = cv.parentElement, W = Math.floor(wrap.clientWidth), top = wrap.getBoundingClientRect().top;
    const scr0 = document.querySelector('.match-scr'); if (scr0) scr0.classList.add('fitm'); // 카드 늘이기를 잠시 끄고 원래 높이로 잰다
    const hOf = s => { const e = document.querySelector(s); return e ? e.getBoundingClientRect().height : 0; }, restOf = () => (hOf('.match-scr .ctl') || 40) + (hOf('.match-scr .teams2, .match-scr .mv2-bot') || 200) + (M.v2 ? 36 : 60); // 화면 높이(1440p 에선 아래 칸에 zoom 이 걸려 offsetHeight 와 다름) // v2: 블록 사이 간격 합(10+8+10)+여유 8
    let avail = window.innerHeight - top - restOf(); const BH = 150;
    if (M.sim && M.sim.field) { // 넓은 전장(B안): 전장 전체가 늘 보이게 화면 너비·남은 높이에 맞춰 배율(0.25 단위)을 고른다. 넥서스·포탑·체력바 잘림 없음
      if (scr0) scr0.classList.remove('roomy');
      avail = window.innerHeight - top - restOf(); if (scr0) scr0.classList.remove('fitm');
      const FW = G.MAP.W / 2, FH = (G.MAP.H + 40) / 2; let Zf = Math.max(1.25, Math.floor(Math.min(W / FW, avail / FH) * 4) / 4), Hf = Math.round(FH * Zf);
      G.ARENA_CAM = G.SETTINGS.arenaCam || 'B';
      if (M.sim.field.arena && G.ARENA_CAM === 'B') { // 31차 자동 관전: 전장 너비에 맞춘 배율(영웅이 작아지지 않게), 세로는 남은 높이 전부 — 카메라가 싸움을 따라 위아래로
        Zf = Math.max(1.5, Math.floor(W / FW * 4) / 4); Zf = Math.min(Zf, Math.max(1.5, Math.floor(avail / (FH * 0.55) * 4) / 4)); Hf = Math.max(240, Math.min(Math.round(FH * Zf), Math.floor(avail))); }
      if (cv.width !== W || cv.height !== Hf) { cv.width = W; cv.height = Hf; }
      cv.style.width = W + 'px'; cv.style.height = Hf + 'px'; M.zoom = Zf; M.top = 0;
      const fb = document.querySelector('.match-scr .feedbox'); if (fb) { const feed = fb.querySelector('.feed'); fb.open = fb.dataset.user === '1'; if (feed) { feed.style.maxHeight = ''; feed.style.height = ''; } }
      return;
    }
    const Z = G.MATCH_ZOOM || (W >= 1500 && avail >= 4 * 140 ? 4 : 3);
    if (M.v2 && scr0) { scr0.classList.toggle('roomy', Z === 4); avail = window.innerHeight - top - restOf(); } // v2: 큰 카드(roomy)로 바꾼 뒤 다시 잰다
    const H = Z === 4 ? Math.min(M.v2 && G.ARENA_ART ? 800 : 640, Math.floor(avail / 4) * 4) : M.v2 && G.ARENA_ART ? Math.max(Math.round(BH * 3 * 0.9), Math.min(540, Math.floor(avail / 3) * 3)) : Math.round(BH * 3 * 0.9); // v2+경기장 그림: 1080p 빈 공간을 경기장으로 채움(버퍼 밖은 그림이 그림) // Z3 = 135줄(지금 화면과 같은 높이)
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    cv.style.width = W + 'px'; cv.style.height = H + 'px';
    M.zoom = Z; M.top = Math.round((BH - H / Z) / 2);
    if (scr0) scr0.classList.remove('fitm');
    // 1080p처럼 세로 여유가 있으면 선수 줄을 키우고 전투 기록을 펼쳐 남는 높이를 채운다(중계 정보 칸)
    const scr = document.querySelector('.match-scr'), fb = document.querySelector('.match-scr .feedbox'); if (scr) scr.classList.toggle('roomy', Z === 4); if (!scr || !fb) return;
    const feed = fb.querySelector('.feed'); fb.open = Z === 4 || fb.dataset.user === '1';
    if (Z === 4) { const left = window.innerHeight - feed.getBoundingClientRect().top - 14; feed.style.maxHeight = Math.max(60, left) + 'px'; feed.style.height = Math.max(60, left) + 'px'; } else { feed.style.maxHeight = ''; feed.style.height = ''; }
  }
  G.fitMatchCanvas = fitMatchCanvas;
  window.addEventListener('resize', () => { if (document.getElementById('cv') && app.match) fitMatchCanvas(); });
  function drawMatch(full) {
    const M = app.match, sim = M.sim;
    const cv = document.getElementById('cv'); if (!cv) return;
    M.fx.speed = M.speed; G.drawSim(cv.getContext('2d'), sim, SIDE_COLORS, { fx: M.fx, alpha: M.acc, now: performance.now(), intro: M.intro, outro: M.outro, zoom: M.zoom || 3, top: M.top ?? 8, hover: M.hover, sel: M.sel });
    const hv = M.fx.hoverId ?? null;
    if (hv !== M.hvShown) { document.querySelectorAll('.pr.hv, .mc.hv').forEach(e => e.classList.remove('hv')); if (hv != null) document.getElementById('pr' + hv)?.classList.add('hv'); M.hvShown = hv; cv.style.cursor = hv != null ? 'pointer' : ''; }
    const sec = Math.floor(sim.tick / G.TPS);
    document.getElementById('mScore').innerHTML = `<span class="ink-b">${sim.teams[0].kills}</span> : <span class="ink-r">${sim.teams[1].kills}</span>`;
    document.querySelectorAll('.tac-l').forEach(el => { const v = tacLabel(M, +el.dataset.side); if (el.textContent !== v) el.textContent = v; });
    const clk = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
    const smul = sim.siegeMul ? sim.siegeMul() : 1, sp = smul > 1 ? ` · 압박 +${Math.round((smul - 1) * 100)}%` : ''; // 후반 압박(BO3 형식) 지금 배수
    document.getElementById('mClock').textContent = M.v2 ? clk + sp : `${clk}  포탑 ${sim.teams[0].towers} : ${sim.teams[1].towers}${sp}`;
    if (M.v2 && (full || sim.tick % 5 === 0)) for (const t of [0, 1]) { const g = sim.heroes.reduce((a, h) => a + (h.team === t ? h.st.gold : 0), 0), ge = document.getElementById('mG' + t), te = document.getElementById('mT' + t);
      if (ge) ge.textContent = g >= 1000 ? (g / 1000).toFixed(1) + 'k' : Math.round(g); if (te) te.textContent = sim.teams[t].towers;
      const ne = document.getElementById('mN' + t), nx = sim.nex && sim.nex[t]; if (ne && nx) ne.textContent = Math.max(0, Math.ceil(nx.hp / nx.maxHp * 100)) + '%'; }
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
      const ul = document.getElementById('ul' + h.id); if (ul && h.ab) { ul.style.width = Math.min(100, h.ab.ult).toFixed(0) + '%'; ul.className = h.ab.ult >= 100 && !h.dead ? 'ready' : ''; } // 궁극기 게이지(12-14)
      if (full || sim.tick % 5 === 0) {
        el.classList.toggle('dead', !!h.dead);
        el.classList.toggle('hit', h.hitT != null && sim.tick - h.hitT < 3);
        document.getElementById('kd' + h.id).textContent = `${h.st.k}/${h.st.d}/${h.st.a}`;
        const dm = document.getElementById('dm' + h.id); if (dm) dm.textContent = h.st.dmg >= 1000 ? (h.st.dmg / 1000).toFixed(1) + 'k' : Math.round(h.st.dmg);
        const sl = G.statusList ? G.statusList(h) : [], sk2 = h.dead ? '' : sl.join(','), se = document.getElementById('st' + h.id); // 상태 이상 아이콘(전장과 같은 도트 2배)
        if (se && se.dataset.k !== sk2) { se.dataset.k = sk2; se.innerHTML = h.dead ? '' : sl.map(k => `<img src="${statusUrl(k)}" alt="${STATUS_KO[k] || k}" title="${STATUS_KO[k] || k}">`).join(''); }
        document.getElementById('it' + h.id).textContent = h.itemLv ? '★'.repeat(h.itemLv) : '';
        if (M.v2) { const gd = document.getElementById('gd' + h.id); if (gd) gd.textContent = (h.st.gold >= 1000 ? (h.st.gold / 1000).toFixed(1) + 'k' : Math.round(h.st.gold)) + 'G'; const un = document.getElementById('un' + h.id); if (un && h.ab) un.classList.toggle('ready', h.ab.ult >= 100 && !h.dead); el.classList.toggle('ur', !!(h.ab && h.ab.ult >= 100 && !h.dead)); }
        document.getElementById('rs' + h.id).textContent = h.dead ? (M.v2 ? '부활 ' : '') + Math.ceil((h.respawnAt - sim.tick) / G.TPS) : '';
      }
    }
    if (full || sim.tick % 5 === 0) {
      if (M.v2) { const fe = document.getElementById('mFeed'), last = sim.feed.slice(-(M.zoom === 4 ? 4 : 3)).reverse(), key = last.map(f => f.t + f.text).join('|');
        if (fe.dataset.k !== key) { fe.dataset.k = key; fe.innerHTML = last.map((f, i) => { const s = Math.floor(f.t / G.TPS); return `<div class="evl ${f.team < 0 ? 'n' : f.team ? 'r' : 'b'}${f.big ? ' big' : ''}${i === 0 ? ' new' : ''}">${evIcon(evKind(f.text))}<span class="evt">${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}</span><span class="evx" title="${esc(f.text)}">${esc(evShort(f.text))}</span></div>`; }).join('') || '<div class="evl none">아직 큰 사건이 없습니다</div>'; }
      } else
      document.getElementById('mFeed').innerHTML = sim.feed.slice(-40).reverse().map(f => {
        const s = Math.floor(f.t / G.TPS);
        return `<div style="${f.big ? 'font-weight:700' : ''}"><span class="dim">${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}</span> <span class="${f.team < 0 ? 'dim' : f.team ? 'ink-r' : 'ink-b'}">■</span> ${esc(f.text)}</div>`;
      }).join('');
    }
  }
  function startReplay(i) {
    const rec = app.st.results[i]; if (!rec || !rec.specA || rec.mini) return;
    const cur = sp => ({ ...sp, picks: sp.picks.map(pk => { const q = app.st.players[pk.playerId]; return q && pk.player ? { ...pk, player: { ...pk.player, name: q.name } } : pk; }) }); // 이름을 바꿨으면 다시보기도 지금 이름(개발자 10:31 답). 이름은 경기 결과에 영향 없음
    const rA = cur(rec.specA), rB = cur(rec.specB);
    app.match = { sim: G.replaySim({ ...rec, specA: rA, specB: rB }), sa: rA, sb: rB, seed: rec.seed, speed: 4, acc: 0, last: performance.now(), raf: 0, applied: false, replay: true, fx: Object.assign(G.newMatchFx(), { sfx: true }), intro: { until: performance.now() + 2000, dur: 2000, specs: [rA, rB] } };
    app.screen = 'match'; render(); loop();
  }
  function finishMatch() {
    const M = app.match; if (M.applied) return; M.applied = true;
    if (M.replay) {
      const res = M.sim.result();
      document.getElementById('mResult').innerHTML = `<div class="result sheet flash"><div class="rs-head"><div class="rs-big">${esc(res.winner === 0 ? M.sa.name : M.sb.name)} 승</div><div class="rs-sc"><b class="ink-b">${res.teams[0].kills}</b> : <b class="ink-r">${res.teams[1].kills}</b><span>${res.reason}, ${(res.ticks / G.TPS / 60).toFixed(1)}분</span></div><button class="primary" data-act="toHome">돌아가기</button></div>${statsTable(res, M.sa, M.sb)}</div>`;
      drawMatch(true); return;
    }
    const D = app.draft, res = M.sim.result(), S = app.st.series;
    delete app.st.lockedMatch;
    if (!S || S.set === 1) app.weekBefore = app.st.weekBefore = snapWeek();
    const need = Math.ceil(G.seriesBest(app.st) / 2), B3 = !!(S && S.used);
    let rec;
    if (B3) { // BO3: 일정 순서로 세트 승 기록, 기록(rec)은 이번 세트 진영 순서
      const wT = res.winner === 0 ? D.a : D.b, wi = wT.id === S.ids[0] ? 0 : 1; S.wins[wi]++;
      const end = S.wins[0] >= need || S.wins[1] >= need, sr = S.blue === 0 ? [...S.wins] : [S.wins[1], S.wins[0]];
      S.used.push(...M.sa.picks.map(p => p.heroId), ...M.sb.picks.map(p => p.heroId));
      rec = G.applyResult(app.st, D.a, D.b, res, M.sa, M.sb, M.seed, { set: S.set, series: sr, best: S.best, end });
      if (end) G.finishSeries(app.st, G.team(app.st, S.ids[0]), G.team(app.st, S.ids[1]), S.wins);
      else { S.loser = 1 - wi; S.blue = S.loser; } // 진 팀이 다음 세트 진영을 고름: AI 는 블루, 사람은 결과 화면에서 고름(기본 블루)
    } else {
      if (S) S.wins[res.winner]++;
      rec = G.applyResult(app.st, D.a, D.b, res, M.sa, M.sb, M.seed, S ? { set: S.set, series: [...S.wins] } : null);
    }
    const more = S && S.wins[0] < need && S.wins[1] < need;
    let others = [];
    if (more) { S.set++; save(); }
    else { others = playOtherMatches(); G.endWeek(app.st); makeReport(app.weekBefore || app.st.weekBefore || snapWeek(), rec); app.st.series = null; delete app.st.weekBefore; save(); }
    const won = rec.winner === D.me.id;
    const serTxt = S ? `<div class="rs-set">세트 ${S.wins[serMe(S, D)]} : ${S.wins[1 - serMe(S, D)]}${more ? '' : (S.wins[serMe(S, D)] > S.wins[1 - serMe(S, D)] ? ', 시리즈 승리' : ', 시리즈 패배')}</div>` : '';
    const mvp = rec.mvp ? app.st.players[rec.mvp] : null;
    const tn = id => esc(G.team(app.st, id).name);
    document.querySelector('.match-scr')?.classList.add('over');
    const oth = more ? '' : others.length ? `<details class="rs-others"><summary>같은 주 다른 경기 ${others.length}</summary>${others.map(r => { const wa = r.winner === r.a; return `<p><span class="${wa ? 'w' : ''}">${tn(r.a)}</span> ${r.series ? `${r.series[0]} : ${r.series[1]}` : `${r.score[0]} : ${r.score[1]}`} <span class="${wa ? '' : 'w'}">${tn(r.b)}</span></p>`; }).join('')}</details>` : '';
    if (M.v2) { const box = document.getElementById('mResult'); box.innerHTML = resultV2({ res, D, M, won, rec, mvp, serTxt: S ? `세트 ${S.wins[serMe(S, D)]} : ${S.wins[1 - serMe(S, D)]}${more ? '' : (S.wins[serMe(S, D)] > S.wins[1 - serMe(S, D)] ? ', 시리즈 승리' : ', 시리즈 패배')}${!more && rec.smvp && app.st.players[rec.smvp] ? ` · 시리즈 MVP ${esc(app.st.players[rec.smvp].name)}` : ''}` : '', more, S, oth });
      box.querySelectorAll('[data-rtab]').forEach(b => b.addEventListener('click', () => { box.querySelectorAll('[data-rtab]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b); }); box.querySelectorAll('[data-pane]').forEach(p => p.hidden = p.dataset.pane !== b.dataset.rtab); }));
      drawMatch(true); return; }
    document.getElementById('mResult').innerHTML = `<div class="result sheet flash ${won ? 'win' : 'lose'}">
      <div class="rs-head"><div class="rs-board">${[0, 1].map(s => { const sp = s ? M.sb : M.sa, us = D.side === s, stp = us ? `<span class="rs-stamp">${won ? '승리' : '패배'}</span>` : '';
          const tm = `<div class="rs-tm ${s ? 'ink-r' : 'ink-b'}${us ? ' us' : ''}">${stp}${crest(teamOf(sp.name, s), 32)}<div><b>${esc(sp.name)}</b>${us ? '<span class="ds-us">우리</span>' : ''}${us && serTxt ? serTxt : ''}</div></div>`;
          return s ? `<div class="rs-sc"><div><b class="ink-b">${res.teams[0].kills}</b> : <b class="ink-r">${res.teams[1].kills}</b></div><span>처치</span></div>${tm}` : tm; }).join('')}</div>
        <table class="rs-kv rs-meta"><tr><th>결말</th><td>${res.reason}</td></tr><tr><th>시간</th><td>${rec.minutes}분</td></tr><tr><th>${res.fm && res.fm.arena ? '넥서스' : '포탑'}</th><td>${res.fm && res.fm.arena ? `${res.teams[0].nex ?? '-'}% : ${res.teams[1].nex ?? '-'}%` : `${res.teams[0].towers} : ${res.teams[1].towers}`}</td></tr></table>
        ${more ? nextSetBtns(S, 'primary stamp') : '<button class="primary stamp" data-act="toHome">계속</button>'}</div>
      <div class="rs-body">${mvp ? mvpCard(mvp, res) : '<div></div>'}${matchNotes(res, D.side, M.sa, M.sb)}</div>
      <div class="rs-flow">${goldGraph(res, D.side)}${turningPoints(res, D.side)}</div>
      ${statsTable(res, M.sa, M.sb)}${oth}</div>`;
    drawMatch(true);
  }
  function playOtherMatches() {
    const st = app.st, me = human(), out = [];
    for (const [a, b] of G.thisWeekMatches(st)) {
      if (a === me.id || b === me.id) continue;
      out.push(G.playFixture(st, G.team(st, a), G.team(st, b)));
    }
    return out;
  }
  // 선수가 3명보다 적은 채 경기에 들어가면 가장 싼 자유계약 선수와 긴급 계약(빚 한도와 무관, 리그 규칙 G.ensureFive와 같음)
  const needEmerg = () => { const t = human(); return !!t && !app.online && !app.st.lockedMatch && t.roster.length < G.TEAM_SIZE; };
  // 긴급 계약 확인 상자: 누구와(이름·역할·종합·주급), 기간, 이적료, 계약 후 예산을 먼저 보여 주고 고르게 한다
  function emergBox() {
    const t = human(), em = t && G.emergencyPlan(app.st, t); if (!em) { app.emerg = null; return ''; }
    const rows = em.list.map(x => `<tr><td><b>${esc(x.name)}</b> <span class="dim">${x.age}세</span></td><td>${roleBadge(x.role)}</td><td>${ovr(x.ovr)}</td><td class="gold">${x.salary}G</td><td>${x.fee.toLocaleString()}G</td></tr>`).join('');
    return `<div class="sys-ov ps em2-ov"><div class="panel em2" role="dialog" aria-labelledby="em2-h"><h2 id="em2-h">선수가 모자랍니다</h2>
      <p>지금 선수 ${t.roster.length}명으로는 ${G.TEAM_SIZE}명이 나가는 경기를 치를 수 없습니다. 이대로 시작하면 자유계약 시장에서 주급이 가장 낮은 선수 ${em.list.length}명과 계약합니다.</p>
      ${em.list.length ? `<table class="em2-t"><thead><tr><th>선수</th><th>역할</th><th>종합</th><th>주급</th><th>이적료</th></tr></thead><tbody>${rows}</tbody></table>` : ''}
      ${em.short ? `<p class="red">자유계약 선수가 ${em.short}명 모자라 ${G.TEAM_SIZE}명을 다 채우지 못합니다.</p>` : ''}
      <dl class="em2-sum"><div><dt>계약 기간</dt><dd>1시즌</dd></div><div><dt>이적료 합계</dt><dd>${em.fee.toLocaleString()}G</dd></div><div><dt>주급 증가</dt><dd>+${em.pay.toLocaleString()}G / 주</dd></div><div><dt>계약 후 예산</dt><dd class="${em.after < 0 ? 'red' : 'gold'}">${em.after.toLocaleString()}G <span class="dim">(지금 ${t.budget.toLocaleString()}G)</span></dd></div></dl>
      ${em.after < G.DEBT_LIMIT ? `<p class="dim em2-n">빚 한도(${G.DEBT_LIMIT.toLocaleString()}G)를 넘어도 긴급 계약은 됩니다. 빚이 ${(G.DEBT_LIMIT * 1.5).toLocaleString()}G 아래면 그 주 경기가 끝난 뒤 구단주가 주급이 가장 높은 선수를 정리합니다.</p>` : ''}
      <div class="em2-act"><button data-act="emergNo">이적 시장에서 직접 고르기</button><button class="primary" data-act="emergGo">계약하고 경기 시작</button></div></div></div>`;
  }
  function fillShort() { const t = human(); if (!t || app.online || t.roster.length >= G.TEAM_SIZE) return; const n0 = t.roster.length; G.ensureFive(app.st, t);
    if (t.roster.length > n0) { app.flash = `선수가 모자라 자유계약 선수 ${t.roster.length - n0}명과 긴급 계약했습니다(가장 싼 선수, 1시즌 계약).`; save(); } }
  function autoMatch() {
    const mm = myMatch(); if (!mm) return;
    seriesFor(mm, true);
    if (resumeLocked(mm)) { app.match.speed = 8; return render(); }
    const st = app.st, rng = G.weekRng(st, 'auto' + mm.a.id + mm.b.id + setSalt()), ss = setSides(mm);
    const specs = G.autoMatchSpecs(st, ss.a, ss.b, rng, null, null, setDraftOpt());
    const me = human(), opp = mm.side === 0 ? mm.b : mm.a;
    app.draft = { d: specs.draft, side: ss.side, a: ss.a, b: ss.b, me, opp, rng };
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
      document.querySelectorAll('[data-livetac]').forEach(x => x.classList.toggle('on', x === b));
      return;
    }
    if (b.dataset.speed) { app.match.speed = +b.dataset.speed; document.querySelectorAll('[data-speed]').forEach(x => x.classList.toggle('on', x === b)); return; }
    const act = b.dataset.act, id = b.dataset.id, t = app.st && human();
    // 되돌릴 수 없는 결정은 두 번 눌러 확정(6초 안에 같은 버튼). 다른 곳을 누르거나 시간이 지나면 풀린다
    const SELF_ARM = ['release', 'closeNow', 'leaveLeague', 'kick', 'giveOwner'];
    if (!SELF_ARM.includes(act) || Date.now() - (app.armAt || 0) > 6000) { app.confirmRelease = app.armClose = app.armLeave = app.armKick = app.armGive = null; app.armAt = 0; }
    if (act === 'draftOk') { const D = app.draft; return D && D.sel ? humanDraft(D.sel) : undefined; }
    if (act === 'draftCancel') { if (app.draft) app.draft.sel = null; return render(); }
    if (act === 'asgPick') { const D = app.draft, i = +b.dataset.i; if (!D || !D.assign) return; const j = D.assign.indexOf(id); if (j >= 0 && j !== i) D.assign[j] = D.assign[i]; D.assign[i] = id; return render(); }
    if (act === 'ppSlot') { app.ppSlot = { k: b.dataset.k, i: +b.dataset.i }; return render(); }
    if (act === 'ppClear' || act === 'ppHero') { const pr = myPrep();
      if (act === 'ppClear') { const k = b.dataset.k, i = +b.dataset.i; pr[k] = (pr[k] || []).slice(); pr[k][i] = ''; app.ppSlot = { k, i }; return savePrep(pr); }
      const n = { bans: 3, picks: 8 }, c = app.ppSlot && app.ppSlot.k in n ? app.ppSlot : { k: 'picks', i: Math.max(0, (pr.picks || []).findIndex(x => !x) < 0 ? Math.min(7, (pr.picks || []).length) : (pr.picks || []).findIndex(x => !x)) };
      for (const k of ['bans', 'picks']) { pr[k] = (pr[k] || []).slice(); while (pr[k].length < n[k]) pr[k].push(''); }
      const old = pr[c.k][c.i]; for (const k of ['bans', 'picks']) { const j = pr[k].indexOf(id); if (j >= 0) pr[k][j] = k === c.k ? (old || '') : ''; } // 같은 목록 안에서는 자리 맞바꾸기, 다른 목록에선 빼기
      pr[c.k][c.i] = id; const nx = pr[c.k].findIndex(x => !x); app.ppSlot = { k: c.k, i: nx >= 0 ? nx : c.i };
      return savePrep(pr); }
    if (act === 'draftRole') { app.draftRole = app.draftRole === id || !id ? '' : id; return render(); }
    if (act === 'draftLeft') { app.draftLeft = !app.draftLeft; return render(); }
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
        app.st = G.newLeague({ teamName: tm.name, teamColor: tm.color, mark: (ng.mark || '').trim() || undefined, shape: tm.shape, emblem: ng.emblem || (G.emblemOf ? G.emblemOf(tm) || 'letter' : undefined), difficulty: ng.diff || 'normal' });
        snapYear(app.st); app.ng = null; if (G.OPS_V2) { app.opening = true; app.st.openingPending = true; } save(); app.screen = 'main'; app.tab = 'home'; return render(); // ⑩ 첫 시즌도 개막 화면부터
      }
      case 'continue': return openSlot(latestSlot());
      case 'goMenu': app.screen = 'menu'; app.delArm = null; return render();
      case 'goScreen': app.back = app.screen === 'main' ? 'main' : 'menu'; app.screen = id; app.overlay = null; app.delArm = null; app.armReset = false; return render();
      case 'ngSet': { const k = b.dataset.k; app.ng[k] = k === 'slot' ? +id : id; if (k === 'slot') app.ng.ok = false; return render(); }
      case 'loadSlot': return openSlot(+id);
      case 'delCancel': app.delArm = null; return render();
      case 'dlSlot': { let raw = null; try { raw = localStorage.getItem(SLOT_KEY(+id)); } catch (e) { /* 저장소 없음 */ } if (raw == null) return; const u = URL.createObjectURL(new Blob([raw], { type: 'application/json' })), el = document.createElement('a'); el.href = u; el.download = `bladebridge_slot${+id}_backup.json`; document.body.appendChild(el); el.click(); setTimeout(() => { el.remove(); URL.revokeObjectURL(u); }, 1000); return; }
      case 'newIn': app.ng = null; app.ngSlot = +id; app.back = 'menu'; app.screen = 'newgame'; app.delArm = null; return render();
      case 'delSlot': if (app.delArm === +id) { try { localStorage.removeItem(SLOT_KEY(+id)); } catch (e) { /* 무시 */ } app.delArm = null; } else app.delArm = +id; return render();
      case 'helpTab': app.helpTab = id; return render();
      case 'setSpeed': G.SETTINGS.speed = +id; saveSettings(); return render();
      case 'resetSettings': if (!app.armReset) { app.armReset = true; return render(); } app.armReset = false; Object.assign(G.SETTINGS, G.SETTINGS_DEFAULT); saveSettings(); app.flash = '설정을 기본값으로 되돌렸습니다.'; return render();
      case 'player': app.overlay = 'player:' + id; return render();
      case 'closeOv': if (b.classList.contains('pl-ov') && e.target.closest('[data-stop]')) return; app.overlay = null; return render();
      case 'mkRole': app.mkRole = id; return render();
      case 'mkSrc': app.mkSrc = id; app.mkSel = null; return render();
      case 'mkSort': app.mkSort = id; return render();
      case 'mkSel': app.mkSel = id; return render();
      case 'mkVs': app.mkVs = id || null; return render();
      case 'lgTab': app.lgTab = id; return render();
      case 'dRole': app.draftRole = id; return render();
      case 'trainSet': return doMove('train', { pid: id, focus: b.dataset.k });
      case 'trainAll': return (async () => { for (const pid of [...t.roster]) await doMove('train', { pid, focus: id }); })();
      case 'renameOpen': app.renaming = id; render(); return setTimeout(() => { const el = document.getElementById('renameIn'); if (el) { el.focus(); el.select(); } }, 0);
      case 'renameNo': app.renaming = null; return render();
      case 'renameGo': { const v = (document.getElementById('renameIn') || {}).value || ''; return doMove('rename', { pid: id, name: v }, () => { app.renaming = null; }); }
      case 'trainTired': return (async () => { for (const pid of [...t.roster]) if (app.st.players[pid].condition < 60) await doMove('train', { pid, focus: 'rest' }); })();
      case 'trainHero': return doMove('train', { pid: id, focus: 'hero', hero: b.dataset.k });
      case 'buy': return doMove('buy', { pid: id }, () => { app.overlay = null; });
      case 'setBack': app.screen = app.back || 'menu'; return render();
      case 'sysMenu': app.overlay = app.overlay === 'sys' ? null : 'sys'; return render();
      case 'toMainMenu': save(); if (app.unwatch) { app.unwatch(); app.unwatch = null; } app.online = null; G.myTeamId = G.onlineUid = null; app.overlay = null; app.screen = 'menu'; return render();
      case 'pause': return togglePause();
      case 'cam': { G.SETTINGS.arenaCam = (G.SETTINGS.arenaCam || 'B') === 'A' ? 'B' : 'A'; saveSettings(); G.ARENA_CAM = G.SETTINGS.arenaCam; const b = document.querySelector('[data-act="cam"]'); if (b) b.textContent = '카메라: ' + (G.ARENA_CAM === 'A' ? '전체' : '따라가기'); if (app.match && app.match.fx) app.match.fx.camX = null; fitMatchCanvas(); return; }
      case 'autoMatch': if (!G.COACH_TEST) return; // 사람 구단 자동 밴픽은 시험 도구 전용(?coach=1)
      // fall through
      case 'toDraft': if (needEmerg()) { app.emerg = act; return render(); } return act === 'toDraft' ? startDraft() : autoMatch();
      case 'emergGo': { const nx = app.emerg; app.emerg = null; fillShort(); return nx === 'toDraft' ? startDraft() : autoMatch(); }
      case 'emergNo': app.emerg = null; app.tab = 'market'; return render();
      case 'leaveDraft': app.draft = null; app.screen = 'main'; app.tab = 'home'; return render();
      case 'nextSet': { cancelAnimationFrame(app.match?.raf); app.match = null; window.scrollTo(0, 0); const S = app.st.series;
        if (S && S.used && b.dataset.side != null) S.blue = b.dataset.side === '0' ? S.me : 1 - S.me; // 사람이 고른 진영
        return S && S.auto && G.COACH_TEST ? autoMatch() : startDraft(); }
      case 'startMatch': return startMatch();
      case 'skip': { const M = app.match; M.intro = null; M.paused = false; const ov = document.getElementById('pauseOv'); if (ov) ov.hidden = true; while (!M.sim.ended) M.sim.step(); M.sim.events.length = 0; setOutro(M, performance.now() - 1400); drawMatch(true); return finishMatch(); }
      case 'toHome': window.scrollTo(0, 0); cancelAnimationFrame(app.match?.raf); app.match = null; app.draft = null; app.screen = 'main'; app.tab = 'home'; return render();
      case 'skipWeek': { const before = app.online ? null : snapWeek(); return doAct(st => { G.playWeek(st, human().id); G.endWeek(st); if (before) makeReport(before, null); }); }
      case 'closeReport': app.report = null; return render();
      case 'homePop': if (e.target.closest('.hp-ov > *') && b.classList.contains('hp-ov')) return; app.homePop = id && app.homePop !== id ? id : null; return render();
      case 'letterOpen': app.letterLater = false; return render();
      case 'nextStage': app.report = null; app.roomTop = true; if (app.online) return hostStep(); return doAct(st => { if (st.splitOver) { G.nextStage(st); if (G.phaseOf(st) === 'summer') { app.opening = true; st.openingPending = true; } } });
      case 'newSeason': app.report = null; app.roomTop = true; if (app.online) return hostStep(); return doAct(st => { if (st.seasonOver) { G.newSeason(st); app.opening = true; st.openingPending = true; } });
      case 'skipToEnd': app.report = null; return doAct(st => { const me = G.humanTeam(st); let g = 0; while (g++ < 20 && !st.seasonOver && !G.isSplit(st)) { if ((st.schedule[st.week] || []).some(m => m.includes(me.id))) break; G.playWeek(st, me.id); G.endWeek(st); } });
      case 'closeGuide': if (app.st && app.st.guide) { app.st.guide.on = false; save(); } return render();
      case 'closeOpening': app.opening = false; if (app.online && app.st) { lsSet(OL_OPEN(app.online.id), olOpenKey(app.st)); if (G.phaseOf(app.st) === 'spring') snapYear(app.st); window.scrollTo(0, 0); return render(); } if (app.st) { delete app.st.openingPending; if (G.phaseOf(app.st) === 'spring' && !app.online) snapYear(app.st); save(); } window.scrollTo(0, 0); return render();
      case 'endView': app.endView = id; app.awSkip = id === 'review'; return render();
      case 'awSkip': app.awSkip = true; return render();
      case 'up': case 'down': return doMove('move', { pid: id, dir: act });
      case 'rosterView': app.rosterView = id; return render();
      case 'divView': app.divView = +b.dataset.d; return render();
      case 'heroSel': app.heroSel = id; return render();
      case 'letterLater': app.letterLater = true; return render();
      case 'closeCeleb': app.st.celebrated = (app.st.honors || []).length; app.celebSfx = false; save(); return render();
      case 'retryOnline': G.initOnline(); return render();
      case 'release': if (app.confirmRelease !== id) { app.confirmRelease = id; return render(); } app.confirmRelease = null; return doMove('release', { pid: id }, () => { app.overlay = null; });
      case 'sign': return doMove('sign', { pid: id });
      case 'replay': return startReplay(+b.dataset.i);
      case 'facUp': return doMove('facUp', { k: id });
      case 'resign': return doMove('resign', { pid: id });
      case 'sponsor': return doMove('sponsor', { i: +id });
      case 'ready': { // 중복 입력 방지: 보내는 동안 잠그고, 원하는 상태(on)를 함께 보내 두 번 눌러도 결과가 같다
        if (!app.online || app.readyBusy) return; const me = human(), on = !(me && me.ready === app.online.clock); app.readyBusy = true; render();
        return G.Online.send(app.online.id, 'ready', { on }).catch(e => { app.flash = esc(e.message); }).finally(() => { app.readyBusy = false; render(); }); }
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
      case 'openLeague': app.olLegacy = null; return openLeague(id);
      case 'upgradeLeague': { if (app.armUp !== id) { app.armUp = id; return render(); } app.armUp = null;
        return G.Online.upgrade(id).then(() => { app.olLegacy = null; app.flash = '리그를 새 버전으로 옮겼습니다.'; openLeague(id); }).catch(e => { app.flash = esc(e.message); render(); }); }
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
    try { app.olSnapY = JSON.parse(lsGet(OL_SNAP(id)) || 'null'); } catch (e) { app.olSnapY = null; }
    app.unwatch = G.Online.watch(id, data => {
      const uid = G.Online.uid();
      if (!data.members.includes(uid)) { app.flash = '이 리그 멤버가 아닙니다. 초대 코드로 들어오세요.'; if (app.unwatch) app.unwatch(); app.unwatch = null; app.online = null; G.myTeamId = G.onlineUid = null; app.screen = 'online'; return render(); }
      app.online = { id, owner: data.owner, names: data.names, clock: data.clock, deadline: data.deadline, closed: data.closed, members: data.members };
      G.onlineUid = uid;
      const mine = data.st.teams.find(t => t.human && t.owner === uid);
      G.myTeamId = mine ? mine.id : null;
      if (!mine && !app.joinSent && !data.acts.some(a => a.by === uid && a.type === 'join')) { app.joinSent = true; G.Online.send(id, 'join', {}).catch(() => { }); }
      // 내 행동이 다른 사람과 겹쳐 실패했으면 알려 준다(예: 같은 자유계약 선수를 먼저 데려감)
      app.pendingN = data.acts.filter(a => a.by === uid && a.pending).length; // 아직 서버에 닿지 않은 내 행동(오프라인 등)
      const mineActs = data.acts.filter(a => a.by === uid && !a.pending);
      if (app.seenActs) for (const a of mineActs) if (!app.seenActs.has(a.id) && !a.ok && a.msg) app.flash = esc('실패: ' + a.msg);
      app.seenActs = new Set(mineActs.map(a => a.id));
      if (app.prepClock !== data.clock) { app.prepLocal = null; app.prepClock = data.clock; }
      app.prep = data.prep;
      app.st = data.st;
      if (app.screen === 'online') { app.screen = 'main'; app.tab = 'home'; } // 처음 열 때만 리그 화면으로(도움말 등을 보는 중엔 끌고 가지 않음)
      if (app.screen === 'main' && !editing()) render(); else app.dirty = true;
    }, e => { app.flash = esc(e.message); app.olLegacy = e.legacy && e.owner === G.Online.uid() ? e.league : null; app.screen = 'online'; render(); });
    // 마감 시각이 지나면 버튼 상태가 바뀌도록 1분마다 다시 그림
    if (!app.netHook) { app.netHook = true; const rr = () => { if (app.online && app.screen === 'main' && !editing()) render(); }; window.addEventListener('online', rr); window.addEventListener('offline', rr); }
    clearInterval(app.tick); app.tick = setInterval(() => { if (app.online && app.screen === 'main' && !editing()) render(); }, 60000);
  }
  // 입력 중(드롭다운을 펼친 채 등)에는 다시 그리지 않는다. 포커스가 빠지면 밀린 화면을 그린다
  const editing = () => { const a = document.activeElement; return a && ['SELECT', 'INPUT', 'TEXTAREA'].includes(a.tagName) && !(a.tagName === 'INPUT' && ['radio', 'checkbox'].includes(a.type)) && $app.contains(a); }; // 라디오·체크는 다시 그려도 입력이 끊기지 않음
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
    else if (el.name === 'prepAbsent') { const pr = myPrep(); pr.absent = el.value === 'ai' ? 'ai' : 'last'; savePrep(pr); }
    else if (el.dataset.assign !== undefined) { app.draft.assign[+el.dataset.assign] = el.value; render(); }
    else if (el.name === 'tactic') { app.draft.tactic = el.value; if (G.OPS_V2 && app.screen === 'assign') render(); }
  });

  // 타이틀: 클릭·키 입력으로 메뉴 / 경기 중 Esc: 일시정지 / 운영 화면 Esc: 시스템 메뉴
  $app.addEventListener('click', e => { if (app.screen === 'title') { app.screen = 'menu'; render(); } }, true);
  document.addEventListener('keydown', e => {
    if (app.screen === 'title') { e.preventDefault(); app.screen = 'menu'; return render(); }
    const ae = document.activeElement;
    if (e.key === 'Enter' && ae && ae.id === 'renameIn') { e.preventDefault(); return document.querySelector('[data-act="renameGo"]')?.click(); }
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
    if (app.screen === 'draft' && app.draft && app.draft.sel) { app.draft.sel = null; return render(); } // 고른 영웅이 있으면 Esc는 그 선택만 취소
    if (app.screen === 'draft' || app.screen === 'assign') { // 밴픽 중 Esc: 한 번 더 눌러야 취소
      if (app.escArm && Date.now() - app.escArm < 4000) { app.escArm = 0; app.flash = ''; app.draft = null; app.screen = 'main'; app.tab = 'home'; return render(); }
      app.escArm = Date.now(); app.flash = 'Esc를 한 번 더 누르면 밴픽을 취소하고 홈으로 나갑니다.'; return render(); }
    if (app.screen === 'main' && app.emerg) { app.emerg = null; return render(); }
    if (app.screen === 'main') { app.overlay = app.overlay ? null : 'sys'; return render(); }
    if (['help', 'credits'].includes(app.screen) && app.back === 'main' && app.st) { app.screen = 'main'; return render(); }
    if (['newgame', 'slots', 'help', 'credits', 'online'].includes(app.screen)) { app.screen = 'menu'; return render(); }
    if (app.screen === 'settings') { app.screen = app.back || 'menu'; return render(); }
  });
  $app.addEventListener('input', e => {
    if (e.target.dataset.ol) { app.ol = app.ol || {}; app.ol[e.target.dataset.ol] = e.target.value; return; } // 온라인 대기실 입력은 다시 그려도 유지
    const k = e.target.dataset.ng; if (!k || k === 'ok' || !app.ng) return;
    app.ng[k] = e.target.value;
    const im = document.getElementById('ngCrest'), nm = document.getElementById('ngName');
    if (im) im.src = crestUrl(ngTeam(), 120); if (nm) nm.textContent = ngTeam().name;
  });
  $app.addEventListener('change', e => {
    const el = e.target;
    if (el.dataset.ng === 'ok' && app.ng) { app.ng.ok = el.checked; return render(); }
    if (el.dataset.set) { G.SETTINGS[el.dataset.set] = el.checked; saveSettings(); app.armReset = false; if (app.screen === 'settings') render(); }
    if (el.dataset.vol) { G.SETTINGS.vol = el.value / 100; saveSettings(); if (G.SFX) G.SFX.play('kill'); render(); }
  });
  function togglePause() {
    const M = app.match; if (!M || app.screen !== 'match') return;
    M.paused = !M.paused; M.last = performance.now();
    const ov = document.getElementById('pauseOv'); if (ov) ov.hidden = !M.paused;
    document.querySelectorAll('.ctl [data-act="pause"]').forEach(pb => (pb.textContent = M.paused ? '계속' : '일시정지'));
  }

  render();
  if (G.onLooksReady) G.onLooksReady(() => { if (!(app.match && app.match.sim && !app.match.applied)) render(); }); // 선수 외형·문장 그림이 다 오면 한 번 다시 그림
  if (G.Online && G.Online.configured()) {
    G.Online.onAuth = () => { if (app.screen === 'online' || app.screen === 'menu') render(); };
    G.initOnline = () => { G.Online.failed = false; G.Online.init().then(() => { if (app.screen === 'online' || app.screen === 'menu') render(); }, e => { console.warn('Firebase 초기화 실패', e); G.Online.failed = true; if (app.screen === 'online') render(); }); }; G.initOnline();
  }
})(window.G);
