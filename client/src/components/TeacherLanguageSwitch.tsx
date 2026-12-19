import React from 'react';
import { useTeacherLocale } from '../i18n/TeacherLocaleContext';
import type { TeacherLocale } from '../i18n/teacherMessages';

const TeacherLanguageSwitch: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { interfaceLocale:locale, setLocale } = useTeacherLocale();

  return (
    <select className={`teacher-language-select${compact ? ' teacher-language-select--compact' : ''}`}
      aria-label={locale === 'vi' ? 'Ngôn ngữ giao diện' : locale === 'en' ? 'Interface language' : '介面語言'} value={locale}
      onChange={event => setLocale(event.target.value as TeacherLocale | 'vi')}>
      <option value="zh-TW">繁體中文</option>
      <option value="en">English</option>
      <option value="vi">Tiếng Việt</option>
    </select>
  );
};

export default TeacherLanguageSwitch;
