import { useTranslation } from 'react-i18next';

import { useQuery, useQueryClient } from '@tanstack/react-query';

import { PointsRow, type PointsLine } from './Points';
import { creditApi, type Platform, type Staff } from './roster-api';

const PLATFORMS: Platform[] = ['speaking', 'writing'];

/** A teacher's points as one row of the account panel. Points stay on each platform, so each balance and grant goes to that platform's own API. */
export function StaffCredits({ staff }: { staff: Staff }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const balances = useQuery({
    queryKey: ['roster', 'credits', staff.id, staff.speakingLocalId, staff.writingLocalId],
    queryFn: () => creditApi.balances(staff),
  });

  const lines = balances.data && PLATFORMS.map((platform): PointsLine => {
    const localId = platform === 'speaking' ? staff.speakingLocalId : staff.writingLocalId;
    const enabled = platform === 'speaking' ? staff.speakingEnabled : staff.writingEnabled;
    if (!enabled) return { platform, state: t('roster.platform.off'), note: t('roster.staff.platformOff'), grantTo: null };
    if (!localId) return { platform, state: t('roster.classCredits.notSynced'), note: t('roster.staff.notSynced'), grantTo: null };
    const balance = balances.data[platform];
    return balance === null
      ? { platform, state: t('roster.points.unknown'), note: t('roster.staff.balanceUnknown'), grantTo: localId }
      : { platform, balance, note: t('roster.staff.balance', { count: balance }), grantTo: localId };
  });

  return (
    <PointsRow
      title={t('roster.staff.credits')}
      lines={lines}
      loading={balances.isPending}
      failed={balances.isError}
      onRetry={() => void balances.refetch()}
      grant={(platform, localId, amount, requestId) => creditApi.grant(platform, localId, amount, requestId)}
      onGranted={() => client.invalidateQueries({ queryKey: ['roster', 'credits', staff.id] })}
    />
  );
}
