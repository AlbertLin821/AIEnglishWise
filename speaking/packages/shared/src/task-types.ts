export const EXAM_TYPES = ['TOEIC', 'TOEFL', 'IELTS'] as const;

export type ExamType = (typeof EXAM_TYPES)[number];

export const TASK_TYPES = [
  'READ_ALOUD',
  'DESCRIBE_PICTURE',
  'RESPOND_QUESTIONS',
  'RESPOND_USING_INFORMATION',
  'EXPRESS_OPINION',
  'LISTEN_AND_REPEAT',
  'TAKE_INTERVIEW',
  'IELTS_PART_1',
  'IELTS_PART_2',
  'IELTS_PART_3',
] as const;

export type TaskType = (typeof TASK_TYPES)[number];

export const TASK_TYPE_EXAM: Record<TaskType, ExamType> = {
  READ_ALOUD: 'TOEIC',
  DESCRIBE_PICTURE: 'TOEIC',
  RESPOND_QUESTIONS: 'TOEIC',
  RESPOND_USING_INFORMATION: 'TOEIC',
  EXPRESS_OPINION: 'TOEIC',
  LISTEN_AND_REPEAT: 'TOEFL',
  TAKE_INTERVIEW: 'TOEFL',
  IELTS_PART_1: 'IELTS',
  IELTS_PART_2: 'IELTS',
  IELTS_PART_3: 'IELTS',
};

/** 題型名稱在介面上顯示為英文，這是考試本身的用語，不隨 UI 語言改變。 */
export const TASK_TYPE_LABEL: Record<TaskType, string> = {
  READ_ALOUD: 'Read a Text Aloud',
  DESCRIBE_PICTURE: 'Describe a Picture',
  RESPOND_QUESTIONS: 'Respond to Questions',
  RESPOND_USING_INFORMATION: 'Respond Using Information',
  EXPRESS_OPINION: 'Express an Opinion',
  LISTEN_AND_REPEAT: 'Listen and Repeat',
  TAKE_INTERVIEW: 'Take an Interview',
  IELTS_PART_1: 'Short responses',
  IELTS_PART_2: 'Extended responses',
  IELTS_PART_3: 'Extended talk',
};

/** 中文題型名稱，題庫後台與後端 log 用。 */
export const TASK_TYPE_LABEL_ZH: Record<TaskType, string> = {
  READ_ALOUD: '朗讀',
  DESCRIBE_PICTURE: '照片描述',
  RESPOND_QUESTIONS: '回答問題',
  RESPOND_USING_INFORMATION: '依據資料回答',
  EXPRESS_OPINION: '表達意見',
  LISTEN_AND_REPEAT: '聽後複誦',
  TAKE_INTERVIEW: '訪談回答',
  IELTS_PART_1: '簡短回答',
  IELTS_PART_2: '延伸回答',
  IELTS_PART_3: '動態討論',
};
