/* AIEnglishWise 成果報告 v03 — 版面與圖表（手刻 SVG） */
(function () {
  'use strict';
  var M = window.AEW03;
  var DATA = window.AEW_DATA;
  var IDX = M.buildIndex(DATA);
  var CRIT = {};
  DATA.meta.criteria.forEach(function (c) { CRIT[c.key] = c.zh; });
  var LEVEL_ZH = { all: '平台', school: '學校', teacher: '老師', class: '班級', practice: '練習' };
  var CHILD_ZH = { all: '學校', school: '老師', teacher: '班級', class: '練習' };
  var ADVICE = {
    task: '多讓學生用具體例子與細節支撐論點',
    complexity: '引導學生嘗試複句、連接詞與更多樣的句型',
    accuracy: '針對常見文法與拼字錯誤安排短時間的複習',
    pragmatics: '練習依照對象與情境調整語氣和用字'
  };
  var NS = 'http://www.w3.org/2000/svg';

  /* ---------- 格式 ---------- */
  function f1(v) { return v == null || isNaN(v) ? '—' : v.toFixed(1); }
  function sgn1(v) { return v == null ? '—' : (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(1); }
  function pc(v) { return v == null ? '—' : Math.round(v) + '%'; }
  function num(v) { return Number(v).toLocaleString('zh-TW'); }
  var ZD = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
  /* 87 → 八成七；報導式的比例寫法 */
  function cheng(p) {
    var r = Math.round(p);
    if (r >= 100) return '全部';
    if (r < 10) return '不到一成';
    var t = Math.floor(r / 10), u = r % 10;
    return ZD[t] + '成' + (u ? ZD[u] : '');
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function mk(v) { return '<mark>' + v + '</mark>'; }

  /* ---------- 路由 ---------- */
  function parseHash() {
    var m = location.hash.match(/^#\/(school|teacher|class|practice)\/(\d+)/);
    if (m && IDX.nodes[m[1]][+m[2]]) return { level: m[1], id: +m[2] };
    return { level: 'all', id: null };
  }
  function hrefOf(s) { return s.level === 'all' ? '#/' : '#/' + s.level + '/' + s.id; }

  /* ---------- SVG 小工具 ---------- */
  function svg(w, h, cls) {
    return '<svg class="' + (cls || '') + '" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="xMidYMid meet" role="img">';
  }

  /* ---------- 文字：標題與 AI 洞察 ---------- */
  function scopeLabel(scope) {
    if (scope.level === 'all') return '全平台';
    return M.nodeName(IDX, scope.level, scope.id);
  }

  function headline(scope, m) {
    if (m.completed === 0) return scopeLabel(scope) + '：前後測資料仍在累積中';
    var verb = m.delta >= 0 ? '進步到 ' : '變為 ';
    var tail = '英文平均從 ' + f1(m.pre) + ' 分' + verb + f1(m.post) + ' 分';
    if (scope.level === 'practice') return '完成「' + scopeLabel(scope) + '」後，學生' + tail;
    var who = scope.level === 'all' ? '三所學校的學生' : scopeLabel(scope) + '的學生';
    return who + '，' + tail;
  }

  function insight(scope, m, kids, studs) {
    var lv = scope.level, out = [];
    if (m.completed === 0) {
      return '<p>這個範圍目前有 ' + num(m.n) + ' 筆練習紀錄，但還沒有學生完成後測，因此暫時無法比較前後測。已開始練習的有 ' + num(m.inProgress) + ' 筆。</p>';
    }
    var unit = lv === 'practice' ? '位學生' : '人次';
    if (lv === 'all') {
      var tN = 0, cN = 0;
      DATA.schools.forEach(function (s) { tN += s.teachers.length; s.teachers.forEach(function (t) { cN += t.classes.length; }); });
      out.push('本學期共有 ' + DATA.schools.length + ' 所學校、' + tN + ' 位老師、' + cN + ' 個班級使用 AIEnglishWise，' + num(m.uniqueStudents) + ' 位學生累積 ' + num(m.n) + ' 筆練習紀錄，其中 ' + mk(pc(m.completionRate)) + ' 已完成前測、練習與後測。');
    } else if (lv === 'school') {
      var sc = IDX.nodes.school[scope.id];
      out.push(sc.name + '有 ' + sc.teachers.length + ' 位老師帶領 ' + num(m.uniqueStudents) + ' 位學生參與，共 ' + num(m.n) + ' 筆練習紀錄，完成率 ' + mk(pc(m.completionRate)) + '。');
    } else if (lv === 'teacher') {
      out.push(scopeLabel(scope) + '本學期在 ' + kids.length + ' 個班級指派練習，' + num(m.uniqueStudents) + ' 位學生共 ' + num(m.n) + ' 筆紀錄，完成率 ' + mk(pc(m.completionRate)) + '。');
    } else if (lv === 'class') {
      var c = IDX.nodes.class[scope.id];
      out.push(c.name + '的 ' + c.students.length + ' 位學生完成了 ' + c.practices.length + ' 份練習中的 ' + num(m.completed) + ' 筆（完成率 ' + mk(pc(m.completionRate)) + '）。');
    } else {
      var p = IDX.nodes.practice[scope.id];
      out.push('「' + p.title + '」是一份' + (p.skill === 'writing' ? '寫作' : '口說') + '練習，共 ' + p.activityCount + ' 個活動，' + p.startDate.slice(5).replace('-', '/') + ' 至 ' + p.endDate.slice(5).replace('-', '/') + ' 開放。' + num(m.n) + ' 位學生中有 ' + num(m.completed) + ' 位完成（' + mk(pc(m.completionRate)) + '）。');
    }

    out.push('完成前後測的學生，平均從 ' + f1(m.pre) + ' 分' + (m.delta >= 0 ? '提升到 ' : '變為 ') + mk(f1(m.post) + ' 分') + '，' + (m.delta >= 0 ? '進步' : '退步') + ' ' + Math.abs(m.pct).toFixed(0) + '%；' + mk(num(m.up) + ' ' + unit) + '（' + pc(m.upRate) + '）的 CEFR 等級至少升了一級。');

    if (m.best && m.weak) {
      var s = m.best.key === m.weak.key ?
        CRIT[m.best.key] + '進步最多（' + sgn1(m.best.delta) + ' 分），但後測平均 ' + f1(m.weak.post) + ' 分仍是四項中最低。' :
        '四項向度中，' + CRIT[m.best.key] + '進步最多（' + sgn1(m.best.delta) + ' 分）；' + CRIT[m.weak.key] + '後測平均 ' + f1(m.weak.post) + ' 分，是最值得加強的一項。';
      out.push(s);
    }

    var sc0 = m.scaffold[0], scL = m.scaffold[m.scaffold.length - 1];
    if (sc0 && scL && m.scaffold.length > 1) {
      var drop = sc0.avg - scL.avg;
      out.push(drop > 0 ?
        '學生需要的 AI 提示從第一個活動平均 ' + f1(sc0.avg) + ' 個，降到第 ' + scL.activity + ' 個活動的 ' + mk(f1(scL.avg) + ' 個') + '，越寫越不需要協助。' :
        '目前每個活動平均仍需要約 ' + f1(scL.avg) + ' 個 AI 提示，提示用量尚未明顯下降。');
    }

    if (kids && kids.length > 1) {
      var valid = kids.filter(function (k) { return k.m.completed > 0; });
      if (valid.length > 1) {
        var top = valid.slice().sort(function (a, b) { return b.m.delta - a.m.delta; })[0];
        var lowC = valid.slice().sort(function (a, b) { return a.m.completionRate - b.m.completionRate; })[0];
        var t = '各' + CHILD_ZH[lv] + '中，' + top.name + '進步幅度最大（' + sgn1(top.m.delta) + ' 分）';
        if (lowC !== top && lowC.m.completionRate < m.completionRate - 3) t += '；' + lowC.name + '完成率 ' + pc(lowC.m.completionRate) + '，可優先追蹤未完成的學生';
        out.push(t + '。');
      }
    }
    if (studs && studs.length) {
      var ds = studs.filter(function (s) { return s.delta != null; }).sort(function (a, b) { return b.delta - a.delta; });
      var notDone = studs.filter(function (s) { return s.completed < s.total; }).length;
      if (ds.length) out.push('進步最多的是 ' + ds[0].name + '（' + f1(ds[0].pre) + ' → ' + f1(ds[0].post) + ' 分）' + (notDone ? '；另有 ' + notDone + ' 位學生尚有練習未完成。' : '；所有學生都已完成。'));
    }
    if (m.weak) out.push('建議下一階段' + ADVICE[m.weak.key] + '。');
    return '<p>' + out.join('') + '</p>';
  }

  /* ---------- 圖表 ---------- */
  function heroSlope(m) {
    var W = 520, H = 300, pad = 18;
    var y = function (v) { return pad + (5 - v) / 5 * (H - pad * 2); };
    var g = svg(W, H, 'slope');
    for (var i = 0; i <= 5; i++) {
      g += '<line x1="0" x2="' + W + '" y1="' + y(i) + '" y2="' + y(i) + '" class="grid"/>';
      g += '<text x="' + (W / 2) + '" y="' + (y(i) - 5) + '" class="tick" text-anchor="middle">' + i + ' 分</text>';
    }
    if (m.pre != null) {
      var y0 = y(m.pre), y1 = y(m.post);
      g += '<path d="M8,' + y0 + ' L' + (W - 8) + ',' + y0 + ' L' + (W - 8) + ',' + y1 + ' Z" class="slope-fill"/>';
      g += '<line x1="8" y1="' + y0 + '" x2="' + (W - 8) + '" y2="' + y1 + '" class="slope-line" pathLength="1"/>';
      g += '<circle cx="8" cy="' + y0 + '" r="7" class="dot-pre"/><circle cx="' + (W - 8) + '" cy="' + y1 + '" r="8" class="dot-post"/>';
    }
    return g + '</svg>';
  }

  function waffle(m) {
    var parts = [m.completed, m.inProgress, m.notStarted], tot = m.n || 1;
    var raw = parts.map(function (v) { return v / tot * 100; });
    var cells = raw.map(Math.floor);
    var left = 100 - cells.reduce(function (a, b) { return a + b; }, 0);
    raw.map(function (v, i) { return { i: i, r: v - Math.floor(v) }; }).sort(function (a, b) { return b.r - a.r; })
      .slice(0, left).forEach(function (o) { cells[o.i]++; });
    var cls = ['w-done', 'w-ip', 'w-ns'], h = '<div class="waffle" aria-hidden="true">';
    var k = 0;
    cells.forEach(function (c, i) { for (var j = 0; j < c; j++) { h += '<i class="' + cls[i] + '" style="--k:' + k + '"></i>'; k++; } });
    return h + '</div>';
  }

  function sankey(m) {
    var B = M.BANDS, W = 1000, H = 440, nw = 16, gap = 10, minH = 22, top = 14, lx = 150, rx = W - 150 - nw;
    var tot = m.completed || 1;
    var k = (H - top - (gap + minH) * 6) / tot;
    function stack(arr) { var y = top, o = []; arr.forEach(function (v) { o.push(y); y += Math.max(v * k, minH) + gap; }); return o; }
    var ly = stack(m.cefrPre), ry = stack(m.cefrPost);
    var lo = ly.slice(), ro = ry.slice();
    var g = svg(W, H + 14, 'sankey');
    var mid = (lx + nw + rx) / 2;
    for (var i = 0; i < 6; i++) {
      for (var j = 0; j < 6; j++) {
        var v = m.flow[i][j]; if (!v) continue;
        var h = v * k, y0 = lo[i], y1 = ro[j];
        lo[i] += h; ro[j] += h;
        var c = j > i ? 'rb-up' : (j === i ? 'rb-same' : 'rb-down');
        g += '<path class="rb ' + c + '" d="M' + (lx + nw) + ',' + y0 + ' C' + mid + ',' + y0 + ' ' + mid + ',' + y1 + ' ' + rx + ',' + y1 +
          ' L' + rx + ',' + (y1 + h) + ' C' + mid + ',' + (y1 + h) + ' ' + mid + ',' + (y0 + h) + ' ' + (lx + nw) + ',' + (y0 + h) + ' Z"><title>' +
          B[i] + ' → ' + B[j] + '：' + v + ' 人次</title></path>';
      }
    }
    for (i = 0; i < 6; i++) {
      var hl = m.cefrPre[i] * k, hr = m.cefrPost[i] * k;
      g += '<rect x="' + lx + '" y="' + ly[i] + '" width="' + nw + '" height="' + Math.max(hl, 1) + '" class="nd-pre"/>';
      g += '<rect x="' + rx + '" y="' + ry[i] + '" width="' + nw + '" height="' + Math.max(hr, 1) + '" class="nd-post"/>';
      g += '<text x="' + (lx - 12) + '" y="' + (ly[i] + hl / 2 + 5) + '" text-anchor="end" class="nd-l"><tspan class="b">' + B[i] + '</tspan>  ' + m.cefrPre[i] + '</text>';
      g += '<text x="' + (rx + nw + 12) + '" y="' + (ry[i] + hr / 2 + 5) + '" class="nd-l">' + m.cefrPost[i] + '  <tspan class="b">' + B[i] + '</tspan></text>';
    }
    g += '<text x="' + (lx + nw / 2) + '" y="' + (H + 12) + '" text-anchor="middle" class="tick">前測</text>';
    g += '<text x="' + (rx + nw / 2) + '" y="' + (H + 12) + '" text-anchor="middle" class="tick">後測</text>';
    return g + '</svg>';
  }

  function cefrBars(m) {
    var max = Math.max.apply(null, m.cefrPre.concat(m.cefrPost).concat([1]));
    var h = '<table class="cefr-t"><thead><tr><th>等級</th><th>前測</th><th>後測</th><th>增減</th></tr></thead><tbody>';
    M.BANDS.forEach(function (b, i) {
      var a = m.cefrPre[i], c = m.cefrPost[i], d = c - a;
      h += '<tr><th>' + b + '</th><td><span class="hb pre" style="width:' + (a / max * 100) + '%"></span><span class="v">' + a + '</span></td>' +
        '<td><span class="hb post" style="width:' + (c / max * 100) + '%"></span><span class="v">' + c + '</span></td>' +
        '<td class="' + (d > 0 ? 'pos' : d < 0 ? 'neg' : '') + '">' + (d > 0 ? '+' : d < 0 ? '−' : '') + Math.abs(d) + '</td></tr>';
    });
    return h + '</tbody></table>';
  }

  function dumbbells(m) {
    var vals = [];
    m.crit.forEach(function (c) { vals.push(c.pre, c.post); });
    var lo = Math.max(0, Math.floor(Math.min.apply(null, vals) * 2 - 1) / 2);
    var hi = Math.min(5, Math.ceil(Math.max.apply(null, vals) * 2 + 1) / 2);
    var W = 1000, L = 170, R = 110, row = 74, H = row * 4 + 36;
    var x = function (v) { return L + (v - lo) / (hi - lo) * (W - L - R); };
    var g = svg(W, H, 'dumb');
    for (var t = lo; t <= hi + 1e-9; t += 0.5) {
      g += '<line x1="' + x(t) + '" x2="' + x(t) + '" y1="10" y2="' + (H - 26) + '" class="grid"/>';
      g += '<text x="' + x(t) + '" y="' + (H - 6) + '" text-anchor="middle" class="tick">' + t.toFixed(1) + '</text>';
    }
    m.crit.forEach(function (c, i) {
      var cy = 20 + row * i + row / 2 - 8;
      var isBest = m.best && c.key === m.best.key, isWeak = m.weak && c.key === m.weak.key;
      g += '<text x="0" y="' + (cy + 6) + '" class="db-l">' + CRIT[c.key] + '</text>';
      if (isBest || isWeak) g += '<text x="0" y="' + (cy + 26) + '" class="db-tag ' + (isBest ? 'best' : 'weak') + '">' + (isBest && isWeak ? '進步最多，仍待加強' : isBest ? '進步最多' : '最需加強') + '</text>';
      g += '<line x1="' + x(c.pre) + '" x2="' + x(c.post) + '" y1="' + cy + '" y2="' + cy + '" class="db-bar"/>';
      g += '<circle cx="' + x(c.pre) + '" cy="' + cy + '" r="8" class="dot-pre"/><circle cx="' + x(c.post) + '" cy="' + cy + '" r="9" class="dot-post"/>';
      g += '<text x="' + (x(c.pre) - 14) + '" y="' + (cy + 5) + '" text-anchor="end" class="db-v pre">' + f1(c.pre) + '</text>';
      g += '<text x="' + (x(c.post) + 15) + '" y="' + (cy + 5) + '" class="db-v post">' + f1(c.post) + '</text>';
      g += '<text x="' + W + '" y="' + (cy + 6) + '" text-anchor="end" class="db-d">' + sgn1(c.delta) + '</text>';
    });
    return g + '</svg>';
  }

  function scaffoldChart(m) {
    var s = m.scaffold;
    var W = 1000, H = 320, L = 50, R = 56, T = 34, Bm = 46;
    var mn = s.length ? Math.min.apply(null, s.map(function (p) { return p.avg; })) : 0;
    var lo = Math.max(0, Math.floor(mn * 2) / 2 - 0.5);
    var x = function (i) { return L + (s.length > 1 ? i / (s.length - 1) : 0.5) * (W - L - R); };
    var y = function (v) { return T + (4 - v) / (4 - lo) * (H - T - Bm); };
    var g = svg(W, H, 'scaf');
    for (var v = lo; v <= 4 + 1e-9; v += 0.5) {
      g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '" class="grid"/>';
      g += '<text x="' + (L - 12) + '" y="' + (y(v) + 5) + '" text-anchor="end" class="tick">' + v.toFixed(1) + '</text>';
    }
    if (!s.length) return g + '</svg>';
    var line = s.map(function (p, i) { return (i ? 'L' : 'M') + x(i) + ',' + y(p.avg); }).join(' ');
    g += '<path d="' + line + ' L' + x(s.length - 1) + ',' + y(lo) + ' L' + x(0) + ',' + y(lo) + ' Z" class="area"/>';
    g += '<path d="' + line + '" class="sline"/>';
    s.forEach(function (p, i) {
      g += '<circle cx="' + x(i) + '" cy="' + y(p.avg) + '" r="6" class="dot-post"><title>第 ' + p.activity + ' 個活動：平均 ' + f1(p.avg) + ' 個提示（n = ' + p.n + '）</title></circle>';
      g += '<text x="' + x(i) + '" y="' + (H - 18) + '" text-anchor="middle" class="tick">第 ' + p.activity + ' 個活動</text>';
      if (i === 0 || i === s.length - 1) g += '<text x="' + x(i) + '" y="' + (y(p.avg) - 16) + '" text-anchor="middle" class="ann">' + f1(p.avg) + ' 個</text>';
    });
    return g + '</svg>';
  }

  function scatter(m) {
    var pts = m.points, W = 520, H = 520, P = 46;
    var all = []; pts.forEach(function (p) { all.push(p.pre, p.post); });
    var lo = all.length ? Math.max(0, Math.floor(Math.min.apply(null, all) * 2) / 2) : 0;
    var hi = all.length ? Math.min(5, Math.ceil(Math.max.apply(null, all) * 2) / 2) : 5;
    if (hi - lo < 1) { hi = Math.min(5, lo + 1); }
    var sx = function (v) { return P + (v - lo) / (hi - lo) * (W - P - 12); };
    var sy = function (v) { return H - P - (v - lo) / (hi - lo) * (H - P - 12); };
    var g = svg(W, H, 'scatter');
    for (var t = lo; t <= hi + 1e-9; t += 0.5) {
      g += '<line x1="' + sx(t) + '" x2="' + sx(t) + '" y1="12" y2="' + (H - P) + '" class="grid"/><line x1="' + P + '" x2="' + (W - 12) + '" y1="' + sy(t) + '" y2="' + sy(t) + '" class="grid"/>';
      g += '<text x="' + sx(t) + '" y="' + (H - P + 20) + '" text-anchor="middle" class="tick">' + t.toFixed(1) + '</text><text x="' + (P - 8) + '" y="' + (sy(t) + 4) + '" text-anchor="end" class="tick">' + t.toFixed(1) + '</text>';
    }
    g += '<path d="M' + sx(lo) + ',' + sy(lo) + ' L' + sx(hi) + ',' + sy(hi) + ' L' + sx(lo) + ',' + sy(hi) + ' Z" class="above"/>';
    g += '<line x1="' + sx(lo) + '" y1="' + sy(lo) + '" x2="' + sx(hi) + '" y2="' + sy(hi) + '" class="diag"/>';
    g += '<text x="' + (sx(lo) + 14) + '" y="' + (sy(hi) + 26) + '" class="ann-s">對角線以上＝後測高於前測</text>';
    var r = pts.length > 800 ? 2.4 : pts.length > 150 ? 3.4 : 5;
    pts.forEach(function (p, i) {
      var j = ((i * 9301 + 49297) % 233280) / 233280 - 0.5, j2 = ((i * 4271 + 1237) % 10007) / 10007 - 0.5;
      g += '<circle cx="' + (sx(p.pre) + j * 5).toFixed(1) + '" cy="' + (sy(p.post) + j2 * 5).toFixed(1) + '" r="' + r + '" class="' + (p.post > p.pre ? 'sp-up' : 'sp-no') + '"><title>' + esc(p.name) + '：' + f1(p.pre) + ' → ' + f1(p.post) + '</title></circle>';
    });
    g += '<text x="' + ((W + P) / 2) + '" y="' + (H - 6) + '" text-anchor="middle" class="ax">前測分數</text>';
    g += '<text transform="translate(12,' + ((H - P) / 2) + ') rotate(-90)" text-anchor="middle" class="ax">後測分數</text>';
    return g + '</svg>';
  }

  function miniDumb(pre, post, lo, hi) {
    if (pre == null) return '<span class="muted">尚無後測</span>';
    var W = 180, H = 22, x = function (v) { return 6 + (v - lo) / (hi - lo) * (W - 12); };
    return '<svg class="mini" viewBox="0 0 ' + W + ' ' + H + '"><line x1="' + x(pre) + '" x2="' + x(post) + '" y1="11" y2="11" class="db-bar"/><circle cx="' + x(pre) + '" cy="11" r="4.5" class="dot-pre"/><circle cx="' + x(post) + '" cy="11" r="5" class="dot-post"/></svg>';
  }

  /* ---------- 區塊 ---------- */
  function section(id, title, dek, body, source, wide) {
    return '<section class="sec' + (wide ? ' wide' : '') + '" id="' + id + '"><h2>' + title + '</h2>' + (dek ? '<p class="dek">' + dek + '</p>' : '') +
      '<div class="fig">' + body + '</div>' + (source ? '<p class="src">' + source + '</p>' : '') + '</section>';
  }

  function compareSection(scope, kids, m) {
    var valid = kids.filter(function (k) { return k.m.completed > 0; });
    var sorted = kids.slice().sort(function (a, b) { return (b.m.delta || -9) - (a.m.delta || -9); });
    var vals = []; valid.forEach(function (k) { vals.push(k.m.pre, k.m.post); });
    var lo = vals.length ? Math.floor(Math.min.apply(null, vals) * 2 - 0.5) / 2 : 0, hi = vals.length ? Math.ceil(Math.max.apply(null, vals) * 2 + 0.5) / 2 : 5;
    var what = CHILD_ZH[scope.level];
    var q = { all: '哪一所學校進步最多？', school: '哪一位老師的學生進步最多？', teacher: '哪一個班級進步最多？', class: '哪一份練習帶來最多進步？' }[scope.level];
    var top = sorted[0];
    var dek = top && top.m.completed ? top.name + '以 ' + sgn1(top.m.delta) + ' 分居首。點選任一列，查看該' + what + '的完整成果。' : '點選任一列查看細節。';
    var h = '<table class="cmp"><thead><tr><th>' + what + '</th><th class="r">紀錄</th><th>完成率</th><th>前測 → 後測</th><th class="r">進步</th><th class="r">CEFR 升級</th></tr></thead><tbody>';
    sorted.forEach(function (k, i) {
      h += '<tr tabindex="0" data-href="' + hrefOf(k) + '"><td><a href="' + hrefOf(k) + '" class="nm">' + esc(k.name) + '</a><span class="sub">' + esc(k.sub) + '</span></td>' +
        '<td class="r num">' + num(k.m.n) + '</td>' +
        '<td><span class="cbar"><i style="width:' + (k.m.completionRate || 0) + '%"></i></span><span class="num">' + pc(k.m.completionRate) + '</span></td>' +
        '<td><div class="pp">' + miniDumb(k.m.pre, k.m.post, lo, hi) + '<span class="num">' + f1(k.m.pre) + ' → <b>' + f1(k.m.post) + '</b></span></div></td>' +
        '<td class="r num big">' + sgn1(k.m.delta) + '</td><td class="r num">' + pc(k.m.upRate) + '</td></tr>';
    });
    h += '</tbody></table>';
    return section('compare', q, dek, h, '依進步幅度排序；前後測與 CEFR 只計入已完成的紀錄。', true);
  }

  var studentSort = 'delta';
  function studentSection(scope, studs) {
    var isP = scope.level === 'practice';
    var list = studs.slice();
    var cmp = {
      delta: function (a, b) { return (b.delta == null ? -9 : b.delta) - (a.delta == null ? -9 : a.delta); },
      post: function (a, b) { return (b.post == null ? -9 : b.post) - (a.post == null ? -9 : a.post); },
      name: function (a, b) { return a.name.localeCompare(b.name, 'zh-TW'); }
    }[studentSort];
    list.sort(cmp);
    var vals = []; list.forEach(function (s) { if (s.pre != null) vals.push(s.pre, s.post); });
    var lo = vals.length ? Math.floor(Math.min.apply(null, vals) * 2) / 2 : 0, hi = vals.length ? Math.ceil(Math.max.apply(null, vals) * 2) / 2 : 5;
    if (hi - lo < 1) hi = lo + 1;
    var h = '<div class="sorter" role="group" aria-label="排序">排序：' +
      [['delta', '進步幅度'], ['post', '後測分數'], ['name', '姓名']].map(function (o) {
        return '<button type="button" data-sort="' + o[0] + '" aria-pressed="' + (studentSort === o[0]) + '">' + o[1] + '</button>';
      }).join('') + '</div>';
    h += '<table class="stu"><thead><tr><th>學生</th><th>' + (isP ? '狀態' : '完成練習') + '</th><th>前測 → 後測</th><th class="r">前測</th><th class="r">後測</th><th class="r">進步</th><th>CEFR</th><th class="r">投入時間</th></tr></thead><tbody>';
    list.forEach(function (s) {
      var status;
      if (isP) status = s.status === 'completed' ? '<span class="st ok">已完成</span>' : s.status === 'in_progress' ? '<span class="st ip">進行中 ' + s.activitiesDone + '/' + s.activityCount + '</span>' : '<span class="st ns">未開始</span>';
      else status = '<span class="st ' + (s.completed === s.total ? 'ok' : 'ip') + '">' + s.completed + ' / ' + s.total + ' 份</span>';
      var cefr = s.cefrFrom && s.cefrTo ? (s.cefrFrom === s.cefrTo ? s.cefrFrom + ' <span class="muted">持平</span>' :
        s.cefrFrom + ' → <b class="' + (M.BANDS.indexOf(s.cefrTo) > M.BANDS.indexOf(s.cefrFrom) ? 'pos' : 'neg') + '">' + s.cefrTo + '</b>') : (s.cefrFrom ? s.cefrFrom + ' <span class="muted">→ ？</span>' : '<span class="muted">—</span>');
      h += '<tr><td class="nm">' + esc(s.name) + '</td><td>' + status + '</td><td>' + miniDumb(s.pre, s.post, lo, hi) + '</td><td class="r num">' + f1(s.pre) + '</td><td class="r num"><b>' + f1(s.post) + '</b></td><td class="r num ' + (s.delta > 0 ? 'pos' : s.delta < 0 ? 'neg' : '') + '">' + sgn1(s.delta) + '</td><td>' + cefr + '</td><td class="r num">' + s.minutes + ' 分鐘</td></tr>';
    });
    h += '</tbody></table>';
    var title = isP ? '每一位學生的前測與後測' : '全班學生這學期的變化';
    var dek = isP ? '列出這份練習的所有學生。未完成後測的學生不列入平均。' : '每位學生的分數為他已完成練習的平均；CEFR 為第一份練習的前測到最近一份練習的後測。';
    return section('students', title, dek, h, '共 ' + list.length + ' 位學生。', true);
  }

  /* ---------- 主畫面 ---------- */
  var current = null;
  function render() {
    var scope = parseHash();
    current = scope;
    var recs = M.recsFor(IDX, scope);
    var m = M.compute(recs);
    var kids = scope.level === 'practice' ? [] : M.childrenOf(IDX, scope);
    var studs = (scope.level === 'class' || scope.level === 'practice') ? M.studentsOf(IDX, scope) : null;

    /* 頂部：麵包屑與切換 */
    var path = M.pathOf(IDX, scope);
    document.getElementById('crumbs').innerHTML = path.map(function (p, i) {
      var name = M.nodeName(IDX, p.level, p.id);
      return i === path.length - 1 ? '<span aria-current="page">' + esc(name) + '</span>' : '<a href="' + hrefOf(p) + '">' + esc(name) + '</a>';
    }).join('<span class="sep">／</span>');
    var jump = document.getElementById('jump');
    if (kids.length) {
      jump.hidden = false;
      jump.innerHTML = '<option value="">前往' + CHILD_ZH[scope.level] + '…</option>' + kids.map(function (k) { return '<option value="' + hrefOf(k) + '">' + esc(k.name) + '</option>'; }).join('');
    } else { jump.hidden = true; jump.innerHTML = ''; }

    var p = scope.level === 'practice' ? IDX.nodes.practice[scope.id] : null;
    var meta = LEVEL_ZH[scope.level] + '成果報告　' + DATA.meta.term + (p ? '　' + (p.skill === 'writing' ? '寫作' : '口說') + '練習・' + p.genre : '');

    var h = '';
    h += '<header class="mast"><p class="meta">' + meta + '</p><h1>' + esc(headline(scope, m)).replace(/(後，|，)/, '$1<br>') + '</h1>' +
      '<div class="lede"><span class="ai-tag">AI 洞察</span>' + insight(scope, m, kids, studs) + '</div></header>';

    /* 主圖：前測 → 後測 */
    h += '<section class="hero" aria-label="前測與後測平均">' +
      '<div class="hn pre"><span class="big">' + f1(m.pre) + '</span><span class="cap">前測平均</span></div>' +
      '<div class="hs">' + heroSlope(m) + '</div>' +
      '<div class="hn post"><span class="big">' + f1(m.post) + '</span><span class="cap">後測平均</span></div>' +
      '<p class="hero-src">滿分 5 分，四項向度平均。n = ' + num(m.completed) + ' 筆已完成前後測的紀錄。</p></section>';

    h += '<section class="facts"><dl>' +
      '<div><dt>平均進步</dt><dd>' + sgn1(m.delta) + '<small> 分</small></dd></div>' +
      '<div><dt>成長幅度</dt><dd>' + (m.pct == null ? '—' : (m.pct >= 0 ? '+' : '−') + Math.abs(Math.round(m.pct)) + '<small>%</small>') + '</dd></div>' +
      '<div><dt>CEFR 至少升一級</dt><dd>' + num(m.up) + '<small> ' + (scope.level === 'practice' ? '人' : '人次') + '・' + pc(m.upRate) + '</small></dd></div>' +
      '<div><dt>後測高於前測</dt><dd>' + pc(m.improvedRate) + '</dd></div>' +
      '<div><dt>平均投入時間</dt><dd>' + (m.minutes == null ? '—' : Math.round(m.minutes)) + '<small> 分鐘</small></dd></div>' +
      '</dl></section>';

    /* 完成情況 */
    var compTitle = m.n ? (cheng(m.completionRate) + (scope.level === 'practice' ? '的學生完成了整份練習' : '的練習已全部完成')) : '尚無練習紀錄';
    var compBody = '<div class="comp">' + waffle(m) + '<ul class="legend">' +
      '<li><i class="w-done"></i><b>' + num(m.completed) + '</b> 已完成<span>' + pc(m.completionRate) + '</span></li>' +
      '<li><i class="w-ip"></i><b>' + num(m.inProgress) + '</b> 進行中<span>' + pc(m.n ? m.inProgress / m.n * 100 : null) + '</span></li>' +
      '<li><i class="w-ns"></i><b>' + num(m.notStarted) + '</b> 未開始<span>' + pc(m.n ? m.notStarted / m.n * 100 : null) + '</span></li>' +
      '<li class="tot">共 ' + num(m.n) + ' 筆參與紀錄，' + num(m.uniqueStudents) + ' 位不重複學生</li></ul></div>';
    h += section('completion', compTitle, '每一格代表 1% 的參與紀錄。一位學生在多份練習中各算一筆。', compBody, '完成＝做完前測、所有練習活動與後測。');

    /* CEFR */
    if (m.completed) {
      h += section('cefr', cheng(m.upRate) + '的' + (scope.level === 'practice' ? '學生' : '紀錄') + '，CEFR 等級至少升了一級',
        '左邊是前測時的等級，右邊是後測。深藍色的流向代表升級，灰色為持平' + (m.down ? '，紅色為下降' : '') + '。共 ' + num(m.up) + ' 升級、' + num(m.same) + ' 持平、' + num(m.down) + ' 下降。',
        '<div class="cefr-wrap">' + sankey(m) + cefrBars(m) + '</div>', 'CEFR 等級取自每筆紀錄的評量結果，未由分數換算。n = ' + num(m.completed) + '。', true);

      /* 四項向度 */
      var ct = m.best.key === m.weak.key ? CRIT[m.best.key] + '進步最多，但仍是最弱的一環' : CRIT[m.best.key] + '進步最多，' + CRIT[m.weak.key] + '是下一步的重點';
      h += section('criteria', ct, '灰點是前測平均，藍點是後測平均，右側為變化量。「最需加強」指後測平均最低的向度。', dumbbells(m), '四項向度各以 0–5 分評分。n = ' + num(m.completed) + '。', true);
    }

    /* 鷹架 */
    var s0 = m.scaffold[0], sL = m.scaffold[m.scaffold.length - 1];
    if (s0) {
      var st = sL && sL.avg < s0.avg ? '需要的 AI 提示，從 ' + f1(s0.avg) + ' 個降到 ' + f1(sL.avg) + ' 個' : '每個活動平均需要 ' + f1(sL.avg) + ' 個 AI 提示';
      h += section('scaffold', st, '鷹架是系統在學生卡關時給的提示，每個活動最多 4 個。曲線往下，代表學生越來越能獨立完成。', scaffoldChart(m),
        '縱軸為每個活動平均提示數' + (m.scaffold.length ? '（自 ' + Math.max(0, Math.floor(Math.min.apply(null, m.scaffold.map(function (p) { return p.avg; })) * 2) / 2 - 0.5).toFixed(1) + ' 起，上限 4）' : '') + '。包含已完成與進行中的紀錄，各活動樣本數：' + m.scaffold.map(function (p) { return p.n; }).join('、') + '。', true);
    }

    /* 散點 */
    if (m.completed) {
      h += section('scatter', cheng(m.improvedRate) + '的' + (scope.level === 'practice' ? '學生' : '紀錄') + '後測分數高於前測',
        '每一點是一筆完成的紀錄。點落在對角線上方，表示後測比前測好；離對角線越遠，進步越多。',
        '<div class="sc-wrap">' + scatter(m) + '<div class="sc-note"><p class="kn">' + pc(m.improvedRate) + '</p><p>的' + (scope.level === 'practice' ? '學生' : '紀錄') + '後測高於前測（' + num(m.improved) + ' / ' + num(m.completed) + '）。</p>' +
        (m.skillDelta.nW && m.skillDelta.nS ? '<p class="sk">寫作練習平均進步 <b>' + sgn1(m.skillDelta.writing) + '</b> 分（n = ' + num(m.skillDelta.nW) + '），口說練習平均進步 <b>' + sgn1(m.skillDelta.speaking) + '</b> 分（n = ' + num(m.skillDelta.nS) + '）。</p>' : '') +
        '</div></div>', null, true);
    }

    if (kids.length) h += compareSection(scope, kids, m);
    if (studs) h += studentSection(scope, studs);

    h += '<footer class="foot"><p><b>計算方式</b>　前後測比較只納入已完成（同時有前測與後測）的紀錄；每筆紀錄的分數為內容發展、語言複雜度、語言準確度、語用適切性四項平均。參與人數以紀錄計，一位學生在多份練習中各算一筆。分數取到小數點一位，百分比取整數。AI 洞察依本頁數據自動產生。</p>' +
      '<p class="demo">示範資料，非真實學生成績。　AIEnglishWise　' + esc(DATA.meta.term) + '</p></footer>';

    var main = document.getElementById('report');
    main.innerHTML = h;
    main.classList.remove('play'); void main.offsetWidth; main.classList.add('play');
    document.title = scopeLabel(scope) + '｜AIEnglishWise 學習成果報告';
  }

  /* ---------- 事件 ---------- */
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-sort]');
    if (b) { studentSort = b.getAttribute('data-sort'); var y = window.scrollY; render(); window.scrollTo(0, y); return; }
    var tr = e.target.closest('tr[data-href]');
    if (tr && !e.target.closest('a')) location.hash = tr.getAttribute('data-href');
  });
  document.addEventListener('keydown', function (e) {
    var tr = e.target.closest && e.target.closest('tr[data-href]');
    if (tr && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); location.hash = tr.getAttribute('data-href'); }
  });
  document.getElementById('jump').addEventListener('change', function (e) { if (e.target.value) location.hash = e.target.value; });
  window.addEventListener('hashchange', function () { render(); window.scrollTo(0, 0); });
  render();
})();
