export type StaffPlatform = 'writing' | 'speaking';
export function staffNavigation(locale: string, role: string, platform: StaffPlatform) {
  const t = (zh: string, en: string, vi: string) => (locale === 'en' ? en : locale === 'vi' ? vi : zh);
  const admin = role.toLowerCase() === 'admin';
  const staff = admin || role.toLowerCase() === 'teacher';
  const speaking = platform === 'speaking';
  const item = (key: string, label: string) => ({ key, label });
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
            item('classes', t('班級', 'Classes', 'Lớp học')),
            item('students', t('學生名單', 'Students', 'Học sinh')),
            item('password-requests', t('密碼重設申請', 'Password requests', 'Yêu cầu đặt lại mật khẩu')),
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
            item('adaptive', t('適性練習', 'Adaptive practice', 'Luyện tập thích ứng')),
            ...(speaking ? [item('materials', t('教材資源', 'Materials', 'Tài liệu'))] : []),
          ]
        : [],
    },
    {
      key: 'results',
      title: t('成績與覆核', 'Results & review', 'Kết quả và phúc khảo'),
      items: [
        item('results', t('學生成績', 'Results', 'Kết quả')),
        ...(staff && speaking ? [item('review', t('錄音審查', 'Recording review', 'Kiểm tra bản ghi'))] : []),
      ],
    },
    {
      key: 'platform',
      title: t('平台管理', 'Administration', 'Quản trị'),
      items: admin
        ? [
            item(speaking ? 'roles' : 'teachers', t('教職員與權限', 'Staff & roles', 'Nhân sự và phân quyền')),
            item('system', t('公告管理', 'Announcements', 'Thông báo')),
          ]
        : [],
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
