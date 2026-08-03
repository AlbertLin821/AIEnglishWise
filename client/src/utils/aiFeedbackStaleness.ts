export function isAiFeedbackOutdated(
  feedback: string | null | undefined,
  sourceAnswer: string | null | undefined,
  currentAnswer: string,
): boolean {
  return Boolean(feedback && sourceAnswer != null && sourceAnswer !== currentAnswer);
}
