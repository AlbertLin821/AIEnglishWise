import React from 'react';
import { useTeacherLocale } from '../i18n/TeacherLocaleContext';
import type { TeacherLocale } from '../i18n/teacherMessages';

const TeacherLanguageSwitch: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { locale, setLocale } = useTeacherLocale();

  return (
    <select className={`teacher-language-select${compact ? ' teacher-language-select--compact' : ''}`}
      aria-label={locale === 'en' ? 'Interface language' : '介面語言'} value={locale}
      onChange={event => setLocale(event.target.value as TeacherLocale)}>
      <option value="zh-TW">Chinese</option>
      <option value="en">English</option>
    </select>
  );
};

export default TeacherLanguageSwitch;
