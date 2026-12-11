// 캔버스 렌더러: Sim 상태를 그린다 (Sim 로직과 분리)
(function (G) {
  const ROLE_COLOR = { TANK: '#8d9097', FIGHTER: '#d2884a', ASSASSIN: '#a873b3', MARKSMAN: '#8fb85a', MAGE: '#5a8ed6', SUPPORT: '#e2c66a' };
  G.ROLE_COLOR = ROLE_COLOR;

  // 영웅 초상화: img/heroes/<id>.webp. 없거나 로딩 실패면 글자 토큰으로 대체
  G.HERO_IMG_DIR = G.HERO_IMG_DIR || 'img/heroes/';
  const heroImgs = {};
  G.heroImg = function (id) {
    let im = heroImgs[id];
    if (!im) {
      im = heroImgs[id] = new Image();
      im.onerror = () => { im.failed = true; };
      im.src = G.HERO_IMG_DIR + id + '.webp';
    }
    return im.complete && !im.failed && im.naturalWidth ? im : null;
  };
  if (G.HEROES) G.HEROES.forEach(h => G.heroImg(h.id));

  G.drawSim = function (ctx, sim, colors) {
    const { W, H, CY, HALF } = G.MAP;
    const PAD = 20;
    ctx.save();
    ctx.clearRect(0, 0, W, H + PAD * 2);
    ctx.translate(0, PAD);
    // 배경: 얼어붙은 협곡 다리 느낌의 단일 라인
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#1a1815'); bg.addColorStop(1, '#0e0d0b');
    ctx.fillStyle = bg; ctx.fillRect(0, -PAD, W, H + PAD * 2);
    ctx.fillStyle = '#2a2621'; ctx.fillRect(0, CY - HALF - 14, W, HALF * 2 + 28);
    ctx.fillStyle = '#37322a'; ctx.fillRect(0, CY - HALF - 4, W, HALF * 2 + 8);
    ctx.strokeStyle = 'rgba(255,255,255,0.05)'; ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 40) { ctx.beginPath(); ctx.moveTo(x, CY - HALF - 4); ctx.lineTo(x + 20, CY + HALF + 4); ctx.stroke(); }
    // 우물 영역
    for (let t = 0; t < 2; t++) {
      const x = t === 0 ? 0 : W - 150;
      ctx.fillStyle = hexA(colors[t], 0.10); ctx.fillRect(x, CY - HALF - 4, 150, HALF * 2 + 8);
    }
    // 구조물
    for (const s of sim.units) {
      if (s.type !== 'struct') continue;
      const c = colors[s.team];
      if (!s.alive) { ctx.fillStyle = 'rgba(80,80,80,0.5)'; ctx.beginPath(); ctx.arc(s.x, s.y, s.r * 0.7, 0, 7); ctx.fill(); continue; }
      const vul = sim.vulnerable(s);
      if (s.kind === 'core') {
        ctx.fillStyle = c; poly(ctx, s.x, s.y, s.r, 6); ctx.fill();
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
      } else {
        ctx.fillStyle = c; ctx.fillRect(s.x - s.r, s.y - s.r, s.r * 2, s.r * 2);
        ctx.strokeStyle = vul ? '#fff' : 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2; ctx.strokeRect(s.x - s.r, s.y - s.r, s.r * 2, s.r * 2);
      }
      ctx.strokeStyle = hexA(c, 0.12); ctx.setLineDash([4, 6]); ctx.beginPath(); ctx.arc(s.x, s.y, s.range, 0, 7); ctx.stroke(); ctx.setLineDash([]);
      bar(ctx, s.x - 26, s.y - s.r - 10, 52, 5, s.hp / s.maxHp, c);
      if (!vul) { ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.font = '10px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('🔒', s.x, s.y + 4); }
    }
    // 미니언
    for (const m of sim.units) {
      if (m.type !== 'minion' || !m.alive) continue;
      ctx.fillStyle = colors[m.team];
      ctx.beginPath();
      if (m.ranged) poly(ctx, m.x, m.y, m.r + 1, 3); else ctx.arc(m.x, m.y, m.r, 0, 7);
      ctx.fill();
      if (m.hp < m.maxHp) bar(ctx, m.x - 7, m.y - 10, 14, 2, m.hp / m.maxHp, colors[m.team]);
    }
    // 효과(아래층)
    for (const f of sim.fx) {
      const a = Math.min(1, f.ttl / 8);
      if (f.kind === 'ring') {
        ctx.strokeStyle = f.ally ? `rgba(140,255,200,${a})` : hexA(colors[f.team], a);
        ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (1.1 - f.ttl / 30), 0, 7); ctx.stroke();
      } else if (f.kind === 'boom') {
        ctx.fillStyle = `rgba(255,180,60,${f.ttl / 30})`; ctx.beginPath(); ctx.arc(f.x, f.y, 50 - f.ttl, 0, 7); ctx.fill();
      }
    }
    // 영웅
    for (const h of sim.heroes) {
      if (h.dead) continue;
      const c = colors[h.team];
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(h.x, h.y + 11, 12, 4, 0, 0, 7); ctx.fill();
      ctx.fillStyle = ROLE_COLOR[h.def.role]; ctx.beginPath(); ctx.arc(h.x, h.y, h.r, 0, 7); ctx.fill();
      const pimg = G.heroImg(h.def.id);
      if (pimg) {
        // 얼굴 중심(상단 중앙)을 잘라 원형으로 그림
        const S = pimg.naturalWidth, cw = S * 0.62;
        ctx.save(); ctx.beginPath(); ctx.arc(h.x, h.y, h.r, 0, 7); ctx.clip();
        ctx.drawImage(pimg, (S - cw) / 2, S * 0.04, cw, cw, h.x - h.r, h.y - h.r, h.r * 2, h.r * 2);
        ctx.restore();
        ctx.beginPath(); ctx.arc(h.x, h.y, h.r, 0, 7);
      }
      ctx.strokeStyle = c; ctx.lineWidth = 3; ctx.stroke();
      if (h.shield > 0) { ctx.strokeStyle = 'rgba(200,240,255,0.9)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(h.x, h.y, h.r + 4, 0, 7); ctx.stroke(); }
      if (h.stun > 0) { ctx.fillStyle = '#ffe066'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('✦', h.x, h.y - 24); }
      if (h.buffAtkT > 0 || h.buffAsT > 0) { ctx.strokeStyle = 'rgba(255,120,60,0.8)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(h.x, h.y, h.r + 7, 0, 7); ctx.stroke(); }
      ctx.fillStyle = '#111'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      if (!pimg) ctx.fillText(h.def.glyph, h.x, h.y + 1);
      ctx.textBaseline = 'alphabetic';
      bar(ctx, h.x - 16, h.y - 21, 32, 4, h.hp / h.maxHp, c, h.shield / h.maxHp);
      ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.font = '10px sans-serif';
      ctx.fillText(h.player.name, h.x, h.y + 26);
      if (h.itemLv) { ctx.fillStyle = '#ffd34d'; ctx.font = 'bold 9px sans-serif'; ctx.fillText('★' + h.itemLv, h.x + 17, h.y - 12); }
    }
    // 효과(위층)
    for (const f of sim.fx) {
      const a = Math.min(1, f.ttl / 6);
      if (f.kind === 'shot') {
        ctx.strokeStyle = f.big ? `rgba(255,230,120,${a})` : hexA(colors[f.team], a); ctx.lineWidth = f.big ? 3 : 1.5;
        ctx.beginPath(); ctx.moveTo(f.x1, f.y1); ctx.lineTo(f.x2, f.y2); ctx.stroke();
      } else if (f.kind === 'beam') {
        ctx.strokeStyle = `rgba(255,255,255,${a})`; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(f.x1, f.y1); ctx.lineTo(f.x2, f.y2); ctx.stroke();
        ctx.strokeStyle = hexA(colors[f.team], a); ctx.lineWidth = 2; ctx.stroke();
      } else if (f.kind === 'slash') {
        ctx.strokeStyle = `rgba(255,255,255,${a})`; ctx.lineWidth = f.big ? 3 : 1.5; const s = f.big ? 14 : 7;
        ctx.beginPath(); ctx.moveTo(f.x - s, f.y - s); ctx.lineTo(f.x + s, f.y + s); ctx.stroke();
      } else if (f.kind === 'heal') {
        ctx.fillStyle = `rgba(120,255,150,${a})`; ctx.font = 'bold 14px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('+', f.x, f.y - 16 - (12 - f.ttl));
      } else if (f.kind === 'shieldfx') {
        ctx.strokeStyle = `rgba(200,240,255,${a})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(f.x, f.y, 18, 0, 7); ctx.stroke();
      } else if (f.kind === 'skill') {
        ctx.fillStyle = `rgba(255,255,255,${Math.min(1, f.ttl / 6)})`; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(f.name, f.x, f.y - 32 - (12 - f.ttl));
      } else if (f.kind === 'death') {
        ctx.fillStyle = `rgba(255,80,80,${f.ttl / 20})`; ctx.font = 'bold 16px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('✖', f.x, f.y + 5);
      }
    }
    ctx.restore();
  };

  function bar(ctx, x, y, w, h, pct, color, shieldPct = 0) {
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
    ctx.fillStyle = color; ctx.fillRect(x, y, w * Math.max(0, pct), h);
    if (shieldPct > 0) { ctx.fillStyle = 'rgba(220,240,255,0.9)'; ctx.fillRect(x + w * Math.max(0, pct), y, Math.min(w * shieldPct, w * (1 - pct) + 6), h); }
  }
  function poly(ctx, x, y, r, n) {
    ctx.beginPath();
    for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + i * 2 * Math.PI / n; ctx[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * r, y + Math.sin(a) * r); }
    ctx.closePath();
  }
  function hexA(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
  }
  G.hexA = hexA;
})(typeof window !== 'undefined' ? (window.G = window.G || {}) : (globalThis.G = globalThis.G || {}));
