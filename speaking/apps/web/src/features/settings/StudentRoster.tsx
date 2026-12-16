import { useSearchParams } from 'react-router-dom';
import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { StudentManager, Button, PortfolioExport } from '@speakingwise/ui';
import { PORTFOLIO_LABELS } from '@speakingwise/shared';
import { loadPortfolio } from '../../lib/portfolio-media';
import { useSession } from '../../lib/session';
import { api } from '../../lib/api';

type Member = {
  removedAt: string | null;
  user: { id: string; name: string; schoolName?: string; email: string; deletedAt?: string | null };
};
export function StudentRoster({
  classId,
  members,
  disabled,
  className = '',
}: {
  classId: string;
  members: Member[];
  disabled: boolean;
  className?: string;
}) {
  const [params, setParams] = useSearchParams();
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage === 'vi' ? 'vi' : i18n.resolvedLanguage === 'en' ? 'en' : 'zh-TW';
  const [portfolioUser, setPortfolioUser] = useState<Member['user'] | null>(null);
  const portfolioTitle = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (portfolioUser) {
      portfolioTitle.current?.focus({ preventScroll: true });
      portfolioTitle.current?.scrollIntoView({ block: 'center' });
    }
  }, [portfolioUser?.id]);
  const client = useQueryClient();
  const admin = useSession((state) => state.user?.role === 'ADMIN');
  return (
    <div className="mt-4">
      <div hidden={!!portfolioUser}>
        {!disabled && (
          <StudentManager
            key={classId + '-' + (params.get('focus') ?? '')}
            focusId={params.get('focus') ?? undefined}
            resetId={params.get('reset') ?? undefined}
            onCloseReset={() =>
              setParams(
                (old) => {
                  const next = new URLSearchParams(old);
                  next.delete('reset');
                  return next;
                },
                { replace: true },
              )
            }
            speaking
            admin={admin}
            locale={locale}
            className={className}
            students={members
              .filter((m) => !m.removedAt && !m.user.deletedAt)
              .map(({ user }) => ({
                id: user.id,
                account: user.email,
                name: user.name,
                schoolName: user.schoolName ?? '',
              }))}
            save={({ account, name, schoolName }, studentId, password) =>
              studentId
                ? api.post('/account-security/students/edit', {
                    classId,
                    studentId,
                    name,
                    schoolName,
                  })
                : api.post('/account-security/accounts', {
                    role: 'STUDENT',
                    classId,
                    email: account,
                    name,
                    schoolName,
                    password,
                  })
            }
            reset={(studentIds, passwords) =>
              api.post('/account-security/students/reset-passwords', {
                studentIds,
                classId,
                passwords,
              })
            }
            remove={(id, permanent) =>
              api.delete('/teaching/classes/' + classId + '/students/' + id + '?permanent=' + permanent)
            }
            clear={() => api.post('/teaching/classes/' + classId + '/clear-roster')}
            importBatch={async (rows) => {
              const result = await api.post<{ createdAccounts: string[] }>('/account-security/students/import', {
                classId,
                students: rows.map(({ account, name, schoolName, initialPassword }) => ({
                  email: account,
                  name,
                  schoolName,
                  initialPassword,
                })),
              });
              return result.createdAccounts;
            }}
            readExcel={async (file) => {
              const x = await import('xlsx');
              const book = x.read(await file.arrayBuffer());
              return x.utils.sheet_to_json<string[]>(book.Sheets[book.SheetNames[0]!]!, {
                header: 1,
                raw: false,
                defval: '',
              });
            }}
            history={(id) => (
              <button
                id={'roster-portfolio-' + id}
                onClick={() => setPortfolioUser(members.find((m) => m.user.id === id)?.user ?? null)}
              >
                {PORTFOLIO_LABELS[locale].title}
              </button>
            )}
            reload={() => {
              setPortfolioUser(null);
              for (const key of [
                'directory',
                'classes',
                'class-results',
                'account-classes',
                'staff-overview',
                'password-requests',
              ])
                void client.invalidateQueries({ queryKey: [key] });
            }}
          />
        )}
        {members
          .filter((m) => disabled || m.removedAt || m.user.deletedAt)
          .map(({ user }) => (
            <div key={user.id} className="flex flex-wrap items-center gap-3 py-2">
              {user.name} ({user.email}) · {t(user.deletedAt ? 'security.deleted' : 'security.removedMember')}
              <Button variant="outline" onClick={() => setPortfolioUser(user)}>
                {PORTFOLIO_LABELS[locale].title}
              </Button>
            </div>
          ))}
      </div>
      {portfolioUser && (
        <div key={portfolioUser.id} className="my-4">
          <Button
            variant="outline"
            onClick={() => {
              setPortfolioUser(null);
              requestAnimationFrame(() => document.getElementById('roster-portfolio-' + portfolioUser.id)?.focus());
            }}
          >
            {locale === 'vi' ? 'Về danh sách' : locale === 'en' ? 'Back to roster' : '返回學生名單'}
          </Button>
          <h3 ref={portfolioTitle} tabIndex={-1} className="mb-2 font-semibold">
            {portfolioUser.name}
          </h3>
          <PortfolioExport
            identifier={portfolioUser.email}
            locale={locale}
            load={(query) =>
              loadPortfolio(`/attempts/portfolio?${query}&classId=${classId}&userId=${portfolioUser.id}`)
            }
          />
        </div>
      )}
    </div>
  );
}
