/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { rememberStaffLocale } from '../../../speaking/packages/ui/src/staff-navigation';
import {
  TEACHER_LOCALE_STORAGE_KEY,
  type TeacherLocale,
  getTeacherString,
} from './teacherMessages';
import { GLOBAL_LOCALE_EVENT, readGlobalLocale, syncGlobalLocale } from './localeSync';

type TeacherLocaleContextValue = {
  locale: TeacherLocale;
  interfaceLocale: TeacherLocale | 'vi';
  setLocale: (locale: TeacherLocale | 'vi') => void;
  t: (path: string, vars?: Record<string, string | number>) => string;
};

const TeacherLocaleContext = createContext<TeacherLocaleContextValue | null>(null);

function readStoredLocale(): TeacherLocale {
  const globalLocale = readGlobalLocale();
  if (globalLocale) {
    return globalLocale;
  }
  try {
    const value = localStorage.getItem(TEACHER_LOCALE_STORAGE_KEY);
    if (value === 'zh-TW' || value === 'en') {
      return value;
    }
  } catch {
    /* ignore */
  }
  return 'zh-TW';
}

export function TeacherLocaleProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<TeacherLocale>(readStoredLocale);

  const [vietnamese, setVietnamese] = useState(() => {
    try { return localStorage.getItem(TEACHER_LOCALE_STORAGE_KEY) === 'vi'; } catch { return false; }
  });
  const setLocale = useCallback((nextLocale: TeacherLocale | 'vi') => {
    rememberStaffLocale(nextLocale);
    setVietnamese(nextLocale === 'vi');
    if (nextLocale === 'vi') return;
    setLocaleState(nextLocale);
    syncGlobalLocale(nextLocale, [TEACHER_LOCALE_STORAGE_KEY, 'writewise-student-locale']);
  }, []);

  useEffect(() => {
    const syncLocale = (nextLocale: TeacherLocale) => {
      setLocaleState((prev) => (prev === nextLocale ? prev : nextLocale));
    };

    const onStorage = (event: StorageEvent) => {
      if (
        event.key === TEACHER_LOCALE_STORAGE_KEY ||
        event.key === 'writewise-student-locale' ||
        event.key === 'writewise-global-locale'
      ) {
        if (event.key === TEACHER_LOCALE_STORAGE_KEY) setVietnamese(event.newValue === 'vi');
        const nextLocale = readStoredLocale();
        syncLocale(nextLocale);
      }
    };

    const onGlobalLocale = (event: Event) => {
      const nextLocale = (event as CustomEvent<TeacherLocale>).detail;
      if (nextLocale === 'zh-TW' || nextLocale === 'en') {
        syncLocale(nextLocale);
      }
    };

    window.addEventListener('storage', onStorage);
    window.addEventListener(GLOBAL_LOCALE_EVENT, onGlobalLocale as EventListener);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(GLOBAL_LOCALE_EVENT, onGlobalLocale as EventListener);
    };
  }, []);

  const t = useCallback(
    (path: string, vars?: Record<string, string | number>) =>
      getTeacherString(vietnamese ? 'vi' : locale, path, vars),
    [locale, vietnamese],
  );

  const value = useMemo<TeacherLocaleContextValue>(
    () => ({ locale: vietnamese ? 'en' : locale, interfaceLocale: vietnamese ? 'vi' : locale, setLocale, t }),
    [locale, setLocale, t, vietnamese],
  );

  return (
    <TeacherLocaleContext.Provider value={value}>
      {children}
    </TeacherLocaleContext.Provider>
  );
}

export function useTeacherLocale(): TeacherLocaleContextValue {
  const context = useContext(TeacherLocaleContext);
  if (!context) {
    throw new Error('useTeacherLocale must be used within TeacherLocaleProvider');
  }
  return context;
}
