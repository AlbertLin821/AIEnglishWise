/* AIEnglishWise 成果儀表板 V01 — 畫面 */
(function () {
  'use strict';
  var D = window.AEW_DATA, G = window.AEW_AGG;
  var T = G.buildTree(D), CZ = T.critZh, BANDS = G.BANDS;
  var REDUCED = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var KIND = { all: '平台總覽', school: '學校', teacher: '教師', class: '班級', practice: '練習' };
  var CHILD = { all: '各校成果比較', school: '各教師成果比較', teacher: '各班級成果比較', class: '各練習成果比較' };
  var CHILD_COL = { all: '學校', school: '教師', teacher: '班級', class: '練習' };

  var cache = {};
  function agg(node) { return cache[node.key] || (cache[node.key] = G.aggregate(node.records)); }

  /* ---------- 格式 ---------- */
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function f1(x) { return isFinite(x) ? G.r1(x).toFixed(1) : '—'; }
  function sg1(x) { return isFinite(x) ? (x >= 0 ? '+' : '−') + Math.abs(G.r1(x)).toFixed(1) : '—'; }
  function pc(x) { return isFinite(x) ? G.pct(x) + '%' : '—'; }
  function sgp(x) { return isFinite(x) ? (x >= 0 ? '+' : '−') + Math.abs(G.pct(x)) + '%' : '—'; }
  function nf(x) { return Number(x).toLocaleString('zh-TW'); }
  function count(v, dec, prefix, suffix) {
    if (!isFinite(v)) return '—';
    var shown = dec ? Math.abs(G.r1(v)).toFixed(1) : nf(Math.round(Math.abs(v)));
    var sign = prefix === '±' ? (v >= 0 ? '+' : '−') : (prefix || '');
    return '<span class="count num" data-v="' + Math.abs(dec ? G.r1(v) : v) + '" data-d="' + (dec || 0) + '" data-p="' + esc(sign) + '" data-s="' + esc(suffix || '') + '">' + sign + shown + (suffix || '') + '</span>';
  }

  /* ---------- 狀態 ---------- */
  var expanded = { all: true };
  var current = T.root;
  var childSort = 'delta';
  var stuSort = { k: 'delta', dir: -1 }, stuFilter = 'all';
  var typing = null;

  function nodeFromHash() {
    var k = decodeURIComponent((location.hash || '').replace(/^#/, ''));
    return T.map[k] || T.root;
  }
  function go(key) { if (location.hash.slice(1) !== key) location.hash = key; else render(); }

  /* ---------- 側欄樹 ---------- */
  var ARROW = '<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M3 1.5 L7 5 L3 8.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  function treeItem(n) {
    var A = agg(n), kids = n.children.length;
    var open = !!expanded[n.key];
    var h = '<li class="lv-' + n.type + '"><div class="node-row' + (n === current ? ' is-active' : '') + '">' +
      '<button class="caret' + (kids ? '' : ' is-leaf') + '" data-toggle="' + esc(n.key) + '" aria-expanded="' + open + '" aria-label="展開' + esc(n.short) + '"' + (kids ? '' : ' tabindex="-1"') + '>' + ARROW + '</button>' +
      '<button class="node-btn" data-go="' + esc(n.key) + '" title="' + esc(n.name) + '"' + (n === current ? ' aria-current="page"' : '') + '><span class="lbl">' + esc(n.short) + '</span>' +
      (n.type !== 'all' && isFinite(A.delta) ? '<span class="gain">' + sg1(A.delta) + '</span>' : '') + '</button></div>';
    if (kids && open) h += '<ul>' + n.children.map(treeItem).join('') + '</ul>';
    return h + '</li>';
  }
  function renderTree() {
    document.getElementById('tree').innerHTML = '<ul>' + treeItem(T.root) + '</ul>';
    var act = document.querySelector('.node-row.is-active');
    if (act && act.scrollIntoView) act.scrollIntoView({ block: 'nearest' });
  }
  document.getElementById('tree').addEventListener('click', function (e) {
    var t = e.target.closest('[data-toggle]');
    if (t) { var k = t.getAttribute('data-toggle'); expanded[k] = !expanded[k]; renderTree(); return; }
    var g = e.target.closest('[data-go]');
    if (g) { var key = g.getAttribute('data-go'); expanded[key] = true; go(key); }
  });

  /* ---------- 麵包屑 ---------- */
  function renderCrumbs(n) {
    var chain = []; for (var x = n; x; x = x.parent) chain.unshift(x);
    document.getElementById('crumbs').innerHTML = chain.map(function (c, i) {
      return i === chain.length - 1 ? '<li><span aria-current="page">' + esc(c.short) + '</span></li>'
        : '<li><button data-go="' + esc(c.key) + '">' + esc(c.short) + '</button></li>';
    }).join('');
  }
  document.getElementById('crumbs').addEventListener('click', function (e) {
    var g = e.target.closest('[data-go]'); if (g) go(g.getAttribute('data-go'));
  });

  /* ---------- 標題副文 ---------- */
  function subtitle(n) {
    var m = n.meta;
    function cnt(node, t) { var c = 0; (function walk(x) { if (x.type === t) c++; x.children.forEach(walk); })(node); return c; }
    if (n.type === 'all') return D.schools.length + ' 所學校、' + cnt(n, 'teacher') + ' 位教師、' + cnt(n, 'class') + ' 個班級、' + cnt(n, 'practice') + ' 份練習';
    if (n.type === 'school') return m.city + '，' + m.type + '，' + n.children.length + ' 位教師、' + cnt(n, 'class') + ' 個班級';
    if (n.type === 'teacher') return n.parent.name + '，任教 ' + n.children.length + ' 個班級、' + cnt(n, 'practice') + ' 份練習';
    if (n.type === 'class') return n.parent.parent.name + '，' + n.parent.name + '，' + n.students.length + ' 位學生、' + n.children.length + ' 份練習';
    return (m.skill === 'speaking' ? '口說' : '寫作') + '練習（' + m.genre + '），' + m.activityCount + ' 個活動，' + m.startDate.replace(/-/g, '/') + ' – ' + m.endDate.replace(/-/g, '/') + '，' + n.parent.name;
  }

  /* ---------- 英雄區 ---------- */
  function runway(A) {
    var W = 680, x = function (v) { return 14 + v / 5 * (W - 28); };
    var s = '<svg viewBox="0 0 ' + W + ' 74" role="img" aria-label="分數由 ' + f1(A.pre) + ' 提升到 ' + f1(A.post) + '">';
    s += '<defs><linearGradient id="rwg" x1="0" x2="1"><stop offset="0" stop-color="#9AA6BE"/><stop offset="1" stop-color="#B8893B"/></linearGradient></defs>';
    s += '<line x1="' + x(0) + '" x2="' + x(5) + '" y1="44" y2="44" stroke="#E2E6EF" stroke-width="10" stroke-linecap="round"/>';
    for (var i = 0; i <= 5; i++) {
      s += '<line x1="' + x(i) + '" x2="' + x(i) + '" y1="56" y2="62" stroke="#C3CAD9"/><text x="' + x(i) + '" y="73" text-anchor="middle" font-size="11" fill="#8A95AD">' + i + '</text>';
    }
    if (isFinite(A.pre)) {
      var a = x(A.pre), b = x(A.post), dur = REDUCED ? '0.01s' : '1.3s';
      s += '<rect x="' + a + '" y="39" height="10" rx="5" width="' + Math.max(0, b - a) + '" fill="url(#rwg)"><animate attributeName="width" from="0" to="' + Math.max(0, b - a) + '" dur="' + dur + '" begin="0.25s" fill="freeze" calcMode="spline" keySplines=".2 .7 .2 1" keyTimes="0;1"/></rect>';
      s += '<circle cx="' + a + '" cy="44" r="9" fill="#fff" stroke="#9AA6BE" stroke-width="3"/>';
      s += '<text x="' + a + '" y="22" text-anchor="middle" font-size="12.5" fill="#5D6A86">前測 ' + f1(A.pre) + '</text>';
      s += '<g><circle cx="' + b + '" cy="44" r="11" fill="#1E3A8A" stroke="#fff" stroke-width="3"><animate attributeName="cx" from="' + a + '" to="' + b + '" dur="' + dur + '" begin="0.25s" fill="freeze" calcMode="spline" keySplines=".2 .7 .2 1" keyTimes="0;1"/></circle>';
      s += '<text x="' + b + '" y="22" text-anchor="middle" font-size="12.5" font-weight="700" fill="#1E3A8A" class="fade">後測 ' + f1(A.post) + '</text></g>';
    }
    return s + '</svg>';
  }

  function hero(n, A) {
    var circ = 2 * Math.PI * 25, rate = isFinite(A.completionRate) ? A.completionRate : 0;
    var arrow = '<svg class="arrow" viewBox="0 0 70 28" aria-hidden="true"><path d="M2 14 H64 M54 5 L65 14 L54 23" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    var segs = [[A.completed, '#1E3A8A', '已完成'], [A.inProgress, '#C9A45C', '進行中'], [A.notStarted, '#C9D0DE', '未開始']];
    return '<section class="hero">' +
      '<div class="hero-main">' +
        '<div class="level-kind">' + KIND[n.type] + '成果，' + esc(D.meta.term) + '</div>' +
        '<h1>' + esc(n.name) + '</h1>' +
        '<p class="hero-sub">' + esc(subtitle(n)) + '</p>' +
        '<div class="score-pair">' +
          '<div><span class="big pre">' + count(A.pre, 1) + '</span><span class="cap">前測平均</span></div>' + arrow +
          '<div><span class="big post">' + count(A.post, 1) + '</span><span class="cap">後測平均</span></div>' +
          '<div style="margin-left:auto;text-align:right"><span class="cap">四項向度平均，滿分 5 分<br><b>n = ' + nf(A.nPaired) + '</b> 筆完成前後測的紀錄</span></div>' +
        '</div>' +
        '<div class="runway">' + runway(A) + '</div>' +
      '</div>' +
      '<div class="hero-side">' +
        '<div class="kpi"><div class="kpi-label">進步幅度</div>' +
          '<div class="kpi-value gain">' + count(A.delta, 1, '±') + '<small>分</small></div>' +
          '<div class="kpi-foot">相較前測 ' + (isFinite(A.deltaPct) ? '<b class="delta-pos">' + count(A.deltaPct * 100, 0, '±', '%') + '</b>' : '—') + '</div></div>' +
        '<div class="kpi"><div class="kpi-label">完成率</div><div class="kpi-row">' +
          '<div class="kpi-value">' + count(rate * 100, 0, '', '%') + '</div>' +
          '<svg class="ring" viewBox="0 0 58 58" aria-hidden="true"><circle class="bg" cx="29" cy="29" r="25"/><circle class="fg" cx="29" cy="29" r="25" stroke-dasharray="' + circ + '" stroke-dashoffset="' + circ + '" data-off="' + (circ * (1 - rate)) + '"/></svg></div>' +
          '<div class="status-bar">' + segs.map(function (s) { return A.n && s[0] ? '<span style="width:' + (s[0] / A.n * 100) + '%;background:' + s[1] + '" data-tip="' + s[2] + ' ' + nf(s[0]) + ' 筆"></span>' : ''; }).join('') + '</div>' +
          '<div class="kpi-foot">' + nf(A.completed) + ' / ' + nf(A.n) + ' 筆完成，進行中 ' + nf(A.inProgress) + '，未開始 ' + nf(A.notStarted) + '</div></div>' +
        '<div class="kpi"><div class="kpi-label">CEFR 至少升一級</div>' +
          '<div class="kpi-value">' + count(A.upRate * 100, 0, '', '%') + '</div>' +
          '<div class="kpi-foot">' + nf(A.up) + ' 筆紀錄升級，' + nf(A.students) + ' 位學生參與</div></div>' +
      '</div></section>';
  }

  /* ---------- AI 洞察 ---------- */
  function insightBlock(n, A) {
    var kids = n.children.map(function (c) { return { node: c, A: agg(c) }; });
    var I = G.insight(n, A, CZ, kids);
    var glyph = '<svg class="insight-glyph" viewBox="0 0 40 40" aria-hidden="true"><path d="M20 3 C21.5 13 27 18.5 37 20 C27 21.5 21.5 27 20 37 C18.5 27 13 21.5 3 20 C13 18.5 18.5 13 20 3 Z" fill="currentColor"/><path d="M33 4 C33.5 7 35 8.5 38 9 C35 9.5 33.5 11 33 14 C32.5 11 31 9.5 28 9 C31 8.5 32.5 7 33 4 Z" fill="currentColor" opacity=".6"/></svg>';
    return '<section class="insight" aria-live="polite">' + glyph + '<h2>AI 洞察</h2><p id="insight-text" data-full="' + esc(I.text) + '"></p>' +
      '<div class="tags">' + I.tags.map(function (t) { return '<span class="tag ' + t.k + '">' + esc(t.t) + '</span>'; }).join('') + '</div></section>';
  }
  function typeInsight() {
    var el = document.getElementById('insight-text'); if (!el) return;
    var full = el.getAttribute('data-full');
    if (typing) cancelAnimationFrame(typing);
    if (REDUCED) { el.textContent = full; return; }
    var t0 = null, dur = Math.min(2600, 600 + full.length * 9);
    el.innerHTML = '<span class="caret-type"></span>';
    typing = requestAnimationFrame(function s(ts) {
      if (!t0) t0 = ts;
      var k = Math.min(1, (ts - t0) / dur), m = Math.round(full.length * k);
      el.innerHTML = esc(full.slice(0, m)) + (k < 1 ? '<span class="caret-type"></span>' : '');
      if (k < 1) typing = requestAnimationFrame(s);
    });
  }

  /* ---------- CEFR 流向 ---------- */
  function sankey(A) {
    if (!A.nPaired) return '<div class="empty">尚無完成前後測的紀錄</div>';
    var W = 560, H = 320, top = 12, bottom = 12, nw = 14, xl = 70, xr = W - 70 - nw, gap = 9;
    function layout(counts) {
      var idx = []; for (var i = BANDS.length - 1; i >= 0; i--) if (counts[i] > 0) idx.push(i);
      var sc = (H - top - bottom - gap * (idx.length - 1)) / A.nPaired, y = top, pos = {};
      idx.forEach(function (i) { pos[i] = { y: y, h: counts[i] * sc }; y += counts[i] * sc + gap; });
      return { pos: pos, sc: sc };
    }
    var L = layout(A.cefrPre), R = layout(A.cefrPost);
    var sOff = {}, tOff = {}, s = '<svg class="sankey" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="前測到後測的 CEFR 等級流向">';
    s += '<defs><linearGradient id="sk-up" x1="0" x2="1"><stop offset="0" stop-color="#9AA6BE" stop-opacity=".55"/><stop offset="1" stop-color="#1E3A8A" stop-opacity=".75"/></linearGradient>' +
      '<linearGradient id="sk-up2" x1="0" x2="1"><stop offset="0" stop-color="#9AA6BE" stop-opacity=".55"/><stop offset="1" stop-color="#B8893B" stop-opacity=".85"/></linearGradient></defs>';
    var paths = [];
    for (var i = BANDS.length - 1; i >= 0; i--) {
      if (!L.pos[i]) continue;
      for (var j = BANDS.length - 1; j >= 0; j--) {
        var v = A.flow[i][j]; if (!v) continue;
        var h = v * L.sc;
        var y0 = L.pos[i].y + (sOff[i] || 0); sOff[i] = (sOff[i] || 0) + h;
        paths.push({ i: i, j: j, v: v, y0: y0, h: h });
      }
    }
    for (j = BANDS.length - 1; j >= 0; j--) {
      if (!R.pos[j]) continue;
      for (i = BANDS.length - 1; i >= 0; i--) {
        paths.forEach(function (p) { if (p.i === i && p.j === j) { p.y1 = R.pos[j].y + (tOff[j] || 0); tOff[j] = (tOff[j] || 0) + p.h; } });
      }
    }
    var x0 = xl + nw, x1 = xr, mx = (x0 + x1) / 2;
    paths.forEach(function (p) {
      var fill = p.j - p.i >= 2 ? 'url(#sk-up2)' : p.j > p.i ? 'url(#sk-up)' : p.j === p.i ? 'rgba(154,166,190,.35)' : 'rgba(180,80,90,.35)';
      var d = 'M' + x0 + ',' + p.y0 + ' C' + mx + ',' + p.y0 + ' ' + mx + ',' + p.y1 + ' ' + x1 + ',' + p.y1 +
        ' L' + x1 + ',' + (p.y1 + p.h) + ' C' + mx + ',' + (p.y1 + p.h) + ' ' + mx + ',' + (p.y0 + p.h) + ' ' + x0 + ',' + (p.y0 + p.h) + ' Z';
      var kind = p.j > p.i ? '升級' : p.j === p.i ? '持平' : '下降';
      s += '<path class="ribbon fade" d="' + d + '" fill="' + fill + '" data-tip="' + BANDS[p.i] + ' → ' + BANDS[p.j] + '（' + kind + '）：' + nf(p.v) + ' 筆，' + pc(p.v / A.nPaired) + '"/>';
    });
    function nodes(P, counts, x, side) {
      var o = '';
      var keys = Object.keys(P.pos).sort(function (a, b) { return P.pos[a].y - P.pos[b].y; }), ly = {}, prev = -1e9, MIN = 30;
      keys.forEach(function (k) { var c = Math.max(P.pos[k].y + P.pos[k].h / 2, prev + MIN, top + 6); ly[k] = c; prev = c; });
      for (var q = keys.length - 1, lim = H - 18; q >= 0; q--) { if (ly[keys[q]] > lim) ly[keys[q]] = lim; lim = ly[keys[q]] - MIN; }
      keys.forEach(function (k) {
        var p = P.pos[k], cy = ly[k];
        o += '<rect class="grow-y" x="' + x + '" y="' + p.y + '" width="' + nw + '" height="' + Math.max(1.5, p.h) + '" rx="3" fill="' + (side === 'L' ? '#9AA6BE' : '#1E3A8A') + '" data-tip="' + (side === 'L' ? '前測' : '後測') + ' ' + BANDS[k] + '：' + nf(counts[k]) + ' 筆"/>';
        var tx = side === 'L' ? x - 12 : x + nw + 12, anc = side === 'L' ? 'end' : 'start';
        o += '<text x="' + tx + '" y="' + (cy - 1) + '" text-anchor="' + anc + '" class="lbl-strong" dominant-baseline="middle">' + BANDS[k] + '</text>';
        o += '<text x="' + tx + '" y="' + (cy + 14) + '" text-anchor="' + anc + '" class="val" dominant-baseline="middle">' + nf(counts[k]) + ' 筆</text>';
      });
      return o;
    }
    s += nodes(L, A.cefrPre, xl, 'L') + nodes(R, A.cefrPost, xr, 'R');
    return s + '</svg>';
  }

  /* ---------- 四項向度 ---------- */
  function dumbbell(A) {
    var W = 380, rowH = 64, H = A.criteria.length * rowH + 26, x = function (v) { return 8 + v / 5 * (W - 16); };
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="四項向度前後測平均">';
    for (var t = 0; t <= 5; t++) s += '<line x1="' + x(t) + '" x2="' + x(t) + '" y1="18" y2="' + (H - 18) + '" stroke="#EEF1F6"/><text x="' + x(t) + '" y="' + (H - 2) + '" text-anchor="middle">' + t + '</text>';
    A.criteria.forEach(function (c, i) {
      var y = 14 + i * rowH, ly = y + 34;
      var badge = A.bestCrit && c.key === A.bestCrit.key ? ['進步最多', '#B8893B', '#FBF3E3'] : (A.weakCrit && c.key === A.weakCrit.key ? ['最需加強', '#B4505A', '#F8E9EB'] : null);
      s += '<text x="8" y="' + (y + 10) + '" class="lbl-strong">' + CZ[c.key] + '</text>';
      if (badge) {
        var bx = 8 + CZ[c.key].length * 13 + 10;
        s += '<rect x="' + bx + '" y="' + (y - 2) + '" width="58" height="18" rx="5" fill="' + badge[2] + '"/><text x="' + (bx + 29) + '" y="' + (y + 11) + '" text-anchor="middle" font-size="11" style="fill:' + badge[1] + '">' + badge[0] + '</text>';
      }
      s += '<text x="' + (W - 8) + '" y="' + (y + 10) + '" text-anchor="end" class="val"><tspan>' + f1(c.pre) + ' → </tspan><tspan style="fill:#1E3A8A;font-weight:700">' + f1(c.post) + '</tspan><tspan dx="8" style="fill:#B8893B;font-weight:700">' + sg1(c.delta) + '</tspan></text>';
      if (isFinite(c.pre)) {
        s += '<line x1="' + x(0) + '" x2="' + x(5) + '" y1="' + ly + '" y2="' + ly + '" stroke="#EEF1F6" stroke-width="8" stroke-linecap="round"/>';
        s += '<rect class="grow" x="' + Math.min(x(c.pre), x(c.post)) + '" y="' + (ly - 4) + '" width="' + Math.abs(x(c.post) - x(c.pre)) + '" height="8" rx="4" fill="' + (c.delta >= 0 ? '#E9D6AE' : '#F0C9CE') + '"/>';
        s += '<circle cx="' + x(c.pre) + '" cy="' + ly + '" r="7" fill="#fff" stroke="#9AA6BE" stroke-width="3" data-tip="' + CZ[c.key] + ' 前測平均 ' + f1(c.pre) + '"/>';
        s += '<circle cx="' + x(c.post) + '" cy="' + ly + '" r="8" fill="#1E3A8A" stroke="#fff" stroke-width="2" data-tip="' + CZ[c.key] + ' 後測平均 ' + f1(c.post) + '（' + sg1(c.delta) + '）"/>';
      }
    });
    return s + '</svg>';
  }

  /* ---------- 鷹架下降 ---------- */
  function scaffoldChart(A) {
    var S = A.scaffold;
    if (S.length < 2) return '<div class="empty">樣本不足，暫無鷹架趨勢</div>';
    var W = 470, H = 230, l = 30, r = 16, t = 26, b = 34;
    var x = function (i) { return l + (i - 1) / (S.length - 1) * (W - l - r); }, y = function (v) { return t + (1 - v / 4) * (H - t - b); };
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="每個活動平均需要的鷹架數">';
    s += '<defs><linearGradient id="scg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1E3A8A" stop-opacity=".22"/><stop offset="1" stop-color="#1E3A8A" stop-opacity="0"/></linearGradient></defs>';
    for (var g = 0; g <= 4; g++) s += '<line x1="' + l + '" x2="' + (W - r) + '" y1="' + y(g) + '" y2="' + y(g) + '" stroke="#EEF1F6"/><text x="' + (l - 10) + '" y="' + (y(g) + 4) + '" text-anchor="end">' + g + '</text>';
    var line = S.map(function (p, k) { return (k ? 'L' : 'M') + x(p.i).toFixed(1) + ',' + y(p.avg).toFixed(1); }).join(' ');
    var len = 0; for (var k = 1; k < S.length; k++) len += Math.hypot(x(S[k].i) - x(S[k - 1].i), y(S[k].avg) - y(S[k - 1].avg));
    s += '<path class="fade" d="' + line + ' L' + x(S[S.length - 1].i) + ',' + y(0) + ' L' + x(1) + ',' + y(0) + ' Z" fill="url(#scg)"/>';
    s += '<path class="draw" style="--len:' + Math.ceil(len + 2) + '" d="' + line + '" fill="none" stroke="#1E3A8A" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>';
    S.forEach(function (p, k) {
      var last = k === S.length - 1;
      s += '<circle cx="' + x(p.i) + '" cy="' + y(p.avg) + '" r="' + (last ? 6 : 4.5) + '" fill="' + (last ? '#B8893B' : '#fff') + '" stroke="' + (last ? '#fff' : '#1E3A8A') + '" stroke-width="2" data-tip="第 ' + p.i + ' 個活動：平均 ' + p.avg.toFixed(1) + ' 個鷹架（' + nf(p.n) + ' 筆）"/>';
      s += '<text x="' + x(p.i) + '" y="' + (y(p.avg) - 12) + '" text-anchor="middle" class="val" style="fill:' + (last ? '#8A6420' : '#16213D') + ';font-weight:' + (last ? 700 : 500) + '">' + p.avg.toFixed(1) + '</text>';
      s += '<text x="' + x(p.i) + '" y="' + (H - 12) + '" text-anchor="middle">活動 ' + p.i + '</text>';
    });
    return s + '</svg>';
  }

  /* ---------- 分數分布／散點 ---------- */
  var distMode = 'hist';
  function histChart(A) {
    if (!A.nPaired) return '<div class="empty">尚無完成前後測的紀錄</div>';
    var W = 470, H = 230, l = 34, r = 10, t = 14, b = 34;
    var mx = Math.max.apply(null, A.hist.pre.concat(A.hist.post)) || 1;
    var bw = (W - l - r) / 10, x = function (i) { return l + i * bw; }, y = function (v) { return t + (1 - v / mx) * (H - t - b); };
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="前後測分數分布">';
    for (var g = 0; g <= 4; g++) { var v = mx * g / 4; s += '<line x1="' + l + '" x2="' + (W - r) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="#EEF1F6"/><text x="' + (l - 8) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + Math.round(v) + '</text>'; }
    for (var i = 0; i < 10; i++) {
      var a = A.hist.pre[i], c = A.hist.post[i], lab = (i * 0.5).toFixed(1) + '–' + (i * 0.5 + 0.5).toFixed(1) + ' 分';
      if (a) s += '<rect class="grow-y" x="' + (x(i) + bw * 0.12) + '" y="' + y(a) + '" width="' + bw * 0.36 + '" height="' + (y(0) - y(a)) + '" rx="3" fill="#C3CAD9" data-tip="前測 ' + lab + '：' + nf(a) + ' 筆"/>';
      if (c) s += '<rect class="grow-y" x="' + (x(i) + bw * 0.52) + '" y="' + y(c) + '" width="' + bw * 0.36 + '" height="' + (y(0) - y(c)) + '" rx="3" fill="#1E3A8A" data-tip="後測 ' + lab + '：' + nf(c) + ' 筆"/>';
    }
    for (var k = 0; k <= 5; k++) s += '<text x="' + x(k * 2) + '" y="' + (H - 14) + '" text-anchor="middle">' + k + '</text>';
    s += '<line x1="' + l + '" x2="' + (W - r) + '" y1="' + y(0) + '" y2="' + y(0) + '" stroke="#C3CAD9"/>';
    return s + '</svg>';
  }
  function scatterChart(A) {
    if (!A.nPaired) return '<div class="empty">尚無完成前後測的紀錄</div>';
    var W = 470, H = 260, l = 30, r = 12, t = 10, b = 34, pw = W - l - r, ph = H - t - b;
    var x = function (v) { return l + v / 5 * pw; }, y = function (v) { return t + (1 - v / 5) * ph; };
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="前測與後測分數散點圖">';
    s += '<path d="M' + x(0) + ',' + y(0) + ' L' + x(5) + ',' + y(5) + ' L' + x(0) + ',' + y(5) + ' Z" fill="#FBF6EC"/>';
    for (var g = 0; g <= 5; g++) s += '<line x1="' + l + '" x2="' + (W - r) + '" y1="' + y(g) + '" y2="' + y(g) + '" stroke="#EEF1F6"/><text x="' + (l - 8) + '" y="' + (y(g) + 4) + '" text-anchor="end">' + g + '</text><text x="' + x(g) + '" y="' + (H - 14) + '" text-anchor="middle">' + g + '</text>';
    s += '<line x1="' + x(0) + '" y1="' + y(0) + '" x2="' + x(5) + '" y2="' + y(5) + '" stroke="#B8893B" stroke-dasharray="4 4"/>';
    s += '<text x="' + (x(0) + 10) + '" y="' + (y(5) + 18) + '" style="fill:#8A6420">對角線以上＝分數提升</text>';
    var rad = A.pairs.length > 800 ? 2.2 : A.pairs.length > 200 ? 3 : 4.5, op = A.pairs.length > 800 ? .35 : .6;
    s += '<g class="fade">';
    A.pairs.forEach(function (p) {
      s += '<circle cx="' + x(p[0]).toFixed(1) + '" cy="' + y(p[1]).toFixed(1) + '" r="' + rad + '" fill="' + (p[1] >= p[0] ? '#1E3A8A' : '#B4505A') + '" fill-opacity="' + op + '"' + (A.pairs.length <= 200 ? ' data-tip="前測 ' + f1(p[0]) + ' → 後測 ' + f1(p[1]) + '"' : '') + '/>';
    });
    s += '</g><text x="' + (W - r) + '" y="' + (H - 1) + '" text-anchor="end">橫軸：前測，縱軸：後測</text>';
    return s + '</svg>';
  }
  function distPanel(A) {
    var upShare = A.nPaired ? A.pairs.filter(function (p) { return p[1] > p[0]; }).length / A.nPaired : NaN;
    return '<section class="panel" id="dist-panel"><div class="panel-head"><div><h3>分數分布</h3><p class="desc">每 0.5 分一組，n = ' + nf(A.nPaired) + ' 筆完成紀錄</p></div>' +
      '<div class="seg" role="group" aria-label="切換圖表"><button data-dist="hist" aria-pressed="' + (distMode === 'hist') + '">直方圖</button><button data-dist="scatter" aria-pressed="' + (distMode === 'scatter') + '">前後測散點</button></div></div>' +
      '<div class="chart" id="dist-chart">' + (distMode === 'hist' ? histChart(A) : scatterChart(A)) + '</div>' +
      '<div class="legend">' + (distMode === 'hist' ? '<span><i style="background:#C3CAD9"></i>前測</span><span><i style="background:#1E3A8A"></i>後測</span>' :
        '<span><i style="background:#1E3A8A"></i>分數提升 ' + pc(upShare) + '</span><span><i style="background:#B4505A"></i>持平或下降</span>') + '</div></section>';
  }

  /* ---------- 下一層比較 ---------- */
  function miniDumbbell(A) {
    var W = 180, x = function (v) { return 6 + v / 5 * (W - 12); };
    if (!isFinite(A.pre)) return '<span class="muted">—</span>';
    return '<svg class="mini" viewBox="0 0 ' + W + ' 22" aria-hidden="true"><line x1="' + x(0) + '" x2="' + x(5) + '" y1="11" y2="11" stroke="#EEF1F6" stroke-width="4" stroke-linecap="round"/>' +
      '<line x1="' + x(A.pre) + '" x2="' + x(A.post) + '" y1="11" y2="11" stroke="#E9D6AE" stroke-width="4"/>' +
      '<circle cx="' + x(A.pre) + '" cy="11" r="4.5" fill="#fff" stroke="#9AA6BE" stroke-width="2"/><circle cx="' + x(A.post) + '" cy="11" r="5" fill="#1E3A8A"/></svg>';
  }
  function childTable(n) {
    if (!n.children.length) return '';
    var rows = n.children.map(function (c) { return { node: c, A: agg(c) }; });
    var key = { delta: function (r) { return r.A.delta; }, post: function (r) { return r.A.post; }, rate: function (r) { return r.A.completionRate; }, up: function (r) { return r.A.upRate; } }[childSort];
    rows.sort(function (a, b) { var x = key(a), y = key(b); return (isFinite(y) ? y : -9) - (isFinite(x) ? x : -9); });
    function sub(c) {
      if (c.type === 'school') return c.meta.city + '，' + c.children.length + ' 位教師';
      if (c.type === 'teacher') return c.children.length + ' 個班級';
      if (c.type === 'class') return c.students.length + ' 位學生，' + c.children.length + ' 份練習';
      return (c.meta.skill === 'speaking' ? '口說' : '寫作') + '，' + c.meta.genre;
    }
    var sortLabel = { delta: '進步幅度', post: '後測平均', rate: '完成率', up: 'CEFR 升級率' };
    return '<section class="panel" style="margin-top:20px" id="child-panel"><div class="panel-head"><div><h3>' + CHILD[n.type] + '</h3><p class="desc">點選任一列查看該' + CHILD_COL[n.type] + '的完整成果，排名依' + sortLabel[childSort] + '</p></div>' +
      '<div class="seg" role="group" aria-label="排序方式">' + Object.keys(sortLabel).map(function (k) { return '<button data-csort="' + k + '" aria-pressed="' + (childSort === k) + '">' + sortLabel[k] + '</button>'; }).join('') + '</div></div>' +
      '<div class="table-wrap"><table><thead><tr><th>' + CHILD_COL[n.type] + '</th><th>完成／參與</th><th>前測 → 後測</th><th></th><th>進步</th><th>完成率</th><th>CEFR 升級</th><th></th></tr></thead><tbody>' +
      rows.map(function (r, i) {
        var A = r.A;
        return '<tr class="link" data-go="' + esc(r.node.key) + '" tabindex="0">' +
          '<td class="name"><div style="display:flex;align-items:center"><span class="rank' + (i === 0 ? ' r1' : '') + '">' + (i + 1) + '</span><div>' + esc(r.node.name) + '<small>' + esc(sub(r.node)) + '</small></div></div></td>' +
          '<td>' + nf(A.completed) + ' / ' + nf(A.n) + '</td>' +
          '<td>' + f1(A.pre) + ' → <b style="color:#1E3A8A">' + f1(A.post) + '</b></td>' +
          '<td>' + miniDumbbell(A) + '</td>' +
          '<td class="' + (A.delta >= 0 ? 'delta-pos' : 'delta-neg') + '">' + sg1(A.delta) + ' <span class="muted" style="font-weight:400">(' + sgp(A.deltaPct) + ')</span></td>' +
          '<td><div class="bar-cell"><div class="track"><span style="width:' + (A.completionRate * 100 || 0) + '%"></span></div>' + pc(A.completionRate) + '</div></td>' +
          '<td>' + pc(A.upRate) + '</td><td><span class="go">' + ARROW.replace('viewBox', 'width="11" height="11" viewBox') + '</span></td></tr>';
      }).join('') + '</tbody></table></div></section>';
  }

  /* ---------- 學生名單 ---------- */
  var STATUS = { completed: '已完成', in_progress: '進行中', not_started: '未開始' };
  function studentTable(n) {
    if (n.type !== 'class' && n.type !== 'practice') return '';
    var all = G.studentRows(n);
    var rows = all.filter(function (r) { return stuFilter === 'all' || r.status === stuFilter; });
    var k = stuSort.k, dir = stuSort.dir;
    rows.sort(function (a, b) {
      var x = a[k], y = b[k];
      if (k === 'name' || k === 'status' || k === 'progress') return String(x).localeCompare(String(y), 'zh-Hant') * dir;
      if (k === 'cefr') { x = a.cefrPost ? BANDS.indexOf(a.cefrPost) - BANDS.indexOf(a.cefrPre) : NaN; y = b.cefrPost ? BANDS.indexOf(b.cefrPost) - BANDS.indexOf(b.cefrPre) : NaN; }
      var fx = isFinite(x), fy = isFinite(y);
      if (!fx && !fy) return 0; if (!fx) return 1; if (!fy) return -1;
      return (x - y) * dir;
    });
    var cnt = { all: all.length }; all.forEach(function (r) { cnt[r.status] = (cnt[r.status] || 0) + 1; });
    var cols = [['name', '學生'], ['status', '狀態'], ['progress', n.type === 'class' ? '完成練習' : '活動進度'], ['pre', '前測'], ['post', '後測'], ['delta', '進步'], ['cefr', 'CEFR'], ['minutes', '投入時間']];
    var note = n.type === 'class' ? '前後測為該生已完成練習的平均，CEFR 為第一份前測到最近一份後測' : '本練習每位學生的前測、後測與 CEFR 變化';
    return '<section class="panel" style="margin-top:20px" id="stu-panel"><div class="panel-head"><div><h3>學生名單</h3><p class="desc">' + note + '，點欄位標題可排序</p></div>' +
      '<div class="seg" role="group" aria-label="篩選狀態">' + [['all', '全部'], ['completed', '已完成'], ['in_progress', '進行中'], ['not_started', '未開始']].map(function (f) {
        return '<button data-sfilter="' + f[0] + '" aria-pressed="' + (stuFilter === f[0]) + '">' + f[1] + ' ' + (cnt[f[0]] || 0) + '</button>';
      }).join('') + '</div></div>' +
      '<div class="table-wrap"><table><thead><tr>' + cols.map(function (c) {
        return '<th class="sortable" data-ssort="' + c[0] + '"' + (stuSort.k === c[0] ? ' aria-sort="' + (dir < 0 ? 'descending' : 'ascending') + '"' : '') + '>' + c[1] + '</th>';
      }).join('') + '</tr></thead><tbody>' +
      (rows.length ? rows.map(function (r) {
        var ci = r.cefrPre && r.cefrPost ? BANDS.indexOf(r.cefrPost) - BANDS.indexOf(r.cefrPre) : null;
        var cefr = r.cefrPost ? '<span class="chip' + (ci > 0 ? ' up' : ci < 0 ? ' down' : '') + '">' + r.cefrPre + ' → ' + r.cefrPost + '</span>' : (r.cefrPre ? '<span class="chip">' + r.cefrPre + '</span>' : '<span class="muted">—</span>');
        return '<tr><td class="name">' + esc(r.name) + '</td><td><span class="status st-' + r.status + '">' + STATUS[r.status] + '</span></td><td>' + r.progress + '</td>' +
          '<td>' + f1(r.pre) + '</td><td><b style="color:#1E3A8A">' + f1(r.post) + '</b></td>' +
          '<td class="' + (isFinite(r.delta) ? (r.delta >= 0 ? 'delta-pos' : 'delta-neg') : 'muted') + '">' + sg1(r.delta) + '</td>' +
          '<td>' + cefr + '</td><td>' + (r.minutes ? r.minutes + ' 分鐘' : '<span class="muted">—</span>') + '</td></tr>';
      }).join('') : '<tr><td colspan="8" class="empty">這個狀態目前沒有學生</td></tr>') +
      '</tbody></table></div></section>';
  }

  /* ---------- 組合 ---------- */
  function render() {
    current = nodeFromHash();
    for (var x = current; x; x = x.parent) expanded[x.key] = true;
    var A = agg(current);
    renderCrumbs(current);
    renderTree();
    document.title = current.name + '｜AIEnglishWise 學習成果';
    var sk = A.nPaired ? '<span><i style="background:#1E3A8A"></i>升一級 ' + nf(A.up - A.up2) + '</span><span><i style="background:#B8893B"></i>升兩級以上 ' + nf(A.up2) + '</span><span><i style="background:#C9D0DE"></i>持平 ' + nf(A.same) + '</span><span><i style="background:#E2B5BA"></i>下降 ' + nf(A.down) + '</span>' : '';
    var html = hero(current, A) + insightBlock(current, A) +
      '<div class="grid g-7-5">' +
        '<section class="panel"><div class="panel-head"><div><h3>CEFR 等級流向</h3><p class="desc">左側前測、右側後測，n = ' + nf(A.nPaired) + ' 筆完成紀錄，滑過色帶看人數</p></div>' +
          '<div class="panel-stat"><b>' + count(A.upRate * 100, 0, '', '%') + '</b><span>至少升一級</span></div></div><div class="chart">' + sankey(A) + '</div><div class="legend">' + sk + '</div></section>' +
        '<section class="panel"><div class="panel-head"><div><h3>四項向度</h3><p class="desc">前測平均 → 後測平均，n = ' + nf(A.nPaired) + '</p></div></div><div class="chart">' + dumbbell(A) + '</div>' +
          '<div class="legend"><span><i style="background:#fff;border:2px solid #9AA6BE"></i>前測</span><span><i style="background:#1E3A8A"></i>後測</span></div></section>' +
      '</div>' +
      '<div class="grid g-6-6">' +
        '<section class="panel"><div class="panel-head"><div><h3>AI 鷹架需求</h3><p class="desc">前測後每個練習活動平均需要的提示數（0–4 個）</p></div>' +
          (isFinite(A.scaffoldDrop) ? '<div class="panel-stat"><b>' + count(-A.scaffoldDrop * 100, 0, '±', '%') + '</b><span>從活動 1 到活動 ' + A.scaffold.length + '</span></div>' : '') + '</div>' +
          '<div class="chart">' + scaffoldChart(A) + '</div><div class="legend"><span>提示越少，代表學生越能獨立完成寫作與口說任務</span></div></section>' +
        distPanel(A) +
      '</div>' +
      childTable(current) + studentTable(current);
    var view = document.getElementById('view');
    view.classList.remove('enter'); void view.offsetWidth; view.innerHTML = html; view.classList.add('enter');
    animateCounts(view);
    requestAnimationFrame(function () { view.querySelectorAll('.ring .fg').forEach(function (c) { c.style.strokeDashoffset = c.getAttribute('data-off'); }); });
    typeInsight();
  }

  function animateCounts(scope) {
    var els = scope.querySelectorAll('.count');
    if (REDUCED) return;
    var t0 = performance.now(), dur = 1100;
    els.forEach(function (e) { e._v = parseFloat(e.getAttribute('data-v')); e._d = +e.getAttribute('data-d'); e._p = e.getAttribute('data-p'); e._s = e.getAttribute('data-s'); });
    (function step(ts) {
      var k = Math.min(1, (ts - t0) / dur), ease = 1 - Math.pow(1 - k, 3);
      els.forEach(function (e) {
        var v = e._v * ease;
        e.textContent = e._p + (e._d ? v.toFixed(1) : nf(Math.round(v))) + e._s;
      });
      if (k < 1) requestAnimationFrame(step);
    })(t0);
  }

  /* ---------- 互動委派 ---------- */
  var view = document.getElementById('view');
  view.addEventListener('click', function (e) {
    var t;
    if ((t = e.target.closest('tr[data-go]'))) { go(t.getAttribute('data-go')); return; }
    if ((t = e.target.closest('[data-csort]'))) { childSort = t.getAttribute('data-csort'); replace('child-panel', childTable(current)); return; }
    if ((t = e.target.closest('[data-sfilter]'))) { stuFilter = t.getAttribute('data-sfilter'); replace('stu-panel', studentTable(current)); return; }
    if ((t = e.target.closest('[data-ssort]'))) {
      var k = t.getAttribute('data-ssort');
      stuSort = stuSort.k === k ? { k: k, dir: -stuSort.dir } : { k: k, dir: (k === 'name' || k === 'status' || k === 'progress') ? 1 : -1 };
      replace('stu-panel', studentTable(current)); return;
    }
    if ((t = e.target.closest('[data-dist]'))) { distMode = t.getAttribute('data-dist'); replace('dist-panel', distPanel(agg(current))); }
  });
  view.addEventListener('keydown', function (e) {
    var t = e.target.closest('tr[data-go]');
    if (t && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); go(t.getAttribute('data-go')); }
  });
  function replace(id, html) {
    var el = document.getElementById(id); if (!el) return;
    var tmp = document.createElement('div'); tmp.innerHTML = html;
    el.replaceWith(tmp.firstElementChild);
  }

  /* ---------- 提示框 ---------- */
  var tip = document.getElementById('tip');
  document.addEventListener('mousemove', function (e) {
    var t = e.target.closest && e.target.closest('[data-tip]');
    if (!t) { tip.classList.remove('on'); return; }
    tip.textContent = t.getAttribute('data-tip');
    var x = e.clientX + 14, y = e.clientY + 16;
    if (x + 290 > window.innerWidth) x = e.clientX - 14 - tip.offsetWidth;
    if (y + 60 > window.innerHeight) y = e.clientY - 16 - tip.offsetHeight;
    tip.style.left = x + 'px'; tip.style.top = y + 'px'; tip.classList.add('on');
  });

  /* ---------- 啟動 ---------- */
  document.getElementById('term').textContent = D.meta.term + '，資料更新至 ' + D.meta.generatedAt.replace(/-/g, '/');
  window.addEventListener('hashchange', function () { stuFilter = 'all'; render(); window.scrollTo({ top: 0, behavior: REDUCED ? 'auto' : 'smooth' }); });
  render();
})();
