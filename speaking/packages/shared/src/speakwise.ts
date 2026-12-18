export type SpeakWiseAxis = 'A' | 'B' | 'C' | 'D';
export const SPEAKWISE_AXES = ['A', 'B', 'C', 'D'] as const;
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
