(() => {
  'use strict';

  const CEFR_BANDS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
  const CEFR_INDEX = Object.fromEntries(CEFR_BANDS.map((b, i) => [b, i]));

  const STATUS_LABELS = {
    completed: '已完成',
    in_progress: '進行中',
    not_started: '未開始',
  };

  const SKILL_LABELS = {
    writing: '英文寫作',
    speaking: '英文口說',
  };

  let rawData = null;
  let state = {
    scope: { level: 'platform', schoolId: null, teacherId: null, classId: null, practiceId: null },
    slideIndex: 0,
    slides: [],
    currentContext: null,
    criteriaChartType: 'bar', // 'bar' | 'radar'
    rosterFilter: { search: '', status: 'all', practiceId: 'summary', sortBy: 'delta_desc' },
  };

  let chartInstances = [];
  let criteriaChartInstance = null;

  // =========================================================================
  // Math & Formatting Helpers
  // =========================================================================
  function round1(val) {
    return Math.round(val * 10) / 10;
  }

  function fmtScore(val) {
    if (val === null || val === undefined || Number.isNaN(val)) return '--';
    return val.toFixed(1);
  }

  function fmtDelta(val) {
    if (val === null || val === undefined || Number.isNaN(val)) return '--';
    const rounded = round1(val);
    if (rounded > 0) return '+' + rounded.toFixed(1);
    return rounded.toFixed(1);
  }

  function fmtPct(num, den) {
    if (!den) return 0;
    return Math.round((num / den) * 100);
  }

  function recordMean(scoreObj) {
    if (!scoreObj) return null;
    return (scoreObj.task + scoreObj.complexity + scoreObj.accuracy + scoreObj.pragmatics) / 4;
  }

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getWeekMonday(dateStr) {
    if (!dateStr) return null;
    const parts = dateStr.split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
    const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    const day = d.getUTCDay();
    const diff = day === 0 ? -6 : 1 - day;
    d.setUTCDate(d.getUTCDate() + diff);
    return d.toISOString().slice(0, 10);
  }

  function shortDate(iso) {
    if (!iso || iso.length < 10) return iso || '';
    return iso.slice(5).replace('-', '/');
  }

  // =========================================================================
  // Hierarchy & Scope Resolution
  // =========================================================================
  function collectClassRecords(school, teacher, classObj) {
    const studentNameById = new Map((classObj.students || []).map((s) => [s.id, s.name]));
    const recs = [];
    for (const practice of classObj.practices || []) {
      for (const result of practice.results || []) {
        recs.push({
          result,
          school,
          teacher,
          classObj,
          practice,
          studentName: studentNameById.get(result.studentId) || `學生 #${result.studentId}`,
        });
      }
    }
    return recs;
  }

  function collectPracticeRecords(school, teacher, classObj, practice) {
    const studentNameById = new Map((classObj.students || []).map((s) => [s.id, s.name]));
    return (practice.results || []).map((result) => ({
      result,
      school,
      teacher,
      classObj,
      practice,
      studentName: studentNameById.get(result.studentId) || `學生 #${result.studentId}`,
    }));
  }

  function resolveScope(scope) {
    const schools = rawData.schools || [];
    const breadcrumbs = [
      { label: '全部學校', scope: { level: 'platform', schoolId: null, teacherId: null, classId: null, practiceId: null } },
    ];

    if (scope.level === 'platform') {
      const records = [];
      for (const s of schools) {
        for (const t of s.teachers || []) {
          for (const c of t.classes || []) {
            records.push(...collectClassRecords(s, t, c));
          }
        }
      }
      const children = schools.map((s) => {
        const sRecs = [];
        for (const t of s.teachers || []) {
          for (const c of t.classes || []) sRecs.push(...collectClassRecords(s, t, c));
        }
        return {
          id: s.id,
          name: s.name,
          subtitle: `${s.city}・${s.type}・${(s.teachers || []).length} 位教師`,
          scope: { level: 'school', schoolId: s.id, teacherId: null, classId: null, practiceId: null },
          metrics: computeMetrics(sRecs),
        };
      });
      return {
        level: 'platform',
        levelZh: '平台總覽',
        childLevelZh: '學校',
        title: '全部學校（平台總覽）',
        coverTitle: '全平台校務學習成效總報告',
        coverOrg: `AIENGLISHWISE EXECUTIVE BRIEFING ｜ 涵蓋 ${schools.length} 所合作高中`,
        coverSubtitle: '彙整跨校寫作與口說 AI 輔助練習成效、CEFR 能力躍升分佈、四項評量向度診斷與鷹架獨立度趨勢。',
        breadcrumbs,
        records,
        children,
        school: null,
        teacher: null,
        classObj: null,
        practice: null,
      };
    }

    const school = schools.find((s) => s.id === scope.schoolId) || schools[0];
    breadcrumbs.push({
      label: school.name,
      scope: { level: 'school', schoolId: school.id, teacherId: null, classId: null, practiceId: null },
    });

    if (scope.level === 'school') {
      const records = [];
      for (const t of school.teachers || []) {
        for (const c of t.classes || []) records.push(...collectClassRecords(school, t, c));
      }
      const children = (school.teachers || []).map((t) => {
        const tRecs = [];
        for (const c of t.classes || []) tRecs.push(...collectClassRecords(school, t, c));
        return {
          id: t.id,
          name: t.name,
          subtitle: `授課 ${(t.classes || []).length} 個班級`,
          scope: { level: 'teacher', schoolId: school.id, teacherId: t.id, classId: null, practiceId: null },
          metrics: computeMetrics(tRecs),
        };
      });
      return {
        level: 'school',
        levelZh: '學校報告',
        childLevelZh: '教師',
        title: school.name,
        coverTitle: school.name,
        coverOrg: `${school.city}・${school.type} ｜ 校級學習成效簡報`,
        coverSubtitle: `針對本校 ${(school.teachers || []).length} 位教師之英文寫作與口說練習成果進行跨班評估與教學向度診斷。`,
        breadcrumbs,
        records,
        children,
        school,
        teacher: null,
        classObj: null,
        practice: null,
      };
    }

    const teacher = (school.teachers || []).find((t) => t.id === scope.teacherId) || school.teachers[0];
    breadcrumbs.push({
      label: teacher.name,
      scope: { level: 'teacher', schoolId: school.id, teacherId: teacher.id, classId: null, practiceId: null },
    });

    if (scope.level === 'teacher') {
      const records = [];
      for (const c of teacher.classes || []) records.push(...collectClassRecords(school, teacher, c));
      const children = (teacher.classes || []).map((c) => {
        const cRecs = collectClassRecords(school, teacher, c);
        return {
          id: c.id,
          name: c.name,
          subtitle: `${(c.students || []).length} 位學生・${(c.practices || []).length} 份練習`,
          scope: { level: 'class', schoolId: school.id, teacherId: teacher.id, classId: c.id, practiceId: null },
          metrics: computeMetrics(cRecs),
        };
      });
      return {
        level: 'teacher',
        levelZh: '教師報告',
        childLevelZh: '班級',
        title: `${school.name}・${teacher.name}`,
        coverTitle: `${teacher.name} 教學成果報告`,
        coverOrg: `${school.name} ｜ 教師個人授課班級成效簡報`,
        coverSubtitle: `檢視 ${teacher.name} 所指導 ${(teacher.classes || []).length} 個班級之前後測分數躍升、向度強弱與學生參與表現。`,
        breadcrumbs,
        records,
        children,
        school,
        teacher,
        classObj: null,
        practice: null,
      };
    }

    const classObj = (teacher.classes || []).find((c) => c.id === scope.classId) || teacher.classes[0];
    breadcrumbs.push({
      label: classObj.name,
      scope: { level: 'class', schoolId: school.id, teacherId: teacher.id, classId: classObj.id, practiceId: null },
    });

    if (scope.level === 'class') {
      const records = collectClassRecords(school, teacher, classObj);
      const children = (classObj.practices || []).map((p) => {
        const pRecs = collectPracticeRecords(school, teacher, classObj, p);
        return {
          id: p.id,
          name: p.title,
          subtitle: `${SKILL_LABELS[p.skill] || p.skill}・${p.genre}・${shortDate(p.startDate)}–${shortDate(p.endDate)}`,
          scope: { level: 'practice', schoolId: school.id, teacherId: teacher.id, classId: classObj.id, practiceId: p.id },
          metrics: computeMetrics(pRecs),
        };
      });
      return {
        level: 'class',
        levelZh: '班級報告',
        childLevelZh: '練習卷',
        title: `${school.name}・${classObj.name}`,
        coverTitle: `${classObj.name} 學習成效報告`,
        coverOrg: `${school.name}・${teacher.name} ｜ 班級學習追蹤簡報`,
        coverSubtitle: `分析全班 ${(classObj.students || []).length} 位同學於 ${(classObj.practices || []).length} 份練習任務中的能力進階與個別輔導需求。`,
        breadcrumbs,
        records,
        children,
        school,
        teacher,
        classObj,
        practice: null,
      };
    }

    const practice = (classObj.practices || []).find((p) => p.id === scope.practiceId) || classObj.practices[0];
    breadcrumbs.push({
      label: practice.title,
      scope: { level: 'practice', schoolId: school.id, teacherId: teacher.id, classId: classObj.id, practiceId: practice.id },
    });
    const records = collectPracticeRecords(school, teacher, classObj, practice);
    return {
      level: 'practice',
      levelZh: '單份練習報告',
      childLevelZh: '學生',
      title: `${classObj.name}・${practice.title}`,
      coverTitle: practice.title,
      coverOrg: `${school.name}・${classObj.name}・${teacher.name}`,
      coverSubtitle: `${SKILL_LABELS[practice.skill] || practice.skill}（${practice.genre}）｜ 實施期間 ${practice.startDate} 至 ${practice.endDate}・共 ${practice.activityCount} 個活動`,
      breadcrumbs,
      records,
      children: [],
      school,
      teacher,
      classObj,
      practice,
    };
  }

  // =========================================================================
  // Core Metrics Calculation Engine (strictly per SPEC.md)
  // =========================================================================
  function computeMetrics(records) {
    const criteriaMeta = (rawData && rawData.meta && rawData.meta.criteria) || [];
    const totalRecords = records.length;
    const uniqueStudentSet = new Set();
    const completed = [];
    const inProgress = [];
    const notStarted = [];

    for (const item of records) {
      const r = item.result;
      uniqueStudentSet.add(r.studentId);
      if (r.status === 'completed' && r.pre && r.post) {
        completed.push(item);
      } else if (r.status === 'in_progress') {
        inProgress.push(item);
      } else {
        notStarted.push(item);
      }
    }

    const completedCount = completed.length;
    const inProgressCount = inProgress.length;
    const notStartedCount = notStarted.length;
    const completionRate = fmtPct(completedCount, totalRecords);

    // Pre & Post average scores (completed only)
    let preSum = 0;
    let postSum = 0;
    let improvedCount = 0;
    const scatterPoints = [];
    const distBinsPre = [0, 0, 0, 0, 0];
    const distBinsPost = [0, 0, 0, 0, 0];

    const binIndex = (s) => Math.min(4, Math.max(0, Math.floor(s)));

    for (const item of completed) {
      const preVal = recordMean(item.result.pre);
      const postVal = recordMean(item.result.post);
      preSum += preVal;
      postSum += postVal;
      if (postVal > preVal) improvedCount++;
      distBinsPre[binIndex(preVal)]++;
      distBinsPost[binIndex(postVal)]++;
      scatterPoints.push({
        x: round1(preVal),
        y: round1(postVal),
        studentName: item.studentName,
        className: item.classObj.name,
        practiceTitle: item.practice.title,
      });
    }

    const preMean = completedCount ? preSum / completedCount : null;
    const postMean = completedCount ? postSum / completedCount : null;
    const scoreDelta = (preMean !== null && postMean !== null) ? postMean - preMean : null;
    const improvementPct = (preMean && scoreDelta !== null) ? Math.round((scoreDelta / preMean) * 100) : 0;
    const improvedPct = fmtPct(improvedCount, completedCount);

    // 4 Criteria Breakdown (completed only)
    const criteria = criteriaMeta.map((c) => {
      let cPre = 0;
      let cPost = 0;
      for (const item of completed) {
        cPre += item.result.pre[c.key];
        cPost += item.result.post[c.key];
      }
      const cPreMean = completedCount ? cPre / completedCount : null;
      const cPostMean = completedCount ? cPost / completedCount : null;
      const delta = (cPreMean !== null && cPostMean !== null) ? cPostMean - cPreMean : null;
      const pct = (cPreMean && delta !== null) ? Math.round((delta / cPreMean) * 100) : 0;
      return { key: c.key, zh: c.zh, en: c.en, preMean: cPreMean, postMean: cPostMean, delta, pct };
    });

    const sortedByGain = [...criteria].sort((a, b) => (b.delta ?? -99) - (a.delta ?? -99));
    const sortedByPost = [...criteria].sort((a, b) => (a.postMean ?? 99) - (b.postMean ?? 99));
    const bestCriterion = sortedByGain[0] || null;
    const weakestCriterion = sortedByPost[0] || null;

    // CEFR Distribution & Progression (using pre.cefr / post.cefr directly)
    const preCefrDist = Object.fromEntries(CEFR_BANDS.map((b) => [b, 0]));
    const postCefrDist = Object.fromEntries(CEFR_BANDS.map((b) => [b, 0]));
    const transitionMatrix = Array.from({ length: 6 }, () => Array(6).fill(0));
    let upgraded1PlusCount = 0;
    let upgraded2PlusCount = 0;
    let maintainedCount = 0;

    for (const item of completed) {
      const preBand = item.result.pre.cefr;
      const postBand = item.result.post.cefr;
      if (preCefrDist[preBand] !== undefined) preCefrDist[preBand]++;
      if (postCefrDist[postBand] !== undefined) postCefrDist[postBand]++;
      const pi = CEFR_INDEX[preBand];
      const qi = CEFR_INDEX[postBand];
      if (pi !== undefined && qi !== undefined) {
        transitionMatrix[pi][qi]++;
        const diff = qi - pi;
        if (diff >= 1) upgraded1PlusCount++;
        if (diff >= 2) upgraded2PlusCount++;
        if (diff === 0) maintainedCount++;
      }
    }

    const upgraded1PlusPct = fmtPct(upgraded1PlusCount, completedCount);
    const upgraded2PlusPct = fmtPct(upgraded2PlusCount, completedCount);

    // Scaffolds per activity (0-4)
    let maxSteps = 0;
    for (const item of records) {
      const arr = item.result.scaffoldsPerActivity;
      if (Array.isArray(arr) && arr.length > maxSteps) maxSteps = arr.length;
    }

    const scaffoldSteps = [];
    for (let step = 0; step < maxSteps; step++) {
      let sum = 0;
      let n = 0;
      for (const item of records) {
        const arr = item.result.scaffoldsPerActivity;
        if (Array.isArray(arr) && step < arr.length && typeof arr[step] === 'number') {
          sum += arr[step];
          n++;
        }
      }
      if (n > 0) scaffoldSteps.push({ step: step + 1, avg: sum / n, n });
    }

    // Paired first-to-last scaffold comparison on completed records
    let firstScaffoldSum = 0;
    let lastScaffoldSum = 0;
    let scaffoldPairCount = 0;
    for (const item of completed) {
      const arr = item.result.scaffoldsPerActivity;
      if (Array.isArray(arr) && arr.length >= 2) {
        firstScaffoldSum += arr[0];
        lastScaffoldSum += arr[arr.length - 1];
        scaffoldPairCount++;
      }
    }
    const firstScaffoldAvg = scaffoldPairCount ? firstScaffoldSum / scaffoldPairCount : null;
    const lastScaffoldAvg = scaffoldPairCount ? lastScaffoldSum / scaffoldPairCount : null;
    const scaffoldDrop = (firstScaffoldAvg !== null && lastScaffoldAvg !== null) ? firstScaffoldAvg - lastScaffoldAvg : null;
    const scaffoldDropPct = (firstScaffoldAvg && scaffoldDrop !== null) ? Math.round((scaffoldDrop / firstScaffoldAvg) * 100) : 0;

    // Time & AI Advice
    let totalMinutesAll = 0;
    let completedMinutesSum = 0;
    let completedAdviceSum = 0;
    for (const item of records) {
      if (typeof item.result.minutesSpent === 'number') totalMinutesAll += item.result.minutesSpent;
    }
    for (const item of completed) {
      if (typeof item.result.minutesSpent === 'number') completedMinutesSum += item.result.minutesSpent;
      if (typeof item.result.aiAdviceUsed === 'number') completedAdviceSum += item.result.aiAdviceUsed;
    }
    const totalHoursAll = Math.round(totalMinutesAll / 60);
    const avgMinutesCompleted = completedCount ? Math.round(completedMinutesSum / completedCount) : 0;
    const avgAiAdvice = completedCount ? completedAdviceSum / completedCount : 0;

    // Writing vs Speaking comparison
    const skillStats = ['writing', 'speaking'].map((skillKey) => {
      const sub = completed.filter((item) => item.practice.skill === skillKey);
      const n = sub.length;
      if (!n) return { skill: skillKey, label: SKILL_LABELS[skillKey], n: 0, preMean: null, postMean: null, delta: null };
      const pre = sub.reduce((a, x) => a + recordMean(x.result.pre), 0) / n;
      const post = sub.reduce((a, x) => a + recordMean(x.result.post), 0) / n;
      return { skill: skillKey, label: SKILL_LABELS[skillKey], n, preMean: pre, postMean: post, delta: post - pre };
    });

    // Weekly timeline (preDate vs postDate)
    const weekMap = new Map();
    const ensureWeek = (w) => {
      if (!weekMap.has(w)) weekMap.set(w, { preSum: 0, preN: 0, postSum: 0, postN: 0 });
      return weekMap.get(w);
    };
    for (const item of completed) {
      const preW = getWeekMonday(item.result.preDate);
      if (preW) {
        const entry = ensureWeek(preW);
        entry.preSum += recordMean(item.result.pre);
        entry.preN++;
      }
      const postW = getWeekMonday(item.result.postDate);
      if (postW) {
        const entry = ensureWeek(postW);
        entry.postSum += recordMean(item.result.post);
        entry.postN++;
      }
    }
    const weeklyTrend = [...weekMap.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([week, v]) => ({
        week,
        label: shortDate(week),
        preAvg: v.preN ? round1(v.preSum / v.preN) : null,
        postAvg: v.postN ? round1(v.postSum / v.postN) : null,
        preN: v.preN,
        postN: v.postN,
      }));

    // Activities done distribution (for completion funnel / practice view)
    let totalDoneActs = 0;
    let totalPossibleActs = 0;
    for (const item of records) {
      totalDoneActs += item.result.activitiesDone || 0;
      totalPossibleActs += item.result.activityCount || 0;
    }
    const activityCompletionPct = fmtPct(totalDoneActs, totalPossibleActs);

    return {
      totalRecords,
      uniqueStudents: uniqueStudentSet.size,
      completedCount,
      inProgressCount,
      notStartedCount,
      completionRate,
      activityCompletionPct,
      preMean,
      postMean,
      scoreDelta,
      improvementPct,
      improvedCount,
      improvedPct,
      criteria,
      bestCriterion,
      weakestCriterion,
      preCefrDist,
      postCefrDist,
      transitionMatrix,
      upgraded1PlusCount,
      upgraded1PlusPct,
      upgraded2PlusCount,
      upgraded2PlusPct,
      maintainedCount,
      scaffoldSteps,
      firstScaffoldAvg,
      lastScaffoldAvg,
      scaffoldDrop,
      scaffoldDropPct,
      totalMinutesAll,
      totalHoursAll,
      avgMinutesCompleted,
      avgAiAdvice,
      distBinsPre,
      distBinsPost,
      scatterPoints,
      skillStats,
      weeklyTrend,
    };
  }

  // =========================================================================
  // Dynamic AI Insight & McKinsey Action Titles
  // =========================================================================
  function buildAiInsight(ctx, m) {
    if (m.totalRecords === 0) {
      return '目前所選範圍尚無學習紀錄，請選擇其他學校、班級或練習卷檢視成效報告。';
    }
    if (m.completedCount === 0) {
      return `${ctx.title} 目前共有 ${m.totalRecords} 筆練習紀錄，尚無學生完成後測（進行中 ${m.inProgressCount} 筆、未開始 ${m.notStartedCount} 筆），待第一批後測繳交後即可生成完整前後測對比與能力躍升分析。`;
    }

    const bestStr = m.bestCriterion
      ? `四大向度中以「${m.bestCriterion.zh}」進步最顯著（${fmtDelta(m.bestCriterion.delta)} 分）`
      : '';
    const weakStr = m.weakestCriterion
      ? `「${m.weakestCriterion.zh}」後測均分為 ${fmtScore(m.weakestCriterion.postMean)} 分，為下一階段最需優先強化的向度`
      : '';

    let scaffoldPhrase = '';
    if (m.scaffoldDrop !== null) {
      if (m.scaffoldDrop > 0.05) {
        scaffoldPhrase = `在學習獨立度方面，完成學生平均所需 AI 鷹架由初始活動 ${fmtScore(m.firstScaffoldAvg)} 次下降至最終活動 ${fmtScore(m.lastScaffoldAvg)} 次（降幅 ${m.scaffoldDropPct}%），展現逐步脫離提示的自主表現。`;
      } else if (m.scaffoldDrop < -0.05) {
        scaffoldPhrase = `完成學生在練習末段仍平均使用 ${fmtScore(m.lastScaffoldAvg)} 次 AI 鷹架（初始 ${fmtScore(m.firstScaffoldAvg)} 次），顯示面對進階任務時仍高度依賴系統引導。`;
      } else {
        scaffoldPhrase = `AI 鷹架使用量於練習前後維持在平均 ${fmtScore(m.firstScaffoldAvg)} 至 ${fmtScore(m.lastScaffoldAvg)} 次的穩定水準。`;
      }
    }

    let actionAdvice = '';
    if (m.completionRate < 80) {
      actionAdvice = `目前仍有 ${m.inProgressCount + m.notStartedCount} 筆未完成任務，建議優先追蹤進行中名單以拉升整體完課率，同時針對「${m.weakestCriterion ? m.weakestCriterion.zh : '弱項向度'}」安排補強練習。`;
    } else {
      actionAdvice = `整體完課動能穩健，建議後續教學聚焦「${m.weakestCriterion ? m.weakestCriterion.zh : '弱項向度'}」之句型與精準度檢核，並善用 AI 診斷回饋強化高階語言產出。`;
    }

    const scopeCountText = ctx.level === 'practice'
      ? `本份練習共有 ${m.totalRecords} 位學生參與，完成率達 ${m.completionRate}%（已完成 ${m.completedCount} 位）`
      : `${ctx.title} 共計 ${m.uniqueStudents} 位不重複學生、${m.totalRecords} 筆學習紀錄，完成率達 ${m.completionRate}%（已完成 ${m.completedCount} 筆）`;

    return `${scopeCountText}。在已完成前後測的樣本（n = ${m.completedCount}）中，整體平均分數自 ${fmtScore(m.preMean)} 分躍升至 ${fmtScore(m.postMean)} 分（${fmtDelta(m.scoreDelta)} 分，進步幅度 +${m.improvementPct}%），且有 ${m.upgraded1PlusCount} 人次（${m.upgraded1PlusPct}%）達成 CEFR 至少升一級。${bestStr}；相對而言，${weakStr}。${scaffoldPhrase}${actionAdvice}`;
  }

  function buildStrategicPillars(ctx, m) {
    const weakZh = m.weakestCriterion ? m.weakestCriterion.zh : '語言準確度';
    const weakPost = m.weakestCriterion ? fmtScore(m.weakestCriterion.postMean) : '--';
    const bestZh = m.bestCriterion ? m.bestCriterion.zh : '語言複雜度';
    const bestDelta = m.bestCriterion ? fmtDelta(m.bestCriterion.delta) : '--';
    const unfinished = m.inProgressCount + m.notStartedCount;

    const childSort = [...(ctx.children || [])]
      .filter((c) => c.metrics.scoreDelta !== null)
      .sort((a, b) => b.metrics.scoreDelta - a.metrics.scoreDelta);
    const topChild = childSort[0];

    const pillar1Desc = m.weakestCriterion
      ? `針對目前後測均分最低的「${weakZh}」（${weakPost} 分），於課堂寫作／口說任務中加入 AI 即時修正檢核步驟，引導學生在送出前主動檢視結構與用字精準度。`
      : '建立系統化課堂寫作與口說檢核流程，強化學生的句法正確性與語意連貫度。';

    const pillar2Desc = unfinished > 0
      ? `目前尚有 ${unfinished} 筆（進行中 ${m.inProgressCount}、未開始 ${m.notStartedCount}）未完成紀錄。建議於週會或早自習建立 15 分鐘收斂時段，協助進行中學生完成最終後測。`
      : '本範圍達成 100% 完課紀錄，建議維持現有作業節奏，並逐步提高進階挑戰任務的占比。';

    const pillar3Desc = topChild
      ? `複製成效領先單位「${topChild.name}」（平均進步 ${fmtDelta(topChild.metrics.scoreDelta)} 分）的教學設計與引導節奏，將表現亮眼的「${bestZh}」（${bestDelta} 分）成功模式擴散至全體班級。`
      : `延續本階段「${bestZh}」（進步 ${bestDelta} 分）的練習動能，鼓勵已有 CEFR 升級（${m.upgraded1PlusPct}%）的學生挑戰更高難度主題。`;

    return [
      {
        num: 'PILLAR 01 ｜ 精準補強',
        title: `聚焦補強「${weakZh}」教學引導`,
        body: pillar1Desc,
        kpi: `目標指標：將 ${weakZh} 均分由 ${weakPost} 推升至 ${m.weakestCriterion && m.weakestCriterion.postMean !== null ? fmtScore(Math.min(5, m.weakestCriterion.postMean + 0.4)) : '3.5'} 以上`,
      },
      {
        num: 'PILLAR 02 ｜ 完課收斂',
        title: unfinished > 0 ? '加速進行中任務完成與落後預警' : '維持高完課率並進階分流',
        body: pillar2Desc,
        kpi: `目前完成率 ${m.completionRate}%（未完成 ${unfinished} 筆）`,
      },
      {
        num: 'PILLAR 03 ｜ 標竿擴散',
        title: topChild ? `擴散「${topChild.name}」高成長實務` : `深化「${bestZh}」優勢與自主表達`,
        body: pillar3Desc,
        kpi: `已達成 ${m.upgraded1PlusPct}% 學生 CEFR 至少升一級`,
      },
    ];
  }

  // =========================================================================
  // Slide Construction (9 slides for Platform/School/Teacher, 10 for Class/Practice)
  // =========================================================================
  function buildSlides(ctx, m) {
    const term = (rawData.meta && rawData.meta.term) || '115 學年度第一學期';
    const note = (rawData.meta && rawData.meta.note) || '示範用模擬資料，非真實學生成績';
    const slides = [];

    const makeHeader = (exhibitNum, exhibitLabel, actionTitle, badgeText) => `
      <header class="slide-header">
        <div>
          <p class="slide-kicker">EXHIBIT ${String(exhibitNum).padStart(2, '0')} ｜ ${escapeHtml(exhibitLabel)}</p>
          <h2 class="slide-action-title">${escapeHtml(actionTitle)}</h2>
        </div>
        <div class="slide-header-meta">
          <span class="meta-pill">${escapeHtml(badgeText)}</span>
        </div>
      </header>
    `;

    const makeFooter = (slideNo, totalSlides) => `
      <footer class="slide-footer">
        <span>AIEnglishWise 學習成效報告 ｜ ${escapeHtml(note)}</span>
        <span class="slide-footer-right">${escapeHtml(ctx.title)} ｜ P.${String(slideNo).padStart(2, '0')} / ${String(totalSlides).padStart(2, '0')}</span>
      </footer>
    `;

    // ----- SLIDE 1: COVER -----
    const quickChips = (ctx.children || []).slice(0, 6).map((ch) => `
      <button type="button" class="cover-drill-chip" data-drill-level="${escapeHtml(ch.scope.level)}"
        data-school="${ch.scope.schoolId || ''}" data-teacher="${ch.scope.teacherId || ''}"
        data-class="${ch.scope.classId || ''}" data-practice="${ch.scope.practiceId || ''}">
        進入：${escapeHtml(ch.name)}
      </button>
    `).join('');

    slides.push({
      id: 'cover',
      kicker: 'COVER',
      thumbTitle: ctx.coverTitle,
      thumbSub: `${term}・${ctx.levelZh}`,
      isCover: true,
      render: () => `
        <section class="slide slide-cover" data-slide-id="cover">
          <div class="cover-accent-rail" aria-hidden="true"></div>
          <div class="cover-main">
            <div class="cover-top-row">
              <span class="cover-org-label">${escapeHtml(ctx.coverOrg)}</span>
              <span class="cover-term-pill">${escapeHtml(term)}</span>
            </div>

            <div class="cover-center">
              <div>
                <span class="cover-level-kicker">${escapeHtml(ctx.levelZh)} ・ OUTCOME BRIEFING</span>
                <h1 class="cover-title">${escapeHtml(ctx.coverTitle)}</h1>
                <p class="cover-subtitle">${escapeHtml(ctx.coverSubtitle)}</p>
                <div class="cover-actions">
                  <button type="button" class="cover-start-btn" data-action="next-slide">開始檢視成效簡報 →</button>
                </div>
                ${quickChips ? `<div class="cover-quick-links" aria-label="快速下鑽">${quickChips}</div>` : ''}
              </div>

              <aside class="cover-snapshot" aria-label="核心成效預覽">
                <div class="cover-snapshot-label">EXECUTIVE SNAPSHOT (n = ${m.completedCount})</div>
                <div class="cover-score-hero">
                  <span class="cover-score-nums">${fmtScore(m.preMean)} → ${fmtScore(m.postMean)}</span>
                  <span class="cover-score-delta">${fmtDelta(m.scoreDelta)} 分 (+${m.improvementPct}%)</span>
                </div>
                <div style="font-size:12px;color:#cbd5e1;">前測至後測四向度總平均（滿分 5.0 分）</div>
                <div class="cover-snapshot-grid">
                  <div class="cover-mini-stat">
                    <span>練習完成率</span>
                    <strong>${m.completionRate}%</strong>
                  </div>
                  <div class="cover-mini-stat">
                    <span>CEFR 至少升一級</span>
                    <strong>${m.upgraded1PlusPct}%</strong>
                  </div>
                  <div class="cover-mini-stat">
                    <span>參與紀錄數</span>
                    <strong>${m.totalRecords.toLocaleString()} 筆</strong>
                  </div>
                  <div class="cover-mini-stat">
                    <span>不重複學生</span>
                    <strong>${m.uniqueStudents.toLocaleString()} 位</strong>
                  </div>
                </div>
              </aside>
            </div>

            <div class="cover-footer">
              <span>AIEnglishWise 英文寫作與口說 AI 學習平台</span>
              <span>${escapeHtml(note)}</span>
            </div>
          </div>
        </section>
      `,
    });

    // ----- SLIDE 2: EXECUTIVE SUMMARY & AI INSIGHT -----
    const s2Title = m.completedCount > 0
      ? `${ctx.title} 達成 ${m.completionRate}% 完成率，平均成績自 ${fmtScore(m.preMean)} 分躍升至 ${fmtScore(m.postMean)} 分（+${m.improvementPct}%）`
      : `${ctx.title} 目前參與紀錄 ${m.totalRecords} 筆，待完成後測以彙算整體成效`;

    slides.push({
      id: 'exec-summary',
      kicker: '執行摘要與 AI 洞察',
      thumbTitle: '整體成果摘要與 AI 洞察',
      thumbSub: `${fmtScore(m.preMean)} → ${fmtScore(m.postMean)} ｜ 完成率 ${m.completionRate}%`,
      render: (idx, total) => `
        <section class="slide slide-exhibit" data-slide-id="exec-summary">
          ${makeHeader(1, '執行摘要 EXECUTIVE SUMMARY', s2Title, `樣本數 n = ${m.completedCount} 已完成`)}
          <div class="slide-body">
            <div class="kpi-strip">
              <div class="kpi-card is-hero">
                <span class="kpi-label">前測 → 後測總平均（0–5 分）</span>
                <div class="kpi-value">${fmtScore(m.preMean)}<span class="arrow">→</span>${fmtScore(m.postMean)}</div>
                <div class="kpi-sub">僅採計已完成紀錄（<strong>n = ${m.completedCount}</strong>）</div>
              </div>
              <div class="kpi-card is-emerald">
                <span class="kpi-label">平均進步幅度</span>
                <div class="kpi-value">${fmtDelta(m.scoreDelta)} 分</div>
                <div class="kpi-sub">相對提升 <strong>+${m.improvementPct}%</strong>（${m.improvedPct}% 學生正成長）</div>
              </div>
              <div class="kpi-card">
                <span class="kpi-label">練習完成情況</span>
                <div class="kpi-value">${m.completionRate}%</div>
                <div class="kpi-sub">完成 ${m.completedCount} ／ 參與 ${m.totalRecords} 筆（進行中 ${m.inProgressCount}・未開始 ${m.notStartedCount}）</div>
              </div>
              <div class="kpi-card is-emerald">
                <span class="kpi-label">CEFR 至少升一級</span>
                <div class="kpi-value">${m.upgraded1PlusPct}%</div>
                <div class="kpi-sub">共 <strong>${m.upgraded1PlusCount} 人次</strong>完成升級（升兩級以上 ${m.upgraded2PlusCount} 人次）</div>
              </div>
            </div>

            <div class="ai-insight-box">
              <div class="ai-insight-header">
                <span class="ai-tag">AI 洞察 ｜ 層級自動化判讀</span>
                <span class="ai-scope-note">依據「${escapeHtml(ctx.title)}」即時計算產出</span>
              </div>
              <p class="ai-insight-text">${escapeHtml(buildAiInsight(ctx, m))}</p>
            </div>

            <div class="summary-bottom-strip">
              <div class="mini-metric">
                <span>不重複學生數</span>
                <strong>${m.uniqueStudents.toLocaleString()} 位</strong>
              </div>
              <div class="mini-metric">
                <span>平均完成耗時</span>
                <strong>${m.avgMinutesCompleted} 分鐘／份</strong>
              </div>
              <div class="mini-metric">
                <span>累計總投入時數</span>
                <strong>${m.totalHoursAll.toLocaleString()} 小時</strong>
              </div>
              <div class="mini-metric">
                <span>AI 建議平均採納</span>
                <strong>${fmtScore(m.avgAiAdvice)} 次／份</strong>
              </div>
            </div>
          </div>
          ${makeFooter(idx + 1, total)}
        </section>
      `,
    });

    // ----- SLIDE 3: COMPLETION FUNNEL & PARTICIPATION -----
    const s3Title = `共 ${m.totalRecords.toLocaleString()} 筆任務紀錄中，${m.completedCount.toLocaleString()} 筆完成全部前後測（${m.completionRate}%），活動完成率達 ${m.activityCompletionPct}%`;
    const childCompletionRows = ctx.children.length > 0
      ? [...ctx.children].sort((a, b) => b.metrics.completionRate - a.metrics.completionRate)
      : null;

    slides.push({
      id: 'completion',
      kicker: '完成度與投入分析',
      thumbTitle: '學習完成情況與投入漏斗',
      thumbSub: `完成 ${m.completedCount} / ${m.totalRecords}（${m.completionRate}%）`,
      render: (idx, total) => `
        <section class="slide slide-exhibit" data-slide-id="completion">
          ${makeHeader(2, '完成與參與漏斗 COMPLETION FUNNEL', s3Title, `總參與人次 ${m.totalRecords}`)}
          <div class="slide-body">
            <div class="grid-2col">
              <div class="panel">
                <div class="panel-title-row">
                  <h3 class="panel-title">任務狀態結構分佈</h3>
                  <span class="panel-sub">合計 ${m.totalRecords} 筆紀錄（${m.uniqueStudents} 位不重複學生）</span>
                </div>
                <div class="funnel-bars">
                  <div class="funnel-row">
                    <span>已完成</span>
                    <div class="funnel-track"><div class="funnel-fill fill-completed" style="width:${fmtPct(m.completedCount, m.totalRecords)}%"></div></div>
                    <span class="funnel-val">${m.completedCount} 筆 (${fmtPct(m.completedCount, m.totalRecords)}%)</span>
                  </div>
                  <div class="funnel-row">
                    <span>進行中</span>
                    <div class="funnel-track"><div class="funnel-fill fill-progress" style="width:${fmtPct(m.inProgressCount, m.totalRecords)}%"></div></div>
                    <span class="funnel-val">${m.inProgressCount} 筆 (${fmtPct(m.inProgressCount, m.totalRecords)}%)</span>
                  </div>
                  <div class="funnel-row">
                    <span>未開始</span>
                    <div class="funnel-track"><div class="funnel-fill fill-not-started" style="width:${fmtPct(m.notStartedCount, m.totalRecords)}%"></div></div>
                    <span class="funnel-val">${m.notStartedCount} 筆 (${fmtPct(m.notStartedCount, m.totalRecords)}%)</span>
                  </div>
                </div>
                <div class="chart-wrap" style="margin-top:12px;">
                  <canvas id="completionChart"></canvas>
                </div>
              </div>

              <div class="panel panel-muted">
                <div class="panel-title-row">
                  <h3 class="panel-title">${childCompletionRows ? `各${ctx.childLevelZh}完成率對比（可點選下鑽）` : '本練習完成時數與投入摘要'}</h3>
                  <span class="panel-sub">${childCompletionRows ? '依完成率排序' : `活動數 ${ctx.practice ? ctx.practice.activityCount : '--'} 關`}</span>
                </div>
                ${childCompletionRows ? `
                  <div class="table-scroll" style="background:#fff;">
                    <table class="exec-table">
                      <thead>
                        <tr>
                          <th>${escapeHtml(ctx.childLevelZh)}名稱</th>
                          <th class="num">完成／參與</th>
                          <th class="num">進行中</th>
                          <th class="num">未開始</th>
                          <th class="num">完成率</th>
                          <th></th>
                        </tr>
                      </thead>
                      <tbody>
                        ${childCompletionRows.map((ch) => `
                          <tr class="is-clickable" data-drill-level="${escapeHtml(ch.scope.level)}"
                            data-school="${ch.scope.schoolId || ''}" data-teacher="${ch.scope.teacherId || ''}"
                            data-class="${ch.scope.classId || ''}" data-practice="${ch.scope.practiceId || ''}">
                            <td><strong>${escapeHtml(ch.name)}</strong></td>
                            <td class="num">${ch.metrics.completedCount} / ${ch.metrics.totalRecords}</td>
                            <td class="num">${ch.metrics.inProgressCount}</td>
                            <td class="num">${ch.metrics.notStartedCount}</td>
                            <td class="num"><strong>${ch.metrics.completionRate}%</strong></td>
                            <td style="text-align:right;"><button type="button" class="drill-btn">下鑽 →</button></td>
                          </tr>
                        `).join('')}
                      </tbody>
                    </table>
                  </div>
                ` : `
                  <div class="chart-wrap">
                    <canvas id="practiceProgressChart"></canvas>
                  </div>
                `}
              </div>
            </div>
          </div>
          ${makeFooter(idx + 1, total)}
        </section>
      `,
    });

    // ----- SLIDE 4: PRE-POST SCORE DISTRIBUTION & SCATTER -----
    const s4Title = m.completedCount > 0
      ? `${m.improvedPct}% 已完成學生在後測獲得進步（${m.improvedCount} / ${m.completedCount} 筆位於對角線以上），分數區間明顯右移`
      : '前後測分數分佈與個人落點（尚無已完成樣本）';

    slides.push({
      id: 'score-dist',
      kicker: '前後測分數躍升分佈',
      thumbTitle: '分數區間移位與前後測散點',
      thumbSub: `${m.improvedPct}% 學生獲得正向進步`,
      render: (idx, total) => `
        <section class="slide slide-exhibit" data-slide-id="score-dist">
          ${makeHeader(3, '分數分佈與個體躍升 SCORE DISTRIBUTION', s4Title, `已完成樣本 n = ${m.completedCount}`)}
          <div class="slide-body">
            <div class="grid-2col">
              <div class="panel">
                <div class="panel-title-row">
                  <h3 class="panel-title">前測 vs 後測分數區間分佈（人數）</h3>
                  <span class="panel-sub">0–5 分區間右移幅度</span>
                </div>
                <div class="chart-wrap">
                  <canvas id="scoreDistChart"></canvas>
                </div>
              </div>
              <div class="panel">
                <div class="panel-title-row">
                  <h3 class="panel-title">個別學生前後測落點散點圖</h3>
                  <span class="panel-sub">虛線以上＝進步（${m.improvedCount} 筆，佔 ${m.improvedPct}%）</span>
                </div>
                <div class="chart-wrap">
                  <canvas id="scatterChart"></canvas>
                </div>
              </div>
            </div>
          </div>
          ${makeFooter(idx + 1, total)}
        </section>
      `,
    });

    // ----- SLIDE 5: CEFR BAND SHIFT & TRANSITION MATRIX -----
    const topPostBand = CEFR_BANDS.reduce((best, b) => (m.postCefrDist[b] > m.postCefrDist[best] ? b : best), 'A1');
    const s5Title = m.completedCount > 0
      ? `CEFR 等級至少升一級比例達 ${m.upgraded1PlusPct}%（${m.upgraded1PlusCount} 人次），後測人數最高集中於 ${topPostBand} 級`
      : 'CEFR 能力分級變遷分析（尚無已完成樣本）';

    slides.push({
      id: 'cefr-shift',
      kicker: 'CEFR 能力分級躍升',
      thumbTitle: 'CEFR 等級分佈與晉級矩陣',
      thumbSub: `升級比例 ${m.upgraded1PlusPct}%（${m.upgraded1PlusCount} 人次）`,
      render: (idx, total) => `
        <section class="slide slide-exhibit" data-slide-id="cefr-shift">
          ${makeHeader(4, 'CEFR 能力分級躍升 CEFR PROGRESSION', s5Title, `依紀錄內 pre/post CEFR 統計 (n = ${m.completedCount})`)}
          <div class="slide-body">
            <div class="grid-2col-wide-left">
              <div class="panel">
                <div class="panel-title-row">
                  <h3 class="panel-title">前測 vs 後測 CEFR 各級人數分佈</h3>
                  <span class="panel-sub">A1 – C2 並排對照</span>
                </div>
                <div class="chart-wrap">
                  <canvas id="cefrBarChart"></canvas>
                </div>
              </div>

              <div class="panel panel-muted">
                <div class="panel-title-row">
                  <h3 class="panel-title">CEFR 晉級統計與流向矩陣</h3>
                  <span class="panel-sub">列＝前測，欄＝後測</span>
                </div>
                <div class="cefr-summary-row">
                  <div class="cefr-stat-box is-highlight">
                    <span>至少升一級</span>
                    <strong>${m.upgraded1PlusCount} (${m.upgraded1PlusPct}%)</strong>
                  </div>
                  <div class="cefr-stat-box">
                    <span>升兩級以上</span>
                    <strong>${m.upgraded2PlusCount} (${m.upgraded2PlusPct}%)</strong>
                  </div>
                  <div class="cefr-stat-box">
                    <span>維持原等級</span>
                    <strong>${m.maintainedCount} (${fmtPct(m.maintainedCount, m.completedCount)}%)</strong>
                  </div>
                </div>
                <div class="table-scroll" style="background:#fff;">
                  <table class="matrix-table" aria-label="CEFR 前後測流向矩陣">
                    <thead>
                      <tr>
                        <th>前＼後</th>
                        ${CEFR_BANDS.map((b) => `<th>${b}</th>`).join('')}
                      </tr>
                    </thead>
                    <tbody>
                      ${CEFR_BANDS.map((preB, r) => `
                        <tr>
                          <th>${preB}</th>
                          ${CEFR_BANDS.map((_, c) => {
                            const val = m.transitionMatrix[r][c];
                            const cls = val === 0 ? '' : (c > r ? 'up' : (c === r ? 'diag' : 'down'));
                            return `<td class="${cls}">${val === 0 ? '·' : val}</td>`;
                          }).join('')}
                        </tr>
                      `).join('')}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
          ${makeFooter(idx + 1, total)}
        </section>
      `,
    });

    // ----- SLIDE 6: 4-CRITERIA DIAGNOSTIC -----
    const s6Title = m.bestCriterion && m.weakestCriterion
      ? `「${m.bestCriterion.zh}」成長領先全項（${fmtDelta(m.bestCriterion.delta)} 分）；「${m.weakestCriterion.zh}」均分 ${fmtScore(m.weakestCriterion.postMean)} 分為補強重點`
      : '四大評量向度診斷分析';

    slides.push({
      id: 'criteria',
      kicker: '四大評量向度診斷',
      thumbTitle: '四向度前後測對比與強弱診斷',
      thumbSub: m.bestCriterion ? `強項：${m.bestCriterion.zh} (${fmtDelta(m.bestCriterion.delta)})` : '',
      render: (idx, total) => `
        <section class="slide slide-exhibit" data-slide-id="criteria">
          ${makeHeader(5, '四向度診斷 FOUR-DIMENSION DIAGNOSTIC', s6Title, `已完成樣本 n = ${m.completedCount}`)}
          <div class="slide-body">
            <div class="grid-2col">
              <div class="panel">
                <div class="panel-title-row">
                  <h3 class="panel-title">四項能力向度前後測平均對比</h3>
                  <div class="seg-switch" role="group" aria-label="切換圖表類型">
                    <button type="button" class="seg-btn ${state.criteriaChartType === 'bar' ? 'is-active' : ''}" data-chart-mode="bar">分組長條</button>
                    <button type="button" class="seg-btn ${state.criteriaChartType === 'radar' ? 'is-active' : ''}" data-chart-mode="radar">能力雷達</button>
                  </div>
                </div>
                <div class="chart-wrap">
                  <canvas id="criteriaChart"></canvas>
                </div>
              </div>

              <div class="panel panel-muted" style="justify-content:space-between;gap:10px;">
                <div class="diag-callout-pair">
                  <div class="diag-card is-best">
                    <div class="diag-kicker">▲ 進步最多向度</div>
                    <div class="diag-title">${m.bestCriterion ? escapeHtml(m.bestCriterion.zh) : '--'}</div>
                    <div class="diag-detail">${m.bestCriterion ? `${fmtScore(m.bestCriterion.preMean)} → ${fmtScore(m.bestCriterion.postMean)} (${fmtDelta(m.bestCriterion.delta)} 分)` : '--'}</div>
                  </div>
                  <div class="diag-card is-focus">
                    <div class="diag-kicker">● 最需加強向度</div>
                    <div class="diag-title">${m.weakestCriterion ? escapeHtml(m.weakestCriterion.zh) : '--'}</div>
                    <div class="diag-detail">${m.weakestCriterion ? `後測均分 ${fmtScore(m.weakestCriterion.postMean)} (${fmtDelta(m.weakestCriterion.delta)} 分)` : '--'}</div>
                  </div>
                </div>

                <div class="table-scroll" style="background:#fff;">
                  <table class="exec-table">
                    <thead>
                      <tr>
                        <th>評量向度</th>
                        <th class="num">前測均分</th>
                        <th class="num">後測均分</th>
                        <th class="num">進步幅度</th>
                        <th class="num">提升率</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${m.criteria.map((c) => `
                        <tr>
                          <td><strong>${escapeHtml(c.zh)}</strong><div style="font-size:11px;color:#64748b;">${escapeHtml(c.en)}</div></td>
                          <td class="num">${fmtScore(c.preMean)}</td>
                          <td class="num"><strong>${fmtScore(c.postMean)}</strong></td>
                          <td class="num"><span class="${(c.delta || 0) >= 0 ? 'delta-pos' : 'delta-neg'}">${fmtDelta(c.delta)}</span></td>
                          <td class="num">+${c.pct}%</td>
                        </tr>
                      `).join('')}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
          ${makeFooter(idx + 1, total)}
        </section>
      `,
    });

    // ----- SLIDE 7: SCAFFOLD FADING & SKILL / WEEKLY TREND -----
    const scaffoldHeadline = m.scaffoldDrop !== null
      ? (m.scaffoldDrop > 0.05
        ? `AI 鷹架平均用量由第 1 活動 ${fmtScore(m.firstScaffoldAvg)} 次降至末段 ${fmtScore(m.lastScaffoldAvg)} 次（下降 ${m.scaffoldDropPct}%），印證學生逐步邁向獨立作答`
        : `完成任務學生於各活動平均維持 ${fmtScore(m.firstScaffoldAvg)} → ${fmtScore(m.lastScaffoldAvg)} 次 AI 鷹架輔助`)
      : 'AI 鷹架使用趨勢與學習時間曲線';

    const hasBothSkills = m.skillStats[0].n > 0 && m.skillStats[1].n > 0;

    slides.push({
      id: 'scaffolds',
      kicker: 'AI 鷹架獨立度與時間趨勢',
      thumbTitle: '鷹架用量變化與學期趨勢',
      thumbSub: m.firstScaffoldAvg !== null ? `鷹架 ${fmtScore(m.firstScaffoldAvg)} → ${fmtScore(m.lastScaffoldAvg)} 次` : '學習趨勢',
      render: (idx, total) => `
        <section class="slide slide-exhibit" data-slide-id="scaffolds">
          ${makeHeader(6, '鷹架褪除與成效趨勢 SCAFFOLD FADING & TREND', scaffoldHeadline, '鷹架尺度 0–4 次／活動')}
          <div class="slide-body">
            <div class="grid-2col">
              <div class="panel">
                <div class="panel-title-row">
                  <h3 class="panel-title">各練習活動 AI 鷹架平均使用量</h3>
                  <span class="panel-sub">數值越低代表學生越不依賴系統提示</span>
                </div>
                <div class="scaffold-banner">
                  <div>
                    <span style="font-size:12px;color:#475569;">已完成任務首末活動變化：</span>
                    <strong>${fmtScore(m.firstScaffoldAvg)} → ${fmtScore(m.lastScaffoldAvg)} 次</strong>
                  </div>
                  <span class="badge ${m.scaffoldDrop > 0.05 ? 'badge-up' : 'badge-flat'}">
                    ${m.scaffoldDrop !== null ? (m.scaffoldDrop > 0.05 ? `下降 ${m.scaffoldDropPct}%` : `變化 ${fmtDelta(-m.scaffoldDrop)} 次`) : '--'}
                  </span>
                </div>
                <div class="chart-wrap">
                  <canvas id="scaffoldChart"></canvas>
                </div>
              </div>

              <div class="panel">
                <div class="panel-title-row">
                  <h3 class="panel-title">${hasBothSkills ? '寫作 vs 口說比較與週次成效趨勢' : '學期各週前後測分數趨勢'}</h3>
                  <span class="panel-sub">依 preDate / postDate 週次彙整</span>
                </div>
                ${hasBothSkills ? `
                  <div class="skill-compare-grid">
                    ${m.skillStats.map((sk) => `
                      <div class="skill-box">
                        <div class="skill-box-head">
                          <span>${escapeHtml(sk.label)}</span>
                          <span style="font-weight:500;color:#64748b;">n = ${sk.n}</span>
                        </div>
                        <div class="skill-box-scores">${fmtScore(sk.preMean)} → ${fmtScore(sk.postMean)}
                          <span class="delta-pos" style="font-size:13px;margin-left:4px;">(${fmtDelta(sk.delta)})</span>
                        </div>
                      </div>
                    `).join('')}
                  </div>
                ` : ''}
                <div class="chart-wrap">
                  <canvas id="trendChart"></canvas>
                </div>
              </div>
            </div>
          </div>
          ${makeFooter(idx + 1, total)}
        </section>
      `,
    });

    // ----- SLIDE 8: DRILL-DOWN BENCHMARK (Platform..Class) OR PRACTICE SPOTLIGHT (Practice) -----
    if (ctx.level !== 'practice') {
      const sortedChildren = [...ctx.children].sort((a, b) => (b.metrics.scoreDelta ?? -99) - (a.metrics.scoreDelta ?? -99));
      const topUnit = sortedChildren[0];
      const s8Title = topUnit
        ? `各${ctx.childLevelZh}橫向成效比較：「${topUnit.name}」進步幅度領先（${fmtDelta(topUnit.metrics.scoreDelta)} 分），點擊任一列即可下鑽簡報`
        : `各${ctx.childLevelZh}成效比較與下鑽清單`;

      slides.push({
        id: 'benchmark',
        kicker: `下鑽比較分析（${ctx.childLevelZh}層）`,
        thumbTitle: `各${ctx.childLevelZh}成效排行與下鑽`,
        thumbSub: `共 ${sortedChildren.length} 個下一層項目`,
        expandPrint: true,
        render: (idx, total) => `
          <section class="slide slide-exhibit slide-expand-print" data-slide-id="benchmark">
            ${makeHeader(7, `下一層單位對標 ${ctx.childLevelZh.toUpperCase()} BENCHMARK`, s8Title, `點擊任意${ctx.childLevelZh}立即下鑽`)}
            <div class="slide-body">
              <div class="table-scroll">
                <table class="exec-table">
                  <thead>
                    <tr>
                      <th>排名</th>
                      <th>${escapeHtml(ctx.childLevelZh)}名稱</th>
                      <th class="num">參與／完成</th>
                      <th class="num">完成率</th>
                      <th class="num">前測均分</th>
                      <th class="num">後測均分</th>
                      <th class="num">進步幅度</th>
                      <th class="num">CEFR 升級</th>
                      <th style="text-align:right;">簡報下鑽</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${sortedChildren.map((ch, i) => `
                      <tr class="is-clickable" data-drill-level="${escapeHtml(ch.scope.level)}"
                        data-school="${ch.scope.schoolId || ''}" data-teacher="${ch.scope.teacherId || ''}"
                        data-class="${ch.scope.classId || ''}" data-practice="${ch.scope.practiceId || ''}">
                        <td><span class="meta-pill">#${i + 1}</span></td>
                        <td>
                          <strong>${escapeHtml(ch.name)}</strong>
                          <div style="font-size:11px;color:#64748b;">${escapeHtml(ch.subtitle)}</div>
                        </td>
                        <td class="num">${ch.metrics.totalRecords} / ${ch.metrics.completedCount}</td>
                        <td class="num">${ch.metrics.completionRate}%</td>
                        <td class="num">${fmtScore(ch.metrics.preMean)}</td>
                        <td class="num"><strong>${fmtScore(ch.metrics.postMean)}</strong></td>
                        <td class="num"><span class="${(ch.metrics.scoreDelta || 0) >= 0 ? 'delta-pos' : 'delta-neg'}">${fmtDelta(ch.metrics.scoreDelta)}</span> <span style="font-size:11px;color:#64748b;">(+${ch.metrics.improvementPct}%)</span></td>
                        <td class="num">${ch.metrics.upgraded1PlusPct}%</td>
                        <td style="text-align:right;"><button type="button" class="drill-btn">進入簡報 →</button></td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            </div>
            ${makeFooter(idx + 1, total)}
          </section>
        `,
      });
    } else {
      // Practice level: Top Improvers + Needs Support spotlight
      const completedItems = ctx.records
        .filter((x) => x.result.status === 'completed' && x.result.pre && x.result.post)
        .map((x) => {
          const pre = recordMean(x.result.pre);
          const post = recordMean(x.result.post);
          return { ...x, pre, post, delta: post - pre };
        });
      const topImprovers = [...completedItems].sort((a, b) => b.delta - a.delta).slice(0, 6);
      const needsAttention = [
        ...ctx.records.filter((x) => x.result.status !== 'completed').map((x) => ({
          ...x,
          pre: x.result.pre ? recordMean(x.result.pre) : null,
          post: null,
          delta: null,
        })),
        ...[...completedItems].sort((a, b) => a.delta - b.delta).slice(0, 4),
      ].slice(0, 6);

      const s8Title = topImprovers.length > 0
        ? `亮點追蹤：${topImprovers[0].studentName} 以 ${fmtDelta(topImprovers[0].delta)} 分居冠；同步標記 ${needsAttention.length} 位優先關懷名單`
        : '練習亮點與需關懷學生清單';

      slides.push({
        id: 'practice-spotlight',
        kicker: '練習成果亮點與關懷名單',
        thumbTitle: '進步榜單與優先關懷學生',
        thumbSub: '高成長亮點 vs 未完成／低成長',
        render: (idx, total) => `
          <section class="slide slide-exhibit" data-slide-id="practice-spotlight">
            ${makeHeader(7, '教學輔導焦點 STUDENT COHORT SPOTLIGHT', s8Title, `練習：${ctx.practice.title}`)}
            <div class="slide-body">
              <div class="grid-2col">
                <div class="panel">
                  <div class="panel-title-row">
                    <h3 class="panel-title">進步幅度領先學生（Top ${topImprovers.length}）</h3>
                    <span class="panel-sub">高成長典範</span>
                  </div>
                  <div class="table-scroll">
                    <table class="exec-table">
                      <thead>
                        <tr><th>姓名</th><th class="num">前測 → 後測</th><th class="num">進步</th><th>CEFR 變化</th></tr>
                      </thead>
                      <tbody>
                        ${topImprovers.length ? topImprovers.map((s) => `
                          <tr>
                            <td><strong>${escapeHtml(s.studentName)}</strong></td>
                            <td class="num">${fmtScore(s.pre)} → ${fmtScore(s.post)}</td>
                            <td class="num"><span class="delta-pos">${fmtDelta(s.delta)}</span></td>
                            <td><span class="badge badge-up">${escapeHtml(s.result.pre.cefr)} → ${escapeHtml(s.result.post.cefr)}</span></td>
                          </tr>
                        `).join('') : '<tr><td colspan="4" style="text-align:center;color:#64748b;">尚無已完成紀錄</td></tr>'}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div class="panel panel-muted">
                  <div class="panel-title-row">
                    <h3 class="panel-title">優先關懷與催繳名單</h3>
                    <span class="panel-sub">未完成任務或進步待加強</span>
                  </div>
                  <div class="table-scroll" style="background:#fff;">
                    <table class="exec-table">
                      <thead>
                        <tr><th>姓名</th><th>狀態</th><th class="num">進度／前測</th><th>追蹤建議</th></tr>
                      </thead>
                      <tbody>
                        ${needsAttention.length ? needsAttention.map((s) => {
                          const st = s.result.status;
                          const advice = st === 'not_started'
                            ? '尚未登入，建議課間確認帳號與起始引導'
                            : (st === 'in_progress'
                              ? `已完成 ${s.result.activitiesDone}/${s.result.activityCount} 活動，提醒完成後測`
                              : `後測進步 ${fmtDelta(s.delta)} 分，建議加強個別回饋`);
                          return `
                            <tr>
                              <td><strong>${escapeHtml(s.studentName)}</strong></td>
                              <td><span class="badge ${st === 'completed' ? 'badge-done' : (st === 'in_progress' ? 'badge-progress' : 'badge-none')}">${STATUS_LABELS[st]}</span></td>
                              <td class="num">${s.pre !== null ? fmtScore(s.pre) : `${s.result.activitiesDone}/${s.result.activityCount}`}</td>
                              <td style="font-size:11.5px;color:#475569;">${advice}</td>
                            </tr>
                          `;
                        }).join('') : '<tr><td colspan="4" style="text-align:center;color:#64748b;">全班均已順利完成且表現良好</td></tr>'}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
            ${makeFooter(idx + 1, total)}
          </section>
        `,
      });
    }

    // ----- SLIDE 9 (CLASS & PRACTICE ONLY): FULL STUDENT ROSTER -----
    if (ctx.level === 'class' || ctx.level === 'practice') {
      const rosterTitle = ctx.level === 'class'
        ? `${ctx.classObj.name} 全班 ${(ctx.classObj.students || []).length} 位學生個別學習成果明細`
        : `「${ctx.practice.title}」全班 ${ctx.records.length} 位學生逐生作答與 CEFR 變化明細`;

      slides.push({
        id: 'student-roster',
        kicker: '學生個別成果名單',
        thumbTitle: '學生個別成效與 CEFR 名單',
        thumbSub: `${ctx.classObj.students.length} 位學生明細`,
        expandPrint: true,
        render: (idx, total) => `
          <section class="slide slide-exhibit slide-expand-print" data-slide-id="student-roster">
            ${makeHeader(8, '逐生學習成效名單 STUDENT ROSTER', rosterTitle, `不重複學生 ${ctx.classObj.students.length} 位`)}
            <div class="slide-body">
              <div class="roster-controls no-print">
                <div class="roster-filters">
                  <input type="search" id="rosterSearchInput" class="filter-input" placeholder="搜尋學生姓名…" value="${escapeHtml(state.rosterFilter.search)}" />
                  <select id="rosterStatusSelect" class="filter-select" aria-label="篩選完成狀態">
                    <option value="all" ${state.rosterFilter.status === 'all' ? 'selected' : ''}>全部狀態</option>
                    <option value="completed" ${state.rosterFilter.status === 'completed' ? 'selected' : ''}>已完成</option>
                    <option value="in_progress" ${state.rosterFilter.status === 'in_progress' ? 'selected' : ''}>進行中</option>
                    <option value="not_started" ${state.rosterFilter.status === 'not_started' ? 'selected' : ''}>未開始</option>
                  </select>
                  ${ctx.level === 'class' ? `
                    <select id="rosterPracticeSelect" class="filter-select" aria-label="選擇檢視方式">
                      <option value="summary" ${state.rosterFilter.practiceId === 'summary' ? 'selected' : ''}>全班各生總覽（彙總 ${ctx.classObj.practices.length} 份練習）</option>
                      ${ctx.classObj.practices.map((p) => `
                        <option value="${p.id}" ${String(state.rosterFilter.practiceId) === String(p.id) ? 'selected' : ''}>僅看：${escapeHtml(p.title)}</option>
                      `).join('')}
                    </select>
                  ` : ''}
                  <select id="rosterSortSelect" class="filter-select" aria-label="排序方式">
                    <option value="delta_desc" ${state.rosterFilter.sortBy === 'delta_desc' ? 'selected' : ''}>進步幅度（高 → 低）</option>
                    <option value="post_desc" ${state.rosterFilter.sortBy === 'post_desc' ? 'selected' : ''}>後測分數（高 → 低）</option>
                    <option value="name_asc" ${state.rosterFilter.sortBy === 'name_asc' ? 'selected' : ''}>學生姓名</option>
                  </select>
                </div>
                <span id="rosterCountLabel" class="panel-sub"></span>
              </div>

              <div class="table-scroll">
                <table class="exec-table" id="rosterTable">
                  <thead>
                    <tr>
                      <th>學生姓名</th>
                      <th>完成狀態</th>
                      <th class="num">${ctx.level === 'class' && state.rosterFilter.practiceId === 'summary' ? '完成份數' : '完成活動'}</th>
                      <th class="num">前測均分</th>
                      <th class="num">後測均分</th>
                      <th class="num">進步幅度</th>
                      <th>CEFR 變化</th>
                      <th class="num">投入時間</th>
                    </tr>
                  </thead>
                  <tbody id="rosterTableBody"></tbody>
                </table>
              </div>
            </div>
            ${makeFooter(idx + 1, total)}
          </section>
        `,
      });
    }

    // ----- FINAL SLIDE: STRATEGIC RECOMMENDATIONS -----
    const pillars = buildStrategicPillars(ctx, m);
    const finalExhibitNum = slides.length; // Cover was 0, so Exhibit numbers align cleanly
    const finalTitle = `以數據為本的三項教學行動建議，將「${ctx.title}」的學習成效穩定轉化為長期英語能力`;

    slides.push({
      id: 'recommendations',
      kicker: '策略建議與行動方案',
      thumbTitle: '下階段教學策略與行動方案',
      thumbSub: '3 大優先推動支柱',
      render: (idx, total) => `
        <section class="slide slide-exhibit" data-slide-id="recommendations">
          ${makeHeader(finalExhibitNum, '行動建議 STRATEGIC RECOMMENDATIONS', finalTitle, '校務與課堂執行藍圖')}
          <div class="slide-body">
            <div class="pillars-grid">
              ${pillars.map((p) => `
                <article class="pillar-card">
                  <div>
                    <div class="pillar-num">${escapeHtml(p.num)}</div>
                    <h3 class="pillar-title">${escapeHtml(p.title)}</h3>
                    <p class="pillar-body">${escapeHtml(p.body)}</p>
                  </div>
                  <div class="pillar-kpi">${escapeHtml(p.kpi)}</div>
                </article>
              `).join('')}
            </div>

            <div class="closing-banner">
              <p><strong>簡報結語：</strong>${escapeHtml(ctx.title)} 在 ${escapeHtml(term)} 展現清晰可驗證的前後測躍升（${fmtScore(m.preMean)} → ${fmtScore(m.postMean)}，+${m.improvementPct}%），建議於下週校務／科會中針對上述三項支柱安排追蹤檢核。</p>
              <button type="button" class="cover-start-btn no-print" data-action="first-slide" style="white-space:nowrap;">回到封面頁</button>
            </div>
          </div>
          ${makeFooter(idx + 1, total)}
        </section>
      `,
    });

    return slides;
  }

  // =========================================================================
  // Student Roster Rendering (Slide 9)
  // =========================================================================
  function buildRosterRows(ctx) {
    const { search, status, practiceId, sortBy } = state.rosterFilter;
    const q = search.trim().toLowerCase();
    let rows = [];

    if (ctx.level === 'class' && practiceId === 'summary') {
      const totalPractices = (ctx.classObj.practices || []).length;
      const byStudent = new Map();
      for (const st of ctx.classObj.students || []) {
        byStudent.set(st.id, { studentName: st.name, items: [] });
      }
      for (const item of ctx.records) {
        const entry = byStudent.get(item.result.studentId);
        if (entry) entry.items.push(item);
      }

      for (const entry of byStudent.values()) {
        const completedItems = entry.items.filter((x) => x.result.status === 'completed' && x.result.pre && x.result.post);
        const inProgItems = entry.items.filter((x) => x.result.status === 'in_progress');
        const stStatus = completedItems.length === totalPractices && totalPractices > 0
          ? 'completed'
          : (completedItems.length > 0 || inProgItems.length > 0 ? 'in_progress' : 'not_started');

        const pre = completedItems.length
          ? completedItems.reduce((a, x) => a + recordMean(x.result.pre), 0) / completedItems.length
          : null;
        const post = completedItems.length
          ? completedItems.reduce((a, x) => a + recordMean(x.result.post), 0) / completedItems.length
          : null;
        const delta = (pre !== null && post !== null) ? post - pre : null;

        // Chronological CEFR change from earliest completed pre to latest completed post
        const sortedDone = [...completedItems].sort((a, b) => (a.practice.startDate || '').localeCompare(b.practice.startDate || ''));
        const preCefr = sortedDone.length ? sortedDone[0].result.pre.cefr : null;
        const postCefr = sortedDone.length ? sortedDone[sortedDone.length - 1].result.post.cefr : null;
        const cefrDiff = (preCefr && postCefr) ? (CEFR_INDEX[postCefr] - CEFR_INDEX[preCefr]) : 0;

        const mins = entry.items.reduce((a, x) => a + (x.result.minutesSpent || 0), 0);

        rows.push({
          studentName: entry.studentName,
          status: stStatus,
          progressText: `${completedItems.length} / ${totalPractices}`,
          pre,
          post,
          delta,
          preCefr,
          postCefr,
          cefrDiff,
          minutes: mins,
        });
      }
    } else {
      const targetRecords = ctx.level === 'class'
        ? ctx.records.filter((x) => String(x.practice.id) === String(practiceId))
        : ctx.records;

      rows = targetRecords.map((item) => {
        const r = item.result;
        const pre = r.pre ? recordMean(r.pre) : null;
        const post = r.post ? recordMean(r.post) : null;
        const delta = (pre !== null && post !== null) ? post - pre : null;
        const preCefr = r.pre ? r.pre.cefr : null;
        const postCefr = r.post ? r.post.cefr : null;
        const cefrDiff = (preCefr && postCefr) ? (CEFR_INDEX[postCefr] - CEFR_INDEX[preCefr]) : 0;
        return {
          studentName: item.studentName,
          status: r.status,
          progressText: `${r.activitiesDone} / ${r.activityCount}`,
          pre,
          post,
          delta,
          preCefr,
          postCefr,
          cefrDiff,
          minutes: r.minutesSpent || 0,
        };
      });
    }

    if (q) rows = rows.filter((r) => r.studentName.toLowerCase().includes(q));
    if (status !== 'all') rows = rows.filter((r) => r.status === status);

    rows.sort((a, b) => {
      if (sortBy === 'name_asc') return a.studentName.localeCompare(b.studentName, 'zh-Hant');
      if (sortBy === 'post_desc') return (b.post ?? -1) - (a.post ?? -1);
      return (b.delta ?? -99) - (a.delta ?? -99);
    });

    return rows;
  }

  function renderRosterTable(ctx) {
    const tbody = document.getElementById('rosterTableBody');
    const countLabel = document.getElementById('rosterCountLabel');
    if (!tbody) return;

    const rows = buildRosterRows(ctx);
    if (countLabel) countLabel.textContent = `顯示 ${rows.length} 位學生`;

    if (rows.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;color:#64748b;padding:24px;">查無符合篩選條件的學生紀錄</td></tr>';
      return;
    }

    tbody.innerHTML = rows.map((r) => {
      const statusCls = r.status === 'completed' ? 'badge-done' : (r.status === 'in_progress' ? 'badge-progress' : 'badge-none');
      const cefrCell = (r.preCefr && r.postCefr)
        ? `<span class="badge ${r.cefrDiff >= 1 ? 'badge-up' : 'badge-flat'}">${r.preCefr} → ${r.postCefr}${r.cefrDiff >= 1 ? ` (↑${r.cefrDiff})` : ''}</span>`
        : (r.preCefr ? `<span class="badge badge-flat">前測 ${r.preCefr}</span>` : '<span style="color:#94a3b8;">--</span>');

      return `
        <tr>
          <td><strong>${escapeHtml(r.studentName)}</strong></td>
          <td><span class="badge ${statusCls}">${STATUS_LABELS[r.status] || r.status}</span></td>
          <td class="num">${r.progressText}</td>
          <td class="num">${fmtScore(r.pre)}</td>
          <td class="num"><strong>${fmtScore(r.post)}</strong></td>
          <td class="num">${r.delta !== null ? `<span class="${r.delta >= 0 ? 'delta-pos' : 'delta-neg'}">${fmtDelta(r.delta)}</span>` : '--'}</td>
          <td>${cefrCell}</td>
          <td class="num">${r.minutes > 0 ? `${r.minutes} 分` : '--'}</td>
        </tr>
      `;
    }).join('');
  }

  // =========================================================================
  // Chart.js Rendering
  // =========================================================================
  function destroyCharts() {
    for (const ch of chartInstances) {
      try { ch.destroy(); } catch (_) {}
    }
    chartInstances = [];
    criteriaChartInstance = null;
  }

  function createChart(canvasId, config) {
    const canvas = document.getElementById(canvasId);
    if (!canvas || typeof Chart === 'undefined') return null;
    const ctx = canvas.getContext('2d');
    const chart = new Chart(ctx, config);
    chartInstances.push(chart);
    return chart;
  }

  const baseChartFont = { family: "'Noto Sans TC', 'Microsoft JhengHei', sans-serif", size: 11 };

  function renderCriteriaChart(m) {
    if (criteriaChartInstance) {
      try { criteriaChartInstance.destroy(); } catch (_) {}
      chartInstances = chartInstances.filter((c) => c !== criteriaChartInstance);
      criteriaChartInstance = null;
    }
    const labels = m.criteria.map((c) => c.zh);
    const preVals = m.criteria.map((c) => round1(c.preMean || 0));
    const postVals = m.criteria.map((c) => round1(c.postMean || 0));

    if (state.criteriaChartType === 'radar') {
      criteriaChartInstance = createChart('criteriaChart', {
        type: 'radar',
        data: {
          labels,
          datasets: [
            {
              label: '前測平均',
              data: preVals,
              borderColor: '#64748b',
              backgroundColor: 'rgba(100, 116, 139, 0.16)',
              borderWidth: 2,
              pointRadius: 3,
            },
            {
              label: '後測平均',
              data: postVals,
              borderColor: '#1d4ed8',
              backgroundColor: 'rgba(29, 78, 216, 0.22)',
              borderWidth: 2.5,
              pointRadius: 4,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: false,
          plugins: { legend: { position: 'bottom', labels: { font: baseChartFont } } },
          scales: {
            r: {
              min: 0,
              max: 5,
              ticks: { stepSize: 1, font: { size: 10 }, backdropColor: 'transparent' },
              pointLabels: { font: { ...baseChartFont, size: 12, weight: '600' }, color: '#0f172a' },
            },
          },
        },
      });
    } else {
      criteriaChartInstance = createChart('criteriaChart', {
        type: 'bar',
        data: {
          labels,
          datasets: [
            { label: '前測平均', data: preVals, backgroundColor: '#94a3b8', borderRadius: 3 },
            { label: '後測平均', data: postVals, backgroundColor: '#0b2242', borderRadius: 3 },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: false,
          plugins: { legend: { position: 'bottom', labels: { font: baseChartFont } } },
          scales: {
            y: { min: 0, max: 5, ticks: { stepSize: 1, font: baseChartFont }, grid: { color: '#e2e8f0' } },
            x: { ticks: { font: { ...baseChartFont, weight: '600' } }, grid: { display: false } },
          },
        },
      });
    }
  }

  function renderAllCharts(ctx, m) {
    destroyCharts();

    // 1. Completion Doughnut (Slide 3)
    createChart('completionChart', {
      type: 'doughnut',
      data: {
        labels: ['已完成', '進行中', '未開始'],
        datasets: [{
          data: [m.completedCount, m.inProgressCount, m.notStartedCount],
          backgroundColor: ['#0b2242', '#2563eb', '#cbd5e1'],
          borderWidth: 2,
          borderColor: '#ffffff',
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        cutout: '62%',
        plugins: {
          legend: { position: 'right', labels: { font: baseChartFont, boxWidth: 12 } },
        },
      },
    });

    // 1b. Practice-level activity/time chart if present (Slide 3)
    if (document.getElementById('practiceProgressChart') && ctx.practice) {
      const buckets = { '0 分': 0, '1–30 分': 0, '31–60 分': 0, '61–90 分': 0, '90+ 分': 0 };
      for (const item of ctx.records) {
        const min = item.result.minutesSpent || 0;
        if (min === 0) buckets['0 分']++;
        else if (min <= 30) buckets['1–30 分']++;
        else if (min <= 60) buckets['31–60 分']++;
        else if (min <= 90) buckets['61–90 分']++;
        else buckets['90+ 分']++;
      }
      createChart('practiceProgressChart', {
        type: 'bar',
        data: {
          labels: Object.keys(buckets),
          datasets: [{ label: '學生人數', data: Object.values(buckets), backgroundColor: '#1d4ed8', borderRadius: 3 }],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: false,
          plugins: { legend: { display: false } },
          scales: {
            y: { beginAtZero: true, ticks: { precision: 0, font: baseChartFont }, grid: { color: '#e2e8f0' } },
            x: { ticks: { font: baseChartFont }, grid: { display: false } },
          },
        },
      });
    }

    // 2. Score Distribution Histogram (Slide 4)
    createChart('scoreDistChart', {
      type: 'bar',
      data: {
        labels: ['0–1 分', '1–2 分', '2–3 分', '3–4 分', '4–5 分'],
        datasets: [
          { label: '前測分布', data: m.distBinsPre, backgroundColor: '#94a3b8', borderRadius: 3 },
          { label: '後測分布', data: m.distBinsPost, backgroundColor: '#1d4ed8', borderRadius: 3 },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        plugins: { legend: { position: 'bottom', labels: { font: baseChartFont } } },
        scales: {
          y: { beginAtZero: true, ticks: { precision: 0, font: baseChartFont }, grid: { color: '#e2e8f0' } },
          x: { ticks: { font: baseChartFont }, grid: { display: false } },
        },
      },
    });

    // 3. Pre vs Post Scatter Plot with diagonal y = x (Slide 4)
    createChart('scatterChart', {
      type: 'scatter',
      data: {
        datasets: [
          {
            label: '個別學生前後測',
            data: m.scatterPoints,
            backgroundColor: (c) => {
              const raw = c.raw;
              if (!raw) return 'rgba(29, 78, 216, 0.5)';
              return raw.y > raw.x ? 'rgba(4, 120, 87, 0.62)' : 'rgba(180, 83, 9, 0.65)';
            },
            pointRadius: m.scatterPoints.length > 400 ? 2.5 : 4,
            pointHoverRadius: 5,
          },
          {
            label: '基準線 (後測＝前測)',
            type: 'line',
            data: [{ x: 0, y: 0 }, { x: 5, y: 5 }],
            borderColor: '#0f172a',
            borderDash: [5, 4],
            borderWidth: 1.5,
            pointRadius: 0,
            fill: false,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        plugins: {
          legend: { position: 'bottom', labels: { font: baseChartFont } },
          tooltip: {
            callbacks: {
              label: (item) => {
                const r = item.raw;
                if (!r || !r.studentName) return '';
                return `${r.studentName}：前測 ${r.x} → 後測 ${r.y}`;
              },
            },
          },
        },
        scales: {
          x: { min: 0, max: 5, title: { display: true, text: '前測平均分數', font: baseChartFont }, grid: { color: '#e2e8f0' } },
          y: { min: 0, max: 5, title: { display: true, text: '後測平均分數', font: baseChartFont }, grid: { color: '#e2e8f0' } },
        },
      },
    });

    // 4. CEFR Distribution Grouped Bar (Slide 5)
    createChart('cefrBarChart', {
      type: 'bar',
      data: {
        labels: CEFR_BANDS,
        datasets: [
          { label: '前測人數', data: CEFR_BANDS.map((b) => m.preCefrDist[b]), backgroundColor: '#94a3b8', borderRadius: 3 },
          { label: '後測人數', data: CEFR_BANDS.map((b) => m.postCefrDist[b]), backgroundColor: '#047857', borderRadius: 3 },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        plugins: { legend: { position: 'bottom', labels: { font: baseChartFont } } },
        scales: {
          y: { beginAtZero: true, ticks: { precision: 0, font: baseChartFont }, grid: { color: '#e2e8f0' } },
          x: { ticks: { font: { ...baseChartFont, weight: '700' } }, grid: { display: false } },
        },
      },
    });

    // 5. 4-Criteria Chart (Slide 6)
    renderCriteriaChart(m);

    // 6. Scaffold Fading Chart (Slide 7)
    createChart('scaffoldChart', {
      type: 'line',
      data: {
        labels: m.scaffoldSteps.map((s) => `活動 ${s.step}`),
        datasets: [{
          label: '平均鷹架次數 (0–4)',
          data: m.scaffoldSteps.map((s) => Number(s.avg.toFixed(2))),
          borderColor: '#0b2242',
          backgroundColor: 'rgba(11, 34, 66, 0.1)',
          borderWidth: 2.5,
          pointBackgroundColor: '#1d4ed8',
          pointRadius: 4,
          tension: 0.25,
          fill: true,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        plugins: { legend: { position: 'bottom', labels: { font: baseChartFont } } },
        scales: {
          y: { min: 0, max: 4, ticks: { stepSize: 1, font: baseChartFont }, grid: { color: '#e2e8f0' } },
          x: { ticks: { font: baseChartFont }, grid: { display: false } },
        },
      },
    });

    // 7. Weekly Trend Chart (Slide 7)
    createChart('trendChart', {
      type: 'line',
      data: {
        labels: m.weeklyTrend.map((w) => w.label),
        datasets: [
          {
            label: '當週前測均分',
            data: m.weeklyTrend.map((w) => w.preAvg),
            borderColor: '#64748b',
            borderDash: [4, 3],
            borderWidth: 2,
            pointRadius: 3,
            spanGaps: true,
          },
          {
            label: '當週後測均分',
            data: m.weeklyTrend.map((w) => w.postAvg),
            borderColor: '#047857',
            backgroundColor: 'rgba(4, 120, 87, 0.08)',
            borderWidth: 2.5,
            pointRadius: 3.5,
            spanGaps: true,
            fill: true,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        plugins: { legend: { position: 'bottom', labels: { font: baseChartFont } } },
        scales: {
          y: { min: 0, max: 5, ticks: { stepSize: 1, font: baseChartFont }, grid: { color: '#e2e8f0' } },
          x: { ticks: { font: { size: 10 }, maxRotation: 40 }, grid: { display: false } },
        },
      },
    });
  }

  // =========================================================================
  // Navigation, Breadcrumb, Quick Jump & Slide Sorter
  // =========================================================================
  function renderBreadcrumb(ctx) {
    const nav = document.getElementById('breadcrumbNav');
    if (!nav) return;
    nav.innerHTML = ctx.breadcrumbs.map((b, idx) => {
      const isLast = idx === ctx.breadcrumbs.length - 1;
      const sep = idx > 0 ? '<span class="crumb-sep" aria-hidden="true">/</span>' : '';
      return `${sep}<button type="button" class="crumb-btn ${isLast ? 'is-current' : ''}" ${isLast ? 'aria-current="page"' : ''}
        data-crumb-idx="${idx}">${escapeHtml(b.label)}</button>`;
    }).join('');

    nav.querySelectorAll('.crumb-btn:not(.is-current)').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.crumbIdx);
        const target = ctx.breadcrumbs[idx];
        if (target) setScope(target.scope);
      });
    });
  }

  function renderQuickJump(ctx) {
    const sel = document.getElementById('quickJumpSelect');
    if (!sel) return;
    const opts = ['<option value="platform">全部學校（平台總覽）</option>'];
    for (const s of rawData.schools || []) {
      opts.push(`<optgroup label="${escapeHtml(s.name)}">`);
      opts.push(`<option value="school:${s.id}">${escapeHtml(s.name)}（校級）</option>`);
      for (const t of s.teachers || []) {
        opts.push(`<option value="teacher:${s.id}:${t.id}">↳ ${escapeHtml(t.name)}</option>`);
        for (const c of t.classes || []) {
          opts.push(`<option value="class:${s.id}:${t.id}:${c.id}">　↳ ${escapeHtml(c.name)}</option>`);
        }
      }
      opts.push('</optgroup>');
    }
    sel.innerHTML = opts.join('');

    let currentVal = 'platform';
    if (ctx.level === 'school') currentVal = `school:${ctx.school.id}`;
    else if (ctx.level === 'teacher') currentVal = `teacher:${ctx.school.id}:${ctx.teacher.id}`;
    else if (ctx.level === 'class' || ctx.level === 'practice') currentVal = `class:${ctx.school.id}:${ctx.teacher.id}:${ctx.classObj.id}`;
    sel.value = currentVal;
  }

  function updateSlideUI() {
    const stage = document.getElementById('deckStage');
    const slideEls = stage.querySelectorAll('.slide');
    const total = state.slides.length;
    if (state.slideIndex < 0) state.slideIndex = 0;
    if (state.slideIndex >= total) state.slideIndex = total - 1;

    slideEls.forEach((el, i) => {
      el.classList.toggle('is-active', i === state.slideIndex);
    });

    const counter = document.getElementById('slideCounter');
    if (counter) counter.textContent = `${String(state.slideIndex + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;

    const prevBtn = document.getElementById('prevSlideBtn');
    const nextBtn = document.getElementById('nextSlideBtn');
    if (prevBtn) prevBtn.disabled = state.slideIndex === 0;
    if (nextBtn) nextBtn.disabled = state.slideIndex === total - 1;

    const dotsWrap = document.getElementById('slideDots');
    if (dotsWrap) {
      dotsWrap.querySelectorAll('.slide-dot').forEach((dot, i) => {
        dot.classList.toggle('is-active', i === state.slideIndex);
        dot.setAttribute('aria-selected', i === state.slideIndex ? 'true' : 'false');
      });
    }
  }

  function goToSlide(idx) {
    const total = state.slides.length;
    if (total === 0) return;
    state.slideIndex = Math.max(0, Math.min(total - 1, idx));
    updateSlideUI();
  }

  function openOverview() {
    const modal = document.getElementById('overviewModal');
    const grid = document.getElementById('overviewGrid');
    if (!modal || !grid) return;
    grid.innerHTML = state.slides.map((sl, i) => `
      <button type="button" class="thumb-card ${sl.isCover ? 'is-cover' : ''} ${i === state.slideIndex ? 'is-active' : ''}" data-thumb-idx="${i}">
        <span class="thumb-num">${String(i + 1).padStart(2, '0')} ｜ ${escapeHtml(sl.kicker)}</span>
        <span class="thumb-title">${escapeHtml(sl.thumbTitle)}</span>
        <span class="thumb-sub">${escapeHtml(sl.thumbSub)}</span>
      </button>
    `).join('');

    grid.querySelectorAll('.thumb-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        goToSlide(Number(btn.dataset.thumbIdx));
        closeOverview();
      });
    });

    modal.hidden = false;
  }

  function closeOverview() {
    const modal = document.getElementById('overviewModal');
    if (modal) modal.hidden = true;
  }

  function toggleFullscreen() {
    const label = document.getElementById('fullscreenLabel');
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().then(() => {
        if (label) label.textContent = '結束全螢幕';
      }).catch(() => {});
    } else {
      document.exitFullscreen().then(() => {
        if (label) label.textContent = '全螢幕';
      }).catch(() => {});
    }
  }

  // =========================================================================
  // Main Render Cycle
  // =========================================================================
  function setScope(newScope, keepSlide = false) {
    state.scope = { ...newScope };
    if (!keepSlide) state.slideIndex = 0;
    state.rosterFilter = { search: '', status: 'all', practiceId: 'summary', sortBy: 'delta_desc' };
    renderDeck();
  }

  function bindSlideInteractions(ctx, metrics) {
    const stage = document.getElementById('deckStage');

    // Drill-down buttons & clickable rows
    stage.querySelectorAll('[data-drill-level]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const level = el.dataset.drillLevel;
        setScope({
          level,
          schoolId: el.dataset.school ? Number(el.dataset.school) : null,
          teacherId: el.dataset.teacher ? Number(el.dataset.teacher) : null,
          classId: el.dataset.class ? Number(el.dataset.class) : null,
          practiceId: el.dataset.practice ? Number(el.dataset.practice) : null,
        });
      });
    });

    // Cover & closing buttons
    stage.querySelectorAll('[data-action="next-slide"]').forEach((btn) => {
      btn.addEventListener('click', () => goToSlide(1));
    });
    stage.querySelectorAll('[data-action="first-slide"]').forEach((btn) => {
      btn.addEventListener('click', () => goToSlide(0));
    });

    // Bar vs Radar segmented switch on Slide 6
    stage.querySelectorAll('[data-chart-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.chartMode;
        if (mode === state.criteriaChartType) return;
        state.criteriaChartType = mode;
        stage.querySelectorAll('[data-chart-mode]').forEach((b) => {
          b.classList.toggle('is-active', b.dataset.chartMode === mode);
        });
        renderCriteriaChart(metrics);
      });
    });

    // Student Roster filters (Slide 9)
    const searchInput = document.getElementById('rosterSearchInput');
    const statusSel = document.getElementById('rosterStatusSelect');
    const practiceSel = document.getElementById('rosterPracticeSelect');
    const sortSel = document.getElementById('rosterSortSelect');

    if (searchInput) {
      searchInput.addEventListener('input', () => {
        state.rosterFilter.search = searchInput.value;
        renderRosterTable(ctx);
      });
    }
    if (statusSel) {
      statusSel.addEventListener('change', () => {
        state.rosterFilter.status = statusSel.value;
        renderRosterTable(ctx);
      });
    }
    if (practiceSel) {
      practiceSel.addEventListener('change', () => {
        state.rosterFilter.practiceId = practiceSel.value;
        const thCol = document.querySelector('#rosterTable thead th:nth-child(3)');
        if (thCol) thCol.textContent = practiceSel.value === 'summary' ? '完成份數' : '完成活動';
        renderRosterTable(ctx);
      });
    }
    if (sortSel) {
      sortSel.addEventListener('change', () => {
        state.rosterFilter.sortBy = sortSel.value;
        renderRosterTable(ctx);
      });
    }

    if (document.getElementById('rosterTableBody')) {
      renderRosterTable(ctx);
    }
  }

  function renderDeck() {
    const stage = document.getElementById('deckStage');
    const dotsWrap = document.getElementById('slideDots');
    const scopeTag = document.getElementById('currentScopeTag');

    const ctx = resolveScope(state.scope);
    const metrics = computeMetrics(ctx.records);
    state.currentContext = { ctx, metrics };
    state.slides = buildSlides(ctx, metrics);

    renderBreadcrumb(ctx);
    renderQuickJump(ctx);
    if (scopeTag) scopeTag.textContent = `${ctx.levelZh}：${ctx.title}`;

    const total = state.slides.length;
    stage.innerHTML = state.slides.map((sl, idx) => sl.render(idx, total)).join('');

    if (dotsWrap) {
      dotsWrap.innerHTML = state.slides.map((sl, idx) => `
        <button type="button" class="slide-dot" data-dot-idx="${idx}" role="tab"
          aria-label="第 ${idx + 1} 頁：${escapeHtml(sl.thumbTitle)}" title="${idx + 1}. ${escapeHtml(sl.thumbTitle)}"></button>
      `).join('');
      dotsWrap.querySelectorAll('.slide-dot').forEach((dot) => {
        dot.addEventListener('click', () => goToSlide(Number(dot.dataset.dotIdx)));
      });
    }

    bindSlideInteractions(ctx, metrics);
    updateSlideUI();
    renderAllCharts(ctx, metrics);
  }

  // =========================================================================
  // Initialization & Event Wiring
  // =========================================================================
  function init() {
    const stage = document.getElementById('deckStage');
    if (!window.AEW_DATA || !Array.isArray(window.AEW_DATA.schools)) {
      stage.innerHTML = `
        <div class="deck-state">
          <h2 style="margin:0;color:#b91c1c;">無法載入學習成效資料</h2>
          <p style="margin:0;">請確認 <code>../shared/data.js</code> 路徑存在且格式正確。</p>
        </div>
      `;
      return;
    }

    rawData = window.AEW_DATA;
    renderDeck();

    // Topbar actions
    document.getElementById('brandHomeBtn')?.addEventListener('click', () => {
      setScope({ level: 'platform', schoolId: null, teacherId: null, classId: null, practiceId: null });
    });

    document.getElementById('quickJumpSelect')?.addEventListener('change', (e) => {
      const val = e.target.value;
      if (val === 'platform') {
        setScope({ level: 'platform', schoolId: null, teacherId: null, classId: null, practiceId: null });
        return;
      }
      const [level, sId, tId, cId] = val.split(':');
      setScope({
        level,
        schoolId: sId ? Number(sId) : null,
        teacherId: tId ? Number(tId) : null,
        classId: cId ? Number(cId) : null,
        practiceId: null,
      });
    });

    document.getElementById('prevSlideBtn')?.addEventListener('click', () => goToSlide(state.slideIndex - 1));
    document.getElementById('nextSlideBtn')?.addEventListener('click', () => goToSlide(state.slideIndex + 1));
    document.getElementById('overviewBtn')?.addEventListener('click', openOverview);
    document.getElementById('closeOverviewBtn')?.addEventListener('click', closeOverview);
    document.getElementById('overviewModal')?.addEventListener('click', (e) => {
      if (e.target.id === 'overviewModal') closeOverview();
    });
    document.getElementById('fullscreenBtn')?.addEventListener('click', toggleFullscreen);

    const handlePrint = () => {
      closeOverview();
      for (const ch of chartInstances) {
        try { ch.resize(); } catch (_) {}
      }
      setTimeout(() => window.print(), 80);
    };
    document.getElementById('printBtn')?.addEventListener('click', handlePrint);
    window.addEventListener('beforeprint', () => {
      for (const ch of chartInstances) {
        try { ch.resize(); } catch (_) {}
      }
    });

    document.addEventListener('fullscreenchange', () => {
      const label = document.getElementById('fullscreenLabel');
      if (label) label.textContent = document.fullscreenElement ? '結束全螢幕' : '全螢幕';
    });

    // Keyboard slide controls
    document.addEventListener('keydown', (e) => {
      const activeTag = document.activeElement ? document.activeElement.tagName : '';
      const isTyping = activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT';
      const modalOpen = !document.getElementById('overviewModal')?.hidden;

      if (e.key === 'Escape') {
        if (modalOpen) closeOverview();
        return;
      }
      if (isTyping) return;

      if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
        if (modalOpen) return;
        e.preventDefault();
        goToSlide(state.slideIndex + 1);
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        if (modalOpen) return;
        e.preventDefault();
        goToSlide(state.slideIndex - 1);
      } else if (e.key === 'Home') {
        e.preventDefault();
        goToSlide(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        goToSlide(state.slides.length - 1);
      } else if (e.key === 'g' || e.key === 'G') {
        e.preventDefault();
        if (modalOpen) closeOverview();
        else openOverview();
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key === 'p' || e.key === 'P') {
        e.preventDefault();
        handlePrint();
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
