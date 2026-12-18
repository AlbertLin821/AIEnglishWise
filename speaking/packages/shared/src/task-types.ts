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

// Legacy IELTS parts remain readable for previously published exams.
export const AUTHORING_TASK_TYPES = TASK_TYPES.filter(
  (type) => type !== 'IELTS_PART_1' && type !== 'IELTS_PART_3',
);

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

/** 英文題型名稱。多語介面透過 TASK_LABELS 取得對應語言的名稱。 */
export const TASK_TYPE_LABEL: Record<TaskType, string> = {
  READ_ALOUD: 'Read a Text Aloud',
  DESCRIBE_PICTURE: 'Picture Description',
  RESPOND_QUESTIONS: 'Respond to Questions',
  RESPOND_USING_INFORMATION: 'Respond to Questions Using Information Provided',
  EXPRESS_OPINION: 'Express an Opinion (60 seconds)',
  LISTEN_AND_REPEAT: 'Listen and Repeat',
  TAKE_INTERVIEW: 'Contextual Interviews',
  IELTS_PART_1: 'Short responses',
  IELTS_PART_2: 'Extended Response (3 minutes)',
  IELTS_PART_3: 'Two-Way Discussion (3 minutes)',
};

/** 繁體中文題型名稱。 */
export const TASK_TYPE_LABEL_ZH: Record<TaskType, string> = {
  READ_ALOUD: '朗讀短文',
  DESCRIBE_PICTURE: '圖片描述',
  RESPOND_QUESTIONS: '回答問題',
  RESPOND_USING_INFORMATION: '依據提供資訊回答問題',
  EXPRESS_OPINION: '短篇陳述意見（60 秒）',
  LISTEN_AND_REPEAT: '聽力覆誦',
  TAKE_INTERVIEW: '情境訪談題',
  IELTS_PART_1: '簡短回答',
  IELTS_PART_2: '深度陳述（3 分鐘）',
  IELTS_PART_3: '雙向深度討論（3 分鐘）',
};

export const TASK_TYPE_LABEL_VI: Record<TaskType, string> = {
  READ_ALOUD: 'Đọc thành tiếng',
  DESCRIBE_PICTURE: 'Mô tả tranh',
  RESPOND_QUESTIONS: 'Trả lời câu hỏi',
  RESPOND_USING_INFORMATION: 'Trả lời dựa trên thông tin',
  EXPRESS_OPINION: 'Trình bày ý kiến (60 giây)',
  LISTEN_AND_REPEAT: 'Nghe và lặp lại',
  TAKE_INTERVIEW: 'Phỏng vấn theo tình huống',
  IELTS_PART_1: 'Trả lời ngắn',
  IELTS_PART_2: 'Trình bày chuyên sâu (3 phút)',
  IELTS_PART_3: 'Thảo luận hai chiều (3 phút)',
};

export const TASK_LABELS = { 'zh-TW': TASK_TYPE_LABEL_ZH, en: TASK_TYPE_LABEL, vi: TASK_TYPE_LABEL_VI };
