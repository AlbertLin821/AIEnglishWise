import { autoUpdate, computePosition, flip, offset, shift } from '@floating-ui/dom';
import { useEffect, useLayoutEffect, useId, useRef, useState, type FormEvent } from 'react';
import { CircleHelp, Settings } from 'lucide-react';
import api from '../../api';

import { Link } from 'react-router-dom';
export function ClassCredits({
  id,
  name,
  locale,
  embedded = false,
  readOnly = false,
}: {
  embedded?:boolean;
  readOnly?: boolean;
  id: number;
  name: string;
  locale: string;
}) {
  const path = `/teachers/classes/${id}/credits`;
  const [balance, setBalance] = useState<number | null>();
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [panel, setPanel] = useState<'help' | 'edit' | null>(null);
  const helpId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    if (panel === 'edit') {
      const modal = dialog.current!;
      modal.showModal();
      return () => modal.close();
    }
    if (panel !== 'help') return;
    const anchor = trigger.current!;
    const bubble = tip.current!;
    const stop = autoUpdate(anchor, bubble, async () => {
      const { x, y } = await computePosition(anchor, bubble, {
        placement: 'bottom-start',
        middleware: [offset(4), flip(), shift({ padding: 12 })],
      });
      Object.assign(bubble.style, { left: x + 'px', top: y + 'px', visibility: 'visible' });
    });
    function dismiss(e: Event) {
      if (!anchor.contains(e.target as Node) && !bubble.contains(e.target as Node)) setPanel(null);
    }
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    return () => {
      stop();
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
    };
  }, [panel]);
  const submitting = useRef(false);
  const copy = (zh: string, en: string, vi: string) => (locale === 'en' ? en : locale === 'vi' ? vi : zh);
  useEffect(() => {
    let active = true;
    api
      .get<{ remaining: number | null }>(path)
      .then((result) => result.data)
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
          'Writing',
          name,
          balance === null
            ? copy('首次加值後改用班級額度', 'Switch to class balance', 'Chuyển sang số dư lớp')
            : null,
          (balance ?? 0) + ' + ' + count + ' → ' + ((balance ?? 0) + count) + ' credits',
          'NT$' + count * 10,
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
      const data = await api
        .post<{ remaining: number }>(path, { amount: count, requestId })
        .then((result) => result.data);
      setBalance(data.remaining);
      sessionStorage.removeItem(key);
      setAmount('');
      setPanel(null);
    } catch {
      setFailed(true);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  const title = copy('班級活動額度', 'Class activity credits', 'Lượt hoạt động của lớp');
  const errorMessage = copy(
    '無法確認班級餘額，請重新整理後重試。',
    'Could not confirm the balance. Refresh and try again.',
    'Không xác nhận được số dư. Hãy tải lại và thử lại.',
  );
  const adjust = copy('調整班級額度', 'Adjust class credits', 'Điều chỉnh số dư lớp');
  const editor = (
          <form className="class-credits__edit" onSubmit={grant}>
            {!embedded && <h2>{adjust}</h2>}
            <p>
              {name} · {copy('班級餘額', 'Class balance', 'Số dư lớp')} {balance===undefined?'…':balance===null?copy('沿用教師額度','Using teacher credits','Dùng lượt của giáo viên'):balance.toLocaleString()}
            </p>
            <label>
              {copy('增加活動份數（至少 1 份，請填整數）', 'Credits to add (whole numbers, minimum 1)', 'Số lượt cần nạp (số nguyên, ít nhất 1)')}
              <input
                autoFocus={!embedded}
                className="form-input"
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
                NT${(Number(amount) * 10).toLocaleString()}
                {balance !== undefined && !failed && (
                  <>
                    {' '}
                    · {copy('加值後', 'After top-up', 'Sau khi nạp')} {(balance ?? 0) + Number(amount)} {copy('份', 'credits', 'lượt')}
                  </>
                )}
              </p>
            )}
            {failed && <p role="alert">{errorMessage}</p>}
            <div className="modal-actions">
              <button className="btn btn-primary" type="submit" disabled={busy || balance === undefined || !amount}>
                {copy('確認加值', 'Confirm top-up', 'Xác nhận nạp')}
              </button>
              {!embedded && <button
                className="btn btn-secondary"
                type="button"
                disabled={busy}
                onClick={() => {
                  setAmount('');
                  setPanel(null);
                }}
              >
                {copy('取消', 'Cancel', 'Hủy')}
              </button>}
            </div>
          </form>
  );
  if (embedded && !readOnly) return editor;
  if (readOnly)
    return (
      <div className="staff-actions">
        <span>
          Writing ·{' '}
          {balance === null
            ? copy('沿用教師額度', 'Using teacher credits', 'Dùng lượt của giáo viên')
            : balance === undefined
              ? failed
                ? '—'
                : '…'
              : balance + ' credits'}
        </span>
        <Link to={'/teacher/classes?classId=' + id}>{copy('管理額度', 'Manage credits', 'Quản lý tín dụng')}</Link>
      </div>
    );
  return (
    <section
      className="card class-credits mb-md"
      aria-label={title}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && panel === 'help') setPanel(null);
      }}
    >
      <div className="class-credits__bar">
        <div className="class-credits__name">
          <h3>{name}</h3>
          <button
            ref={trigger}
            aria-describedby={panel === 'help' ? helpId : undefined}
            type="button"
            aria-label={title}
            aria-expanded={panel === 'help'}
            disabled={busy}
            onClick={() => setPanel(panel === 'help' ? null : 'help')}
          >
            <CircleHelp size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="class-credits__total">
          <span>{copy('班級餘額', 'Class balance', 'Số dư lớp')}</span>
          <button
            type="button"
            title={adjust}
            aria-label={adjust}
            aria-haspopup="dialog"
            disabled={busy || balance === undefined}
            onClick={() => {
              setAmount('');
              setPanel('edit');
            }}
          >
            <strong aria-live="polite">
              {balance === undefined ? (failed ? '—' : '…') : (balance ?? 0).toLocaleString()}
            </strong>
            <Settings size={17} aria-hidden="true" />
            {adjust}
          </button>
          {balance === null && (
            <small>{copy('沿用教師額度', 'Using teacher credits', 'Dùng lượt của giáo viên')}</small>
          )}
        </div>
      </div>
      {panel === 'help' && (
        <div ref={tip} id={helpId} role="tooltip" className="class-credits__help">
          <p>
            {copy(
              '每位學生每份卷 10 元。首次成功取得建議或批改扣 1 credit，整卷最多 3 次建議及 1 次批改。',
              'NT$10 per student per paper. The first successful advice or assessment uses one credit for up to three suggestions and one assessment.',
              'NT$10 cho mỗi học sinh mỗi bài. Trừ một lượt khi nhận gợi ý hoặc điểm lần đầu, gồm tối đa ba gợi ý và một lần chấm.',
            )}
          </p>
          {balance === null && (
            <p>
              {copy(
                '尚未設定班級額度，目前沿用教師額度。首次加值後，本班使用自己的餘額。',
                'Currently using teacher credits. The first top-up activates a separate class balance.',
                'Đang dùng lượt của giáo viên. Lần nạp đầu sẽ kích hoạt số dư riêng của lớp.',
              )}
            </p>
          )}
        </div>
      )}
      {panel === 'edit' && (
        <dialog
          ref={dialog}
          className="class-credits__dialog"
          aria-label={adjust}
          onCancel={(e) => {
            e.preventDefault();
            if (!busy) setPanel(null);
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setPanel(null);
          }}
        >
          {editor}
        </dialog>
      )}
      {failed && panel !== 'edit' && <p role="alert">{errorMessage}</p>}
    </section>
  );
}
