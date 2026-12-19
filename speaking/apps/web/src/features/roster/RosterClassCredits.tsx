import { useTranslation } from 'react-i18next';

import { useQuery, useQueryClient } from '@tanstack/react-query';

import { PointsRow, type PointsLine } from './Points';
import { creditApi, type ClassDetail, type Platform } from './roster-api';

const PLATFORMS: Platform[] = ['speaking', 'writing'];

export const classCreditsKey = (detail: Pick<ClassDetail, 'id' | 'speakingLocalId' | 'writingLocalId'>) =>
  ['roster', 'class-credits', detail.id, detail.speakingLocalId, detail.writingLocalId] as const;

/**
 * Admin only: the class's points as one row of the class settings. Class points stay on each
 * platform, addressed by the class's local id there.
 */
export function RosterClassCredits({ detail }: { detail: ClassDetail }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const balances = useQuery({ queryKey: classCreditsKey(detail), queryFn: () => creditApi.classBalances(detail) });

  const lines = balances.data && PLATFORMS.map((platform): PointsLine => {
    const localId = platform === 'speaking' ? detail.speakingLocalId : detail.writingLocalId;
    const open = detail.platforms.includes(platform);
    const closed = t('roster.classCredits.platformOff');
    if (!localId) {
      return open
        ? { platform, state: t('roster.classCredits.notSynced'), note: t('roster.classCredits.notSynced'), grantTo: null }
        : { platform, state: t('roster.points.closed'), note: closed, grantTo: null };
    }
    const balance = balances.data[platform];
    const line: PointsLine =
      balance === undefined
        ? { platform, state: t('roster.points.unknown'), note: t('roster.staff.balanceUnknown'), grantTo: localId }
        : balance === null
          ? { platform, state: t('roster.points.usingTeacher'), note: t('roster.classCredits.usingTeacher'), grantTo: localId }
          : { platform, balance, note: t('roster.classCredits.balance', { count: balance }), grantTo: localId };
    // A platform closed for the class can still hold points; the summary says it is closed, the detail says both.
    return open ? line : { ...line, balance: undefined, state: t('roster.points.closed'), note: `${closed} ${line.note}` };
  });

  return (
    <PointsRow
      title={t('roster.classCredits.title')}
      lines={lines}
      loading={balances.isPending}
      failed={balances.isError}
      onRetry={() => void balances.refetch()}
      grant={(platform, localId, amount, requestId) => creditApi.grantClass(platform, localId, amount, requestId)}
      onGranted={() => client.invalidateQueries({ queryKey: ['roster', 'class-credits', detail.id] })}
    />
  );
}
