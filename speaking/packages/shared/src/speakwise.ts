export type SpeakWiseAxis = 'A' | 'B' | 'C' | 'D';
export const SPEAKWISE_AXES = ['A', 'B', 'C', 'D'] as const;
export const SPEAKING_DA_LABELS = {
  complexity: 'Complexity（語言複雜度）',
  accuracy: 'Accuracy（語言準確度）',
  fluency: 'Fluency（流暢度）',
  task_completion: 'Task Completion（任務達成）',
  pragmatic_appropriateness: 'Pragmatic Appropriateness（語用適切性）',
} as const;
export type SpeakingDaKey = keyof typeof SPEAKING_DA_LABELS;
export type SpeakingDa = {
  overall_summary: string;
  dimensions: Array<{
    key: SpeakingDaKey;
    label: string;
    score: 1 | 2 | 3 | 4;
    max_score: 4;
    needs_support: boolean;
    quote: string;
    diagnosis: string;
    action_hint: string;
    self_check: string;
  }>;
};
export type SpeakWiseResult = {
  version: '3.0';
  kind: number;
  status: 'scored' | 'matched' | 'ready' | 'independent' | 'review' | 'retest';
  reason_zh?: string;
  scores?: Record<SpeakWiseAxis, number>;
  total?: number;
  evidence?: Partial<Record<SpeakWiseAxis, { quote: string; why_zh: string }>>;
  primary?: SpeakWiseAxis[];
  secondary?: SpeakWiseAxis[];
  focus?: SpeakWiseAxis | null;
  level?: number;
  action?: string;
  student?: { quote: string; hint_zh: string; hint_en: string; cue_en: string };
  dynamicAssessment?: SpeakingDa;
  selfCheck?: { check_zh: string; check_en: string };
  match_percent?: number;
  reference_words?: number;
  errors?: Array<{
    op: 'omit' | 'replace' | 'insert';
    position?: number;
    after?: number;
    expected?: string;
    heard?: string;
  }>;
  practice_only?: { zh: string; en: string; cue: string };
  reviewed?: boolean;
  baseline?: boolean;
  round?: number;
};

export function speakWiseFromDetails(details: unknown): SpeakWiseResult | null {
  const result = (details as { speakWise?: SpeakWiseResult } | null)?.speakWise;
  return result?.version === '3.0' ? result : null;
}
