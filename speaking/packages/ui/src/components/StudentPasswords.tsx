import { useEffect, useRef, useState } from 'react';

export type StudentCredential = { account: string; password: string };

export function newStudentPassword() {
  const bytes = crypto.getRandomValues(new Uint8Array(15));
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_');
}

export function validPassword(password: string, confirm: string) {
  return password.length >= 6 && password === password.trim() &&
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
        <input required type="password" autoComplete="new-password" minLength={6} maxLength={72}
          value={p.password} onChange={(e) => p.setPassword(e.target.value)} />
      </label>
      <small>{t(
        '至少 6 個字元，最多 72 位元組，頭尾無空白。請為每位學生設定不同的密碼，私下交給本人。',
        'Use 6 or more characters, up to 72 bytes, without outer spaces. Give each student a different password privately.',
        'Tối thiểu 6 ký tự, tối đa 72 byte, không có khoảng trắng ở đầu và cuối. Gửi riêng mật khẩu khác nhau cho từng học sinh.',
      )}</small>
      <label>
        {t('確認密碼', 'Confirm password', 'Xác nhận mật khẩu')}
        <input required type="password" autoComplete="new-password" minLength={6} maxLength={72}
          value={p.confirm} onChange={(e) => p.setConfirm(e.target.value)} />
      </label>
      {p.confirm && p.confirm !== p.password && (
        <p role="alert">{t('兩次密碼不相同。', 'Passwords do not match.', 'Mật khẩu không khớp.')}</p>
      )}
    </>
  );
}

export function StudentPasswords({ locale, issued, onClose }: {
  locale: string;
  issued: StudentCredential[];
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [visible, setVisible] = useState<string>();
  const t = (zh: string, en: string, vi: string) => (locale === 'vi' ? vi : locale === 'en' ? en : zh);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <div className="student-manager">
      <dialog ref={dialog} aria-labelledby="issued-passwords-title" onCancel={(e) => e.preventDefault()}>
        <h2 id="issued-passwords-title">{t('學生新密碼', 'New student passwords', 'Mật khẩu mới của học sinh')}</h2>
        <p>{t(
          '請私下交給學生本人，提醒學生登入後修改。關閉後無法再查看，遺失時請個別重設。',
          'Give each student their password privately and ask them to change it after signing in. After closing, a lost password requires a reset.',
          'Gửi riêng cho từng học sinh và nhắc các em đổi mật khẩu sau khi đăng nhập. Khi đóng, bạn phải đặt lại nếu quên mật khẩu.',
        )}</p>
        <div className="sm-scroll">
          {issued.map(({ account, password }) => (
            <div key={account} className="sm-tools">
              <strong style={{ overflowWrap: 'anywhere' }}>{account}</strong>
              <button type="button" aria-pressed={visible === account}
                onClick={() => setVisible(visible === account ? undefined : account)}>
                {visible === account ? t('隱藏', 'Hide', 'Ẩn') : t('查看密碼', 'Show password', 'Xem mật khẩu')}
              </button>
              {visible === account && <code style={{ userSelect: 'all' }}>{password}</code>}
            </div>
          ))}
        </div>
        <button type="button" className="sm-primary" onClick={onClose}>
          {t('已交付，關閉清單', 'Done, close list', 'Đã giao, đóng danh sách')}
        </button>
      </dialog>
    </div>
  );
}
