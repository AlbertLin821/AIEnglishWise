/* AIEnglishWise · CEFR 升級之旅 — 畫面 */
(function () {
  'use strict';
  var D = window.AEW_DATA, A = window.AEWAgg;
  var BANDS = A.BANDS;
  var CRIT_ZH = {}; D.meta.criteria.forEach(function (c) { CRIT_ZH[c.key] = c.zh; });
  var NS = 'http://www.w3.org/2000/svg';
  var LEVEL_ZH = { all: '平台總覽', school: '學校', teacher: '老師', class: '班級', practice: '練習' };
  var CHILD_ZH = { all: '學校', school: '老師', teacher: '班級', class: '練習' };

  var f1 = function (v) { return v == null || isNaN(v) ? '—' : v.toFixed(1); };
  var pc = function (v) { return v == null || isNaN(v) ? '—' : Math.round(v * 100) + '%'; };
  var sg = function (v) { return v == null ? '—' : (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(1); };
  var sgp = function (v) { return v == null ? '—' : (v >= 0 ? '+' : '−') + Math.abs(Math.round(v * 100)) + '%'; };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var $ = function (id) { return document.getElementById(id); };

  function el(tag, attrs, parent, text) {
    var n = document.createElementNS(NS, tag);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    if (text != null) n.textContent = text;
    if (parent) parent.appendChild(n);
    return n;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }

  /* ---------- 路由 ---------- */
  function parseHash() {
    var p = {}, h = location.hash.replace(/^#\/?/, '');
    h.split('&').forEach(function (kv) { var m = kv.split('='); if (/^[stcp]$/.test(m[0]) && /^\d+$/.test(m[1] || '')) p[m[0]] = +m[1]; });
    return p;
  }
  function hashOf(path) { var o = []; ['s', 't', 'c', 'p'].forEach(function (k) { if (path[k] != null) o.push(k + '=' + path[k]); }); return '#' + o.join('&'); }
  function go(path) { location.hash = hashOf(path); }

  /* ---------- 等高線背景 ---------- */
  function topo() {
    var svg = $('topo'); var W = 1600, H = 1000; svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.setAttribute('preserveAspectRatio', 'xMidYMid slice');
    var centers = [[1350, 160], [180, 860], [900, 620]];
    centers.forEach(function (c, ci) {
      for (var r = 1; r <= 11; r++) {
        var pts = [], R = r * (ci === 2 ? 34 : 46);
        for (var a = 0; a <= 64; a++) {
          var t = a / 64 * Math.PI * 2;
          var w = 1 + 0.13 * Math.sin(3 * t + r * 0.6 + ci) + 0.07 * Math.cos(5 * t - r * 0.4);
          pts.push((c[0] + Math.cos(t) * R * w * 1.35).toFixed(1) + ',' + (c[1] + Math.sin(t) * R * w).toFixed(1));
        }
        el('path', { d: 'M' + pts.join('L') + 'Z', fill: 'none', stroke: '#C9BFA9', 'stroke-width': r % 4 === 0 ? 1.1 : 0.6, opacity: ci === 2 ? 0.45 : 0.75 }, svg);
      }
    });
  }

  /* ---------- 數字跳動 ---------- */
  function countUp(node, target, fmt, dur) {
    var t0 = performance.now(); dur = dur || 1100;
    function step(t) {
      var k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      node.textContent = fmt(target * e);
      if (k < 1) requestAnimationFrame(step); else node.textContent = fmt(target);
    }
    requestAnimationFrame(step);
  }

  /* ---------- 麵包屑步道 ---------- */
  function renderTrail(sc) {
    var nav = $('trail'); nav.innerHTML = '';
    var tags = ['全部', '學校', '老師', '班級', '練習'];
    sc.crumbs.forEach(function (c, i) {
      if (i) { var s = document.createElement('span'); s.className = 'seg'; nav.appendChild(s); }
      var b = document.createElement('button');
      var cur = i === sc.crumbs.length - 1;
      b.className = 'wp' + (cur ? ' cur' : '');
      b.innerHTML = '<span class="dot"></span><span><small>' + tags[i] + '</small><br>' + esc(c.label) + '</span>';
      if (!cur) b.addEventListener('click', function () { go(c.path); });
      else b.setAttribute('aria-current', 'page');
      nav.appendChild(b);
    });
  }

  /* ---------- Hero ---------- */
  function renderHero(sc) {
    var a = sc.agg, lv = sc.level;
    $('kicker').textContent = LEVEL_ZH[lv].toUpperCase() + (lv === 'all' ? '・' + D.schools.length + ' 所學校' : '');
    var title = lv === 'all' ? '全平台 CEFR 升級之旅' : sc.node.name || sc.node.title;
    if (lv === 'practice') title = sc.practice.title;
    $('title').textContent = title;
    var sub = '';
    if (lv === 'all') sub = (D.meta.term ? D.meta.term + '・' : '') + a.uniqueStudents + ' 位學生・' + a.n.toLocaleString() + ' 筆練習紀錄';
    if (lv === 'school') sub = [sc.school.city, sc.school.type].filter(Boolean).concat('').join('・') + sc.school.teachers.length + ' 位老師・' + a.uniqueStudents + ' 位學生';
    if (lv === 'teacher') sub = sc.school.name + '・' + sc.teacher.classes.length + ' 個班級・' + a.uniqueStudents + ' 位學生';
    if (lv === 'class') sub = sc.school.name + '・' + sc.teacher.name + '・' + sc.cls.students.length + ' 位學生・' + sc.cls.practices.length + ' 份練習';
    if (lv === 'practice') { var p = sc.practice; sub = [sc.cls.name, (p.skill === 'writing' ? '寫作' : '口說'), p.genre, p.startDate ? p.startDate.replace(/-/g, '/') + ' – ' + (p.endDate || '').replace(/-/g, '/') : '', p.activityCount + ' 個活動'].filter(Boolean).join('・'); }
    $('heroSub').textContent = sub;
    countUp($('upPct'), Math.round(a.upRate * 100), function (v) { return Math.round(v); });
    $('upFoot').innerHTML = a.nComp
      ? '<b>' + a.up + '</b> / ' + a.nComp + ' 位完成者（n = ' + a.nComp + '）・其中跨兩級以上 <b>' + a.up2 + '</b> 人'
      : '尚無完成前後測的紀錄';
    renderRidge(a);
  }

  function renderRidge(a) {
    var svg = $('ridge'); clear(svg);
    var W = 720, H = 360;
    var pre = a.pre == null ? 0 : a.pre, post = a.post == null ? 0 : a.post;
    var lo = Math.max(0, Math.floor(Math.min(pre, post) * 2) / 2 - 0.5), hi = Math.min(5, Math.ceil(Math.max(pre, post) * 2) / 2 + 0.5);
    if (hi - lo < 1.5) hi = Math.min(5, lo + 1.5);
    var y = function (s) { return 296 - (s - lo) / (hi - lo) * 220; };
    var defs = el('defs', {}, svg);
    var g1 = el('linearGradient', { id: 'rFront', x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
    el('stop', { offset: 0, 'stop-color': '#2B4A7E' }, g1); el('stop', { offset: 1, 'stop-color': '#14284B' }, g1);
    var g2 = el('linearGradient', { id: 'trailG', x1: 0, y1: 0, x2: 1, y2: 0 }, defs);
    el('stop', { offset: 0, 'stop-color': '#FFB547' }, g2); el('stop', { offset: 1, 'stop-color': '#FF6A3D' }, g2);
    var sunG = el('radialGradient', { id: 'sunG' }, defs);
    el('stop', { offset: 0, 'stop-color': '#FFD9A0', 'stop-opacity': .95 }, sunG); el('stop', { offset: 1, 'stop-color': '#FFD9A0', 'stop-opacity': 0 }, sunG);
    el('circle', { cx: 600, cy: y(post) - 20, r: 120, fill: 'url(#sunG)' }, svg);

    // 刻度（分數＝海拔）
    for (var s = lo; s <= hi + 1e-9; s += 0.5) {
      el('line', { x1: 56, x2: W - 24, y1: y(s), y2: y(s), stroke: '#14284B', 'stroke-opacity': .08, 'stroke-dasharray': '2 6' }, svg);
      el('text', { x: 46, y: y(s) + 4, 'text-anchor': 'end', 'font-size': 12, fill: '#6F7F9C', 'font-family': 'Fraunces' }, svg, s.toFixed(1));
    }
    el('text', { x: 16, y: 26, 'font-size': 11, fill: '#6F7F9C', 'letter-spacing': '.1em' }, svg, '分數海拔');

    // 遠山（裝飾）
    el('path', { d: 'M0 ' + (H - 70) + ' L90 200 L170 250 L260 150 L350 230 L430 175 L520 240 L620 160 L720 215 L720 360 L0 360Z', fill: '#B7CFE4', opacity: .55 }, svg);
    el('path', { d: 'M0 300 L120 245 L210 280 L320 225 L420 270 L540 230 L640 268 L720 250 L720 360 L0 360Z', fill: '#90AFCF', opacity: .5 }, svg);

    // 主山：由前測(基地營) 攀到後測(山頂)
    var bx = 150, by = y(pre), tx = 560, ty = y(post);
    var front = 'M0 360 L0 ' + (by + 26) + ' C60 ' + (by + 14) + ' 100 ' + by + ' ' + bx + ' ' + by +
      ' C250 ' + by + ' 330 ' + (by - (by - ty) * 0.45) + ' 420 ' + (ty + (by - ty) * 0.35) +
      ' C480 ' + (ty + 16) + ' 520 ' + ty + ' ' + tx + ' ' + ty + ' L' + (tx + 70) + ' ' + (ty + 70) + ' L720 ' + (ty + 120) + ' L720 360Z';
    el('path', { d: front, fill: 'url(#rFront)' }, svg);
    // 雪線
    el('path', { d: 'M' + (tx - 34) + ' ' + (ty + 18) + ' L' + tx + ' ' + ty + ' L' + (tx + 26) + ' ' + (ty + 26) + ' L' + (tx + 8) + ' ' + (ty + 20) + ' L' + (tx - 8) + ' ' + (ty + 30) + 'Z', fill: '#fff', opacity: .92 }, svg);

    // 步道
    var trail = 'M' + bx + ' ' + (by - 4) + ' C250 ' + (by - 4) + ' 330 ' + (by - (by - ty) * 0.45 - 4) + ' 420 ' + (ty + (by - ty) * 0.35 - 4) + ' C480 ' + (ty + 12) + ' 520 ' + (ty - 4) + ' ' + tx + ' ' + (ty - 4);
    var tp = el('path', { d: trail, fill: 'none', stroke: 'url(#trailG)', 'stroke-width': 4, 'stroke-linecap': 'round', 'stroke-dasharray': '1 9' }, svg);
    var tp2 = el('path', { d: trail, fill: 'none', stroke: 'url(#trailG)', 'stroke-width': 3.5, 'stroke-linecap': 'round' }, svg);
    var len = tp2.getTotalLength ? tp2.getTotalLength() : 600;
    tp2.style.strokeDasharray = len; tp2.style.strokeDashoffset = len;
    tp2.style.transition = 'stroke-dashoffset 1.6s cubic-bezier(.4,.1,.2,1)';
    requestAnimationFrame(function () { requestAnimationFrame(function () { tp2.style.strokeDashoffset = 0; }); });
    tp.setAttribute('opacity', .5);

    // 水平參考線 + 爬升量
    el('line', { x1: bx, x2: 660, y1: by, y2: by, stroke: '#14284B', 'stroke-opacity': .35, 'stroke-dasharray': '4 4' }, svg);
    el('line', { x1: tx, x2: 660, y1: ty, y2: ty, stroke: '#FF6A3D', 'stroke-opacity': .7, 'stroke-dasharray': '4 4' }, svg);
    el('line', { x1: 660, x2: 660, y1: by, y2: ty + 6, stroke: '#FF6A3D', 'stroke-width': 2 }, svg);
    el('path', { d: 'M654 ' + (ty + 10) + ' L660 ' + ty + ' L666 ' + (ty + 10) + 'Z', fill: '#FF6A3D' }, svg);
    var gy = (by + ty) / 2;
    el('rect', { x: 600, y: gy - 30, width: 112, height: 58, rx: 12, fill: '#fff', stroke: '#FFD2BF' }, svg);
    el('text', { x: 656, y: gy - 4, 'text-anchor': 'middle', 'font-family': 'Fraunces', 'font-weight': 800, 'font-size': 24, fill: '#FF6A3D' }, svg, sg(a.delta) + ' 分');
    el('text', { x: 656, y: gy + 17, 'text-anchor': 'middle', 'font-size': 12.5, fill: '#41557A' }, svg, '成長 ' + sgp(a.pct));

    // 旗子
    function flag(x, yy, label, val, color, up) {
      var g = el('g', { class: 'flag' }, svg);
      el('line', { x1: x, x2: x, y1: yy, y2: yy - 52, stroke: '#14284B', 'stroke-width': 2 }, g);
      el('path', { d: 'M' + x + ' ' + (yy - 52) + ' l26 8 l-26 8Z', fill: color }, g);
      el('circle', { cx: x, cy: yy, r: 5.5, fill: '#fff', stroke: color, 'stroke-width': 3 }, g);
      var lx = up ? x - 14 : x + 14, anchor = up ? 'end' : 'start';
      el('text', { x: lx, y: yy - 46, 'text-anchor': anchor, 'font-size': 12.5, fill: '#41557A', 'letter-spacing': '.08em' }, g, label);
      el('text', { x: lx, y: yy - 12, 'text-anchor': anchor, 'font-family': 'Fraunces', 'font-weight': 800, 'font-size': 40, fill: '#14284B' }, g, f1(val));
    }
    flag(bx, by, '前測・出發', a.pre, '#8FA3BF', false);
    flag(tx, ty, '後測・登頂', a.post, '#FF6A3D', true);
    el('text', { x: 24, y: H - 14, 'font-size': 11.5, fill: '#E5ECF7' }, svg, '前後測平均（0–5 分，四項向度平均）・n = ' + a.nComp);
  }

  /* ---------- KPI ---------- */
  function renderKpis(sc) {
    var a = sc.agg, k = $('kpis');
    var w = function (v) { return a.n ? (v / a.n * 100) + '%' : 0; };
    k.innerHTML =
      '<div class="kpi anim"><h4>前測 → 後測平均</h4><div class="big num">' + f1(a.pre) + '<small>→</small>' + '<span class="up">' + f1(a.post) + '</span></div><div class="sub">四項向度平均・0–5 分・n = ' + a.nComp + '</div></div>' +
      '<div class="kpi anim" style="animation-delay:.06s"><h4>進步幅度</h4><div class="big num up">' + sg(a.delta) + '<small>分</small></div><div class="sub">相對前測成長 <b class="up">' + sgp(a.pct) + '</b></div></div>' +
      '<div class="kpi anim" style="animation-delay:.12s"><h4>完成率</h4><div class="big num">' + pc(a.completionRate) + '<small>' + a.completed + ' / ' + a.n + ' 人次</small></div>' +
      '<div class="stack"><i style="width:' + w(a.completed) + ';background:var(--pine)"></i><i style="width:' + w(a.inProgress) + ';background:var(--sun2)"></i><i style="width:' + w(a.notStarted) + ';background:#CBD2DE"></i></div>' +
      '<div class="chips"><span style="--c:var(--pine)">已完成 ' + a.completed + '</span><span style="--c:var(--sun2)">進行中 ' + a.inProgress + '</span><span style="--c:#CBD2DE">未開始 ' + a.notStarted + '</span></div></div>' +
      '<div class="kpi anim" style="animation-delay:.18s"><h4>參與規模</h4><div class="big num">' + a.uniqueStudents + '<small>位學生</small></div><div class="sub">' + a.n + ' 筆練習紀錄' + (a.minutes != null ? '・完成者平均投入 ' + Math.round(a.minutes) + ' 分鐘' : '') + '</div></div>';
  }

  /* ---------- AI 洞察 ---------- */
  function insightText(sc) {
    var a = sc.agg, lv = sc.level;
    var who = { all: '全平台', school: '本校', teacher: sc.teacher ? sc.teacher.name.replace(' 老師', '') + '老師的班級' : '', class: '本班', practice: '本次練習' }[lv];
    if (!a.nComp) return '<p>' + who + '目前共有 <b>' + a.n + '</b> 筆紀錄，但尚無學生完成前後測，完成後將自動產生成果分析。</p>';
    var s = who + '共 <b>' + a.uniqueStudents + '</b> 位學生、<b>' + a.n + '</b> 筆練習紀錄，完成率 <em>' + pc(a.completionRate) + '</em>。' +
      '完成者的平均分數從 <b>' + f1(a.pre) + '</b> 攀升到 <em>' + f1(a.post) + '</em>（' + sg(a.delta) + ' 分，' + sgp(a.pct) + '），' +
      '<em>' + pc(a.upRate) + '</em> 的學生 CEFR 至少升了一級' + (a.topFlow ? '，最主要的路線是 <b>' + a.topFlow.from + ' → ' + a.topFlow.to + '</b>（' + a.topFlow.n + ' 人）' : '') + '。';
    s += '四項向度中「<b>' + CRIT_ZH[a.bestCrit.key] + '</b>」進步最多（' + sg(a.bestCrit.delta) + '）';
    if (a.weakCrit.key !== a.bestCrit.key) s += '，「<b>' + CRIT_ZH[a.weakCrit.key] + '</b>」後測平均 ' + f1(a.weakCrit.post) + ' 為四項最低';
    s += '。';
    if (a.scaffold.length >= 2) {
      var f = a.scaffold[0], l = a.scaffold[a.scaffold.length - 1];
      if (l.avg < f.avg) s += '每個活動需要的 AI 鷹架從 <b>' + f.avg.toFixed(1) + '</b> 個降到 <b>' + l.avg.toFixed(1) + '</b> 個，學生越來越能獨立完成。';
      else s += '鷹架使用量目前尚未明顯下降（' + f.avg.toFixed(1) + ' → ' + l.avg.toFixed(1) + ' 個），可持續觀察。';
    }
    var kids = sc.children.filter(function (c) { return c.agg.nComp >= 3; });
    if (kids.length >= 2) {
      var best = kids.slice().sort(function (x, y) { return y.agg.delta - x.agg.delta; })[0];
      s += '在各' + CHILD_ZH[lv] + '中，<b>' + esc(best.name) + '</b> 進步幅度最大（' + sg(best.agg.delta) + ' 分）。';
    }
    if (lv === 'practice' || lv === 'class') {
      var rows = A.studentRows(sc).filter(function (r) { return r.gain != null; }).sort(function (x, y) { return y.gain - x.gain; });
      if (rows.length) s += '個人進步最多的是 <b>' + esc(rows[0].name) + '</b>（' + f1(rows[0].pre) + ' → ' + f1(rows[0].post) + '）。';
    }
    var rec = '建議：下一階段可針對「' + CRIT_ZH[a.weakCrit.key] + '」設計聚焦練習';
    if (a.notStarted + a.inProgress > 0) rec += '，並提醒 ' + (a.notStarted ? a.notStarted + ' 筆未開始' : '') + (a.notStarted && a.inProgress ? '、' : '') + (a.inProgress ? a.inProgress + ' 筆進行中' : '') + '的練習完成後測';
    rec += '。';
    return '<p>' + s + '<span class="rec">' + rec + '</span></p>';
  }
  function renderInsight(sc) {
    $('insight').innerHTML = '<div class="ai-badge"><svg viewBox="0 0 42 42"><circle cx="21" cy="21" r="20" fill="none" stroke="#FFB547" stroke-opacity=".5"/><path d="M21 8 L24 18 L34 21 L24 24 L21 34 L18 24 L8 21 L18 18Z" fill="#FFB547"/></svg>AI 洞察</div>' + insightText(sc);
  }

  /* ---------- Sankey ---------- */
  function renderSankey(sc) {
    var a = sc.agg, svg = $('sankey'), tip = $('tip'); clear(svg);
    var W = 880, H = 440, padY = 34, nodeW = 18, xL = 120, xR = W - 120 - nodeW, gap = 14;
    if (!a.nComp) { el('text', { x: W / 2, y: H / 2, 'text-anchor': 'middle', fill: '#7C8AA5' }, svg, '尚無已完成前後測的紀錄'); $('bandTable').innerHTML = ''; $('routes').innerHTML = ''; return; }
    var order = BANDS.slice().reverse(); // C2 在最上方
    var L = order.filter(function (b) { return a.cefrPre[b] > 0; }), R = order.filter(function (b) { return a.cefrPost[b] > 0; });
    var k = Math.min((H - padY * 2 - gap * (L.length - 1)) / a.nComp, (H - padY * 2 - gap * (R.length - 1)) / a.nComp);
    function layout(list, counts) {
      var tot = list.reduce(function (s, b) { return s + counts[b] * k; }, 0) + gap * (list.length - 1);
      var y = (H - tot) / 2, pos = {};
      list.forEach(function (b) { pos[b] = { y: y, h: counts[b] * k }; y += counts[b] * k + gap; });
      return pos;
    }
    var PL = layout(L, a.cefrPre), PR = layout(R, a.cefrPost);
    var defs = el('defs', {}, svg);
    var gu = el('linearGradient', { id: 'gUp', gradientUnits: 'userSpaceOnUse', x1: xL, x2: xR, y1: 0, y2: 0 }, defs);
    el('stop', { offset: 0, 'stop-color': '#FFB547' }, gu); el('stop', { offset: 1, 'stop-color': '#FF5A3D' }, gu);
    var clip = el('clipPath', { id: 'skClip' }, defs);
    var cr = el('rect', { x: 0, y: 0, width: 0, height: H }, clip);

    // 欄標題
    el('text', { x: xL + nodeW / 2, y: 14, 'text-anchor': 'middle', 'font-size': 12, fill: '#7C8AA5', 'letter-spacing': '.15em' }, svg, '前測・出發');
    el('text', { x: xR + nodeW / 2, y: 14, 'text-anchor': 'middle', 'font-size': 12, fill: '#FF6A3D', 'letter-spacing': '.15em', 'font-weight': 700 }, svg, '後測・抵達');

    var links = [];
    BANDS.forEach(function (fb, i) { BANDS.forEach(function (tb, j) { var v = a.flows[i][j]; if (v) links.push({ from: fb, to: tb, i: i, j: j, v: v }); }); });
    var outOff = {}, inOff = {};
    L.forEach(function (b) { outOff[b] = PL[b].y; }); R.forEach(function (b) { inOff[b] = PR[b].y; });
    // 出發端依目標高度排序、抵達端依來源高度排序 → 線條不交錯
    links.slice().sort(function (x, y) { return x.i - y.i || y.j - x.j; }).forEach(function (l) { l.y0 = outOff[l.from]; outOff[l.from] += l.v * k; });
    links.slice().sort(function (x, y) { return x.j - y.j || y.i - x.i; }).forEach(function (l) { l.y1 = inOff[l.to]; inOff[l.to] += l.v * k; });

    var lg = el('g', { 'clip-path': 'url(#skClip)' }, svg);
    var x0 = xL + nodeW, x1 = xR, xm = (x0 + x1) / 2;
    // 持平/下降先畫，升級畫在最上層
    links.sort(function (x, y) { return (x.j > x.i) - (y.j > y.i); });
    links.forEach(function (l) {
      var h = l.v * k, kind = l.j > l.i ? 'up' : l.j === l.i ? 'same' : 'down';
      var d = 'M' + x0 + ' ' + l.y0 + ' C' + xm + ' ' + l.y0 + ' ' + xm + ' ' + l.y1 + ' ' + x1 + ' ' + l.y1 +
        ' L' + x1 + ' ' + (l.y1 + h) + ' C' + xm + ' ' + (l.y1 + h) + ' ' + xm + ' ' + (l.y0 + h) + ' ' + x0 + ' ' + (l.y0 + h) + 'Z';
      var p = el('path', { d: d, class: 'link ' + kind, fill: kind === 'up' ? 'url(#gUp)' : kind === 'same' ? '#C3CAD6' : '#E77C8D', 'fill-opacity': kind === 'up' ? (0.55 + Math.min(.3, (l.j - l.i - 1) * .15)) : kind === 'same' ? .55 : .45 }, lg);
      p.dataset.from = l.from; p.dataset.to = l.to;
      p.addEventListener('mousemove', function (ev) {
        svg.classList.add('hovering'); p.classList.add('hl');
        var box = svg.parentNode.getBoundingClientRect();
        tip.style.left = (ev.clientX - box.left) + 'px'; tip.style.top = (ev.clientY - box.top) + 'px';
        tip.innerHTML = '<b>' + l.from + ' → ' + l.to + '</b>　' + l.v + ' 人（' + pc(l.v / a.nComp) + '）' + (kind === 'up' ? '　升 ' + (l.j - l.i) + ' 級' : kind === 'same' ? '　持平' : '　下降');
        tip.classList.add('on');
      });
      p.addEventListener('mouseleave', function () { svg.classList.remove('hovering'); p.classList.remove('hl'); tip.classList.remove('on'); });
    });

    function nodes(list, P, x, counts, side) {
      // 標籤防重疊：至少間隔 32px
      var lab = {}, prev = -1e9;
      list.forEach(function (b) { var c = Math.max(P[b].y + P[b].h / 2, prev + 32); lab[b] = c; prev = c; });
      var next = H - 14;
      list.slice().reverse().forEach(function (b) { lab[b] = Math.min(lab[b], next); next = lab[b] - 32; });
      list.forEach(function (b) {
        var bi = BANDS.indexOf(b), shade = ['#B8C4D6', '#8FA3BF', '#5F7CA3', '#3B5B8A', '#23406E', '#142A4E'][bi];
        var r = el('rect', { x: x, y: P[b].y, width: nodeW, height: Math.max(2, P[b].h), rx: 4, fill: side === 'R' && bi >= 2 ? shade : shade, style: 'cursor:pointer' }, svg);
        r.addEventListener('mouseenter', function () {
          svg.classList.add('hovering');
          svg.querySelectorAll('.link').forEach(function (n) { if ((side === 'L' ? n.dataset.from : n.dataset.to) === b) n.classList.add('hl'); });
        });
        r.addEventListener('mouseleave', function () { svg.classList.remove('hovering'); svg.querySelectorAll('.link.hl').forEach(function (n) { n.classList.remove('hl'); }); });
        var ny = P[b].y + P[b].h / 2, cy = lab[b], tx = side === 'L' ? x - 14 : x + nodeW + 14, an = side === 'L' ? 'end' : 'start';
        if (Math.abs(cy - ny) > 3) el('path', { d: 'M' + (side === 'L' ? x : x + nodeW) + ' ' + ny + ' L' + (side === 'L' ? x - 6 : x + nodeW + 6) + ' ' + (cy - 5) + ' L' + (side === 'L' ? x - 10 : x + nodeW + 10) + ' ' + (cy - 5), fill: 'none', stroke: '#9AA6BB', 'stroke-width': 1 }, svg);
        el('text', { x: tx, y: cy + 2, 'text-anchor': an, 'font-family': 'Fraunces', 'font-weight': 800, 'font-size': 20, fill: '#14284B' }, svg, b);
        el('text', { x: tx + (side === 'L' ? -36 : 36), y: cy + 2, 'text-anchor': an, 'font-size': 12.5, fill: '#41557A' }, svg, counts[b] + ' 人');
        el('text', { x: tx, y: cy + 17, 'text-anchor': an, 'font-size': 11, fill: '#7C8AA5' }, svg, pc(counts[b] / a.nComp));
      });
    }
    nodes(L, PL, xL, a.cefrPre, 'L'); nodes(R, PR, xR, a.cefrPost, 'R');
    // 揭幕動畫
    var t0 = performance.now();
    (function anim(t) { var q = Math.max(0, Math.min(1, (t - t0) / 1200)), e = 1 - Math.pow(1 - q, 3); cr.setAttribute('width', W * e); if (q < 1) requestAnimationFrame(anim); })(t0);

    // 側欄：各級人數
    var mx = Math.max.apply(null, BANDS.map(function (b) { return Math.max(a.cefrPre[b], a.cefrPost[b]); })) || 1;
    var h = '<div class="bt"><span class="h">級別</span><span class="h">前測</span><span class="h">後測</span>';
    order.forEach(function (b) {
      h += '<span class="b">' + b + '</span>' +
        '<span class="bar2"><i style="width:' + (a.cefrPre[b] / mx * 70) + 'px;background:#A9B7CC"></i>' + a.cefrPre[b] + '</span>' +
        '<span class="bar2"><i style="width:' + (a.cefrPost[b] / mx * 70) + 'px;background:linear-gradient(90deg,#FFB547,#FF6A3D)"></i>' + a.cefrPost[b] + '</span>';
    });
    $('bandTable').innerHTML = h + '</div>';
    var ups = links.filter(function (l) { return l.j > l.i; }).sort(function (x, y) { return y.v - x.v; }).slice(0, 4);
    $('routes').innerHTML = ups.length ? ups.map(function (l) { return '<li><b>' + l.from + ' → ' + l.to + '</b><span>' + l.v + ' 人・' + pc(l.v / a.nComp) + '</span></li>'; }).join('') +
      '<li style="background:#F1F3F7"><b style="font-family:var(--sans);font-size:12.5px">持平 / 下降</b><span>' + a.same + ' / ' + a.down + ' 人</span></li>' : '<li>尚無升級路線</li>';
  }

  /* ---------- 四項向度（啞鈴圖） ---------- */
  function renderCrit(sc) {
    var a = sc.agg, svg = $('crit'); clear(svg);
    var W = 560, x0 = 120, x1 = 470, top = 40, rowH = 58;
    if (!a.nComp) { el('text', { x: W / 2, y: 150, 'text-anchor': 'middle', fill: '#7C8AA5' }, svg, '尚無資料'); $('critNote').textContent = ''; return; }
    var vals = []; a.crit.forEach(function (c) { vals.push(c.pre, c.post); });
    var lo = Math.max(0, Math.floor((Math.min.apply(null, vals) - 0.2) * 2) / 2), hi = Math.min(5, Math.ceil((Math.max.apply(null, vals) + 0.2) * 2) / 2);
    var X = function (v) { return x0 + (v - lo) / (hi - lo) * (x1 - x0); };
    for (var t = lo; t <= hi + 1e-9; t += 0.5) {
      el('line', { x1: X(t), x2: X(t), y1: top - 14, y2: top + rowH * 4 - 18, stroke: '#14284B', 'stroke-opacity': .07 }, svg);
      el('text', { x: X(t), y: top + rowH * 4, 'text-anchor': 'middle', 'font-size': 11, fill: '#7C8AA5', 'font-family': 'Fraunces' }, svg, t.toFixed(1));
    }
    el('text', { x: x0, y: 16, 'font-size': 11.5, fill: '#7C8AA5' }, svg, '○ 前測　● 後測（0–5 分，n = ' + a.nComp + '）');
    a.crit.forEach(function (c, i) {
      var y = top + i * rowH + 12, best = c.key === a.bestCrit.key, weak = c.key === a.weakCrit.key;
      el('text', { x: 0, y: y + 5, 'font-size': 14, 'font-weight': 700, fill: '#14284B' }, svg, CRIT_ZH[c.key]);
      if (best) tag(0, y + 14, '進步最多', '#FF6A3D');
      else if (weak) tag(0, y + 14, '最需加強', '#41557A');
      var ln = el('line', { x1: X(c.pre), x2: X(c.pre), y1: y, y2: y, stroke: best ? '#FF6A3D' : '#FFB547', 'stroke-width': 6, 'stroke-linecap': 'round' }, svg);
      el('circle', { cx: X(c.pre), cy: y, r: 7, fill: '#fff', stroke: '#8FA3BF', 'stroke-width': 2.5 }, svg);
      var dot = el('circle', { cx: X(c.pre), cy: y, r: 8, fill: best ? '#FF6A3D' : '#14284B' }, svg);
      el('text', { x: X(c.pre) - 12, y: y + 4, 'text-anchor': 'end', 'font-size': 12, fill: '#7C8AA5', 'font-family': 'Fraunces' }, svg, f1(c.pre));
      var pv = el('text', { x: X(c.post) + 13, y: y + 4, 'font-size': 12.5, 'font-weight': 700, fill: '#14284B', 'font-family': 'Fraunces', opacity: 0 }, svg, f1(c.post));
      el('text', { x: W, y: y + 5, 'text-anchor': 'end', 'font-size': 15, 'font-weight': 800, fill: best ? '#FF6A3D' : '#41557A', 'font-family': 'Fraunces' }, svg, sg(c.delta));
      setTimeout(function () {
        ln.style.transition = dot.style.transition = 'all .9s cubic-bezier(.3,.8,.2,1)';
        ln.setAttribute('x2', X(c.post)); dot.setAttribute('cx', X(c.post)); pv.style.transition = 'opacity .4s .7s'; pv.setAttribute('opacity', 1);
      }, 120 + i * 90);
    });
    function tag(x, y, txt, col) {
      el('rect', { x: x, y: y, width: 58, height: 18, rx: 9, fill: col }, svg);
      el('text', { x: x + 29, y: y + 13, 'text-anchor': 'middle', 'font-size': 11, fill: '#fff', 'font-weight': 700 }, svg, txt);
    }
    $('critNote').textContent = '進步最多：' + CRIT_ZH[a.bestCrit.key] + '（' + sg(a.bestCrit.delta) + '）・最需加強：' + CRIT_ZH[a.weakCrit.key] + '（後測 ' + f1(a.weakCrit.post) + '）';
  }

  /* ---------- 鷹架下坡 ---------- */
  function renderScaf(sc) {
    var a = sc.agg, svg = $('scaf'); clear(svg);
    var W = 560, H = 300, x0 = 46, x1 = W - 20, y0 = 30, y1 = H - 46, S = a.scaffold;
    if (S.length < 2) { el('text', { x: W / 2, y: 150, 'text-anchor': 'middle', fill: '#7C8AA5' }, svg, '活動數不足，暫無趨勢'); $('scafNote').textContent = '每個練習活動平均需要的鷹架數（0–4）'; return; }
    var mn = Math.min.apply(null, S.map(function (s) { return s.avg; }));
    var lo = Math.max(0, Math.floor((mn - 0.4) * 2) / 2), hi = 4;
    var X = function (i) { return x0 + i / (S.length - 1) * (x1 - x0); }, Y = function (v) { return y1 - (v - lo) / (hi - lo) * (y1 - y0); };
    var defs = el('defs', {}, svg), g = el('linearGradient', { id: 'scG', x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
    el('stop', { offset: 0, 'stop-color': '#1F8A70', 'stop-opacity': .35 }, g); el('stop', { offset: 1, 'stop-color': '#1F8A70', 'stop-opacity': 0 }, g);
    for (var t = lo; t <= hi + 1e-9; t += 0.5) {
      el('line', { x1: x0, x2: x1, y1: Y(t), y2: Y(t), stroke: '#14284B', 'stroke-opacity': .07 }, svg);
      el('text', { x: x0 - 8, y: Y(t) + 4, 'text-anchor': 'end', 'font-size': 11, fill: '#7C8AA5', 'font-family': 'Fraunces' }, svg, t.toFixed(1));
    }
    el('text', { x: x0 - 8, y: 14, 'font-size': 11, fill: '#7C8AA5' }, svg, '平均鷹架數（個）');
    var pts = S.map(function (s, i) { return [X(i), Y(s.avg)]; });
    var line = 'M' + pts.map(function (p) { return p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join(' L');
    el('path', { d: line + ' L' + X(S.length - 1) + ' ' + y1 + ' L' + x0 + ' ' + y1 + 'Z', fill: 'url(#scG)' }, svg);
    var lp = el('path', { d: line, fill: 'none', stroke: '#1F8A70', 'stroke-width': 3, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, svg);
    var len = lp.getTotalLength ? lp.getTotalLength() : 500;
    lp.style.strokeDasharray = len; lp.style.strokeDashoffset = len; lp.style.transition = 'stroke-dashoffset 1.2s ease';
    requestAnimationFrame(function () { requestAnimationFrame(function () { lp.style.strokeDashoffset = 0; }); });
    S.forEach(function (s, i) {
      var c = el('circle', { cx: X(i), cy: Y(s.avg), r: 5, fill: '#fff', stroke: '#1F8A70', 'stroke-width': 2.5 }, svg);
      el('title', {}, c, '第 ' + s.i + ' 個活動：平均 ' + s.avg.toFixed(2) + ' 個鷹架（n = ' + s.n + '）');
      el('text', { x: X(i), y: Y(s.avg) - 12, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 700, fill: '#14284B', 'font-family': 'Fraunces' }, svg, s.avg.toFixed(1));
      el('text', { x: X(i), y: y1 + 20, 'text-anchor': 'middle', 'font-size': 11.5, fill: '#41557A' }, svg, '活動 ' + s.i);
      el('text', { x: X(i), y: y1 + 34, 'text-anchor': 'middle', 'font-size': 10, fill: '#9AA6BB' }, svg, 'n=' + s.n);
    });
    var f = S[0].avg, l = S[S.length - 1].avg, ch = (l - f) / f;
    $('scafNote').innerHTML = '前測後第 1 → 第 ' + S[S.length - 1].i + ' 個活動，平均鷹架從 <b>' + f.toFixed(1) + '</b> 降到 <b style="color:var(--pine)">' + l.toFixed(1) + '</b> 個（' + sgp(ch) + '）——越來越不需要提示';
  }

  /* ---------- 下一層 ---------- */
  function renderChildren(sc) {
    var panel = $('childPanel'), box = $('children');
    if (!sc.children.length) { panel.style.display = 'none'; return; }
    panel.style.display = '';
    $('childTitle').textContent = '選擇下一段路線：' + CHILD_ZH[sc.level];
    $('childNote').textContent = '點擊卡片繼續下鑽；分數為前測 → 後測平均（已完成紀錄），橘色條為 CEFR 升一級以上比例。';
    var withComp = sc.children.filter(function (c) { return c.agg.nComp >= 3; });
    var bestId = withComp.length > 1 ? withComp.slice().sort(function (x, y) { return y.agg.delta - x.agg.delta; })[0].id : null;
    box.innerHTML = '';
    sc.children.forEach(function (c, i) {
      var a = c.agg, b = document.createElement('button');
      b.className = 'child anim'; b.style.animationDelay = (i * 0.04) + 's';
      b.innerHTML = (c.id === bestId ? '<span class="flag">進步最多</span>' : '') +
        '<div class="nm">' + esc(c.name) + '</div><div class="sb">' + esc(c.sub) + '</div>' +
        '<div class="row"><span class="pp">' + f1(a.pre) + '<span class="arr">→</span>' + f1(a.post) + '</span><span class="dl">' + sg(a.delta) + ' 分</span></div>' +
        '<div class="meter"><i style="width:' + Math.round(a.upRate * 100) + '%"></i></div>' +
        '<div class="ft"><span>升一級以上 <b>' + pc(a.upRate) + '</b></span><span>完成率 ' + pc(a.completionRate) + '（' + a.completed + '/' + a.n + '）</span></div><span class="go">➜</span>';
      b.addEventListener('click', function () { go(c.path); });
      box.appendChild(b);
    });
  }

  /* ---------- 學生名單 ---------- */
  var sortState = { key: 'gain', dir: -1 };
  function renderStudents(sc) {
    var panel = $('studentPanel');
    if (sc.level !== 'class' && sc.level !== 'practice') { panel.style.display = 'none'; return; }
    panel.style.display = '';
    var rows = A.studentRows(sc), isClass = sc.level === 'class';
    $('studentNote').textContent = isClass
      ? '每位學生在本班所有練習的彙整：前後測為已完成練習的平均，CEFR 為首次前測 → 最近一次後測。共 ' + rows.length + ' 人。'
      : '本次練習每位學生的前測 → 後測。共 ' + rows.length + ' 人，已完成 ' + sc.agg.completed + ' 人。';
    var cols = [
      ['name', '學生'], ['status', isClass ? '完成練習' : '狀態'], ['pre', '前測'], ['post', '後測'], ['gain', '進步'], ['cefr', 'CEFR 變化'], ['minutes', '投入時間']
    ];
    var stOrder = { completed: 0, in_progress: 1, not_started: 2 };
    function val(r, k) {
      if (k === 'cefr') return r.cefrPre && r.cefrPost ? BANDS.indexOf(r.cefrPost) - BANDS.indexOf(r.cefrPre) : null;
      if (k === 'status') return isClass ? r.done / (r.total || 1) : -stOrder[r.status];
      return r[k];
    }
    rows.sort(function (x, y) {
      var a = val(x, sortState.key), b = val(y, sortState.key);
      if (a == null && b == null) return 0; if (a == null) return 1; if (b == null) return -1;
      if (typeof a === 'string') return a.localeCompare(b, 'zh-Hant') * sortState.dir;
      return (a - b) * sortState.dir;
    });
    var maxG = Math.max.apply(null, rows.map(function (r) { return r.gain || 0; })) || 1;
    var stZh = { completed: '已完成', in_progress: '進行中', not_started: '未開始' };
    var h = '<thead><tr>' + cols.map(function (c) { return '<th data-k="' + c[0] + '">' + c[1] + (sortState.key === c[0] ? (sortState.dir < 0 ? ' ↓' : ' ↑') : '') + '</th>'; }).join('') + '</tr></thead><tbody>';
    rows.forEach(function (r) {
      var lv = r.cefrPre && r.cefrPost ? BANDS.indexOf(r.cefrPost) - BANDS.indexOf(r.cefrPre) : null;
      var cef = r.cefrPre ? '<span class="cefr' + (lv > 0 ? ' up' : '') + '"><span class="tag">' + r.cefrPre + '</span>' + (r.cefrPost ? '→<span class="tag">' + r.cefrPost + '</span>' + (lv > 0 ? '<span class="lv">▲' + lv + '</span>' : lv < 0 ? '<span class="lv" style="color:#C0566A">▼' + (-lv) + '</span>' : '') : '<span style="color:#9AA6BB;font-family:var(--sans);font-size:12px;font-weight:400">尚無後測</span>') + '</span>' : '—';
      h += '<tr><td>' + esc(r.name) + '</td>' +
        '<td>' + (isClass ? '<span class="st ' + r.status + '">' + r.done + ' / ' + r.total + '</span>' : '<span class="st ' + r.status + '">' + stZh[r.status] + (r.status === 'in_progress' ? ' ' + r.done + '/' + r.total : '') + '</span>') + '</td>' +
        '<td class="n">' + f1(r.pre) + '</td><td class="n"><b>' + f1(r.post) + '</b></td>' +
        '<td class="n">' + (r.gain != null ? '<span class="gbar" style="width:' + Math.max(2, Math.max(0, r.gain) / maxG * 60) + 'px"></span>' + sg(r.gain) : '—') + '</td>' +
        '<td>' + cef + '</td><td class="n">' + (r.minutes ? r.minutes + ' 分' : '—') + '</td></tr>';
    });
    var t = $('students'); t.innerHTML = h + '</tbody>';
    t.querySelectorAll('th').forEach(function (th) {
      th.addEventListener('click', function () {
        var k = th.dataset.k; sortState = { key: k, dir: sortState.key === k ? -sortState.dir : (k === 'name' ? 1 : -1) }; renderStudents(sc);
      });
    });
  }

  /* ---------- 主流程 ---------- */
  function render() {
    var sc = A.scope(D, parseHash());
    document.title = 'AIEnglishWise・' + sc.crumbs[sc.crumbs.length - 1].label + '｜CEFR 升級之旅';
    renderTrail(sc); renderHero(sc); renderKpis(sc); renderInsight(sc); renderSankey(sc);
    renderCrit(sc); renderScaf(sc); renderChildren(sc); renderStudents(sc); renderReport(sc);
  }

  /* 練習層：產生這份練習的全班活動報告（PDF），由外層頁面開啟。 */
  function renderReport(sc) {
    var bar = $('reportBar');
    if (sc.level !== 'practice' || window.parent === window) { bar.hidden = true; return; }
    bar.hidden = false;
    $('reportBtn').onclick = function () { window.parent.postMessage({ type: 'aew-report', classId: sc.cls.key || sc.cls.id, examId: sc.practice.key || sc.practice.id }, location.origin); };
  }

  $('term').textContent = D.meta.term;
  $('footNote').textContent = D.meta.note || '';
  if (!D.meta.note) $('demoPill').hidden = true;
  topo();
  window.addEventListener('hashchange', function () { render(); window.scrollTo({ top: 0, behavior: 'smooth' }); });
  render();
})();
