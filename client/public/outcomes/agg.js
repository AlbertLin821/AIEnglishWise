/* AIEnglishWise · CEFR 升級之旅 — 資料彙整（純函式，可於 node vm 測試） */
(function (root) {
  'use strict';
  var CRIT = ['task', 'organization', 'complexity', 'accuracy', 'pragmatics'];
  var BANDS = ['Below A1', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

  function score(o, paired) {
    var keys = CRIT.filter(function (key) { return Number.isFinite(o[key]) && (!paired || Number.isFinite(paired[key])); });
    return mean(keys.map(function (key) { return o[key]; }));
  }
  function mean(a) { if (!a.length) return null; var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return s / a.length; }
  function isComp(r) { return r.status === 'completed' && r.pre && r.post && CRIT.some(function (k) { return Number.isFinite(r.pre[k]) && Number.isFinite(r.post[k]); }); }

  /* 走訪資料樹，把每筆紀錄連同情境展開 */
  function recordsOf(D, path) {
    var out = [];
    D.schools.forEach(function (s) {
      if (path.s != null && s.id !== path.s) return;
      s.teachers.forEach(function (t) {
        if (path.t != null && t.id !== path.t) return;
        t.classes.forEach(function (c) {
          if (path.c != null && c.id !== path.c) return;
          var names = {};
          c.students.forEach(function (st) { names[st.id] = st.name; });
          c.practices.forEach(function (p) {
            if (path.p != null && p.id !== path.p) return;
            p.results.forEach(function (r) {
              out.push({ r: r, school: s, teacher: t, cls: c, practice: p, studentName: names[r.studentId] || ('學生 ' + r.studentId), studentKey: c.id + ':' + r.studentId });
            });
          });
        });
      });
    });
    return out;
  }

  function aggregate(items) {
    var a = { n: items.length, completed: 0, inProgress: 0, notStarted: 0 };
    var comp = [], keys = {}, minutes = [];
    items.forEach(function (it) {
      var r = it.r; keys[it.studentKey] = 1;
      if (r.status === 'completed') a.completed++;
      else if (r.status === 'in_progress') a.inProgress++;
      else a.notStarted++;
      if (isComp(r)) { comp.push(r); if (typeof r.minutesSpent === 'number') minutes.push(r.minutesSpent); }
    });
    a.uniqueStudents = Object.keys(keys).length;
    a.completionRate = a.n ? a.completed / a.n : 0;
    a.nComp = comp.length;
    a.pre = mean(comp.map(function (r) { return score(r.pre, r.post); }));
    a.post = mean(comp.map(function (r) { return score(r.post, r.pre); }));
    a.delta = a.pre != null ? a.post - a.pre : null;
    a.pct = a.pre ? (a.post - a.pre) / a.pre : null;
    a.minutes = mean(minutes);

    a.crit = CRIT.map(function (k) {
      // Compare only paired marks. Older practice records have no organization score.
      var pairs = comp.filter(function (r) { return Number.isFinite(r.pre[k]) && Number.isFinite(r.post[k]); });
      var pre = mean(pairs.map(function (r) { return r.pre[k]; }));
      var post = mean(pairs.map(function (r) { return r.post[k]; }));
      return { key: k, n: pairs.length, pre: pre, post: post, delta: pre != null ? post - pre : null };
    }).filter(function (c) { return c.n > 0; });
    if (a.crit.length) {
      a.bestCrit = a.crit.slice().sort(function (x, y) { return y.delta - x.delta; })[0];
      a.weakCrit = a.crit.slice().sort(function (x, y) { return x.post - y.post; })[0];
    }

    a.cefrPre = {}; a.cefrPost = {};
    BANDS.forEach(function (b) { a.cefrPre[b] = 0; a.cefrPost[b] = 0; });
    a.flows = BANDS.map(function () { return BANDS.map(function () { return 0; }); });
    a.up = 0; a.same = 0; a.down = 0; a.up2 = 0;
    comp.forEach(function (r) {
      var i = BANDS.indexOf(r.pre.cefr), j = BANDS.indexOf(r.post.cefr);
      if (i < 0 || j < 0) return;
      a.cefrPre[r.pre.cefr]++; a.cefrPost[r.post.cefr]++;
      a.flows[i][j]++;
      if (j > i) { a.up++; if (j - i >= 2) a.up2++; } else if (j === i) a.same++; else a.down++;
    });
    a.nCefr = a.up + a.same + a.down;
    a.upRate = a.nCefr ? a.up / a.nCefr : null;
    var top = null;
    for (var i = 0; i < BANDS.length; i++) for (var j = i + 1; j < BANDS.length; j++) if (a.flows[i][j] && (!top || a.flows[i][j] > top.n)) top = { from: BANDS[i], to: BANDS[j], n: a.flows[i][j] };
    a.topFlow = top;

    /* 鷹架：第 i 個練習活動的平均鷹架數（所有有該活動的紀錄） */
    var sums = [], cnts = [];
    items.forEach(function (it) {
      (it.r.scaffoldsPerActivity || []).forEach(function (v, i) { sums[i] = (sums[i] || 0) + v; cnts[i] = (cnts[i] || 0) + 1; });
    });
    var n0 = cnts[0] || 0;
    a.scaffold = [];
    for (var k = 0; k < sums.length; k++) {
      if (!cnts[k] || cnts[k] < Math.max(1, n0 * 0.15)) break;
      a.scaffold.push({ i: k + 1, avg: sums[k] / cnts[k], n: cnts[k] });
    }
    return a;
  }

  /* 依路徑解析目前層級、麵包屑與下一層項目 */
  function scope(D, path) {
    path = path || {};
    var crumbs = [{ label: '全部學校', path: {} }];
    var level = 'all', node = null, school = null, teacher = null, cls = null, practice = null;
    if (path.s != null) {
      school = D.schools.filter(function (s) { return s.id === path.s; })[0];
      if (!school) return scope(D, {});
      level = 'school'; node = school; crumbs.push({ label: school.name, path: { s: school.id } });
    }
    if (school && path.t != null) {
      teacher = school.teachers.filter(function (t) { return t.id === path.t; })[0];
      if (teacher) { level = 'teacher'; node = teacher; crumbs.push({ label: teacher.name, path: { s: school.id, t: teacher.id } }); }
    }
    if (teacher && path.c != null) {
      cls = teacher.classes.filter(function (c) { return c.id === path.c; })[0];
      if (cls) { level = 'class'; node = cls; crumbs.push({ label: cls.name, path: { s: school.id, t: teacher.id, c: cls.id } }); }
    }
    if (cls && path.p != null) {
      practice = cls.practices.filter(function (p) { return p.id === path.p; })[0];
      if (practice) { level = 'practice'; node = practice; crumbs.push({ label: practice.title, path: { s: school.id, t: teacher.id, c: cls.id, p: practice.id } }); }
    }
    var clean = crumbs[crumbs.length - 1].path;
    var children = [];
    if (level === 'all') children = D.schools.map(function (s) { return { kind: 'school', id: s.id, name: s.name, sub: [s.city, s.type, s.teachers.length + ' 位老師'].filter(Boolean).join('・'), path: { s: s.id } }; });
    if (level === 'school') children = school.teachers.map(function (t) { return { kind: 'teacher', id: t.id, name: t.name, sub: t.classes.length + ' 個班級', path: { s: school.id, t: t.id } }; });
    if (level === 'teacher') children = teacher.classes.map(function (c) { return { kind: 'class', id: c.id, name: c.name, sub: c.students.length + ' 位學生・' + c.practices.length + ' 份練習', path: { s: school.id, t: teacher.id, c: c.id } }; });
    if (level === 'class') children = cls.practices.map(function (p) { return { kind: 'practice', id: p.id, name: p.title, sub: [(p.skill === 'writing' ? '寫作' : '口說'), p.genre, p.startDate ? p.startDate.slice(5).replace('-', '/') + '–' + (p.endDate || '').slice(5).replace('-', '/') : ''].filter(Boolean).join('・'), path: { s: school.id, t: teacher.id, c: cls.id, p: p.id } }; });
    children.forEach(function (ch) { ch.agg = aggregate(recordsOf(D, ch.path)); });
    var items = recordsOf(D, clean);
    return { level: level, path: clean, node: node, school: school, teacher: teacher, cls: cls, practice: practice, crumbs: crumbs, children: children, items: items, agg: aggregate(items) };
  }

  /* 只有一個選項的層級直接往下走：一所學校、一位老師、一個班級、一份練習都不必再選。
     回傳實際要顯示的路徑；路徑上找不到的 id 視為沒有選。 */
  function settle(D, path) {
    path = path || {};
    var out = {};
    function pick(list, id) {
      var found = id != null ? list.filter(function (x) { return x.id === id; })[0] : null;
      return found || (list.length === 1 ? list[0] : null);
    }
    var s = pick(D.schools || [], path.s); if (!s) return out; out.s = s.id;
    var t = pick(s.teachers || [], path.s === s.id || path.s == null ? path.t : null); if (!t) return out; out.t = t.id;
    var c = pick(t.classes || [], path.t === t.id || path.t == null ? path.c : null); if (!c) return out; out.c = c.id;
    var p = pick(c.practices || [], path.c === c.id || path.c == null ? path.p : null); if (!p) return out; out.p = p.id;
    return out;
  }

  /* 學生名單：班級層以學生彙整，練習層逐筆 */
  function studentRows(sc) {
    if (sc.level === 'practice') {
      return sc.items.map(function (it) {
        var r = it.r, c = isComp(r);
        return { name: it.studentName, status: r.status, done: r.activitiesDone, total: r.activityCount,
          pre: r.pre ? score(r.pre, r.post) : null, post: c ? score(r.post, r.pre) : null, gain: c ? score(r.post, r.pre) - score(r.pre, r.post) : null,
          cefrPre: r.pre ? r.pre.cefr : null, cefrPost: c ? r.post.cefr : null, minutes: r.minutesSpent };
      });
    }
    if (sc.level === 'class') {
      var by = {};
      sc.cls.students.forEach(function (st) { by[st.id] = { name: st.name, list: [] }; });
      sc.items.forEach(function (it) { if (!by[it.r.studentId]) by[it.r.studentId] = { name: it.studentName, list: [] }; by[it.r.studentId].list.push(it); });
      return Object.keys(by).map(function (id) {
        var g = by[id], comp = g.list.filter(function (it) { return isComp(it.r); });
        comp.sort(function (x, y) { return (x.r.postDate || '').localeCompare(y.r.postDate || ''); });
        var first = comp[0], last = comp[comp.length - 1];
        var pre = mean(comp.map(function (it) { return score(it.r.pre, it.r.post); })), post = mean(comp.map(function (it) { return score(it.r.post, it.r.pre); }));
        var done = g.list.filter(function (it) { return it.r.status === 'completed'; }).length;
        var anyIP = g.list.some(function (it) { return it.r.status === 'in_progress'; });
        return { name: g.name, status: done === g.list.length && g.list.length ? 'completed' : (done || anyIP ? 'in_progress' : 'not_started'),
          done: done, total: g.list.length, pre: pre, post: post, gain: pre != null ? post - pre : null,
          cefrPre: first ? first.r.pre.cefr : null, cefrPost: last ? last.r.post.cefr : null,
          minutes: g.list.reduce(function (s, it) { return s + (it.r.minutesSpent || 0); }, 0) };
      });
    }
    return [];
  }

  root.AEWAgg = { CRIT: CRIT, BANDS: BANDS, score: score, recordsOf: recordsOf, aggregate: aggregate, scope: scope, settle: settle, studentRows: studentRows };
})(typeof window !== 'undefined' ? window : globalThis);
