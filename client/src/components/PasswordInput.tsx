import { useState, type InputHTMLAttributes } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { useStudentLocale } from '../i18n/StudentLocaleContext';

type PasswordInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>;

export default function PasswordInput({ className = 'form-input', ...props }: PasswordInputProps) {
  const [visible, setVisible] = useState(false);
  const { locale } = useStudentLocale();

  return (
    <div className="password-input">
      <input {...props} type={visible ? 'text' : 'password'} className={className} />
      <button
        type="button"
        className="password-input__toggle"
        aria-label={locale === 'en' ? (visible ? 'Hide password' : 'Show password') : (visible ? '隱藏密碼' : '顯示密碼')}
        aria-pressed={visible}
        onClick={() => setVisible((value) => !value)}
      >
        {visible ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
      </button>
    </div>
  );
}
