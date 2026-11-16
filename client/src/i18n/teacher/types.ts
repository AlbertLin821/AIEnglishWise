/**
 * Shared types for teacher-side message namespaces.
 *
 * Each namespace file under `client/src/i18n/teacher/` exports an object shaped
 * `{ 'zh-TW': {...}, en: {...} }`. They are merged into a single tree by
 * `teacherMessages.ts` so `t('classes.title')` resolves the same way everywhere.
 */
export type TeacherMessageTree = {
  [key: string]: string | TeacherMessageTree;
};

export type TeacherNamespace = {
  'zh-TW': TeacherMessageTree;
  en: TeacherMessageTree;
};
