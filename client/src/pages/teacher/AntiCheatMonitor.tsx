import React, { useState, useEffect, useRef } from 'react';
import { CheckCircle } from 'lucide-react';
import { io, Socket } from 'socket.io-client';
import { cheatApi, getServerOrigin } from '../../api';
import { cheatSocketStatusMessage, useCheatSocketStatus } from '../../hooks/useCheatSocketStatus';
import { useTeacherLocale } from '../../i18n/TeacherLocaleContext';
import { useToast } from '../../components/ToastProvider';

import { useConfirm } from '../../components/ConfirmProvider';

const AntiCheatMonitor: React.FC = () => {
  const { locale, t } = useTeacherLocale();
  const confirm=useConfirm();
  const { notify } = useToast();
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
        cheatApi.getAlerts(pagesRef.current.page, 10),
        cheatApi.getAlerts(pagesRef.current.recentPage, 10, 'recent'),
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
    const row=alerts.find(item=>item.id===logId);
    const label=t(type==='unlock'?'cheat.unlock':'cheat.terminate');
    if(!row||!await confirm({title:label,message:[row.session.student.name,row.session.student.studentId,row.session.exam.title,label].join(' · '),confirmLabel:label}))return;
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

  const formatResolution = (resolution: string | null | undefined) => {
    if (!resolution) return { text: t('cheat.pending'), className: 'badge-danger' };
    if (resolution === 'warning') return { text: t('cheat.warningRecord'), className: 'badge-warning' };
    if (resolution === 'unlocked') return { text: t('cheat.unlocked'), className: 'badge-success' };
    if (resolution === 'terminated') return { text: t('cheat.terminated'), className: 'badge-danger' };
    return { text: resolution, className: 'badge-secondary' };
  };

  return (
    <div>
      {/* The page title comes first on every staff page; the connection status follows it. */}
      <div className="mb-lg">
        <h1>{locale==='en'?'Exam incidents':'考場異常'}</h1>
        {totalAlerts > alerts.length ? (
          <p className="text-secondary text-xs mt-xs">
            {t('cheat.showingPartial', { shown: alerts.length, total: totalAlerts })}
          </p>
        ) : null}
      </div>
      <div
        role="status"
        data-testid="monitor-ws-status"
        className={`text-sm mb-md ${wsStatus === 'connected' ? 'text-secondary' : 'alert alert-warning'}`}
      >
        {cheatSocketStatusMessage(wsStatus, 'monitor', locale)}
      </div>

      {loading ? <div className="spinner"></div> : alerts.length === 0 ? (
        <div className="card text-center py-3xl">
          <div className="flex justify-center text-success mb-md">
            <CheckCircle size={48} />
          </div>
          <p className="text-secondary mt-md">{t('cheat.empty')}</p>
        </div>
      ) : (
        <div className="flex flex-col gap-md">
          {alerts.map((alert) => (
            <details key={alert.id} className="staff-fold monitor-event">
              <summary>{alert.session.student.name} ({alert.session.student.studentId}) · {alert.session.exam.title}
                <span className="badge badge-danger ml-xs">{formatEventType(alert.eventType)}</span>
                <small className="ml-xs">{new Date(alert.createdAt).toLocaleString()}</small>
              </summary>
              <div className="staff-actions">
                  <button
                    className="btn btn-secondary btn-sm"
                    disabled={resolvingIds.has(alert.id)}
                    onClick={() => handleResolve(alert.id, 'unlock')}
                  >{resolvingIds.has(alert.id) ? t('cheat.processing') : t('cheat.unlock')}</button>
                  <button
                    className="btn btn-danger btn-sm"
                    disabled={resolvingIds.has(alert.id)}
                    onClick={() => handleResolve(alert.id, 'terminate')}
                  >{t('cheat.terminate')}</button>
              </div>
            </details>
          ))}
        </div>
      )}

      {(totalAlerts > 10 || page > 1) && <div className="action-group mt-md" aria-label="待處理紀錄分頁">
        <button className="btn btn-secondary" disabled={page === 1} onClick={() => setPage(p => p - 1)}>上一頁</button>
        <span>第 {page} / {Math.max(1, Math.ceil(totalAlerts / 10))} 頁</span>
        <button className="btn btn-secondary" disabled={page * 10 >= totalAlerts} onClick={() => setPage(p => p + 1)}>下一頁</button>
      </div>}
      <details className="mt-xl staff-fold">
        <summary>{t('cheat.recentTitle')} ({recentTotal})</summary>
        <div className="mb-md">
          <p className="text-secondary text-sm">{t('cheat.recentHint')}</p>
        </div>
        {recentAlerts.length === 0 ? (
          <div className="card text-center py-xl">
            <p className="text-secondary">{t('cheat.recentEmpty')}</p>
          </div>
        ) : (
          <div className="flex flex-col gap-sm">
            {recentAlerts.map((alert) => {
              const resolution = formatResolution(alert.resolution);
              return (
                <div key={`recent-${alert.id}`} className="card p-md">
                  <div className="flex justify-between items-start flex-wrap gap-md">
                    <div className="min-w-0">
                      <div className="action-group mb-xs">
                        <span className={`badge ${resolution.className}`}>{resolution.text}</span>
                        <span className="badge badge-secondary">{formatEventType(alert.eventType)}</span>
                        <span className="text-xs text-secondary">{new Date(alert.createdAt).toLocaleTimeString()}</span>
                      </div>
                      <div className="font-medium">{alert.session.student.name} ({alert.session.student.studentId})</div>
                      <div className="text-sm text-secondary">{alert.session.exam.title}</div>
                      {alert.resolver ? (
                        <div className="text-xs text-secondary mt-xs">
                          {t('cheat.handledBy')}：{alert.resolver.name || alert.resolver.email}
                        </div>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        {(recentTotal > 10 || recentPage > 1) && <div className="action-group mt-md" aria-label="已處理紀錄分頁">
          <button className="btn btn-secondary" disabled={recentPage === 1} onClick={() => setRecentPage(p => p - 1)}>上一頁</button>
          <span>第 {recentPage} / {Math.max(1, Math.ceil(recentTotal / 10))} 頁</span>
          <button className="btn btn-secondary" disabled={recentPage * 10 >= recentTotal} onClick={() => setRecentPage(p => p + 1)}>下一頁</button>
        </div>}
      </details>
    </div>
  );
};

export default AntiCheatMonitor;
