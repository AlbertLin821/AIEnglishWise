import { PasswordRequests } from '../../../../speaking/packages/ui/src/components/PasswordRequests';
import { listStudentPasswordRequests, resetStudentPassword } from '../../accountsSession';
import { useTeacherLocale } from '../../i18n/TeacherLocaleContext';
async function load() {
  const rows = await listStudentPasswordRequests(localStorage.getItem('token') ?? '');
  return rows.map((row) => ({
    id: row.studentId,
    name: row.name,
    studentId: row.studentId,
    classId: row.classes[0]?.id,
    account: row.account,
    classes: row.classes.map((c) => c.name),
    requestedAt: row.createdAt,
  }));
}
export default function StudentPasswordRequests() {
  const { interfaceLocale: locale } = useTeacherLocale();
  return (
    <section className="student-workspace">
      <PasswordRequests
        locale={locale}
        load={load}
        resolve={(id, password) => resetStudentPassword(localStorage.getItem('token') ?? '', id, password)}
        title={locale === 'en' ? 'Password reset requests' : locale === 'vi' ? 'Yêu cầu đặt lại mật khẩu' : '密碼重設申請'}
      />
    </section>
  );
}
