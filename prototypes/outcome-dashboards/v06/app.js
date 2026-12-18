(() => {
  'use strict';

  const DATA = window.AEW_DATA;
  if (!DATA || !Array.isArray(DATA.schools)) {
    console.error('AEW_DATA 載入失敗，請確認 ../shared/data.js 是否正確引入。');
    return;
  }

  const CRITERIA = DATA.meta?.criteria || [
    { key: 'task', zh: '內容發展', en: 'Task & Content' },
    { key: 'complexity', zh: '語言複雜度', en: 'Complexity' },
    { key: 'accuracy', zh: '語言準確度', en: 'Accuracy' },
    { key: 'pragmatics', zh: '語用適切性', en: 'Pragmatics' },
  ];
  const CEFR_BANDS = DATA.meta?.cefrBands || ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
  const CEFR_IDX = Object.fromEntries(CEFR_BANDS.map((b, i) => [b, i]));

  const LEVEL_NAMES = {
    platform: '平台總覽',
    school: '學校',
    teacher: '老師',
    class: '班級',
    practice: '練習',
  };

  // App State
  const state = {
    schoolId: null,
    teacherId: null,
    classId: null,
    practiceId: null,
    childSort: 'delta_desc',
    studentStatus: 'all',
    studentSearch: '',
    studentSort: 'delta_desc',
  };

  // Chart instances registry to cleanly destroy/update
  const charts = {
    completion: null,
    radar: null,
    cefr: null,
    scaffold: null,
    practiceDist: null,
    modalA: null,
    modalB: null,
  };

  // Build flat indexed records & lookup maps once
  const index = buildIndex(DATA);

  function buildIndex(data) {
    const schoolById = new Map();
    const teacherById = new Map();
    const classById = new Map();
    const practiceById = new Map();
    const allRecords = [];

    for (const school of data.schools) {
      schoolById.set(school.id, school);
      for (const teacher of school.teachers) {
        teacherById.set(teacher.id, { ...teacher, school });
        for (const cls of teacher.classes) {
          const studentMap = new Map(cls.students.map((st) => [st.id, st.name]));
          classById.set(cls.id, { ...cls, school, teacher, studentMap });
          for (const practice of cls.practices) {
            practiceById.set(practice.id, { ...practice, school, teacher, cls });
            for (const res of practice.results) {
              allRecords.push({
                ...res,
                studentName: studentMap.get(res.studentId) || `學生 #${res.studentId}`,
                schoolId: school.id,
                schoolName: school.name,
                teacherId: teacher.id,
                teacherName: teacher.name,
                classId: cls.id,
                className: cls.name,
                grade: cls.grade,
                practiceId: practice.id,
                practiceTitle: practice.title,
                skill: practice.skill,
                genre: practice.genre,
                startDate: practice.startDate,
                endDate: practice.endDate,
              });
            }
          }
        }
      }
    }

    return { schoolById, teacherById, classById, practiceById, allRecords };
  }

  // Math & Formatting Helpers
  function mean4(scoreObj) {
    if (!scoreObj) return 0;
    return (scoreObj.task + scoreObj.complexity + scoreObj.accuracy + scoreObj.pragmatics) / 4;
  }

  function f1(num) {
    return Number.isFinite(num) ? num.toFixed(1) : '--';
  }

  function signedF1(num) {
    if (!Number.isFinite(num)) return '--';
    const rounded = Math.round(num * 10) / 10;
    return (rounded >= 0 ? '+' : '') + rounded.toFixed(1);
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // Core Aggregation Engine (Strictly follows SPEC.md)
  function computeMetrics(records, uniqueStudentsOverride = null) {
    const total = records.length;
    const completed = records.filter((r) => r.status === 'completed' && r.pre && r.post);
    const inProgress = records.filter((r) => r.status === 'in_progress');
    const notStarted = records.filter((r) => r.status === 'not_started');
    const n = completed.length;

    const uniqueIds = new Set(records.map((r) => r.studentId));
    const uniqueStudents = uniqueStudentsOverride !== null ? uniqueStudentsOverride : uniqueIds.size;
    const completionRate = total > 0 ? Math.round((n / total) * 100) : 0;

    let preSum = 0;
    let postSum = 0;
    const critPreSums = { task: 0, complexity: 0, accuracy: 0, pragmatics: 0 };
    const critPostSums = { task: 0, complexity: 0, accuracy: 0, pragmatics: 0 };
    const cefrPre = Object.fromEntries(CEFR_BANDS.map((b) => [b, 0]));
    const cefrPost = Object.fromEntries(CEFR_BANDS.map((b) => [b, 0]));
    const cefrMatrix = Object.fromEntries(
      CEFR_BANDS.map((b) => [b, Object.fromEntries(CEFR_BANDS.map((b2) => [b2, 0]))])
    );
    let cefrUpgraded = 0;
    let cefrSame = 0;
    let cefrDown = 0;

    let completedMinutesSum = 0;
    let completedAdviceSum = 0;

    for (const r of completed) {
      preSum += mean4(r.pre);
      postSum += mean4(r.post);

      for (const c of CRITERIA) {
        critPreSums[c.key] += r.pre[c.key];
        critPostSums[c.key] += r.post[c.key];
      }

      const preC = r.pre.cefr;
      const postC = r.post.cefr;
      if (cefrPre[preC] !== undefined) cefrPre[preC]++;
      if (cefrPost[postC] !== undefined) cefrPost[postC]++;
      if (cefrMatrix[preC] && cefrMatrix[preC][postC] !== undefined) {
        cefrMatrix[preC][postC]++;
      }
      const diffIdx = (CEFR_IDX[postC] ?? 0) - (CEFR_IDX[preC] ?? 0);
      if (diffIdx > 0) cefrUpgraded++;
      else if (diffIdx === 0) cefrSame++;
      else cefrDown++;

      if (typeof r.minutesSpent === 'number') completedMinutesSum += r.minutesSpent;
      if (typeof r.aiAdviceUsed === 'number') completedAdviceSum += r.aiAdviceUsed;
    }

    const preAvg = n > 0 ? preSum / n : 0;
    const postAvg = n > 0 ? postSum / n : 0;
    const delta = n > 0 ? postAvg - preAvg : 0;
    const deltaPct = n > 0 && preAvg > 0 ? Math.round((delta / preAvg) * 100) : 0;

    const criteriaStats = CRITERIA.map((c) => {
      const pre = n > 0 ? critPreSums[c.key] / n : 0;
      const post = n > 0 ? critPostSums[c.key] / n : 0;
      return {
        key: c.key,
        zh: c.zh,
        en: c.en,
        pre,
        post,
        delta: post - pre,
      };
    });

    const sortedByGain = [...criteriaStats].sort((a, b) => b.delta - a.delta);
    const bestCrit = sortedByGain[0];
    // Focus criterion: lowest post score (if tied, smallest delta)
    const sortedByPost = [...criteriaStats].sort((a, b) => a.post - b.post || a.delta - b.delta);
    const focusCrit = sortedByPost[0];

    const cefrUpgradePct = n > 0 ? Math.round((cefrUpgraded / n) * 100) : 0;

    // Scaffolding curve across completed records (consistent cohort per practice)
    const scaffoldCohort = completed.length > 0
      ? completed
      : records.filter((r) => Array.isArray(r.scaffoldsPerActivity) && r.scaffoldsPerActivity.length > 0);
    const maxSteps = scaffoldCohort.reduce(
      (mx, r) => Math.max(mx, Array.isArray(r.scaffoldsPerActivity) ? r.scaffoldsPerActivity.length : 0),
      0
    );
    const scaffoldSteps = [];
    for (let i = 0; i < maxSteps; i++) {
      let sum = 0;
      let cnt = 0;
      for (const r of scaffoldCohort) {
        if (Array.isArray(r.scaffoldsPerActivity) && typeof r.scaffoldsPerActivity[i] === 'number') {
          sum += r.scaffoldsPerActivity[i];
          cnt++;
        }
      }
      if (cnt > 0) {
        scaffoldSteps.push({ step: i + 1, avg: sum / cnt, count: cnt });
      }
    }
    const scaffoldFirst = scaffoldSteps.length > 0 ? scaffoldSteps[0].avg : 0;
    const scaffoldLast = scaffoldSteps.length > 0 ? scaffoldSteps[scaffoldSteps.length - 1].avg : 0;
    const scaffoldDrop = scaffoldFirst - scaffoldLast;
    const scaffoldDropPct = scaffoldFirst > 0 ? Math.round((scaffoldDrop / scaffoldFirst) * 100) : 0;

    // Total active minutes & average per completed record
    let totalMinutesAll = 0;
    for (const r of records) {
      if (typeof r.minutesSpent === 'number') totalMinutesAll += r.minutesSpent;
    }
    const avgMinutesCompleted = n > 0 ? Math.round(completedMinutesSum / n) : 0;
    const avgAdviceCompleted = n > 0 ? completedAdviceSum / n : 0;

    // Writing vs Speaking split
    const skillSummary = ['writing', 'speaking'].map((sk) => {
      const sub = completed.filter((r) => r.skill === sk);
      const subN = sub.length;
      const sPre = subN > 0 ? sub.reduce((acc, r) => acc + mean4(r.pre), 0) / subN : 0;
      const sPost = subN > 0 ? sub.reduce((acc, r) => acc + mean4(r.post), 0) / subN : 0;
      return {
        skill: sk,
        label: sk === 'writing' ? '寫作練習' : '口說練習',
        n: subN,
        preAvg: sPre,
        postAvg: sPost,
        delta: sPost - sPre,
      };
    });

    return {
      total,
      n,
      inProgressCount: inProgress.length,
      notStartedCount: notStarted.length,
      uniqueStudents,
      completionRate,
      preAvg,
      postAvg,
      delta,
      deltaPct,
      criteriaStats,
      bestCrit,
      focusCrit,
      cefrPre,
      cefrPost,
      cefrMatrix,
      cefrUpgraded,
      cefrSame,
      cefrDown,
      cefrUpgradePct,
      scaffoldSteps,
      scaffoldFirst,
      scaffoldLast,
      scaffoldDrop,
      scaffoldDropPct,
      avgMinutesCompleted,
      avgAdviceCompleted,
      totalMinutesAll,
      skillSummary,
      completedRecords: completed,
    };
  }

  // Scope Resolution
  function getCurrentContext() {
    if (state.practiceId !== null) {
      const practice = index.practiceById.get(state.practiceId);
      if (practice) {
        const records = index.allRecords.filter((r) => r.practiceId === practice.id);
        return {
          level: 'practice',
          entity: practice,
          records,
          uniqueStudents: practice.cls.students.length,
          childrenType: null,
          children: [],
        };
      }
    }
    if (state.classId !== null) {
      const cls = index.classById.get(state.classId);
      if (cls) {
        const records = index.allRecords.filter((r) => r.classId === cls.id);
        const children = cls.practices.map((p) => {
          const pRecs = records.filter((r) => r.practiceId === p.id);
          return {
            id: p.id,
            title: p.title,
            subtitle: `${p.skill === 'writing' ? '寫作' : '口說'} · ${p.genre} · ${p.startDate}`,
            skill: p.skill,
            metrics: computeMetrics(pRecs, cls.students.length),
          };
        });
        return {
          level: 'class',
          entity: cls,
          records,
          uniqueStudents: cls.students.length,
          childrenType: 'practice',
          children,
        };
      }
    }
    if (state.teacherId !== null) {
      const teacher = index.teacherById.get(state.teacherId);
      if (teacher) {
        const records = index.allRecords.filter((r) => r.teacherId === teacher.id);
        const unique = teacher.classes.reduce((acc, c) => acc + c.students.length, 0);
        const children = teacher.classes.map((c) => {
          const cRecs = records.filter((r) => r.classId === c.id);
          return {
            id: c.id,
            title: c.name,
            subtitle: `${c.students.length} 位學生 · ${c.practices.length} 份練習`,
            metrics: computeMetrics(cRecs, c.students.length),
          };
        });
        return {
          level: 'teacher',
          entity: teacher,
          records,
          uniqueStudents: unique,
          childrenType: 'class',
          children,
        };
      }
    }
    if (state.schoolId !== null) {
      const school = index.schoolById.get(state.schoolId);
      if (school) {
        const records = index.allRecords.filter((r) => r.schoolId === school.id);
        const unique = school.teachers.reduce(
          (acc, t) => acc + t.classes.reduce((a2, c) => a2 + c.students.length, 0),
          0
        );
        const children = school.teachers.map((t) => {
          const tRecs = records.filter((r) => r.teacherId === t.id);
          const tStudents = t.classes.reduce((a, c) => a + c.students.length, 0);
          return {
            id: t.id,
            title: t.name,
            subtitle: `${t.classes.length} 個班級 · ${tStudents} 位學生`,
            metrics: computeMetrics(tRecs, tStudents),
          };
        });
        return {
          level: 'school',
          entity: school,
          records,
          uniqueStudents: unique,
          childrenType: 'teacher',
          children,
        };
      }
    }
    // Platform level
    const uniqueAll = DATA.schools.reduce(
      (sAcc, s) =>
        sAcc +
        s.teachers.reduce(
          (tAcc, t) => tAcc + t.classes.reduce((cAcc, c) => cAcc + c.students.length, 0),
          0
        ),
      0
    );
    const children = DATA.schools.map((s) => {
      const sRecs = index.allRecords.filter((r) => r.schoolId === s.id);
      const sStudents = s.teachers.reduce(
        (ta, t) => ta + t.classes.reduce((ca, c) => ca + c.students.length, 0),
        0
      );
      return {
        id: s.id,
        title: s.name,
        subtitle: `${s.city} · ${s.type} · ${s.teachers.length} 位老師`,
        metrics: computeMetrics(sRecs, sStudents),
      };
    });
    return {
      level: 'platform',
      entity: { name: '全部學校（平台總覽）' },
      records: index.allRecords,
      uniqueStudents: uniqueAll,
      childrenType: 'school',
      children,
    };
  }

  // Dynamic AI Insight Generator (adapts to every level & metrics)
  function generateAiInsight(ctx, m) {
    const { level, entity, children } = ctx;
    const bestCrit = m.bestCrit;
    const focusCrit = m.focusCrit;

    const topChild = children.length
      ? [...children].sort((a, b) => b.metrics.delta - a.metrics.delta)[0]
      : null;

    const scaffoldPhrase =
      m.scaffoldDrop > 0.05
        ? `鷹架平均由第 1 關 <strong>${f1(m.scaffoldFirst)}</strong> 降至末關 <strong>${f1(m.scaffoldLast)}</strong>（降幅 ${m.scaffoldDropPct}%），顯示學生自主表達能力穩定提升。`
        : `各關卡鷹架維持在 <strong>${f1(m.scaffoldFirst)}～${f1(m.scaffoldLast)}</strong> 個，學生持續善用 AI 引導完成任務。`;

    let scopeIntro = '';
    let actionTail = '';

    if (level === 'platform') {
      scopeIntro = `全平台 3 所合作高中共 <strong>${m.uniqueStudents}</strong> 位學生、累計 <strong>${m.total.toLocaleString()}</strong> 筆練習紀錄，完成率達 <strong>${m.completionRate}%</strong>；已完成樣本（n=${m.n}）平均由 <strong>${f1(m.preAvg)}</strong> 提升至 <strong>${f1(m.postAvg)}</strong> 分（${signedF1(m.delta)}，+${m.deltaPct}%），並有 <strong>${m.cefrUpgradePct}%</strong> 學生 CEFR 至少晉升一級。`;
      actionTail = topChild
        ? `跨校比較以「<strong>${escapeHtml(topChild.title)}</strong>」平均進步 ${signedF1(topChild.metrics.delta)} 分表現最亮眼；建議各校下一階段針對「<strong>${focusCrit.zh}</strong>」（目前平均 ${f1(focusCrit.post)}）加強句構與精準度檢核。`
        : '';
    } else if (level === 'school') {
      scopeIntro = `<strong>${escapeHtml(entity.name)}</strong>共有 <strong>${m.uniqueStudents}</strong> 位學生參與（${m.total} 筆練習，完成率 <strong>${m.completionRate}%</strong>）。平均分數從 <strong>${f1(m.preAvg)}</strong> 躍升至 <strong>${f1(m.postAvg)}</strong>（+${m.deltaPct}%），且 <strong>${m.cefrUpgradePct}%</strong>（${m.cefrUpgraded} 人次）達到 CEFR 升等。`;
      actionTail = topChild
        ? `校內以「<strong>${escapeHtml(topChild.title)}</strong>」班群進步幅度領先（${signedF1(topChild.metrics.delta)} 分）；全校後續教學建議聚焦強化「<strong>${focusCrit.zh}</strong>」（平均 ${f1(focusCrit.post)} 分）。`
        : '';
    } else if (level === 'teacher') {
      scopeIntro = `<strong>${escapeHtml(entity.name)}</strong>所指導的 ${entity.classes.length} 個班級（共 <strong>${m.uniqueStudents}</strong> 位學生），練習完成率 <strong>${m.completionRate}%</strong>，平均從 <strong>${f1(m.preAvg)}</strong> 提升至 <strong>${f1(m.postAvg)}</strong> 分（${signedF1(m.delta)}），<strong>${m.cefrUpgradePct}%</strong> 達成 CEFR 升級。`;
      actionTail = topChild
        ? `班級中以「<strong>${escapeHtml(topChild.title)}</strong>」提升最顯著（${signedF1(topChild.metrics.delta)}）；建議課堂講評可多著墨於「<strong>${focusCrit.zh}</strong>」（目前 ${f1(focusCrit.post)} 分）。`
        : '';
    } else if (level === 'class') {
      const pending = m.inProgressCount + m.notStartedCount;
      scopeIntro = `<strong>${escapeHtml(entity.name)}</strong>共 <strong>${m.uniqueStudents}</strong> 位學生（${m.total} 筆練習紀錄），完成率 <strong>${m.completionRate}%</strong>。班級均分從 <strong>${f1(m.preAvg)}</strong> 成長到 <strong>${f1(m.postAvg)}</strong> 分（+${m.deltaPct}%），<strong>${m.cefrUpgradePct}%</strong> 晉升 CEFR 等級。`;
      actionTail = topChild
        ? `在「<strong>${escapeHtml(topChild.title)}</strong>」單元進步最多（${signedF1(topChild.metrics.delta)} 分）；目前尚有 ${pending} 筆作答未完成，建議優先追蹤進度並加強「<strong>${focusCrit.zh}</strong>」。`
        : '';
    } else {
      const skillText = entity.skill === 'writing' ? '寫作' : '口說';
      scopeIntro = `本單元《<strong>${escapeHtml(entity.title)}</strong>》（${skillText}・${entity.genre}）共有 ${m.total} 位學生分派，完成率 <strong>${m.completionRate}%</strong>（n=${m.n}）。學生表現由 <strong>${f1(m.preAvg)}</strong> 進步至 <strong>${f1(m.postAvg)}</strong> 分（${signedF1(m.delta)}），<strong>${m.cefrUpgradePct}%</strong> 成功跨級。`;
      actionTail = `本卷以「<strong>${bestCrit.zh}</strong>」成長最多（${signedF1(bestCrit.delta)}）；針對「<strong>${focusCrit.zh}</strong>」（後測 ${f1(focusCrit.post)} 分），建議教師引導學生回顧 AI 批改建議並進行同儕互評。`;
    }

    const critSentence = `四項向度中以「<strong>${bestCrit.zh}</strong>」進步幅度最大（${signedF1(bestCrit.delta)} 分）。`;
    return `${scopeIntro} ${critSentence}${scaffoldPhrase} ${actionTail}`;
  }

  // Navigation Handlers
  function navigateTo({ schoolId = null, teacherId = null, classId = null, practiceId = null }) {
    state.schoolId = schoolId;
    state.teacherId = teacherId;
    state.classId = classId;
    state.practiceId = practiceId;
    state.studentSearch = '';
    state.studentStatus = 'all';
    const searchEl = document.getElementById('studentSearch');
    if (searchEl) searchEl.value = '';
    document.querySelectorAll('#studentStatusFilters .pill-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.status === 'all');
    });
    renderAll();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function stepBack() {
    if (state.practiceId !== null) {
      navigateTo({ schoolId: state.schoolId, teacherId: state.teacherId, classId: state.classId });
    } else if (state.classId !== null) {
      navigateTo({ schoolId: state.schoolId, teacherId: state.teacherId });
    } else if (state.teacherId !== null) {
      navigateTo({ schoolId: state.schoolId });
    } else if (state.schoolId !== null) {
      navigateTo({});
    }
  }

  // Render All Sections
  let lastCtx = null;
  let lastMetrics = null;

  function renderAll() {
    const ctx = getCurrentContext();
    const m = computeMetrics(ctx.records, ctx.uniqueStudents);
    lastCtx = ctx;
    lastMetrics = m;

    renderHeaderAndBreadcrumb(ctx, m);
    renderHeroCard(m);
    renderCompletionCard(m);
    renderAiCard(ctx, m);
    renderRadarCard(m);
    renderCefrCard(m);
    renderScaffoldCard(m);
    renderRow3(ctx, m);
    renderStudentsCard(ctx);
  }

  function renderHeaderAndBreadcrumb(ctx, m) {
    document.getElementById('metaTerm').textContent = `${DATA.meta.term} · 學習成效報告`;
    document.getElementById('footerTerm').textContent = DATA.meta.term;
    document.getElementById('demoTag').textContent = DATA.meta.note || '示範資料，非真實學生成績';
    document.getElementById('scopePill').textContent = `${LEVEL_NAMES[ctx.level]} · n=${m.n}`;

    const backBtn = document.getElementById('backBtn');
    backBtn.classList.toggle('hidden', ctx.level === 'platform');

    const crumbs = [
      {
        label: '全部學校',
        tag: '平台',
        active: ctx.level === 'platform',
        action: () => navigateTo({}),
      },
    ];

    if (state.schoolId !== null) {
      const s = index.schoolById.get(state.schoolId);
      if (s) {
        crumbs.push({
          label: s.name,
          tag: '學校',
          active: ctx.level === 'school',
          action: () => navigateTo({ schoolId: s.id }),
        });
      }
    }
    if (state.teacherId !== null) {
      const t = index.teacherById.get(state.teacherId);
      if (t) {
        crumbs.push({
          label: t.name,
          tag: '老師',
          active: ctx.level === 'teacher',
          action: () => navigateTo({ schoolId: state.schoolId, teacherId: t.id }),
        });
      }
    }
    if (state.classId !== null) {
      const c = index.classById.get(state.classId);
      if (c) {
        crumbs.push({
          label: c.name,
          tag: '班級',
          active: ctx.level === 'class',
          action: () =>
            navigateTo({ schoolId: state.schoolId, teacherId: state.teacherId, classId: c.id }),
        });
      }
    }
    if (state.practiceId !== null) {
      const p = index.practiceById.get(state.practiceId);
      if (p) {
        crumbs.push({
          label: p.title,
          tag: '練習',
          active: true,
          action: () => {},
        });
      }
    }

    const bcList = document.getElementById('breadcrumbList');
    bcList.innerHTML = '';
    crumbs.forEach((c, idx) => {
      if (idx > 0) {
        const sep = document.createElement('li');
        sep.className = 'crumb-sep';
        sep.setAttribute('aria-hidden', 'true');
        sep.textContent = '›';
        bcList.appendChild(sep);
      }
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `crumb-btn${c.active ? ' active' : ''}`;
      btn.innerHTML = `<span class="crumb-tag">${escapeHtml(c.tag)}</span><span>${escapeHtml(c.label)}</span>`;
      if (!c.active) btn.addEventListener('click', c.action);
      li.appendChild(btn);
      bcList.appendChild(li);
    });

    // Context Header Banner
    const headerEl = document.getElementById('contextHeader');
    let kicker = '';
    let title = '';
    let subtitle = '';
    let chipsHtml = '';

    if (ctx.level === 'platform') {
      kicker = 'PLATFORM OVERVIEW · 跨校成效總覽';
      title = 'AIEnglishWise 全台高中學習成果';
      subtitle = `${DATA.meta.term} · 涵蓋 3 所合作高中、10 位英語教師與 26 個班級之完整前後測成效`;
      chipsHtml = `
        <span class="info-chip">合作學校 <strong>${DATA.schools.length} 所</strong></span>
        <span class="info-chip">不重複學生 <strong>${m.uniqueStudents} 位</strong></span>
        <span class="info-chip">練習總人次 <strong>${m.total.toLocaleString()} 筆</strong></span>
      `;
    } else if (ctx.level === 'school') {
      kicker = `SCHOOL · ${escapeHtml(ctx.entity.city)} · ${escapeHtml(ctx.entity.type)}`;
      title = escapeHtml(ctx.entity.name);
      subtitle = `校內共 ${ctx.entity.teachers.length} 位教師參與、${m.uniqueStudents} 位學生完成各階段 AI 寫作與口說訓練`;
      chipsHtml = `
        <span class="info-chip">指導教師 <strong>${ctx.entity.teachers.length} 位</strong></span>
        <span class="info-chip">學生人數 <strong>${m.uniqueStudents} 位</strong></span>
        <span class="info-chip">練習紀錄 <strong>${m.total} 筆</strong></span>
      `;
    } else if (ctx.level === 'teacher') {
      kicker = `TEACHER · ${escapeHtml(ctx.entity.school.name)}`;
      title = escapeHtml(ctx.entity.name);
      subtitle = `任教 ${ctx.entity.classes.length} 個班級，共追蹤 ${m.uniqueStudents} 位學生的學習遷移與自主獨立度`;
      chipsHtml = `
        <span class="info-chip">指導班級 <strong>${ctx.entity.classes.length} 班</strong></span>
        <span class="info-chip">學生人數 <strong>${m.uniqueStudents} 位</strong></span>
        <span class="info-chip">練習紀錄 <strong>${m.total} 筆</strong></span>
      `;
    } else if (ctx.level === 'class') {
      kicker = `CLASS · ${escapeHtml(ctx.entity.school.name)} · ${escapeHtml(ctx.entity.teacher.name)}`;
      title = escapeHtml(ctx.entity.name);
      subtitle = `${escapeHtml(ctx.entity.grade)} · 本學期共進行 ${ctx.entity.practices.length} 份寫作與口說單元練習`;
      chipsHtml = `
        <span class="info-chip">班級人數 <strong>${m.uniqueStudents} 位</strong></span>
        <span class="info-chip">指派練習 <strong>${ctx.entity.practices.length} 份</strong></span>
        <span class="info-chip">平均投入 <strong>${m.avgMinutesCompleted} 分鐘/份</strong></span>
      `;
    } else {
      const skLabel = ctx.entity.skill === 'writing' ? 'AI 英文寫作' : 'AI 英文口說';
      kicker = `PRACTICE · ${escapeHtml(ctx.entity.cls.name)} · ${skLabel}`;
      title = escapeHtml(ctx.entity.title);
      subtitle = `體裁：${escapeHtml(ctx.entity.genre)} · 練習期間 ${ctx.entity.startDate} 至 ${ctx.entity.endDate} · 共 ${ctx.entity.activityCount} 個學習關卡`;
      chipsHtml = `
        <span class="info-chip">題型 <strong>${skLabel}</strong></span>
        <span class="info-chip">應考學生 <strong>${m.total} 位</strong></span>
        <span class="info-chip">平均投入 <strong>${m.avgMinutesCompleted} 分鐘</strong></span>
      `;
    }

    headerEl.innerHTML = `
      <div class="context-title-block">
        <span class="context-kicker">${kicker}</span>
        <h1 class="context-title">${title}</h1>
        <p class="context-subtitle">${subtitle}</p>
      </div>
      <div class="context-chips">${chipsHtml}</div>
    `;

    document.querySelectorAll('.sample-n-inline').forEach((el) => {
      el.textContent = m.n.toLocaleString();
    });
  }

  function renderHeroCard(m) {
    document.getElementById('heroPre').textContent = m.n > 0 ? f1(m.preAvg) : '--';
    document.getElementById('heroPost').textContent = m.n > 0 ? f1(m.postAvg) : '--';

    const deltaBadge = document.getElementById('heroDeltaBadge');
    if (m.n > 0) {
      const arrow = m.delta >= 0 ? '▲' : '▼';
      const signPct = m.deltaPct >= 0 ? `+${m.deltaPct}%` : `${m.deltaPct}%`;
      deltaBadge.textContent = `${arrow} ${signedF1(m.delta)} 分 (${signPct})`;
      deltaBadge.classList.toggle('negative', m.delta < 0);
    } else {
      deltaBadge.textContent = '尚無已完成紀錄';
    }

    document.getElementById('heroSampleBadge').textContent = `已完成樣本 n = ${m.n.toLocaleString()} 筆`;

    const totalHours = Math.round((m.totalMinutesAll / 60) * 10) / 10;
    document.getElementById('heroFootStats').innerHTML = `
      <div class="mini-stat">
        <span class="mini-stat-label">涵蓋學生</span>
        <span class="mini-stat-val">${m.uniqueStudents.toLocaleString()} 位</span>
      </div>
      <div class="mini-stat">
        <span class="mini-stat-label">平均耗時（單份）</span>
        <span class="mini-stat-val">${m.avgMinutesCompleted} 分鐘</span>
      </div>
      <div class="mini-stat">
        <span class="mini-stat-label">累計投入學習</span>
        <span class="mini-stat-val">${totalHours.toLocaleString()} 小時</span>
      </div>
    `;
  }

  function renderCompletionCard(m) {
    document.getElementById('completionPct').textContent = `${m.completionRate}%`;

    document.getElementById('statusBreakdown').innerHTML = `
      <div class="status-row">
        <span class="status-left"><span class="dot dot-completed"></span>已完成</span>
        <span class="status-val">${m.n.toLocaleString()} 筆</span>
      </div>
      <div class="status-row">
        <span class="status-left"><span class="dot dot-progress"></span>進行中</span>
        <span class="status-val">${m.inProgressCount.toLocaleString()} 筆</span>
      </div>
      <div class="status-row">
        <span class="status-left"><span class="dot dot-notstarted"></span>未開始</span>
        <span class="status-val">${m.notStartedCount.toLocaleString()} 筆</span>
      </div>
    `;

    const ctxCanvas = document.getElementById('completionChart').getContext('2d');
    if (charts.completion) charts.completion.destroy();
    charts.completion = new Chart(ctxCanvas, {
      type: 'doughnut',
      data: {
        labels: ['已完成', '進行中', '未開始'],
        datasets: [
          {
            data: [m.n, m.inProgressCount, m.notStartedCount],
            backgroundColor: ['#10b981', '#f59e0b', '#e2e8f0'],
            borderWidth: 0,
            hoverOffset: 3,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: true,
        cutout: '74%',
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (item) => {
                const val = item.raw;
                const pct = m.total > 0 ? Math.round((val / m.total) * 100) : 0;
                return ` ${item.label}：${val} 筆 (${pct}%)`;
              },
            },
          },
        },
      },
    });
  }

  function renderAiCard(ctx, m) {
    document.getElementById('aiScopeLabel').textContent = `${LEVEL_NAMES[ctx.level]}即時成效判讀`;
    document.getElementById('aiNarrative').innerHTML = generateAiInsight(ctx, m);

    document.getElementById('aiHighlights').innerHTML = `
      <div class="ai-chip">
        <span class="ai-chip-label">進步最多向度</span>
        <span class="ai-chip-val">${escapeHtml(m.bestCrit.zh)} (${signedF1(m.bestCrit.delta)})</span>
      </div>
      <div class="ai-chip">
        <span class="ai-chip-label">建議加強向度</span>
        <span class="ai-chip-val">${escapeHtml(m.focusCrit.zh)} (${f1(m.focusCrit.post)})</span>
      </div>
    `;
  }

  function renderRadarCard(m) {
    const grid = document.getElementById('criteriaMiniGrid');
    grid.innerHTML = m.criteriaStats
      .map((c) => {
        const isBest = c.key === m.bestCrit.key;
        const isFocus = c.key === m.focusCrit.key && !isBest;
        const cls = isBest ? ' is-best' : isFocus ? ' is-focus' : '';
        const tag = isBest
          ? '<span class="crit-tag best">進步最多</span>'
          : isFocus
          ? '<span class="crit-tag focus">需加強</span>'
          : '';
        return `
          <div class="criterion-pill${cls}">
            <div class="crit-top">
              <span class="crit-name">${escapeHtml(c.zh)}</span>
              ${tag}
            </div>
            <div class="crit-scores">${f1(c.pre)} → ${f1(c.post)}<strong>${signedF1(c.delta)}</strong></div>
          </div>
        `;
      })
      .join('');

    const ctxCanvas = document.getElementById('radarChart').getContext('2d');
    if (charts.radar) charts.radar.destroy();
    charts.radar = new Chart(ctxCanvas, {
      type: 'radar',
      data: {
        labels: m.criteriaStats.map((c) => c.zh),
        datasets: [
          {
            label: '前測平均',
            data: m.criteriaStats.map((c) => Number(c.pre.toFixed(2))),
            borderColor: '#94a3b8',
            backgroundColor: 'rgba(148, 163, 184, 0.16)',
            borderWidth: 2,
            borderDash: [4, 4],
            pointRadius: 3,
            pointBackgroundColor: '#64748b',
          },
          {
            label: '後測平均',
            data: m.criteriaStats.map((c) => Number(c.post.toFixed(2))),
            borderColor: '#2563eb',
            backgroundColor: 'rgba(37, 99, 235, 0.2)',
            borderWidth: 2.5,
            pointRadius: 3.5,
            pointBackgroundColor: '#1e3a8a',
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          r: {
            min: 0,
            max: 5,
            ticks: {
              stepSize: 1,
              backdropColor: 'transparent',
              font: { size: 10 },
              color: '#94a3b8',
            },
            grid: { color: 'rgba(15, 23, 42, 0.08)' },
            angleLines: { color: 'rgba(15, 23, 42, 0.08)' },
            pointLabels: {
              font: { size: 11.5, weight: '700' },
              color: '#334155',
            },
          },
        },
        plugins: {
          legend: {
            position: 'bottom',
            labels: { boxWidth: 10, padding: 10, font: { size: 11, weight: '600' } },
          },
          tooltip: {
            callbacks: {
              label: (item) => ` ${item.dataset.label}：${Number(item.raw).toFixed(1)} 分`,
            },
          },
        },
      },
    });
  }

  function renderCefrCard(m) {
    document.getElementById('cefrBanner').innerHTML = `
      <div>
        <div class="banner-sub">CEFR 至少升一級</div>
        <div class="banner-big">${m.cefrUpgradePct}% <span style="font-size:13px;font-weight:600;color:#64748b;">(${m.cefrUpgraded.toLocaleString()} / ${m.n.toLocaleString()})</span></div>
      </div>
      <span class="banner-pill emerald">維持 ${m.cefrSame} 人</span>
    `;

    const ctxCanvas = document.getElementById('cefrChart').getContext('2d');
    if (charts.cefr) charts.cefr.destroy();
    charts.cefr = new Chart(ctxCanvas, {
      type: 'bar',
      data: {
        labels: CEFR_BANDS,
        datasets: [
          {
            label: '前測人數',
            data: CEFR_BANDS.map((b) => m.cefrPre[b]),
            backgroundColor: '#cbd5e1',
            borderRadius: 6,
            barPercentage: 0.75,
          },
          {
            label: '後測人數',
            data: CEFR_BANDS.map((b) => m.cefrPost[b]),
            backgroundColor: '#2563eb',
            borderRadius: 6,
            barPercentage: 0.75,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'top',
            align: 'end',
            labels: { boxWidth: 10, padding: 8, font: { size: 11, weight: '600' } },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { font: { size: 11.5, weight: '700' }, color: '#334155' },
          },
          y: {
            beginAtZero: true,
            grid: { color: 'rgba(15, 23, 42, 0.05)' },
            ticks: { precision: 0, font: { size: 10.5 }, color: '#64748b' },
          },
        },
      },
    });
  }

  function renderScaffoldCard(m) {
    const stepCount = m.scaffoldSteps.length;
    const dropLabel =
      m.scaffoldDrop >= 0 ? `下降 ${m.scaffoldDropPct}%` : `上升 ${Math.abs(m.scaffoldDropPct)}%`;
    document.getElementById('scaffoldBanner').innerHTML = `
      <div>
        <div class="banner-sub">第 1 關 → 第 ${stepCount || '-'} 關平均提示</div>
        <div class="banner-big">${f1(m.scaffoldFirst)} → ${f1(m.scaffoldLast)} <span style="font-size:13px;font-weight:600;color:#64748b;">個</span></div>
      </div>
      <span class="banner-pill blue">${dropLabel}</span>
    `;

    const ctxCanvas = document.getElementById('scaffoldChart').getContext('2d');
    if (charts.scaffold) charts.scaffold.destroy();
    const grad = ctxCanvas.createLinearGradient(0, 0, 0, 170);
    grad.addColorStop(0, 'rgba(16, 185, 129, 0.28)');
    grad.addColorStop(1, 'rgba(16, 185, 129, 0.02)');

    charts.scaffold = new Chart(ctxCanvas, {
      type: 'line',
      data: {
        labels: m.scaffoldSteps.map((s) => `第 ${s.step} 關`),
        datasets: [
          {
            label: '平均鷹架數',
            data: m.scaffoldSteps.map((s) => Number(s.avg.toFixed(2))),
            borderColor: '#059669',
            backgroundColor: grad,
            fill: true,
            tension: 0.35,
            borderWidth: 2.8,
            pointRadius: 4,
            pointBackgroundColor: '#ffffff',
            pointBorderColor: '#059669',
            pointBorderWidth: 2.2,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (item) => {
                const st = m.scaffoldSteps[item.dataIndex];
                return ` 平均 ${Number(item.raw).toFixed(2)} 個鷹架（n=${st.count}）`;
              },
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { font: { size: 11, weight: '600' }, color: '#475569' },
          },
          y: {
            min: 0,
            max: 4,
            ticks: { stepSize: 1, font: { size: 10.5 }, color: '#64748b' },
            grid: { color: 'rgba(15, 23, 42, 0.05)' },
          },
        },
      },
    });
  }

  function renderRow3(ctx, m) {
    const drillCard = document.getElementById('drilldownCard');
    const drillEyebrow = document.getElementById('drilldownEyebrow');
    const drillTitle = document.getElementById('drilldownTitle');
    const sortPills = document.getElementById('drilldownSortPills');
    const drillList = document.getElementById('drilldownList');

    if (charts.practiceDist) {
      charts.practiceDist.destroy();
      charts.practiceDist = null;
    }

    if (ctx.level !== 'practice') {
      drillCard.className = 'bento-card card-drilldown span-8';
      const childLabelMap = {
        school: '各校學習成果比較（點擊進入學校）',
        teacher: '各老師指導成果比較（點擊進入老師）',
        class: '各班級學習成果比較（點擊進入班級）',
        practice: '本班各練習單元比較（點擊進入練習）',
      };
      drillEyebrow.textContent = `下鑽探索 · 共 ${ctx.children.length} 項`;
      drillTitle.textContent = childLabelMap[ctx.childrenType] || '下一層比較';

      sortPills.classList.remove('hidden');
      sortPills.innerHTML = `
        <button type="button" class="pill-btn ${state.childSort === 'delta_desc' ? 'active' : ''}" data-sort="delta_desc">依進步幅度</button>
        <button type="button" class="pill-btn ${state.childSort === 'post_desc' ? 'active' : ''}" data-sort="post_desc">依後測均分</button>
        <button type="button" class="pill-btn ${state.childSort === 'rate_desc' ? 'active' : ''}" data-sort="rate_desc">依完成率</button>
      `;
      sortPills.querySelectorAll('.pill-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.childSort = btn.dataset.sort;
          renderRow3(lastCtx, lastMetrics);
        });
      });

      const sorted = [...ctx.children].sort((a, b) => {
        if (state.childSort === 'post_desc') return b.metrics.postAvg - a.metrics.postAvg;
        if (state.childSort === 'rate_desc') return b.metrics.completionRate - a.metrics.completionRate;
        return b.metrics.delta - a.metrics.delta;
      });

      drillList.className = 'drilldown-list';
      drillList.innerHTML = sorted
        .map((ch) => {
          const cm = ch.metrics;
          const skillTag = ch.skill
            ? `<span class="skill-badge ${ch.skill === 'writing' ? 'skill-writing' : 'skill-speaking'}">${
                ch.skill === 'writing' ? '寫作' : '口說'
              }</span>`
            : '';
          return `
            <button type="button" class="drill-item" data-child-id="${ch.id}">
              <div class="drill-item-top">
                <div>
                  <div class="drill-name">${escapeHtml(ch.title)} ${skillTag}</div>
                  <div class="drill-sub">${escapeHtml(ch.subtitle)}</div>
                </div>
                <span class="drill-enter" aria-hidden="true">→</span>
              </div>
              <div class="drill-metrics">
                <div class="drill-score"><span class="pre">${f1(cm.preAvg)}</span> → ${f1(cm.postAvg)}</div>
                <span class="drill-delta ${cm.delta < 0 ? 'negative' : ''}">${signedF1(cm.delta)} (+${cm.deltaPct}%)</span>
              </div>
              <div class="drill-bar-wrap">
                <div class="drill-bar-track">
                  <div class="drill-bar-fill" style="width:${cm.completionRate}%"></div>
                </div>
                <div class="drill-foot">
                  <span>完成率 ${cm.completionRate}% (${cm.n}/${cm.total})</span>
                  <span>CEFR 升等 ${cm.cefrUpgradePct}%</span>
                </div>
              </div>
            </button>
          `;
        })
        .join('');

      drillList.querySelectorAll('.drill-item').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = Number(btn.dataset.childId);
          if (ctx.childrenType === 'school') navigateTo({ schoolId: id });
          else if (ctx.childrenType === 'teacher') navigateTo({ schoolId: state.schoolId, teacherId: id });
          else if (ctx.childrenType === 'class')
            navigateTo({ schoolId: state.schoolId, teacherId: state.teacherId, classId: id });
          else if (ctx.childrenType === 'practice')
            navigateTo({
              schoolId: state.schoolId,
              teacherId: state.teacherId,
              classId: state.classId,
              practiceId: id,
            });
        });
      });
    } else {
      // Practice level: show score distribution histogram inside Row 3
      drillCard.className = 'bento-card card-drilldown span-8';
      drillEyebrow.textContent = `分數分布直方圖 · n = ${m.n}`;
      drillTitle.textContent = '全班前測 vs 後測分數區間分布';
      sortPills.classList.add('hidden');
      sortPills.innerHTML = '';

      drillList.className = '';
      drillList.innerHTML = `<div style="height:230px;position:relative;"><canvas id="practiceDistChart"></canvas></div>`;

      const bins = ['0–1 分', '1–2 分', '2–3 分', '3–4 分', '4–5 分'];
      const preBins = [0, 0, 0, 0, 0];
      const postBins = [0, 0, 0, 0, 0];
      const binIndex = (v) => Math.min(4, Math.max(0, Math.floor(v)));
      for (const r of m.completedRecords) {
        preBins[binIndex(mean4(r.pre))]++;
        postBins[binIndex(mean4(r.post))]++;
      }

      const pCanvas = document.getElementById('practiceDistChart').getContext('2d');
      charts.practiceDist = new Chart(pCanvas, {
        type: 'bar',
        data: {
          labels: bins,
          datasets: [
            { label: '前測人數', data: preBins, backgroundColor: '#cbd5e1', borderRadius: 6 },
            { label: '後測人數', data: postBins, backgroundColor: '#2563eb', borderRadius: 6 },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { position: 'top', align: 'end', labels: { boxWidth: 10, font: { size: 11.5 } } },
          },
          scales: {
            x: { grid: { display: false } },
            y: { beginAtZero: true, ticks: { precision: 0 }, grid: { color: 'rgba(15,23,42,0.05)' } },
          },
        },
      });
    }

    renderSpotlightCard(ctx, m);
  }

  function renderSpotlightCard(ctx, m) {
    const eyebrow = document.getElementById('spotlightEyebrow');
    const title = document.getElementById('spotlightTitle');
    const body = document.getElementById('spotlightBody');

    // Rank top classes (for platform/school/teacher) or top students (for class/practice)
    let rankItems = [];
    if (ctx.level === 'platform' || ctx.level === 'school' || ctx.level === 'teacher') {
      eyebrow.textContent = '成效標竿 · 點擊查看詳細排行';
      title.textContent = '進步最多班級 Top 4';

      const classCandidates = [];
      for (const s of DATA.schools) {
        if (state.schoolId !== null && s.id !== state.schoolId) continue;
        for (const t of s.teachers) {
          if (state.teacherId !== null && t.id !== state.teacherId) continue;
          for (const c of t.classes) {
            const cRecs = index.allRecords.filter((r) => r.classId === c.id);
            const cm = computeMetrics(cRecs, c.students.length);
            classCandidates.push({
              name: c.name,
              sub: `${s.name.replace('高級中學', '')} · ${t.name}`,
              delta: cm.delta,
              pre: cm.preAvg,
              post: cm.postAvg,
            });
          }
        }
      }
      rankItems = classCandidates.sort((a, b) => b.delta - a.delta).slice(0, 4);
    } else {
      eyebrow.textContent = '學生表現亮點';
      title.textContent = '進步最多學生 Top 4';
      if (ctx.level === 'practice') {
        rankItems = m.completedRecords
          .map((r) => {
            const pre = mean4(r.pre);
            const post = mean4(r.post);
            return {
              name: r.studentName,
              sub: `${r.pre.cefr} → ${r.post.cefr} · ${f1(pre)}→${f1(post)}`,
              delta: post - pre,
            };
          })
          .sort((a, b) => b.delta - a.delta)
          .slice(0, 4);
      } else {
        // Class level: aggregate per student
        const stMap = new Map();
        for (const r of m.completedRecords) {
          if (!stMap.has(r.studentId)) {
            stMap.set(r.studentId, { name: r.studentName, pres: [], posts: [] });
          }
          const entry = stMap.get(r.studentId);
          entry.pres.push(mean4(r.pre));
          entry.posts.push(mean4(r.post));
        }
        rankItems = Array.from(stMap.values())
          .map((s) => {
            const pre = s.pres.reduce((a, b) => a + b, 0) / s.pres.length;
            const post = s.posts.reduce((a, b) => a + b, 0) / s.posts.length;
            return {
              name: s.name,
              sub: `完成 ${s.posts.length} 份 · ${f1(pre)}→${f1(post)}`,
              delta: post - pre,
            };
          })
          .sort((a, b) => b.delta - a.delta)
          .slice(0, 4);
      }
    }

    const rankHtml = rankItems
      .map(
        (it, idx) => `
        <div class="rank-row">
          <div class="rank-left">
            <span class="rank-num ${idx < 3 ? `top-${idx + 1}` : ''}">${idx + 1}</span>
            <div class="rank-info">
              <span class="rank-name">${escapeHtml(it.name)}</span>
              <span class="rank-sub">${escapeHtml(it.sub)}</span>
            </div>
          </div>
          <span class="rank-gain">${signedF1(it.delta)} 分</span>
        </div>
      `
      )
      .join('');

    const w = m.skillSummary[0];
    const sp = m.skillSummary[1];
    const skillBoxHtml =
      w.n > 0 || sp.n > 0
        ? `
        <div class="skill-compare-box">
          <div class="skill-compare-title">寫作 vs 口說能力對照</div>
          <div class="skill-compare-grid">
            <div class="skill-mini">
              <div class="skill-mini-label">寫作 (n=${w.n})</div>
              <div class="skill-mini-val">${w.n > 0 ? `${f1(w.preAvg)} → ${f1(w.postAvg)}` : '--'}</div>
              <div class="skill-mini-delta">${w.n > 0 ? `${signedF1(w.delta)} 分` : '無樣本'}</div>
            </div>
            <div class="skill-mini">
              <div class="skill-mini-label">口說 (n=${sp.n})</div>
              <div class="skill-mini-val">${sp.n > 0 ? `${f1(sp.preAvg)} → ${f1(sp.postAvg)}` : '--'}</div>
              <div class="skill-mini-delta">${sp.n > 0 ? `${signedF1(sp.delta)} 分` : '無樣本'}</div>
            </div>
          </div>
        </div>
      `
        : '';

    body.innerHTML = `<div class="rank-list">${rankHtml}</div>${skillBoxHtml}`;
  }

  // Row 4: Student Roster (Class & Practice Levels)
  function renderStudentsCard(ctx) {
    const card = document.getElementById('studentsCard');
    if (ctx.level !== 'class' && ctx.level !== 'practice') {
      card.classList.add('hidden');
      return;
    }
    card.classList.remove('hidden');

    const thead = document.getElementById('studentsThead');
    const tbody = document.getElementById('studentsTbody');

    let rows = [];
    if (ctx.level === 'practice') {
      document.getElementById('studentsEyebrow').textContent = `單份練習作答明細 · ${ctx.entity.title}`;
      document.getElementById('studentsTitle').textContent = `學生名單與成績（${ctx.entity.cls.students.length} 位）`;

      rows = ctx.records.map((r) => {
        const pre = r.pre ? mean4(r.pre) : null;
        const post = r.post ? mean4(r.post) : null;
        const delta = pre !== null && post !== null ? post - pre : null;
        return {
          studentId: r.studentId,
          name: r.studentName,
          status: r.status,
          pre,
          post,
          delta,
          preCefr: r.pre?.cefr || null,
          postCefr: r.post?.cefr || null,
          scaffolds: Array.isArray(r.scaffoldsPerActivity) ? r.scaffoldsPerActivity : [],
          minutes: typeof r.minutesSpent === 'number' ? r.minutesSpent : 0,
          progressText: `${r.activitiesDone}/${r.activityCount} 關`,
          rawRecord: r,
        };
      });
    } else {
      // Class level: aggregate per student across class practices
      document.getElementById('studentsEyebrow').textContent = `班級學期彙總 · 點擊列看各練習明細`;
      document.getElementById('studentsTitle').textContent = `學生名單與成長總覽（${ctx.entity.students.length} 位）`;

      rows = ctx.entity.students.map((st) => {
        const stRecs = ctx.records.filter((r) => r.studentId === st.id);
        const comp = stRecs.filter((r) => r.status === 'completed' && r.pre && r.post);
        const prog = stRecs.filter((r) => r.status === 'in_progress');
        const status =
          comp.length > 0 ? 'completed' : prog.length > 0 ? 'in_progress' : 'not_started';

        const pre =
          comp.length > 0
            ? comp.reduce((a, r) => a + mean4(r.pre), 0) / comp.length
            : prog.length > 0 && prog[0].pre
            ? mean4(prog[0].pre)
            : null;
        const post =
          comp.length > 0 ? comp.reduce((a, r) => a + mean4(r.post), 0) / comp.length : null;
        const delta = pre !== null && post !== null ? post - pre : null;

        // First completed preCefr vs latest completed postCefr
        const orderedComp = [...comp].sort((a, b) => (a.startDate || '').localeCompare(b.startDate || ''));
        const preCefr = orderedComp.length > 0 ? orderedComp[0].pre.cefr : prog[0]?.pre?.cefr || null;
        const postCefr =
          orderedComp.length > 0 ? orderedComp[orderedComp.length - 1].post.cefr : null;

        const minutes = stRecs.reduce(
          (a, r) => a + (typeof r.minutesSpent === 'number' ? r.minutesSpent : 0),
          0
        );

        // Average scaffolds at each step across completed practices
        const stepAvgs = [];
        const maxL = comp.reduce(
          (mx, r) => Math.max(mx, Array.isArray(r.scaffoldsPerActivity) ? r.scaffoldsPerActivity.length : 0),
          0
        );
        for (let i = 0; i < maxL; i++) {
          const vals = comp
            .map((r) => r.scaffoldsPerActivity?.[i])
            .filter((v) => typeof v === 'number');
          if (vals.length) {
            stepAvgs.push(Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10);
          }
        }

        return {
          studentId: st.id,
          name: st.name,
          status,
          pre,
          post,
          delta,
          preCefr,
          postCefr,
          scaffolds: stepAvgs,
          minutes,
          progressText: `${comp.length}/${stRecs.length} 份完成`,
          studentRecords: stRecs,
        };
      });
    }

    // Apply filters & search
    const q = state.studentSearch.trim().toLowerCase();
    const filtered = rows.filter((r) => {
      if (state.studentStatus !== 'all' && r.status !== state.studentStatus) return false;
      if (q && !r.name.toLowerCase().includes(q)) return false;
      return true;
    });

    filtered.sort((a, b) => {
      if (state.studentSort === 'delta_desc') return (b.delta ?? -99) - (a.delta ?? -99);
      if (state.studentSort === 'post_desc') return (b.post ?? -99) - (a.post ?? -99);
      if (state.studentSort === 'pre_asc') return (a.pre ?? 99) - (b.pre ?? 99);
      return a.name.localeCompare(b.name, 'zh-Hant');
    });

    thead.innerHTML = `
      <tr>
        <th>學生姓名</th>
        <th>完成狀態</th>
        <th>前測均分</th>
        <th>後測均分</th>
        <th>進步幅度</th>
        <th>CEFR 變化</th>
        <th>鷹架使用趨勢</th>
        <th>投入時間</th>
      </tr>
    `;

    if (filtered.length === 0) {
      tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;padding:24px;color:#64748b;">沒有符合條件的學生紀錄</td></tr>`;
      return;
    }

    const statusLabelMap = {
      completed: '已完成',
      in_progress: '進行中',
      not_started: '未開始',
    };

    tbody.innerHTML = filtered
      .map((r) => {
        const preTxt = r.pre !== null ? f1(r.pre) : '—';
        const postTxt = r.post !== null ? f1(r.post) : '—';
        const deltaTxt =
          r.delta !== null
            ? `<span class="drill-delta ${r.delta < 0 ? 'negative' : ''}">${signedF1(r.delta)}</span>`
            : '<span style="color:#94a3b8;">—</span>';

        let cefrHtml = '<span style="color:#94a3b8;">—</span>';
        if (r.preCefr && r.postCefr) {
          const up = (CEFR_IDX[r.postCefr] ?? 0) > (CEFR_IDX[r.preCefr] ?? 0);
          cefrHtml = `<span class="cefr-badge">${r.preCefr}</span> → <span class="cefr-badge ${
            up ? 'up' : ''
          }">${r.postCefr}</span>`;
        } else if (r.preCefr) {
          cefrHtml = `<span class="cefr-badge">${r.preCefr}</span> → <span style="color:#94a3b8;">進行中</span>`;
        }

        const sparkHtml =
          r.scaffolds.length > 0
            ? `<div class="spark-bars" title="${r.scaffolds.join(' → ')}">${r.scaffolds
                .map((v, idx) => {
                  const h = Math.max(3, Math.round((v / 4) * 16));
                  const isLast = idx === r.scaffolds.length - 1;
                  return `<span class="spark-bar ${isLast ? 'last' : ''}" style="height:${h}px"></span>`;
                })
                .join('')}</div> <span style="font-size:11px;color:#64748b;margin-left:4px;">${r.scaffolds[0]}→${
                r.scaffolds[r.scaffolds.length - 1]
              }</span>`
            : '<span style="color:#94a3b8;">—</span>';

        return `
          <tr data-student-id="${r.studentId}">
            <td>
              <strong>${escapeHtml(r.name)}</strong>
              <div style="font-size:11px;color:#64748b;">${escapeHtml(r.progressText)}</div>
            </td>
            <td><span class="status-pill ${r.status}">${statusLabelMap[r.status]}</span></td>
            <td>${preTxt}</td>
            <td><strong>${postTxt}</strong></td>
            <td>${deltaTxt}</td>
            <td>${cefrHtml}</td>
            <td>${sparkHtml}</td>
            <td>${r.minutes > 0 ? `${r.minutes} 分鐘` : '—'}</td>
          </tr>
        `;
      })
      .join('');

    tbody.querySelectorAll('tr[data-student-id]').forEach((tr) => {
      tr.addEventListener('click', () => {
        const sid = Number(tr.dataset.studentId);
        const rowObj = rows.find((x) => x.studentId === sid);
        if (rowObj) openStudentModal(rowObj, ctx);
      });
    });
  }

  // Detail Modal System (Bento Card Click Expansion)
  function clearModalCharts() {
    if (charts.modalA) {
      charts.modalA.destroy();
      charts.modalA = null;
    }
    if (charts.modalB) {
      charts.modalB.destroy();
      charts.modalB = null;
    }
  }

  function closeModal() {
    clearModalCharts();
    document.getElementById('detailModal').classList.add('hidden');
  }

  function openModal(type) {
    if (!lastCtx || !lastMetrics) return;
    clearModalCharts();
    const modal = document.getElementById('detailModal');
    const eyebrow = document.getElementById('modalEyebrow');
    const title = document.getElementById('modalTitle');
    const body = document.getElementById('modalBody');
    const m = lastMetrics;
    const ctx = lastCtx;

    if (type === 'score') {
      eyebrow.textContent = `${LEVEL_NAMES[ctx.level]} · 深入分析（樣本數 n=${m.n}）`;
      title.textContent = '分數分布與前後測對照散點圖';
      body.innerHTML = `
        <div class="modal-grid-2">
          <div class="modal-panel">
            <h4>分數區間分布（前測 vs 後測）</h4>
            <div class="modal-chart-wrap"><canvas id="modalChartA"></canvas></div>
          </div>
          <div class="modal-panel">
            <h4>前後測個人散點（對角線以上＝進步）</h4>
            <div class="modal-chart-wrap"><canvas id="modalChartB"></canvas></div>
          </div>
        </div>
        <div class="modal-panel">
          <h4>統計摘要</h4>
          <p style="margin:0;font-size:13.5px;line-height:1.6;color:#334155;">
            在 <strong>${m.n.toLocaleString()}</strong> 筆已完成作答中，共有 <strong>${
        m.completedRecords.filter((r) => mean4(r.post) > mean4(r.pre)).length
      }</strong> 筆（${
        m.n > 0
          ? Math.round(
              (m.completedRecords.filter((r) => mean4(r.post) > mean4(r.pre)).length / m.n) * 100
            )
          : 0
      }%）後測高於前測；整體平均由 <strong>${f1(m.preAvg)}</strong> 分提升至 <strong>${f1(
        m.postAvg
      )}</strong> 分（${signedF1(m.delta)} 分）。
          </p>
        </div>
      `;

      modal.classList.remove('hidden');

      const bins = ['0–1', '1–2', '2–3', '3–4', '4–5'];
      const preBins = [0, 0, 0, 0, 0];
      const postBins = [0, 0, 0, 0, 0];
      const bi = (v) => Math.min(4, Math.max(0, Math.floor(v)));
      for (const r of m.completedRecords) {
        preBins[bi(mean4(r.pre))]++;
        postBins[bi(mean4(r.post))]++;
      }
      charts.modalA = new Chart(document.getElementById('modalChartA').getContext('2d'), {
        type: 'bar',
        data: {
          labels: bins,
          datasets: [
            { label: '前測', data: preBins, backgroundColor: '#cbd5e1', borderRadius: 5 },
            { label: '後測', data: postBins, backgroundColor: '#2563eb', borderRadius: 5 },
          ],
        },
        options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true } } },
      });

      const maxScatter = 420;
      const stride = Math.max(1, Math.floor(m.completedRecords.length / maxScatter));
      const sampled = [];
      for (let i = 0; i < m.completedRecords.length && sampled.length < maxScatter; i += stride) {
        const r = m.completedRecords[i];
        sampled.push({
          x: Number(mean4(r.pre).toFixed(2)),
          y: Number(mean4(r.post).toFixed(2)),
        });
      }
      charts.modalB = new Chart(document.getElementById('modalChartB').getContext('2d'), {
        type: 'scatter',
        data: {
          datasets: [
            {
              label: '學生前/後測',
              data: sampled,
              backgroundColor: 'rgba(37, 99, 235, 0.45)',
              pointRadius: 3.2,
            },
            {
              label: '無變化線 (y=x)',
              data: [
                { x: 0, y: 0 },
                { x: 5, y: 5 },
              ],
              type: 'line',
              borderColor: '#94a3b8',
              borderDash: [5, 5],
              pointRadius: 0,
              borderWidth: 1.5,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: {
            x: { min: 0, max: 5, title: { display: true, text: '前測分數' } },
            y: { min: 0, max: 5, title: { display: true, text: '後測分數' } },
          },
        },
      });
    } else if (type === 'completion') {
      eyebrow.textContent = `${LEVEL_NAMES[ctx.level]} · 學習進度與時間`;
      title.textContent = '週次完成趨勢與投入時數';

      // Group completed records by week of postDate
      const weekMap = new Map();
      for (const r of m.completedRecords) {
        if (!r.postDate) continue;
        const d = new Date(r.postDate + 'T00:00:00Z');
        const day = d.getUTCDay();
        const diff = d.getUTCDate() - day + (day === 0 ? -6 : 1);
        const monday = new Date(d.setUTCDate(diff)).toISOString().slice(0, 10);
        if (!weekMap.has(monday)) weekMap.set(monday, { count: 0, sumPost: 0 });
        const w = weekMap.get(monday);
        w.count++;
        w.sumPost += mean4(r.post);
      }
      const weeks = Array.from(weekMap.entries()).sort((a, b) => a[0].localeCompare(b[0]));

      body.innerHTML = `
        <div class="modal-panel">
          <h4>各週完成人數趨勢（依 postDate 統計）</h4>
          <div class="modal-chart-wrap"><canvas id="modalChartA"></canvas></div>
        </div>
        <div class="modal-grid-2">
          <div class="modal-panel">
            <h4>參與概況</h4>
            <p style="margin:0;font-size:13.5px;line-height:1.7;">
              總分派紀錄：<strong>${m.total}</strong> 筆（涵蓋 <strong>${m.uniqueStudents}</strong> 位學生）<br/>
              已完成：<strong>${m.n}</strong> 筆（${m.completionRate}%）<br/>
              進行中：<strong>${m.inProgressCount}</strong> 筆 · 未開始：<strong>${m.notStartedCount}</strong> 筆
            </p>
          </div>
          <div class="modal-panel">
            <h4>學習投入統計</h4>
            <p style="margin:0;font-size:13.5px;line-height:1.7;">
              平均每份完成耗時：<strong>${m.avgMinutesCompleted} 分鐘</strong><br/>
              平均主動調用 AI 建議：<strong>${f1(m.avgAdviceCompleted)} 次</strong><br/>
              累計總投入時間：<strong>${Math.round(m.totalMinutesAll / 60)} 小時</strong>
            </p>
          </div>
        </div>
      `;
      modal.classList.remove('hidden');

      charts.modalA = new Chart(document.getElementById('modalChartA').getContext('2d'), {
        type: 'bar',
        data: {
          labels: weeks.map((w) => `${w[0].slice(5).replace('-', '/')} 週`),
          datasets: [
            {
              label: '完成筆數',
              data: weeks.map((w) => w[1].count),
              backgroundColor: '#10b981',
              borderRadius: 6,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: { y: { beginAtZero: true, ticks: { precision: 0 } } },
        },
      });
    } else if (type === 'ai') {
      eyebrow.textContent = `AIEnglishWise · AI 教學決策支援`;
      title.textContent = 'AI 深度診斷與下一步行動建議';
      body.innerHTML = `
        <div class="modal-panel" style="background:linear-gradient(135deg,#eff6ff,#f8fafc);border-color:#bfdbfe;">
          <h4>核心診斷摘要</h4>
          <p style="margin:0;font-size:14.5px;line-height:1.7;color:#1e293b;">${generateAiInsight(ctx, m)}</p>
        </div>
        <div class="modal-grid-2">
          <div class="modal-panel">
            <h4>優勢亮點（${escapeHtml(m.bestCrit.zh)}）</h4>
            <p style="margin:0;font-size:13.5px;line-height:1.65;color:#334155;">
              前測平均 <strong>${f1(m.bestCrit.pre)}</strong> 提升至後測 <strong>${f1(
        m.bestCrit.post
      )}</strong>（<strong>${signedF1(m.bestCrit.delta)}</strong>），為四項向度進步幅度之最。學生已能逐步脫離高階鷹架，在相同主題中建立更完整的表達結構。
            </p>
          </div>
          <div class="modal-panel">
            <h4>教學介入建議（${escapeHtml(m.focusCrit.zh)}）</h4>
            <p style="margin:0;font-size:13.5px;line-height:1.65;color:#334155;">
              目前後測平均為 <strong>${f1(m.focusCrit.post)}</strong>（進步 ${signedF1(
        m.focusCrit.delta
      )}），相對其他向度仍有提升空間。建議安排 10 分鐘微課程針對「${escapeHtml(
        m.focusCrit.zh
      )}」進行常見錯誤拆解與同儕互評。
            </p>
          </div>
        </div>
      `;
      modal.classList.remove('hidden');
    } else if (type === 'criteria') {
      eyebrow.textContent = `四項核心向度 · 樣本數 n=${m.n}`;
      title.textContent = '四向度前測 vs 後測分組比較';
      body.innerHTML = `
        <div class="modal-panel">
          <h4>分組長條圖對照</h4>
          <div class="modal-chart-wrap"><canvas id="modalChartA"></canvas></div>
        </div>
        <div class="modal-panel">
          <h4>各項指標詳細數值</h4>
          <table class="matrix-table">
            <thead>
              <tr><th>向度（中文）</th><th>英文指標</th><th>前測平均</th><th>後測平均</th><th>進步幅度</th><th>相對增幅</th></tr>
            </thead>
            <tbody>
              ${m.criteriaStats
                .map((c) => {
                  const pct = c.pre > 0 ? Math.round((c.delta / c.pre) * 100) : 0;
                  return `<tr>
                    <td><strong>${escapeHtml(c.zh)}</strong></td>
                    <td>${escapeHtml(c.en)}</td>
                    <td>${f1(c.pre)}</td>
                    <td><strong>${f1(c.post)}</strong></td>
                    <td class="matrix-cell-up">${signedF1(c.delta)}</td>
                    <td>+${pct}%</td>
                  </tr>`;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      `;
      modal.classList.remove('hidden');
      charts.modalA = new Chart(document.getElementById('modalChartA').getContext('2d'), {
        type: 'bar',
        data: {
          labels: m.criteriaStats.map((c) => c.zh),
          datasets: [
            { label: '前測平均', data: m.criteriaStats.map((c) => Number(c.pre.toFixed(2))), backgroundColor: '#cbd5e1', borderRadius: 6 },
            { label: '後測平均', data: m.criteriaStats.map((c) => Number(c.post.toFixed(2))), backgroundColor: '#2563eb', borderRadius: 6 },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: { y: { min: 0, max: 5 } },
        },
      });
    } else if (type === 'cefr') {
      eyebrow.textContent = `CEFR 能力遷移矩陣 · 樣本數 n=${m.n}`;
      title.textContent = '前測 → 後測 CEFR 等級流向人數矩陣';
      body.innerHTML = `
        <div class="modal-panel">
          <h4>直列：前測 CEFR ／ 橫欄：後測 CEFR（綠色為晉升等級）</h4>
          <table class="matrix-table">
            <thead>
              <tr>
                <th>前測 ＼ 後測</th>
                ${CEFR_BANDS.map((b) => `<th>${b}</th>`).join('')}
              </tr>
            </thead>
            <tbody>
              ${CEFR_BANDS.map((preB, ri) => {
                return `<tr>
                  <th>${preB}</th>
                  ${CEFR_BANDS.map((postB, ci) => {
                    const cnt = m.cefrMatrix[preB][postB];
                    const cls =
                      cnt === 0
                        ? 'matrix-cell-zero'
                        : ci > ri
                        ? 'matrix-cell-up'
                        : ci === ri
                        ? 'matrix-cell-same'
                        : '';
                    return `<td class="${cls}">${cnt}</td>`;
                  }).join('')}
                </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
        <div class="modal-panel">
          <p style="margin:0;font-size:13.5px;color:#334155;">
            總計 <strong>${m.cefrUpgraded}</strong> 人次（<strong>${m.cefrUpgradePct}%</strong>）至少晉升一級，<strong>${m.cefrSame}</strong> 人次維持原級，<strong>${m.cefrDown}</strong> 人次微幅下修。
          </p>
        </div>
      `;
      modal.classList.remove('hidden');
    } else if (type === 'scaffold') {
      eyebrow.textContent = `自主表達進程 · 鷹架（0–4 個 AI 提示）`;
      title.textContent = '各關卡鷹架使用數量明細';
      body.innerHTML = `
        <div class="modal-panel">
          <h4>各關卡平均提示數</h4>
          <table class="matrix-table">
            <thead>
              <tr><th>關卡順序</th><th>樣本數 (n)</th><th>平均使用鷹架數</th><th>較第 1 關變化</th></tr>
            </thead>
            <tbody>
              ${m.scaffoldSteps
                .map((s) => {
                  const diff = s.avg - m.scaffoldFirst;
                  return `<tr>
                    <td><strong>第 ${s.step} 關</strong></td>
                    <td>${s.count.toLocaleString()}</td>
                    <td><strong>${s.avg.toFixed(2)}</strong> 個</td>
                    <td class="${diff <= 0 ? 'matrix-cell-up' : ''}">${signedF1(diff)}</td>
                  </tr>`;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      `;
      modal.classList.remove('hidden');
    } else if (type === 'spotlight') {
      eyebrow.textContent = `${LEVEL_NAMES[ctx.level]} · 寫作 vs 口說`;
      title.textContent = '技能成效對比與四向度差值';
      const w = m.skillSummary[0];
      const sp = m.skillSummary[1];
      body.innerHTML = `
        <div class="modal-grid-2">
          <div class="modal-panel">
            <h4>寫作練習 (n=${w.n})</h4>
            <p style="margin:0;font-size:14px;line-height:1.7;">
              前測平均：<strong>${w.n ? f1(w.preAvg) : '--'}</strong><br/>
              後測平均：<strong>${w.n ? f1(w.postAvg) : '--'}</strong><br/>
              平均進步：<strong style="color:#059669;">${w.n ? signedF1(w.delta) : '--'} 分</strong>
            </p>
          </div>
          <div class="modal-panel">
            <h4>口說練習 (n=${sp.n})</h4>
            <p style="margin:0;font-size:14px;line-height:1.7;">
              前測平均：<strong>${sp.n ? f1(sp.preAvg) : '--'}</strong><br/>
              後測平均：<strong>${sp.n ? f1(sp.postAvg) : '--'}</strong><br/>
              平均進步：<strong style="color:#059669;">${sp.n ? signedF1(sp.delta) : '--'} 分</strong>
            </p>
          </div>
        </div>
      `;
      modal.classList.remove('hidden');
    }
  }

  function openStudentModal(rowObj, ctx) {
    clearModalCharts();
    const modal = document.getElementById('detailModal');
    const eyebrow = document.getElementById('modalEyebrow');
    const title = document.getElementById('modalTitle');
    const body = document.getElementById('modalBody');

    eyebrow.textContent = ctx.level === 'practice' ? `單份練習詳情 · ${ctx.entity.title}` : `班級個人學習履歷 · ${ctx.entity.name}`;
    title.textContent = `${rowObj.name} 的表現明細`;

    const records = ctx.level === 'practice' ? [rowObj.rawRecord] : rowObj.studentRecords;

    body.innerHTML = records
      .map((r) => {
        if (r.status === 'not_started') {
          return `<div class="modal-panel">
            <h4>${escapeHtml(r.practiceTitle)} <span class="status-pill not_started">未開始</span></h4>
            <p style="margin:0;font-size:13px;color:#64748b;">尚無前測與練習作答紀錄。</p>
          </div>`;
        }
        const pre = mean4(r.pre);
        const post = r.post ? mean4(r.post) : null;
        return `<div class="modal-panel">
          <h4>${escapeHtml(r.practiceTitle)} · ${r.skill === 'writing' ? '寫作' : '口說'} <span class="status-pill ${r.status}">${
          r.status === 'completed' ? '已完成' : '進行中'
        }</span></h4>
          <p style="margin:0 0 10px;font-size:13px;color:#475569;">
            前測 <strong>${f1(pre)}</strong> (${r.pre.cefr}) → 後測 <strong>${post !== null ? f1(post) : '進行中'}</strong> ${
          r.post ? `(${r.post.cefr})` : ''
        } · 鷹架序列：[${(r.scaffoldsPerActivity || []).join(' → ')}] · 投入 ${r.minutesSpent || 0} 分鐘
          </p>
          <table class="matrix-table">
            <thead><tr><th>向度</th><th>前測</th><th>後測</th><th>變化</th></tr></thead>
            <tbody>
              ${CRITERIA.map((c) => {
                const pv = r.pre[c.key];
                const qv = r.post ? r.post[c.key] : null;
                return `<tr>
                  <td>${c.zh}</td>
                  <td>${f1(pv)}</td>
                  <td>${qv !== null ? f1(qv) : '—'}</td>
                  <td class="${qv !== null && qv - pv >= 0 ? 'matrix-cell-up' : ''}">${
                  qv !== null ? signedF1(qv - pv) : '—'
                }</td>
                </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>`;
      })
      .join('');

    modal.classList.remove('hidden');
  }

  // Event Listeners
  function bindEvents() {
    document.getElementById('brandHomeBtn').addEventListener('click', () => navigateTo({}));
    document.getElementById('brandHomeBtn').addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        navigateTo({});
      }
    });

    document.getElementById('backBtn').addEventListener('click', stepBack);

    document.querySelectorAll('.bento-card[data-modal]').forEach((card) => {
      card.addEventListener('click', () => openModal(card.dataset.modal));
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openModal(card.dataset.modal);
        }
      });
    });

    document.getElementById('modalCloseBtn').addEventListener('click', closeModal);
    document.getElementById('detailModal').addEventListener('click', (e) => {
      if (e.target.id === 'detailModal') closeModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeModal();
    });

    document.getElementById('studentSearch').addEventListener('input', (e) => {
      state.studentSearch = e.target.value;
      if (lastCtx) renderStudentsCard(lastCtx);
    });

    document.querySelectorAll('#studentStatusFilters .pill-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.studentStatus = btn.dataset.status;
        document.querySelectorAll('#studentStatusFilters .pill-btn').forEach((b) => {
          b.classList.toggle('active', b === btn);
        });
        if (lastCtx) renderStudentsCard(lastCtx);
      });
    });

    document.getElementById('studentSortSelect').addEventListener('change', (e) => {
      state.studentSort = e.target.value;
      if (lastCtx) renderStudentsCard(lastCtx);
    });
  }

  // Initialize
  bindEvents();
  renderAll();
})();
