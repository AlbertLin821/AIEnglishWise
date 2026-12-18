export const RESET_PASSWORD = '000000';
/**
 * The account center gives this password to every new student and to a student whose password a teacher resets;
 * the student replaces it at the next sign-in. Kept equal to the account center's default-password.ts.
 */
export const DEFAULT_STUDENT_PASSWORD = 'Aa123!';

/** A first password may be the student's own account at any length; otherwise it needs 6 or more characters. */
export function validPassword(password: string, confirm: string, account?: string) {
  const isAccount = !!password && account !== undefined && password.toLowerCase() === account.trim().toLowerCase();
  return (isAccount || password.length >= 6) && password === password.trim() &&
    new TextEncoder().encode(password).length <= 72 && password === confirm;
}

export function StudentPasswordFields(p: {
  locale: string;
  initial?: boolean;
  password: string;
  confirm: string;
  setPassword: (value: string) => void;
  setConfirm: (value: string) => void;
}) {
  const t = (zh: string, en: string, vi: string) => (p.locale === 'vi' ? vi : p.locale === 'en' ? en : zh);
  return (
    <>
      <label>
        {p.initial ? t('初始密碼', 'Initial password', 'Mật khẩu ban đầu') : t('新密碼', 'New password', 'Mật khẩu mới')}
        <input required type="password" autoComplete="new-password" minLength={p.initial ? 1 : 6} maxLength={72}
          value={p.password} onChange={(e) => p.setPassword(e.target.value)} />
      </label>
      <small>{t(
        p.initial ? '可以直接用帳號當密碼；其他密碼至少 6 個字元。最多 72 位元組，頭尾無空白。' : '至少 6 個字元，最多 72 位元組，頭尾無空白。請為每位學生設定不同的密碼，私下交給本人。',
        p.initial ? 'You can use the account ID as the password; any other password needs 6 or more characters. Up to 72 bytes, no outer spaces.' : 'Use 6 or more characters, up to 72 bytes, without outer spaces. Give each student a different password privately.',
        p.initial ? 'Có thể dùng tên tài khoản làm mật khẩu; mật khẩu khác cần tối thiểu 6 ký tự. Tối đa 72 byte, không có khoảng trắng ở đầu và cuối.' : 'Tối thiểu 6 ký tự, tối đa 72 byte, không có khoảng trắng ở đầu và cuối. Gửi riêng mật khẩu khác nhau cho từng học sinh.',
      )}</small>
      <label>
        {t('確認密碼', 'Confirm password', 'Xác nhận mật khẩu')}
        <input required type="password" autoComplete="new-password" minLength={p.initial ? 1 : 6} maxLength={72}
          value={p.confirm} onChange={(e) => p.setConfirm(e.target.value)} />
      </label>
      {p.confirm && p.confirm !== p.password && (
        <p role="alert">{t('兩次密碼不相同。', 'Passwords do not match.', 'Mật khẩu không khớp.')}</p>
      )}
    </>
  );
}
