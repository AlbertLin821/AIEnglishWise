import type { WritingPlatformInfo } from './accountsSession';

const COPY = {
  'zh-TW': '這個平台目前只能查看過去的作答與成績，無法開始新的練習或測驗。',
  en: 'This platform is view only for you now. You can see past answers and scores, but you cannot start new practice or tests.',
  vi: 'Hiện bạn chỉ có thể xem bài làm và điểm trước đây trên nền tảng này, không thể bắt đầu bài luyện tập hoặc bài kiểm tra mới.',
} as const;

export function readOnlyMessage(locale: string): string {
  return COPY[locale === 'en' || locale === 'vi' ? locale : 'zh-TW'];
}

/** Writing is history only for this account: past work is readable, nothing new can start. */
export function isWritingReadOnly(info: WritingPlatformInfo | null): boolean {
  return !!info && !info.platforms.includes('writing') && info.historyPlatforms.includes('writing');
}

/** Persistent notice on Writing pages while Writing is read-only. */
export function ReadOnlyBanner({ readOnly, locale }: { readOnly: boolean; locale: string }) {
  if (!readOnly) return null;
  return <div className="alert alert-info mb-lg" role="status" data-read-only>{readOnlyMessage(locale)}</div>;
}

type MaybeAxiosError = { response?: { status?: number; data?: { code?: unknown; message?: unknown } } };

/** A write refused with 403 PLATFORM_READ_ONLY carries the read-only notice instead of the raw API message. */
export function readOnlyAwareError<T extends MaybeAxiosError>(err: T): T {
  const response = err?.response;
  if (response?.status === 403 && response.data?.code === 'PLATFORM_READ_ONLY') {
    response.data.message = readOnlyMessage('zh-TW');
  }
  return err;
}
