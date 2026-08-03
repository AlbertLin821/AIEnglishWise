import React, { useState, useEffect, useRef } from 'react';
import { CheckCircle } from 'lucide-react';
import { io, Socket } from 'socket.io-client';
import { cheatApi, getServerOrigin } from '../../api';
import { cheatSocketStatusMessage, useCheatSocketStatus } from '../../hooks/useCheatSocketStatus';
import { getTeacherRole } from '../../utils/teacherRole';
import { useTeacherLocale } from '../../i18n/TeacherLocaleContext';
import { useToast } from '../../components/ToastProvider';

const AntiCheatMonitor: React.FC = () => {
  const role = getTeacherRole();
  const { locale, t } = useTeacherLocale();
  const { notify } = useToast();
  const [alerts, setAlerts] = useState<any[]>([]);
  const [recentAlerts, setRecentAlerts] = useState<any[]>([]);
  const [totalAlerts, setTotalAlerts] = useState(0);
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
        cheatApi.getAlerts(1, 100),
        cheatApi.getAlerts(1, 100, 'recent'),
      ]);
      const pendingData = pendingRes.data;
      const recentData = recentRes.data;
      const pendingItems = Array.isArray(pendingData) ? pendingData : Array.isArray(pendingData?.items) ? pendingData.items : [];
      const recentItems = Array.isArray(recentData) ? recentData : Array.isArray(recentData?.items) ? recentData.items : [];
      setAlerts(pendingItems);
      setRecentAlerts(recentItems.filter((item: any) => item.resolution !== null));
      setTotalAlerts(Array.isArray(pendingData) ? pendingData.length : Number(pendingData?.total ?? pendingItems.length));
    } catch (err) { console.error(err); }
    finally {
      fetchingRef.current = false;
      setLoading(false);
    }
  };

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
    setResolvingIds((prev) => new Set(prev).add(logId));
    try {
      if (type === 'unlock') {
        await cheatApi.unlock(logId);
      } else {
        await cheatApi.terminate(logId);
      }
      setAlerts(prev => prev.filter(a => a.id !== logId));
      await fetchAlerts();
    } catch { notify(role === 'teacher' ? t('cheat.resolveFailed') : '操作失敗', 'error'); }
    finally {
      setResolvingIds((prev) => {
        const next = new Set(prev);
        next.delete(logId);
        return next;
      });
    }
  };

  const formatEventType = (eventType: string) => (
    eventType === 'tab_switch'
      ? (role === 'teacher' ? t('cheat.tabSwitch') : '切換分頁')
      : eventType === 'window_blur'
        ? (role === 'teacher' ? t('cheat.windowBlur') : '視窗失焦')
        : eventType === 'exit_fullscreen'
          ? (role === 'teacher' ? t('cheat.exitFullscreen') : '退出全螢幕')
          : eventType === 'browser_back'
            ? (role === 'teacher' ? t('cheat.browserBack') : '瀏覽器返回')
            : eventType === 'grammar_extension'
              ? (role === 'teacher' ? t('cheat.grammarExtension') : '偵測到文法外掛')
              : eventType === 'chinese_input'
                ? (role === 'teacher' ? t('cheat.chineseInput') : '輸入中文')
                : (role === 'teacher' ? t('cheat.unknown') : '異常操作')
  );

  const formatResolution = (resolution: string | null | undefined) => {
    if (!resolution) return { text: role === 'teacher' ? t('cheat.processing') : '待處理', className: 'badge-danger' };
    if (resolution === 'warning') return { text: '警告紀錄', className: 'badge-warning' };
    if (resolution === 'unlocked') return { text: '已解鎖', className: 'badge-success' };
    if (resolution === 'terminated') return { text: '已強制結束', className: 'badge-danger' };
    return { text: resolution, className: 'badge-secondary' };
  };

  return (
    <div>
      <div
        role="status"
        data-testid="monitor-ws-status"
        className={`text-sm mb-md ${wsStatus === 'connected' ? 'text-secondary' : 'alert alert-warning'}`}
      >
        {cheatSocketStatusMessage(wsStatus, 'monitor', locale)}
      </div>
      <div className="mb-lg">
        <h3>{role === 'teacher' ? t('cheat.title') : '防弊即時監控'}</h3>
        {totalAlerts > alerts.length ? (
          <p className="text-secondary text-xs mt-xs">
            {role === 'teacher' ? t('cheat.showingPartial', { shown: alerts.length, total: totalAlerts }) : `目前顯示前 ${alerts.length} / ${totalAlerts} 筆待處理警報`}
          </p>
        ) : null}
      </div>

      {loading ? <div className="spinner"></div> : alerts.length === 0 ? (
        <div className="card text-center py-3xl">
          <div className="flex justify-center text-success mb-md">
            <CheckCircle size={48} />
          </div>
          <p className="text-secondary mt-md">{role === 'teacher' ? t('cheat.empty') : '目前無待處理的異常事件'}</p>
        </div>
      ) : (
        <div className="flex flex-col gap-md">
          {alerts.map((alert) => (
            <div key={alert.id} className="card border-l-4" style={{ borderLeft: '5px solid var(--color-danger)' }}>
              <div className="flex justify-between items-start flex-wrap gap-md">
                <div className="min-w-0">
                  <div className="action-group mb-sm">
                    <span className="badge badge-danger">{role === 'teacher' ? `${t('cheat.abnormalPrefix')}: ` : '異常：'}{formatEventType(alert.eventType)}</span>
                    <span className="text-xs text-secondary">{new Date(alert.createdAt).toLocaleTimeString()}</span>
                  </div>
                  <h4 className="mb-xs">{alert.session.student.name} ({alert.session.student.studentId})</h4>
                  <p className="text-sm text-secondary">{role === 'teacher' ? `${t('cheat.exam')}: ` : '考卷：'}{alert.session.exam.title}</p>
                </div>
                <div className="card-actions">
                  <button
                    className="btn btn-secondary btn-sm"
                    disabled={resolvingIds.has(alert.id)}
                    onClick={() => handleResolve(alert.id, 'unlock')}
                  >{resolvingIds.has(alert.id) ? (role === 'teacher' ? t('cheat.processing') : '處理中') : (role === 'teacher' ? t('cheat.unlock') : '解除封鎖並恢復考試')}</button>
                  <button
                    className="btn btn-danger btn-sm"
                    disabled={resolvingIds.has(alert.id)}
                    onClick={() => handleResolve(alert.id, 'terminate')}
                  >{role === 'teacher' ? t('cheat.terminate') : '強制結束考試'}</button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="mt-xl">
        <div className="mb-md">
          <h4>{role === 'teacher' ? 'Recent Records' : '最近已處理／警告紀錄'}</h4>
          <p className="text-secondary text-sm">
            {role === 'teacher' ? 'Includes warnings, unlocked records, and terminated exams.' : '包含警告、已解鎖、已強制結束的紀錄，避免處理後看不到原因。'}
          </p>
        </div>
        {recentAlerts.length === 0 ? (
          <div className="card text-center py-xl">
            <p className="text-secondary">{role === 'teacher' ? 'No recent records' : '目前沒有最近紀錄'}</p>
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
                          {role === 'teacher' ? 'Handled by' : '處理者'}：{alert.resolver.name || alert.resolver.email}
                        </div>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default AntiCheatMonitor;
