import type { Locale } from '@speakingwise/shared';

export function managementNav(locale: Locale, admin: boolean) {
  const text = (zh: string, en: string, vi: string) => locale === 'en' ? en : locale === 'vi' ? vi : zh;
  const entries = [
    ['overview', text('儀表板', 'Dashboard', 'Tổng quan')],
    ['classes', text('班級管理', 'Classes', 'Quản lý lớp')],
    ['password-requests', text('密碼重設申請', 'Password reset requests', 'Yêu cầu đặt lại mật khẩu')],
    ['students', text('學生帳號', 'Student accounts', 'Tài khoản học sinh')],
    ['tasks', text('考卷與題庫管理', 'Assessments and questions', 'Bài thi và ngân hàng câu hỏi')],
    ['publications', text('發布測驗', 'Published assessments', 'Bài thi đã công bố')],
    ['results', text('學生成績', 'Student results', 'Kết quả học sinh')],
    ['review', text('錄音審查', 'Recording review', 'Kiểm tra bản ghi')],
    ['credits', text('班級點數', 'Class credits', 'Quản lý tín dụng')],
    [admin ? 'roles' : 'accounts', text('帳號管理', 'Accounts', 'Tài khoản')],
  ];
  const order = ['overview', 'classes', 'credits', 'password-requests', 'roles', 'accounts', 'students', 'tasks', 'publications', 'results', 'review'];
  return entries.sort((a, b) => order.indexOf(a[0]!) - order.indexOf(b[0]!));
}

export function managementSection(params: URLSearchParams, hash: string) {
  return params.get('section') ?? (hash === '#recording-review' ? 'review' : params.has('class') ? 'classes' : 'overview');
}
