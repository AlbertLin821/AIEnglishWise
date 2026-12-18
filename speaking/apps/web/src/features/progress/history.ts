import { useQuery } from '@tanstack/react-query';
import type { TaskType } from '@speakingwise/shared';

import { api } from '../../lib/api';
import { useSession } from '../../lib/session';

export interface HistoryItem {
  id: string;
  mode: 'EXAM' | 'PRACTICE';
  status: 'IN_PROGRESS' | 'SUBMITTED' | 'SCORING' | 'SCORED' | 'FAILED';
  startedAt: string;
  submittedAt: string | null;
  task: { id: string; title: string; taskType: TaskType; exam: { type: string } };
  recordings: Array<{ id: string; durationMs: number; status: string; scoreRequestedAt?: string | null }>;
  score: {
    overall: number | null;
    details: { provider?: string };
    model: string;
    promptVersion: string;
  } | null;
}

export interface HistoryPage {
  items: HistoryItem[];
  total: number;
  take: number;
  skip: number;
}

export function useHistory(take: number, skip = 0) {
  const userId = useSession((state) => state.user?.id);
  return useQuery({
    queryKey: ['attempts', userId, take, skip],
    queryFn: () => api.get<HistoryPage>(`/attempts?take=${take}&skip=${skip}`),
    refetchInterval: (query) =>
      query.state.data?.items.some((item) => item.status !== 'SCORED' && item.status !== 'FAILED' && !(item.recordings[0]?.status === 'TRANSCRIBED' && !item.recordings[0]?.scoreRequestedAt))
        ? 5000
        : false,
  });
}
