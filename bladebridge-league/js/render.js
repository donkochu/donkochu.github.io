// 캔버스 렌더러: Sim 상태를 도트 화풍으로 그린다 (Sim 로직과 분리, 연출 전용)
// 전장은 절반 해상도 버퍼에 그린 뒤 2배 최근접 확대 → 모든 그래픽이 같은 픽셀 격자를 공유
(function (G) {
  const ROLE_COLOR = { TANK: '#8d9097', FIGHTER: '#d2884a', ASSASSIN: '#a873b3', MARKSMAN: '#8fb85a', MAGE: '#5a8ed6', SUPPORT: '#e2c66a' };
  G.ROLE_COLOR = ROLE_COLOR;
  const PX = 2, PAD = 20;
  G.PIXEL_FONT = '"Galmuri11", "Galmuri9", monospace';
  G.SETTINGS = G.SETTINGS || { speed: 2, shake: true, flash: true, nums: true, names: true, sound: true, vol: 0.6 };
  const SET = () => G.SETTINGS;

  // ---------- 영웅 초상화 ----------
  G.HERO_IMG_DIR = G.HERO_IMG_DIR || 'img/heroes/';
  const heroImgs = {};
  G.heroImg = function (id) {
    let im = heroImgs[id];
    if (!im) {
      if (typeof Image === 'undefined') return null;
      im = heroImgs[id] = new Image();
      im.onerror = () => { im.failed = true; };
      im.src = G.HERO_IMG_DIR + id + '.webp';
    }
    return im.complete && !im.failed && im.naturalWidth ? im : null;
  };
  if (G.HEROES && typeof Image !== 'undefined') G.HEROES.forEach(h => G.heroImg(h.id));
  // 전투 전신 스프라이트(있으면 사용): img/units/<id>.png, 프레임 24x32, [대기 2][걷기 4] 가로 배치. 1프레임만 있어도 됨
  const unitImgs = {};
  G.unitImg = function (id) {
    if (typeof Image === 'undefined') return null;
    let im = unitImgs[id];
    if (!im) { im = unitImgs[id] = new Image(); im.onerror = () => { im.failed = true; }; im.src = (G.UNIT_IMG_DIR || 'img/units/') + id + '.png'; }
    return im.complete && !im.failed && im.naturalWidth ? im : null;
  };
  const whiteCache = new Map();
  function whiteOf(im) { // 타격 번쩍임용 흰 실루엣
    let c = whiteCache.get(im); if (c) return c;
    c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; const x = c.getContext('2d');
    x.drawImage(im, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    whiteCache.set(im, c); return c;
  }

  // ---------- 색 도구 ----------
  function rgb(hex) { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
  function hexA(hex, a) { const [r, g, b] = rgb(hex); return `rgba(${r},${g},${b},${a})`; }
  function shade(hex, f) { // f<1 어둡게, f>1 밝게
    const c = rgb(hex).map(v => Math.max(0, Math.min(255, Math.round(f >= 1 ? v + (255 - v) * (f - 1) : v * f))));
    return `rgb(${c[0]},${c[1]},${c[2]})`;
  }
  function mix(a, b, t) { const x = rgb(a), y = rgb(b); return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * t)).join(',')})`; }
  G.hexA = hexA;

  // 작은 결정론 난수 (배경 굽기용)
  function prng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function mk(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.imageSmoothingEnabled = false; return [c, x]; }

  // ---------- 배경 굽기 ----------
  const bgCache = {};
  function bakeBg(colors) {
    const key = colors.join();
    if (bgCache[key]) return bgCache[key];
    const { W, H, CY, HALF } = G.MAP;
    const BW = W / PX, BH = (H + PAD * 2) / PX;
    const [c, x] = mk(BW, BH);
    const r = prng(7);
    const top = Math.round((CY - HALF - 8 + PAD) / PX), bot = Math.round((CY + HALF + 8 + PAD) / PX);
    // 심연: 위아래로 어두운 띠 + 디더
    const bands = ['#0c0a10', '#110e16', '#16121c', '#1b1622'];
    for (let y = 0; y < BH; y++) {
      const d = y < top ? y / top : (BH - y) / (BH - bot);
      const bi = Math.max(0, Math.min(3, Math.floor((1 - d) * 4)));
      x.fillStyle = bands[bi]; x.fillRect(0, y, BW, 1);
      if (bi < 3) { x.fillStyle = bands[bi + 1]; for (let i = (y % 2); i < BW; i += 2) if ((1 - d) * 4 % 1 > 0.5) x.fillRect(i, y, 1, 1); }
    }
    // 먼 바위 기둥 실루엣
    for (let i = 0; i < 26; i++) {
      const px = Math.floor(r() * BW), w = 3 + Math.floor(r() * 7), up = r() < 0.5;
      const hgt = 6 + Math.floor(r() * (up ? top - 4 : BH - bot - 4));
      x.fillStyle = r() < 0.5 ? '#1f1a27' : '#241e2c';
      if (up) x.fillRect(px, 0, w, hgt); else x.fillRect(px, BH - hgt, w, hgt);
      x.fillStyle = '#2b2433'; if (up) x.fillRect(px, hgt - 1, w, 1); else x.fillRect(px, BH - hgt, 1, hgt);
    }
    // 다리 돌바닥
    const stones = ['#4a423b', '#524840', '#443d37', '#574d44', '#4e463e'];
    for (let y = top; y < bot; y += 5) {
      let px = -Math.floor(r() * 8);
      while (px < BW) {
        const w = 6 + Math.floor(r() * 6);
        x.fillStyle = stones[Math.floor(r() * stones.length)]; x.fillRect(px, y, w, 5);
        x.fillStyle = 'rgba(255,240,220,0.07)'; x.fillRect(px, y, w, 1);
        x.fillStyle = '#2f2a26'; x.fillRect(px + w - 1, y, 1, 5); x.fillRect(px, y + 4, w, 1);
        if (r() < 0.06) { x.fillStyle = '#35302b'; x.fillRect(px + 2, y + 1, 1, 2); x.fillRect(px + 3, y + 2, 2, 1); }
        if (r() < 0.05 && (y < top + 8 || y > bot - 12)) { x.fillStyle = r() < 0.5 ? '#4f6b3a' : '#5d7a43'; x.fillRect(px + 1, y + 1, 2 + Math.floor(r() * 3), 2); }
        px += w;
      }
    }
    // 가운데 닳은 길
    for (let y = top + 10; y < bot - 10; y++) for (let i = (y % 2); i < BW; i += 2) if (r() < 0.18) { x.fillStyle = 'rgba(255,235,200,0.05)'; x.fillRect(i, y, 1, 1); }
    // 위 가장자리 턱 + 난간
    x.fillStyle = '#6b5f52'; x.fillRect(0, top, BW, 2); x.fillStyle = '#857565'; x.fillRect(0, top, BW, 1);
    x.fillStyle = '#5a4a3a'; x.fillRect(0, top - 4, BW, 1);
    for (let i = 4; i < BW; i += 14) { x.fillStyle = '#7a6a56'; x.fillRect(i, top - 6, 2, 6); x.fillStyle = '#9a8870'; x.fillRect(i, top - 7, 2, 1); }
    // 아래 가장자리 턱 + 그림자 + 매달린 쇠사슬
    x.fillStyle = '#6b5f52'; x.fillRect(0, bot - 2, BW, 2); x.fillStyle = '#3a332d'; x.fillRect(0, bot - 1, BW, 1);
    x.fillStyle = '#060508'; x.fillRect(0, bot, BW, 3);
    for (let i = 10; i < BW; i += 37) { const len = 3 + Math.floor(r() * 6); x.fillStyle = '#3a3440'; for (let k = 0; k < len; k++) x.fillRect(i + (k % 2), bot + 3 + k, 1, 1); }
    // 진영 광장
    for (let t = 0; t < 2; t++) {
      const x0 = t === 0 ? 0 : BW - 72, col = colors[t];
      for (let yy = top + 2; yy < bot - 2; yy += 8) for (let xx = x0; xx < x0 + 72; xx += 9) {
        x.fillStyle = mix('#4e463e', col, 0.12 + r() * 0.06); x.fillRect(xx, yy, 9, 8);
        x.fillStyle = '#2f2a26'; x.fillRect(xx + 8, yy, 1, 8); x.fillRect(xx, yy + 7, 9, 1);
      }
      // 우물 문양
      const cx = t === 0 ? 30 : BW - 30, cy = (CY + PAD) / PX;
      x.fillStyle = hexA(col, 0.35);
      for (let a = 0; a < 64; a++) { const an = a / 64 * Math.PI * 2; x.fillRect(Math.round(cx + Math.cos(an) * 16), Math.round(cy + Math.sin(an) * 16), 1, 1); }
      for (let a = 0; a < 6; a++) { const an = a / 6 * Math.PI * 2; x.fillRect(Math.round(cx + Math.cos(an) * 11) - 1, Math.round(cy + Math.sin(an) * 11) - 1, 2, 2); }
    }
    return (bgCache[key] = c);
  }

  // ---------- 스프라이트 (버퍼 좌표, fillRect만 사용) ----------
  function tower(x, cx, by, col, pct, vul, now) {
    const X = Math.round(cx), B = Math.round(by);
    x.fillStyle = 'rgba(0,0,0,0.45)'; x.fillRect(X - 8, B + 1, 16, 2);
    x.fillStyle = '#5f564c'; x.fillRect(X - 6, B - 20, 12, 21);
    x.fillStyle = '#4a423a'; x.fillRect(X + 2, B - 20, 4, 21);
    x.fillStyle = '#756a5d'; x.fillRect(X - 6, B - 20, 2, 21);
    x.fillStyle = '#3c352f'; for (let yy = B - 16; yy < B; yy += 4) x.fillRect(X - 6, yy, 12, 1);
    x.fillStyle = '#6b6053'; x.fillRect(X - 8, B - 24, 16, 4);
    for (let i = -8; i < 8; i += 4) { x.fillStyle = '#7d7163'; x.fillRect(X + i, B - 26, 2, 2); }
    // 창 불빛
    const fl = 0.75 + 0.25 * Math.sin(now / 180 + cx);
    x.fillStyle = hexA(col, fl); x.fillRect(X - 1, B - 15, 2, 4);
    x.fillStyle = 'rgba(255,255,255,0.6)'; x.fillRect(X - 1, B - 15, 1, 1);
    // 깃발
    const wv = Math.round(Math.sin(now / 250 + cx) * 1);
    x.fillStyle = '#3a2f26'; x.fillRect(X + 6, B - 32, 1, 9);
    x.fillStyle = col; x.fillRect(X + 7, B - 32, 5, 3); x.fillRect(X + 7, B - 29, 4 + wv, 1);
    x.fillStyle = shade(col, 0.6); x.fillRect(X + 7, B - 30, 5, 1);
    if (!vul) { // 무적: 엷은 보호막 점선
      x.fillStyle = 'rgba(230,230,255,0.25)';
      for (let a = 0; a < 40; a++) { if (a % 2) continue; const an = a / 40 * Math.PI * 2; x.fillRect(Math.round(X + Math.cos(an) * 11), Math.round(B - 12 + Math.sin(an) * 15), 1, 1); }
    }
    hpBar(x, X - 9, B - 37, 18, pct, col, 0, 2);
  }
  function core(x, cx, by, col, pct, vul, now) {
    const X = Math.round(cx), B = Math.round(by) + 6;
    const pulse = Math.sin(now / 300) * 0.5 + 0.5;
    x.fillStyle = 'rgba(0,0,0,0.45)'; x.fillRect(X - 12, B + 1, 24, 2);
    x.fillStyle = '#5f564c'; x.fillRect(X - 11, B - 5, 22, 6); x.fillStyle = '#756a5d'; x.fillRect(X - 11, B - 5, 22, 1);
    x.fillStyle = '#4a423a'; x.fillRect(X - 9, B - 8, 18, 3);
    // 빛무리
    x.fillStyle = hexA(col, 0.10 + pulse * 0.12);
    for (let a = 0; a < 48; a++) { const an = a / 48 * Math.PI * 2; x.fillRect(Math.round(X + Math.cos(an) * (13 + pulse * 2)), Math.round(B - 20 + Math.sin(an) * (13 + pulse * 2)), 1, 1); }
    // 결정
    const fy = Math.round(Math.sin(now / 400) * 1.5);
    const rows = [1, 3, 5, 7, 7, 9, 9, 9, 7, 7, 5, 5, 3, 3, 1];
    rows.forEach((w, i) => { x.fillStyle = i < 6 ? shade(col, 1.25) : col; x.fillRect(X - (w >> 1), B - 28 + i + fy, w, 1); });
    x.fillStyle = shade(col, 0.6); rows.forEach((w, i) => { if (w > 2) x.fillRect(X + (w >> 1) - 1, B - 28 + i + fy, 1, 1); });
    x.fillStyle = 'rgba(255,255,255,0.85)'; x.fillRect(X - 2, B - 24 + fy, 1, 3); x.fillRect(X - 1, B - 25 + fy, 1, 1);
    if (!vul) { x.fillStyle = 'rgba(230,230,255,0.25)'; for (let a = 0; a < 48; a += 2) { const an = a / 48 * Math.PI * 2; x.fillRect(Math.round(X + Math.cos(an) * 16), Math.round(B - 16 + Math.sin(an) * 18), 1, 1); } }
    hpBar(x, X - 12, B - 36, 24, pct, col, 0, 2);
  }
  function rubble(x, cx, by, big) {
    const X = Math.round(cx), B = Math.round(by) + (big ? 6 : 0), r = prng(cx | 0);
    for (let i = 0; i < (big ? 16 : 11); i++) { x.fillStyle = r() < 0.5 ? '#4a423a' : '#5f564c'; const w = 2 + Math.floor(r() * 3); x.fillRect(X - 8 + Math.floor(r() * 16), B - Math.floor(r() * 5) - 1, w, 2); }
    x.fillStyle = '#2b2622'; x.fillRect(X - 9, B, 18, 1);
  }
  function minion(x, m, bx, by, col, now) {
    const X = Math.round(bx), Y = Math.round(by), step = Math.floor(now / 160 + m.id) % 2;
    x.fillStyle = 'rgba(0,0,0,0.4)'; x.fillRect(X - 2, Y + 3, 5, 1);
    x.fillStyle = shade(col, 0.55); x.fillRect(X - 2, Y - 1, 4, 3);
    x.fillStyle = '#2a2420'; x.fillRect(X - 2 + step, Y + 2, 1, 1); x.fillRect(X + 1 - step, Y + 2, 1, 1);
    x.fillStyle = col; x.fillRect(X - 2, Y - 4, 4, 3);
    x.fillStyle = '#e8d2b0'; x.fillRect(X - 1, Y - 2, 2, 1);
    if (m.ranged) { x.fillStyle = '#6d5a44'; x.fillRect(X + 2, Y - 5, 1, 6); x.fillStyle = shade(col, 1.4); x.fillRect(X + 2, Y - 6, 1, 1); }
    else { x.fillStyle = '#b9b2a8'; x.fillRect(X + 2, Y - 2, 2, 1); }
    if (m.hitT != null && m.hitT === m._lastTick) { x.fillStyle = 'rgba(255,255,255,0.7)'; x.fillRect(X - 2, Y - 4, 4, 6); }
  }
  // 3x5 도트 숫자 (버퍼 좌표). k=2면 두 배 굵기
  const DIG = ['111101101101111', '010110010010111', '111001111100111', '111001111001111', '101101111001001', '111100111001111', '111100111101111', '111001001010010', '111101111101111', '111101111001111'];
  function pixNum(x, s, cx, cy, col, k = 1) {
    const w = s.length * 4 * k - k, X0 = Math.round(cx - w / 2), Y0 = Math.round(cy);
    for (const pass of [0, 1]) {
      x.fillStyle = pass ? col : '#0b0a0c';
      for (let i = 0; i < s.length; i++) { const g = DIG[+s[i]]; if (!g) continue;
        for (let p = 0; p < 15; p++) if (g[p] === '1') { const px = X0 + i * 4 * k + (p % 3) * k, py = Y0 + Math.floor(p / 3) * k;
          if (pass) x.fillRect(px, py, k, k); else x.fillRect(px - 1, py - 1, k + 2, k + 2); } }
    }
  }
  // 미니맵: 전체 다리와 현재 화면 범위 (화면 좌표, 아래 심연 띠 위)
  function minimap(ctx, sim, colors, list, camL, VW, BW, now) {
    const cw = ctx.canvas.width, ch = ctx.canvas.height, MW = 300, MH = 14, X0 = Math.round(cw / 2 - MW / 2), Y0 = ch - MH - 10, k = MW / BW;
    ctx.fillStyle = 'rgba(11,10,12,0.85)'; ctx.fillRect(X0 - 4, Y0 - 4, MW + 8, MH + 8);
    ctx.fillStyle = '#3a332d'; ctx.fillRect(X0, Y0 + MH / 2 - 1, MW, 2);
    for (const s of sim.units) if (s.type === 'struct') {
      const X = Math.round(X0 + s.x / PX * k); ctx.fillStyle = s.alive ? colors[s.team] : '#4a423a';
      const w = s.kind === 'core' ? 6 : 4; ctx.fillRect(X - w / 2, Y0 + MH / 2 - w / 2, w, w);
    }
    for (const { u, bx } of list) {
      const X = Math.round(X0 + bx * k), w = u.type === 'hero' ? 3 : 1;
      ctx.fillStyle = u.type === 'hero' ? colors[u.team] : G.hexA(colors[u.team], 0.6);
      ctx.fillRect(X - 1, Y0 + (u.type === 'hero' ? 2 + (u.id % 3) * 3 : MH / 2), w, w);
    }
    ctx.strokeStyle = '#ece6d8'; ctx.lineWidth = 1; ctx.strokeRect(Math.round(X0 + camL * k) + 0.5, Y0 - 1.5, Math.round(VW * k) - 1, MH + 3);
  }
  function hpBar(x, X, Y, w, pct, col, sh = 0, h = 2) {
    X = Math.round(X); Y = Math.round(Y);
    x.fillStyle = '#0b0a0c'; x.fillRect(X - 1, Y - 1, w + 2, h + 2);
    x.fillStyle = '#2a2622'; x.fillRect(X, Y, w, h);
    const f = Math.max(0, Math.round(w * Math.min(1, pct)));
    x.fillStyle = col; x.fillRect(X, Y, f, h);
    x.fillStyle = 'rgba(255,255,255,0.35)'; x.fillRect(X, Y, f, 1);
    if (sh > 0) { x.fillStyle = '#e6eef5'; x.fillRect(X + f, Y, Math.min(w - f + 2, Math.round(w * sh)), h); }
  }

  // ---------- 연출 상태 ----------
  // UI가 경기마다 하나 만든다. 이벤트(킬·포탑·스킬·피해)를 받아 파티클, 흔들림, 숫자, 배너로 바꿈
  G.newMatchFx = function () {
    return { parts: [], nums: [], banners: [], shake: 0, flash: 0, pos: new Map(), lastTick: -1, slowUntil: 0, structs: null, t0: performance.now(), kills: [] };
  };
  const BANNER = { 1: null, 2: '더블 킬', 3: '트리플 킬', 4: '쿼드라 킬', 5: '펜타 킬' };
  function burst(F, x, y, col, n, sp = 1, life = 500) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = (0.3 + Math.random() * 1.2) * sp;
      F.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.6 * sp, g: 0.04, life, max: life, col, s: Math.random() < 0.3 ? 2 : 1 });
    }
  }
  // 스킬 효과: 글자 대신 종류별 모양 (회복=초록 십자, 보호막=금빛 고리, 강화=위로 솟는 불꽃, 범위=충격파, 돌진=잔상, 단일=섬광)
  function skillFx(F, e, bx, by, col, now) {
    const k = e.sk; F.rings = F.rings || [];
    if (k === 'heal' || k === 'teamheal') { for (let i = 0; i < (k === 'teamheal' ? 14 : 8); i++) F.parts.push({ x: bx + (Math.random() - 0.5) * (k === 'teamheal' ? 40 : 14), y: by - 4 - Math.random() * 10, vx: 0, vy: -0.35, g: 0, life: 700, max: 700, col: '#8fd16a', s: 2, plus: true }); if (k === 'teamheal') F.rings.push({ x: bx, y: by, r0: 4, r1: 34, col: '#8fd16a', born: now, dur: 450 }); }
    else if (k === 'shield' || k === 'teamshield') F.rings.push({ x: bx, y: by - 6, r0: 9, r1: k === 'teamshield' ? 30 : 11, col: '#f2c14e', born: now, dur: 600, hold: true });
    else if (k === 'rally' || k === 'haste') { for (let i = 0; i < 12; i++) F.parts.push({ x: bx + (Math.random() - 0.5) * 16, y: by, vx: 0, vy: -0.6 - Math.random() * 0.6, g: 0, life: 500, max: 500, col: i % 2 ? '#ff7a2a' : '#ffd34d', s: 1 }); if (k === 'rally') F.rings.push({ x: bx, y: by, r0: 6, r1: 30, col: '#ff7a2a', born: now, dur: 400 }); }
    else if (k === 'aoe' || k === 'aoestun' || k === 'spin' || k === 'drain') { F.rings.push({ x: bx, y: by - 2, r0: 3, r1: 26, col: '#ffffff', born: now, dur: 260 }); burst(F, bx, by - 4, col, 10, 1.2, 350); if (k === 'drain') burst(F, bx, by - 4, '#c03a5a', 8, 0.6, 400); }
    else if (k === 'dash' || k === 'blink' || k === 'hook') { const dir = e.team === 0 ? 1 : -1; for (let i = 0; i < 10; i++) F.parts.push({ x: bx - dir * i * 2.5, y: by - 6 + (Math.random() - 0.5) * 8, vx: -dir * 0.3, vy: 0, g: 0, life: 260, max: 260, col: i % 3 ? col : '#ffffff', s: 2 }); }
    else { F.rings.push({ x: bx, y: by - 8, r0: 1, r1: 9, col: '#fff4d8', born: now, dur: 200 }); burst(F, bx, by - 8, '#fff4d8', 6, 0.9, 250); }
  }
  function consume(F, sim, colors, now) {
    const evs = sim.events.splice(0), snd = F.sfx && G.SFX ? G.SFX.play : () => {};
    for (const e of evs) {
      const bx = e.x / PX, by = (e.y + PAD) / PX;
      if (e.k === 'dmg') {
        if (SET().nums) F.nums.push({ x: e.x, y: e.y - 18, v: e.v, col: e.v >= 180 ? '#ffd34d' : '#ffffff', born: now, big: e.v >= 180 });
        burst(F, bx, by - 4, '#fff6d8', 3, 0.8, 220); snd(e.v >= 180 ? 'crit' : 'hit');
      } else if (e.k === 'kill') {
        burst(F, bx, by - 4, colors[1 - e.team], 18, 1.4, 700); burst(F, bx, by - 4, '#ffffff', 8, 1, 400);
        F.ghosts = F.ghosts || []; F.ghosts.push({ id: e.victim, x: bx, y: by, flip: e.team === 0, born: now });
        if (SET().shake) F.shake = Math.max(F.shake, 4);
        F.kills.push({ e, born: now });
        if (F.kills.length > 5) F.kills.shift();
        let txt = null, sub = `${e.kname} ▸ ${e.vname}`;
        if (e.ace) txt = '전멸';
        else if (BANNER[Math.min(5, e.multi)]) txt = BANNER[Math.min(5, e.multi)];
        else if (e.first) txt = '첫 킬';
        if (txt) F.banners.push({ txt, sub, col: colors[e.team], born: now, dur: 1700 });
        if (e.ace) F.slowUntil = now + 900;
        snd(e.ace || e.multi >= 2 ? 'multi' : 'kill');
      } else if (e.k === 'struct') {
        const big = e.kind === 'core';
        burst(F, bx, by - 10, '#8a7d6c', big ? 60 : 34, big ? 2.4 : 1.7, big ? 1400 : 900);
        burst(F, bx, by - 10, '#ffb347', big ? 40 : 18, big ? 2 : 1.3, 700);
        if (SET().shake) F.shake = Math.max(F.shake, big ? 12 : 7);
        if (SET().flash) F.flash = big ? 1 : 0.35;
        if (big) F.slowUntil = now + 1600;
        F.focus = { x: bx, until: now + (big ? 2400 : 1200) }; snd(big ? 'core' : 'tower');
        F.banners.push({ txt: big ? '코어 파괴' : e.kind === 'inner' ? '2차 포탑 파괴' : '1차 포탑 파괴', sub: sim.teams[e.team].spec.name, col: colors[e.team], born: now, dur: big ? 2600 : 1500 });
      } else if (e.k === 'skill') {
        snd('skill'); skillFx(F, e, bx, by, colors[e.team], now);
      }
    }
  }

  // ---------- 메인 그리기 ----------
  // opts: { fx: G.newMatchFx(), alpha: 0~1 틱 사이 보간, now, intro: {a,b,until}, outro: {winner, text} }
  G.drawSim = function (ctx, sim, colors, opts = {}) {
    const { W, H } = G.MAP;
    const now = opts.now || performance.now();
    const F = opts.fx || (sim._fx = sim._fx || G.newMatchFx());
    const BW = W / PX, BH = (H + PAD * 2) / PX;
    if (!F.buf) { [F.buf, F.bx] = mk(BW, BH); }
    if (!F.structs) F.structs = sim.units.filter(u => u.type === 'struct');
    const x = F.bx;
    // 틱 사이 보간용 위치 기록
    if (sim.tick !== F.lastTick) {
      for (const u of sim.units) { if (u.type === 'struct') continue; const p = F.pos.get(u.id); F.pos.set(u.id, { px: p && sim.tick - F.lastTick === 1 ? p.x : u.x, py: p && sim.tick - F.lastTick === 1 ? p.y : u.y, x: u.x, y: u.y }); u._lastTick = sim.tick; }
      F.lastTick = sim.tick;
    }
    const al = Math.max(0, Math.min(1, opts.alpha ?? 1));
    const P = u => { const p = F.pos.get(u.id); if (!p || Math.abs(p.x - p.px) > 60) return [u.x / PX, (u.y + PAD) / PX]; return [(p.px + (p.x - p.px) * al) / PX, (p.py + (p.y - p.py) * al + PAD) / PX]; };
    consume(F, sim, colors, now);

    x.drawImage(bakeBg(colors), 0, 0);
    // 안개 띠 (움직임)
    for (let i = 0; i < 3; i++) {
      const yy = i === 0 ? 8 : i === 1 ? BH - 10 : BH - 5, off = ((now / (60 + i * 30)) % BW);
      x.fillStyle = 'rgba(120,110,150,0.06)';
      for (let k = -1; k < 2; k++) x.fillRect(Math.round(off + k * BW - 40), yy, 160, 2);
    }
    // 횃불(난간 기둥 위)과 빛 웅덩이
    const topY = Math.round((G.MAP.CY - G.MAP.HALF - 8 + PAD) / PX);
    for (let tx = 46; tx < BW - 40; tx += 84) {
      const fl = Math.floor(now / 90 + tx) % 3;
      x.fillStyle = 'rgba(255,150,60,0.07)';
      for (let r2 = 0; r2 < 3; r2++) { const rr = 10 + r2 * 6 + (fl === 1 ? 1 : 0); for (let dy = 0; dy < rr; dy += 2) for (let dx = -rr; dx <= rr; dx += 2) if (dx * dx + dy * dy * 3 < rr * rr && ((dx + dy) & 2)) x.fillRect(tx + dx, topY + 1 + dy, 1, 1); }
      x.fillStyle = '#4a3a2a'; x.fillRect(tx, topY - 9, 2, 9);
      x.fillStyle = '#ff7a2a'; x.fillRect(tx - (fl === 2 ? 1 : 0), topY - 12, 3, 3);
      x.fillStyle = '#ffd34d'; x.fillRect(tx + (fl === 0 ? 1 : 0), topY - 13 + (fl === 1 ? 1 : 0), 1, 2);
      x.fillStyle = 'rgba(255,240,200,0.9)'; x.fillRect(tx + 1, topY - 11, 1, 1);
    }
    // 진영 깃발 (광장)
    for (let t = 0; t < 2; t++) {
      const fx0 = t === 0 ? 62 : BW - 64, fy0 = topY + 6, col = colors[t];
      x.fillStyle = '#3a2f26'; x.fillRect(fx0, fy0, 1, 22);
      for (let i = 0; i < 10; i++) { const w = Math.round(Math.sin(now / 220 + i * 0.6) * 1.2); x.fillStyle = i % 4 === 3 ? shade(col, 0.7) : col; x.fillRect(fx0 + (t ? -1 - 7 : 1) + (t ? -w : w), fy0 + 1 + i, 7, 1); }
      x.fillStyle = 'rgba(255,255,255,0.8)'; x.fillRect(fx0 + (t ? -5 : 4), fy0 + 4, 2, 2);
    }
    // 심연 불씨 (천천히 떠오름)
    F.amb = F.amb || Array.from({ length: 26 }, (_, i) => ({ x: Math.random() * BW, y: Math.random() * BH, v: 0.05 + Math.random() * 0.12, c: i % 3 ? '#ff8a3a' : '#6fd3c8' }));
    for (const e of F.amb) {
      e.y -= e.v; if (e.y < 0) { e.y = BH; e.x = Math.random() * BW; }
      const inBridge = e.y > topY - 2 && e.y < Math.round((G.MAP.CY + G.MAP.HALF + 8 + PAD) / PX) + 2; if (inBridge) continue;
      x.fillStyle = e.c; x.globalAlpha = 0.35 + 0.35 * Math.sin(now / 300 + e.x); x.fillRect(Math.round(e.x + Math.sin(now / 900 + e.y) * 2), Math.round(e.y), 1, 1); x.globalAlpha = 1;
    }
    // 구조물 (y 순)
    for (const s of F.structs) {
      const bx = s.x / PX, by = (s.y + PAD) / PX + 8;
      if (!s.alive) { rubble(x, bx, by, s.kind === 'core'); continue; }
      const vul = sim.vulnerable(s);
      if (s.kind === 'core') core(x, bx, by, colors[s.team], s.hp / s.maxHp, vul, now);
      else tower(x, bx, by, colors[s.team], s.hp / s.maxHp, vul, now);
      if (s.hitT === sim.tick) { x.fillStyle = 'rgba(255,255,255,0.25)'; x.fillRect(Math.round(bx) - 7, Math.round(by) - 21, 14, 22); }
    }
    // 범위 고리(아래층)
    for (const f of sim.fx) {
      if (f.kind !== 'ring') continue;
      const a = Math.min(1, f.ttl / 8), rr = f.r * (1.1 - f.ttl / 30) / PX, cx = f.x / PX, cy = (f.y + PAD) / PX;
      x.fillStyle = f.ally ? `rgba(140,255,200,${a * 0.8})` : hexA(colors[f.team], a);
      const n = Math.max(24, Math.round(rr * 4));
      for (let i = 0; i < n; i++) { const an = i / n * Math.PI * 2; x.fillRect(Math.round(cx + Math.cos(an) * rr), Math.round(cy + Math.sin(an) * rr * 0.75), 1, 1); }
      if (!f.ally) { x.fillStyle = hexA(colors[f.team], a * 0.15); x.fillRect(Math.round(cx - rr * 0.7), Math.round(cy - rr * 0.5), Math.round(rr * 1.4), Math.round(rr)); }
    }
    // 유닛: y 순서로 겹치기
    const list = sim.units.filter(u => u.alive && !u.dead && u.type !== 'struct').map(u => { const [bx, by] = P(u); return { u, bx, by }; }).sort((a, b) => a.by - b.by);
    const imgCache = F.chips || (F.chips = {});
    for (const { u, bx, by } of list) {
      if (u.type === 'minion') { minion(x, u, bx, by, colors[u.team], now); continue; }
      const h = u, c = colors[h.team], X = Math.round(bx), Y = Math.round(by);
      const moving = F.pos.get(h.id) && Math.abs(F.pos.get(h.id).x - F.pos.get(h.id).px) > 0.5;
      const bob = moving ? (Math.floor(now / 130 + h.id) % 2) : 0;
      x.fillStyle = 'rgba(0,0,0,0.45)'; x.fillRect(X - 8, Y + 8, 16, 2); x.fillRect(X - 6, Y + 10, 12, 1);
      // 초상 칩 16x16 (초상화를 14px로 줄여 버퍼 격자에 맞춤)
      const key = h.def.id;
      if (!imgCache[key]) {
        const im = G.heroImg(key);
        if (im) { const [cc, cx2] = mk(16, 16); cx2.imageSmoothingEnabled = true; const S = im.naturalWidth; cx2.drawImage(im, S * 0.1, S * 0.02, S * 0.8, S * 0.8, 0, 0, 16, 16); imgCache[key] = cc; }
      }
      const sprite = G.unitImg(h.def.id);
      if (sprite) {
        const FW = 24, FH = 32, frames = Math.max(1, Math.floor(sprite.naturalWidth / FW));
        const fi = frames >= 6 ? (moving ? 2 + Math.floor(now / 110 + h.id) % 4 : Math.floor(now / 400 + h.id) % 2) : frames >= 2 ? Math.floor(now / 400 + h.id) % Math.min(2, frames) : 0;
        const lunge = h.atkAt != null && sim.tick - h.atkAt <= 1 ? Math.sign((h.atkTx ?? X * PX) - h.x) * (h.range > 80 ? -1 : 3) : 0;
        const flip = h.team === 1, sxp = X - 12 + lunge, syp = Y + 9 - FH - (frames < 6 && moving ? (Math.floor(now / 120 + h.id) % 2) : 0) + (frames < 2 && !moving && Math.floor(now / 500 + h.id) % 2 ? 0 : 0);
        x.save(); if (flip) { x.translate(X * 2, 0); x.scale(-1, 1); }
        // 팀색 발판 고리
        x.fillStyle = hexA(c, 0.8); x.fillRect(X - 7, Y + 8, 14, 1); x.fillRect(X - 9, Y + 9, 2, 1); x.fillRect(X + 7, Y + 9, 2, 1); x.fillRect(X - 7, Y + 10, 14, 1);
        x.drawImage(sprite, fi * FW, 0, FW, FH, sxp, syp, FW, FH);
        if (h.hitT === sim.tick) { x.globalAlpha = 0.7; x.drawImage(whiteOf(sprite), fi * FW, 0, FW, FH, sxp, syp, FW, FH); x.globalAlpha = 1; }
        x.restore();
        const topS = syp + 4;
        if (h.shield > 0) { x.fillStyle = 'rgba(210,235,255,0.55)'; for (let i = 0; i < 28; i += 2) { const an = i / 28 * Math.PI * 2 + now / 300; x.fillRect(Math.round(X + Math.cos(an) * 12), Math.round(Y - 8 + Math.sin(an) * 14), 1, 1); } }
        if (h.stun > 0) { x.fillStyle = '#ffe066'; for (let i = 0; i < 3; i++) { const an = now / 160 + i * 2.1; x.fillRect(Math.round(X + Math.cos(an) * 6), Math.round(topS - 4 + Math.sin(an) * 2), 1, 1); } }
        hpBar(x, X - 10, topS - 6, 20, h.hp / h.maxHp, c, h.shield / h.maxHp, 2);
        if (h.itemLv) { x.fillStyle = '#ffd34d'; for (let i = 0; i < h.itemLv; i++) x.fillRect(X - 10 + i * 3, topS - 8, 2, 1); }
        continue;
      }
      const top = Y - 10 - bob;
      x.fillStyle = '#0b0a0c'; x.fillRect(X - 10, top - 2, 20, 20);
      x.fillStyle = c; x.fillRect(X - 9, top - 1, 18, 1); x.fillRect(X - 9, top + 16, 18, 1); x.fillRect(X - 9, top - 1, 1, 18); x.fillRect(X + 8, top - 1, 1, 18);
      if (imgCache[key]) {
        x.save(); if (h.team === 1) { x.translate(X * 2, 0); x.scale(-1, 1); } x.drawImage(imgCache[key], X - 8, top); x.restore();
      } else { x.fillStyle = ROLE_COLOR[h.def.role]; x.fillRect(X - 8, top, 16, 16); }
      x.fillStyle = ROLE_COLOR[h.def.role]; x.fillRect(X - 8, top + 14, 16, 2);
      if (h.hitT === sim.tick) { x.fillStyle = 'rgba(255,255,255,0.55)'; x.fillRect(X - 8, top, 16, 16); }
      if (h.shield > 0) { x.fillStyle = 'rgba(210,235,255,0.55)'; for (let i = 0; i < 28; i += 2) { const an = i / 28 * Math.PI * 2 + now / 300; x.fillRect(Math.round(X + Math.cos(an) * 11), Math.round(top + 7 + Math.sin(an) * 11), 1, 1); } }
      if (h.buffAtkT > 0 || h.buffAsT > 0) { x.fillStyle = 'rgba(255,140,60,0.8)'; for (let i = 0; i < 4; i++) { const k = (Math.floor(now / 90) + i * 3) % 12; x.fillRect(X - 7 + k, top + 14 - ((now / 40 + i * 7) % 16), 1, 2); } }
      if (h.stun > 0) { x.fillStyle = '#ffe066'; for (let i = 0; i < 3; i++) { const an = now / 160 + i * 2.1; x.fillRect(Math.round(X + Math.cos(an) * 6), Math.round(top - 4 + Math.sin(an) * 2), 1, 1); } }
      hpBar(x, X - 10, top - 6, 20, h.hp / h.maxHp, c, h.shield / h.maxHp, 2);
      if (h.itemLv) { x.fillStyle = '#ffd34d'; for (let i = 0; i < h.itemLv; i++) x.fillRect(X - 10 + i * 3, top - 8, 2, 1); }
    }
    // 위층 효과
    for (const f of sim.fx) {
      const a = Math.min(1, f.ttl / 6);
      if (f.kind === 'shot') {
        const t = 1 - f.ttl / 4, sx = f.x1 / PX, sy = (f.y1 + PAD) / PX - 6, ex = f.x2 / PX, ey = (f.y2 + PAD) / PX - 4;
        const px = Math.round(sx + (ex - sx) * t), py = Math.round(sy + (ey - sy) * t);
        if (f.big) { x.fillStyle = '#ff8a2a'; x.fillRect(px - 1, py - 1, 3, 3); x.fillStyle = '#ffe08a'; x.fillRect(px, py, 1, 1); x.fillStyle = 'rgba(255,120,40,0.5)'; x.fillRect(Math.round(px - (ex - sx) * 0.08), Math.round(py - (ey - sy) * 0.08), 2, 2); }
        else { x.fillStyle = shade(colors[f.team], 1.4); x.fillRect(px - 1, py, 3, 1); x.fillStyle = '#ffffff'; x.fillRect(px, py, 1, 1); }
      } else if (f.kind === 'slash') {
        const cx = Math.round(f.x / PX), cy = Math.round((f.y + PAD) / PX) - 2, s = f.big ? 6 : 3, k = 3 - Math.min(3, f.ttl);
        x.fillStyle = `rgba(255,255,255,${a})`;
        for (let i = -s; i <= s; i++) x.fillRect(cx + i, cy - Math.round(Math.sqrt(Math.max(0, s * s - i * i)) * 0.6) + k, 1, 1);
        if (f.big) { x.fillStyle = hexA(colors[f.team], a); for (let i = -s; i <= s; i++) x.fillRect(cx + i, cy - Math.round(Math.sqrt(Math.max(0, s * s - i * i)) * 0.6) + k + 1, 1, 1); }
      } else if (f.kind === 'beam') {
        const sx = f.x1 / PX, sy = (f.y1 + PAD) / PX - 6, ex = f.x2 / PX, ey = (f.y2 + PAD) / PX - 6, n = Math.max(2, Math.round(Math.hypot(ex - sx, ey - sy) / 4));
        const rr = prng(f.x1 + f.ttl * 7);
        for (let i = 0; i <= n; i++) { const t = i / n, jx = (rr() - 0.5) * 2, jy = (rr() - 0.5) * 3; x.fillStyle = hexA(colors[f.team], a); x.fillRect(Math.round(sx + (ex - sx) * t + jx) - 1, Math.round(sy + (ey - sy) * t + jy) - 1, 2, 2); x.fillStyle = `rgba(255,255,255,${a})`; x.fillRect(Math.round(sx + (ex - sx) * t + jx), Math.round(sy + (ey - sy) * t + jy), 1, 1); }
      } else if (f.kind === 'heal') {
        const cx = Math.round(f.x / PX), cy = Math.round((f.y + PAD) / PX) - 12 - (12 - f.ttl);
        x.fillStyle = `rgba(120,255,150,${a})`; x.fillRect(cx - 1, cy - 2, 2, 5); x.fillRect(cx - 3, cy, 6, 1);
      } else if (f.kind === 'shieldfx') {
        const cx = f.x / PX, cy = (f.y + PAD) / PX - 2;
        x.fillStyle = `rgba(210,240,255,${a})`; for (let i = 0; i < 32; i++) { const an = i / 32 * Math.PI * 2; x.fillRect(Math.round(cx + Math.cos(an) * 10), Math.round(cy + Math.sin(an) * 10), 1, 1); }
      }
    }
    // 쓰러지는 연출 (스프라이트가 옆으로 넘어지며 사라짐)
    if (F.ghosts) {
      F.ghosts = F.ghosts.filter(g => now - g.born < 700);
      for (const g of F.ghosts) {
        const im = G.unitImg(g.id); if (!im) continue;
        const t = (now - g.born) / 700, X = Math.round(g.x), Y = Math.round(g.y);
        x.save(); x.globalAlpha = 1 - t; x.translate(X, Y + 9); x.rotate((g.flip ? 1 : -1) * Math.min(1, t * 2.5) * Math.PI / 2); if (g.flip) x.scale(-1, 1);
        x.drawImage(im, 0, 0, 24, 32, -12, -32, 24, 32); x.restore();
      }
      x.globalAlpha = 1;
    }
    if (opts.outro && opts.outro.good && !F.confetti) {
      F.confetti = true; const cols = ['#f2c14e', '#ff7a2a', '#ffffff', colors[opts.outro.winner], '#8fd16a'];
      for (let i = 0; i < 160; i++) F.parts.push({ x: Math.random() * BW, y: -Math.random() * 40, vx: (Math.random() - 0.5) * 0.6, vy: 0.3 + Math.random() * 0.6, g: 0.004, life: 2600 + Math.random() * 1200, max: 3600, col: cols[i % cols.length], s: Math.random() < 0.5 ? 2 : 1 });
    }
    // 파티클
    const dtp = Math.min(50, now - (F.lastNow || now)); F.lastNow = now;
    F.parts = F.parts.filter(p => (p.life -= dtp) > 0);
    for (const p of F.parts) {
      p.x += p.vx * dtp / 16; p.y += p.vy * dtp / 16; p.vy += p.g * dtp / 16;
      x.globalAlpha = Math.min(1, p.life / p.max * 1.5); x.fillStyle = p.col;
      if (p.plus) { x.fillRect(Math.round(p.x) - 1, Math.round(p.y), 3, 1); x.fillRect(Math.round(p.x), Math.round(p.y) - 1, 1, 3); } else x.fillRect(Math.round(p.x), Math.round(p.y), p.s, p.s);
    }
    x.globalAlpha = 1;
    F.rings = (F.rings || []).filter(r => now - r.born < r.dur);
    for (const r of F.rings) {
      const t = (now - r.born) / r.dur, rr = r.hold ? r.r1 : r.r0 + (r.r1 - r.r0) * t, n = Math.max(16, Math.round(rr * 4));
      x.globalAlpha = r.hold ? 0.9 - t * 0.6 : 1 - t; x.fillStyle = r.col;
      for (let i = 0; i < n; i++) { const an = i / n * Math.PI * 2; x.fillRect(Math.round(r.x + Math.cos(an) * rr), Math.round(r.y + Math.sin(an) * rr * 0.7), 1, 1); }
    }
    x.globalAlpha = 1;

    // 데미지 숫자: 버퍼에 도트 숫자로 (전장과 같은 픽셀 크기)
    F.nums = F.nums.filter(n => now - n.born < 700);
    for (const n of F.nums) { const t = (now - n.born) / 700; x.globalAlpha = 1 - t * t; pixNum(x, String(n.v), n.x / PX, (n.y + PAD) / PX - 8 - t * 11, n.col, n.big ? 2 : 1); }
    x.globalAlpha = 1;
    // ---- 카메라: 영웅 무리를 따라감 (Z배 확대) ----
    const Z = opts.zoom || PX, VW = Math.min(BW, Math.round(ctx.canvas.width / Z));
    let camL = 0;
    if (VW < BW) {
      const hs = list.filter(o => o.u.type === 'hero');
      let tgt = F.camT ?? BW / 2;
      if (hs.length) { const xs = hs.map(o => o.bx).sort((a, b) => a - b); tgt = (xs[0] + xs[xs.length - 1]) / 2 * 0.5 + hs.reduce((a, o) => a + o.bx, 0) / hs.length * 0.5; }
      if (F.focus && now < F.focus.until) tgt = F.focus.x;
      F.camT = tgt;
      if (F.cam == null) F.cam = tgt;
      F.cam += (tgt - F.cam) * Math.min(1, dtp * 0.0035);
      F.cam = Math.max(VW / 2, Math.min(BW - VW / 2, F.cam));
      camL = Math.round((F.cam - VW / 2) * Z) / Z;
    }
    const SX = bx => (bx - camL) * Z;
    // ---- 화면으로 확대 (흔들림 포함) ----
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#0c0a10'; ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    F.shake *= Math.pow(0.86, dtp / 16);
    const sx = F.shake > 0.5 ? Math.round((Math.random() - 0.5) * F.shake) * PX : 0, sy = F.shake > 0.5 ? Math.round((Math.random() - 0.5) * F.shake) * PX : 0;
    const T0 = Z > PX ? (opts.top || 0) : 0;
    ctx.drawImage(F.buf, camL, T0, VW, BH - T0, sx, sy, VW * Z, (BH - T0) * Z);
    if (Z > PX) minimap(ctx, sim, colors, list, camL, VW, BW, now);
    if (F.flash > 0.01) { ctx.fillStyle = `rgba(255,245,220,${F.flash})`; ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height); F.flash *= Math.pow(0.85, dtp / 16); }

    // ---- 글자 층 (도트 글꼴, 1배) ----
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    const txt = (s, X, Y, col, size = 12, bold = false) => {
      ctx.font = `${bold ? 'bold ' : ''}${size}px ${G.PIXEL_FONT}`;
      ctx.fillStyle = '#0b0a0c'; for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [1, 1]]) ctx.fillText(s, Math.round(X) + dx, Math.round(Y) + dy);
      ctx.fillStyle = col; ctx.fillText(s, Math.round(X), Math.round(Y));
    };
    const placed = [];
    for (const { u, bx, by } of list.slice().sort((a, b) => b.by - a.by)) {
      if (u.type !== 'hero' || opts.noNames || !SET().names) continue;
      const nx = SX(bx), ny = (by - T0) * Z + 10 * Z + 6;
      if (nx < -30 || nx > ctx.canvas.width + 30) continue;
      if (placed.some(([px, py]) => Math.abs(px - nx) < 44 && Math.abs(py - ny) < 13)) continue;
      placed.push([nx, ny]); txt(u.player.name, nx + sx, ny + sy, u.team ? '#ffc9c2' : '#cfe0ff', 12);
    }
    // 킬 알림 (오른쪽 위)
    F.kills = F.kills.filter(k => now - k.born < 4000);
    F.kills.forEach((k, i) => {
      const y0 = 10 + i * 22, xr = ctx.canvas.width - 10, a = Math.min(1, (4000 - (now - k.born)) / 400);
      ctx.globalAlpha = a; ctx.fillStyle = 'rgba(12,10,9,0.82)'; ctx.fillRect(xr - 210, y0, 210, 20);
      ctx.fillStyle = colors[k.e.team]; ctx.fillRect(xr - 210, y0, 3, 20);
      const ki = k.e.killer && G.heroImg(k.e.killer), vi = G.heroImg(k.e.victim);
      if (ki) ctx.drawImage(ki, xr - 204, y0 + 2, 16, 16);
      if (vi) { ctx.drawImage(vi, xr - 20, y0 + 2, 16, 16); ctx.strokeStyle = colors[1 - k.e.team]; ctx.strokeRect(xr - 20.5, y0 + 1.5, 17, 17); }
      ctx.font = `12px ${G.PIXEL_FONT}`; ctx.textAlign = 'left'; ctx.fillStyle = '#ece6d8';
      ctx.fillText(`${k.e.kname || '처형'}  ▸  ${k.e.vname}`, xr - 184, y0 + 15);
      ctx.textAlign = 'center'; ctx.globalAlpha = 1;
    });
    // 배너
    F.banners = F.banners.filter(b => now - b.born < b.dur);
    const b = F.banners[0];
    if (b) {
      const t = (now - b.born) / b.dur, cw = ctx.canvas.width, slide = Math.min(1, (now - b.born) / 160), out = t > 0.85 ? (t - 0.85) / 0.15 : 0;
      const bh = 48, y0 = 8, bw = 420 * slide, bx0 = cw / 2 - bw / 2;
      ctx.globalAlpha = 1 - out;
      ctx.fillStyle = 'rgba(12,10,9,0.88)'; ctx.fillRect(bx0, y0, bw, bh);
      ctx.fillStyle = b.col; ctx.fillRect(bx0, y0, bw, 2); ctx.fillRect(bx0, y0 + bh - 2, bw, 2); ctx.fillRect(bx0, y0, 2, bh); ctx.fillRect(bx0 + bw - 2, y0, 2, bh);
      if (slide >= 1) { txt(b.txt, cw / 2, y0 + 27, '#ffffff', 24, true); txt(b.sub, cw / 2, y0 + 42, b.col, 12); }
      ctx.globalAlpha = 1;
    }
    // 시작 연출 (대진 소개)
    if (opts.intro && now < opts.intro.until) drawIntro(ctx, opts.intro, colors, now);
    if (opts.outro) drawOutro(ctx, opts.outro, colors, now, txt);
    ctx.restore();
  };

  function drawIntro(ctx, I, colors, now) {
    const cw = ctx.canvas.width, chh = ctx.canvas.height, t = 1 - (I.until - now) / I.dur;
    const inT = Math.min(1, t / 0.18), outT = t > 0.82 ? (t - 0.82) / 0.18 : 0;
    ctx.fillStyle = `rgba(8,7,9,${0.92 * (1 - outT)})`; ctx.fillRect(0, 0, cw, chh);
    ctx.save(); ctx.translate(0, Math.round((chh - 300) / 2));
    for (let s = 0; s < 2; s++) {
      const dir = s ? 1 : -1, off = (1 - inT) * cw * 0.5 * dir + outT * cw * 0.5 * dir;
      const xc = (s ? cw * 0.75 : cw * 0.25) + off, sp = I.specs[s];
      ctx.textAlign = 'center';
      ctx.font = `bold 24px ${G.PIXEL_FONT}`; ctx.fillStyle = colors[s]; ctx.fillText(sp.name, xc, 50);
      ctx.font = `12px ${G.PIXEL_FONT}`; ctx.fillStyle = '#9c9484'; ctx.fillText(I.hide === s ? '전술 ?' : (G.TACTICS[sp.tactic]?.label || ''), xc, 70);
      sp.picks.forEach((p, i) => {
        const X = xc - 200 + i * 80, Y = 96, un = G.unitImg(p.heroId), im = G.heroImg(p.heroId), def = G.HERO_BY_ID[p.heroId];
        const pop = Math.max(0, Math.min(1, (t - 0.12 - i * 0.05) / 0.1)), dy = Math.round((1 - pop) * 24);
        ctx.globalAlpha = pop * (1 - outT);
        ctx.fillStyle = G.hexA(colors[s], 0.18); ctx.fillRect(X + 4, Y + 92, 72, 6);
        ctx.fillStyle = colors[s]; ctx.fillRect(X + 10, Y + 96, 60, 2);
        if (un) { ctx.save(); ctx.imageSmoothingEnabled = false; if (s) { ctx.translate(2 * X + 80, 0); ctx.scale(-1, 1); } ctx.drawImage(un, 0, 0, 24, 32, X + 4, Y + dy, 72, 96); ctx.restore(); }
        else if (im) ctx.drawImage(im, X + 16, Y + 40 + dy, 48, 48);
        ctx.font = `bold 12px ${G.PIXEL_FONT}`; ctx.fillStyle = '#ece6d8'; ctx.fillText(def.name, X + 40, Y + 118);
        ctx.font = `12px ${G.PIXEL_FONT}`; ctx.fillStyle = '#9c9484'; ctx.fillText(p.player.name, X + 40, Y + 134);
        ctx.globalAlpha = 1;
      });
    }
    ctx.globalAlpha = 1 - outT;
    ctx.font = `bold 24px ${G.PIXEL_FONT}`; ctx.fillStyle = '#ff6a1f'; ctx.textAlign = 'center'; ctx.fillText('VS', cw / 2, 160);
    ctx.globalAlpha = 1; ctx.restore();
  }
  function drawOutro(ctx, O, colors, now, txt) {
    const cw = ctx.canvas.width, chh = ctx.canvas.height, t = Math.min(1, (now - O.born) / 500);
    ctx.fillStyle = `rgba(8,7,9,${0.55 * t})`; ctx.fillRect(0, 0, cw, chh);
    const bh = 80 * t, y0 = chh / 2 - bh / 2;
    ctx.fillStyle = 'rgba(12,10,9,0.92)'; ctx.fillRect(0, y0, cw, bh);
    ctx.fillStyle = colors[O.winner]; ctx.fillRect(0, y0, cw, 3); ctx.fillRect(0, y0 + bh - 3, cw, 3);
    if (t > 0.6) { txt(O.text, cw / 2, chh / 2 + 4, O.good === false ? '#ff8a7d' : '#ffffff', 24, true); txt(O.sub || '', cw / 2, chh / 2 + 26, colors[O.winner], 12); }
  }
})(typeof window !== 'undefined' ? (window.G = window.G || {}) : (globalThis.G = globalThis.G || {}));
