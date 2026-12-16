import { useNavigate } from 'react-router-dom';
import { PasswordRequests } from '../../../../speaking/packages/ui/src/components/PasswordRequests';
import { authApi } from '../../api';
import { useTeacherLocale } from '../../i18n/TeacherLocaleContext';
type ResetRequest = {
  id: number;
  requestedAt: string;
  student: {
    id: number;
    studentId: string;
    name: string;
    classes: { class: { id: number; name: string } }[];
  };
};

async function load() {
  const rows: ResetRequest[] = (await authApi.getStudentResetRequests()).data;
  return rows.map((row) => ({
    id: String(row.id),
    name: row.student.name,
    studentId: String(row.student.id),
    classId: row.student.classes[0]?.class.id?.toString(),
    account: row.student.studentId,
    classes: row.student.classes.map((c) => c.class.name),
    requestedAt: row.requestedAt,
  }));
}

export default function StudentPasswordRequests() {
  const { interfaceLocale: locale } = useTeacherLocale();
  const navigate = useNavigate();
  return (
    <section className="student-workspace">
      <h1>
        {locale === 'en'
          ? 'Password reset requests'
          : locale === 'vi'
            ? 'Yêu cầu đặt lại mật khẩu'
            : '密碼重設申請'}
      </h1>
      <PasswordRequests
        locale={locale}
        load={load}
        resolve={(id, password) => authApi.resolveStudentResetRequest(Number(id), password)}
        manage={(room, id) =>
          navigate('/teacher/students' + (room && id ? '?classId=' + room + '&reset=' + id : ''))
        }
      />
    </section>
  );
}
