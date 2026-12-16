import { useTranslation } from 'react-i18next';

import { cn } from '@speakingwise/ui';

import { OptionChip } from './useQuestionAudio.js';
import { TaskImage } from './TaskImage';

export interface TaskQuestion {
  no: string | number;
  text: string | null;
  answerSec?: number;
  pending?: boolean;
}

export interface TaskContentShape {
  audio?: Array<{ index: number; url: string; segments?: Array<{ text: string; url: string }> }>;
  imageUrl?: string;
  imageAlt?: string;
  /** 朗讀短文與意群切分。 */
  text?: string;
  chunks?: string[];
  /** 回答問題、訪談的主題。 */
  topic?: string;
  /** 多題型。 */
  questions?: TaskQuestion[];
  /** 依據資料回答的表格。 */
  material?: {
    type: string;
    title?: string;
    columns: string[];
    rows: string[][];
  };
  /** IELTS Part 2 題卡。 */
  card?: { title: string; bullets: string[] };
  notesEnabled?: boolean;
  /** IELTS Part 3 的追問。 */
  question?: string;
  followUp?: string;
  extends?: string;
  /** 聽後複誦。 */
  instruction?: string;
  map?: { type: string; landmarks: string[] };
  sentences?: Array<{ index: number; text: string; answerSec?: number; pending?: boolean }>;
  totalSentences?: number;
  completeness?: 'complete' | 'partial' | 'pending';
  pendingReason?: string;
}

export interface TaskContentProps {
  taskType: string;
  content: TaskContentShape;
  /** 題目主幹文字，由這裡統一呈現，避免和題目內容重複。 */
  prompt: string;
  /** 目前作答到第幾題（0 起算）。 */
  activeIndex: number;
  onSelectIndex?: (index: number) => void;
  selectionDisabled?: boolean;
  className?: string;
  notes?: string;
  onNotesChange?: (notes: string) => void;
  examMode?: boolean;
}

/**
 * 依題型呈現題目素材。
 * 每種題型的版面都照 source/ 的介面稿：朗讀是短文方塊、資料題是固定表格、
 * 複誦是地圖加句子、Part 2 是題卡加筆記。
 */
export function TaskContent(props: TaskContentProps) {
  const { content, taskType } = props;
  if (content.imageUrl && ['READ_ALOUD', 'LISTEN_AND_REPEAT', 'IELTS_PART_2', 'IELTS_PART_3'].includes(taskType)) {
    return <div className="flex min-w-0 flex-col gap-4">
      <TaskImage src={content.imageUrl} alt={content.imageAlt ?? ''} />
      <QuestionBody {...props} />
    </div>;
  }
  return <QuestionBody {...props} />;
}

