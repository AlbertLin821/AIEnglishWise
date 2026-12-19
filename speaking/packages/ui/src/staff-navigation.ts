export type StaffPlatform = 'writing' | 'speaking';

/** A staff member crosses apps even when opening Classes from Writing. Save explicit language choices in both apps. */
export function rememberStaffLocale(locale: 'zh-TW' | 'en' | 'vi') {
  try {
    localStorage.setItem('sw.locale', locale);
    localStorage.setItem('writewise-teacher-locale', locale);
    localStorage.setItem('outwise-home-locale', locale);
    // The global Writing preference only accepts Chinese and English.
    if (locale !== 'vi') localStorage.setItem('writewise-global-locale', locale);
  } catch {
    // A blocked storage area should not prevent changing the language in the open page.
  }
}

export function staffNavigation(locale: string, role: string, platform: StaffPlatform) {
  const t = (zh: string, en: string, vi: string) => (locale === 'en' ? en : locale === 'vi' ? vi : zh);
  const admin = role.toLowerCase() === 'admin';
  const staff = admin || role.toLowerCase() === 'teacher';
  const speaking = platform === 'speaking';
  const item = (key: string, label: string, href?: string) => ({ key, label, href });
  const groups = [
    {
      key: 'overview',
      title: t('工作台', 'Dashboard', 'Tổng quan'),
      items: [item('overview', t('工作台', 'Dashboard', 'Tổng quan'))],
    },
    {
      key: 'classes',
      title: t('班級與學生', 'Classes & students', 'Lớp và học sinh'),
      items: staff
        ? [
            item('classes', t('班級與學生', 'Classes & students', 'Lớp và học sinh'), '/speaking/roster'),
          ]
        : [],
    },
    {
      key: 'exams',
      title: t('考卷與題庫', 'Assessments & questions', 'Bài thi và ngân hàng câu hỏi'),
      items: staff
        ? [
            item('exams', t('考卷', 'Assessments', 'Bài thi')),
            item(speaking ? 'tasks' : 'questions', t('題庫', 'Question bank', 'Ngân hàng câu hỏi')),
            item('publications', t('發布紀錄', 'Publications', 'Lịch sử công bố')),
            ...(!speaking ? [item('corpus', t('語料庫', 'Corpus', 'Kho ngữ liệu'))] : []),
            ...(speaking ? [item('materials', t('教材資源', 'Materials', 'Tài liệu'))] : []),
          ]
        : [],
    },
    {
      key: 'results',
      title: t('成績與覆核', 'Results & review', 'Kết quả và phúc khảo'),
      items: [
        item('results', t('學生成績', 'Results', 'Kết quả')),
        ...(staff ? [item('outcomes', t('學習成果', 'Learning outcomes', 'Kết quả học tập'))] : []),
        ...(staff && speaking ? [item('review', t('錄音審查', 'Recording review', 'Kiểm tra bản ghi'))] : []),
      ],
    },
    {
      key: 'platform',
      title: t('公告管理', 'Announcements', 'Thông báo'),
      items: admin ? [item('system', t('公告管理', 'Announcements', 'Thông báo'))] : [],
    },
    {
      key: 'monitor',
      title: t('監控與處理', 'Monitoring', 'Giám sát'),
      items: admin
        ? [
            item('ai-queue', t('AI 批改進度', 'AI grading', 'Tiến độ chấm AI')),
            item('cheat', t('考場異常', 'Exam incidents', 'Sự cố phòng thi')),
          ]
        : [],
    },
  ];
  return groups.filter((group) => group.items.length);
}
