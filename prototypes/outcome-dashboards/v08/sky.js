/* 學生星圖：每筆完成紀錄是一顆星。散點模式 x=前測、y=後測；星團模式依 CEFR 分群。 */
(function (G) {
  'use strict';
  const BANDS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
  const REDUCED = G.matchMedia && G.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ease = (t) => (t < 0 ? 0 : t > 1 ? 1 : t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const hash = (n) => { let x = Math.sin(n * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); };

  // 進步幅度色帶：退步＝冷灰藍，持平＝星白，大幅進步＝琥珀金
  const STOPS = [[-0.4, [120, 138, 190]], [0, [150, 190, 255]], [0.45, [215, 232, 255]], [0.85, [255, 222, 150]], [1.4, [255, 176, 92]]];
  function gainColor(g) {
    if (g <= STOPS[0][0]) return STOPS[0][1];
    for (let i = 1; i < STOPS.length; i++) {
      if (g <= STOPS[i][0]) {
        const [a, ca] = STOPS[i - 1], [b, cb] = STOPS[i], t = (g - a) / (b - a);
        return ca.map((v, j) => Math.round(v + (cb[j] - v) * t));
      }
    }
    return STOPS[STOPS.length - 1][1];
  }
  const NB = 24, GMIN = -0.4, GMAX = 1.4;
  const bucketOf = (g) => Math.max(0, Math.min(NB - 1, Math.round(((g - GMIN) / (GMAX - GMIN)) * (NB - 1))));
  function makeSprites() {
    const out = [];
    for (let i = 0; i < NB; i++) {
      const c = gainColor(GMIN + (i / (NB - 1)) * (GMAX - GMIN));
      const cv = document.createElement('canvas'); cv.width = cv.height = 64;
      const x = cv.getContext('2d'); const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.1, `rgba(${c},1)`);
      g.addColorStop(0.28, `rgba(${c},.38)`);
      g.addColorStop(0.6, `rgba(${c},.08)`);
      g.addColorStop(1, `rgba(${c},0)`);
      x.fillStyle = g; x.fillRect(0, 0, 64, 64); out.push(cv);
    }
    return out;
  }

  class Sky {
    constructor(canvas, recs, opts) {
      this.cv = canvas; this.ctx = canvas.getContext('2d'); this.opts = opts || {};
      this.sprites = makeSprites();
      this.stars = recs.filter((r) => r.done).map((r) => {
        const g = r.post - r.pre;
        return {
          r, k: r.k, gain: g, b: bucketOf(g),
          jx: (hash(r.k) - 0.5) * 0.05, jy: (hash(r.k + 9e4) - 0.5) * 0.05,
          tw: hash(r.k + 3e4) * Math.PI * 2, tws: 0.6 + hash(r.k + 7e4) * 1.6,
          x: 0, y: 0, fx: 0, fy: 0, tx: 0, ty: 0, t0: 0, dur: 1, a: 0, fa: 0, ta: 0, at0: 0, adur: 1,
        };
      });
      this.byK = new Map(this.stars.map((s) => [s.k, s]));
      this.mode = 'scatter'; this.phase = 'post';
      this.scope = new Set(); this.highlight = null; this.focus = null;
      this.mean = { pre: 2.2, post: 2.2, fpre: 2.2, fpost: 2.2, tpre: 2.2, tpost: 2.2, t0: 0 };
      this.radius = 1.8; this.tRadius = 1.8; this.hover = null;
      this.counts = { pre: [0, 0, 0, 0, 0, 0], post: [0, 0, 0, 0, 0, 0] };
      this.overlayA = 0;
      this.resize();
      new ResizeObserver(() => { this.resize(); this.relayout(false); }).observe(canvas.parentElement);
      canvas.addEventListener('mousemove', (e) => this.onMove(e));
      canvas.addEventListener('mouseleave', () => { this.hover = null; this.opts.onHover && this.opts.onHover(null); });
      canvas.addEventListener('click', () => { if (this.hover && this.opts.onClick) this.opts.onClick(this.hover.r); });
      this.loop = this.loop.bind(this); requestAnimationFrame(this.loop);
    }

    resize() {
      const p = this.cv.parentElement.getBoundingClientRect();
      const dpr = Math.min(G.devicePixelRatio || 1, 2);
      this.W = Math.max(300, p.width); this.H = Math.max(260, p.height); this.dpr = dpr;
      this.cv.width = this.W * dpr; this.cv.height = this.H * dpr;
      this.cv.style.width = this.W + 'px'; this.cv.style.height = this.H + 'px';
      this.L = 64; this.R = this.W - 36; this.T = 96; this.B = this.H - 78;
      this.bg = this.paintBackground();
    }

    paintBackground() {
      const c = document.createElement('canvas'); c.width = this.W * this.dpr; c.height = this.H * this.dpr;
      const x = c.getContext('2d'); x.scale(this.dpr, this.dpr);
      const neb = [[0.78, 0.18, 0.5, '64,86,190,.20'], [0.2, 0.85, 0.45, '40,120,170,.14'], [0.55, 0.55, 0.35, '120,80,180,.10']];
      neb.forEach(([px, py, r, col]) => {
        const g = x.createRadialGradient(px * this.W, py * this.H, 0, px * this.W, py * this.H, r * this.W);
        g.addColorStop(0, `rgba(${col})`); g.addColorStop(1, 'rgba(0,0,0,0)');
        x.fillStyle = g; x.fillRect(0, 0, this.W, this.H);
      });
      for (let i = 0; i < 260; i++) {
        const a = hash(i * 3.1) * 0.5 + 0.08;
        x.fillStyle = `rgba(210,220,255,${a})`;
        x.beginPath(); x.arc(hash(i + 0.5) * this.W, hash(i + 1.7) * this.H, hash(i + 2.3) * 0.9 + 0.2, 0, 7); x.fill();
      }
      return c;
    }

    sx(v) { return this.L + (v / 5) * (this.R - this.L); }
    sy(v) { return this.B - (v / 5) * (this.B - this.T); }

    move(s, tx, ty, delay, dur, now) {
      s.fx = s.x; s.fy = s.y; s.tx = tx; s.ty = ty;
      s.t0 = now + (REDUCED ? 0 : delay); s.dur = REDUCED ? 1 : dur;
    }
    fade(s, ta, now, delay = 0) {
      if (s.ta === ta) return;
      s.fa = s.a; s.ta = ta; s.at0 = now + (REDUCED ? 0 : delay); s.adur = REDUCED ? 1 : 700;
    }

    /* 設定可見範圍（一組紀錄 k） */
    setScope(keys, means, opts) {
      this.scope = new Set(keys.filter((k) => this.byK.has(k)));
      const now = performance.now();
      this.mean.fpre = this.mean.pre; this.mean.fpost = this.mean.post;
      this.mean.tpre = means.pre; this.mean.tpost = means.post; this.mean.t0 = now;
      const n = this.scope.size;
      this.tRadius = n > 1200 ? 1.5 : n > 500 ? 1.9 : n > 150 ? 2.6 : n > 60 ? 3.4 : 4.4;
      this.counts = { pre: [0, 0, 0, 0, 0, 0], post: [0, 0, 0, 0, 0, 0] };
      this.stars.forEach((s) => {
        if (this.scope.has(s.k)) { this.counts.pre[s.r.preBand]++; this.counts.post[s.r.postBand]++; }
      });
      this.relayout(true, opts && opts.rise);
    }
    setMode(mode) { this.mode = mode; this.overlayA = 0; this.relayout(true); }
    setPhase(phase) { this.phase = phase; this.relayout(true); }
    setHighlight(keys) { this.highlight = keys ? new Set(keys) : null; }
    setFocus(keys) { this.focus = keys && keys.length ? new Set(keys) : null; }

    /* 星星「升起」：從對角線（前測＝後測）飛到真實後測位置 */
    rise() {
      const now = performance.now();
      this.stars.forEach((s) => {
        if (!this.scope.has(s.k)) { this.fade(s, 0, now); return; }
        s.x = this.sx(s.r.pre + s.jx); s.y = this.sy(s.r.pre + s.jy);
        s.a = 0; s.fa = 0; s.ta = 1; s.adur = REDUCED ? 1 : 700;
        s.at0 = now + (REDUCED ? 0 : (s.r.pre / 5) * 500);
        this.move(s, this.sx(s.r.pre + s.jx), this.sy(s.r.post + s.jy), 400 + (s.r.pre / 5) * 700 + hash(s.k + 5) * 500, 1500, now);
      });
      this.mean.fpre = this.mean.tpre; this.mean.fpost = this.mean.tpre; this.mean.t0 = now + (REDUCED ? 0 : 500);
    }

    relayout(animate, rise) {
      const now = performance.now();
      if (this.mode === 'scatter' && rise) { this.rise(); return; }
      let clusterPos = null;
      if (this.mode === 'cluster') clusterPos = this.clusterLayout();
      this.stars.forEach((s) => {
        const inS = this.scope.has(s.k);
        let tx, ty;
        if (this.mode === 'scatter') { tx = this.sx(s.r.pre + s.jx); ty = this.sy(s.r.post + s.jy); }
        else if (inS) { [tx, ty] = clusterPos.get(s.k); }
        else { tx = s.tx; ty = s.ty; }
        if (!animate) { s.x = s.fx = s.tx = tx; s.y = s.fy = s.ty = ty; s.t0 = 0; }
        else this.move(s, tx, ty, hash(s.k + 11) * 380, 1300, now);
        this.fade(s, inS ? 1 : 0, now, inS ? 150 : 0);
      });
    }

    clusterLayout() {
      const pos = new Map(); const ph = this.phase;
      const groups = BANDS.map(() => []);
      this.stars.forEach((s) => { if (this.scope.has(s.k)) groups[ph === 'pre' ? s.r.preBand : s.r.postBand].push(s); });
      const colW = (this.R - this.L) / 6;
      const cy = (this.T + this.B) / 2 + 6;
      const maxR = Math.min(colW * 0.47, (this.B - this.T) * 0.42);
      const maxN = Math.max(1, ...this.counts.pre, ...this.counts.post);
      const sp = Math.min(this.tRadius * 3.2 + 2, maxR / Math.sqrt(maxN));
      groups.forEach((g, bi) => {
        g.sort((a, b) => (ph === 'pre' ? b.r.pre - a.r.pre : b.r.post - a.r.post) || a.k - b.k);
        const cx = this.L + colW * (bi + 0.5);
        g.forEach((s, i) => {
          const rr = sp * Math.sqrt(i + 0.5), th = i * 2.39996323;
          pos.set(s.k, [cx + rr * Math.cos(th), cy + rr * Math.sin(th)]);
        });
      });
      this.clusterGeom = { colW, cy, sp };
      return pos;
    }

    onMove(e) {
      const b = this.cv.getBoundingClientRect(); const mx = e.clientX - b.left, my = e.clientY - b.top;
      let best = null, bd = Math.max(9, this.radius * 3) ** 2;
      for (const s of this.stars) {
        if (!this.scope.has(s.k) || s.a < 0.3) continue;
        const d = (s.x - mx) ** 2 + (s.y - my) ** 2;
        if (d < bd) { bd = d; best = s; }
      }
      this.hover = best;
      this.cv.style.cursor = best ? 'pointer' : 'default';
      this.opts.onHover && this.opts.onHover(best ? best.r : null, e.clientX, e.clientY);
    }

    loop(now) {
      const x = this.ctx; const W = this.W, H = this.H;
      x.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      x.clearRect(0, 0, W, H);
      x.drawImage(this.bg, 0, 0, W, H);
      this.radius += (this.tRadius - this.radius) * 0.08;
      const mt = ease((now - this.mean.t0) / 1600);
      this.mean.pre = this.mean.fpre + (this.mean.tpre - this.mean.fpre) * mt;
      this.mean.post = this.mean.fpost + (this.mean.tpost - this.mean.fpost) * mt;
      this.overlayA = Math.min(1, this.overlayA + 0.04);
      if (this.mode === 'scatter') this.drawScatterAxes(x); else this.drawClusterAxes(x);

      x.globalCompositeOperation = 'lighter';
      const r = this.radius, dim = this.highlight;
      for (const s of this.stars) {
        const t = ease((now - s.t0) / s.dur);
        s.x = s.fx + (s.tx - s.fx) * t; s.y = s.fy + (s.ty - s.fy) * t;
        const at = Math.max(0, Math.min(1, (now - s.at0) / s.adur));
        s.a = s.fa + (s.ta - s.fa) * at;
        if (s.a < 0.01) continue;
        let a = s.a * (REDUCED ? 0.9 : 0.78 + 0.22 * Math.sin(now * 0.001 * s.tws + s.tw));
        let rr = r * (0.85 + Math.max(0, s.gain) * 0.35);
        if (dim) { if (dim.has(s.k)) { rr *= 1.35; } else a *= 0.1; }
        x.globalAlpha = a;
        const d = rr * 6.5;
        x.drawImage(this.sprites[s.b], s.x - d / 2, s.y - d / 2, d, d);
      }
      x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';

      if (this.mode === 'scatter') this.drawMean(x);
      const ringFor = (s, col, rad) => {
        x.strokeStyle = col; x.lineWidth = 1.4; x.beginPath(); x.arc(s.x, s.y, rad, 0, 7); x.stroke();
      };
      if (this.focus) {
        const pr = 7 + (REDUCED ? 0 : Math.sin(now * 0.006) * 2.5) + r;
        this.focus.forEach((k) => { const s = this.byK.get(k); if (s && s.a > 0.2) ringFor(s, 'rgba(255,226,160,.95)', pr); });
      }
      if (this.hover) ringFor(this.hover, 'rgba(255,255,255,.9)', r + 6);
      requestAnimationFrame(this.loop);
    }

    drawScatterAxes(x) {
      const { L, R, T, B } = this; const A = this.overlayA;
      x.save(); x.globalAlpha = A;
      // 進步區（對角線以上）
      const g = x.createLinearGradient(L, B, L, T);
      g.addColorStop(0, 'rgba(246,200,107,0)'); g.addColorStop(1, 'rgba(246,200,107,.075)');
      x.fillStyle = g; x.beginPath(); x.moveTo(L, B); x.lineTo(R, T); x.lineTo(L, T); x.closePath(); x.fill();
      // 格線
      x.strokeStyle = 'rgba(160,180,255,.08)'; x.lineWidth = 1;
      x.font = '12px "Fraunces", "Noto Serif TC", serif'; x.fillStyle = 'rgba(190,204,240,.55)';
      for (let v = 0; v <= 5; v++) {
        x.beginPath(); x.moveTo(this.sx(v), T); x.lineTo(this.sx(v), B); x.stroke();
        x.beginPath(); x.moveTo(L, this.sy(v)); x.lineTo(R, this.sy(v)); x.stroke();
        x.textAlign = 'center'; x.fillText(v, this.sx(v), B + 18);
        x.textAlign = 'right'; x.fillText(v, L - 10, this.sy(v) + 4);
      }
      // 對角線
      x.setLineDash([3, 6]); x.strokeStyle = 'rgba(220,228,255,.32)';
      x.beginPath(); x.moveTo(L, B); x.lineTo(R, T); x.stroke(); x.setLineDash([]);
      x.font = '13px "Noto Sans TC", sans-serif';
      x.fillStyle = 'rgba(246,200,107,.8)'; x.textAlign = 'left';
      x.fillText('對角線以上：後測高於前測，代表進步', L + 14, T + 22);
      x.fillStyle = 'rgba(190,204,240,.5)';
      x.save(); x.translate(this.sx(4.25), this.sy(4.25) + 14); x.rotate(-Math.atan2(B - T, R - L)); x.textAlign = 'center'; x.fillText('前後測相同', 0, 0); x.restore();
      x.fillStyle = 'rgba(200,212,245,.75)'; x.textAlign = 'center';
      x.fillText('前測分數（0–5）', (L + R) / 2, B + 42);
      x.save(); x.translate(L - 40, (T + B) / 2); x.rotate(-Math.PI / 2); x.fillText('後測分數（0–5）', 0, 0); x.restore();
      x.restore();
    }

    drawMean(x) {
      const px = this.sx(this.mean.pre), py = this.sy(this.mean.post), dy = this.sy(this.mean.pre);
      if (!Number.isFinite(px) || !Number.isFinite(py)) return;
      x.save();
      x.strokeStyle = 'rgba(246,200,107,.55)'; x.lineWidth = 1; x.setLineDash([2, 4]);
      x.beginPath(); x.moveTo(px, this.B); x.lineTo(px, py); x.moveTo(this.L, py); x.lineTo(px, py); x.stroke();
      x.setLineDash([]);
      // 從對角線上的前測位置升到後測的箭頭
      x.strokeStyle = 'rgba(255,230,170,.95)'; x.lineWidth = 2;
      x.beginPath(); x.moveTo(px, dy); x.lineTo(px, py + 9); x.stroke();
      x.fillStyle = 'rgba(255,230,170,.95)';
      x.beginPath(); x.moveTo(px, py + 3); x.lineTo(px - 5, py + 11); x.lineTo(px + 5, py + 11); x.closePath(); x.fill();
      x.beginPath(); x.arc(px, dy, 3.5, 0, 7); x.fillStyle = 'rgba(150,175,235,1)'; x.fill();
      x.strokeStyle = 'rgba(255,236,190,1)'; x.lineWidth = 1.6;
      x.beginPath(); x.arc(px, py, 9, 0, 7); x.stroke();
      x.beginPath(); x.arc(px, py, 15, 0, 7); x.strokeStyle = 'rgba(255,236,190,.3)'; x.stroke();
      const label = `平均 ${this.mean.pre.toFixed(1)} → ${this.mean.post.toFixed(1)}`;
      x.font = '600 15px "Fraunces", "Noto Serif TC", serif';
      const w = x.measureText(label).width + 20;
      const lx = Math.min(px + 22, this.R - w), ly = py - 30;
      x.fillStyle = 'rgba(8,14,40,.82)'; x.strokeStyle = 'rgba(246,200,107,.5)'; x.lineWidth = 1;
      x.beginPath(); x.roundRect ? x.roundRect(lx, ly, w, 28, 14) : x.rect(lx, ly, w, 28); x.fill(); x.stroke();
      x.fillStyle = '#FFE6AA'; x.textAlign = 'left'; x.fillText(label, lx + 10, ly + 19);
      x.restore();
    }

    drawClusterAxes(x) {
      const cg = this.clusterGeom; if (!cg) return;
      x.save(); x.globalAlpha = this.overlayA;
      const cur = this.counts[this.phase], oth = this.counts[this.phase === 'pre' ? 'post' : 'pre'];
      for (let i = 0; i < 6; i++) {
        const cx = this.L + cg.colW * (i + 0.5);
        if (i) { x.strokeStyle = 'rgba(160,180,255,.07)'; x.beginPath(); x.moveTo(this.L + cg.colW * i, this.T); x.lineTo(this.L + cg.colW * i, this.B); x.stroke(); }
        x.textAlign = 'center';
        x.font = '500 30px "Fraunces", "Noto Serif TC", serif';
        x.fillStyle = cur[i] ? 'rgba(232,238,255,.92)' : 'rgba(232,238,255,.25)';
        x.fillText(BANDS[i], cx, this.B + 40);
        x.font = '13px "Noto Sans TC", sans-serif'; x.fillStyle = 'rgba(200,212,245,.75)';
        x.fillText(cur[i] + ' 筆', cx, this.T - 6);
        if (this.phase === 'post') {
          const d = cur[i] - oth[i];
          if (d) { x.fillStyle = d > 0 ? 'rgba(246,200,107,.9)' : 'rgba(150,170,220,.7)'; x.fillText((d > 0 ? '+' : '−') + Math.abs(d), cx, this.T + 12); }
        }
      }
      x.textAlign = 'left'; x.font = '600 20px "Noto Serif TC", serif'; x.fillStyle = this.phase === 'post' ? '#FFE6AA' : '#AFC2F2';
      x.fillText(this.phase === 'pre' ? '前測時的 CEFR 分布' : '後測時的 CEFR 分布', this.L - 40, this.T - 40);
      x.restore();
    }
  }
  Sky.gainColor = gainColor;
  G.AEW_Sky = Sky;
})(window);
