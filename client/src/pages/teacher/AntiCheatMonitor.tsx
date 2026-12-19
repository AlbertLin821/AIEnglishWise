import React, { useState, useEffect, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import { cheatApi, getServerOrigin } from '../../api';
import { cheatSocketStatusMessage, useCheatSocketStatus } from '../../hooks/useCheatSocketStatus';
import { useTeacherLocale } from '../../i18n/TeacherLocaleContext';
import { useToast } from '../../components/ToastProvider';
import { useConfirm } from '../../components/ConfirmProvider';
import ActionMenu from '../../components/ActionMenu';
import {
  StaffBadge,
  StaffEmpty,
  StaffPageHeader,
  StaffPager,
  type StaffTone,
} from '../../../../speaking/packages/ui/src/components/StaffPatterns';
import { staffLabel } from '../../../../speaking/packages/ui/src/components/StaffWorkspace';
import { staffNavigation } from '../../../../speaking/packages/ui/src/staff-navigation';
import { getTeacherRole } from '../../utils/teacherRole';
import { formatStaffDateTime } from './monitorFormat';
import './StaffAdminPages.css';

/** Rows per page, for both lists (the spec paginates at 25). */
const PAGE_SIZE = 25;

type View = 'pending' | 'history';

const AntiCheatMonitor: React.FC = () => {
  const { locale, interfaceLocale, t } = useTeacherLocale();
  const confirm = useConfirm();
  const { notify } = useToast();
  const [view, setView] = useState<View>('pending');
  const [alerts, setAlerts] = useState<any[]>([]);
  const [recentAlerts, setRecentAlerts] = useState<any[]>([]);
  const [totalAlerts, setTotalAlerts] = useState(0);
  const [page, setPage] = useState(1);
  const [recentPage, setRecentPage] = useState(1);
  const [recentTotal, setRecentTotal] = useState(0);
  const pagesRef = useRef({ page, recentPage });
  pagesRef.current = { page, recentPage };
  const [loading, setLoading] = useState(true);
  const [resolvingIds, setResolvingIds] = useState<Set<number>>(() => new Set());
  const socketRef = useRef<Socket | null>(null);
  const fetchingRef = useRef(false);
  const [monitorSocket, setMonitorSocket] = useState<Socket | null>(null);
  const wsStatus = useCheatSocketStatus(monitorSocket);

  const fetchAlerts = async () => {
    if (fetchingRef.current) return;
    fetchingRef.current = true;
    try {
      const [pendingRes, recentRes] = await Promise.all([
        cheatApi.getAlerts(pagesRef.current.page, PAGE_SIZE),
        cheatApi.getAlerts(pagesRef.current.recentPage, PAGE_SIZE, 'recent'),
      ]);
      const pendingData = pendingRes.data;
      const recentData = recentRes.data;
      const pendingItems = Array.isArray(pendingData) ? pendingData : Array.isArray(pendingData?.items) ? pendingData.items : [];
      const recentItems = Array.isArray(recentData) ? recentData : Array.isArray(recentData?.items) ? recentData.items : [];
      setAlerts(pendingItems);
      setRecentAlerts(recentItems.filter((item: any) => item.resolution !== null));
      setTotalAlerts(Array.isArray(pendingData) ? pendingData.length : Number(pendingData?.total ?? pendingItems.length));
      setRecentTotal(Array.isArray(recentData) ? recentData.length : Number(recentData?.total ?? recentItems.length));
    } catch (err) { console.error(err); }
    finally {
      fetchingRef.current = false;
      setLoading(false);
    }
  };

  useEffect(() => { void fetchAlerts(); }, [page, recentPage]);

  // When the last row of the last page is handled, step back to the page that still has rows.
  useEffect(() => {
    const last = Math.max(1, Math.ceil(totalAlerts / PAGE_SIZE));
    if (!loading && page > last) setPage(last);
  }, [loading, page, totalAlerts]);
  useEffect(() => {
    const last = Math.max(1, Math.ceil(recentTotal / PAGE_SIZE));
    if (!loading && recentPage > last) setRecentPage(last);
  }, [loading, recentPage, recentTotal]);

  useEffect(() => {
    fetchAlerts();

    // WS Connection
    const token = localStorage.getItem('token');
    const socket = io(`${getServerOrigin()}/cheat`, {
      withCredentials: true,
      reconnectionAttempts: 5,
      auth: { token },
    });
    socketRef.current = socket;
    setMonitorSocket(socket);

    socket.on('connect', () => socket.emit('teacher:join'));

    socket.on('cheat:alert', () => {
      // Refresh list to get details
      fetchAlerts();
    });

    const pollTimer = window.setInterval(() => {
      void fetchAlerts();
    }, 5000);

    return () => {
      window.clearInterval(pollTimer);
      socket.disconnect();
      setMonitorSocket(null);
    };
  }, []);

  const handleResolve = async (logId: number, type: 'unlock' | 'terminate') => {
    if (resolvingIds.has(logId)) return;
    const row = alerts.find((item) => item.id === logId);
    if (!row) return;
    const label = t(type === 'unlock' ? 'cheat.unlock' : 'cheat.terminate');
    const subject = { name: row.session.student.name, studentId: row.session.student.studentId, exam: row.session.exam.title };
    const confirmed = await confirm({
      title: label,
      message: t(type === 'unlock' ? 'cheat.wadminUnlockMessage' : 'cheat.wadminTerminateMessage', subject),
      confirmLabel: label,
      // Ending an exam cannot be undone: the confirmation starts on 取消 and its button is the red one.
      tone: type === 'terminate' ? 'danger' : 'default',
    });
    if (!confirmed) return;
    setResolvingIds((prev) => new Set(prev).add(logId));
    try {
      if (type === 'unlock') {
        await cheatApi.unlock(logId);
      } else {
        await cheatApi.terminate(logId);
      }
      setAlerts(prev => prev.filter(a => a.id !== logId));
      await fetchAlerts();
    } catch { notify(t('cheat.resolveFailed'), 'error'); }
    finally {
      setResolvingIds((prev) => {
        const next = new Set(prev);
        next.delete(logId);
        return next;
      });
    }
  };

  const formatEventType = (eventType: string) => {
    const key = eventType === 'tab_switch'
      ? 'cheat.tabSwitch'
      : eventType === 'window_blur'
        ? 'cheat.windowBlur'
        : eventType === 'exit_fullscreen'
          ? 'cheat.exitFullscreen'
          : eventType === 'browser_back'
            ? 'cheat.browserBack'
            : eventType === 'grammar_extension'
              ? 'cheat.grammarExtension'
              : eventType === 'chinese_input'
                ? 'cheat.chineseInput'
                : 'cheat.unknown';
    return t(key);
  };

  const formatResolution = (resolution: string | null | undefined): { text: string; tone: StaffTone } => {
    if (!resolution) return { text: t('cheat.pending'), tone: 'warn' };
    if (resolution === 'warning') return { text: t('cheat.warningRecord'), tone: 'warn' };
    if (resolution === 'unlocked') return { text: t('cheat.unlocked'), tone: 'success' };
    if (resolution === 'terminated') return { text: t('cheat.terminated'), tone: 'danger' };
    return { text: resolution, tone: 'neutral' };
  };

  // The h1 is the sidebar label of this page, so the title, the menu and the browser tab agree.
  const title = staffLabel(staffNavigation(interfaceLocale, getTeacherRole(), 'writing'), 'cheat')
    ?? (locale === 'en' ? 'Exam incidents' : '考場異常');
  const history = view === 'history';
  const rows = history ? recentAlerts : alerts;

  return (
    <div className="wadmin-page">
      {/* The page title comes first on every staff page; the connection status is the quiet line under it. */}
      <StaffPageHeader
        title={title}
        description={
          <span role="status" data-testid="monitor-ws-status" className="wadmin-live" data-state={wsStatus}>
            {cheatSocketStatusMessage(wsStatus, 'monitor', locale)}
          </span>
        }
      />

      <div className="staff-subtabs" role="tablist" aria-label={t('cheat.wadminTabsLabel')}>
        <button type="button" role="tab" id="wadmin-tab-pending" aria-selected={!history} aria-controls="wadmin-incidents" onClick={() => setView('pending')}>
          {t('cheat.wadminTabPending')}
          <span className="wadmin-count" data-alert={totalAlerts > 0 ? 'true' : undefined}>{totalAlerts}</span>
        </button>
        <button type="button" role="tab" id="wadmin-tab-history" aria-selected={history} aria-controls="wadmin-incidents" onClick={() => setView('history')}>
          {t('cheat.wadminTabHistory')}
          <span className="wadmin-count">{recentTotal}</span>
        </button>
      </div>

      <div role="tabpanel" id="wadmin-incidents" aria-labelledby={history ? 'wadmin-tab-history' : 'wadmin-tab-pending'}>
        {loading ? (
          <div className="staff-loading" role="status">
            <span className="staff-spinner" aria-hidden="true" />
            {t('cheat.wadminLoading')}
          </div>
        ) : rows.length === 0 ? (
          <StaffEmpty
            title={t(history ? 'cheat.wadminHistoryEmptyTitle' : 'cheat.wadminEmptyTitle')}
            description={t(history ? 'cheat.wadminHistoryEmptyText' : 'cheat.wadminEmptyText')}
          />
        ) : (
          <div className="staff-table-wrap">
            <table className="staff-table wadmin-table" data-narrow="rows">
              <thead>
                <tr>
                  <th className="wadmin-col-student">{t('cheat.wadminStudent')}</th>
                  <th>{t('cheat.exam')}</th>
                  <th className="wadmin-col-event">{t('cheat.wadminEvent')}</th>
                  <th className="wadmin-col-status">{t('cheat.wadminStatus')}</th>
                  <th className="wadmin-col-time">{t('cheat.wadminTime')}</th>
                  {history ? (
                    <th className="wadmin-col-end">{t('cheat.handledBy')}</th>
                  ) : (
                    <th className="wadmin-col-end">
                      <span className="staff-sr">{t('cheat.wadminActions')}</span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {rows.map((alert) => {
                  const status = formatResolution(history ? alert.resolution : null);
                  const busy = resolvingIds.has(alert.id);
                  return (
                    <tr key={`${view}-${alert.id}`} data-incident={alert.id}>
                      <td data-cell="name">
                        {alert.session.student.name}
                        <span className="staff-table__sub">{alert.session.student.studentId}</span>
                        {/* On a phone the exam column is folded away, so the exam is repeated under the student. */}
                        <span className="staff-table__sub wadmin-narrow-sub">{alert.session.exam.title}</span>
                      </td>
                      <td>{alert.session.exam.title}</td>
                      <td data-cell="fact">{formatEventType(alert.eventType)}</td>
                      <td data-cell="status" className="wadmin-col-status">
                        <StaffBadge tone={status.tone}>{status.text}</StaffBadge>
                      </td>
                      <td data-cell="fact" className="wadmin-col-time staff-num">{formatStaffDateTime(alert.createdAt)}</td>
                      {history ? (
                        <td>{alert.resolver ? alert.resolver.name || alert.resolver.email : ''}</td>
                      ) : (
                        <td data-cell="actions">
                          <button
                            type="button"
                            className="staff-btn staff-btn--quiet staff-btn--compact staff-only-wide wadmin-hide-tight"
                            disabled={busy}
                            onClick={() => handleResolve(alert.id, 'unlock')}
                          >
                            {busy ? t('cheat.processing') : t('cheat.wadminResume')}
                          </button>
                          <ActionMenu label={t('cheat.wadminRowMenu', { name: alert.session.student.name })}>
                            <button type="button" className="action-menu__item" disabled={busy} onClick={() => handleResolve(alert.id, 'unlock')}>
                              {t('cheat.unlock')}
                            </button>
                            <button
                              type="button"
                              className="action-menu__item action-menu__item--danger"
                              disabled={busy}
                              onClick={() => handleResolve(alert.id, 'terminate')}
                            >
                              {t('cheat.terminate')}
                            </button>
                          </ActionMenu>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {history ? (
          <StaffPager page={recentPage} pageSize={PAGE_SIZE} total={recentTotal} onPage={setRecentPage} locale={interfaceLocale} />
        ) : (
          <StaffPager page={page} pageSize={PAGE_SIZE} total={totalAlerts} onPage={setPage} locale={interfaceLocale} />
        )}
      </div>
    </div>
  );
};

export default AntiCheatMonitor;
