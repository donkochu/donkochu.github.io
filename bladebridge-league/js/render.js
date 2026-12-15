// 캔버스 렌더러: Sim 상태를 도트 화풍으로 그린다 (Sim 로직과 분리, 연출 전용)
// 전장은 절반 해상도 버퍼에 그린 뒤 2배 최근접 확대 → 모든 그래픽이 같은 픽셀 격자를 공유
(function (G) {
  const ROLE_COLOR = { TANK: '#8d9097', FIGHTER: '#d2884a', ASSASSIN: '#a873b3', MARKSMAN: '#8fb85a', MAGE: '#5a8ed6', SUPPORT: '#e2c66a' };
  G.ROLE_COLOR = ROLE_COLOR;
  const PX = 2, PAD = 20;
  // 전장 세로 표시 배율: 전투 좌표(시뮬)는 그대로, 화면에서만 다리 가운데선 기준으로 세로 간격을 늘린다(G.ARENA_YS, 기본 1.25)
  let FIELD = false; // 넓은 전장(12-14 B안, sim.field): 세로 늘림 없이 전장 전체를 한 화면에
  const YS = () => FIELD ? 1 : G.ARENA_YS || 1.25; // GPT 결정(12-13): B안 1.25
  const Yb = y => (G.MAP.CY + (y - G.MAP.CY) * YS() + PAD) / PX; // 시뮬 y → 버퍼 y
  G.PIXEL_FONT = '"Galmuri11", "Galmuri9", monospace';
  G.SETTINGS_DEFAULT = { speed: 2, shake: true, flash: true, nums: true, names: false, sound: true, vol: 0.6 }; // 설정 '기본값으로 되돌리기'
  G.SETTINGS = G.SETTINGS || { ...G.SETTINGS_DEFAULT };
  const SET = () => G.SETTINGS;

  // ---------- 영웅 초상화 ----------
  G.HERO_IMG_DIR = G.HERO_IMG_DIR || 'img/heroes/';
  // 초상 경로: 개발자 확정 그림(12-14) 64px = 밴픽·카드·목록, 128px = 도감·상세(big). 예전 64x64 webp 는 ?por=old
  G.porSrc = (id, big) => G.POR_OLD ? G.HERO_IMG_DIR + id + '.webp' : (big ? 'img/portraits128/' : 'img/portraits64/') + id + '.png';
  const heroImgs = {};
  G.heroImg = function (id) {
    let im = heroImgs[id];
    if (!im) {
      if (typeof Image === 'undefined') return null;
      im = heroImgs[id] = new Image();
      im.onerror = () => { im.failed = true; };
      im.src = G.porSrc(id);
    }
    return im.complete && !im.failed && im.naturalWidth ? im : null;
  };
  if (G.HEROES && typeof Image !== 'undefined') G.HEROES.forEach(h => G.heroImg(h.id));
  // 전투 전신 스프라이트(있으면 사용): img/units/<id>.png, 프레임 24x32, [대기 2][걷기 4] 가로 배치. 1프레임만 있어도 됨
  const unitImgs = {};
  // 영웅별 전신 그림 폴더: 새 그림 폴더(G.UNIT_IMG_DIR)는 등록표(G.UNIT_ART_IDS)에 있는 영웅만, 나머지는 예전 24x32
  G.unitDir = id => G.UNIT_IMG_DIR && (!G.UNIT_ART_IDS || G.UNIT_ART_IDS.has(id)) ? G.UNIT_IMG_DIR : 'img/units/';
  G.unitImg = function (id) {
    if (typeof Image === 'undefined') return null;
    const src = G.unitDir(id) + id + '.png'; // 폴더를 바꾸면 다른 그림으로 취급
    let im = unitImgs[src];
    if (!im) { im = unitImgs[src] = new Image(); im.onerror = () => { im.failed = true; }; im.src = src; }
    if (im.failed && G.UNIT_IMG_DIR && G.UNIT_IMG_DIR !== 'img/units/') { // 새 그림이 아직 없는 영웅은 예전 24x32 그림으로(시험 빌드: 3명만 새 그림)
      const fb = 'img/units/' + id + '.png'; let f = unitImgs[fb];
      if (!f) { f = unitImgs[fb] = new Image(); f.onerror = () => { f.failed = true; }; f.src = fb; }
      return f.complete && !f.failed && f.naturalWidth ? f : null; }
    return im.complete && !im.failed && im.naturalWidth ? im : null;
  };
  // 스프라이트 표시 사양: 그림 해상도·프레임 영역·재생 속도·발 기준점·표시 배율을 한곳에서 정한다.
  // fw/fh 프레임 크기(원본 px), ax/ay 발 기준점(프레임 안 좌표), head 머리 윗선(체력바 기준),
  // scale 전장 버퍼 1px당 원본 px 배율(1 = 원본 1px이 버퍼 1px), layer 'buf'(배경과 같은 격자) | 'screen'(화면 격자에 따로 합성),
  // (기본 'screen': 영웅은 모두 화면 격자에서 y순으로 합성해 크기가 다른 그림이 섞여도 앞뒤가 맞게. 미니언·구조물은 버퍼)
  // idle/walk 프레임 번호, idleMs/walkMs 프레임 길이. 영웅별로 G.UNIT_SPECS[id]에 일부만 덮어쓰면 된다.
  G.UNIT_SPEC_DEFAULT = { fw: 24, fh: 32, ax: 12, ay: 30, head: 4, scale: 1, layer: 'screen', idle: [0, 1], walk: [2, 3, 4, 5], idleMs: 400, walkMs: 110 };
  G.UNIT_SPECS = G.UNIT_SPECS || {};
  const specCache = new Map(); G.resetUnitSpecs = () => specCache.clear(); // 사양을 바꾼 뒤 호출
  G.unitSpec = function (id, im) {
    const key = id + '|' + (im ? im.naturalWidth : 0); let s = specCache.get(key); if (s) return s;
    s = Object.assign({}, G.UNIT_SPEC_DEFAULT, G.UNIT_SPECS[id] || {});
    if (im && im.__motion) Object.assign(s, MSPEC);
    s.frames = im ? Math.max(1, Math.floor(im.naturalWidth / s.fw)) : 1;
    s.walkOK = s.walk.length > 0 && s.walk.every(f => f < s.frames);
    s.idleAv = s.idle.filter(f => f < s.frames); if (!s.idleAv.length) s.idleAv = [0];
    if (im) specCache.set(key, s); return s;
  };
  // 27-2 대표 3명 동작(GPT 전달본 motion/, 첫 칸 = 확정 원본과 픽셀 단위로 같음 확인). 경기 화면에서만 쓰고 도감·카드 등은 원본 1장 그대로. ?motion=old = 끔
  // 시트 img/units64m/<id>.png = 대기 2 · 걷기 4 · 공격 4 · 쓰러짐 4 (64x64, 발 (32,61)). 피격은 원본 1컷 + 기존 흰 번쩍임
  G.MOTION_IDS = new Set(typeof location !== 'undefined' && /[?&]motion=old\b/.test(location.search) ? [] : ['ironward', 'arrowrain', 'pyro']);
  const MOTION = {}, MSPEC = { idle: [0, 1], walk: [2, 3, 4, 5], atk: [6, 7, 8, 9], death: [10, 11, 12, 13], idleMs: 600, walkMs: 120 };
  G.motionImg = id => { if (typeof Image === 'undefined' || !G.MOTION_IDS.has(id) || G.UNITS_Q !== undefined && G.UNITS_Q !== 'v64') return null; let im = MOTION[id];
    if (!im) { im = MOTION[id] = new Image(); im.__motion = true; im.onerror = () => { im.failed = true; }; im.src = 'img/units64m/' + id + '.png'; }
    return im.complete && !im.failed && im.naturalWidth ? im : null; };
  const pickFrame = (s, moving, now, seed) => moving && s.walkOK ? s.walk[Math.floor(now / s.walkMs + seed) % s.walk.length] : s.idleAv[Math.floor(now / s.idleMs + seed) % s.idleAv.length];
  // 발(fx,fy)을 기준으로 k배 그리기. 뒤집기는 발 기준선으로 좌우 반전
  function blit(c, im, s, fi, fx, fy, k, flip) {
    const w = s.fw * k, h = s.fh * k, L = fx - s.ax * k, T = fy - s.ay * k;
    if (!flip) { c.drawImage(im, fi * s.fw, 0, s.fw, s.fh, L, T, w, h); return; }
    c.save(); c.translate(fx * 2, 0); c.scale(-1, 1); c.drawImage(im, fi * s.fw, 0, s.fw, s.fh, L, T, w, h); c.restore();
  }
  G.blitUnit = blit;
  // 상태 이상 도트 아이콘(7x7, k = 외곽 #0b0a0c). 형태로 구별되게: 별·자물쇠·유령·물음표·방패·느낌표·아래 화살표·마름모·불꽃·물방울·금 간 하트
  const SICON = {
    stun: ['...k...', '..kYk..', 'kkkYkkk', 'kYYYYYk', '.kYYYk.', '.kYkYk.', '.kk.kk.'],
    root: ['.kkkkk.', '.kB.Bk.', 'kkkkkkk', 'kBBBBBk', 'kBBkBBk', 'kBBBBBk', 'kkkkkkk'],
    fear: ['.kkkkk.', 'kVVVVVk', 'kVkVkVk', 'kVVVVVk', 'kVVkVVk', 'kVkVkVk', '.k.k.k.'],
    conf: ['.kkkkk.', 'kMMMMMk', 'kkkkkMk', '.kkMMkk', '..kMk..', '..kkk..', '..kMk..', '..kkk..'],
    inv: ['kkkkkkk', 'kGWGGGk', 'kGWGGGk', 'kGGGGGk', '.kGGGk.', '..kGk..', '...k...'],
    taunt: ['..kkk..', '.kRRRk.', '.kRRRk.', '..kRk..', '..kRk..', '..kkk..', '..kRk..', '..kkk..'],
    slow: ['..kkk..', '..kSk..', '..kSk..', 'kkkSkkk', '.kSSSk.', '..kSk..', '...k...'],
    mark: ['...k...', '..kPk..', '.kPPPk.', 'kPPkPPk', '.kPPPk.', '..kPk..', '...k...'],
    burn: ['...k...', '..kOk..', '.kOOk..', 'kOOYOk.', 'kOYYOk.', 'kOYYOk.', '.kkkk..'],
    poison: ['...k...', '..kNk..', '.kNNNk.', 'kNWNNNk', 'kNNNNNk', '.kNNNk.', '..kkk..'],
    healcut: ['.kk.kk.', 'kDDkDDk', 'kDDDkDk', '.kDkDk.', '..kDk..', '...k...'],
  };
  const SCOL = { k: '#0b0a0c', Y: '#ffd84a', B: '#b07a3c', V: '#e4e4ec', M: '#e070d0', G: '#f2c94c', W: '#fff6d8', R: '#d8403a', S: '#7fc8ff', P: '#b866e8', O: '#ff7a2a', N: '#6cc84a', D: '#9a2a40' };
  const sicCache = {};
  function statusIcon(k) {
    if (sicCache[k]) return sicCache[k]; const g = SICON[k], c = document.createElement('canvas'); c.width = 7; c.height = g.length; const q = c.getContext('2d');
    g.forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== '.') { q.fillStyle = SCOL[ch]; q.fillRect(x, y, 1, 1); } })); return (sicCache[k] = c);
  }
  G.statusIcon = statusIcon;
  // 영웅에게 걸린 상태 이상(우선순위 순, 최대 3개). 능력 없는 예전 경기(h.ab 없음)는 기절 별만 쓰고 아이콘 없음
  function statusList(h) { const ab = h.ab; if (!ab) return []; const ic = [];
    if (h.stun > 0) ic.push('stun'); if (ab.rootT > 0) ic.push('root'); if (ab.fearT > 0) ic.push('fear'); if (ab.confT > 0) ic.push('conf'); if (ab.invT > 0 || ab.undT > 0) ic.push('inv'); if (ab.tauntT > 0) ic.push('taunt');
    if (ab.slowT > 0) ic.push('slow'); if (ab.mark || ab.hmarkT > 0) ic.push('mark'); if (ab.dots && ab.dots.length) { if (ab.dots.some(d => d.kind === 'burn')) ic.push('burn'); if (ab.dots.some(d => d.kind === 'poison')) ic.push('poison'); } if (ab.healCut > 0) ic.push('healcut');
    return ic.slice(0, 3); }
  G.statusList = statusList;
  const GROUND = 7; // 유닛 좌표(버퍼) 아래 발이 닿는 줄
  const whiteCache = new Map();
  // 비정수 배율(예 64px 원본 → 96px 표시 = 1.5배): 프레임별 최근접 이웃 확대 시트를 한 번 만들어 두고 1배로 출력.
  // 원본 1px이 화면 1px 또는 2px로 번갈아 퍼지는 것은 남지만, 매 프레임 다시 보간하지 않으므로 움직여도 같은 모양이 유지된다
  const preCache = new Map();
  function prescaled(o, kf) {
    const ki = Math.round(kf);
    if (Math.abs(kf - ki) < 1e-6) return Object.assign({ k: Math.max(1, ki) }, o);
    const key = o.im.src + '|' + kf + (G.UNIT_SHARP ? '|d' : ''); let p = preCache.get(key);
    if (!p) {
      const s = o.s, fw = Math.round(s.fw * kf), fh = Math.round(s.fh * kf), n = s.frames;
      const c = document.createElement('canvas'); c.width = fw * n; c.height = fh; const x = c.getContext('2d'); x.imageSmoothingEnabled = false;
      if (G.UNIT_SHARP) { // 12-14 GPT 27차 D안(sharp bilinear): 올림 정수배로 최근접 확대 → 목표 크기로 부드럽게 축소. 점 크기는 고르고 경계만 1px 미만으로 섞임
        const K = Math.ceil(kf), t = document.createElement('canvas'); t.width = s.fw * n * K; t.height = s.fh * K; const tx = t.getContext('2d'); tx.imageSmoothingEnabled = false;
        tx.drawImage(o.im, 0, 0, s.fw * n, s.fh, 0, 0, t.width, t.height);
        x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
        for (let f = 0; f < n; f++) x.drawImage(t, f * s.fw * K, 0, s.fw * K, s.fh * K, f * fw, 0, fw, fh);
      } else
      for (let f = 0; f < n; f++) x.drawImage(o.im, f * s.fw, 0, s.fw, s.fh, f * fw, 0, fw, fh);
      p = { im: c, s: Object.assign({}, s, { fw, fh, ax: Math.round(s.ax * kf), ay: Math.round(s.ay * kf) }) }; preCache.set(key, p);
    }
    return Object.assign({}, o, { im: p.im, s: p.s, k: 1 });
  }
  function whiteOf(im) { // 타격 번쩍임용 흰 실루엣
    let c = whiteCache.get(im); if (c) return c;
    c = document.createElement('canvas'); c.width = im.naturalWidth || im.width; c.height = im.naturalHeight || im.height; const x = c.getContext('2d');
    x.drawImage(im, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    whiteCache.set(im, c); return c;
  }

  // ---------- 27-2 효과 그림(GPT 12-14 전달본, img/fx27) ----------
  // 화면에만 그린다: 시뮬·판정·다시보기 결과는 그대로. ?fx=old = 예전 코드 도형만
  G.FX_OLD = typeof location !== 'undefined' && /[?&]fx=old\b/.test(location.search);
  // 영웅 속성: 그림 고르기 전용(능력치와 무관). 이름·기술·궁극기 그림 색을 보고 정함
  G.FX_EL = { ironward: 'physical', boulder: 'earth', frostwall: 'ice', redaxe: 'fire', twinblade: 'wind', lancer: 'ice', monk: 'light', shade: 'dark', viper: 'poison', gale: 'wind', hawkeye: 'physical', repeater: 'earth', arrowrain: 'physical', pyro: 'fire', storm: 'lightning', frostwitch: 'ice', starlight: 'light', drummer: 'light', spirit: 'wind', chainer: 'dark', turtle: 'earth', steelbear: 'physical', berserker: 'fire', moonshade: 'dark', jester: 'dark', gunner: 'fire', hunter: 'poison', sandmage: 'earth', soulmage: 'wind', blossom: 'light' };
  const FXS = {}; G.FXS = FXS;
  (function () {
    if (G.FX_OLD || typeof Image === 'undefined') return;
    // 칸 크기·프레임·권장 간격·반복은 전달본 effects/frames.csv 그대로. ax·ay = 붙이는 기준점(적중 = 가운데, 준비·궁극기 = 발밑)
    const add = (name, fw, fh, n, ms, loop, ax, ay) => { const im = new Image(), o = { im, s: { fw, fh, frames: n, ax, ay }, ms, loop, ok: false }; im.onload = () => { o.ok = true; }; im.src = 'img/fx27/' + name + '.png'; FXS[name] = o; };
    for (const e of ['fire', 'ice', 'lightning', 'wind', 'poison', 'light', 'dark', 'physical', 'earth']) { add('hit_' + e, 16, 16, 4, 55, 0, 8, 8); add('cast_' + e, 32, 32, 4, 75, 0, 16, 26); add('burst_' + e, 48, 48, 6, 55, 0, 24, 26); add('zone_' + e, 96, 40, 6, 95, 1, 48, 20); }
    for (const id of ['hawkeye', 'repeater', 'arrowrain', 'gunner', 'hunter', 'pyro', 'storm', 'frostwitch', 'sandmage', 'soulmage', 'starlight', 'drummer', 'spirit', 'chainer', 'blossom']) add('projectile_' + id, 16, 8, 4, 70, 1, 8, 4);
    for (const id of ['boulder', 'frostwall', 'turtle', 'steelbear', 'redaxe', 'lancer', 'monk', 'berserker', 'viper', 'gale', 'moonshade', 'jester', 'hawkeye', 'repeater', 'gunner', 'hunter', 'storm', 'frostwitch', 'sandmage', 'soulmage', 'drummer', 'spirit', 'chainer', 'blossom']) add('ult_' + id, 128, 96, 9, 55, 0, 64, 88);
    if (!G.SKILL_ART_IDS) G.SKILL_ART_IDS = Object.keys(G.FX_EL); // 영웅 전용 일반 스킬 그림: GPT skills_30.zip(12-14) 30명 전부. 288×48 6컷, 기준점 (24,40), 3번째 컷 = 적중
    for (const id of G.SKILL_ART_IDS) add('skill_' + id, 48, 48, 6, 60, 0, 24, 40);
    add('heal_pad_on', 40, 20, 4, 140, 1, 20, 10); add('heal_pad_off', 40, 20, 1, 0, 0, 20, 10); add('heal_burst', 64, 48, 6, 65, 0, 32, 40);
  })();
  const fxs = n => { const o = FXS[n]; return o && o.ok ? o : null; };
  const elOf = id => G.FX_EL[id] || 'physical';
  // 한 번 재생하는 그림 띄우기: x·y = 버퍼 좌표, k = 버퍼 1px 당 원본 px 배율(영웅과 같은 밀도 0.5), under = 영웅 아래 층
  function fxAnim(F, n, x, y, now, k, under) { if (!fxs(n)) return false; (F.anims || (F.anims = [])).push({ n, x, y, born: now, k: k || 0.5, under }); return true; }
  // 같은 진영에서 (x, y) 에 가장 가까운 살아 있는 영웅(시뮬 좌표). 이벤트·효과에 영웅 id 가 없을 때 시전자 찾기
  function heroNear(sim, team, X, Y, maxD, pred) { let b = null, bd = maxD; for (const u of sim.units) { if (u.type !== 'hero' || u.dead || u.alive === false || u.team !== team || (pred && !pred(u))) continue; const d = Math.hypot(u.x - X, u.y - Y); if (d <= bd) { bd = d; b = u; } } return b; }
  // 화면 층 그리기: 끝난 일회성 그림은 지우고, 반복 그림(투사체·장판)은 그 프레임만
  function drawFxList(ctx, list, now, SX, T0, Z, sx, sy) {
    for (const a of list) {
      const o = fxs(a.n); if (!o) continue;
      const t = now - a.born; if (t < 0) continue; // 아직 시작 전(범위 스킬: 떨어지는 순간에 맞춰 늦게 시작)
      const fi = o.loop ? Math.floor(t / o.ms) % o.s.frames : Math.min(o.s.frames - 1, Math.floor(t / o.ms));
      const p = prescaled(o, Z * a.k), X = Math.round(SX(a.x)) + sx, Y = Math.round((a.y - T0) * Z) + sy;
      if (a.alpha != null) ctx.globalAlpha = a.alpha;
      if (a.rot) { ctx.save(); ctx.translate(X, Y); ctx.rotate(a.rot); blit(ctx, p.im, p.s, fi, 0, 0, p.k, false); ctx.restore(); }
      else blit(ctx, p.im, p.s, fi, X, Y, p.k, !!a.flip);
      ctx.globalAlpha = 1;
    }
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
  // ---------- 31차 넥서스 전장 그림(img/arena31, 1px = 전장 1칸 = 영웅 원본 1px. tools/arena31/gen_art.py 로 생성) ----------
  const A31 = { img: {}, pre: new Map() };
  function aImg(path) { let im = A31.img[path]; if (!im && typeof Image !== 'undefined') { im = new Image(); im.src = path; A31.img[path] = im; } return im && im.complete && im.naturalWidth ? im : null; }
  // 바닥을 화면 배율 k(화면 px / 전장 1칸)로 한 번만 키워 둔다(최근접 이웃) → 카메라가 움직여도 정수 px 로만 옮겨 무늬가 흔들리지 않음
  function a31ground(k) { const im = aImg('img/arena31/ground.png'); if (!im) return null; const key = k.toFixed(4); let c = A31.pre.get(key);
    if (!c) { c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k); const x = c.getContext('2d'); x.imageSmoothingEnabled = false; x.drawImage(im, 0, 0, c.width, c.height); A31.pre.clear(); A31.pre.set(key, c); }
    return c; }
  // 자동 관전 카메라(B): 큰 싸움·넥서스 공격·동시 교전 중 가장 무게가 큰 무리를 부드럽게 따라감. 자주 바꾸지 않게 지금 무리를 1.35배 더 쳐 줌
  function arenaCamTarget(F, sim, VW, VH) {
    const pts = [], hs = sim.heroes.filter(h => !h.dead), X = u => u.x / PX, Y = u => Yb(u.y);
    for (const h of hs) { let w = 1; for (const e of hs) if (e.team !== h.team && Math.hypot(e.x - h.x, e.y - h.y) < 300) { w = 3; break; } pts.push({ x: X(h), y: Y(h) - 14, w }); }
    for (const n of F.structs) if (n.kind === 'core' && n.hitT != null && sim.tick - n.hitT < 30) pts.push({ x: X(n), y: Y(n) - 20, w: 5 });
    if (!pts.length) return { x: F.camX ?? BW_ / 2, y: F.camY ?? BH_ / 2 };
    const R = Math.min(VW, VH) * 0.42; let best = null;
    for (const c of pts) { let sc = 0, sx = 0, sy = 0; for (const q of pts) if (Math.abs(q.x - c.x) < R * 1.3 && Math.abs(q.y - c.y) < R) { sc += q.w; sx += q.x * q.w; sy += q.y * q.w; }
      const cx = sx / sc, cy = sy / sc; if (F.camX != null && Math.abs(cx - F.camX) < R && Math.abs(cy - F.camY) < R) sc *= 1.35; if (!best || sc > best.sc) best = { sc, x: cx, y: cy }; }
    return best;
  }
  let BW_ = 600, BH_ = 380;

  // 넓은 전장 배경(12-14 B안): 풀밭 + 가운데 돌길(floor_gen 그림) + 진영 광장 + 바위·수풀(G.FIELD_DEF 자리 그대로). 버퍼 1px = 시뮬 2
  const FLOOR = typeof Image !== 'undefined' ? Object.assign(new Image(), { src: 'img/arena_v4/floor_gen.png' }) : null;
  if (FLOOR) FLOOR.onerror = () => { FLOOR.failed = true; };
  function bakeField(sim) {
    const ready = FLOOR && FLOOR.complete && FLOOR.naturalWidth, key = 'field|' + (ready ? 1 : 0);
    if (bgCache[key]) return bgCache[key];
    const { W, H, CY } = G.MAP, BW = W / PX, BH = (H + PAD * 2) / PX, [c, x] = mk(BW, BH), r = prng(11), F = sim.field;
    // 풀밭: 세 가지 녹색 디더 + 풀포기
    const gr = ['#2f4a2c', '#36532f', '#3c5c33', '#426438'];
    for (let y = 0; y < BH; y++) for (let i = 0; i < BW; i++) { const n = r(); x.fillStyle = gr[n < 0.5 ? 1 : n < 0.8 ? 2 : n < 0.93 ? 0 : 3]; x.fillRect(i, y, 1, 1); }
    for (let k = 0; k < 420; k++) { const px = Math.floor(r() * BW), py = Math.floor(r() * BH); x.fillStyle = r() < 0.5 ? '#4f7340' : '#577d46'; x.fillRect(px, py, 1, 2); x.fillRect(px + 1, py - 1, 1, 2); }
    for (let k = 0; k < 40; k++) { const px = Math.floor(r() * BW), py = Math.floor(r() * BH); x.fillStyle = ['#d8c96a', '#c9d6e8', '#d99ab0'][k % 3]; x.fillRect(px, py, 1, 1); } // 들꽃
    // 돌길: 가운데 미니언 길(세로 ±52) + 진영 광장. 가장자리는 들쭉날쭉
    const laneT = Yb(CY - 52), laneB = Yb(CY + 52), plaza = (bx, by) => { for (const cx of [35 + 10, BW - 45]) { const dx = (bx - cx) / 62, dy = (by - Yb(CY)) / 70; if (dx * dx + dy * dy < 1) return true; } return false; };
    const inStone = (bx, by) => (by >= laneT && by <= laneB) || plaza(bx, by);
    const [m, mx] = mk(BW, BH);
    if (ready) { for (let yy = 0; yy < BH; yy += FLOOR.naturalHeight) for (let xx = 0; xx < BW; xx += FLOOR.naturalWidth) mx.drawImage(FLOOR, xx, yy); mx.fillStyle = 'rgba(40,34,30,0.28)'; mx.fillRect(0, 0, BW, BH); }
    else { const st = ['#7d776d', '#857f74', '#747067', '#8c857a']; for (let y = 0; y < BH; y += 5) { let px = -Math.floor(r() * 8); while (px < BW) { const w = 6 + Math.floor(r() * 6); mx.fillStyle = st[Math.floor(r() * 4)]; mx.fillRect(px, y, w, 5); mx.fillStyle = '#5a554d'; mx.fillRect(px + w - 1, y, 1, 5); mx.fillRect(px, y + 4, w, 1); px += w; } } }
    const img = mx.getImageData(0, 0, BW, BH).data, out = x.getImageData(0, 0, BW, BH), od = out.data;
    for (let by = 0; by < BH; by++) for (let bx = 0; bx < BW; bx++) {
      const jag = (r() < 0.5 ? 1 : 0) + ((bx * 7 + by * 3) % 5 === 0 ? 1 : 0), i = (by * BW + bx) * 4;
      if (inStone(bx, by + jag) && inStone(bx, by - jag)) { od[i] = img[i]; od[i + 1] = img[i + 1]; od[i + 2] = img[i + 2]; }
      else if (inStone(bx, by + 2) || inStone(bx, by - 2) || inStone(bx + 2, by) || inStone(bx - 2, by)) { od[i] = 0x2a; od[i + 1] = 0x3a; od[i + 2] = 0x26; } // 돌길 테두리 그늘
    }
    x.putImageData(out, 0, 0);
    // 위아래 끝: 절벽 그늘(전장 밖)
    for (let y = 0; y < 10; y++) { x.fillStyle = `rgba(10,12,14,${0.85 - y * 0.07})`; x.fillRect(0, y, BW, 1); x.fillRect(0, BH - 1 - y, BW, 1); }
    // 바위: 그림자 → 몸통 → 윗면 빛 → 외곽선
    for (const rk of F.rocks) {
      const cx = Math.round(rk.x / PX), cy = Math.round(Yb(rk.y)), R = Math.round(rk.r / PX) + 1, Hh = Math.round(R * 1.1);
      const ell = (ox, oy, rx, ry, col) => { x.fillStyle = col; for (let i = -rx; i <= rx; i++) { const h = Math.round(Math.sqrt(Math.max(0, 1 - (i / (rx + 0.5)) ** 2)) * ry); x.fillRect(cx + ox + i, cy + oy - h, 1, h * 2 + 1); } };
      ell(2, 3, R + 1, Math.round(R * 0.45), 'rgba(0,0,0,0.35)');
      ell(0, -Math.round(Hh * 0.35), R + 1, Math.round(Hh * 0.75) + 1, '#1d1b1a');
      ell(0, -Math.round(Hh * 0.35), R, Math.round(Hh * 0.75), '#5f5a55');
      ell(-1, -Math.round(Hh * 0.5), R - 2, Math.round(Hh * 0.55), '#77716a');
      ell(-2, -Math.round(Hh * 0.7), Math.max(2, R - 5), Math.round(Hh * 0.3), '#928b82');
      x.fillStyle = '#4a4642'; for (let k = 0; k < 5; k++) { const a = r() * Math.PI * 2, d = r() * R * 0.6; x.fillRect(Math.round(cx + Math.cos(a) * d), Math.round(cy - Hh * 0.35 + Math.sin(a) * d * 0.5), 2, 1); }
      x.fillStyle = '#4f7340'; for (let k = 0; k < 3; k++) x.fillRect(cx - R + Math.floor(r() * R * 2), cy + Math.round(Hh * 0.3), 1, 2); // 바위 밑 풀
    }
    // 수풀: 잎 덩어리(어두운 테두리 → 녹색 → 윗쪽 밝은 잎). 영웅이 들어가면 반투명으로 보인다
    for (const b of F.bushes) {
      const cx = b.x / PX, cy = Yb(b.y), rx = b.rx / PX, ry = b.ry / PX, rb = prng(100 + b.i * 17), blobs = [];
      for (let k = 0; k < 26; k++) { const a = rb() * Math.PI * 2, d = Math.sqrt(rb()) * 0.78; blobs.push({ x: cx + Math.cos(a) * rx * d, y: cy + Math.sin(a) * ry * d, r: 4 + rb() * 4 }); }
      blobs.sort((p, q) => p.y - q.y);
      const disc = (bx, by, rr, col) => { x.fillStyle = col; for (let yy = -Math.ceil(rr); yy <= rr; yy++) { const w = Math.floor(Math.sqrt(Math.max(0, rr * rr - yy * yy))); x.fillRect(Math.round(bx - w), Math.round(by + yy), w * 2 + 1, 1); } };
      for (const o of blobs) disc(o.x + 1, o.y + 2, o.r + 1, 'rgba(0,0,0,0.3)');
      for (const o of blobs) disc(o.x, o.y, o.r + 1, '#14261a');
      for (const o of blobs) { disc(o.x, o.y, o.r, '#24452a'); disc(o.x - 1, o.y - 1, o.r * 0.7, '#2f5a32'); disc(o.x - 1.5, o.y - 2, o.r * 0.35, '#3f7240'); }
      x.fillStyle = '#5c9150'; for (let k = 0; k < 40; k++) { const a = rb() * Math.PI * 2, d = Math.sqrt(rb()) * 0.8; x.fillRect(Math.round(cx + Math.cos(a) * rx * d), Math.round(cy + Math.sin(a) * ry * d), 1, 1); }
    }
    if (ready || (FLOOR && FLOOR.failed) || !FLOOR) bgCache[key] = c;
    return c;
  }
  function bakeBg(colors) {
    const key = colors.join() + '|' + YS();
    if (bgCache[key]) return bgCache[key];
    const { W, H, CY, HALF } = G.MAP;
    const BW = W / PX, BH = (H + PAD * 2) / PX;
    const [c, x] = mk(BW, BH);
    const r = prng(7);
    const top = Math.round(Yb(CY - HALF) - 4), bot = Math.round(Yb(CY + HALF) + 4);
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
      const cx = t === 0 ? 30 : BW - 30, cy = Yb(CY);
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
  // 미니언 도트 13x14(tools/minion/grids.py에서 생성, GPT 25차). 오른쪽을 봄, 레드 진영은 좌우 반전. T·D·L = 진영색·어둡게·밝게
  const MINION_PAL = {"o": "#1b1620", "s": "#f0cea8", "S": "#c49274", "m": "#ceced6", "M": "#767686", "w": "#805c3a", "y": "#f4d05c", "Y": "#fff6c4"};
  const MINION_PX = {"melee_walk_a":[".....ooo.....","....oLTTo....","...oommmoo...","..ommmmmmmo..","..oMmmmmmmoo.","..oMMsssosom.","..oMMsssssom.","..ooooSSSoom.",".oLTTooTTosw.","oLyLToTTTToo.","oTTTToDTTo...","oDTDo.oooo...","..ooD..oDo...","..ooo..ooo..."],
    "melee_walk_b":[".....ooo.....","....oLTTo....","...oommmoo...","..ommmmmmmo..","..oMmmmmmmoo.","..oMMsssosom.","..oMMsssssom.","..ooooSSSoom.",".oLTTooTTosw.","oLyLToTTTToo.","oTTTToDTTo...","oDTDo.oooo...","...oDo.oD....","...ooo.oo...."],
    "melee_atk_a":[".....ooo.....","....oLTTo....","...oommmoo...","..ommmmmmmo.m","..oMmmmmmmoom","..oMMsssosom.","..oMMsssssow.","..ooooSSSos..",".oLTTooTTTo..","oLyLToTTTTo..","oTTTToDTTo...","oDTDo.oooo...","..ooD..oDo...","..ooo..ooo..."],
    "melee_atk_b":[".....ooo.....","....oLTTo....","...oommmoo...","..ommmmmmmo..","..oMmmmmmmo..","..oMMsssoso..","..oMMssssso..","..ooooSSSo...",".oLTTooTTTo..","oLyLToTTTsswm","oTTTToDTTooom","oDTDo.oooo...","..ooD..oDo...","..ooo..ooo..."],
    "ranged_walk_a":[".....oo......","....oTTo.....","...oTLTTo....","..oTLTTTDo...","..oTDsssoo...","..oDsssoso.o.","..oDDssss.oYo","...ooSSSo.oyo","..oTTLTTo..w.",".oTTLTTssoow.",".oDTTTTDo..w.","..oDDDDo...w.","...oD.oDo..w.","...oo.ooo...."],
    "ranged_walk_b":[".....oo......","....oTTo.....","...oTLTTo....","..oTLTTTDo...","..oTDsssoo...","..oDsssoso.o.","..oDDssss.oYo","...ooSSSo.oyo","..oTTLTTo..w.",".oTTLTTssoow.",".oDTTTTDo..w.","..oDDDDo...w.","....oDoD...w.","....oooo....."],
    "ranged_atk_a":[".....oo...o..","....oTTo.oYo.","...oTLTTooyo.","..oTLTTTDow..","..oTDsssoow..","..oDsssoso.w.","..oDDssss.ow.","...ooSSSoso..","..oTTLTTo....",".oTTLTTTo....",".oDTTTTDo....","..oDDDDo.....","...oD.oDo....","...oo.ooo...."],
    "ranged_atk_b":[".....oo......","....oTTo.....","...oTLTTo....","..oTLTTTDo...","..oTDsssoo...","..oDsssoso...","..oDDssss.o..","...ooSSSo..oo","..oTTLTTo.oYY",".oTTLTTsswwyo",".oDTTTTDo..oo","..oDDDDo.....","...oD.oDo....","...oo.ooo...."]};
  const minionCache = {};
  function minionSprite(col, key, white) {
    const ck = col + key + (white ? 'w' : ''); if (minionCache[ck]) return minionCache[ck];
    const rows = MINION_PX[key], c = document.createElement('canvas'); c.width = rows[0].length; c.height = rows.length; const g = c.getContext('2d');
    const P = { ...MINION_PAL, T: col, D: shade(col, 0.6), L: shade(col, 1.35) };
    rows.forEach((r, y) => { for (let i = 0; i < r.length; i++) { const ch = r[i]; if (ch === '.') continue; g.fillStyle = white ? '#fff' : P[ch]; g.fillRect(i, y, 1, 1); } });
    return (minionCache[ck] = c);
  }
  // 그림만 바뀜: 크기·사거리·이동은 시뮬 그대로. 공격 직후 2틱 = 휘두름/쏨, 다음 공격 2틱 전 = 젖힘, 움직이면 걸음 2프레임
  function minion(x, m, bx, by, col, now, tick, moving) {
    const X = Math.round(bx), Y = Math.round(by), kind = m.ranged ? 'ranged' : 'melee';
    const dt = m.atkAt != null ? tick - m.atkAt : 99;
    const fr = dt <= 1 ? 'atk_b' : m.target && m.target.alive && m.atkT > 0 && m.atkT <= 2 ? 'atk_a' : moving && Math.floor(now / 160 + m.id) % 2 ? 'walk_b' : 'walk_a';
    const im = minionSprite(col, kind + '_' + fr, false), L = X - 6, T = Y - 11;
    x.fillStyle = 'rgba(0,0,0,0.4)'; x.fillRect(X - 4, Y + 3, 9, 1);
    const draw = img => { if (m.team === 1) { x.save(); x.translate(X * 2, 0); x.scale(-1, 1); x.drawImage(img, L, T); x.restore(); } else x.drawImage(img, L, T); };
    draw(im);
    if (m.hitT != null && m.hitT === m._lastTick) { x.globalAlpha = 0.6; draw(minionSprite(col, kind + '_' + fr, true)); x.globalAlpha = 1; }
  }
  function minionOld(x, m, bx, by, col, now) {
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
    const cw = ctx.canvas.width, ch = ctx.canvas.height, MW = 300, MH = 14, X0 = Math.round(cw / 2 - MW / 2), Y0 = G.ARENA_ART ? 8 : ch - MH - 10, k = MW / BW;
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
  // 겹친 영웅을 화면에서만 벌림: 목표 간격(가로 9·세로 16 버퍼 px)보다 가까우면 서로 밀고, 최대 6px까지, 부드럽게 따라감
  function spread(F, list, now) {
    const hs = list.filter(o => o.u.type === 'hero'); F.off = F.off || new Map();
    const tgt = new Map(hs.map(o => [o.u.id, { x: 0, y: 0 }]));
    for (let it = 0; it < 3; it++) for (let i = 0; i < hs.length; i++) for (let j = i + 1; j < hs.length; j++) {
      const a = hs[i], b = hs[j], ta = tgt.get(a.u.id), tb = tgt.get(b.u.id);
      const dx = (b.bx + tb.x) - (a.bx + ta.x), dy = (b.by + tb.y) - (a.by + ta.y);
      const SP = G.SPREAD || { w: 9, h: 16, max: 6 }; // 32px SD 그림(경기장 v4)은 arena_art.js가 더 넓게 설정
      if (Math.abs(dx) >= SP.w || Math.abs(dy) >= SP.h) continue; // 세로로 줄 선 경우도 살짝 엇갈리게(얼굴 가림 완화)
      const px = (SP.w - Math.abs(dx)) / 2 * (dx === 0 ? (a.u.id < b.u.id ? -1 : 1) : -Math.sign(dx)) * 0.5;
      ta.x += px; tb.x -= px;
    }
    const dt = Math.min(50, now - (F.spreadNow || now)); F.spreadNow = now;
    for (const o of hs) {
      const t = tgt.get(o.u.id), cur = F.off.get(o.u.id) || { x: 0, y: 0 };
      const MX = (G.SPREAD || {}).max || 6; t.x = Math.max(-MX, Math.min(MX, t.x)); cur.x += (t.x - cur.x) * Math.min(1, dt * 0.01); F.off.set(o.u.id, cur);
      o.bx += cur.x;
    }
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
  // 영웅 전용 스킬 그림: 3번째 컷(적중)이 실제 적중 순간·자리에 오도록 붙인다. 화면에만 그림(판정·시간 그대로)
  //  범위 스킬(넓은 전장) = 조준 자리에, 떨어지는 틱(0.8초 뒤)에서 2컷 앞당겨 시작 / 즉시 스킬 = 같은 틱에 같이 생긴 효과(빔 끝·베기·치유·보호막·고리) 자리에서 3번째 컷부터
  const FX_TTL0 = { beam: 8, slash: 8, heal: 12, shieldfx: 12, ring: 10 };
  function skillArt(F, sim, e, hc, now) {
    const n = 'skill_' + hc.def.id, o = fxs(n); if (!o) return false;
    const lead = 2 * o.ms; let x = e.x, y = e.y, born = now - lead;
    const q = (sim.pend || []).filter(p => p.src === hc && p.at > sim.tick).pop();
    if (q) { x = q.x; y = q.y; born = Math.max(now - lead, now + (q.at - sim.tick) * 1000 / (G.TPS * (F.speed || 1)) - lead); }
    else {
      const fx = sim.fx || [], i = fx.findIndex(f => f.kind === 'skill' && f.x === e.x && f.y === e.y && f.team === e.team), me = i >= 0 ? fx[i] : null;
      for (let j = i - 1; me && j >= 0; j--) {
        const p = fx[j], t0 = FX_TTL0[p.kind]; if (t0 == null || t0 - p.ttl !== 12 - me.ttl) break; // 같은 틱에 생긴 것만
        if (p.kind === 'beam') { if (p.x1 === e.x && p.y1 === e.y) { x = p.x2; y = p.y2; } break; }
        if (Math.hypot(p.x - e.x, p.y - e.y) < 400) { x = p.x; y = p.y; break; }
      }
    }
    (F.anims || (F.anims = [])).push({ n, x: x / PX, y: Yb(y) + GROUND, born, k: 0.5, flip: x < e.x || (x === e.x && e.team === 1) });
    return true;
  }
  function consume(F, sim, colors, now) {
    const evs = sim.events.splice(0), snd = F.sfx && G.SFX ? G.SFX.play : () => {};
    for (const e of evs) {
      const bx = e.x / PX, by = Yb(e.y);
      if (e.k === 'dmg') {
        if (SET().nums) F.nums.push({ x: e.x, y: e.y - 18, v: e.v, col: e.v >= 180 ? '#ffd34d' : '#ffffff', born: now, big: e.v >= 180, dx: ((F.numK = (F.numK || 0) + 1) % 3 - 1) * 7 });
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
        F.focus = { x: bx, y: by - 16, until: now + (big ? 2400 : 1200) }; snd(big ? 'core' : 'tower');
        F.banners.push({ txt: sim.fm && sim.fm.duo ? (big ? '넥서스 파괴' : '포탑 파괴') : big ? '코어 파괴' : e.kind === 'inner' ? '2차 포탑 파괴' : '1차 포탑 파괴', sub: sim.teams[e.team].spec.name, col: colors[e.team], born: now, dur: big ? 2600 : 1500 });
      } else if (e.k === 'siege') { // 후반 압박(BO3 형식): 4분 '결전의 시간', 이후 단계마다 짧게
        F.banners.push({ txt: e.first ? '결전의 시간' : '압박 강화', sub: `${sim.fm && sim.fm.arena ? '넥서스가' : '구조물이'} 받는 피해 +${Math.round((e.mul - 1) * 100)}%`, col: '#d9a441', born: now, dur: e.first ? 2200 : 1400 });
      } else if (e.k === 'dodge') { // 넓은 전장: 스킬을 피함(피지컬)
        (F.dodges || (F.dodges = [])).push({ id: e.id, x: bx, y: by, col: colors[e.team], born: now });
      } else if (e.k === 'pad') {
        if (!fxAnim(F, 'heal_burst', bx, by, now, 1)) burst(F, bx, by - 4, '#8fe0a0', 14, 1.2, 600);
      } else if (e.k === 'skill') {
        snd('skill'); skillFx(F, e, bx, by, colors[e.team], now);
        const hc = heroNear(sim, e.team, e.x, e.y, 6); if (hc) { const el = elOf(hc.def.id); (F.lastEl || (F.lastEl = []))[e.team] = el; if (!skillArt(F, sim, e, hc, now)) fxAnim(F, 'cast_' + el, bx, by + GROUND, now, 0.5, true); }
      } else if (e.k === 'ult') { // 궁극기(12-14 v2): 영웅 전용 연출(G.ULTFX, 시뮬 시간 기준이라 배속에 맞춰 짧아짐) + 진영 쪽 옆 띠(기술명·영웅). 가운데 배너는 포탑·코어 전용
        const sp = F.speed || 1, spec = G.ULTFX && G.ULTFX[e.hero], def = G.HERO_BY_ID[e.hero];
        burst(F, bx, by - 8, colors[e.team], spec ? 10 : 22, 1.6, 600); if (!spec) burst(F, bx, by - 8, '#fff6d8', 10, 1.1, 400);
        if (sp <= 2) F.slowUntil = Math.max(F.slowUntil || 0, now + 400);
        if (!G.FX_OLD) F.ultDim = { at: now, dur: sp >= 4 ? 260 : 520, x: bx, y: by }; // 궁극기: 전장을 잠깐 어둡게 하고 시전자 둘레만 밝게
        if (spec && e.tick != null) (F.ults || (F.ults = [])).push({ e, spec });
        (F.lastEl || (F.lastEl = []))[e.team] = elOf(e.hero); if (!spec) fxAnim(F, 'ult_' + e.hero, bx, by + GROUND, now, 0.5); // 27-2 궁극기 그림(코드 연출 6명 제외 24명)
        // 궁극기 흔들림(GPT 7차): 영웅별 세기·길이, 경기장만, 중첩 금지, 4배속 이상·설정 끔이면 생략. amp = 720p 기준 화면 px
        const USH = { ironward: [2, 120], twinblade: [1, 80], pyro: [2, 150] }[e.hero];
        if (USH && sp < 4 && SET().shake && !(F.ushake && now < F.ushake.until)) F.ushake = { amp: USH[0], until: now + USH[1] };
        (F.callouts || (F.callouts = [])).push({ team: e.team, name: e.name, hero: def ? def.name : '', pname: e.pname, heroId: e.hero, col: colors[e.team], born: now, dur: sp >= 8 ? 700 : sp >= 4 ? 1000 : 1500 });
        snd('multi');
      }
    }
  }

  // ---------- 메인 그리기 ----------
  // opts: { fx: G.newMatchFx(), alpha: 0~1 틱 사이 보간, now, intro: {a,b,until}, outro: {winner, text} }
  G.drawSim = function (ctx, sim, colors, opts = {}) {
    FIELD = !!sim.field;
    const { W, H } = G.MAP;
    const now = opts.now || performance.now();
    const F = opts.fx || (sim._fx = sim._fx || G.newMatchFx());
    const BW = W / PX, BH = (H + PAD * 2) / PX;
    if (!F.buf) { [F.buf, F.bx] = mk(BW, BH); [F.top, F.tx] = mk(BW, BH); }
    if (!F.structs) F.structs = sim.units.filter(u => u.type === 'struct');
    let x = F.bx;
    // 틱 사이 보간용 위치 기록
    if (sim.tick !== F.lastTick) {
      for (const u of sim.units) { if (u.type === 'struct') continue; const p = F.pos.get(u.id); F.pos.set(u.id, { px: p && sim.tick - F.lastTick === 1 ? p.x : u.x, py: p && sim.tick - F.lastTick === 1 ? p.y : u.y, x: u.x, y: u.y }); u._lastTick = sim.tick; }
      F.lastTick = sim.tick;
    }
    const al = Math.max(0, Math.min(1, opts.alpha ?? 1));
    const P = u => { const p = F.pos.get(u.id); if (!p || Math.abs(p.x - p.px) > 60) return [u.x / PX, Yb(u.y)]; return [(p.px + (p.x - p.px) * al) / PX, Yb(p.py + (p.y - p.py) * al)]; };
    consume(F, sim, colors, now);

    // 경기장 그림 층(G.ARENA_ART)이 있으면 배경·장식은 그쪽이 화면 격자에 직접 그리고, 버퍼는 투명하게 비운다
    const ART = FIELD ? null : G.ARENA_ART;
    const AR = FIELD && sim.field.arena && G.A31_META && !G.A31_OFF && !!aImg('img/arena31/ground.png'); // 31차 넥서스 전장 그림
    BW_ = BW; BH_ = BH;
    if (ART || AR) x.clearRect(0, 0, BW, BH); else x.drawImage(FIELD ? bakeField(sim) : bakeBg(colors), 0, 0);
    if (!ART && !FIELD) {
      // 안개 띠 (움직임)
      for (let i = 0; i < 3; i++) {
        const yy = i === 0 ? 8 : i === 1 ? BH - 10 : BH - 5, off = ((now / (60 + i * 30)) % BW);
        x.fillStyle = 'rgba(120,110,150,0.06)';
        for (let k = -1; k < 2; k++) x.fillRect(Math.round(off + k * BW - 40), yy, 160, 2);
      }
      // 횃불(난간 기둥 위)과 빛 웅덩이
      const topY = Math.round(Yb(G.MAP.CY - G.MAP.HALF) - 4);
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
        const inBridge = e.y > topY - 2 && e.y < Math.round(Yb(G.MAP.CY + G.MAP.HALF) + 4) + 2; if (inBridge) continue;
        x.fillStyle = e.c; x.globalAlpha = 0.35 + 0.35 * Math.sin(now / 300 + e.x); x.fillRect(Math.round(e.x + Math.sin(now / 900 + e.y) * 2), Math.round(e.y), 1, 1); x.globalAlpha = 1;
      }
    }
    // 회복 발판(BO3 형식): 밝은 돌 테두리 판. 켜짐 = 초록 문양 맥동 + 위로 오르는 작은 빛 / 꺼짐 = 회색 문양 + 테두리 둘레에 다시 켜질 때까지 진행(금색 점)
    if (sim.pads) for (const pd of sim.pads) {
      const cx = Math.round(pd.x / PX), cy = Math.round(Yb(pd.y)), on = sim.tick >= pd.readyAt, P = sim.fm.pads, RX = 16, RY = 6;
      if (AR) continue; // 31차 전장: 화면 격자에서 그림(아래 a31pads)
      const PON = fxs('heal_pad_on'), POFF = fxs('heal_pad_off');
      if (PON && POFF) { // 27-2 발판 그림: 버퍼 1px = 원본 1px(경기장·미니언과 같은 밀도). 꺼짐이면 다시 켜질 때까지 진행 점은 그대로
        const o = on ? PON : POFF, fi = on ? Math.floor(now / PON.ms) % 4 : 0; x.drawImage(o.im, fi * 40, 0, 40, 20, cx - 20, cy - 10, 40, 20);
        if (!on) { const k = Math.floor((1 - Math.max(0, pd.readyAt - sim.tick) / P.cd) * 16); for (let i = 0; i < 16; i++) { const an = Math.PI + i / 16 * Math.PI * 2, px = Math.round(cx + Math.cos(an) * (RX + 3)), py = Math.round(cy + Math.sin(an) * (RY + 3)); x.fillStyle = i < k ? '#e0b85a' : '#3a342e'; x.fillRect(px, py, 1, 1); } }
        continue;
      }
      const ell = (rx, ry, col) => { x.fillStyle = col; for (let i = -rx; i <= rx; i++) { const h = Math.round(Math.sqrt(Math.max(0, 1 - (i / (rx + 0.5)) ** 2)) * ry); x.fillRect(cx + i, cy - h, 1, h * 2 + 1); } };
      ell(RX + 1, RY + 1, '#2b2622'); ell(RX, RY, '#9a9086'); ell(RX - 2, RY - 1, '#6e665e'); ell(RX - 4, RY - 2, on ? '#35573f' : '#4a443e');
      x.fillStyle = '#b9afa3'; for (let i = -RX + 4; i <= RX - 6; i++) x.fillRect(cx + i, cy - RY, 1, 1); // 테두리 윗면 밝은 줄
      const rune = (col) => { x.fillStyle = col; x.fillRect(cx - 1, cy - 3, 3, 7); x.fillRect(cx - 6, cy - 1, 13, 3); x.fillRect(cx - 4, cy - 2, 1, 1); x.fillRect(cx + 4, cy - 2, 1, 1); x.fillRect(cx - 4, cy + 2, 1, 1); x.fillRect(cx + 4, cy + 2, 1, 1); };
      if (on) { const pulse = 0.6 + 0.3 * Math.sin(now / 280); rune(`rgba(120,214,140,${pulse})`); x.fillStyle = `rgba(214,255,220,${pulse})`; x.fillRect(cx, cy - 2, 1, 5); x.fillRect(cx - 5, cy, 11, 1);
        for (let k = 0; k < 3; k++) { const ph = ((now / 900 + k / 3) % 1), sx = cx + [-7, 1, 6][k], sy = Math.round(cy - 2 - ph * 14); x.fillStyle = `rgba(170,240,180,${0.8 * (1 - ph)})`; x.fillRect(sx, sy, 1, 2); } }
      else { rune('#5c564f'); const k = Math.floor((1 - Math.max(0, pd.readyAt - sim.tick) / P.cd) * 16); for (let i = 0; i < 16; i++) { const an = Math.PI + i / 16 * Math.PI * 2, px = Math.round(cx + Math.cos(an) * (RX - 1)), py = Math.round(cy + Math.sin(an) * (RY - 0.5)); x.fillStyle = i < k ? '#e0b85a' : '#3a342e'; x.fillRect(px, py, 1, 1); } }
    }
    // 구조물 (y 순)
    for (const s of F.structs) {
      if (AR) break; // 넥서스 전장: 아래 화면 격자 층에서 y 순으로
      const bx = s.x / PX, by = Yb(s.y) + 8;
      // 새 그림 훅(12-13 경기장 재설계): G.STRUCT_ART.draw(x, 상태)가 true면 기본 도형을 그리지 않는다
      // 상태: kind(core/inner/outer)·team·hp(0~1)·stage(0 멀쩡/1 금/2 크게 금/3 파괴)·vul·aim(대상 있음)·fired(이번 틱 공격)·hit(이번 틱 피격)·now
      if (G.STRUCT_ART) { const hp = s.alive ? s.hp / s.maxHp : 0;
        if (G.STRUCT_ART.draw(x, { s, bx, by, kind: s.kind, team: s.team, hp, stage: !s.alive ? 3 : hp < 0.34 ? 2 : hp < 0.67 ? 1 : 0, vul: s.alive && sim.vulnerable(s), aim: !!(s.target && s.target.alive), aimHero: !!(s.target && s.target.type === 'hero'), fired: s.atkAt === sim.tick, stack: s.stack, hit: s.hitT === sim.tick, now, colors })) continue; }
      if (!s.alive) { rubble(x, bx, by, s.kind === 'core'); continue; }
      const vul = sim.vulnerable(s);
      if (s.kind === 'core') core(x, bx, by, colors[s.team], s.hp / s.maxHp, vul, now);
      else tower(x, bx, by, colors[s.team], s.hp / s.maxHp, vul, now);
      if (s.hitT === sim.tick) { x.fillStyle = 'rgba(255,255,255,0.25)'; x.fillRect(Math.round(bx) - 7, Math.round(by) - 21, 14, 22); }
    }
    // 범위 고리(아래층)
    for (const f of sim.fx) {
      if (f.kind === 'tele') { // 범위 스킬 조준 표시(넓은 전장): 떨어질 자리 테두리 + 안쪽이 차오름. 이 사이에 피지컬 좋은 선수는 빠져나간다
        const T = Math.max(f.ttl, G.__TELE || 8), k = 1 - f.ttl / T, rr = f.r / PX, cx = f.x / PX, cy = Yb(f.y), n = Math.max(24, Math.round(rr * 5));
        x.fillStyle = hexA(colors[f.team], 0.18 + 0.22 * k);
        for (let yy = -Math.floor(rr * 0.75); yy <= rr * 0.75; yy++) { const w = Math.floor(Math.sqrt(Math.max(0, 1 - (yy / (rr * 0.75)) ** 2)) * rr * k); if (w > 0) x.fillRect(Math.round(cx - w), Math.round(cy + yy), w * 2, 1); }
        x.fillStyle = hexA(colors[f.team], 0.9);
        for (let i = 0; i < n; i += 2) { const an = i / n * Math.PI * 2; x.fillRect(Math.round(cx + Math.cos(an) * rr), Math.round(cy + Math.sin(an) * rr * 0.75), 1, 1); }
        continue;
      }
      if (f.kind !== 'ring') continue;
      const a = Math.min(1, f.ttl / 8), rr = f.r * (1.1 - f.ttl / 30) / PX, cx = f.x / PX, cy = Yb(f.y);
      x.fillStyle = f.ally ? `rgba(140,255,200,${a * 0.8})` : hexA(colors[f.team], a);
      const n = Math.max(24, Math.round(rr * 4));
      for (let i = 0; i < n; i++) { const an = i / n * Math.PI * 2; x.fillRect(Math.round(cx + Math.cos(an) * rr), Math.round(cy + Math.sin(an) * rr * 0.75), 1, 1); }
      if (!f.ally) { x.fillStyle = hexA(colors[f.team], a * 0.15); x.fillRect(Math.round(cx - rr * 0.7), Math.round(cy - rr * 0.5), Math.round(rr * 1.4), Math.round(rr)); }
    }
    // 유닛: 시뮬 좌표는 그대로 두고, 화면에서만 겹친 영웅을 살짝 벌린다(경기 결과와 무관)
    const list = sim.units.filter(u => u.alive && !u.dead && u.type !== 'struct').map(u => { const [bx, by] = P(u); return { u, bx, by }; });
    spread(F, list, now);
    list.sort((a, b) => a.by - b.by);
    const scr = [], bars = [], over = [];
    for (const { u, bx, by } of list) {
      x.globalAlpha = 1;
      if (u.type === 'minion') { const fp = F.pos.get(u.id); if (G.MINION_OLD) minionOld(x, u, bx, by, colors[u.team], now); else minion(x, u, bx, by, colors[u.team], now, sim.tick, !!fp && Math.hypot(fp.x - fp.px, fp.y - fp.py) > 0.3); continue; }
      const h = u, c = colors[h.team], X = Math.round(bx), Y = Math.round(by);
      const hidA = FIELD && h.bush >= 0 && sim.vis && !sim.vis[1 - h.team].has(h.id) ? (AR ? 0.5 : 0.42) : 1; // 수풀에 숨어 상대가 못 보는 영웅: 감독(관전자)에게는 반투명
      x.globalAlpha = hidA;
      const moving = F.pos.get(h.id) && Math.abs(F.pos.get(h.id).x - F.pos.get(h.id).px) > 0.5;
      const bob = 0; // 12-14 2차 피드백: 걷을 때 통통 튀지 않게(발은 땅에)
      if (AR) { const shI = aImg('img/arena31/shadow.png'); if (shI) scr.push({ im: shI, s: A31.shS || (A31.shS = { fw: 26, fh: 9, frames: 1, ax: 13, ay: 4, scale: 0.5 }), fi: 0, fx: bx, fy: by + GROUND - 0.5, z: by + GROUND - 0.6, a: hidA }); }
      else { x.fillStyle = 'rgba(0,0,0,0.45)'; x.fillRect(X - 8, Y + 8, 16, 2); x.fillRect(X - 6, Y + 10, 12, 1); }
      const sprite = G.motionImg(h.def.id) || G.unitImg(h.def.id);
      if (sprite) {
        const s = G.unitSpec(h.def.id, sprite), k = s.scale;
        // 걷기: stride(원본 px/프레임)가 있으면 실제 이동 거리로 프레임을 넘겨 발 미끄러짐을 없앤다. 없으면 시간 기준
        let fi;
        if (s.stride && s.walkOK) {
          const W = F.walkD || (F.walkD = new Map()); let w = W.get(h.id); if (!w) W.set(h.id, w = { x: bx, y: by, d: 0 });
          if (moving) w.d += Math.hypot(bx - w.x, (by - w.y) / YS()); w.x = bx; w.y = by;
          fi = moving ? s.walk[Math.floor(w.d / (s.stride * k)) % s.walk.length] : s.idleAv[Math.floor(now / s.idleMs + h.id) % s.idleAv.length];
        } else fi = pickFrame(s, moving, now, h.id);
        // 피격 번쩍임: 시뮬 틱이 아니라 실제 표시 시간(60ms)으로 관리, 연속 피격은 150ms마다 한 번만 → 배속을 올려도 계속 하얘지지 않음
        const HF = F.hitF || (F.hitF = new Map()); let hf = HF.get(h.id); if (!hf) HF.set(h.id, hf = { t: h.hitT, at: -1e9 });
        if (h.hitT != null && h.hitT !== hf.t) { hf.t = h.hitT; if (now - hf.at > 150) hf.at = now; }
        if (s.atk && h.atkAt != null) { // 공격 동작: 공격한 틱에 2번 컷(타격·발사), 다음 틱 3번 컷, 다음 공격 직전(남은 대기 1틱 이하, 계속 싸우는 중) 1번 컷
          const e = sim.tick - h.atkAt + al;
          if (e < 1) fi = s.atk[2]; else if (e < 2) fi = s.atk[3]; else if (h.atkT != null && h.atkT <= 1 && sim.tick - h.atkAt <= (h.as || 10) + 3) fi = s.atk[1];
        }
        const lunge = s.atk ? 0 : h.atkAt != null && sim.tick - h.atkAt <= 1 ? Math.sign((h.atkTx ?? X * PX) - h.x) * (h.range > 80 ? -1 : 3) : 0;
        const bobS = 0;
        const flip = h.team === 1, fy = Y + GROUND - bobS, hit = now - hf.at < 60;
        const recoil = !G.FX_OLD && now - hf.at < 90 ? (h.team === 0 ? -1 : 1) : 0; // 맞으면 뒤로 1px 밀림(90ms, 타격감·화면만)
        if (opts.sel === h.id) { x.fillStyle = '#f4efe2'; x.fillRect(X - 9, Y + 7, 18, 1); x.fillRect(X - 11, Y + 8, 2, 3); x.fillRect(X + 9, Y + 8, 2, 3); x.fillRect(X - 9, Y + 11, 18, 1); }
        // 팀색 발판 고리
        x.fillStyle = hexA(c, 0.8); x.fillRect(X - 7, Y + 8, 14, 1); x.fillRect(X - 9, Y + 9, 2, 1); x.fillRect(X + 7, Y + 9, 2, 1); x.fillRect(X - 7, Y + 10, 14, 1);
        if (s.layer === 'screen') scr.push({ im: sprite, s, fi, fx: bx + lunge + recoil, fy: by + GROUND - bobS, flip, hit, a: hidA });
        else { blit(x, sprite, s, fi, X + lunge, fy, k, flip); if (hit) { x.globalAlpha = 0.7 * hidA; blit(x, whiteOf(sprite), s, fi, X + lunge, fy, k, flip); } }
        x.globalAlpha = 1;
        const topS = fy - (s.ay - s.head) * k;
        over.push({ h, X, Y, top: topS });
        const hh = (s.ay - s.head) * k, fl = s.face; // 얼굴 영역(원본 좌표 [x0,y0,x1,y1] 또는 머리 높이로 추정) → 다른 영웅 체력바가 피한다
        const face = fl ? { l: X + lunge + (flip ? s.ax - fl[2] : fl[0] - s.ax) * k, r: X + lunge + (flip ? s.ax - fl[0] : fl[2] - s.ax) * k, t: fy + (fl[1] - s.ay) * k, b: fy + (fl[3] - s.ay) * k }
          : { l: X - hh * 0.3, r: X + hh * 0.3, t: topS, b: topS + hh * 0.45 };
        const BW_ = G.BAR_W || 17;
        bars.push({ h, X: X - Math.floor(BW_ / 2), Y: topS - 6, w: BW_, pct: h.hp / h.maxHp, c, sh: h.shield / h.maxHp, item: h.itemLv, by, face, hid: hidA });
        continue;
      }
      // 그림이 없을 때: 초상 칩 16x16
      const key = h.def.id, imgCache = F.chips || (F.chips = {});
      if (!imgCache[key]) {
        const im = G.heroImg(key);
        if (im) { const [cc, cx2] = mk(16, 16); cx2.imageSmoothingEnabled = true; const S = im.naturalWidth; cx2.drawImage(im, S * 0.1, S * 0.02, S * 0.8, S * 0.8, 0, 0, 16, 16); imgCache[key] = cc; }
      }
      const top = Y - 10 - bob;
      x.fillStyle = '#0b0a0c'; x.fillRect(X - 10, top - 2, 20, 20);
      x.fillStyle = c; x.fillRect(X - 9, top - 1, 18, 1); x.fillRect(X - 9, top + 16, 18, 1); x.fillRect(X - 9, top - 1, 1, 18); x.fillRect(X + 8, top - 1, 1, 18);
      if (imgCache[key]) {
        x.save(); if (h.team === 1) { x.translate(X * 2, 0); x.scale(-1, 1); } x.drawImage(imgCache[key], X - 8, top); x.restore();
      } else { x.fillStyle = ROLE_COLOR[h.def.role]; x.fillRect(X - 8, top, 16, 16); }
      x.fillStyle = ROLE_COLOR[h.def.role]; x.fillRect(X - 8, top + 14, 16, 2);
      if (h.hitT === sim.tick) { x.fillStyle = 'rgba(255,255,255,0.55)'; x.fillRect(X - 8, top, 16, 16); }
      if (h.buffAtkT > 0 || h.buffAsT > 0) { x.fillStyle = 'rgba(255,140,60,0.8)'; for (let i = 0; i < 4; i++) { const k = (Math.floor(now / 90) + i * 3) % 12; x.fillRect(X - 7 + k, top + 14 - ((now / 40 + i * 7) % 16), 1, 2); } }
      over.push({ h, X, Y: top + 7 - 8, top, chip: true });
      bars.push({ h, X: X - 10, Y: top - 6, w: 20, pct: h.hp / h.maxHp, c, sh: h.shield / h.maxHp, item: h.itemLv, by, face: { l: X - 8, r: X + 8, t: top, b: top + 10 } });
    }
    if (AR) { // 31차 넥서스 전장: 장애물 조각(원마다 하나)·수풀·넥서스를 영웅과 함께 발 위치(y) 순으로. 뒤에 영웅이 가려지면 반투명
      const M = G.A31_META, hv = sim.heroes.filter(h => !h.dead);
      for (const p of M.pieces.concat(M.bushes)) { const im = aImg('img/arena31/' + p.f); if (!im) continue;
        const s = p._s || (p._s = { fw: p.w, fh: p.h, frames: 1, ax: 0, ay: 0, scale: 0.5 });
        let a = 1;
        if (p.k === 'bush') { if (hv.some(h => h.bush === p.i)) a = 0.62; }
        else if (hv.some(h => h.y < p.base && h.y > p.y + 10 && h.x > p.x - 16 && h.x < p.x + p.w + 16)) a = 0.5;
        scr.push({ im, s, fi: 0, fx: p.x / PX, fy: Yb(p.y), z: Yb(p.base), a }); }
      for (const n of F.structs) { if (n.kind !== 'core') continue;
        const hp = n.alive ? n.hp / n.maxHp : 0, stg = !n.alive ? 3 : hp < 0.34 ? 2 : hp < 0.67 ? 1 : 0;
        const im = aImg(`img/arena_v4/core_${n.team ? 'red' : 'blue'}${stg ? '_s' + stg : ''}.png`) || aImg(`img/arena_v4/core_${n.team ? 'red' : 'blue'}.png`); if (!im) continue;
        const NHF = F.nexHit || (F.nexHit = {}), hf = NHF[n.id] || (NHF[n.id] = { t: n.hitT, at: -1e9 }); if (n.hitT != null && n.hitT !== hf.t) { hf.t = n.hitT; if (now - hf.at > 160) hf.at = now; }
        const ND = F.nexDie || (F.nexDie = {}), nd = ND[n.id] || (ND[n.id] = { alive: n.alive, at: -1e9 }); if (nd.alive && !n.alive) nd.at = now; nd.alive = n.alive;
        const bi = aImg(`img/arena31/nexus_break_${n.team ? 'red' : 'blue'}.png`), bf = 3 + Math.floor((now - nd.at) / 65); // GPT 파괴 시트: 파열(3번 컷)부터 7번까지 한 번, 그 뒤 기존 폐허
        if (!n.alive && bi && bf <= 7) scr.push({ im: bi, s: A31.nbS || (A31.nbS = { fw: 80, fh: 80, frames: 8, ax: 40, ay: 66, scale: 0.75 }), fi: bf, fx: n.x / PX, fy: Yb(n.y + 18), z: Yb(n.y + 24) });
        else scr.push({ im, s: A31.nexS || (A31.nexS = { fw: 80, fh: 80, frames: 1, ax: 40, ay: 66, scale: 0.75 }), fi: 0, fx: n.x / PX, fy: Yb(n.y + 18), z: Yb(n.y + 24), hit: n.alive && now - hf.at < 70 });
        const hi = aImg('img/arena31/nexus_hit.png'), hk = Math.floor((now - hf.at) / 55); // GPT 피격 48×48×4(55ms 한 번)
        if (hi && n.alive && hk < 4) { const j = (hf.at % 7) - 3; scr.push({ im: hi, s: A31.nhS || (A31.nhS = { fw: 48, fh: 48, frames: 4, ax: 24, ay: 24, scale: 0.5 }), fi: hk, fx: n.x / PX + j, fy: Yb(n.y - 30) + (hf.at % 5) - 2, z: Yb(n.y + 25) }); }
        if (n.alive) { const lit = 0.5 + 0.5 * Math.sin(now / 420 + n.team * 2); (F.nexGlow || (F.nexGlow = {}))[n.id] = { x: n.x / PX, y: Yb(n.y) - 22, a: (0.10 + 0.08 * lit) * (0.6 + 0.4 * hp), col: colors[n.team] }; } else if (F.nexGlow) delete F.nexGlow[n.id]; }
      scr.sort((a, b) => (a.z ?? a.fy) - (b.z ?? b.fy));
    }
    // ---- 위층 버퍼: 상태 표시·체력바·효과 (화면 격자 유닛보다 위에 합성) ----
    F.bx.globalAlpha = 1; x = F.tx; x.clearRect(0, 0, BW, BH);
    for (const o of over) {
      const { h, X } = o, cy = o.chip ? o.top + 7 : o.Y - 8, sr = o.chip ? 11 : 12, sry = o.chip ? 11 : 14;
      if (h.shield > 0) { x.fillStyle = 'rgba(210,235,255,0.55)'; for (let i = 0; i < 28; i += 2) { const an = i / 28 * Math.PI * 2 + now / 300; x.fillRect(Math.round(X + Math.cos(an) * sr), Math.round(cy + Math.sin(an) * sry), 1, 1); } }
      if (h.stun > 0) { x.fillStyle = '#ffe066'; for (let i = 0; i < 3; i++) { const an = now / 160 + i * 2.1; x.fillRect(Math.round(X + Math.cos(an) * 6), Math.round(o.top - 4 + Math.sin(an) * 2), 1, 1); } }
    }
    // 이름표 = 이름 + 체력바 한 덩어리(머리 위). 앞(화면 아래)에 선 영웅부터 자리를 잡고,
    // 겹치면 한 칸 위로, 그래도 겹치면 이름은 빼고 체력바만 남긴다. 겹침 판정은 버퍼 px
    const Zp = opts.zoom || PX, nameH = Math.ceil(14 / Zp), showNames = !opts.noNames && SET().names; // 꺼져 있으면 체력바만, 이름은 마우스를 올리거나 고른 선수만
    ctx.font = `12px ${G.PIXEL_FONT}`;
    // 자리 잡는 순서: 고른 선수 → 앞(화면 아래)에 선 영웅. 이미 놓인 체력바와 다른 영웅 얼굴을 피하고,
    // 지난 프레임에 쓴 높이를 먼저 시도해 체력바가 프레임마다 튀지 않게 한다
    const placedB = [], ov = (r, q) => r.l < q.r && q.l < r.r && r.t < q.b && q.t < r.b;
    const BO = F.barOff || (F.barOff = new Map());
    const order = bars.slice().sort((a, b2) => (b2.h.id === opts.sel) - (a.h.id === opts.sel) || b2.by - a.by);
    for (const b of order) {
      const X = Math.round(b.X), cx = X + b.w / 2, nw = showNames ? Math.ceil(ctx.measureText(b.h.player.name).width / Zp) + 2 : 0;
      b.ic = statusList(b.h); const iw = b.ic.length * 8; // 상태 아이콘(7px)은 체력바 오른쪽 끝에 붙여 한 덩어리로 자리를 잡는다
      const rect = (y, nm) => ({ l: Math.min(X - 1, nm ? cx - nw / 2 : X - 1), r: Math.max(X + b.w + 1 + iw, nm ? cx + nw / 2 : 0), t: Math.min(y - (nm ? nameH + 1 : 1) - (b.item ? 2 : 0), iw ? y - 3 : 1e9), b: y + (iw ? 5 : 3) });
      // 후보(지난 높이·기본·한두 칸 위) 중 비용이 가장 작은 곳: 체력바끼리 겹침 > 다른 영웅 얼굴 가림 > 높이 바뀜 > 위로 올라간 거리
      const area = (r, q) => Math.max(0, Math.min(r.r, q.r) - Math.max(r.l, q.l)) * Math.max(0, Math.min(r.b, q.b) - Math.max(r.t, q.t));
      const wF = G.__noFaceAvoid ? 0 : (G.BAR_FACE_W ?? 3);
      const cost = (r, o, nm) => placedB.reduce((a2, q) => a2 + area(r, q), 0) * 6 + bars.reduce((a2, o2) => a2 + (o2 !== b ? area(r, o2.face) : 0), 0) * wF + (o !== prev ? (G.BAR_HYST ?? 24) : 0) - o * (G.BAR_UPW ?? 12) + (showNames && !nm ? 30 : 0);
      const y0 = Math.round(b.Y), H1 = rect(y0, showNames), step = H1.b - H1.t, prev = BO.get(b.h.id);
      const offs = [...new Set([prev, 0, -Math.ceil(step / 2), -step].filter(v => v != null))]; // 주인에게서 멀리 떨어지지 않게 최대 한 칸만
      let pick = null;
      for (const nm of showNames ? [true, false] : [false]) for (const o of offs) { const r = rect(y0 + o, nm), c = cost(r, o, nm); if (!pick || c < pick.c) pick = { o, nm, r, c }; }
      BO.set(b.h.id, pick.o); placedB.push(pick.r); b.y = y0 + pick.o; b.name = pick.nm; b.rect = pick.r;
      const st = G.__barStats; if (st) { st.n++; if (bars.some(o => o !== b && ov(pick.r, o.face))) st.face++; if (prev != null && prev !== pick.o) st.jump++; if (placedB.slice(0, -1).some(q => ov(pick.r, q))) st.bar++; const fa = b.face, A0 = area(fa, fa) || 1; if (bars.some(o2 => o2 !== b && o2.by > b.by && area(fa, { l: o2.X + o2.w / 2 - 11, r: o2.X + o2.w / 2 + 11, t: o2.Y + 6, b: o2.by + 7 }) > 0.4 * A0)) st.body = (st.body || 0) + 1; } // 시험용 집계
    }
    // 다른 영웅 얼굴에 겹친 체력바만 반투명(고른 선수는 항상 불투명). 투명도는 약 0.12초에 걸쳐 바뀌어 깜빡이지 않게
    const BA = F.barA || (F.barA = new Map()), dtB = Math.min(50, now - (F.barNow ?? now)); F.barNow = now;
    for (const b of bars) {
      const want = b.h.id !== opts.sel && b.rect && bars.some(o => o !== b && ov(b.rect, o.face)) ? (G.BAR_FACE_A ?? 0.6) : 1;
      let a = BA.get(b.h.id) ?? want; a += (want - a) * Math.min(1, dtB / 120); BA.set(b.h.id, a);
      x.globalAlpha = a * (b.hid || 1); hpBar(x, b.X, b.y, b.w, b.pct, b.c, b.sh, 2); if (b.item) { x.fillStyle = '#ffd34d'; for (let i = 0; i < b.item; i++) x.fillRect(b.X + i * 3, b.y - 2, 2, 1); }
      if (b.ic && b.ic.length) { x.globalAlpha = 1; b.ic.forEach((k, i) => x.drawImage(statusIcon(k), Math.round(b.X + b.w + 2 + i * 8), Math.round(b.y - 3))); }
    }
    x.globalAlpha = 1;
    if (AR) for (const n of F.structs) { if (n.kind !== 'core' || !n.alive) continue; const X = Math.round(n.x / PX) - 20, Y = Math.round(Yb(n.y)) - 50; // 넥서스 체력바(넓게)
      x.fillStyle = '#0b0a0c'; x.fillRect(X - 1, Y - 1, 42, 5); hpBar(x, X, Y, 40, n.hp / n.maxHp, colors[n.team], 0, 3); }
    // 27-2 효과 그림: 새로 생긴 효과를 한 번만 보고 그림을 붙인다(시전자·공격자는 위치·공격 시각으로 찾음, 시뮬은 건드리지 않음)
    const FXI = F.fxInfo || (F.fxInfo = new WeakMap()), live = new Set(), now27 = [], OFF = F.off, offX = id => (OFF && id != null && OFF.get(id)) ? OFF.get(id).x : 0;
    if (!G.FX_OLD) for (const f of sim.fx) {
      let inf = FXI.get(f);
      if (!inf) {
        inf = {}; FXI.set(f, inf);
        if (f.kind === 'shot' && !f.big) { const u = sim.units.find(v => v.id === f.s); if (u && u.def && fxs('projectile_' + u.def.id)) { inf.n = 'projectile_' + u.def.id; inf.el = elOf(u.def.id); } }
        else if (f.kind === 'slash' && !f.big) { const u = heroNear(sim, f.team, f.x, f.y, 70, v => v.atkAt != null && sim.tick - v.atkAt <= 3 && !(v.range > 80)); if (u && fxs('hit_' + elOf(u.def.id))) { inf.hit = 1; fxAnim(F, 'hit_' + elOf(u.def.id), f.x / PX + offX(f.d), Yb(f.y) - 4, now); } }
        else if ((f.kind === 'slash' && f.big) || f.kind === 'beam' || (f.kind === 'ring' && !f.ally && f.ttl >= 8)) {
          const el = (F.lastEl && F.lastEl[f.team]) || 'physical', X = f.kind === 'beam' ? f.x2 : f.x, Y = f.kind === 'beam' ? f.y2 : f.y;
          // 크기는 영웅과 같은 밀도(0.5)~0.75배까지만(도트 크기 섞임 방지). 시전자 둘레 범위(회전·포효 등)는 영웅 아래 층에 깔아 시전자를 가리지 않게
          const self = f.kind === 'ring' && heroNear(sim, f.team, f.x, f.y, 12);
          fxAnim(F, 'burst_' + el, X / PX, Yb(Y) - 2, now, f.kind === 'ring' ? Math.max(0.5, Math.min(0.75, f.r / PX / 60)) : 0.5, !!self);
        }
      }
      if (inf.n) live.add(f);
    }
    // 투사체가 사라지면(도착) 적중 그림
    const SH = F.shots || (F.shots = new Map());
    for (const [f, v] of SH) if (!live.has(f)) { SH.delete(f); fxAnim(F, 'hit_' + v.el, v.ex, v.ey, now); }
    // 위층 효과
    for (const f of sim.fx) {
      const a = Math.min(1, f.ttl / 6);
      const inf = FXI.get(f);
      if (inf && inf.hit) continue; // 영웅 근접 적중은 그림으로
      if (f.kind === 'shot' && inf && inf.n) {
        const t = 1 - f.ttl / 4, sx = f.x1 / PX + offX(f.s), sy = Yb(f.y1) - 6, ex = f.x2 / PX + offX(f.d), ey = Yb(f.y2) - 4;
        now27.push({ n: inf.n, x: sx + (ex - sx) * t, y: sy + (ey - sy) * t, born: 0, k: 0.5, rot: Math.atan2(ey - sy, ex - sx) });
        SH.set(f, { el: inf.el, ex, ey }); continue;
      }
      if (f.kind === 'shot') {
        const OF = F.off, ox = id => (OF && id != null && OF.get(id)) ? OF.get(id).x : 0; // 영웅 화면 분산(spread)만큼 시작·도착점도 옮김
        const t = 1 - f.ttl / 4, sx = f.x1 / PX + ox(f.s), sy = Yb(f.y1) - 6, ex = f.x2 / PX + ox(f.d), ey = Yb(f.y2) - 4;
        const px = Math.round(sx + (ex - sx) * t), py = Math.round(sy + (ey - sy) * t);
        if (f.big) { x.fillStyle = '#ff8a2a'; x.fillRect(px - 1, py - 1, 3, 3); x.fillStyle = '#ffe08a'; x.fillRect(px, py, 1, 1); x.fillStyle = 'rgba(255,120,40,0.5)'; x.fillRect(Math.round(px - (ex - sx) * 0.08), Math.round(py - (ey - sy) * 0.08), 2, 2); }
        else { x.fillStyle = shade(colors[f.team], 1.4); x.fillRect(px - 1, py, 3, 1); x.fillStyle = '#ffffff'; x.fillRect(px, py, 1, 1); }
      } else if (f.kind === 'slash') {
        const cx = Math.round(f.x / PX + ((F.off && f.d != null && F.off.get(f.d)) ? F.off.get(f.d).x : 0)), cy = Math.round(Yb(f.y)) - 2, s = f.big ? 6 : 3, k = 3 - Math.min(3, f.ttl);
        x.fillStyle = `rgba(255,255,255,${a})`;
        for (let i = -s; i <= s; i++) x.fillRect(cx + i, cy - Math.round(Math.sqrt(Math.max(0, s * s - i * i)) * 0.6) + k, 1, 1);
        if (f.big) { x.fillStyle = hexA(colors[f.team], a); for (let i = -s; i <= s; i++) x.fillRect(cx + i, cy - Math.round(Math.sqrt(Math.max(0, s * s - i * i)) * 0.6) + k + 1, 1, 1); }
      } else if (f.kind === 'beam') {
        if (f.miss) x.globalAlpha = 0.45; // 빗나간 직선 스킬은 흐리게(대상은 '회피')
        const sx = f.x1 / PX, sy = Yb(f.y1) - 6, ex = f.x2 / PX, ey = Yb(f.y2) - 6, n = Math.max(2, Math.round(Math.hypot(ex - sx, ey - sy) / 4));
        const rr = prng(f.x1 + f.ttl * 7);
        for (let i = 0; i <= n; i++) { const t = i / n, jx = (rr() - 0.5) * 2, jy = (rr() - 0.5) * 3; x.fillStyle = hexA(colors[f.team], a); x.fillRect(Math.round(sx + (ex - sx) * t + jx) - 1, Math.round(sy + (ey - sy) * t + jy) - 1, 2, 2); x.fillStyle = `rgba(255,255,255,${a})`; x.fillRect(Math.round(sx + (ex - sx) * t + jx), Math.round(sy + (ey - sy) * t + jy), 1, 1); }
        x.globalAlpha = 1;
      } else if (f.kind === 'heal') {
        const cx = Math.round(f.x / PX), cy = Math.round(Yb(f.y)) - 12 - (12 - f.ttl);
        x.fillStyle = `rgba(120,255,150,${a})`; x.fillRect(cx - 1, cy - 2, 2, 5); x.fillRect(cx - 3, cy, 6, 1);
      } else if (f.kind === 'shieldfx') {
        const cx = f.x / PX, cy = Yb(f.y) - 2;
        x.fillStyle = `rgba(210,240,255,${a})`; for (let i = 0; i < 32; i++) { const an = i / 32 * Math.PI * 2; x.fillRect(Math.round(cx + Math.cos(an) * 10), Math.round(cy + Math.sin(an) * 10), 1, 1); }
      }
    }
    // 쓰러지는 연출 (스프라이트가 옆으로 넘어지며 사라짐)
    if (F.ghosts) {
      F.ghosts = F.ghosts.filter(g => now - g.born < 700);
      for (const g of F.ghosts) {
        const im = G.motionImg(g.id) || G.unitImg(g.id); if (!im) continue;
        const s = G.unitSpec(g.id, im), t = (now - g.born) / 700, X = Math.round(g.x), Y = Math.round(g.y);
        if (s.death) { scr.push({ im, s, fi: s.death[Math.min(3, Math.floor(t * 4 / 0.7))], fx: g.x, fy: g.y + GROUND, flip: g.flip, ghost: t < 0.75 ? 1 : (1 - t) * 4, rot: 0 }); continue; } // 쓰러짐 4컷(0.5초) 뒤 흐려짐
        if (s.layer === 'screen') { scr.push({ im, s, fi: 0, fx: g.x, fy: g.y + GROUND, flip: g.flip, ghost: 1 - t, rot: (g.flip ? 1 : -1) * Math.min(1, t * 2.5) * Math.PI / 2 }); continue; }
        x.save(); x.globalAlpha = 1 - t; x.translate(X, Y + GROUND); x.rotate((g.flip ? 1 : -1) * Math.min(1, t * 2.5) * Math.PI / 2);
        blit(x, im, s, 0, 0, 0, s.scale, g.flip); x.restore();
      }
      x.globalAlpha = 1;
    }
    if (opts.outro && opts.outro.good && !F.confetti && now >= opts.outro.born) {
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
    // 궁극기 전용 연출(js/ultfx.js). 위치는 화면에 보이는 자리(보간·분산 반영), 시간은 시뮬 시간(배속과 같이 흐름)
    if (F.ults && F.ults.length) {
      const tnow = sim.tick - 1 + al; // P 와 같은 표시 시점(이전 틱→현재 틱 보간)
      const pos = id => { const u = sim.units.find(v => v.id === id); if (!u || u.dead || u.alive === false) return null; const q = P(u); return [q[0] + ((F.off && F.off.get(id)) ? F.off.get(id).x : 0), q[1]]; };
      F.ults = F.ults.filter(o => (tnow - o.e.tick) / G.TPS < o.spec.dur);
      for (const o of F.ults) { x.save(); o.spec.draw(x, o.e, Math.max(0, (tnow - o.e.tick) / G.TPS), { pos, PX, Yb, col: colors[o.e.team], now }); x.restore(); }
      x.globalAlpha = 1;
    }

    // 데미지 숫자: 버퍼에 도트 숫자로 (전장과 같은 픽셀 크기)
    F.nums = F.nums.filter(n => now - n.born < 700);
    for (const n of F.nums) { const t = (now - n.born) / 700; x.globalAlpha = 1 - t * t; pixNum(x, String(n.v), n.x / PX + (n.dx || 0), Yb(n.y) - 30 - t * 8, n.col, n.big ? 2 : 1); /* 피해 숫자는 체력바 위에서 시작(GPT 9차: 얼굴·체력바 가림 금지), 연속 숫자는 좌우로 나눔 */ }
    x.globalAlpha = 1;
    // ---- 카메라: 영웅 무리를 따라감 (Z배 확대) ----
    const Z = opts.zoom || PX; let VW = FIELD ? BW : Math.min(BW, Math.round(ctx.canvas.width / Z));
    let camL = 0, camT = 0, VH = BH;
    if (AR) { // 31차 카메라: A = 전장 전체 고정, B = 자동 관전(화면보다 전장이 크면 싸움을 따라 부드럽게 이동)
      VW = Math.min(BW, ctx.canvas.width / Z); VH = Math.min(BH, ctx.canvas.height / Z);
      const mode = opts.cam || G.ARENA_CAM || 'B', tg = mode === 'A' ? { x: BW / 2, y: BH / 2 } : F.focus && now < F.focus.until && F.focus.y != null ? { x: F.focus.x, y: F.focus.y } : arenaCamTarget(F, sim, VW, VH);
      if (F.camX == null || mode === 'A') { F.camX = tg.x; F.camY = tg.y; }
      const kk = Math.min(1, dtp * 0.0022); F.camX += (tg.x - F.camX) * kk; F.camY += (tg.y - F.camY) * kk;
      F.camX = Math.max(VW / 2, Math.min(BW - VW / 2, F.camX)); F.camY = Math.max(VH / 2, Math.min(BH - VH / 2, F.camY));
      camL = Math.round((F.camX - VW / 2) * Z) / Z; camT = Math.round((F.camY - VH / 2) * Z) / Z;
    }
    if (VW < BW && !FIELD && !AR) {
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
    F.camL = camL; // 점검 도구용(화면 좌표 계산)
    const SX = bx => (bx - camL) * Z;
    // ---- 화면으로 확대 (흔들림 포함) ----
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#0c0a10'; ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    F.shake *= Math.pow(0.86, dtp / 16);
    let sx = F.shake > 0.5 ? Math.round((Math.random() - 0.5) * F.shake) * PX : 0, sy = F.shake > 0.5 ? Math.round((Math.random() - 0.5) * F.shake) * PX : 0;
    if (F.ushake && now < F.ushake.until && !sx && !sy) { const A = Math.max(1, Math.round(F.ushake.amp * Z / 3)); sx = (Math.random() < 0.5 ? -A : A); sy = Math.round((Math.random() - 0.5) * 2) * A; }
    const T0 = AR ? camT : Z > PX && !FIELD ? (opts.top ?? 0) : 0;
    if (FIELD && !AR) sx += Math.round((ctx.canvas.width - BW * Z) / 2); // 넓은 전장: 전장 전체를 가운데에(카메라 이동 없음)
    if (AR) { if (VW >= BW) sx += Math.round((ctx.canvas.width - BW * Z) / 2); if (VH >= BH) sy += Math.round((ctx.canvas.height - BH * Z) / 2);
      const g = a31ground(Z / PX); if (g) ctx.drawImage(g, Math.round(sx - camL * Z), Math.round(sy - T0 * Z));
      if (G.A31_META.banners) { const k = Z / PX, fi = Math.floor(now / 135) % 4; // GPT 깃발 12×24×4(135ms), 위 성벽 고정점 (6,1)
        for (const b of G.A31_META.banners) { const im = aImg('img/arena31/banner_' + (b.t ? 'red' : 'blue') + '.png'); if (!im) continue;
          ctx.drawImage(im, fi * 12, 0, 12, 24, Math.round(SX((b.x - 6) / PX) + sx), Math.round((Yb(b.y - 1) - T0) * Z + sy), Math.round(12 * k), Math.round(24 * k)); } }
      if (sim.pads) for (const pd of sim.pads) { // 회복 발판: 문양(영웅과 같은 밀도) + 켜짐 빛 / 꺼짐이면 둘레 진행 점
        const on = sim.tick >= pd.readyAt, im = aImg('img/arena31/' + (on ? 'pad_on.png' : 'pad_off.png')), k = Z / PX, cx = SX(pd.x / PX) + sx, cy = (Yb(pd.y) - T0) * Z + sy;
        if (im) { const pw = Math.round(40 * k), nf = Math.max(1, Math.round(im.naturalWidth / 40)), fi = on ? Math.floor(now / 140) % nf : 0; ctx.imageSmoothingEnabled = false; ctx.drawImage(im, fi * 40, 0, 40, 40, Math.round(cx - pw / 2), Math.round(cy - pw / 2), pw, pw); } // GPT 발판: 켜짐 40×40×4(140ms), 꺼짐 1칸
        if (on) { const pulse = 0.5 + 0.5 * Math.sin(now / 300), R = 26 * k; ctx.save(); ctx.globalCompositeOperation = 'lighter';
          const gr = ctx.createRadialGradient(cx, cy, 0, cx, cy, R); gr.addColorStop(0, `rgba(110,230,140,${0.18 + 0.12 * pulse})`); gr.addColorStop(1, 'rgba(110,230,140,0)'); ctx.fillStyle = gr; ctx.fillRect(cx - R, cy - R, R * 2, R * 2); ctx.restore();
          for (let i = 0; i < 3; i++) { const ph = (now / 1100 + i / 3) % 1, px = Math.round(cx + [-8, 2, 9][i] * k), py = Math.round(cy - (4 + ph * 22) * k), d = Math.max(1, Math.round(k)); ctx.fillStyle = `rgba(190,255,200,${0.85 * (1 - ph)})`; ctx.fillRect(px, py, d, d * 2); } }
        else { const P = sim.fm.pads, kk = Math.floor((1 - Math.max(0, pd.readyAt - sim.tick) / P.cd) * 24), d = Math.max(1, Math.round(k * 1.5));
          for (let i = 0; i < 24; i++) { const an = -Math.PI / 2 + i / 24 * Math.PI * 2; ctx.fillStyle = i < kk ? '#e8c060' : '#3a342e'; ctx.fillRect(Math.round(cx + Math.cos(an) * 22 * k - d / 2), Math.round(cy + Math.sin(an) * 22 * k - d / 2), d, d); } } } }
    if (ART) ART.draw(ctx, { camL, Z, T0, sx, sy, now, colors, BW, BH, PX, PAD, Yb });
    const S0 = Math.max(0, T0), D0 = (S0 - T0) * Z; // T0가 음수면(큰 화면) 버퍼 위쪽 바깥은 경기장 그림(ART)이 채운다
    ctx.drawImage(F.buf, camL, S0, VW, BH - S0, sx, sy + D0, VW * Z, (BH - S0) * Z);
    // 27-2 지속 장판(영웅 아래): 반경에 맞춰 키움, 미니언이 비치도록 살짝 투명
    if (!G.FX_OLD && sim.ab && sim.ab.zones) { const zl = []; for (const z of sim.ab.zones) { if (!z.src || !z.src.def) continue; zl.push({ n: 'zone_' + elOf(z.src.def.id), x: z.x / PX, y: Yb(z.y), born: 0, k: (2 * z.r / PX) / 89, alpha: 0.8 }); } drawFxList(ctx, zl, now, SX, T0, Z, sx, sy); }
    F.anims = (F.anims || []).filter(a => { const o = fxs(a.n); return o && now - a.born < o.s.frames * o.ms; });
    drawFxList(ctx, F.anims.filter(a => a.under), now, SX, T0, Z, sx, sy);
    for (const o0 of scr) { // 화면 격자 유닛: 원본 1px = 화면 Z*scale px. 정수가 아니면 최근접 이웃으로 미리 키운 시트를 1배로 찍는다
      const o = prescaled(o0, Z * o0.s.scale), k = o.k, fx = Math.round(SX(o.fx)) + sx, fy = Math.round((o.fy - T0) * Z) + sy;
      if (o.ghost != null) { ctx.save(); ctx.globalAlpha = o.ghost; ctx.translate(fx, fy); ctx.rotate(o.rot); blit(ctx, o.im, o.s, 0, 0, 0, k, o.flip); ctx.restore(); continue; }
      if (o.a != null && o.a < 1) ctx.globalAlpha = o.a;
      blit(ctx, o.im, o.s, o.fi, fx, fy, k, o.flip);
      if (o.hit) { ctx.globalAlpha = 0.7 * (o.a ?? 1); blit(ctx, whiteOf(o.im), o.s, o.fi, fx, fy, k, o.flip); }
      ctx.globalAlpha = 1;
    }
    if (AR && F.nexGlow) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; // 넥서스 결정 빛(천천히 숨 쉼, 체력이 줄면 약해짐)
      for (const id in F.nexGlow) { const g = F.nexGlow[id], cx = Math.round(SX(g.x) + sx), cy = Math.round((g.y - T0) * Z + sy), R = 30 * Z;
        const gr = ctx.createRadialGradient(cx, cy, 0, cx, cy, R); gr.addColorStop(0, hexA(g.col, g.a)); gr.addColorStop(1, hexA(g.col, 0)); ctx.fillStyle = gr; ctx.fillRect(cx - R, cy - R, R * 2, R * 2); }
      ctx.restore(); }
    if (F.ultDim && now - F.ultDim.at < F.ultDim.dur) { // 궁극기 순간: 어둡게(시전자 둘레 원은 밝게 남김) → 서서히 원래대로
      const t = (now - F.ultDim.at) / F.ultDim.dur, a = 0.42 * (t < 0.2 ? t / 0.2 : 1 - (t - 0.2) / 0.8), cx = SX(F.ultDim.x) + sx, cy = (F.ultDim.y - 10 - T0) * Z + sy, R = 46 * Z;
      ctx.save(); ctx.fillStyle = `rgba(6,4,12,${a})`; ctx.beginPath(); ctx.rect(0, 0, ctx.canvas.width, ctx.canvas.height); ctx.arc(cx, cy, R, 0, Math.PI * 2, true); ctx.fill('evenodd'); ctx.restore();
    }
    drawFxList(ctx, F.anims.filter(a => !a.under), now, SX, T0, Z, sx, sy); drawFxList(ctx, now27, now, SX, T0, Z, sx, sy); // 27-2 효과(영웅 위, 체력바 아래)
    if (ART && ART.drawFront) ART.drawFront(ctx, { camL, Z, T0, sx, sy, now, colors, BW, BH, PX, PAD, Yb }); // 앞 난간 등 영웅보다 앞 층
    ctx.drawImage(F.top, camL, S0, VW, BH - S0, sx, sy + D0, VW * Z, (BH - S0) * Z);
    if (Z > PX && !FIELD) minimap(ctx, sim, colors, list, camL, VW, BW, now);
    if (F.flash > 0.01) { ctx.fillStyle = `rgba(255,245,220,${F.flash})`; ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height); F.flash *= Math.pow(0.85, dtp / 16); }

    // ---- 글자 층 (도트 글꼴, 1배) ----
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    const txt = (s, X, Y, col, size = 12, bold = false) => {
      ctx.font = `${bold ? 'bold ' : ''}${size}px ${G.PIXEL_FONT}`;
      ctx.fillStyle = '#0b0a0c'; for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [1, 1]]) ctx.fillText(s, Math.round(X) + dx, Math.round(Y) + dy);
      ctx.fillStyle = col; ctx.fillText(s, Math.round(X), Math.round(Y));
    };
    // 마우스가 가리키는 영웅(화면 좌표, 앞에 선 영웅 우선). 하단 선수 패널 강조에 쓰도록 F.hoverId로 내보냄
    F.hoverId = null;
    if (opts.hover) {
      let best = null;
      for (const b of bars) { const cx = SX(b.X + b.w / 2) + sx, top = (b.y - T0) * Z, bot = (b.by - T0 + GROUND + 2) * Z;
        if (Math.abs(opts.hover.x - cx) <= 12 * Z && opts.hover.y >= top - 4 && opts.hover.y <= bot && (!best || b.by > best.by)) best = b; }
      if (best) F.hoverId = best.h.id;
    }
    for (const b of bars) {
      if (!b.name && b.h.id !== opts.sel && b.h.id !== F.hoverId) continue;
      const nx = SX(b.X + b.w / 2), ny = Math.max(14, (b.y - T0) * Z - 4 - (b.item ? 2 * Z : 0));
      if (nx < -30 || nx > ctx.canvas.width + 30) continue;
      txt(b.h.player.name, nx + sx, ny + sy, b.h.team ? '#ffc9c2' : '#cfe0ff', 12);
    }
    // 회피 글자(넓은 전장): 피한 영웅 머리 위로 떠오름
    if (F.dodges && F.dodges.length) { F.dodges = F.dodges.filter(d => now - d.born < 800);
      for (const d of F.dodges) { const u = sim.units.find(v => v.id === d.id), p = u && !u.dead ? P(u) : [d.x, d.y], t = (now - d.born) / 800;
        ctx.globalAlpha = 1 - t * t; txt('회피', SX(p[0]) + sx, (p[1] - T0) * Z - 46 * Z / 3 - t * 14 + sy, '#bfe8ff', 13, true); ctx.globalAlpha = 1; } }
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
    // 궁극기 옆 띠: 블루는 왼쪽 위, 레드는 오른쪽 위(킬 알림 아래). 진영별 최대 2개, 배속이 높으면 짧게
    F.callouts = (F.callouts || []).filter(c => now - c.born < c.dur);
    { const seen = [0, 0], cw = ctx.canvas.width;
      for (const c of F.callouts) { const i = seen[c.team]++; if (i > 1) continue;
        const w = 236, h = 40, t = (now - c.born) / c.dur, sl = Math.min(1, (now - c.born) / 120), fade = t > 0.8 ? (t - 0.8) / 0.2 : 0;
        const y0 = (c.team ? 12 + Math.min(3, F.kills.length) * 22 : 12) + i * (h + 6), x0 = c.team ? cw - 12 - w * sl : 12 - w * (1 - sl);
        ctx.globalAlpha = 1 - fade; ctx.fillStyle = 'rgba(12,10,9,0.88)'; ctx.fillRect(x0, y0, w, h);
        ctx.fillStyle = c.col; ctx.fillRect(c.team ? x0 + w - 3 : x0, y0, 3, h);
        const im = G.heroImg(c.heroId), ix = c.team ? x0 + w - 40 : x0 + 8; if (im) ctx.drawImage(im, ix, y0 + 4, 32, 32);
        ctx.font = `bold 16px ${G.PIXEL_FONT}`; ctx.textAlign = c.team ? 'right' : 'left'; const tx = c.team ? x0 + w - 48 : x0 + 48;
        ctx.fillStyle = '#ffffff'; ctx.fillText(c.name, tx, y0 + 19); ctx.font = `11px ${G.PIXEL_FONT}`; ctx.fillStyle = c.col; ctx.fillText(`${c.hero} · ${c.pname}`, tx, y0 + 34);
        ctx.textAlign = 'center'; ctx.globalAlpha = 1; } }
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
        if (un) { const sp2 = G.unitSpec(p.heroId, un), k = Math.max(1, Math.floor(96 / sp2.fh)); ctx.save(); ctx.imageSmoothingEnabled = false; blit(ctx, un, sp2, 0, X + 40, Y + dy + 96 - (sp2.fh - 1 - sp2.ay) * k - k, k, !!s); ctx.restore(); }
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
    const cw = ctx.canvas.width, chh = ctx.canvas.height, t = Math.min(1, (now - O.born) / 500); if (t <= 0) return; // 넥서스 전장: 파괴 연출을 먼저 보여 주고 늦게 뜸
    ctx.fillStyle = `rgba(8,7,9,${0.55 * t})`; ctx.fillRect(0, 0, cw, chh);
    const bh = 80 * t, y0 = chh / 2 - bh / 2;
    ctx.fillStyle = 'rgba(12,10,9,0.92)'; ctx.fillRect(0, y0, cw, bh);
    ctx.fillStyle = colors[O.winner]; ctx.fillRect(0, y0, cw, 3); ctx.fillRect(0, y0 + bh - 3, cw, 3);
    if (t > 0.6) { txt(O.text, cw / 2, chh / 2 + 4, O.good === false ? '#ff8a7d' : '#ffffff', 24, true); txt(O.sub || '', cw / 2, chh / 2 + 26, colors[O.winner], 12); }
  }
})(typeof window !== 'undefined' ? (window.G = window.G || {}) : (globalThis.G = globalThis.G || {}));
