import { LOCALES, TASK_LABELS, speakingTaskTitle, type Locale, type TaskType } from '@speakingwise/shared';

export function taskLabels(task: { title: string; taskType: TaskType }, locale: Locale) {
  const title = speakingTaskTitle(task.title, locale);
  const folded = title.toLocaleLowerCase();
  const labels = new Set([TASK_LABELS[locale][task.taskType], TASK_LABELS.en[task.taskType]]);
  const [primary, secondary] = [...labels].filter((label) => !folded.includes(label.toLocaleLowerCase()));
  return {
    title,
    typeLabel: secondary ? `${primary} (${secondary})` : primary,
    searchText: [title, ...LOCALES.map((lng) => TASK_LABELS[lng][task.taskType])].join(' '),
  };
}
