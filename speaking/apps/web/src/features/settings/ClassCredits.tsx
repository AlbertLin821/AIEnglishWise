import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '@speakingwise/ui';
import { api } from '../../lib/api';

import { Link } from 'react-router-dom';
export function ClassCredits({
  id,
  name,
  locale,
  readOnly = false,
}: {
  readOnly?: boolean;
  id: string;
  name: string;
  locale: string;
}) {
  const path = `/account-security/credits/classes/${id}`;
  const [balance, setBalance] = useState<number | null>();
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const submitting = useRef(false);
  const copy = (zh: string, en: string, vi: string) => (locale === 'en' ? en : locale === 'vi' ? vi : zh);
  useEffect(() => {
    let active = true;
    api
      .get<{ remaining: number | null }>(path)
      .then((data) => {
        if (active) setBalance(data.remaining);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [path]);
  async function grant(event: FormEvent) {
    event.preventDefault();
    const count = Number(amount);
    if (balance === undefined || submitting.current || !Number.isSafeInteger(count) || count < 1) return;
    if (
      readOnly ||
      !window.confirm(
        [
          'Speaking',
          name,
          balance === null
            ? copy('首次加值後改用班級額度', 'Switch to class balance', 'Chuyển sang số dư lớp')
            : null,
          (balance ?? 0) + ' + ' + count + ' → ' + ((balance ?? 0) + count) + ' credits',
          'NT$' + count * 15,
        ]
          .filter(Boolean)
          .join('\n'),
      )
    )
      return;
    submitting.current = true;
    setBusy(true);
    setFailed(false);
    const key = `class-credit-grant:${path}:${count}`;
    try {
      const requestId = sessionStorage.getItem(key) ?? crypto.randomUUID();
      sessionStorage.setItem(key, requestId);
      const data = await api.post<{ remaining: number }>(path + '/grants', { amount: count, requestId });
      setBalance(data.remaining);
      sessionStorage.removeItem(key);
      setAmount('');
    } catch {
      setFailed(true);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  const title = copy('班級活動額度', 'Class activity credits', 'Lượt hoạt động của lớp');
  if (readOnly)
    return (
      <div className="staff-actions">
        <span>
          Speaking ·{' '}
          {balance === null
            ? copy('沿用教師額度', 'Using teacher credits', 'Dùng lượt của giáo viên')
            : balance === undefined
              ? failed
                ? copy('無法讀取', 'Unavailable', 'Không thể tải')
                : '…'
              : balance + ' credits'}
        </span>
        <Link to={'?section=classes&class=' + id}>{copy('管理額度', 'Manage credits', 'Quản lý tín dụng')}</Link>
      </div>
    );
  return (
    <form className="flex flex-col gap-3 rounded-md border border-line p-4" aria-label={title} onSubmit={grant}>
      <h3>
        {name} · {title}
      </h3>
      <p>
        {copy(
          '每位學生每份卷 15 元。首次成功取得建議或批改扣 1 credit，整卷最多 3 次建議及 1 次批改。',
          'NT$15 per student per paper. The first successful advice or assessment uses one credit for up to three suggestions and one assessment.',
          'NT$15 cho mỗi học sinh mỗi bài. Trừ một lượt khi nhận gợi ý hoặc điểm lần đầu, gồm tối đa ba gợi ý và một lần chấm.',
        )}
      </p>
      <p aria-live="polite">
        {balance === null
          ? copy(
              '尚未設定班級額度，目前沿用教師額度。首次加值後，本班使用自己的餘額。',
              'Currently using teacher credits. The first top-up activates a separate class balance.',
              'Đang dùng lượt của giáo viên. Lần nạp đầu sẽ kích hoạt số dư riêng của lớp.',
            )
          : balance !== undefined
            ? copy('班級餘額', 'Class balance', 'Số dư lớp') + ' · ' + balance
            : '…'}
      </p>
      <label className="flex min-w-0 flex-col gap-2">
        {copy('增加活動份數', 'Credits to add', 'Số lượt cần nạp')}
        <input
          className="min-h-11 rounded-md border border-line px-3"
          type="number"
          min={1}
          max={2147483647}
          step={1}
          required
          value={amount}
          disabled={busy}
          onChange={(e) => setAmount(e.target.value)}
        />
      </label>
      {Number(amount) > 0 && (
        <p aria-live="polite">
          NT${(Number(amount) * 15).toLocaleString()}
          {balance !== undefined && !failed && (
            <>
              {' '}
              · {copy('加值後', 'After top-up', 'Sau khi nạp')} {(balance ?? 0) + Number(amount)} credits
            </>
          )}
        </p>
      )}
      <Button type="submit" disabled={busy || balance === undefined || !amount}>
        {copy('確認加值', 'Confirm top-up', 'Xác nhận nạp')}
      </Button>
      {failed && (
        <p role="alert">
          {copy(
            '無法確認班級餘額，請重新整理後重試。',
            'Could not confirm the balance. Refresh and try again.',
            'Không xác nhận được số dư. Hãy tải lại và thử lại.',
          )}
        </p>
      )}
    </form>
  );
}
