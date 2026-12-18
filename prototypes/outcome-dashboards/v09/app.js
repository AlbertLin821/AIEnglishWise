/* AIEnglishWise v09 — AI 分析師儀表板 */
(function () {
  'use strict';
  var M = window.AEW_M, AI = window.AEW_AI, D = window.AEW_DATA;
  var r1 = M.r1, pct = M.pct, signed1 = M.signed1;
  var I = M.build(D);
  var $ = function (id) { return document.getElementById(id); };
  var REDUCED = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var C = { pre: '#A3AEC4', post: '#2F5BFF', gain: '#0E9F7A', ink: '#14213D', ink2: '#4A5878', line: '#E3E8F1', glow: '#7C9CFF' };
  var charts = {};
  var state = { node: null, m: null, kids: [], studs: null, sort: { key: 'delta', dir: -1 }, gen: 0 };

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function hashOf(path) {
    var h = '#/';
    if (path.s != null) h += 's' + path.s;
    if (path.t != null) h += '/t' + path.t;
    if (path.c != null) h += '/c' + path.c;
    if (path.p != null) h += '/p' + path.p;
    return h;
  }
  function parseHash() {
    var path = {};
    (location.hash || '').replace(/^#\/?/, '').split('/').forEach(function (seg) {
      var mm = /^([stcp])(\d+)$/.exec(seg);
      if (mm) path[mm[1]] = +mm[2];
    });
    return path;
  }

  if (window.Chart) {
    Chart.defaults.font.family = "'Noto Sans TC', 'Microsoft JhengHei', sans-serif";
    Chart.defaults.font.size = 12;
    Chart.defaults.color = C.ink2;
  }
  function mk(id, cfg) {
    if (charts[id]) charts[id].destroy();
    var el = $(id);
    if (!el || !window.Chart) return null;
    charts[id] = new Chart(el, cfg);
    return charts[id];
  }

  /* ---------------- render ---------------- */
  function render() {
    var node = M.resolve(I, parseHash());
    var m = M.compute(node.records);
    var kids = M.childStats(I, node);
    var studs = (node.level === 'class' || node.level === 'practice') ? M.studentRows(node) : null;
    state.node = node; state.m = m; state.kids = kids; state.studs = studs;
    document.title = node.label + '｜AIEnglishWise 學習成果';

    renderCrumbs(node);
    renderHero(node, m);
    renderKpis(m);
    renderCharts(m);
    renderKids(node, kids);
    renderStudents(node, studs);
    Copilot.load(node, m, kids, studs);
  }

  function renderCrumbs(node) {
    $('crumbs').innerHTML = node.crumbs.map(function (c, i) {
      var last = i === node.crumbs.length - 1;
      return (i ? '<i aria-hidden="true">/</i>' : '') + (last ? '<span aria-current="page" title="' + esc(c.label) + '">' + esc(c.label) + '</span>' : '<a href="' + hashOf(c.path) + '" title="' + esc(c.label) + '">' + esc(c.label) + '</a>');
    }).join('');
    $('term').textContent = D.meta.term;
  }

  function renderHero(node, m) {
    var lv = { all: '平台總覽', school: '學校成果', teacher: '老師成果', class: '班級成果', practice: '練習成果' }[node.level];
    $('levelTag').textContent = lv;
    $('scopeTitle').textContent = node.level === 'all' ? '三所合作高中的英文寫作與口說成果' : node.label;
    var sub = '';
    if (node.level === 'all') sub = D.schools.length + ' 所學校，' + D.schools.reduce(function (a, s) { return a + s.teachers.length; }, 0) + ' 位老師，' + m.uniqueStudents.toLocaleString() + ' 位學生參與';
    else if (node.level === 'school') sub = node.school.city + '，' + node.school.type + '，' + node.school.teachers.length + ' 位老師，' + m.uniqueStudents + ' 位學生';
    else if (node.level === 'teacher') sub = node.school.name + '，任教 ' + node.teacher.classes.length + ' 個班級，' + m.uniqueStudents + ' 位學生';
    else if (node.level === 'class') sub = node.teacher.name + '，' + node.cls.students.length + ' 位學生，' + node.cls.practices.length + ' 份練習';
    else { var p = node.practice; sub = node.cls.name + '，' + (p.skill === 'writing' ? '寫作' : '口說') + '，' + p.genre + '，' + p.startDate.replace(/-/g, '/') + '–' + p.endDate.slice(5).replace('-', '/') + '，共 ' + p.activityCount + ' 個練習活動'; }
    $('scopeSub').textContent = sub;

    var has = m.nCmp > 0;
    countTo($('preNum'), has ? m.pre : NaN);
    countTo($('postNum'), has ? m.post : NaN);
    $('gainNum').innerHTML = has ? signed1(m.delta) + '<small>' + (m.deltaPct >= 0 ? '+' : '') + pct(m.deltaPct) + ' 進步</small>' : '';
    $('scoreCap').textContent = has ? '前測 → 後測平均分（四項向度平均，0–5 分），n = ' + m.nCmp + ' 筆完成紀錄；精確值 ' + m.pre.toFixed(2) + ' → ' + m.post.toFixed(2) : '尚無完成前後測的紀錄';
    var a = has ? m.pre / 5 * 100 : 0, b = has ? m.post / 5 * 100 : 0;
    var tp = $('trackPre'), tq = $('trackPost'), ts = $('trackSpan');
    // start from pre, then slide post out — the score literally moves
    tq.style.left = a + '%'; ts.style.left = a + '%'; ts.style.width = '0%'; tp.style.left = a + '%';
    requestAnimationFrame(function () { requestAnimationFrame(function () { tq.style.left = b + '%'; ts.style.width = Math.max(0, b - a) + '%'; }); });
  }

  function countTo(el, v) {
    if (!isFinite(v)) { el.textContent = '–'; return; }
    if (REDUCED) { el.textContent = r1(v); return; }
    var from = parseFloat(el.textContent); if (!isFinite(from)) from = 0;
    var t0 = performance.now(), dur = 700;
    (function step(t) {
      var k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      el.textContent = r1(from + (v - from) * e);
      if (k < 1) requestAnimationFrame(step); else el.textContent = r1(v);
    })(t0);
  }

  function renderKpis(m) {
    var n = m.n || 1;
    var html = '';
    html += '<div class="kpi"><h3>進步幅度</h3><div class="v c-gain">' + signed1(m.delta) + '<small>分</small></div><p>' + (isFinite(m.deltaPct) ? '相對前測 ' + (m.deltaPct >= 0 ? '+' : '') + pct(m.deltaPct) + '，' + pct(m.improvedRate) + ' 學生分數提升' : '尚無資料') + '</p></div>';
    html += '<div class="kpi"><h3>完成情況</h3><div class="v">' + pct(m.completionRate) + '<small class="sub">' + m.completed + ' / ' + m.n + ' 筆</small></div>' +
      '<div class="bar"><i style="width:' + (m.completed / n * 100) + '%;background:' + C.ink + '"></i><i style="width:' + (m.inProgress / n * 100) + '%;background:' + C.glow + '"></i><i style="width:' + (m.notStarted / n * 100) + '%;background:#F0C27F"></i></div>' +
      '<div class="legend"><span><b style="background:' + C.ink + '"></b>完成 ' + m.completed + '</span><span><b style="background:' + C.glow + '"></b>進行中 ' + m.inProgress + '</span><span><b style="background:#F0C27F"></b>未開始 ' + m.notStarted + '</span></div></div>';
    html += '<div class="kpi"><h3>CEFR 至少升一級</h3><div class="v c-post">' + pct(m.cefrUpRate) + '<small class="sub">' + m.cefrUp + ' 人</small></div><p>n = ' + m.nCmp + ' 筆完成紀錄' + (m.cefrDown ? '，' + m.cefrDown + ' 人下降' : '') + '</p></div>';
    html += '<div class="kpi"><h3>AI 鷹架需求</h3><div class="v">' + (isFinite(m.scafDrop) ? '−' + pct(Math.max(0, m.scafDrop)) : '—') + '</div><p>' + (m.scaffold.length >= 2 ? '每活動 ' + r1(m.scafFirst) + ' → ' + r1(m.scafLast) + ' 個提示，平均投入 ' + Math.round(m.minutes) + ' 分鐘' : '活動數不足') + '</p></div>';
    $('kpis').innerHTML = html;
  }

  function renderCharts(m) {
    var B = M.BANDS;
    $('cefrNote').textContent = 'n = ' + m.nCmp + '，' + m.cefrUp + ' 人（' + pct(m.cefrUpRate) + '）至少升一級';
    mk('cefrChart', {
      type: 'bar',
      data: { labels: B, datasets: [
        { label: '前測', data: m.cefrPre, backgroundColor: C.pre, borderRadius: 6, barPercentage: .9, categoryPercentage: .7 },
        { label: '後測', data: m.cefrPost, backgroundColor: C.post, borderRadius: 6, barPercentage: .9, categoryPercentage: .7 }] },
      options: { maintainAspectRatio: false, plugins: { legend: { position: 'top', align: 'end', labels: { boxWidth: 10, boxHeight: 10, useBorderRadius: true, borderRadius: 3 } },
        tooltip: { callbacks: { label: function (c) { return c.dataset.label + '：' + c.raw + ' 人（' + pct(c.raw / (m.nCmp || 1)) + '）'; } } } },
        scales: { x: { grid: { display: false } }, y: { grid: { color: C.line }, ticks: { precision: 0 }, title: { display: true, text: '人數' } } } }
    });

    var cr = m.criteria;
    $('radarNote').textContent = m.bestCrit ? '進步最多：' + m.bestCrit.zh : '';
    mk('radarChart', {
      type: 'radar',
      data: { labels: cr.map(function (c) { return c.zh; }), datasets: [
        { label: '前測', data: cr.map(function (c) { return +c.pre.toFixed(2); }), borderColor: C.pre, backgroundColor: 'rgba(163,174,196,.25)', pointRadius: 3, borderWidth: 2 },
        { label: '後測', data: cr.map(function (c) { return +c.post.toFixed(2); }), borderColor: C.post, backgroundColor: 'rgba(47,91,255,.16)', pointRadius: 3, borderWidth: 2 }] },
      options: { maintainAspectRatio: false, layout: { padding: 2 }, plugins: { legend: { display: false } },
        scales: { r: { min: 0, max: 5, ticks: { stepSize: 1, display: false }, grid: { color: C.line }, angleLines: { color: C.line }, pointLabels: { font: { size: 11, weight: '500' }, color: C.ink, padding: 4 } } } }
    });
    $('critList').innerHTML = cr.map(function (c) {
      var tag = '';
      if (m.bestCrit && c.key === m.bestCrit.key) tag += '<span class="tag best">進步最多</span>';
      if (m.weakCrit && c.key === m.weakCrit.key) tag += '<span class="tag weak">最需加強</span>';
      return '<li><div class="row"><span>' + c.zh + tag + '</span></div><div class="row2"><b>' + r1(c.pre) + ' → ' + r1(c.post) + ' <span class="c-gain">' + signed1(c.delta) + '</span></b>' +
        '<div class="mini"><i style="left:0;width:' + (c.pre / 5 * 100) + '%;background:' + C.pre + '"></i><i style="left:' + (c.pre / 5 * 100) + '%;width:' + Math.max(0, (c.post - c.pre) / 5 * 100) + '%;background:' + C.post + '"></i></div></div></li>';
    }).join('');

    $('scafNote').textContent = m.scaffold.length >= 2 ? '每個練習活動平均顯示的提示數（0–4）' : '活動數不足';
    mk('scafChart', {
      type: 'line',
      data: { labels: m.scaffold.map(function (s) { return '活動 ' + s.idx; }), datasets: [{
        label: '平均鷹架數', data: m.scaffold.map(function (s) { return +s.avg.toFixed(2); }), borderColor: C.post, borderWidth: 3, tension: .35, fill: true,
        backgroundColor: function (ctx) { var ch = ctx.chart, a = ch.chartArea; if (!a) return 'rgba(47,91,255,.1)'; var g = ch.ctx.createLinearGradient(0, a.top, 0, a.bottom); g.addColorStop(0, 'rgba(47,91,255,.25)'); g.addColorStop(1, 'rgba(47,91,255,0)'); return g; },
        pointBackgroundColor: '#fff', pointBorderColor: C.post, pointBorderWidth: 2, pointRadius: 4 }] },
      options: { maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: function (c) { return '平均 ' + c.raw.toFixed(2) + ' 個提示（n=' + m.scaffold[c.dataIndex].n + '）'; } } } },
        scales: { x: { grid: { display: false } }, y: { grid: { color: C.line }, suggestedMin: Math.max(0, Math.floor(Math.min.apply(null, m.scaffold.map(function (s) { return s.avg; }).concat([4])) - 0.5)), max: 4, title: { display: true, text: '鷹架數' } } } }
    });

    var above = m.points.filter(function (p) { return p.y > p.x; }).length;
    $('scatNote').textContent = m.nCmp ? '對角線以上 = 進步，' + above + ' / ' + m.nCmp + ' 筆' : '';
    var small = m.points.length > 400;
    mk('scatChart', {
      type: 'scatter',
      data: { datasets: [
        { label: '學生', data: m.points, backgroundColor: small ? 'rgba(47,91,255,.28)' : 'rgba(47,91,255,.7)', pointRadius: small ? 2.2 : 4, pointHoverRadius: 6 },
        { type: 'line', label: '持平線', data: [{ x: 0, y: 0 }, { x: 5, y: 5 }], borderColor: C.ink2, borderDash: [5, 5], borderWidth: 1.2, pointRadius: 0 }] },
      options: { maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { filter: function (c) { return c.datasetIndex === 0; }, callbacks: { label: function (c) { return '前測 ' + r1(c.raw.x) + ' → 後測 ' + r1(c.raw.y); } } } },
        scales: { x: { min: 0, max: 5, title: { display: true, text: '前測' }, grid: { color: C.line } }, y: { min: 0, max: 5, title: { display: true, text: '後測' }, grid: { color: C.line } } } }
    });
  }

  function renderKids(node, kids) {
    var panel = $('kidsPanel');
    if (!kids.length) { panel.hidden = true; return; }
    panel.hidden = false;
    $('kidsTitle').textContent = node.childZh + '排行：依進步幅度';
    $('kidsNote').textContent = '點選任一' + node.childZh + '查看細節';
    var sorted = kids.slice().sort(function (a, b) {
      var da = isFinite(a.m.delta) ? a.m.delta : -9, db = isFinite(b.m.delta) ? b.m.delta : -9; return db - da;
    });
    var lo = 1, hi = 4; // visible scale for the dumbbells
    sorted.forEach(function (k) { if (isFinite(k.m.pre)) { lo = Math.min(lo, Math.floor(k.m.pre)); hi = Math.max(hi, Math.ceil(k.m.post)); } });
    var X = function (v) { return ((v - lo) / (hi - lo) * 100).toFixed(2) + '%'; };
    $('kids').innerHTML = sorted.map(function (k, i) {
      var m = k.m, has = m.nCmp > 0;
      var dumb = has ? '<div class="dumb" title="前測 ' + r1(m.pre) + ' → 後測 ' + r1(m.post) + '"><div class="rail"></div><div class="seg" style="left:' + X(m.pre) + ';width:calc(' + X(m.post) + ' - ' + X(m.pre) + ')"></div><div class="d a" style="left:' + X(m.pre) + '"></div><div class="d b" style="left:' + X(m.post) + '"></div><span class="lab" style="left:' + X(m.pre) + '">' + r1(m.pre) + '</span><span class="lab" style="left:' + X(m.post) + '">' + r1(m.post) + '</span></div>' : '<div class="dumb"><span class="empty">尚無完成紀錄</span></div>';
      return '<a class="kid" href="' + hashOf(k.path) + '"><span class="rank">' + (i + 1) + '</span><span class="nm"><strong>' + esc(k.label) + '</strong><span>' + esc(k.sub) + '</span></span>' + dumb +
        '<span class="dl">' + (has ? signed1(m.delta) : '—') + '</span><span class="cp">完成 ' + pct(m.completionRate) + '，n=' + m.nCmp + '<div class="bar"><i style="width:' + (m.completionRate * 100 || 0) + '%"></i></div></span><span class="go" aria-hidden="true">›</span></a>';
    }).join('');
  }

  var STATUS_ZH = { completed: '已完成', in_progress: '進行中', not_started: '未開始' };
  function renderStudents(node, studs) {
    var panel = $('studPanel');
    if (!studs) { panel.hidden = true; return; }
    panel.hidden = false;
    var done = studs.filter(function (s) { return s.status === 'completed'; }).length;
    $('studNote').textContent = studs.length + ' 位學生，' + done + ' 位全部完成' + (node.level === 'class' ? '；分數為該生在本班各份已完成練習的平均，CEFR 取最近一次完成的練習' : '');
    drawStudentTable();
  }
  function drawStudentTable(hlName) {
    var studs = state.studs; if (!studs) return;
    var cls = state.node.level === 'class';
    var cols = [
      { k: 'name', t: '學生' }, { k: 'pre', t: '前測' }, { k: 'post', t: '後測' }, { k: 'delta', t: '進步' },
      { k: 'cefr', t: cls ? 'CEFR（最近一次）' : 'CEFR 變化' }, { k: 'progress', t: cls ? '完成份數' : '活動進度' }, { k: 'status', t: '狀態' }, { k: 'minutes', t: '投入分鐘' }];
    var s = state.sort;
    var val = function (r, k) {
      if (k === 'cefr') return r.cefrPost ? M.cefrUp(r.cefrPre, r.cefrPost) : -9;
      if (k === 'status') return { completed: 2, in_progress: 1, not_started: 0 }[r.status];
      if (k === 'progress') return cls ? r.done / (r.total || 1) : parseInt(r.progress, 10);
      return r[k];
    };
    var rows = studs.slice().sort(function (a, b) {
      var x = val(a, s.key), y = val(b, s.key);
      if (typeof x === 'string') return x.localeCompare(y, 'zh-Hant') * s.dir;
      x = isFinite(x) ? x : -99; y = isFinite(y) ? y : -99; return (x - y) * s.dir;
    });
    var th = '<thead><tr>' + cols.map(function (c) { return '<th data-k="' + c.k + '"' + (c.k === s.key ? ' aria-sort="' + (s.dir < 0 ? 'descending' : 'ascending') + '"' : '') + ' tabindex="0">' + c.t + '</th>'; }).join('') + '</tr></thead>';
    var tb = '<tbody>' + rows.map(function (r) {
      var up = r.cefrPost ? M.cefrUp(r.cefrPre, r.cefrPost) : 0;
      var cefr = r.cefrPost ? r.cefrPre + ' → ' + r.cefrPost + (up > 0 ? '<span class="up">▲' + up + '</span>' : '') : (r.cefrPre ? r.cefrPre + ' → …' : '—');
      return '<tr' + (hlName && hlName.indexOf(r.name) >= 0 ? ' class="hl"' : '') + '><td>' + esc(r.name) + '</td><td class="n">' + r1(r.pre) + '</td><td class="n">' + r1(r.post) + '</td><td class="n c-gain">' + (isFinite(r.delta) ? signed1(r.delta) : '—') + '</td><td class="cefr">' + cefr + '</td><td class="n">' + (cls ? r.done + ' / ' + r.total : r.progress) + '</td><td><span class="pill ' + r.status + '">' + STATUS_ZH[r.status] + '</span></td><td class="n">' + r.minutes + '</td></tr>';
    }).join('') + '</tbody>';
    $('studTable').innerHTML = th + tb;
  }
  $('studTable').addEventListener('click', function (e) {
    var th = e.target.closest('th'); if (!th) return;
    var k = th.getAttribute('data-k');
    state.sort = { key: k, dir: state.sort.key === k ? -state.sort.dir : (k === 'name' ? 1 : -1) };
    drawStudentTable();
  });
  $('studTable').addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.tagName === 'TH') e.target.click(); });

  /* ---------------- AI analyst ---------------- */
  var Copilot = (function () {
    var pane = $('copilot'), scroll = $('coScroll'), chat = $('coChat'), cardsEl = $('coCards');
    var miniCharts = [], gen = 0, busy = false, first = true;

    function setBusy(b) { busy = b; pane.classList.toggle('busy', b); Array.prototype.forEach.call($('chips').querySelectorAll('button'), function (x) { x.disabled = b; }); }

    /* type out HTML: reveal text nodes char by char, preserving markup */
    function typeHTML(el, html, myGen, speed) {
      return new Promise(function (resolve) {
        el.innerHTML = html;
        if (REDUCED) { resolve(); return; }
        var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), nodes = [], n;
        while ((n = walker.nextNode())) { nodes.push({ n: n, t: n.nodeValue }); n.nodeValue = ''; }
        el.classList.add('caret');
        var i = 0, j = 0, per = speed || 3;
        (function tick() {
          if (myGen !== gen) { nodes.forEach(function (x) { x.n.nodeValue = x.t; }); el.classList.remove('caret'); resolve(); return; }
          var k = per;
          while (k-- > 0 && i < nodes.length) {
            var x = nodes[i]; j++;
            x.n.nodeValue = x.t.slice(0, j);
            if (j >= x.t.length) { i++; j = 0; }
          }
          if (i >= nodes.length) { el.classList.remove('caret'); resolve(); return; }
          if (scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 160) scroll.scrollTop = scroll.scrollHeight;
          setTimeout(tick, 16);
        })();
      });
    }

    function focusPanel(target) {
      document.querySelectorAll('.ai-focus').forEach(function (e) { e.classList.remove('ai-focus'); });
      if (!target) return;
      var el = document.querySelector('[data-ai="' + target + '"]');
      if (el && !el.hidden) el.classList.add('ai-focus');
      return el;
    }

    function load(node, m, kids, studs) {
      var my = ++gen;
      setBusy(true);
      $('coStatus').textContent = '已分析 ' + m.n.toLocaleString() + ' 筆紀錄，' + AI.scopeName(node);
      miniCharts.forEach(function (c) { c.destroy(); }); miniCharts = [];
      chat.innerHTML = '';
      cardsEl.innerHTML = '';
      scroll.scrollTop = 0;
      renderChips(node);
      var scan = $('scan');
      if (!REDUCED) { scan.classList.remove('go'); void scan.offsetWidth; scan.classList.add('go'); }
      var delay = first && !REDUCED ? 700 : 150; first = false;
      setTimeout(function () {
        if (my !== gen) return;
        typeHTML($('coSummary'), AI.summary(node, m, kids), my, 4).then(function () {
          if (my !== gen) return;
          var cards = AI.insights(node, m, kids, studs);
          cards.forEach(function (c, i) {
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'card ' + c.kind;
            b.innerHTML = '<span class="k">' + c.tag + '</span><h4>' + esc(c.title) + '</h4><p>' + c.body + '</p><div class="act">' + esc(c.action) + '</div>';
            b.addEventListener('mouseenter', function () { focusPanel(c.target); });
            b.addEventListener('mouseleave', function () { focusPanel(null); });
            b.addEventListener('focus', function () { focusPanel(c.target); });
            b.addEventListener('blur', function () { focusPanel(null); });
            b.addEventListener('click', function () {
              var el = focusPanel(c.target);
              if (el) el.scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth', block: 'center' });
            });
            cardsEl.appendChild(b);
            setTimeout(function () { b.classList.add('in'); }, REDUCED ? 0 : 140 * i);
          });
          setTimeout(function () { if (my === gen) setBusy(false); }, REDUCED ? 0 : 140 * cards.length);
        });
      }, delay);
    }

    function renderChips(node) {
      $('chips').innerHTML = '';
      AI.questions(node).forEach(function (q) {
        var b = document.createElement('button');
        b.type = 'button'; b.textContent = q.text;
        b.addEventListener('click', function () { ask(q.text, q.id); });
        $('chips').appendChild(b);
      });
    }

    function topStudents() {
      var node = state.node;
      var list;
      if (state.studs && node.level === 'class') {
        list = state.studs.filter(function (s) { return isFinite(s.delta); }).map(function (s) { return { name: s.name, pre: s.pre, post: s.post, delta: s.delta, where: '' }; });
      } else {
        list = node.records.filter(function (x) { return x.r.status === 'completed' && x.r.pre && x.r.post; }).map(function (x) {
          var a = M.score(x.r.pre), b = M.score(x.r.post);
          return { name: x.name, pre: a, post: b, delta: b - a, where: node.level === 'practice' ? '' : x.c.name + '「' + x.p.title + '」' };
        });
      }
      return list.sort(function (a, b) { return b.delta - a.delta; });
    }

    function ask(text, id) {
      if (busy) return;
      var my = gen;
      var me = document.createElement('div'); me.className = 'msg me'; me.textContent = text; chat.appendChild(me);
      scroll.scrollTop = scroll.scrollHeight;
      id = id || AI.intentOf(text);
      var ans = AI.answer(id, { node: state.node, m: state.m, kids: state.kids, studs: state.studs, topStudents: id === 'topStudents' ? topStudents() : [] });
      var box = document.createElement('div'); box.className = 'msg ai';
      var p = document.createElement('div'); box.appendChild(p);
      p.innerHTML = '<span class="muted">分析中…</span>';
      chat.appendChild(box);
      setBusy(true);
      var focus = { topChild: 'kids', weakCrit: 'radar', pending: state.studs ? 'students' : 'kpi', cefr: 'cefr', scaffold: 'scaffold', topStudents: state.studs ? 'students' : 'scatter', overview: 'hero', report: 'hero' }[id];
      focusPanel(focus);
      if (id === 'topStudents' && state.studs) drawStudentTable(topStudents().slice(0, 5).map(function (x) { return x.name; }));
      if (id === 'pending' && state.studs) drawStudentTable(state.studs.filter(function (x) { return x.status !== 'completed'; }).map(function (x) { return x.name; }));
      setTimeout(function () {
        if (my !== gen) return;
        typeHTML(p, ans.html, my, 3).then(function () {
          if (my !== gen) return;
          if (ans.chart) box.appendChild(miniChart(ans.chart));
          if (id === 'report') {
            var cb = document.createElement('button'); cb.className = 'copy'; cb.type = 'button'; cb.textContent = '複製段落';
            cb.addEventListener('click', function () {
              var t = box.querySelector('blockquote').textContent;
              (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { cb.textContent = '已複製'; }, function () { cb.textContent = '請手動選取複製'; });
            });
            box.appendChild(cb);
          }
          scroll.scrollTop = scroll.scrollHeight;
          setBusy(false);
          setTimeout(function () { focusPanel(null); }, 2400);
        });
      }, REDUCED ? 0 : 450);
    }

    function miniChart(spec) {
      var wrap = document.createElement('div'); wrap.className = 'mini-chart';
      var cv = document.createElement('canvas'); wrap.appendChild(cv);
      if (!window.Chart) return wrap;
      var palette = ['#6F7AA8', '#7C9CFF'];
      var isH = spec.type === 'hbar';
      var cfg = {
        type: spec.type === 'line' ? 'line' : 'bar',
        data: { labels: spec.labels, datasets: spec.series.map(function (s, i) {
          return { label: s.label, data: s.data, backgroundColor: spec.series.length > 1 ? palette[i] : '#7C9CFF', borderColor: '#7C9CFF', borderRadius: 4, borderWidth: spec.type === 'line' ? 2.5 : 0, tension: .35, pointRadius: 3, pointBackgroundColor: '#7C9CFF', fill: false };
        }) },
        options: { maintainAspectRatio: false, indexAxis: isH ? 'y' : 'x', animation: { duration: REDUCED ? 0 : 600 },
          plugins: { legend: { display: spec.series.length > 1, labels: { color: '#C9CFF2', boxWidth: 8, boxHeight: 8 } } },
          scales: { x: { ticks: { color: '#9AA3D6', font: { size: 10 } }, grid: { color: 'rgba(255,255,255,.06)' } }, y: { ticks: { color: '#C9CFF2', font: { size: 10 }, callback: isH ? function (v) { var l = this.getLabelForValue(v); return l.length > 9 ? l.slice(0, 9) + '…' : l; } : undefined }, grid: { color: 'rgba(255,255,255,.06)' } } } }
      };
      setTimeout(function () { miniCharts.push(new Chart(cv, cfg)); }, 0);
      return wrap;
    }

    $('askForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var v = $('askInput').value.trim();
      if (!v || busy) return;
      $('askInput').value = '';
      ask(v);
    });

    return { load: load };
  })();

  window.addEventListener('hashchange', function () { render(); window.scrollTo(0, 0); });
  render();
  window.__v09 = { state: state, render: render };
})();
