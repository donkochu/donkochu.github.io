// 12-14 GPT 27-2 그림: 선수 외형(부품 조합)과 구단 문장(28 상징 + 틀 3)
// 원본 PNG(img/players27, img/crests27)는 회색 단계 색으로 그려져 있고, 여기서 한 번의 색 조회표로 바꿔 칠한다(알파 유지).
// 저장 데이터는 바꾸지 않는다: 외형은 선수 id 로, 문장은 구단 별명(이름 끝)으로 정해진다. p.look / t.emblem 이 있으면 그것을 쓴다.
(function () {
  const G = (globalThis.G = globalThis.G || {});
  if (typeof document === 'undefined') return; // node 시험(리그·시뮬)에서는 그림 없음
  const P = 'img/players27/', C = 'img/crests27/';
  const OFF = /[?&]looks=old\b/.test(location.search); // 예전 표시(주력 영웅 그림·글자 문장)
  G.LOOKS_OFF = OFF;
  // 별명(팀 이름 끝) → 문장 키. data.js MASCOT 과 같은 순서
  const EMB = [['gaming', '게이밍'], ['esports', 'e스포츠'], ['redwing', '레드윙'], ['blackdog', '블랙독'], ['moth', '불나방'], ['rx', 'RX'], ['palpal', '팔팔'], ['bolt', '번개'], ['magpie', '까치'], ['nova', 'NOVA'], ['pirates', '해적단'], ['eagle', '독수리'], ['wolf', '울프'], ['storm', '스톰'], ['tigers', '타이거즈'], ['falcon', '팔콘'], ['raven', '레이븐'], ['crew', '크루'], ['dive', '다이브'], ['heat', '히트'], ['blaze', '블레이즈'], ['force', '포스'], ['wings', '윙스'], ['goblin', '고블린'], ['dokkaebi', '도깨비'], ['raccoon', '너구리'], ['lynx', '삵'], ['otter', '수달']];
  G.EMBLEMS = EMB.map(([k, ko]) => ({ key: k, ko }));
  const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h; };
  const rngOf = s => { let a = hash(s) || 1; return () => { a ^= a << 13; a >>>= 0; a ^= a >> 17; a ^= a << 5; a >>>= 0; return a / 4294967296; }; };

  // ---------- 그림 불러오기 ----------
  const imgs = {}; let left = 0, ready = false; const waiters = [];
  const want = [];
  for (const d of ['f', 'b']) {
    for (let i = 0; i < 3; i++) want.push(`body_${d}_${i}`);
    for (let i = 0; i < 20; i++) want.push(`hair_${d}_${i}`);
    for (let i = 0; i < 8; i++) want.push(`acc_${d}_${i}`);
    for (let i = 0; i < 4; i++) for (const sub of ['', 'slim/', 'broad/']) want.push(`${sub}uniform_${d}_${i}`);
  }
  for (let i = 0; i < 10; i++) want.push(`face_${i}`);
  for (let i = 0; i < 4; i++) want.push(`glasses_${i}`);
  const cw = [];
  for (const [k] of EMB) for (const s of [32, 64]) cw.push(`${s}/crest_${k}`);
  for (const f of ['shield', 'round', 'banner']) cw.push(`128/crest_frame_${f}`);
  const load = (key, src) => { left++; const im = new Image(); im.onload = () => { imgs[key] = im; done(); }; im.onerror = () => done(); im.src = src; };
  function done() { if (--left > 0) return; ready = true; G.LOOKS_READY = true; waiters.splice(0).forEach(f => { try { f(); } catch (e) { console.error(e); } }); }
  G.onLooksReady = f => { if (ready) f(); else waiters.push(f); };
  if (!OFF) { want.forEach(k => load('p/' + k, P + k + '.png')); cw.forEach(k => load('c/' + k, C + k + '.png')); }

  // ---------- 색 ----------
  const hex = s => { const n = parseInt(s.replace('#', ''), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  const SRC = { pri: ['c8c8c8', '969696', '646464'], sec: ['c8a0c8', '966e96', '643c64'], hair: ['dcdca0', 'aaaa6e', '787846', '505028'], skin: ['ffe0c8', 'e6bea0', 'be8c6e', '78503c'] };
  const SKINS = [['ffedd8', 'f0c5a1', 'd78f69', '94504a'], ['ffe0c8', 'e6bea0', 'be8c6e', '78503c'], ['ffe2d0', 'eab19a', 'c8846e', '995954'], ['f6c597', 'db956c', 'ab6851', '703b39'], ['c28562', 'a6664d', '824837', '48282d']];
  const HAIRS = [['4a4a58', '2e2e3a', '1d1d26', '121218'], ['7a5236', '5a3a24', '3e2716', '24160c'], ['a8743e', '82552a', '5c3a1c', '38220f'], ['e8cf86', 'c9a656', '9a7836', '5e4620'], ['c4563a', '9a3c28', '6c281a', '40160e'], ['d8d8e0', 'a8a8b6', '7a7a8a', '4a4a58'], ['6a8ee0', '4766b8', '30478a', '1d2a56'], ['e090b8', 'b8668f', '8a4468', '56283e']];
  const HAIR_W = [24, 22, 16, 9, 7, 7, 8, 7]; // 검정·짙은 갈색이 흔하고 염색은 드물게
  function teamRamp(col) { const c = hex(col || '#8a8a8a'); return [mix(c, [255, 255, 255], 0.38), c, mix(c, [0, 0, 0], 0.4)]; }
  function secRamp(col) { // 보조색: 금색, 주색이 노랑·주황 계열이면 크림
    const [r, g, b] = hex(col || '#8a8a8a'), mx = Math.max(r, g, b), mn = Math.min(r, g, b); let h = 0;
    if (mx !== mn) { h = mx === r ? ((g - b) / (mx - mn)) % 6 : mx === g ? (b - r) / (mx - mn) + 2 : (r - g) / (mx - mn) + 4; h *= 60; if (h < 0) h += 360; }
    return (h >= 25 && h <= 70 && mx - mn > 60) ? [[246, 241, 228], [205, 198, 182], [140, 133, 120]] : [[242, 210, 122], [217, 164, 65], [156, 106, 34]];
  }
  function lut(o) { const m = new Map(); for (const [k, src] of Object.entries(SRC)) if (o[k]) src.forEach((s, i) => m.set(parseInt(s, 16), o[k][Math.min(i, o[k].length - 1)])); return m; }
  function paint(x, im, m, hideTop) {
    const w = im.width, h = im.height, c = document.createElement('canvas'); c.width = w; c.height = h; const cx = c.getContext('2d'); cx.drawImage(im, 0, 0);
    const d = cx.getImageData(0, 0, w, h), a = d.data;
    for (let i = 0; i < a.length; i += 4) { if (!a[i + 3]) continue; if (hideTop && (i >> 2) / w < hideTop) { a[i + 3] = 0; continue; } const t = m.get(a[i] << 16 | a[i + 1] << 8 | a[i + 2]); if (t) { a[i] = t[0]; a[i + 1] = t[1]; a[i + 2] = t[2]; } }
    cx.putImageData(d, 0, 0); x.drawImage(c, 0, 0);
  }

  // ---------- 선수 외형 ----------
  G.lookOf = function (p) {
    if (p.look) return p.look;
    const r = rngOf('look:' + p.id), pick = n => Math.floor(r() * n), wpick = w => { let s = r() * w.reduce((a, b) => a + b, 0); for (let i = 0; i < w.length; i++) if ((s -= w[i]) < 0) return i; return 0; };
    const b = wpick([30, 45, 25]), h = pick(20), f = pick(10), g = r() < 0.22 ? pick(4) : -1; let a = r() < 0.38 ? pick(8) : -1;
    if ((a === 1 || a === 3) && (h === 7 || h === 17)) a = 0; // 모자·비니는 올림머리와 겹침 → 헤드셋
    return { b, h, f, g, a, sk: wpick([22, 30, 20, 16, 12]), hc: wpick(HAIR_W) };
  };
  const uniOf = t => t ? hash('uni:' + t.id) % 4 : 3; // 구단마다 유니폼 하나(자유계약은 트레이닝복)
  const pcache = new Map();
  G.playerCanvas = function (p, dir = 'f') {
    if (!ready) return null;
    const t = p.teamId && G.__app && G.__app.st && G.team ? G.team(G.__app.st, p.teamId) : null, L = G.lookOf(p), col = t ? t.color : '#7d8592';
    const key = p.id + dir + col + (t ? t.id : '') + JSON.stringify(L); let c = pcache.get(key); if (c) return c;
    // 유니폼 보조색 = 구단 색의 짙은 톤(후드·트레이닝복은 보조색이 몸판이라 금색이면 구단 색이 안 보임). 문장 보조색(금·크림)과 다름
    const tr = teamRamp(col), dk = tr.map(c => mix(c, [24, 26, 38], 0.3));
    const m = lut({ pri: tr, sec: t ? dk : [[150, 150, 160], [112, 112, 122], [78, 78, 88]], hair: HAIRS[L.hc].map(hex), skin: SKINS[L.sk].map(hex) });
    const W = dir === 'f' ? 48 : 32, H = dir === 'f' ? 64 : 40, sub = L.b === 0 ? 'slim/' : L.b === 2 ? 'broad/' : '', hat = L.a === 1 || L.a === 3;
    c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
    const I = k => imgs['p/' + k];
    const parts = [[I(`body_${dir}_${L.b}`)], [I(`${sub}uniform_${dir}_${uniOf(t)}`)], [I(`hair_${dir}_${L.h}`), hat ? (dir === 'f' ? 14 : 10) : 0]];
    if (dir === 'f') { parts.push([I(`face_${L.f}`)]); if (L.g >= 0) parts.push([I(`glasses_${L.g}`)]); }
    if (L.a >= 0) parts.push([I(`acc_${dir}_${L.a}`)]);
    for (const [im, top] of parts) if (im) paint(x, im, m, top || 0);
    if (pcache.size > 600) pcache.clear(); pcache.set(key, c); return c;
  };
  const ucache = new Map();
  // 초상(앞모습 위 48행) 또는 전신 → 데이터 URL(정수 배율은 CSS image-rendering:pixelated 로)
  G.playerPic = function (p, kind = 'por') {
    const c = G.playerCanvas(p, kind === 'back' ? 'b' : 'f'); if (!c) return null;
    const key = c.__k || (c.__k = Math.random().toString(36).slice(2)); const k2 = key + kind; let u = ucache.get(k2); if (u) return u;
    if (kind === 'por' || kind === 'face') { const [sx, sy, n] = kind === 'face' ? [8, 6, 32] : [0, 0, 48]; const o = document.createElement('canvas'); o.width = o.height = n; o.getContext('2d').drawImage(c, sx, sy, n, n, 0, 0, n, n); u = o.toDataURL(); } else u = c.toDataURL();
    if (ucache.size > 1200) ucache.clear(); ucache.set(k2, u); return u;
  };

  // ---------- 구단 문장 ----------
  G.emblemOf = function (t) {
    if (t.emblem && t.emblem !== 'letter') return t.emblem;
    if (t.emblem === 'letter') return null;
    const nm = (t.name || '').trim(); const e = EMB.find(([, ko]) => nm.endsWith(' ' + ko) || nm === ko);
    if (e) return e[0];
    if (t.human && (t.mark || '').trim()) return null; // 문장 글자를 직접 고른 예전 구단은 글자 문장 그대로
    return EMB[hash('emb:' + nm) % EMB.length][0];
  };
  const ccache = new Map();
  G.crestDataUrl = function (t, size = 48, bare = false) { // bare: 틀 없이 상징만(고르기 칸 등)
    if (!ready || !t) return null;
    const e = G.emblemOf(t); if (!e) return null;
    const css = Math.max(8, Math.round(size)); // 보이는 크기(CSS) → 실제 화면 점 수로 만든다(운영 화면 확대·고해상도에서 흐려지지 않게)
    size = Math.max(8, Math.round(css * Math.min(4, (G.uiZoom ? G.uiZoom() : 1) * (window.devicePixelRatio || 1))));
    const small = bare || size <= 40, shape = t.shape || 'shield', col = t.color || '#8a8a8a', key = e + col + shape + size + (small ? 's' : ''); let u = ccache.get(key); if (u) return u;
    // 12-14 2차 피드백: 같은 팀색 방패 위 같은 팀색 상징이 묻히고(빨강 위 빨강), 검정·남색 구단은 상징이 어두운 화면에 묻혔다.
    // 상징 = 팀색(어두운 색이면 밝게 올림) + 금/크림, 틀 = 테두리 팀색 + 안쪽은 팀색을 아주 짙게(상징이 늘 떠 보이게)
    const tr = teamRamp(col), lum = (c => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2])(hex(col)), sym = lum < 90 ? tr.map(c => mix(c, [236, 238, 246], 0.55)) : tr;
    const m = lut({ pri: sym, sec: secRamp(col) }), mf = lut({ pri: [tr[0], tr[1], mix(tr[1], [14, 16, 26], 0.74)], sec: secRamp(col) });
    const c = document.createElement('canvas');
    if (small) { c.width = c.height = 32; const im = imgs[`c/32/crest_${e}`]; if (!im) return null; paint(c.getContext('2d'), im, m); }
    else { c.width = c.height = 128; const x = c.getContext('2d'), fr = imgs[`c/128/crest_frame_${shape}`], im = imgs[`c/64/crest_${e}`]; if (!im) return null;
      if (fr) paint(x, fr, mf); const o = document.createElement('canvas'); o.width = o.height = 64; paint(o.getContext('2d'), im, m); x.drawImage(o, 32, 31); }
    let out = c; // 화면 크기로 미리 줄여 둔다(그림은 모두 pixelated 라 브라우저 축소는 점이 빠짐). 정수 배 확대는 최근접, 축소는 부드럽게
    if (size !== c.width) { out = document.createElement('canvas'); out.width = out.height = size; const ox = out.getContext('2d');
      if (size > c.width && size % c.width === 0) ox.imageSmoothingEnabled = false; else { ox.imageSmoothingEnabled = true; ox.imageSmoothingQuality = 'high'; }
      ox.drawImage(c, 0, 0, size, size); }
    u = out.toDataURL(); if (ccache.size > 800) ccache.clear(); ccache.set(key, u); return u;
  };
})();
