import type { TaskType } from './task-types.js';

export type TaskTiming = {
  /** 準備倒數秒數。 */
  prepareSec?: number;
  /** 作答倒數秒數。題目不設單題倒數時省略。 */
  answerSec?: number;
  /** 資料閱讀時間秒數（依據資料回答題型）。 */
  materialReadSec?: number;
  /** 題目播放後的緩衝秒數。 */
  bufferSec?: number;
  /** 題目音訊可播放次數。未標示時代表不限次數。 */
  questionPlayCount?: number;
  /** 該部分（part）的總長秒數，雅思題型用。 */
  partTotalSec?: number;
};

/**
 * 各題型的預設時間規格，來源為 source/ 介面稿與 docx 題型說明。
 *
 * 單題題目若有自己的時間（例如 TOEIC 回答問題的 Q5、Q6 為 15 秒，Q7 為 30 秒），
 * 以資料庫 Task.timing 為準，這裡的值只是後台建題時的預設。
 */
export const DEFAULT_TIMING: Record<TaskType, TaskTiming> = {
  // 準備 45s / 作答 45s
  READ_ALOUD: { prepareSec: 45, answerSec: 45 },
  // 準備 45s / 作答 30s
  DESCRIBE_PICTURE: { prepareSec: 45, answerSec: 30 },
  // Q5、Q6 各 15s，Q7 30s
  RESPOND_QUESTIONS: { answerSec: 15 },
  // 資料閱讀 45s + 題後緩衝 3s；Q8、Q9 各 15s，Q10 30s
  RESPOND_USING_INFORMATION: { materialReadSec: 45, bufferSec: 3, answerSec: 15 },
  // 準備 45s / 作答 60s
  EXPRESS_OPINION: { prepareSec: 45, answerSec: 60 },
  // 逐句作答，每句 8 到 12 秒，依題目設定
  LISTEN_AND_REPEAT: { answerSec: 12 },
  // 單題 45s
  TAKE_INTERVIEW: { answerSec: 45 },
  IELTS_PART_1: { answerSec: 30 },
  IELTS_PART_2: { prepareSec: 60, answerSec: 180 },
  IELTS_PART_3: { answerSec: 180 },
};

export function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}
