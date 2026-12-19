import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { type SpeakWiseResult } from '@speakingwise/shared';
import { Button } from '@speakingwise/ui';
import { api } from '../../lib/api';
import { useSession } from '../../lib/session';
import { SpeakWiseResultView } from '../progress/SpeakWiseResultView';

interface ScaffoldState {
  preTest: boolean;
  canPreview?: boolean;
  result: SpeakWiseResult | null;
}

export function usePracticeScaffolds(taskId: string | undefined, questionIndex: number, enabled: boolean) {
  const userId = useSession(state => state.user?.id);
  const client = useQueryClient();
  const queryKey = ['scaffolds', userId, taskId, questionIndex];
  const path = `/exams/tasks/${taskId}/scaffolds`;
  const query = useQuery({
    queryKey,
    queryFn: () => api.get<ScaffoldState>(`${path}?questionIndex=${questionIndex}`),
    enabled: enabled && Boolean(taskId),
    staleTime: 0,
    refetchInterval: query => query.state.data?.result?.status === 'review' ? 20000 : false,
  });
  const preview = useMutation({
    mutationKey: [...queryKey, 'preview'],
    mutationFn: () => api.post<ScaffoldState>(`${path}/preview?questionIndex=${questionIndex}`),
    onSuccess: async data => {
      await client.cancelQueries({ queryKey, exact: true });
      client.setQueryData(queryKey, data);
    },
  });
  return { ...query, preview };
}

export function PracticeScaffolds({ state, matching, beforeRecording }: {
  state: ReturnType<typeof usePracticeScaffolds>; matching: boolean; beforeRecording: boolean;
}) {
  const { t } = useTranslation();
  const { data, isPending, isError, refetch, preview } = state;
  if (isPending) return <p role="status" className="text-sm text-ink-soft">{t('common.loading')}</p>;
  if (isError || !data) return <div className="flex flex-wrap items-center gap-2">
    <p role="alert" className="text-sm text-danger">{t('scaffold.error')}</p>
    <Button variant="outline" onClick={() => void refetch()}>{t('common.retry')}</Button>
  </div>;
  const previous = data.result;
  if (previous && (
    previous.status === 'review' || previous.status === 'retest' ||
    (!data.preTest && (previous.dynamicAssessment || previous.status === 'ready' || previous.status === 'independent')) ||
    (matching && previous.practice_only)
  )) {
    return <SpeakWiseResultView result={previous} guidanceOnly />;
  }
  if (beforeRecording && !matching && data.preTest === false && data.canPreview === true && !previous) {
    return <div className="flex flex-wrap items-center gap-3">
      <p className="text-sm text-ink-soft">{t('sw.optional')}</p>
      <Button type="button" variant="outline" disabled={preview.isPending || state.isFetching}
        onClick={() => preview.mutate()}>
        {t(preview.isPending ? 'common.loading' : 'sw.baselineHint')}
      </Button>
      {preview.isError && <p role="alert" className="text-sm text-danger">{t('sw.hintFailed')}</p>}
    </div>;
  }
  return <p className="text-sm text-ink-soft">{t(matching ? 'sw.notice' : data.preTest ? 'sw.intro' : 'sw.first')}</p>;
}
