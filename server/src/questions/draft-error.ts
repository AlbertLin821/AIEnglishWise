import { ServiceUnavailableException } from '@nestjs/common';

const messages = {
  DRAFT_QUOTA_EXCEEDED: 'AI 服務額度不足，請聯絡管理員確認可用額度。',
  DRAFT_OUTPUT_TRUNCATED: 'AI 已達單次輸出上限，題目不完整。請重新生成。',
  DRAFT_LEVEL_MISMATCH: '題目未通過所選程度的檢查，請重新生成或調整素材。',
  DRAFT_IMAGE_UNAVAILABLE:
    'AI 無法辨識圖片內容，請換一張清晰的圖片或改用文字。',
  DRAFT_BUSY: '出題服務忙碌中，請稍後再試。',
  DRAFT_TIMEOUT: 'AI 服務回應逾時，請稍後再試。',
  DRAFT_UNAVAILABLE: '這次未能生成完整題目，請稍後再試。',
  DRAFT_NOT_CONFIGURED: '請聯絡管理員確認 AI 出題服務設定。',
};

export class DraftError extends ServiceUnavailableException {
  constructor(readonly code: keyof typeof messages) {
    super({ code, message: messages[code] });
  }
}

// Provider diagnostics can contain credentials or teacher material. Only expose known categories.
export function providerError(
  status: number,
  body: unknown,
  hasImages: boolean,
) {
  const data = body as { error?: unknown; message?: unknown; code?: unknown };
  const error = data?.error ?? data;
  const fields = error as { type?: unknown; code?: unknown; message?: unknown };
  const detail = [
    error,
    fields?.type,
    fields?.code,
    fields?.message,
    data?.message,
    data?.code,
  ]
    .filter((v) => typeof v === 'string')
    .join(' ')
    .replace(/[_-]/g, ' ');
  if (
    status === 402 ||
    /insufficient (?:quota|balance|credits?|funds?|budget)|(?:quota|budget|credits?|balance) (?:is )?(?:exceeded|exhausted|depleted|insufficient|too low)|exceeded (?:your )?(?:current )?quota|billing hard limit|out of credits|(?:額度|餘額|點數|配額)(?:已)?(?:不足|用完|用盡|耗盡|超出)|超過(?:可用)?額度/i.test(
      detail,
    )
  )
    return new DraftError('DRAFT_QUOTA_EXCEEDED');
  if (status === 429 || /rate limit|too many requests/i.test(detail))
    return new DraftError('DRAFT_BUSY');
  if (status === 401 || status === 403)
    return new DraftError('DRAFT_NOT_CONFIGURED');
  if (status === 408 || status === 504) return new DraftError('DRAFT_TIMEOUT');
  if (
    hasImages &&
    (status === 415 ||
      /(?:invalid|unsupported|decode|process|read|corrupt|unreadable) (?:the |input )?image|image (?:format|decoding|parse|is invalid|not supported)|does not support images|無法辨識圖片/i.test(
        detail,
      ))
  )
    return new DraftError('DRAFT_IMAGE_UNAVAILABLE');
  return new DraftError('DRAFT_UNAVAILABLE');
}
