export const TASK_STRATEGY_VERSION = 'outwise-ten-types-v1';
export const TASK_STRATEGIES: Record<string, string> = {
  READ_ALOUD: 'Compare with the supplied passage. Complexity and cohesion reflect faithful delivery of that passage, not original ideas. Accuracy addresses actual omitted, repeated or substituted words. Text alone cannot establish pronunciation or stress.',
  DESCRIBE_PICTURE: 'Use the image Ground Truth as context. Check relevant visible entities, relations and a coherent overview. Do not require details absent from the image or invent visual facts. Distinguish language accuracy from unsupported picture claims.',
  RESPOND_QUESTIONS: 'Judge the current subquestion independently. A short direct answer can be appropriate. Look for relevant detail, correct tense, intelligible sentence structure and local cohesion; do not demand an essay.',
  RESPOND_USING_INFORMATION: 'Verify requested facts against the supplied table, chart and Fact Sheet. Reward selecting and connecting relevant information. Flag actual numerical or factual discrepancies with the source, never invented requirements.',
  EXPRESS_OPINION: 'Look for an identifiable position, relevant reasons or examples and logical connections. Rate communicative effectiveness and language range without rewarding agreement with a preferred opinion.',
  LISTEN_AND_REPEAT: 'Compare the student transcript with the protected reference sentence. Focus on actual omissions, substitutions and word order. Preserve the reference in revision examples; do not propose new ideas. Text does not prove pronunciation, stress or intonation.',
  TAKE_INTERVIEW: 'Assess appropriateness to the interview situation and the current question, direct response, useful elaboration, register and connected language. Do not require a fixed number of interview questions.',
  IELTS_PART_1: 'Assess a concise personal or familiar-topic response, relevant elaboration, suitable tense and natural connections. Do not infer an official IELTS band or require an extended monologue.',
  IELTS_PART_2: 'Assess the cue-card topic and relevant checkpoints, connected development over the extended response, grammatical and lexical range and cohesion. Do not demand irrelevant checklist details.',
  IELTS_PART_3: 'Assess only STUDENT turns in the dynamic discussion, using actual examiner questions as context. Look for responding to follow-ups, explanation, comparison or qualification and connected reasoning. Examiner speech is never student evidence.',
};
