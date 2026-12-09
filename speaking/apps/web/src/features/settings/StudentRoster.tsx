import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Button, ConfirmDialog, PortfolioExport } from '@speakingwise/ui';
import { PORTFOLIO_LABELS } from '@speakingwise/shared';
import { loadPortfolio } from '../../lib/portfolio-media';
import { api } from '../../lib/api';

type Member = { removedAt: string | null; user: { id: string; name: string; email: string; deletedAt?: string | null } };
export function StudentRoster({ classId, members, disabled, accountManagement = false }: { classId: string; members: Member[]; disabled: boolean; accountManagement?: boolean }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage === 'vi' ? 'vi' : i18n.resolvedLanguage === 'en' ? 'en' : 'zh-TW';
  const [portfolioUser, setPortfolioUser] = useState<Member['user'] | null>(null);
  const client = useQueryClient();
  const [selection, setSelection] = useState<{ member: Member; permanent: boolean; step: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  function choose(member: Member, permanent: boolean) { setError(''); setSelection({ member, permanent, step: 1 }); }
  async function confirm() {
    if (!selection || busy) return;
    if (selection.step === 1) { setSelection({ ...selection, step: 2 }); return; }
    setBusy(true); setError('');
    try {
      await api.delete(`/teaching/classes/${classId}/students/${selection.member.user.id}?permanent=${selection.permanent}`);
      setSelection(null);
      await Promise.all(['classes', 'account-classes', 'class-results'].map(key => client.invalidateQueries({ queryKey: [key] })));
    } catch { setError(t('security.studentDeleteFailed')); }
    finally { setBusy(false); }
  }
  return <div>
    {!members.length && <p className="text-sm text-ink-soft">{t('security.emptyStudents')}</p>}
    <ul className="divide-y divide-line">{members.map(member => <li key={member.user.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div className="min-w-0"><p className="break-words">{member.user.name}</p><p className="break-all text-sm text-ink-soft">{member.user.email}</p>
        {(member.user.deletedAt || member.removedAt) && <small>{t(member.user.deletedAt ? 'security.deleted' : 'security.removedMember')}</small>}</div>
      <Button variant="outline" onClick={() => setPortfolioUser(member.user)}>{PORTFOLIO_LABELS[locale].title}</Button>
      {!disabled && !member.user.deletedAt && <div className={accountManagement ? "w-full" : "flex flex-wrap gap-2"}>
        {!accountManagement && !member.removedAt && <details className="relative"><summary className="cursor-pointer px-3 py-2 text-sm text-ink-soft">{locale === 'en' ? 'More actions' : locale === 'vi' ? 'Thao tác khác' : '更多操作'}</summary><Button variant="outline" onClick={() => choose(member, false)}>{t('security.removeStudent')}</Button></details>}
        {accountManagement && <div className="mt-4 w-full border-t border-line pt-4"><Button variant="danger" onClick={() => choose(member, true)}>{t('security.deleteStudent')}</Button></div>}
      </div>}
    </li>)}</ul>
    {portfolioUser && <div key={portfolioUser.id} className="my-4"><h3 className="mb-2 font-semibold">{portfolioUser.name}</h3><PortfolioExport locale={locale} load={query => loadPortfolio(`/attempts/portfolio?${query}&classId=${classId}&userId=${portfolioUser.id}`)} /></div>}
    <ConfirmDialog open={!!selection} title={t(selection?.permanent ? 'security.deleteStudent' : 'security.removeStudent')}
      confirmLabel={t(selection?.permanent ? 'security.confirmDeleteStudent' : 'security.removeStudent')} cancelLabel={t('common.cancel')} confirmFirst={selection?.step === 2} busy={busy}
      onCancel={() => setSelection(null)} onConfirm={() => void confirm()}>
      <p>{t(selection?.step === 2 ? 'security.studentDeleteFinal' : 'security.studentDeleteCheck', { name: selection?.member.user.name ?? '' })}</p>
      <p className="mt-2">{t(selection?.permanent ? 'security.deleteAccountHelp' : 'security.removeStudentHelp')}</p>
      {error && <p role="alert" className="mt-3 text-danger">{error}</p>}
    </ConfirmDialog>
  </div>;
}
