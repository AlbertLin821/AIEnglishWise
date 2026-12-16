import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
import { Button, EmptyState, ErrorState, LoadingState, Panel } from '@speakingwise/ui';
import { speakingTaskTitle } from '@speakingwise/shared';
import { api } from '../../lib/api';
import { useLocale } from '../../lib/locale';
import { useSession } from '../../lib/session';
interface Statistics {
  scale: 5 | 20 | 100; rubric: 'cafp' | 'legacy' | 'speakwise' | 'match'; available: { cafp: number; legacy: number; speakwise?: number; match?: number };
  total: number; syntheticCount: number; fixtureCount: number; minutes: number; average: number | null;
  trend: Array<{ date: string; count: number; average: number }>;
  byType: Array<{ type: string; count: number; average: number }>;
  review: Array<{ group: string; taskId: string; questionIndex: number; title: string; type: string; latestId: string; firstId: string; count: number; score: number; change: number }>;
}
export function LearningInsights() {
  const { t } = useTranslation();
  const locale = useLocale((state) => state.locale);
  const userId = useSession((state) => state.user?.id);
  const [params, setParams] = useSearchParams();
  const page = Math.max(0, Math.floor(Number(params.get('reviewPage')) || 0));
  const setPage = (value: number) => setParams(previous => { const next = new URLSearchParams(previous); next.set('reviewPage', String(value)); return next; });
  const rubric = ['speakwise', 'match', 'cafp', 'legacy'].includes(params.get('rubric') ?? '') ? params.get('rubric')! : 'auto';
  const query = useQuery({ queryKey: ['statistics', userId, rubric], queryFn: () => api.get<Statistics>(`/attempts/statistics?rubric=${rubric}`), refetchInterval: 30000 });
  if (query.isPending) return <LoadingState label={t('common.loading')} />;
  if (query.isError || !query.data) return <ErrorState title={t('common.error')} retryLabel={t('common.retry')} onRetry={() => void query.refetch()} />;
  const data = query.data;
  return <Panel title={t('insights.title')} headerVariant="band"><div className="flex flex-col gap-6">
    <label className="flex flex-col gap-2 text-sm">{t('insights.scale')}<select aria-label={t('insights.scale')} className="h-11 rounded-md border border-line bg-white px-3" value={rubric} onChange={event => setParams(previous => { const next = new URLSearchParams(previous); next.set('rubric', event.target.value); next.set('reviewPage', '0'); return next; })}><option value="auto">{t('insights.autoScale')}</option><option value="speakwise">{t('sw.free')} / 20 ({data.available.speakwise ?? 0})</option><option value="match">{t('sw.match')} % ({data.available.match ?? 0})</option><option value="cafp">{t('insights.cafpScale')} ({data.available.cafp})</option><option value="legacy">{t('insights.legacyScale')} ({data.available.legacy})</option></select></label>
    <p className="text-sm text-ink-soft">{t('insights.scaleNote')}</p>
    {data.syntheticCount > 0 && <p className="text-sm text-ink-soft">{t('insights.synthetic')}</p>}
    {data.fixtureCount > 0 && <p className="text-sm text-ink-soft">{t('insights.fixture')}</p>}
    {!data.total ? <EmptyState title={t('progress.empty')} description={t('progress.emptyBody')} /> : <>
      <dl className="grid grid-cols-3 gap-3">{[['insights.total', data.total], ['insights.average', `${data.average ?? '-'} / ${data.scale}`], ['insights.minutes', data.minutes]].map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-sm text-ink-soft">{t(String(label))}</dt><dd className="mt-2 text-2xl font-semibold text-ink">{value}</dd></div>)}</dl>
      <section><h2 className="mb-3 font-semibold">{t('insights.trend')}</h2>{data.trend.length < 4 && <p className="mb-3 text-sm text-ink-soft">{locale === 'en' ? 'Each bar shows a daily average. Practise on more days to compare your scores.' : locale === 'vi' ? 'Mỗi cột là điểm trung bình ngày. Hãy luyện tập thêm nhiều ngày để so sánh.' : '每根長條代表當日平均分數。累積更多練習日後，就能比較不同日期的表現。'}</p>}<div className="flex items-end gap-2 overflow-x-auto pb-2" role="img" aria-label={data.trend.map((day) => `${day.date}: ${day.average}`).join(', ')}>{data.trend.map((day) => <div key={day.date} className="flex min-w-14 flex-1 flex-col items-center gap-1"><span className="text-xs tabular">{day.average}</span><div className="w-5 rounded-t bg-brand" style={{ height: `${Math.max(2, day.average / data.scale * 100)}px` }} /><span className="text-xs text-ink-soft">{day.date.slice(5)}</span></div>)}</div></section>
      <section><h2 className="mb-3 font-semibold">{t('insights.types')}</h2><ul className="grid gap-3 sm:grid-cols-2">{data.byType.map((item) => <li key={item.type} className="flex items-center justify-between gap-3 rounded-md border border-line p-3"><span>{t(`task.${item.type}`)}<small className="block text-ink-soft">{item.count} {t('insights.attempts')}</small></span><span className="tabular font-medium">{item.average} / {data.scale}</span></li>)}</ul></section>
      <section><h2 className="mb-3 font-semibold">{t('insights.review')} ({data.review.length})</h2><ul className="divide-y divide-line">{data.review.slice(page * 10, page * 10 + 10).map((row) => <li key={row.group} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p>{speakingTaskTitle(row.title, locale)} · {t('task.questionNo')} {row.questionIndex + 1}</p><p className="mt-1 text-sm text-ink-soft">{row.score} / {data.scale}, {row.count} {t('insights.attempts')}, {t('insights.change')} {row.change > 0 ? '+' : ''}{row.change}</p><p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-brand">
          {row.firstId !== row.latestId && <>
            <span>{t('insights.compare')}</span>
            <Link className="inline-flex min-h-11 items-center rounded-md border border-line px-3 hover:border-brand" to={`/progress/${row.firstId}`}>
              {locale === 'en' ? 'First' : locale === 'vi' ? 'Lần đầu' : '第一次'}
            </Link>
          </>}
          <Link className="inline-flex min-h-11 items-center rounded-md border border-line px-3 hover:border-brand" to={`/progress/${row.latestId}`}>
            {locale === 'en' ? 'Latest' : locale === 'vi' ? 'Gần nhất' : '最近一次'}
          </Link>
        </p></div><Link className="rounded-md border border-line px-4 py-3 text-brand" to={`/practice/${row.taskId}?question=${row.questionIndex}`}>{t('insights.retake')}</Link></li>)}</ul>{data.review.length > 10 && <div className="mt-3 flex justify-between gap-3"><Button variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>{t('progress.previous')}</Button><Button variant="outline" disabled={(page + 1) * 10 >= data.review.length} onClick={() => setPage(page + 1)}>{t('progress.next')}</Button></div>}</section>
    </>}
  </div></Panel>;
}