function QuestionBody({
  taskType,
  content,
  prompt,
  activeIndex,
  onSelectIndex,
  selectionDisabled = false,
  className,
  notes,
  onNotesChange,
  examMode = false,
}: TaskContentProps) {
  const { t } = useTranslation();

  if (taskType === 'READ_ALOUD') {
    return (
      <div className={cn('rounded-lg border border-line bg-white p-6', className)}>
        <p className="text-xl leading-relaxed text-ink">
          {(content.chunks ?? []).map((chunk, index) => (
            <span key={chunk}>
              {chunk}
              {index < (content.chunks?.length ?? 0) - 1 && (
                <span className="mx-2 font-semibold text-brand">/</span>
              )}
            </span>
          ))}
          {!content.chunks?.length && content.text}
        </p>
      </div>
    );
  }

  if (taskType === 'DESCRIBE_PICTURE') {
    return (
      <div className={cn('flex flex-col gap-4', className)}>
        <p className="text-xl leading-relaxed text-ink">{prompt}</p>
        {content.imageUrl ? <TaskImage src={content.imageUrl} alt={content.imageAlt ?? ''} /> : <div className="flex aspect-[16/9] items-center justify-center rounded-lg border border-dashed border-line bg-slate-050 p-6 text-center">
          <p className="max-w-sm text-sm text-ink-soft">
            {t('speak.assetPending')}
            {content.pendingReason && (
              <span className="mt-1 block text-sm text-ink-soft">{content.pendingReason}</span>
            )}
          </p>
        </div>}
      </div>
    );
  }

  if (taskType === 'LISTEN_AND_REPEAT') {
    return (
      <div className={cn('flex flex-col gap-4', className)}>
        <p className="text-xl leading-relaxed text-ink">{prompt}</p>

        <div className="rounded-lg border border-line bg-white p-4">
          <p className="text-sm text-ink-soft">{content.instruction}</p>
          <ul className="mt-3 flex flex-wrap gap-2">
            {(content.map?.landmarks ?? []).map((landmark) => (
              <li key={landmark}>
                <OptionChip label={landmark} />
              </li>
            ))}
          </ul>
        </div>

        {content.pendingReason && (
          <p className="rounded-md bg-slate-050 px-3 py-2 text-xs text-ink-soft">
            {content.pendingReason}
          </p>
        )}

        <ul className="grid grid-cols-4 justify-items-center gap-2 sm:flex sm:flex-wrap">
          {Array.from({ length: content.totalSentences ?? 0 }, (_, index) => index + 1).map(
            (number) => {
              const sentence = content.sentences?.find((item) => item.index === number);
              const state =
                number === activeIndex + 1 ? 'current' : sentence && !sentence.pending ? 'available' : 'pending';

              return (
                <li key={number}>
                  <button
                    type="button"
                    onClick={() => onSelectIndex?.(number - 1)}
                    disabled={selectionDisabled || examMode || !sentence || sentence.pending}
                    aria-current={state === 'current' ? 'true' : undefined}
                    className={cn(
                      'inline-flex h-11 w-11 items-center justify-center rounded-full border text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand',
                      state === 'current' && 'border-brand bg-brand text-white',
                      state === 'available' && 'border-line bg-white text-ink',
                      state === 'pending' && 'border-line bg-white text-ink-soft',
                    )}
                  >
                    {number}
                  </button>
                </li>
              );
            },
          )}
        </ul>
      </div>
    );
  }

  if (taskType === 'IELTS_PART_2') {
    return (
      <div className={cn('flex flex-col gap-4', className)}>
        <div className="rounded-lg border border-line bg-white p-5">
          <span className="inline-flex h-7 items-center rounded-md bg-brand px-2.5 text-sm font-semibold text-white">
            {t('speak.cueCard')}
          </span>
          <p className="mt-3 text-xl font-semibold text-ink">{content.card?.title}</p>
          <ul className="mt-3 flex flex-col gap-2">
            {(content.card?.bullets ?? []).map((bullet) => (
              <li key={bullet} className="flex items-start gap-2 text-base text-ink">
                <span
                  aria-hidden="true"
                  className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-brand"
                />
                {bullet}
              </li>
            ))}
          </ul>
        </div>

        {content.notesEnabled && (
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-ink">{t('speak.notesPlaceholder')}</span>
            <textarea
              rows={4}
              maxLength={4000}
              value={notes}
              onChange={(event) => onNotesChange?.(event.target.value)}
              placeholder={t('speak.notesPlaceholder')}
              className="rounded-md border border-line bg-white px-3 py-2 text-base text-ink focus-visible:border-brand focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand"
            />
          </label>
        )}
      </div>
    );
  }

  if (taskType === 'IELTS_PART_3') {
    return (
      <div className={cn('flex flex-col gap-4', className)}>
        {content.topic && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-ink-soft">{t('speak.topic')}</span>
            <OptionChip label={content.topic} active />
            {content.extends && <OptionChip label={content.extends} />}
          </div>
        )}

        <div className="rounded-lg border border-line bg-white p-5">
          <p className="text-xl font-semibold leading-relaxed text-ink">{content.question ?? prompt}</p>

          {content.followUp && (
            <div className="mt-4 border-t border-line pt-3">
              <span className="inline-flex h-7 items-center rounded-md bg-brand-light px-2.5 text-sm font-medium text-brand">
                {t('speak.followUp')}
              </span>
              <p className="mt-2 text-base text-ink">{content.followUp}</p>
            </div>
          )}
        </div>
      </div>
    );
  }

  // 其餘題型：主題加題目清單
  const question = content.questions?.[activeIndex];
  const showQuestionList = (content.questions?.length ?? 0) > 1;

  return (
    <div className={cn('flex flex-col gap-4', className)}>
      {content.topic && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-ink-soft">{t('speak.topic')}</span>
          <OptionChip label={content.topic} active />
        </div>
      )}

      {showQuestionList && (
        <ul className="flex flex-wrap gap-2">
          {(content.questions ?? []).map((item, index) => (
            <li key={item.no}>
              <button
                type="button"
                onClick={() => onSelectIndex?.(index)}
                disabled={selectionDisabled || item.pending}
                aria-current={index === activeIndex ? 'true' : undefined}
                className={cn(
                  'inline-flex h-11 min-w-12 items-center justify-center rounded-md border px-3 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand',
                  index === activeIndex
                    ? 'border-brand bg-brand text-white'
                    : item.pending
                      ? 'border-line bg-white text-ink-light'
                      : 'border-line bg-white text-ink hover:border-brand',
                )}
              >
                {item.no}
              </button>
            </li>
          ))}
        </ul>
      )}

      {content.imageUrl && <TaskImage src={content.imageUrl} alt={content.imageAlt ?? ''} />}
      {content.material && (
        <div className="overflow-x-auto rounded-lg border border-line bg-white">
          {content.material.title && (
            <p className="border-b border-line px-4 py-3 text-base font-semibold text-ink">
              {content.material.title}
            </p>
          )}
          <table className="w-full border-collapse text-sm">
            <thead className="bg-slate-050">
              <tr>
                {content.material.columns.map((column) => (
                  <th
                    key={column}
                    scope="col"
                    className="px-2 py-2.5 text-left font-semibold text-ink sm:px-4"
                  >
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {content.material.rows.map((row) => (
                <tr key={row.join('|')} className="border-t border-line">
                  {row.map((cell) => (
                    <td key={cell} className="px-2 py-2.5 text-ink sm:px-4">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {question?.text ? (
        <p className="text-xl leading-relaxed text-ink">{question.text}</p>
      ) : question?.pending ? (
        <p className="rounded-md bg-slate-050 px-3 py-2 text-sm text-ink-soft">
          {t('speak.assetPending')}
        </p>
      ) : (
        <p className="text-xl leading-relaxed text-ink">{prompt}</p>
      )}
    </div>
  );
}
