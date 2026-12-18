/* AIEnglishWise 成果報告 v03 — 純計算模組（不碰 DOM，可在 node 測試） */
(function (root) {
  'use strict';

  var KEYS = ['task', 'complexity', 'accuracy', 'pragmatics'];
  var BANDS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
  var LEVELS = ['all', 'school', 'teacher', 'class', 'practice'];

  function score(x) { return (x.task + x.complexity + x.accuracy + x.pragmatics) / 4; }
  function mean(a) { if (!a.length) return null; var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return s / a.length; }
  function band(c) { return BANDS.indexOf(c); }

  /* 把巢狀資料攤平成紀錄清單，並建立 id → 節點 與父層對照 */
  function buildIndex(data) {
    var recs = [];
    var nodes = { school: {}, teacher: {}, class: {}, practice: {} };
    var parent = { school: {}, teacher: {}, class: {}, practice: {} };
    data.schools.forEach(function (s) {
      nodes.school[s.id] = s;
      s.teachers.forEach(function (t) {
        nodes.teacher[t.id] = t; parent.teacher[t.id] = s.id;
        t.classes.forEach(function (c) {
          nodes.class[c.id] = c; parent.class[c.id] = t.id;
          var names = {};
          c.students.forEach(function (st) { names[st.id] = st.name; });
          c.practices.forEach(function (p) {
            nodes.practice[p.id] = p; parent.practice[p.id] = c.id;
            p.results.forEach(function (r) {
              recs.push({
                r: r, school: s, teacher: t, cls: c, practice: p,
                studentKey: c.id + ':' + r.studentId,
                studentName: names[r.studentId] || ('學生 ' + r.studentId)
              });
            });
          });
        });
      });
    });
    return { data: data, recs: recs, nodes: nodes, parent: parent };
  }

  function recsFor(idx, scope) {
    if (!scope || scope.level === 'all') return idx.recs;
    var key = scope.level === 'class' ? 'cls' : scope.level;
    return idx.recs.filter(function (x) { return x[key].id === scope.id; });
  }

  /* 從目前範圍往上推出整條路徑（給麵包屑用） */
  function pathOf(idx, scope) {
    var path = [{ level: 'all', id: null }];
    if (!scope || scope.level === 'all') return path;
    var chain = [];
    var lvl = scope.level, id = scope.id;
    while (lvl !== 'all') {
      chain.unshift({ level: lvl, id: id });
      var li = LEVELS.indexOf(lvl);
      var up = LEVELS[li - 1];
      if (up === 'all') break;
      id = idx.parent[lvl][id];
      lvl = up;
    }
    return path.concat(chain);
  }

  function compute(recs) {
    var done = [], ip = [], ns = [];
    recs.forEach(function (x) {
      if (x.r.status === 'completed') done.push(x);
      else if (x.r.status === 'in_progress') ip.push(x);
      else ns.push(x);
    });
    var preScores = done.map(function (x) { return score(x.r.pre); });
    var postScores = done.map(function (x) { return score(x.r.post); });
    var pre = mean(preScores), post = mean(postScores);
    var delta = pre == null ? null : post - pre;
    var pct = pre ? (post - pre) / pre * 100 : null;

    var crit = KEYS.map(function (k) {
      var a = mean(done.map(function (x) { return x.r.pre[k]; }));
      var b = mean(done.map(function (x) { return x.r.post[k]; }));
      return { key: k, pre: a, post: b, delta: a == null ? null : b - a };
    });

    var cefrPre = BANDS.map(function () { return 0; });
    var cefrPost = BANDS.map(function () { return 0; });
    var flow = BANDS.map(function () { return BANDS.map(function () { return 0; }); });
    var up = 0, same = 0, down = 0, improved = 0;
    done.forEach(function (x, i) {
      var a = band(x.r.pre.cefr), b = band(x.r.post.cefr);
      if (a >= 0) cefrPre[a]++;
      if (b >= 0) cefrPost[b]++;
      if (a >= 0 && b >= 0) flow[a][b]++;
      if (b > a) up++; else if (b === a) same++; else down++;
      if (postScores[i] > preScores[i]) improved++;
    });

    var maxLen = 0;
    recs.forEach(function (x) { var l = (x.r.scaffoldsPerActivity || []).length; if (l > maxLen) maxLen = l; });
    var scaffold = [];
    for (var i = 0; i < maxLen; i++) {
      var vals = [];
      recs.forEach(function (x) { var a = x.r.scaffoldsPerActivity || []; if (a.length > i) vals.push(a[i]); });
      scaffold.push({ activity: i + 1, avg: mean(vals), n: vals.length });
    }

    var students = {};
    recs.forEach(function (x) { students[x.studentKey] = 1; });
    var active = recs.filter(function (x) { return x.r.status !== 'not_started'; });

    var byCrit = crit.filter(function (c) { return c.delta != null; });
    var best = byCrit.slice().sort(function (a, b) { return b.delta - a.delta; })[0] || null;
    var weak = byCrit.slice().sort(function (a, b) { return a.post - b.post; })[0] || null;

    var skills = { writing: [], speaking: [] };
    done.forEach(function (x, i) { skills[x.practice.skill].push(postScores[i] - preScores[i]); });

    return {
      n: recs.length, completed: done.length, inProgress: ip.length, notStarted: ns.length,
      completionRate: recs.length ? done.length / recs.length * 100 : null,
      uniqueStudents: Object.keys(students).length,
      pre: pre, post: post, delta: delta, pct: pct,
      crit: crit, best: best, weak: weak,
      cefrPre: cefrPre, cefrPost: cefrPost, flow: flow,
      up: up, same: same, down: down,
      upRate: done.length ? up / done.length * 100 : null,
      improved: improved, improvedRate: done.length ? improved / done.length * 100 : null,
      scaffold: scaffold,
      minutes: mean(active.map(function (x) { return x.r.minutesSpent || 0; })),
      skillDelta: { writing: mean(skills.writing), speaking: mean(skills.speaking), nW: skills.writing.length, nS: skills.speaking.length },
      points: done.map(function (x, i) { return { pre: preScores[i], post: postScores[i], name: x.studentName }; })
    };
  }

  function nodeName(idx, level, id) {
    if (level === 'all') return '全部學校';
    var n = idx.nodes[level][id];
    if (!n) return '';
    return level === 'practice' ? n.title : n.name;
  }

  /* 下一層項目＋各自指標 */
  function childrenOf(idx, scope) {
    var list = [], lvl = scope.level;
    if (lvl === 'all') list = idx.data.schools.map(function (s) { return { level: 'school', id: s.id, name: s.name, sub: s.city + '・' + s.type }; });
    else if (lvl === 'school') list = idx.nodes.school[scope.id].teachers.map(function (t) { return { level: 'teacher', id: t.id, name: t.name, sub: t.classes.length + ' 個班級' }; });
    else if (lvl === 'teacher') list = idx.nodes.teacher[scope.id].classes.map(function (c) { return { level: 'class', id: c.id, name: c.name, sub: c.students.length + ' 位學生' }; });
    else if (lvl === 'class') list = idx.nodes.class[scope.id].practices.map(function (p) { return { level: 'practice', id: p.id, name: p.title, sub: (p.skill === 'writing' ? '寫作' : '口說') + '・' + p.genre }; });
    list.forEach(function (c) { c.m = compute(recsFor(idx, c)); });
    return list;
  }

  /* 學生名單：班級層彙總多份練習，練習層一人一筆 */
  function studentsOf(idx, scope) {
    var recs = recsFor(idx, scope);
    var g = {}, order = [];
    recs.forEach(function (x) {
      if (!g[x.studentKey]) { g[x.studentKey] = { key: x.studentKey, name: x.studentName, recs: [] }; order.push(x.studentKey); }
      g[x.studentKey].recs.push(x);
    });
    return order.map(function (k) {
      var s = g[k];
      var done = s.recs.filter(function (x) { return x.r.status === 'completed'; })
        .sort(function (a, b) { return a.r.preDate < b.r.preDate ? -1 : 1; });
      var pre = mean(done.map(function (x) { return score(x.r.pre); }));
      var post = mean(done.map(function (x) { return score(x.r.post); }));
      var one = s.recs.length === 1 ? s.recs[0].r : null;
      return {
        name: s.name, total: s.recs.length, completed: done.length,
        inProgress: s.recs.filter(function (x) { return x.r.status === 'in_progress'; }).length,
        pre: pre, post: post, delta: pre == null ? null : post - pre,
        cefrFrom: done.length ? done[0].r.pre.cefr : (one && one.pre ? one.pre.cefr : null),
        cefrTo: done.length ? done[done.length - 1].r.post.cefr : null,
        status: one ? one.status : null,
        activitiesDone: one ? one.activitiesDone : null, activityCount: one ? one.activityCount : null,
        minutes: s.recs.reduce(function (a, x) { return a + (x.r.minutesSpent || 0); }, 0)
      };
    });
  }

  root.AEW03 = { KEYS: KEYS, BANDS: BANDS, LEVELS: LEVELS, score: score, mean: mean, buildIndex: buildIndex, recsFor: recsFor, pathOf: pathOf, compute: compute, childrenOf: childrenOf, studentsOf: studentsOf, nodeName: nodeName };
})(typeof window !== 'undefined' ? window : globalThis);
