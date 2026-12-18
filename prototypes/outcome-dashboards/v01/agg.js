/* AIEnglishWise 成果儀表板 V01 — 資料彙整（無 DOM 依賴，可於 node vm 測試） */
(function (root) {
  'use strict';
  var CRIT = ['task', 'complexity', 'accuracy', 'pragmatics'];
  var BANDS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

  function mean(a) { if (!a.length) return NaN; var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return s / a.length; }
  function score(o) { return (o.task + o.complexity + o.accuracy + o.pragmatics) / 4; }
  function r1(x) { return isFinite(x) ? Math.round(x * 10) / 10 : NaN; }
  function pct(x) { return isFinite(x) ? Math.round(x * 100) : NaN; }

  /* ---------- 階層樹 ---------- */
  function buildTree(D) {
    var crit = {};
    D.meta.criteria.forEach(function (c) { crit[c.key] = c.zh; });
    var map = {};
    var rootNode = { type: 'all', key: 'all', name: '全部學校', short: '全部學校', parent: null, children: [], records: [] };
    map.all = rootNode;
    D.schools.forEach(function (s) {
      var sn = { type: 'school', key: 'all/s' + s.id, name: s.name, short: s.name.replace(/^(臺北市立|新北市立|臺中市私立|臺中市立|.{2}市[立私]立?)/, ''), meta: s, parent: rootNode, children: [], records: [] };
      map[sn.key] = sn; rootNode.children.push(sn);
      s.teachers.forEach(function (t) {
        var tn = { type: 'teacher', key: sn.key + '/t' + t.id, name: t.name, short: t.name, meta: t, parent: sn, children: [], records: [] };
        map[tn.key] = tn; sn.children.push(tn);
        t.classes.forEach(function (c) {
          var stu = {};
          c.students.forEach(function (x) { stu[x.id] = x.name; });
          var cn = { type: 'class', key: tn.key + '/c' + c.id, name: c.name, short: c.name, meta: c, parent: tn, children: [], records: [], students: c.students };
          map[cn.key] = cn; tn.children.push(cn);
          c.practices.forEach(function (p) {
            var pn = { type: 'practice', key: cn.key + '/p' + p.id, name: p.title, short: p.title, meta: p, parent: cn, children: [], records: [] };
            map[pn.key] = pn; cn.children.push(pn);
            p.results.forEach(function (r) {
              var rec = { r: r, studentId: r.studentId, studentName: stu[r.studentId] || ('學生 ' + r.studentId), practice: p, cls: c, teacher: t, school: s };
              pn.records.push(rec); cn.records.push(rec); tn.records.push(rec); sn.records.push(rec); rootNode.records.push(rec);
            });
          });
        });
      });
    });
    return { root: rootNode, map: map, critZh: crit };
  }

  /* ---------- 單層彙整 ---------- */
  function aggregate(records) {
    var A = { n: records.length, completed: 0, inProgress: 0, notStarted: 0 };
    var students = {}, preS = [], postS = [], crit = {}, minutes = [];
    CRIT.forEach(function (k) { crit[k] = { pre: [], post: [] }; });
    var preC = BANDS.map(function () { return 0; }), postC = preC.slice();
    var flow = BANDS.map(function () { return BANDS.map(function () { return 0; }); });
    var up = 0, same = 0, down = 0, up2 = 0;
    var scaf = [];
    var pairs = [];
    records.forEach(function (rec) {
      var r = rec.r;
      students[rec.studentId] = 1;
      if (r.status === 'completed') A.completed++;
      else if (r.status === 'in_progress') A.inProgress++;
      else A.notStarted++;
      (r.scaffoldsPerActivity || []).forEach(function (v, i) {
        if (!scaf[i]) scaf[i] = { sum: 0, n: 0 };
        scaf[i].sum += v; scaf[i].n++;
      });
      if (r.status === 'completed' && r.pre && r.post) {
        var a = score(r.pre), b = score(r.post);
        preS.push(a); postS.push(b); pairs.push([a, b]);
        CRIT.forEach(function (k) { crit[k].pre.push(r.pre[k]); crit[k].post.push(r.post[k]); });
        var i = BANDS.indexOf(r.pre.cefr), j = BANDS.indexOf(r.post.cefr);
        if (i >= 0 && j >= 0) {
          preC[i]++; postC[j]++; flow[i][j]++;
          if (j > i) up++; else if (j === i) same++; else down++;
          if (j - i >= 2) up2++;
        }
        if (r.minutesSpent) minutes.push(r.minutesSpent);
      }
    });
    A.students = Object.keys(students).length;
    A.nPaired = preS.length;
    A.completionRate = A.n ? A.completed / A.n : NaN;
    A.pre = mean(preS); A.post = mean(postS);
    A.delta = A.post - A.pre;
    A.deltaPct = A.pre ? A.delta / A.pre : NaN;
    A.criteria = CRIT.map(function (k) {
      var p = mean(crit[k].pre), q = mean(crit[k].post);
      return { key: k, pre: p, post: q, delta: q - p };
    });
    var valid = A.criteria.filter(function (c) { return isFinite(c.delta); });
    A.bestCrit = valid.slice().sort(function (x, y) { return y.delta - x.delta; })[0] || null;
    A.weakCrit = valid.slice().sort(function (x, y) { return x.post - y.post; })[0] || null;
    A.cefrPre = preC; A.cefrPost = postC; A.flow = flow;
    A.up = up; A.same = same; A.down = down; A.up2 = up2;
    A.upRate = A.nPaired ? up / A.nPaired : NaN;
    // 鷹架：只保留樣本數足夠的活動序位（≥ 該層有鷹架紀錄之 15%，至少 3 筆）
    var maxN = scaf.reduce(function (m, s) { return Math.max(m, s ? s.n : 0); }, 0);
    A.scaffold = [];
    for (var i = 0; i < scaf.length; i++) {
      if (!scaf[i] || scaf[i].n < Math.max(3, maxN * 0.15)) break;
      A.scaffold.push({ i: i + 1, avg: scaf[i].sum / scaf[i].n, n: scaf[i].n });
    }
    if (A.scaffold.length >= 2) {
      var f = A.scaffold[0].avg, l = A.scaffold[A.scaffold.length - 1].avg;
      A.scaffoldFirst = f; A.scaffoldLast = l; A.scaffoldDrop = f ? (f - l) / f : NaN;
    } else { A.scaffoldFirst = A.scaffoldLast = A.scaffoldDrop = NaN; }
    // 分數分布（0.5 分一格）
    A.hist = { pre: new Array(10).fill(0), post: new Array(10).fill(0) };
    preS.forEach(function (v) { A.hist.pre[Math.min(9, Math.floor(v / 0.5))]++; });
    postS.forEach(function (v) { A.hist.post[Math.min(9, Math.floor(v / 0.5))]++; });
    A.pairs = pairs;
    A.minutes = mean(minutes);
    return A;
  }

  /* ---------- 學生名單 ---------- */
  function studentRows(node) {
    if (node.type === 'practice') {
      return node.records.map(function (rec) {
        var r = rec.r, done = r.status === 'completed' && r.pre && r.post;
        var a = r.pre ? score(r.pre) : NaN, b = done ? score(r.post) : NaN;
        return {
          id: rec.studentId, name: rec.studentName, status: r.status,
          progress: (r.activitiesDone || 0) + '/' + (r.activityCount || node.meta.activityCount),
          pre: a, post: b, delta: done ? b - a : NaN,
          cefrPre: r.pre ? r.pre.cefr : null, cefrPost: done ? r.post.cefr : null,
          minutes: r.minutesSpent || 0
        };
      });
    }
    if (node.type === 'class') {
      var by = {};
      node.students.forEach(function (s) { by[s.id] = { id: s.id, name: s.name, recs: [] }; });
      node.records.forEach(function (rec) { if (by[rec.studentId]) by[rec.studentId].recs.push(rec); });
      return Object.keys(by).map(function (k) {
        var s = by[k];
        var comp = s.recs.filter(function (x) { return x.r.status === 'completed' && x.r.pre && x.r.post; });
        comp.sort(function (x, y) { return (x.r.preDate || '').localeCompare(y.r.preDate || ''); });
        var a = mean(comp.map(function (x) { return score(x.r.pre); }));
        var b = mean(comp.map(function (x) { return score(x.r.post); }));
        var any = s.recs.some(function (x) { return x.r.status !== 'not_started'; });
        return {
          id: s.id, name: s.name,
          status: comp.length === s.recs.length && comp.length ? 'completed' : (any ? 'in_progress' : 'not_started'),
          progress: comp.length + '/' + s.recs.length,
          pre: a, post: b, delta: b - a,
          cefrPre: comp.length ? comp[0].r.pre.cefr : null,
          cefrPost: comp.length ? comp[comp.length - 1].r.post.cefr : null,
          minutes: s.recs.reduce(function (m, x) { return m + (x.r.minutesSpent || 0); }, 0)
        };
      });
    }
    return [];
  }

  /* ---------- AI 洞察（規則模板） ---------- */
  var ADVICE = {
    task: '在練習前加入「提問清單」引導學生展開論點與細節',
    complexity: '提供連接詞與複句句型範例，鼓勵學生嘗試較長的句子',
    accuracy: '搭配 AI 文法回饋做「錯誤分類訂正」，聚焦時態與主詞動詞一致',
    pragmatics: '加入情境角色扮演，練習依對象調整語氣與用語'
  };
  var LEVEL_NOUN = { all: '平台', school: '本校', teacher: '本教師任教班級', class: '本班', practice: '本練習' };
  var CHILD_NOUN = { all: '學校', school: '教師', teacher: '班級', class: '練習' };

  function f1(x) { return isFinite(x) ? r1(x).toFixed(1) : '—'; }
  function nf(x) { return Number(x).toLocaleString('zh-TW'); }

  function insight(node, A, critZh, childAggs) {
    if (!A.n) return { text: '這一層目前沒有練習紀錄。', tags: [] };
    var p = [];
    var who = LEVEL_NOUN[node.type];
    var scope = node.type === 'practice' ? (who + '（' + (node.meta.skill === 'speaking' ? '口說' : '寫作') + '・' + node.meta.genre + '）') : who;
    p.push(scope + ' ' + nf(A.students) + ' 位學生、' + nf(A.n) + ' 筆練習紀錄中，' + pct(A.completionRate) + '% 已完成前後測。');
    if (A.nPaired) {
      p.push('完成者平均分數從 ' + f1(A.pre) + ' 提升到 ' + f1(A.post) + ' 分（' + (A.delta >= 0 ? '+' : '') + f1(A.delta) + ' 分，' + (A.deltaPct >= 0 ? '+' : '') + pct(A.deltaPct) + '%），' + pct(A.upRate) + '% 的紀錄 CEFR 至少升一級' + (A.up2 ? '，其中 ' + A.up2 + ' 筆跨升兩級以上' : '') + '。');
      if (A.bestCrit && A.weakCrit) {
        p.push('四項向度中「' + critZh[A.bestCrit.key] + '」進步最多（+' + f1(A.bestCrit.delta) + '）' +
          (A.weakCrit.key !== A.bestCrit.key ? '，「' + critZh[A.weakCrit.key] + '」後測平均 ' + f1(A.weakCrit.post) + ' 分，是最需加強的向度。' : '。'));
      }
    } else {
      p.push('目前尚無完成前後測的紀錄，完成後即可看到進步幅度。');
    }
    if (isFinite(A.scaffoldDrop) && A.scaffoldDrop > 0.05) {
      p.push('學生每個活動所需的 AI 鷹架從 ' + f1(A.scaffoldFirst) + ' 個降到 ' + f1(A.scaffoldLast) + ' 個（−' + pct(A.scaffoldDrop) + '%），越練越能獨立完成。');
    }
    if (childAggs && childAggs.length > 1) {
      var ranked = childAggs.filter(function (c) { return isFinite(c.A.delta) && c.A.nPaired >= 3; })
        .sort(function (x, y) { return y.A.delta - x.A.delta; });
      if (ranked.length > 1) {
        p.push('各' + CHILD_NOUN[node.type] + '中以「' + ranked[0].node.short + '」進步幅度最大（+' + f1(ranked[0].A.delta) + ' 分）。');
      }
    }
    if (node.type === 'class' || node.type === 'practice') {
      var rows = studentRows(node).filter(function (r) { return isFinite(r.delta); }).sort(function (x, y) { return y.delta - x.delta; });
      if (rows.length >= 3) p.push('進步最多的學生：' + rows.slice(0, 3).map(function (r) { return r.name + '（+' + f1(r.delta) + '）'; }).join('、') + '。');
    }
    var advice = [];
    if (A.weakCrit) advice.push(ADVICE[A.weakCrit.key]);
    var pending = A.inProgress + A.notStarted;
    if (A.completionRate < 0.9 && pending) advice.push('仍有 ' + A.inProgress + ' 筆進行中、' + A.notStarted + ' 筆未開始，可透過班級提醒推動完成');
    if (advice.length) p.push('建議：' + advice.join('；') + '。');
    var tags = [];
    if (A.bestCrit) tags.push({ k: 'best', t: '進步最多：' + critZh[A.bestCrit.key] });
    if (A.weakCrit) tags.push({ k: 'weak', t: '最需加強：' + critZh[A.weakCrit.key] });
    return { text: p.join(''), tags: tags };
  }

  root.AEW_AGG = { buildTree: buildTree, aggregate: aggregate, studentRows: studentRows, insight: insight, score: score, r1: r1, pct: pct, BANDS: BANDS, CRIT: CRIT };
})(typeof window !== 'undefined' ? window : this);
