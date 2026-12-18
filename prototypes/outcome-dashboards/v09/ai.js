/* AIEnglishWise v09 — rule-based "AI analyst" (no DOM). Exposes window.AEW_AI */
(function (g) {
  'use strict';
  var M = g.AEW_M;
  var r1 = M.r1, pct = M.pct, signed1 = M.signed1;

  function scopeName(node) {
    switch (node.level) {
      case 'all': return '平台 ' + node.children.length + ' 所合作學校';
      case 'school': return node.school.name;
      case 'teacher': return node.teacher.name.replace(' 老師', '') + ' 老師任教的班級';
      case 'class': return node.cls.name;
      default: return '「' + node.practice.title + '」';
    }
  }
  function shortScope(node) {
    return { all: '全平台', school: '本校', teacher: '這位老師的班級', class: '本班', practice: '本份練習' }[node.level];
  }
  function b(x) { return '<b>' + x + '</b>'; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  /* ---------- summary paragraph ---------- */
  function summary(node, m, kids) {
    if (!m.nCmp) {
      return scopeName(node) + '目前共 ' + m.n + ' 筆練習紀錄，尚無學生完成前後測，完成後即可產生成效分析。';
    }
    var s = scopeName(node) + '共 ' + b(m.n.toLocaleString()) + ' 筆練習紀錄（' + m.uniqueStudents.toLocaleString() + ' 位學生），' +
      b(pct(m.completionRate)) + ' 已完成。完成者平均分從 ' + b(r1(m.pre)) + ' 提升到 ' + b(r1(m.post)) +
      '（' + signed1(m.delta) + ' 分，' + (m.deltaPct >= 0 ? '+' : '') + pct(m.deltaPct) + '），' + b(pct(m.cefrUpRate)) + ' 的學生 CEFR 至少升一級。';
    if (m.bestCrit) s += m.bestCrit.zh + '進步最多（' + signed1(m.bestCrit.delta) + '）';
    if (m.weakCrit) s += (m.bestCrit && m.weakCrit.key === m.bestCrit.key ? '，但' : '；') + m.weakCrit.zh + '後測平均 ' + r1(m.weakCrit.post) + '，是下一步最值得加強的向度。';
    if (isFinite(m.scafDrop) && m.scafDrop > 0) s += '學生需要的 AI 鷹架由每活動 ' + r1(m.scafFirst) + ' 個降到 ' + r1(m.scafLast) + ' 個，自主表達能力穩定成長。';
    return s;
  }

  /* ---------- insight cards ---------- */
  function insights(node, m, kids, studs) {
    var out = [];
    if (!m.nCmp) {
      out.push({ kind: 'finding', tag: '發現', title: '尚待完成前後測', body: '目前 ' + m.n + ' 筆紀錄中有 ' + m.inProgress + ' 筆進行中、' + m.notStarted + ' 筆未開始。', action: '提醒學生完成後測，即可看到成效。', target: 'kpi' });
      return out;
    }
    // 1. headline gain
    out.push({
      kind: 'finding', tag: '發現', target: 'hero',
      title: '平均提升 ' + signed1(m.delta) + ' 分（' + (m.deltaPct >= 0 ? '+' : '') + pct(m.deltaPct) + '）',
      body: '在 ' + m.nCmp + ' 筆完成紀錄中，' + b(pct(m.improvedRate)) + ' 後測分數高於前測；' + m.cefrUp + ' 人（' + pct(m.cefrUpRate) + '）CEFR 至少升一級。',
      action: m.cefrUpRate >= 0.4 ? '可將此成果放入校務亮點或家長日報告。' : '可針對未升級學生安排第二輪練習。'
    });
    // 2. criteria
    if (m.bestCrit && m.weakCrit) {
      out.push({
        kind: 'cause', tag: '原因', target: 'radar',
        title: m.bestCrit.zh + '進步最多',
        body: m.bestCrit.zh + '從 ' + r1(m.bestCrit.pre) + ' 升至 ' + r1(m.bestCrit.post) + '（' + signed1(m.bestCrit.delta) + '）。' +
          (m.weakCrit.key !== m.bestCrit.key ? m.weakCrit.zh + '後測僅 ' + r1(m.weakCrit.post) + '，為四向度最低。' : ''),
        action: '建議下一份練習開啟「' + m.weakCrit.zh + '」重點鷹架，並搭配範文比對。'
      });
    }
    // 3. scaffolds
    if (isFinite(m.scafDrop)) {
      var good = m.scafDrop > 0.03;
      out.push({
        kind: good ? 'finding' : 'risk', tag: good ? '發現' : '留意', target: 'scaffold',
        title: good ? 'AI 鷹架需求下降 ' + pct(m.scafDrop) : 'AI 鷹架需求未明顯下降',
        body: '第 1 個活動平均需要 ' + r1(m.scafFirst) + ' 個提示，到第 ' + m.scaffold.length + ' 個活動降為 ' + r1(m.scafLast) + ' 個。',
        action: good ? '代表學生逐步能獨立寫作，可逐步減少提示。' : '建議檢視題目難度，或延長練習活動數。'
      });
    }
    // 4. completion
    var pending = m.inProgress + m.notStarted;
    var names = '';
    if (studs && (node.level === 'class' || node.level === 'practice')) {
      var pend = studs.filter(function (x) { return x.status !== 'completed'; }).map(function (x) { return x.name; });
      if (pend.length) names = '包括 ' + pend.slice(0, 4).join('、') + (pend.length > 4 ? ' 等 ' + pend.length + ' 人' : '') + '。';
    }
    out.push({
      kind: m.completionRate >= 0.85 ? 'finding' : 'risk', tag: m.completionRate >= 0.85 ? '發現' : '留意', target: 'kpi',
      title: '完成率 ' + pct(m.completionRate),
      body: m.completed + ' / ' + m.n + ' 筆完成，' + m.inProgress + ' 筆進行中、' + m.notStarted + ' 筆尚未開始。' + names,
      action: pending ? '一鍵提醒 ' + pending + ' 筆未完成紀錄的學生，預估可再提升 ' + Math.round(pending / m.n * 100) + ' 個百分點。' : '全員完成，參與度極佳。'
    });
    // 5. comparison between children
    var valid = (kids || []).filter(function (k) { return k.m.nCmp >= 3; });
    if (valid.length >= 2) {
      var s = valid.slice().sort(function (a, c) { return c.m.delta - a.m.delta; });
      var top = s[0], low = s[s.length - 1];
      out.push({
        kind: 'action', tag: '建議', target: 'kids',
        title: top.label + ' 進步最多',
        body: top.label + ' 平均 ' + signed1(top.m.delta) + ' 分，' + low.label + ' 為 ' + signed1(low.m.delta) + ' 分，差距 ' + (Number(r1(top.m.delta)) - Number(r1(low.m.delta))).toFixed(1) + ' 分。',
        action: '建議邀請 ' + top.label + ' 分享練習安排，作為' + node.childZh + '間的共備範例。'
      });
    } else if (studs && studs.length) {
      var st = studs.filter(function (x) { return isFinite(x.delta); }).sort(function (a, c) { return c.delta - a.delta; });
      if (st.length) {
        out.push({
          kind: 'action', tag: '建議', target: 'students',
          title: '進步之星：' + st[0].name,
          body: st[0].name + ' 從 ' + r1(st[0].pre) + ' 進步到 ' + r1(st[0].post) + '（' + signed1(st[0].delta) + '）' + (st.length > 1 ? '，其次是 ' + st[1].name + '（' + signed1(st[1].delta) + '）' : '') + '。',
          action: '可在課堂公開表揚，並請他分享修改前後的作品。'
        });
      }
    }
    return out.slice(0, 5);
  }

  /* ---------- suggested questions ---------- */
  function questions(node) {
    var q = [];
    if (node.children.length >= 2) q.push({ id: 'topChild', text: '哪個' + node.childZh + '進步最多？' });
    q.push({ id: 'weakCrit', text: '哪個向度最弱？' });
    q.push({ id: 'pending', text: '誰還沒完成？' });
    q.push({ id: 'cefr', text: 'CEFR 升級情況如何？' });
    q.push({ id: 'scaffold', text: '學生越來越不需要提示了嗎？' });
    q.push({ id: 'topStudents', text: '進步最多的學生是誰？' });
    q.push({ id: 'report', text: '幫我寫一段成果報告' });
    return q;
  }

  var INTENTS = [
    { id: 'report', re: /報告|摘要|總結|簡報|寫一段/ },
    { id: 'pending', re: /沒完成|未完成|還沒|未開始|完成率|誰.*完成|進行中|催/ },
    { id: 'weakCrit', re: /弱|加強|向度|最差|不足|準確|複雜|語用|內容/ },
    { id: 'cefr', re: /cefr|等級|升級|a1|a2|b1|b2|c1/i },
    { id: 'scaffold', re: /鷹架|提示|不需要|自主|獨立|scaffold/i },
    { id: 'topStudents', re: /學生|誰.*進步|之星|排行/ },
    { id: 'topChild', re: /哪個|哪位|哪間|哪所|比較|最多|最好|老師|班/ },
    { id: 'overview', re: /成效|成果|整體|如何|怎麼樣|分數|進步/ }
  ];
  function intentOf(text) {
    for (var i = 0; i < INTENTS.length; i++) if (INTENTS[i].re.test(text)) return INTENTS[i].id;
    return null;
  }

  /* answer -> { html, chart? } chart: {type:'bar'|'hbar'|'line'|'cefr', labels, series:[{label,data}]} */
  function answer(id, ctx) {
    var node = ctx.node, m = ctx.m, kids = ctx.kids || [], studs = ctx.studs || [];
    var sc = shortScope(node);
    if (id === 'topChild') {
      var ks = kids.filter(function (k) { return k.m.nCmp > 0; }).sort(function (a, c) { return c.m.delta - a.m.delta; });
      if (!ks.length) return { html: '目前這一層沒有可比較的' + node.childZh + '。' };
      var t = ks[0];
      return {
        html: '依完成者的前後測平均差計算，進步最多的' + node.childZh + '是 ' + b(esc(t.label)) + '：' + r1(t.m.pre) + ' → ' + r1(t.m.post) +
          '（' + signed1(t.m.delta) + '，n=' + t.m.nCmp + '）。' + (ks.length > 1 ? '最後一名是 ' + esc(ks[ks.length - 1].label) + '（' + signed1(ks[ks.length - 1].m.delta) + '）。' : '') +
          ' 點選下方排行即可深入查看。',
        chart: { type: 'hbar', labels: ks.slice(0, 8).map(function (k) { return k.label; }), series: [{ label: '進步（分）', data: ks.slice(0, 8).map(function (k) { return +k.m.delta.toFixed(2); }) }] }
      };
    }
    if (id === 'weakCrit') {
      if (!m.weakCrit) return { html: '尚無完成前後測的紀錄，無法判斷向度強弱。' };
      var cs = m.criteria.slice().sort(function (a, c) { return a.post - c.post; });
      return {
        html: sc + '四項向度中，後測最低的是 ' + b(m.weakCrit.zh) + '（' + r1(m.weakCrit.pre) + ' → ' + r1(m.weakCrit.post) + '）。' +
          '進步最多的是 ' + b(m.bestCrit.zh) + '（' + signed1(m.bestCrit.delta) + '）。建議在下一份練習中針對「' + m.weakCrit.zh + '」開啟重點提示與範例句型。',
        chart: { type: 'bar', labels: cs.map(function (c) { return c.zh; }), series: [{ label: '前測', data: cs.map(function (c) { return +c.pre.toFixed(2); }) }, { label: '後測', data: cs.map(function (c) { return +c.post.toFixed(2); }) }] }
      };
    }
    if (id === 'pending') {
      var pending = m.inProgress + m.notStarted;
      if (!pending) return { html: sc + '的 ' + m.n + ' 筆紀錄已全部完成，參與度 100%！' };
      if (node.level === 'class' || node.level === 'practice') {
        var ns = studs.filter(function (x) { return x.status === 'not_started'; }).map(function (x) { return esc(x.name); });
        var ip = studs.filter(function (x) { return x.status === 'in_progress'; }).map(function (x) { return esc(x.name) + '（' + x.progress + '）'; });
        return {
          html: sc + '尚有 ' + b(pending + ' 筆') + '未完成。' + (ns.length ? '<br>未開始：' + ns.join('、') + '。' : '') + (ip.length ? '<br>進行中：' + ip.join('、') + '。' : '') +
            '<br>建議透過系統一鍵提醒，或於課堂預留 10 分鐘完成後測。'
        };
      }
      var kp = kids.map(function (k) { return { label: k.label, v: k.m.inProgress + k.m.notStarted }; }).sort(function (a, c) { return c.v - a.v; });
      return {
        html: sc + '共有 ' + b(pending + ' 筆') + '紀錄未完成（進行中 ' + m.inProgress + '、未開始 ' + m.notStarted + '），完成率 ' + pct(m.completionRate) + '。' +
          (kp.length ? '未完成最多的' + node.childZh + '是 ' + b(esc(kp[0].label)) + '（' + kp[0].v + ' 筆）。' : ''),
        chart: kp.length ? { type: 'hbar', labels: kp.slice(0, 8).map(function (k) { return k.label; }), series: [{ label: '未完成筆數', data: kp.slice(0, 8).map(function (k) { return k.v; }) }] } : null
      };
    }
    if (id === 'cefr') {
      if (!m.nCmp) return { html: '尚無完成前後測的紀錄。' };
      var B = M.BANDS, mode = function (arr) { var i = arr.indexOf(Math.max.apply(null, arr)); return B[i]; };
      var b1pre = m.cefrPre.slice(2).reduce(function (a, c) { return a + c; }, 0), b1post = m.cefrPost.slice(2).reduce(function (a, c) { return a + c; }, 0);
      return {
        html: sc + '有 ' + b(m.cefrUp + ' 人（' + pct(m.cefrUpRate) + '）') + 'CEFR 至少升一級。最多人的等級從 ' + mode(m.cefrPre) + ' 變為 ' + b(mode(m.cefrPost)) +
          '；達 B1 以上的人數由 ' + b1pre + ' 人增加到 ' + b(b1post + ' 人') + '（n=' + m.nCmp + '）。',
        chart: { type: 'bar', labels: B, series: [{ label: '前測', data: m.cefrPre }, { label: '後測', data: m.cefrPost }] }
      };
    }
    if (id === 'scaffold') {
      if (!(m.scaffold.length >= 2)) return { html: '活動數不足，暫時無法判斷鷹架趨勢。' };
      var drop = m.scafDrop;
      return {
        html: (drop > 0.03 ? '是的！' : '目前趨勢不明顯。') + sc + '學生在第 1 個活動平均需要 ' + b(r1(m.scafFirst) + ' 個') + 'AI 鷹架，到第 ' + m.scaffold.length + ' 個活動只需要 ' + b(r1(m.scafLast) + ' 個') +
          '，下降 ' + pct(drop) + '。' + (drop > 0.03 ? '這代表學生逐步內化寫作策略，越來越能獨立完成任務。' : '建議檢視題目難度與提示設定。'),
        chart: { type: 'line', labels: m.scaffold.map(function (s) { return '活動 ' + s.idx; }), series: [{ label: '平均鷹架數', data: m.scaffold.map(function (s) { return +s.avg.toFixed(2); }) }] }
      };
    }
    if (id === 'topStudents') {
      var pool = ctx.topStudents || [];
      if (!pool.length) return { html: '尚無完成前後測的學生。' };
      return {
        html: sc + '進步最多的學生：' + pool.slice(0, 5).map(function (x, i) { return '<br>' + (i + 1) + '. ' + b(esc(x.name)) + ' ' + r1(x.pre) + ' → ' + r1(x.post) + '（' + signed1(x.delta) + '）' + (x.where ? '<span class="muted">・' + esc(x.where) + '</span>' : ''); }).join(''),
        chart: { type: 'hbar', labels: pool.slice(0, 5).map(function (x) { return x.name; }), series: [{ label: '進步（分）', data: pool.slice(0, 5).map(function (x) { return +x.delta.toFixed(2); }) }] }
      };
    }
    if (id === 'report') {
      return { html: '以下是可直接貼進校務報告的段落：<blockquote>' + summary(node, m, kids) + '</blockquote>' };
    }
    if (id === 'overview') {
      return { html: summary(node, m, kids) };
    }
    return { html: '我可以回答關於進步幅度、向度強弱、CEFR 升級、完成情況、鷹架趨勢與學生排行的問題。試試看下方的建議問題吧！' };
  }

  g.AEW_AI = { summary: summary, insights: insights, questions: questions, answer: answer, intentOf: intentOf, scopeName: scopeName };
})(typeof window !== 'undefined' ? window : this);
