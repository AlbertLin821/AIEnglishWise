import { SpeakWiseResultView } from './SpeakWiseResultView';
import { useTranslation } from 'react-i18next';
import { CAFP_DIMENSIONS, speakWiseFromDetails, cafpFromDetails, scoreLabel } from '@speakingwise/shared';
import { RevisionText } from './RevisionText';

export function ScoreSummary({ score, teacher = false }: { teacher?: boolean; score: { overall: number | null; dimensions: Record<string, number>; details?: unknown } }) {
  const { t } = useTranslation();
  const assessment = speakWiseFromDetails(score.details);
  if (assessment) return <SpeakWiseResultView result={assessment} teacher={teacher} />;
  const cafp = cafpFromDetails(score.details);
  const timing = (score.details as { timingEvidence?: { source?: string; estimatedWordsPerMinute?: number; wordCount?: number; pauses?: Array<{ start: number; end: number }> } } | null)?.timingEvidence;
  const rows = cafp ? CAFP_DIMENSIONS.map(dimension => [dimension, cafp.dimensions.find(row => row.dimension === dimension)?.score] as const) : Object.entries(score.dimensions);
  const dimensionLabel = (key: string) => t(`${cafp || CAFP_DIMENSIONS.includes(key as typeof CAFP_DIMENSIONS[number]) ? 'cafp' : 'score'}.${key}`, { defaultValue: key });
  return <div className="flex flex-col gap-5">
    <p className="tabular text-3xl font-semibold text-ink">{scoreLabel(score)}</p>
    <table className="w-full table-fixed border-collapse text-left text-sm">
      <caption className="pb-3 text-left font-medium">{t(cafp ? 'cafp.title' : 'speak.tabScore')}</caption>
      <thead><tr className="border-b border-line"><th scope="col" className="py-2">{t('cafp.dimension')}</th><th scope="col" className="w-24 py-2 text-right">{t('manage.score')}</th></tr></thead>
      <tbody>{rows.map(([key, value]) => <tr key={key} className="border-b border-line"><th scope="row" className="break-words py-3 font-normal text-ink-soft">{dimensionLabel(key)}</th><td className="py-3 text-right tabular">{value?.toFixed(cafp ? 1 : 0) ?? '…'} / {cafp ? 5 : 100}</td></tr>)}</tbody>
    </table>
    {cafp && <>
      <section><h3 className="font-medium">{t('cafp.evaluation')}</h3><p className="mt-2 whitespace-pre-wrap break-words text-sm">{cafp.overallEvaluation}</p></section>
      <section><h3 className="font-medium">{t('cafp.evidence')}</h3><dl className="mt-2 flex flex-col gap-4">{cafp.dimensions.map(row => <div key={row.dimension}><dt className="text-sm font-medium">{t(`cafp.${row.dimension}`)}</dt><dd className="mt-1 whitespace-pre-wrap break-words text-sm text-ink-soft"><p>{row.comment}</p><blockquote className="mt-2 italic" lang="en">“{row.evidence}”</blockquote></dd></div>)}</dl></section>
      <section><h3 className="font-medium">{t('cafp.revisions')}</h3><ol className="mt-2 flex flex-col gap-4">{cafp.revisions.map((row, index) => <li key={index} className="break-words text-sm"><p className="font-medium">{t(`cafp.${row.dimension}`)}</p><RevisionText original={row.original} revised={row.revised} /><p className="mt-2 text-ink-soft">{row.explanation}</p></li>)}</ol>{cafp.revisionException && <p className="mt-2 whitespace-pre-wrap break-words text-sm text-ink-soft">{cafp.revisionException}</p>}</section>
      <p className="text-xs text-ink-soft">{t('cafp.audioLimit')} · {cafp.rubricVersion}</p>
      {timing?.source === 'recognizer_word_timestamps' && <section className="border-t border-line pt-4"><h3 className="font-medium">{t('cafp.timingTitle')}</h3><p className="mt-2 text-sm">{t('cafp.timingEstimate', { rate: timing.estimatedWordsPerMinute, words: timing.wordCount })}</p><p className="mt-2 text-xs text-ink-soft">{t('cafp.timingLimit')}</p><details><summary className="cursor-pointer py-2 text-sm">{t('cafp.pauseIntervals')}</summary><ul className="text-sm tabular">{timing.pauses?.map((pause,i) => <li key={i}>{pause.start.toFixed(2)}–{pause.end.toFixed(2)} s</li>)}</ul></details></section>}
    </>}
  </div>;
}
