/* AIEnglishWise 學習成果：畫面。資料彙整在 agg.js，外框高度與螢幕寬度在 loader.js。 */
(function () {
  'use strict';
  var D = window.AEW_DATA, A = window.AEWAgg;
  var HOST = window.AEW_HOST || { post: function () {}, height: function () {} };
  var BANDS = A.BANDS;
  var scale = D.meta.scoreScale || { min: 0, max: 5 };
  var rangeText = Number(scale.min) + ' 到 ' + Number(scale.max) + ' 分';
  var supportMax = scale.max === 5 ? 4 : D.meta.criteria.length;
  var CRIT_ZH = {}; D.meta.criteria.forEach(function (c) { CRIT_ZH[c.key] = c.zh; });
  var NS = 'http://www.w3.org/2000/svg';
  var CHILD_ZH = { all: '學校', school: '老師', teacher: '班級', class: '練習' };
  var pair = function (a, b) { return a == null && b == null ? '–' : f1(a) + ' → ' + f1(b); };
  var CHILD_UNIT = { all: '所', school: '位', teacher: '個', class: '份' };
  var PAGE = 25;
  var EPS = 0.049; // a change smaller than this reads as 0.0 and is called flat

  var f1 = function (v) { return v == null || isNaN(v) ? '–' : v.toFixed(1); };
  var pc = function (v) { return v == null || isNaN(v) ? '–' : Math.round(v * 100) + '%'; };
  var sg = function (v) { return v == null || isNaN(v) ? '–' : (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(1); };
  var sgp = function (v) { return v == null || isNaN(v) ? '–' : (v >= 0 ? '+' : '−') + Math.abs(Math.round(v * 100)) + '%'; };
  var dir = function (v) { return v == null || isNaN(v) ? 'flat' : v > EPS ? 'up' : v < -EPS ? 'down' : 'flat'; };
  var tone = function (v) { return { up: 'oc-up', down: 'oc-down', flat: 'oc-muted' }[dir(v)]; };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var day = function (s) { return String(s || '').replace(/-/g, '/'); };
  var $ = function (id) { return document.getElementById(id); };

  function el(tag, attrs, parent, text) {
    var n = document.createElementNS(NS, tag);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    if (text != null) n.textContent = text;
    if (parent) parent.appendChild(n);
    return n;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }
  /* A chart is drawn at the width it is shown at, so its text keeps its real size on a phone. */
  function size(svg, H) {
    var W = Math.max(260, Math.round(svg.getBoundingClientRect().width || 600));
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    svg.setAttribute('height', H);
    return W;
  }
  function blank(svg, text) {
    size(svg, 64);
    el('text', { x: 0, y: 24, class: 't-empty' }, svg, text);
    svg.setAttribute('aria-label', text);
  }

  /* ---------- 路由 ---------- */
  function parseHash() {
    var p = {}, h = location.hash.replace(/^#\/?/, '');
    h.split('&').forEach(function (kv) { var m = kv.split('='); if (/^[stcp]$/.test(m[0]) && /^\d+$/.test(m[1] || '')) p[m[0]] = +m[1]; });
    return p;
  }
  function hashOf(path) { var o = []; ['s', 't', 'c', 'p'].forEach(function (k) { if (path[k] != null) o.push(k + '=' + path[k]); }); return '#' + o.join('&'); }
  function go(path) { location.hash = hashOf(path); }

  /* ---------- 所在位置、範圍名稱 ---------- */
  function renderHead(sc) {
    // A level with one choice leads straight down, so several steps of the path can mean the same
    // place. Keep the deepest step of each place; with nothing left to go back to, show no trail.
    var nav = $('trail'), here = hashOf(sc.path);
    var steps = sc.crumbs.map(function (c) { return { label: c.label, path: c.path, lands: hashOf(A.settle(D, c.path)) }; });
    var shown = steps.filter(function (s, i) { return i === steps.length - 1 || s.lands !== steps[i + 1].lands; });
    nav.innerHTML = '';
    nav.hidden = shown.length < 2;
    shown.forEach(function (s, i) {
      if (i) { var sep = document.createElement('span'); sep.setAttribute('aria-hidden', 'true'); sep.textContent = '›'; nav.appendChild(sep); }
      var cur = s.lands === here && i === shown.length - 1;
      var n = document.createElement(cur ? 'span' : 'a');
      if (cur) n.setAttribute('aria-current', 'page'); else n.setAttribute('href', hashOf(s.path));
      n.textContent = s.label;
      nav.appendChild(n);
    });

    var a = sc.agg, lv = sc.level, many = D.schools.length > 1, parts = [];
    var title = lv === 'all' ? '全部學校' : lv === 'practice' ? sc.practice.title : (sc.node.name || sc.node.title);
    if (lv === 'all') parts = [D.meta.term, D.schools.length + ' 所學校', a.uniqueStudents + ' 位學生', a.n.toLocaleString() + ' 筆練習紀錄'];
    if (lv === 'school') parts = [sc.school.city, sc.school.type, sc.school.teachers.length + ' 位老師', a.uniqueStudents + ' 位學生'];
    if (lv === 'teacher') parts = [sc.school.name, sc.teacher.classes.length + ' 個班級', a.uniqueStudents + ' 位學生'];
    if (lv === 'class') parts = [sc.school.name, sc.teacher.name, sc.cls.students.length + ' 位學生', sc.cls.practices.length + ' 份練習'];
    if (lv === 'practice') {
      var p = sc.practice, dates = p.startDate ? (p.endDate && p.endDate !== p.startDate ? day(p.startDate) + ' 到 ' + day(p.endDate) : day(p.startDate)) : '';
      parts = [many ? sc.school.name : '', sc.cls.name, p.skill === 'writing' ? '寫作' : '口說', p.genre, dates, p.activityCount + ' 個活動'];
    }
    $('title').textContent = title;
    $('heroSub').textContent = parts.filter(Boolean).join('・');
    $('demoPill').hidden = !D.meta.note;
    document.title = '學習成果：' + title;
  }

  /* ---------- 重點數字 ---------- */
  function stat(label, value, note, zero) {
    return '<div class="oc-stat"' + (zero ? ' data-zero="true"' : '') + '><span class="oc-stat__label">' + label + '</span><span class="oc-stat__value">' + value + '</span><span class="oc-stat__note">' + note + '</span></div>';
  }
  function renderKpis(sc) {
    var a = sc.agg;
    var w = function (v) { return a.n ? (v / a.n * 100) + '%' : 0; };
    $('kpis').innerHTML =
      stat('CEFR 至少升一級', a.nCefr ? pc(a.upRate) : '–',
        a.nCefr ? a.nCefr + ' 筆有前後測等級，' + a.up + ' 筆升級' + (a.up2 ? '，其中 ' + a.up2 + ' 位跨兩級以上' : '') : '尚無可比較的前後測等級', !a.nCefr || !a.up) +
      stat('前測到後測平均', a.nComp ? f1(a.pre) + '<small>→</small>' + f1(a.post) : '–',
        a.nComp ? '<b class="' + tone(a.delta) + '">' + sg(a.delta) + ' 分' + (a.pct != null ? '（' + sgp(a.pct) + '）' : '') + '</b>，各向度平均，' + rangeText : '各向度平均，' + rangeText, !a.nComp) +
      stat('完成率', pc(a.completionRate),
        '<span class="oc-stack" aria-hidden="true"><i style="width:' + w(a.completed) + ';background:var(--aew-success)"></i><i style="width:' + w(a.inProgress) + ';background:var(--aew-deep)"></i><i style="width:' + w(a.notStarted) + ';background:var(--aew-line-strong)"></i></span>' +
        '<span class="oc-key"><span style="--c:var(--aew-success)">已完成 ' + a.completed + '</span><span style="--c:var(--aew-deep)">進行中 ' + a.inProgress + '</span><span style="--c:var(--aew-line-strong)">未開始 ' + a.notStarted + '</span></span>', !a.completed) +
      stat('學生人數', a.uniqueStudents,
        a.n + ' 筆練習紀錄' + (a.minutes != null && Math.round(a.minutes) > 0 ? '，完成者平均投入 ' + Math.round(a.minutes) + ' 分鐘' : ''), !a.uniqueStudents);
  }

  /* ---------- 摘要（依資料方向產生句子） ---------- */
  function insightText(sc) {
    var a = sc.agg, lv = sc.level;
    var who = { all: '全部學校', school: '本校', teacher: sc.teacher ? esc(sc.teacher.name.replace(' 老師', '')) + '老師的班級' : '', class: '本班', practice: '這份練習' }[lv];
    if (!a.nComp) return ['<p class="oc-summary">' + who + '目前有 <b>' + a.n + '</b> 筆紀錄，還沒有學生完成前後測。完成後這裡會整理出成果摘要。</p>'];
    var move = { up: '從 <b>' + f1(a.pre) + '</b> 提高到 <b>' + f1(a.post) + '</b>', down: '從 <b>' + f1(a.pre) + '</b> 降到 <b>' + f1(a.post) + '</b>', flat: '維持在 <b>' + f1(a.post) + '</b>' }[dir(a.delta)];
    var s = who + '共 <b>' + a.uniqueStudents + '</b> 位學生、<b>' + a.n + '</b> 筆練習紀錄，完成率 <b>' + pc(a.completionRate) + '</b>。' +
      '完成者的平均分數' + move + '（' + sg(a.delta) + ' 分' + (a.pct != null ? '，' + sgp(a.pct) : '') + '），' +
      (a.nCefr ? '<b>' + pc(a.upRate) + '</b> 的學生 CEFR 至少升了一級' + (a.topFlow ? '，人數最多的路線是 <b>' + a.topFlow.from + ' → ' + a.topFlow.to + '</b>（' + a.topFlow.n + ' 人）' : '') + '。' : '尚無可比較的 CEFR 等級。');
    if (a.bestCrit) {
      s += a.bestCrit.delta > EPS ? '各向度中「<b>' + CRIT_ZH[a.bestCrit.key] + '</b>」進步最多（' + sg(a.bestCrit.delta) + '）' : '各向度都沒有進步';
      if (a.weakCrit.key !== a.bestCrit.key || a.bestCrit.delta <= EPS) s += '，「<b>' + CRIT_ZH[a.weakCrit.key] + '</b>」後測平均 ' + f1(a.weakCrit.post) + '，是各項中最低';
      s += '。';
    }
    if (a.scaffold.length >= 2) {
      var f = a.scaffold[0], l = a.scaffold[a.scaffold.length - 1];
      if (l.avg < f.avg - EPS) s += '每個活動用到的鷹架提示從 <b>' + f.avg.toFixed(1) + '</b> 個降到 <b>' + l.avg.toFixed(1) + '</b> 個，學生越來越能獨立完成。';
      else s += '鷹架提示用量還沒有下降（' + f.avg.toFixed(1) + ' → ' + l.avg.toFixed(1) + ' 個），可以持續觀察。';
    }
    var kids = sc.children.filter(function (c) { return c.agg.nComp >= 3; });
    if (kids.length >= 2) {
      var best = kids.slice().sort(function (x, y) { return y.agg.delta - x.agg.delta; })[0];
      if (best.agg.delta > EPS) s += '在各' + CHILD_ZH[lv] + '中，<b>' + esc(best.name) + '</b> 進步幅度最大（' + sg(best.agg.delta) + ' 分）。';
    }
    if (lv === 'practice' || lv === 'class') {
      var rows = A.studentRows(sc).filter(function (r) { return r.gain != null; }).sort(function (x, y) { return y.gain - x.gain; });
      if (rows.length && rows[0].gain > EPS) s += '個人進步最多的是 <b>' + esc(rows[0].name) + '</b>（' + f1(rows[0].pre) + ' → ' + f1(rows[0].post) + '）。';
    }
    var rec = '建議：下一階段可以針對「' + CRIT_ZH[a.weakCrit.key] + '」設計聚焦練習';
    if (a.notStarted + a.inProgress > 0) rec += '，並提醒 ' + (a.notStarted ? a.notStarted + ' 筆未開始' : '') + (a.notStarted && a.inProgress ? '、' : '') + (a.inProgress ? a.inProgress + ' 筆進行中' : '') + '的練習完成後測';
    rec += '。';
    return ['<p class="oc-summary">' + s + '</p>', '<p class="oc-summary oc-summary--rec">' + rec + '</p>'];
  }
  function renderInsight(sc) {
    $('insight').innerHTML = '<h3 class="oc-h" id="insightTitle">摘要</h3>' + insightText(sc).join('');
  }

  /* ---------- CEFR 等級變化（流向圖） ---------- */
  function renderSankey(sc) {
    var a = sc.agg, svg = $('sankey'), tip = $('tip'), side = document.querySelector('.oc-flow__side'); clear(svg);
    side.hidden = !a.nCefr;
    if (!a.nCefr) { $('bandTable').innerHTML = ''; $('routes').innerHTML = ''; return blank(svg, '尚無可比較的前後測等級。'); }
    var narrow = svg.getBoundingClientRect().width < 520;
    var H = narrow ? 300 : 360, W = size(svg, H), top = 30, bottom = 10, nodeW = 14, lab = narrow ? 58 : 108, xL = lab, xR = W - lab - nodeW, gap = 12;
    var order = BANDS.filter(function (b) { return b !== 'Below A1' || a.cefrPre[b] || a.cefrPost[b]; }).reverse(); // C2 在最上方
    var L = order.filter(function (b) { return a.cefrPre[b] > 0; }), R = order.filter(function (b) { return a.cefrPost[b] > 0; });
    var room = H - top - bottom;
    var k = Math.min((room - gap * (L.length - 1)) / a.nCefr, (room - gap * (R.length - 1)) / a.nCefr);
    function layout(list, counts) {
      var tot = list.reduce(function (s, b) { return s + counts[b] * k; }, 0) + gap * (list.length - 1);
      var y = top + (room - tot) / 2, pos = {};
      list.forEach(function (b) { pos[b] = { y: y, h: counts[b] * k }; y += counts[b] * k + gap; });
      return pos;
    }
    var PL = layout(L, a.cefrPre), PR = layout(R, a.cefrPost);
    el('text', { x: xL + nodeW / 2, y: 14, 'text-anchor': 'middle' }, svg, '前測');
    el('text', { x: xR + nodeW / 2, y: 14, 'text-anchor': 'middle' }, svg, '後測');

    var links = [];
    BANDS.forEach(function (fb, i) { BANDS.forEach(function (tb, j) { var v = a.flows[i][j]; if (v) links.push({ from: fb, to: tb, i: i, j: j, v: v }); }); });
    var outOff = {}, inOff = {};
    L.forEach(function (b) { outOff[b] = PL[b].y; }); R.forEach(function (b) { inOff[b] = PR[b].y; });
    // 出發端依目標高度排序、抵達端依來源高度排序，色帶才不會交錯
    links.slice().sort(function (x, y) { return x.i - y.i || y.j - x.j; }).forEach(function (l) { l.y0 = outOff[l.from]; outOff[l.from] += l.v * k; });
    links.slice().sort(function (x, y) { return x.j - y.j || y.i - x.i; }).forEach(function (l) { l.y1 = inOff[l.to]; inOff[l.to] += l.v * k; });

    var lg = el('g', {}, svg);
    var x0 = xL + nodeW, x1 = xR, xm = (x0 + x1) / 2;
    var said = function (l) { var kind = l.j > l.i ? '升 ' + (l.j - l.i) + ' 級' : l.j === l.i ? '持平' : '降 ' + (l.i - l.j) + ' 級'; return l.from + ' → ' + l.to + '：' + l.v + ' 人（' + pc(l.v / a.nCefr) + '），' + kind; };
    // 持平、下降先畫，升級畫在最上層
    links.sort(function (x, y) { return (x.j > x.i) - (y.j > y.i); });
    links.forEach(function (l) {
      var h = l.v * k, kind = l.j > l.i ? 'up' : l.j === l.i ? 'same' : 'down';
      var d = 'M' + x0 + ' ' + l.y0 + ' C' + xm + ' ' + l.y0 + ' ' + xm + ' ' + l.y1 + ' ' + x1 + ' ' + l.y1 +
        ' L' + x1 + ' ' + (l.y1 + h) + ' C' + xm + ' ' + (l.y1 + h) + ' ' + xm + ' ' + (l.y0 + h) + ' ' + x0 + ' ' + (l.y0 + h) + 'Z';
      var p = el('path', { d: d, class: 'link ' + kind }, lg);
      p.dataset.from = l.from; p.dataset.to = l.to;
      el('title', {}, p, said(l));
      p.addEventListener('mousemove', function (ev) {
        svg.classList.add('hovering'); p.classList.add('hl');
        var box = svg.parentNode.getBoundingClientRect();
        tip.textContent = said(l);
        tip.style.left = Math.max(110, Math.min(box.width - 110, ev.clientX - box.left)) + 'px';
        tip.style.top = Math.max(36, ev.clientY - box.top) + 'px';
        tip.classList.add('on');
      });
      p.addEventListener('mouseleave', function () { svg.classList.remove('hovering'); p.classList.remove('hl'); tip.classList.remove('on'); });
    });

    function nodes(list, P, x, counts, sideKey) {
      // 標籤兩行，至少間隔 34px，不超出圖的上下緣
      var at = {}, prev = -1e9;
      list.forEach(function (b) { var c = Math.max(P[b].y + P[b].h / 2, prev + 34, top + 10); at[b] = c; prev = c; });
      var next = H - 18;
      list.slice().reverse().forEach(function (b) { at[b] = Math.min(at[b], next); next = at[b] - 34; });
      list.forEach(function (b) {
        var r = el('rect', { x: x, y: P[b].y, width: nodeW, height: Math.max(2, P[b].h), rx: 3, class: 'node' }, svg);
        r.addEventListener('mouseenter', function () {
          svg.classList.add('hovering');
          svg.querySelectorAll('.link').forEach(function (n) { if ((sideKey === 'L' ? n.dataset.from : n.dataset.to) === b) n.classList.add('hl'); });
        });
        r.addEventListener('mouseleave', function () { svg.classList.remove('hovering'); svg.querySelectorAll('.link.hl').forEach(function (n) { n.classList.remove('hl'); }); });
        var ny = P[b].y + P[b].h / 2, cy = at[b], edge = sideKey === 'L' ? x : x + nodeW, out = sideKey === 'L' ? -1 : 1;
        var tx = edge + out * 10, an = sideKey === 'L' ? 'end' : 'start';
        if (Math.abs(cy - ny) > 3) el('path', { d: 'M' + edge + ' ' + ny + ' L' + (edge + out * 4) + ' ' + (cy - 4) + ' L' + (edge + out * 7) + ' ' + (cy - 4), class: 'lead' }, svg);
        el('text', { x: tx, y: cy - 1, 'text-anchor': an, class: 't-band' }, svg, narrow && b === 'Below A1' ? '< A1' : b);
        el('text', { x: tx, y: cy + 14, 'text-anchor': an }, svg, counts[b] + ' 人' + (narrow ? '' : '・' + pc(counts[b] / a.nCefr)));
      });
    }
    nodes(L, PL, xL, a.cefrPre, 'L'); nodes(R, PR, xR, a.cefrPost, 'R');
    svg.setAttribute('aria-label', '前測到後測的 CEFR 等級變化。' + links.slice().sort(function (x, y) { return y.v - x.v; }).map(said).join('；') + '。');

    // 旁邊的表：各級人數（圖的文字版）
    var mx = Math.max.apply(null, BANDS.map(function (b) { return Math.max(a.cefrPre[b], a.cefrPost[b]); })) || 1;
    var cell = function (n, cls) { return '<td' + (n ? '' : ' class="zero"') + '><span class="bar">' + (n ? '<i class="' + cls + '" style="width:' + Math.round(n / mx * 72) + 'px"></i>' : '') + n + '</span></td>'; };
    $('bandTable').innerHTML = '<table class="oc-mini"><thead><tr><th scope="col">級別</th><th scope="col">前測人數</th><th scope="col">後測人數</th></tr></thead><tbody>' +
      order.map(function (b) { return '<tr><td>' + b + '</td>' + cell(a.cefrPre[b], 'pre') + cell(a.cefrPost[b], 'post') + '</tr>'; }).join('') + '</tbody></table>';
    var ups = links.filter(function (l) { return l.j > l.i; }).sort(function (x, y) { return y.v - x.v; }).slice(0, 4);
    $('routes').innerHTML = (ups.length ? ups.map(function (l) { return '<li><b>' + l.from + ' → ' + l.to + '</b><span>' + l.v + ' 人・' + pc(l.v / a.nCefr) + '</span></li>'; }).join('') : '<li><span>還沒有升級的路線</span></li>') +
      '<li><b>持平</b><span>' + a.same + ' 人・' + pc(a.same / a.nCefr) + '</span></li><li><b>下降</b><span>' + a.down + ' 人・' + pc(a.down / a.nCefr) + '</span></li>';
  }

  /* ---------- 各向度（前測到後測） ---------- */
  function renderCrit(sc) {
    var a = sc.agg, svg = $('crit'); clear(svg);
    if (!a.crit.length) { $('critNote').textContent = '完成前後測後，這裡會顯示各向度的變化。'; return blank(svg, '還沒有資料。'); }
    var rowH = 56, top = 14, H = top + rowH * a.crit.length + 22, W = size(svg, H), narrow = W < 440, x0 = narrow ? 126 : 170, x1 = W - 78;
    var vals = []; a.crit.forEach(function (c) { vals.push(c.pre, c.post); });
    var lo = Math.max(scale.min, Math.floor((Math.min.apply(null, vals) - 0.2) * 2) / 2), hi = Math.min(scale.max, Math.ceil((Math.max.apply(null, vals) + 0.2) * 2) / 2);
    if (hi - lo < 1) hi = Math.min(scale.max, lo + 1);
    var X = function (v) { return x0 + (v - lo) / (hi - lo) * (x1 - x0); };
    var stepT = (x1 - x0) / ((hi - lo) / 0.5) < 34 ? 1 : 0.5;
    for (var t = lo; t <= hi + 1e-9; t += stepT) {
      el('line', { x1: X(t), x2: X(t), y1: top - 6, y2: top + rowH * a.crit.length - 8, class: 'grid' }, svg);
      el('text', { x: X(t), y: H - 4, 'text-anchor': 'middle' }, svg, t.toFixed(1));
    }
    var hasBest = a.bestCrit.delta > EPS;
    a.crit.forEach(function (c, i) {
      var y = top + i * rowH + 18, best = hasBest && c.key === a.bestCrit.key, weak = !best && c.key === a.weakCrit.key, way = dir(c.delta);
      el('text', { x: 0, y: y + 4, class: 't-strong' }, svg, c.key === 'task' && narrow ? '內容與任務' : CRIT_ZH[c.key]);
      if (best) tag(0, y + 11, '進步最多', 'up'); else if (weak) tag(0, y + 11, '最需加強', 'warn');
      el('line', { x1: X(c.pre), x2: X(c.post), y1: y, y2: y, class: 'move ' + way }, svg);
      el('circle', { cx: X(c.pre), cy: y, r: 6, class: 'pre-dot' }, svg);
      el('circle', { cx: X(c.post), cy: y, r: 7, class: 'post-dot' }, svg);
      var preLeft = c.pre <= c.post;
      el('text', { x: X(c.pre) + (preLeft ? -12 : 12), y: y + 4, 'text-anchor': preLeft ? 'end' : 'start' }, svg, f1(c.pre));
      el('text', { x: X(c.post) + (preLeft ? 13 : -13), y: y + 4, 'text-anchor': preLeft ? 'start' : 'end', class: 't-strong' }, svg, f1(c.post));
      el('text', { x: W, y: y + 4, 'text-anchor': 'end', class: 't-' + way }, svg, sg(c.delta));
    });
    function tag(x, y, txt, kind) {
      el('rect', { x: x, y: y, width: 64, height: 20, rx: 10, class: 'tag-' + kind }, svg);
      el('text', { x: x + 32, y: y + 14, 'text-anchor': 'middle', class: 't-tag ' + kind }, svg, txt);
    }
    $('critNote').textContent = (hasBest ? '進步最多：' + CRIT_ZH[a.bestCrit.key] + '（' + sg(a.bestCrit.delta) + '）。' : '各向度都沒有進步。') +
      // The same criterion can improve the most and still score the lowest: say so plainly.
      (hasBest && a.weakCrit.key === a.bestCrit.key ? '後測仍是各項中最低（' + f1(a.weakCrit.post) + '）。' : '最需加強：' + CRIT_ZH[a.weakCrit.key] + '（後測 ' + f1(a.weakCrit.post) + '）。') +
      rangeText + '，比對同一學生的前後測。' + a.crit.map(function (c) { return CRIT_ZH[c.key] + ' ' + c.n + ' 筆'; }).join('、') + '。';
    svg.setAttribute('aria-label', '各向度的前測與後測平均。' + a.crit.map(function (c) { return CRIT_ZH[c.key] + '：前測 ' + f1(c.pre) + '，後測 ' + f1(c.post) + '（' + sg(c.delta) + '）'; }).join('；') + '。');
  }

  /* ---------- 鷹架提示用量（各活動平均） ---------- */
  function renderScaf(sc) {
    var a = sc.agg, svg = $('scaf'), S = a.scaffold; clear(svg);
    if (S.length < 2) { $('scafNote').textContent = '每個練習活動平均用到的鷹架提示數（0 到 ' + supportMax + ' 個）。'; return blank(svg, '活動數不足，還看不出趨勢。'); }
    var H = 260, W = size(svg, H), x0 = 34, x1 = W - 18, y0 = 34, y1 = H - 44;
    var mn = Math.min.apply(null, S.map(function (s) { return s.avg; }));
    var lo = Math.max(0, Math.floor((mn - 0.4) * 2) / 2), hi = supportMax;
    var X = function (i) { return x0 + i / (S.length - 1) * (x1 - x0); }, Y = function (v) { return y1 - (v - lo) / (hi - lo) * (y1 - y0); };
    var stepT = hi - lo > 2.5 ? 1 : 0.5;
    for (var t = lo; t <= hi + 1e-9; t += stepT) {
      el('line', { x1: x0, x2: x1, y1: Y(t), y2: Y(t), class: 'grid' }, svg);
      el('text', { x: x0 - 8, y: Y(t) + 4, 'text-anchor': 'end' }, svg, t.toFixed(1));
    }
    el('text', { x: 0, y: 12 }, svg, '平均鷹架提示數（個）');
    var pts = S.map(function (s, i) { return [X(i), Y(s.avg)]; });
    var line = 'M' + pts.map(function (p) { return p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join(' L');
    el('path', { d: line + ' L' + X(S.length - 1) + ' ' + y1 + ' L' + x0 + ' ' + y1 + 'Z', class: 'area' }, svg);
    el('path', { d: line, class: 'line' }, svg);
    var gapX = (x1 - x0) / (S.length - 1);
    S.forEach(function (s, i) {
      var c = el('circle', { cx: X(i), cy: Y(s.avg), r: 4.5, class: 'pt' }, svg);
      el('title', {}, c, '活動 ' + s.i + '：平均 ' + s.avg.toFixed(2) + ' 個鷹架提示（n = ' + s.n + '）');
      var anchor = i === 0 ? 'start' : i === S.length - 1 ? 'end' : 'middle', lx = i === 0 ? X(i) + 4 : i === S.length - 1 ? X(i) + 6 : X(i);
      el('text', { x: lx, y: Y(s.avg) - 11, 'text-anchor': anchor, class: 't-strong' }, svg, s.avg.toFixed(1));
      el('text', { x: lx, y: y1 + 18, 'text-anchor': anchor, class: 't-ink' }, svg, gapX < 50 ? String(s.i) : '活動 ' + s.i);
      if (gapX >= 40) el('text', { x: lx, y: y1 + 34, 'text-anchor': anchor }, svg, 'n=' + s.n);
    });
    var f = S[0].avg, l = S[S.length - 1].avg, ch = f ? (l - f) / f : null, way = dir(l - f);
    $('scafNote').innerHTML = '活動 1 平均 <b>' + f.toFixed(1) + '</b> 個，活動 ' + S[S.length - 1].i + ' 平均 <b>' + l.toFixed(1) + '</b> 個' + (ch != null ? '（' + sgp(ch) + '）' : '') +
      { down: '，需要的提示變少了。', up: '，需要的提示變多了。', flat: '，提示用量大致持平。' }[way];
    svg.setAttribute('aria-label', '各活動平均用到的鷹架提示數。' + S.map(function (s) { return '活動 ' + s.i + '：' + s.avg.toFixed(1) + ' 個'; }).join('；') + '。');
  }

  /* ---------- 下一層（學校、老師、班級、練習） ---------- */
  function renderChildren(sc) {
    var panel = $('childPanel'), table = $('children');
    panel.hidden = !sc.children.length;
    if (!sc.children.length) { table.innerHTML = ''; return; }
    var kind = CHILD_ZH[sc.level];
    $('childTitle').textContent = kind + '（' + sc.children.length + '）';
    $('childNote').textContent = '選一' + CHILD_UNIT[sc.level] + kind + '查看詳細成果。';
    var withComp = sc.children.filter(function (c) { return c.agg.nComp >= 3; });
    var top = withComp.length > 1 ? withComp.slice().sort(function (x, y) { return y.agg.delta - x.agg.delta; })[0] : null;
    var bestId = top && top.agg.delta > EPS ? top.id : null;
    table.innerHTML = '<thead><tr><th scope="col">' + kind + '</th><th scope="col"><span class="oc-sr">標記</span></th><th scope="col" class="num">前測</th><th scope="col" class="num">後測</th>' +
      '<th scope="col" class="num">進步</th><th scope="col" class="num">升一級以上</th><th scope="col" class="num">完成率</th><th scope="col" data-cell="actions"><span class="oc-sr">操作</span></th></tr></thead><tbody>' +
      sc.children.map(function (c) {
        var a = c.agg, href = hashOf(c.path);
        return '<tr class="is-link" data-href="' + href + '">' +
          '<td data-cell="name"><a href="' + href + '">' + esc(c.name) + '</a>' + (c.sub ? '<span class="sub">' + esc(c.sub) + '</span>' : '') + '</td>' +
          '<td data-cell="status">' + (c.id === bestId ? '<span class="oc-badge" data-tone="success">進步最多</span>' : '') + '</td>' +
          '<td class="num">' + f1(a.pre) + '</td><td class="num">' + f1(a.post) + '</td>' +
          '<td class="num"><span class="' + tone(a.delta) + '">' + sg(a.delta) + '</span></td>' +
          '<td class="num">' + (a.nCefr ? pc(a.upRate) : '–') + '</td>' +
          '<td class="num">' + pc(a.completionRate) + '<span class="oc-muted">（' + a.completed + '/' + a.n + '）</span></td>' +
          '<td data-cell="fact" data-label="前後測" class="oc-only-narrow">' + pair(a.pre, a.post) + '</td>' +
          '<td data-cell="fact" data-label="完成率" class="oc-only-narrow">' + pc(a.completionRate) + '</td>' +
          '<td data-cell="actions"><a class="oc-btn oc-btn--quiet oc-btn--compact oc-only-wide" href="' + href + '" aria-label="查看 ' + esc(c.name) + '">查看</a><span class="oc-only-narrow" aria-hidden="true">›</span></td></tr>';
      }).join('') + '</tbody>';
    table.querySelectorAll('tr[data-href]').forEach(function (tr) {
      tr.addEventListener('click', function (ev) { if (!ev.target.closest('a')) location.hash = tr.dataset.href; });
    });
  }

  /* ---------- 學生名單 ---------- */
  var sortState = { key: 'gain', dir: -1 }, pageNo = 1;
  function renderStudents(sc) {
    var panel = $('studentPanel');
    var on = sc.level === 'class' || sc.level === 'practice';
    panel.hidden = !on;
    if (!on) return;
    var rows = A.studentRows(sc), isClass = sc.level === 'class';
    $('studentTitle').textContent = '學生（' + rows.length + '）';
    $('studentNote').textContent = isClass
      ? '每位學生在本班所有練習的彙整：前後測是已完成練習的平均，CEFR 是第一次前測到最近一次後測。'
      : '這份練習每位學生的前測與後測，已完成 ' + sc.agg.completed + ' 人。';
    var cols = [
      ['name', '學生', ''], ['status', isClass ? '完成練習' : '狀態', ''], ['pre', '前測', 'num'], ['post', '後測', 'num'], ['gain', '進步', 'num'], ['cefr', 'CEFR 變化', ''], ['minutes', '投入時間', 'num']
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
    var total = rows.length, pages = Math.max(1, Math.ceil(total / PAGE));
    pageNo = Math.min(Math.max(1, pageNo), pages);
    var from = (pageNo - 1) * PAGE, shown = rows.slice(from, from + PAGE);
    var stZh = { completed: '已完成', in_progress: '進行中', not_started: '未開始' };
    var stTone = { completed: 'success', in_progress: 'info', not_started: 'neutral' };
    var h = '<thead><tr>' + cols.map(function (c) {
      var cur = sortState.key === c[0];
      return '<th scope="col"' + (c[2] ? ' class="' + c[2] + '"' : '') + (cur ? ' aria-sort="' + (sortState.dir < 0 ? 'descending' : 'ascending') + '"' : '') + '>' +
        '<button type="button" class="oc-sort" data-k="' + c[0] + '">' + c[1] + '<i aria-hidden="true">' + (cur ? (sortState.dir < 0 ? '↓' : '↑') : '') + '</i></button></th>';
    }).join('') + '</tr></thead><tbody>';
    if (!total) h += '<tr class="is-empty"><td colspan="' + cols.length + '">這個範圍還沒有學生紀錄。</td></tr>';
    shown.forEach(function (r) {
      var lv = r.cefrPre && r.cefrPost ? BANDS.indexOf(r.cefrPost) - BANDS.indexOf(r.cefrPre) : null;
      var cef = !r.cefrPre ? '–' : !r.cefrPost ? '<span class="cefr">' + r.cefrPre + '</span> <span class="oc-muted">尚無後測</span>'
        : '<span class="cefr">' + r.cefrPre + ' → ' + r.cefrPost + '</span>' + (lv > 0 ? '<span class="oc-badge" data-tone="success">升 ' + lv + ' 級</span>' : lv < 0 ? '<span class="oc-badge" data-tone="danger">降 ' + (-lv) + ' 級</span>' : '');
      var st = isClass ? r.done + ' / ' + r.total : stZh[r.status] + (r.status === 'in_progress' ? ' ' + r.done + '/' + r.total : '');
      h += '<tr><td data-cell="name">' + esc(r.name) + '</td>' +
        '<td data-cell="status"><span class="oc-badge" data-tone="' + stTone[r.status] + '"' + (isClass ? ' title="' + stZh[r.status] + '"' : '') + '>' + st + '</span></td>' +
        '<td class="num">' + f1(r.pre) + '</td><td class="num">' + f1(r.post) + '</td>' +
        '<td class="num"><span class="' + tone(r.gain) + '">' + sg(r.gain) + '</span></td>' +
        '<td>' + cef + '</td><td class="num">' + (r.minutes ? r.minutes + ' 分鐘' : '–') + '</td>' +
        '<td data-cell="fact" data-label="前後測" class="oc-only-narrow">' + pair(r.pre, r.post) + '</td>' +
        '<td data-cell="fact" data-label="CEFR" class="oc-only-narrow">' + (!r.cefrPre ? '–' : r.cefrPre + (r.cefrPost ? ' → ' + r.cefrPost : '')) + '</td></tr>';
    });
    var t = $('students'); t.innerHTML = h + '</tbody>';
    t.querySelectorAll('.oc-sort').forEach(function (b) {
      b.addEventListener('click', function () {
        var k = b.dataset.k; sortState = { key: k, dir: sortState.key === k ? -sortState.dir : (k === 'name' ? 1 : -1) }; pageNo = 1; renderStudents(sc);
        var again = $('students').querySelector('.oc-sort[data-k="' + k + '"]'); if (again) again.focus();
      });
    });

    // 手機上表頭收起來，改用選單排序
    var sel = $('studentSort');
    sel.innerHTML = cols.map(function (c) {
      var hiLo = c[0] === 'name' ? ['（Z 到 A）', '（A 到 Z）'] : ['（高到低）', '（低到高）'];
      return '<option value="' + c[0] + ':-1">' + c[1] + hiLo[0] + '</option><option value="' + c[0] + ':1">' + c[1] + hiLo[1] + '</option>';
    }).join('');
    sel.value = sortState.key + ':' + sortState.dir;
    sel.onchange = function () { var m = sel.value.split(':'); sortState = { key: m[0], dir: +m[1] }; pageNo = 1; renderStudents(sc); $('studentSort').focus(); };

    var pager = $('studentPager');
    pager.hidden = total <= PAGE;
    if (total > PAGE) {
      pager.innerHTML = '<p>第 ' + (from + 1) + '–' + Math.min(total, from + PAGE) + ' 筆，共 ' + total + ' 筆</p><div>' +
        '<button type="button" class="oc-btn oc-btn--compact" data-go="-1"' + (pageNo <= 1 ? ' disabled' : '') + '>上一頁</button>' +
        '<button type="button" class="oc-btn oc-btn--compact" data-go="1"' + (pageNo >= pages ? ' disabled' : '') + '>下一頁</button></div>';
      pager.querySelectorAll('button').forEach(function (b) {
        b.addEventListener('click', function () {
          pageNo += +b.dataset.go; renderStudents(sc); HOST.height();
          HOST.post({ type: 'aew-scroll', top: Math.round($('studentPanel').getBoundingClientRect().top) });
          var same = $('studentPager').querySelector('button[data-go="' + b.dataset.go + '"]:not(:disabled)') || $('studentPager').querySelector('button:not(:disabled)'); if (same) same.focus();
        });
      });
    }
  }

  /* 練習層：開啟這份練習的全班活動報告，由外層頁面換頁。 */
  function renderReport(sc) {
    var bar = $('reportBar');
    if (sc.level !== 'practice' || window.parent === window) { bar.hidden = true; return; }
    bar.hidden = false;
    $('reportBtn').onclick = function () { HOST.post({ type: 'aew-report', classId: sc.cls.key || sc.cls.id, examId: sc.practice.key || sc.practice.id }); };
  }

  /* ---------- 主流程 ---------- */
  var current = null, drawnAt = 0;
  function charts(sc) { renderSankey(sc); renderCrit(sc); renderScaf(sc); drawnAt = $('app').clientWidth; }
  function render() {
    // 只有一個選項的層級直接往下走：一所學校、一位老師、一個班級、一份練習都不用再點。
    var sc = A.scope(D, A.settle(D, parseHash()));
    current = sc; pageNo = 1;
    renderHead(sc); renderKpis(sc); renderInsight(sc); charts(sc);
    renderChildren(sc); renderStudents(sc); renderReport(sc);
    HOST.height();
  }

  $('scaleNote').textContent = (scale.convertedLegacy ? '舊制分數已按比例換算為 4 分制。' : '') + '各向度平均為 ' + rangeText;
  $('footNote').textContent = D.meta.note ? String(D.meta.note).replace(/[。.\s]+$/, '') + '。' : '';
  window.addEventListener('hashchange', function () {
    render();
    HOST.post({ type: 'aew-path', hash: location.hash });
    HOST.post({ type: 'aew-scroll', top: 0 });
    if (window.parent === window) window.scrollTo(0, 0);
  });
  render();
  // 寬度改變時重畫圖表（圖表以實際像素寬度繪製）
  if (window.ResizeObserver) new ResizeObserver(function () {
    if (current && Math.abs($('app').clientWidth - drawnAt) > 1) { charts(current); HOST.height(); }
  }).observe($('app'));
})();
