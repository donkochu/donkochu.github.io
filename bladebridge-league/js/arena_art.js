// 경기장 v4 그림 층(12-14 시험, 미배포): 주소에 ?arena=v4 가 있거나 G.ARENA_V4 = true 일 때만 켠다.
// 좌표: 모든 그림은 전장 버퍼 격자(버퍼 1px = 화면 Z px)에 맞춘 원본. 다리 바닥(deck)은 영웅과 1:1로 움직이고,
// 먼 배경(bg)만 절반 속도로 움직인다(시차). 앞 난간은 영웅보다 앞에 반투명으로 그린다(GPT 층 설계 L7).
(function (G) {
  if (typeof Image === 'undefined' || typeof location === 'undefined') return;
  const on = G.ARENA_V4 || /[?&]arena=v4\b/.test(location.search);
  if (!on) return;
  const D = 'img/arena_v4/';
  const L = n => { const i = new Image(); i.src = D + n; return i; };
  const A = { bg: L('bg.png'), deck: L('deck.png'), front: L('deck_front.png'),
    tb: L('tower_blue.png'), tr: L('tower_red.png'), cb: L('core_blue.png'), cr: L('core_red.png') };
  // 상태 그림: _s1 금 / _s2 크게 금·조각 떨어짐 / _s3 파괴 잔해 (tools/arena/struct_states.py)
  const SN = { tb: 'tower_blue', tr: 'tower_red', cb: 'core_blue', cr: 'core_red' };
  for (const k in SN) for (const st of [1, 2, 3]) A[k + st] = L(SN[k] + '_s' + st + '.png');
  const ok = i => i.complete && i.naturalWidth > 0;
  const DECK_Y = 2;       // deck.png 0행 = 버퍼 2행: 뒤 난간 윗면(deck 9행)이 720p 첫 줄(버퍼 8행) 아래 온전히 보이고, 바닥(deck 40행~)이 영웅 발 99% 범위(버퍼 44~120행)를 덮음
  const FRONT_ROW = 112;  // deck.png 안에서 앞 난간이 시작하는 행 (deck_front.png = 이 행부터)
  const RAIL_Y = 22;      // deck.png 안 뒤 난간 윗면 행 (그 위는 투명, 원경이 보임)
  const BG_ROW = +(G.ARENA_BG_ROW ?? 100); // bg.png(전용 협곡·노을 768x256)에서 뒤 난간 윗면에 맞출 행
  // 구조물 발 위치(그림 안 좌표): 아래 끝 행·가운데 열
  const FOOT = { tb: [30, 62], tr: [29, 61], cb: [39, 74], cr: [39, 74] };
  const UQ = (location.search.match(/[?&]units=(\w+)/) || [])[1] || G.UNITS_DEFAULT; // 시험 빌드는 G.UNITS_DEFAULT='hand'
  G.UNITS_Q = UQ; // 대표 3명 동작(render.js G.motionImg)은 v64 일 때만
  if (UQ === 'v64') { // 12-14 개발자 확정 전신 30명: 64x64 원본 그대로(다시 그리거나 줄여 저장하지 않음), 표시 배율만 코드로
    G.UNIT_IMG_DIR = 'img/units64/';
    G.UNIT_ART_IDS = new Set(G.HEROES.map(h => h.id));
  } else if (UQ !== 'old') {
    G.UNIT_IMG_DIR = UQ ? 'img/units32_' + UQ + '/' : 'img/units32/';
    // 에셋 등록표: 새 32px 그림이 있는 영웅만 새 폴더에서 읽는다(나머지는 처음부터 예전 24x32 그림 → 없는 파일 요청 0)
    G.UNIT_ART_IDS = new Set(['ironward', 'pyro', 'arrowrain']);
  }
  G.HERO_ART = new Set(); // 도감 큰 원화가 등록된 영웅 id(img/art/<id>.png). 비어 있으면 초상+전투 도트만 보인다(GPT 22차: 캐릭터 확정 전 원화 숨김). 그림을 넣을 때 여기에 id 추가
  const SPEC32 = { fw: 32, fh: 32, ax: 16, ay: 31, head: 2, scale: 1, idle: [0], walk: [], face: [9, 6, 23, 17] };
  // 32px SD(머리 약 절반)는 예전 24x32보다 넓고 머리가 커서, 화면에서만 겹친 영웅을 더 벌린다(시뮬 좌표 불변). 값은 tools/barstat4.js로 고름
  G.SPREAD = G.SPREAD || { w: 20, h: 36, max: 16 }; if (G.BAR_FACE_W == null) G.BAR_FACE_W = 8; // tools/barstat4.js: 체력바의 얼굴 가림 22.7% → 4.3%
  // 64x64 세트: 30장 모두 발바닥 61행·캔버스 가운데 32열(누리만 떠 있는 모습이라 58행, 그림 그대로 둠). 머리 윗선은 그림 위 끝 행(풍랑 5·누리 9, 나머지 2).
  // scale 0.5 = 전장 버퍼 32px(예전 32x32 세트와 같은 크기, 시뮬·충돌 불변) → 720p 화면 96px(1.5배), 1080p 128px(2배)
  const SPEC64 = { fw: 64, fh: 64, ax: 32, ay: 61, head: 2, scale: +(G.UNIT64_SCALE || 0.5), idle: [0], walk: [], face: [18, 8, 46, 32] };
  const HEAD64 = { gale: 5, spirit: 9 };
  if (G.UNIT_ART_IDS && UQ === 'v64') for (const id of G.UNIT_ART_IDS) G.UNIT_SPECS[id] = Object.assign({}, SPEC64, HEAD64[id] != null ? { head: HEAD64[id] } : {});
  else if (G.UNIT_ART_IDS) for (const id of G.UNIT_ART_IDS) G.UNIT_SPECS[id] = Object.assign({}, SPEC32, id === 'ironward' ? { ax: 14 } : id === 'pyro' ? { ax: 15 } : {});
  const blitRow = (ctx, im, y0, h, dx, dy, Z) => ctx.drawImage(im, 0, y0, im.naturalWidth, h, dx, dy, im.naturalWidth * Z, h * Z);
  G.ARENA_ART = {
    draw(ctx, { camL, Z, T0, sx, sy }) {
      ctx.imageSmoothingEnabled = false;
      if (ok(A.bg)) { // 먼 배경: 절반 속도
        const bx = Math.round((-camL * 0.5 - 60) * Z) + sx, by = Math.round((DECK_Y + RAIL_Y - BG_ROW - T0) * Z) + sy; // bg 뒤 난간을 deck 뒤 난간 행에 맞춰 가린다
        ctx.drawImage(A.bg, bx, by, A.bg.naturalWidth * Z, A.bg.naturalHeight * Z);
      }
      if (ok(A.deck)) blitRow(ctx, A.deck, 0, FRONT_ROW, Math.round(-camL * Z) + sx, Math.round((DECK_Y - T0) * Z) + sy, Z);
    },
    drawFront(ctx, { camL, Z, T0, sx, sy }) {
      if (!ok(A.front)) return;
      ctx.save(); ctx.globalAlpha = G.ARENA_FRONT_ALPHA ?? 0.9;
      blitRow(ctx, A.front, 0, A.front.naturalHeight, Math.round(-camL * Z) + sx, Math.round((DECK_Y + FRONT_ROW - T0) * Z) + sy, Z);
      ctx.restore();
    },
  };
  G.STRUCT_ART = {
    draw(x, o) {
      const key = o.kind === 'core' ? (o.team ? 'cr' : 'cb') : (o.team ? 'tr' : 'tb');
      const im = o.stage && ok(A[key + o.stage]) ? A[key + o.stage] : A[key];
      if (!ok(im)) return false;
      // 접지 그림자(12-13 GPT 지적): 받침 아래 계단식 타원, 반투명. 그림보다 먼저 그린다
      { const core = o.kind === 'core', rx = core ? 34 : 23, ry = core ? 6 : 5, cy = Math.round(o.by) - (core ? 3 : 2), cx = Math.round(o.bx);
        x.fillStyle = 'rgba(20,24,30,0.32)';
        for (let j = -ry; j <= ry; j++) { const w = Math.round(rx * Math.sqrt(1 - (j / (ry + 0.5)) ** 2)); x.fillRect(cx - w, cy + j, w * 2, 1); } }
      if (o.stage === 3) { const [fx, fy] = FOOT[key]; x.drawImage(im, Math.round(o.bx - fx), Math.round(o.by - fy)); return true; }
      const [fx, fy] = FOOT[key], L0 = Math.round(o.bx - fx), T = Math.round(o.by - fy);
      x.drawImage(im, L0, T);
      if (o.hit) { x.save(); x.globalAlpha = 0.35; x.globalCompositeOperation = 'lighter'; x.drawImage(im, L0, T); x.restore(); }
      return true;
    },
  };
})(G);
