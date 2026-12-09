import { ApiError } from './api';

export function speakingCreditMessage(error: unknown) {
  let code = error;
  if (error instanceof ApiError && error.status === 403 && error.details && typeof error.details === 'object' && 'code' in error.details) {
    code = error.details.code;
  }
  if (code === 'SPEAKING_CREDITS_EXHAUSTED') return 'credit.scoreExhausted';
  if (code === 'SPEAKING_CREDIT_OWNER_REQUIRED') return 'credit.scoreOwnerRequired';
  return null;
}
