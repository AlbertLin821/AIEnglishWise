import { planEfl, type Scores, type Axis, type Turn } from '../toolkit.js';
import type { SpeakingDa, SpeakingDaKey } from '@speakingwise/shared';

// Before a recording exists there is no evidence of an error. The teacher's
// bilingual bank is adapted by task type so no example-specific facts leak.
type Prompt = [zh: string, en: string, cue: string];
type Entry = [question: Prompt, keyword: Prompt, frame: Prompt, check: [string, string]];
const common: Record<Exclude<Axis, 'A'>, Entry> = {
  B: [
    ['哪兩個想法能連起來說？', 'Which two ideas can you link?', ''],
    ['試著補上理由或結果。', 'Try adding a reason or result.', 'because / so'],
    ['先說一個重點，再接上原因。', 'State one point. Then give your reason.', '___ because ___.'],
    ['你用哪個詞把兩個想法連起來？', 'Which word linked your ideas?'],
  ],
  C: [
    ['你的動詞與時間一致嗎？', 'Does the verb match the time?', ''],
    ['先想時間詞，再檢查動詞。', 'Think of the time. Check the verb.', 'past / present'],
    [
      '想想動作發生的時間，再選正確的動詞形式。',
      'Choose the time. Then choose the verb form.',
      'Yesterday I ___ / Usually I ___.',
    ],
    ['哪個動詞表達了你想說的時間？', 'Which verb showed when it happened?'],
  ],
  D: [
    ['這樣說符合你和聽者的關係嗎？', 'Does your tone fit your listener?', ''],
    ['想想聽者是同學、主管或訪客。', 'Consider who is listening.', 'friend / supervisor / visitor'],
    [
      '先想你要告知還是請求，再選一種開場。',
      'Decide whether to inform or ask. Choose your opening.',
      'Just to let you know, ___ / Could I ___?',
    ],
    ['你的開場如何配合對方的身分？', 'How did your opening fit your listener?'],
  ],
};
const content: Record<number, Entry> = {
  2: [
    ['畫面中最明顯的動作是什麼？', 'What action stands out in the picture?', ''],
    ['選一個看得見的位置。', 'Choose one visible location.', 'next to / behind'],
    ['先說主體，再指出它的位置。', 'Name the subject. Then say where it is.', 'I can see ___ next to ___.'],
    ['你提到的哪些細節在圖中看得到？', 'Which details can you see in the picture?'],
  ],
  3: [
    ['什麼理由能支持你的回答？', 'What reason supports your answer?', ''],
    ['想一個和問題有關的理由。', 'Think of one relevant reason.', 'one reason'],
    ['先回答問題，再補充一個理由。', 'Answer directly. Then give one reason.', '___ because ___.'],
    ['你的理由如何支持回答？', 'How did your reason support your answer?'],
  ],
  4: [
    ['對方問的是哪一項資料？', 'Which item did the listener ask about?', ''],
    ['先找出符合問題的那一列。', 'Find the row that matches the question.', 'matching row'],
    [
      '先找到正確項目，再核對同一列的細節。',
      'Find the item. Check the details in its row.',
      'For ___, the information is ___.',
    ],
    ['你核對了哪一筆資料？', 'Which entry did you check?'],
  ],
  5: [
    ['哪次親身經驗能支持你的看法？', 'Which experience supports your view?', ''],
    ['想一個具體的經驗。', 'Think of a specific experience.', 'For example'],
    [
      '先說明立場和理由，再給一個例子。',
      'State your view and reason. Then give one example.',
      'I think ___ because ___. For example, ___.',
    ],
    ['例子如何支持你的看法？', 'How did the example support your view?'],
  ],
  7: [
    ['你自己做了什麼？', 'What did you do yourself?', ''],
    ['選一個你親自採取的行動。', 'Choose one action you took.', 'my role'],
    [
      '先描述問題，再說明你的行動和結果。',
      'Describe the problem. Add your action and the result.',
      'We faced ___. I ___. As a result, ___.',
    ],
    ['你如何讓聽者了解你的角色？', 'How did you make your role clear?'],
  ],
  8: [
    ['誰可能不同意你的看法？', 'Who might disagree with you?', ''],
    ['想想一個不同的觀點。', 'Consider one different view.', 'another view'],
    [
      '先說立場，再提出反方意見及回應。',
      'State your view. Address one objection.',
      'I believe ___. Some argue ___. I suggest ___.',
    ],
    ['你的回應有處理反方的哪個疑問？', 'Which objection did you address?'],
  ],
};
export type Preview = {
  focus: Axis;
  level: number;
  student: NonNullable<Turn['student']>;
  afterRetry: NonNullable<Turn['after_retry']>;
};

export function nextQuestionGuide(kind: number, report: SpeakingDa): SpeakingDa {
  const checks: Record<SpeakingDaKey, string> = {
    complexity: '這一題有用連接詞說清楚兩個想法之間的關係嗎？',
    accuracy: '這一題的動詞時態、冠詞和介系詞都符合你想表達的意思嗎？',
    fluency: '回聽這一題時，每個重點都能連貫地說完嗎？',
    task_completion: content[kind]?.[3][0] ?? '這一題要求的重點都有說到嗎？',
    pragmatic_appropriateness: '這一題的語氣適合你的聽者和溝通目的嗎？',
  };
  const instruction = content[kind]?.[2][0];
  return {
    overall_summary: report.overall_summary + (instruction ? '這一題' + instruction : ''),
    dimensions: report.dimensions.map(row => ({ ...row, self_check: checks[row.key] })),
  };
}

export function speakingPreview(kind: number, baseline: Scores): Preview | null {
  if (!content[kind]) return null;
  const { focus, level } = planEfl(baseline, baseline);
  if (!focus) return null;
  const entry = focus === 'A' ? content[kind]! : common[focus];
  const [hint_zh, hint_en, cue_en] = entry[level === 1 ? 0 : level === 2 ? 1 : 2];
  const [check_zh, check_en] = entry[3];
  return { focus, level, student: { quote: '', hint_zh, hint_en, cue_en }, afterRetry: { check_zh, check_en } };
}
