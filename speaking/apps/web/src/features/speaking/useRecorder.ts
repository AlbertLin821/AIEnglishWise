import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api, ApiError } from '../../lib/api';
import { getRecording, uploadRecording, type RecordingStatus } from '../../lib/speakingApi';
import { clearDraft, loadDraft, saveDraft } from './draftStore';
import { decodeAudio, wav } from './audioSegments';
import { flushRunEvents, forgetRun, getRun, readRunId, rememberRun, sendRunEvent, type Run, type RunContext, type TurnRole } from './recordingRun';

export type RecorderStatus = 'idle' | 'requesting' | 'recording' | 'paused' | 'suspended' | 'blocked' | 'recorded' | 'interrupted' | 'error';
export interface UseRecorderOptions { draftKey: string; maxSeconds?: number; context?: RunContext }
export interface Recorder {
  status: RecorderStatus; error: string | null; elapsed: number; analyser: AnalyserNode | null;
  blob: Blob | null; url: string | null; audioBuffer: AudioBuffer | null; restored: boolean;
  run: Run | null; syncing: boolean; start: () => Promise<void>; stop: () => void; reset: () => void;
  uploaded: RecordingStatus | null;
  quota: Run['quota'] | null;
  discardDraft: () => void; setTurn: (role: TurnRole) => Promise<boolean>; submit: () => Promise<RecordingStatus>;
  captureSegment: (fromMs: number) => Promise<{ blob: Blob; audioEndMs: number }>;
}
function mimeType() { return ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find((type) => MediaRecorder.isTypeSupported(type)); }

export function useRecorder({ draftKey, maxSeconds, context }: UseRecorderOptions): Recorder {
  const { t } = useTranslation();
  const [status, setStatus] = useState<RecorderStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [audioBuffer, setAudioBuffer] = useState<AudioBuffer | null>(null);
  const [restored, setRestored] = useState(false);
  const [run, setRun] = useState<Run | null>(null);
  const [quota, setQuota] = useState<Run['quota'] | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [uploaded, setUploaded] = useState<RecordingStatus | null>(null);
  const media = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const audio = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const chunks = useRef<Blob[]>([]);
  const prefix = useRef<Blob | null>(null);
  const persistence = useRef<Promise<void>>(Promise.resolve());
  const unlock = useRef<(() => void) | null>(null);
  const urlRef = useRef<string | null>(null);
  const runRef = useRef<Run | null>(null);
  const generation = useRef(0);
  const activeSince = useRef<number | null>(null);
  const usedMs = useRef(0);
  const peak = useRef(0);
  const interrupted = useRef(false);
  const stopping = useRef(false);
  const starting = useRef(false);
  const pendingStop = useRef<Promise<void> | null>(null);
  const ctx = useRef(context); ctx.current = context;
  const limit = useRef(maxSeconds); limit.current = maxSeconds;
  const updateRun = useCallback((value: Run) => { runRef.current = value; setRun(value); setQuota(value.quota); }, []);
  const timeUsed = () => usedMs.current + (activeSince.current === null ? 0 : performance.now() - activeSince.current);
  const pauseClock = () => { usedMs.current = timeUsed(); activeSince.current = null; };
  const release = useCallback(() => {
    unlock.current?.(); unlock.current = null;
    stream.current?.getTracks().forEach((track) => { track.onended = null; track.stop(); }); stream.current = null;
    void audio.current?.close().catch(() => undefined); audio.current = null; analyserRef.current = null; setAnalyser(null);
  }, []);
  const showBlob = useCallback((value: Blob, token: number) => {
    if (token !== generation.current) return;
    setBlob(value); if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = URL.createObjectURL(value); setUrl(urlRef.current);
    if (!value.size) return;
    void (async () => {
      const decoder = new AudioContext();
      try { const decoded = await decoder.decodeAudioData(await value.arrayBuffer()); if (token === generation.current) { setAudioBuffer(decoded); if (!ctx.current) setElapsed(decoded.duration); } }
      catch { /* Keep the original audio when waveform decoding fails. */ }
      finally { await decoder.close().catch(() => undefined); }
    })();
  }, []);
  const persistLocal = useCallback((value: Blob, token: number) => {
    void saveDraft(draftKey, value).then(saved => { if (!saved && token === generation.current && !interrupted.current && runRef.current?.status !== 'RECEIVED') setError(t('history.localSaveFailed')); });
  }, [draftKey, t]);

  useEffect(() => {
    const token = ++generation.current;
    media.current = null; usedMs.current = 0; activeSince.current = null;
    setStatus('idle'); setError(null); setElapsed(0); setBlob(null); setAudioBuffer(null); setRestored(false); setRun(null); runRef.current = null;
    setQuota(null);
    setUploaded(null);
    const current = ctx.current;
    if (current) void api.get<Run['quota']>(`/recording-runs/tasks/${current.taskId}/quota?questionIndex=${current.questionIndex}&mode=${current.mode}${current.sessionId ? `&sessionId=${current.sessionId}` : ''}`).then(value => { if (token === generation.current) setQuota(value); }).catch(() => undefined);
    if (urlRef.current) URL.revokeObjectURL(urlRef.current); urlRef.current = null; setUrl(null);
    void (async () => {
      const draft = await loadDraft(draftKey);
      const runId = readRunId(draftKey);
      if (token !== generation.current) return;
      if (draft) { showBlob(draft, token); setRestored(true); setStatus('recorded'); }
      if (runId && ctx.current) {
        try {
          if (navigator.locks && (await navigator.locks.query()).held?.some(lock => lock.name === `outwise-recorder:${draftKey}`)) {
            updateRun(await getRun(runId)); setStatus('blocked'); setError(t('recording.otherTab')); return;
          }
          let saved = await flushRunEvents(runId);
          if (token !== generation.current) return;
          if (saved.status === 'RECORDING') {
            const checkpoint = JSON.parse(localStorage.getItem(`recording-checkpoint:${draftKey}`) ?? 'null') as { usedMs: number; peak: number } | null;
            saved = await sendRunEvent(runId, draft && checkpoint ? { id: crypto.randomUUID(), kind: 'SUSPEND', durationMs: Math.max(saved.studentMs, checkpoint.usedMs), signalPeak: checkpoint.peak } : { id: crypto.randomUUID(), kind: 'DEVICE', evidence: 'unknown' });
          }
          if (token !== generation.current) return;
          updateRun(saved); usedMs.current = saved.durationMs || saved.studentMs; setElapsed(usedMs.current / 1000);
          if (saved.status === 'RECEIVED' && saved.recording) {
            const received = await getRecording(saved.recording.id);
            if (token !== generation.current) return;
            setUploaded(received);
            if (!draft) {
              const audioBlob = await api.blob(`/recordings/${received.id}/audio`);
              if (token !== generation.current) return;
              showBlob(audioBlob, token); setStatus('recorded'); setRestored(true);
            }
          }
          if (['INTERRUPTED', 'REVIEW_REQUIRED'].includes(saved.status)) setStatus('interrupted');
          if (saved.status === 'SUSPENDED' && draft) setStatus('suspended');
        } catch { if (token === generation.current) setError(t('recording.syncPending')); }
      }
    })();
    return () => {
      generation.current++;
      if (media.current && media.current.state !== 'inactive') {
        pauseClock();
        const recorder = media.current, oldPrefix = prefix.current, savedChunks = chunks.current, id = runRef.current?.id, durationMs = Math.round(timeUsed()), signalPeak = peak.current, closeLock = unlock.current;
        unlock.current = null;
        recorder.onerror = null;
        recorder.onstop = () => {
          const partial = new Blob(savedChunks, { type: recorder.mimeType });
          persistence.current = persistence.current.then(async () => {
            const saved = oldPrefix ? wav([await decodeAudio(oldPrefix), await decodeAudio(partial)]) : partial;
            if (await saveDraft(draftKey, saved)) {
              localStorage.setItem(`recording-checkpoint:${draftKey}`, JSON.stringify({ usedMs: durationMs, peak: signalPeak }));
              if (id) await sendRunEvent(id, { id: crypto.randomUUID(), kind: 'SUSPEND', durationMs, signalPeak });
            }
          }).catch(() => undefined).finally(() => closeLock?.());
        };
        recorder.stop();
      }
      release();
    };
  }, [draftKey, showBlob, release, updateRun]);

  const deviceInterrupted = useCallback((evidence: 'track-ended' | 'recorder-error') => {
    if (stopping.current || interrupted.current) return;
    interrupted.current = true; pauseClock(); setStatus('interrupted'); setError(t('recording.deviceInterrupted'));
    const id = runRef.current?.id;
    if (id && runRef.current?.status === 'RECORDING') void sendRunEvent(id, { id: crypto.randomUUID(), kind: 'DEVICE', evidence }).then(updateRun).catch(() => setError(t('recording.syncPending')));
    if (media.current?.state !== 'inactive') media.current?.stop();
    release();
  }, [release, t, updateRun]);

  const start = useCallback(async () => {
    if (starting.current || media.current?.state === 'recording' || media.current?.state === 'paused') return;
    starting.current = true; stopping.current = false; interrupted.current = false;
    setStatus('requesting'); setError(null);
    const token = ++generation.current;
    let authorised: Run | null = null;
    try {
      if (navigator.locks) {
        const acquired = await new Promise<boolean>(resolve => {
          void navigator.locks.request(`outwise-recorder:${draftKey}`, { ifAvailable: true }, async lock => {
            if (!lock) { resolve(false); return; }
            await new Promise<void>(done => { unlock.current = done; resolve(true); });
          }).catch(() => resolve(false));
        });
        if (!acquired) throw new Error(t('recording.otherTab'));
      }
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') throw new Error(t('recording.unsupported'));
      const input = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      if (token !== generation.current) { input.getTracks().forEach((track) => track.stop()); return; }
      stream.current = input;
      if (!input.getAudioTracks().some((track) => track.readyState === 'live')) throw new Error(t('recording.deviceInterrupted'));
      if (ctx.current) {
        const priorId = readRunId(draftKey);
        const prior = priorId ? await getRun(priorId).catch(() => null) : null;
        if (prior && ['STOPPED', 'UPLOADING', 'RECORDING'].includes(prior.status)) throw new Error(t('recording.notReady'));
        const id = prior && ['RESERVED', 'SUSPENDED'].includes(prior.status) ? prior.id : crypto.randomUUID(); rememberRun(draftKey, id);
        authorised = prior?.status === 'SUSPENDED' ? prior : await api.post<Run>('/recording-runs', { id, ...ctx.current }); updateRun(authorised);
      }
      if (token !== generation.current) { input.getTracks().forEach((track) => track.stop()); return; }
      const audioContext = new AudioContext(); audio.current = audioContext; await audioContext.resume();
      const node = audioContext.createAnalyser(); node.fftSize = 1024;
      audioContext.createMediaStreamSource(input).connect(node); analyserRef.current = node; setAnalyser(node);
      const type = mimeType(); const recorder = new MediaRecorder(input, type ? { mimeType: type } : undefined); media.current = recorder;
      const resuming = authorised?.status === 'SUSPENDED';
      prefix.current = resuming ? await loadDraft(draftKey) : null;
      if (resuming && !prefix.current) throw new Error(t('recording.noAudio'));
      chunks.current = []; peak.current = resuming ? JSON.parse(localStorage.getItem(`recording-checkpoint:${draftKey}`) ?? '{}').peak ?? 0 : 0; usedMs.current = resuming ? authorised!.studentMs : 0; activeSince.current = performance.now();
      setBlob(null); setUploaded(null); setAudioBuffer(null); setRestored(false); setElapsed(usedMs.current/1000); if (!resuming) await clearDraft(draftKey);
      recorder.ondataavailable = (event) => { if (event.data.size) chunks.current.push(event.data); };
      recorder.onerror = () => deviceInterrupted('recorder-error');
      input.getAudioTracks().forEach((track) => { track.onended = () => deviceInterrupted('track-ended'); });
      recorder.onstop = async () => {
        pauseClock(); if (token !== generation.current) return;
        const stoppedRun = runRef.current, stoppedMs = usedMs.current, stoppedPeak = peak.current, savedPrefix = prefix.current, closeLock = unlock.current;
        unlock.current = null;
        const part = new Blob(chunks.current, { type: recorder.mimeType || 'audio/webm' });
        release();
        let recorded: Blob;
        try { recorded = savedPrefix ? wav([await decodeAudio(savedPrefix), await decodeAudio(part)]) : part; }
        catch { closeLock?.(); setError(t('recording.resumeFailed')); release(); setStatus('error'); return; }
        await persistence.current;
        showBlob(recorded, token); persistLocal(recorded, token); if (token === generation.current) setElapsed(stoppedMs / 1000);
        if (interrupted.current) { closeLock?.(); return; }
        if (token === generation.current) setStatus('recorded');
        const id = stoppedRun?.id;
        if (id) {
          setSyncing(true);
          pendingStop.current = sendRunEvent(id, { id: crypto.randomUUID(), kind: 'STOP', durationMs: Math.round(stoppedMs), signalPeak: stoppedPeak }).then(async stopped => {
            if (token === generation.current) updateRun(stopped);
            const received = await uploadRecording(stopped.attemptId, recorded, stopped.durationMs, stopped.id);
            if (token === generation.current) { setUploaded(received); updateRun(await getRun(id)); setRestored(false); setError(null); }
            await clearDraft(draftKey);
          }).catch(() => { if (token === generation.current) setError(t('recording.syncPending')); }).finally(() => { closeLock?.(); if (token === generation.current) setSyncing(false); });
        } else closeLock?.();
      };
      recorder.start(250);
      if (authorised) {
        const initial = await sendRunEvent(authorised.id, { id: crypto.randomUUID(), kind: resuming ? 'RESUME' : 'START', ...(authorised.budgetMs ? { role: 'WAITING' as const } : {}) });
        updateRun(initial);
        if (initial.budgetMs) { pauseClock(); usedMs.current = initial.studentMs; recorder.pause(); }
      }
      if (interrupted.current) { if (authorised) updateRun(await sendRunEvent(authorised.id, { id: crypto.randomUUID(), kind: 'DEVICE', evidence: 'track-ended' })); return; }
      setStatus(authorised?.budgetMs ? 'paused' : 'recording');
    } catch (caught) {
      if (token !== generation.current) return;
      const current = authorised ? await getRun(authorised.id).catch(() => null) : null;
      if (current?.status === 'RECORDING' || (authorised && !current)) {
        if (current) updateRun(current);
        if (authorised?.budgetMs && current?.role !== 'STUDENT') { pauseClock(); if (media.current?.state === 'recording') media.current.pause(); setStatus('paused'); }
        else setStatus('recording');
        if (!current) setError(t('recording.syncPending'));
      }
      else {
        if (media.current) { media.current.onstop = null; if (media.current.state !== 'inactive') media.current.stop(); }
        if (authorised && current?.status === 'RESERVED') void sendRunEvent(authorised.id, { id: crypto.randomUUID(), kind: 'CANCEL' }).catch(() => undefined);
        release(); setStatus(caught instanceof Error && caught.message === t('recording.otherTab') ? 'blocked' : runRef.current?.status === 'SUSPENDED' ? 'suspended' : 'error');
        const details = caught instanceof ApiError ? caught.details as { code?: string; quota?: Run['quota'] } : null;
        if (details?.quota) setQuota(details.quota);
        setError(caught instanceof DOMException && caught.name === 'NotAllowedError' ? t('recording.permission') : details?.code === 'QUOTA_EXHAUSTED' ? t('recording.exhausted') : caught instanceof TypeError ? t('recording.syncPending') : caught instanceof Error ? caught.message : t('common.error'));
      }
    } finally { starting.current = false; }
  }, [draftKey, deviceInterrupted, release, showBlob, persistLocal, t, updateRun]);

  const stop = useCallback(() => {
    if (!media.current || media.current.state === 'inactive' || stopping.current) return;
    stopping.current = true; pauseClock(); if (limit.current) usedMs.current = Math.min(usedMs.current, limit.current * 1000); media.current.stop();
  }, []);
  useEffect(() => {
    if (status !== 'recording') return;
    let lastSaved = performance.now(); const data = new Float32Array(1024);
    const timer = setInterval(() => {
      const used = timeUsed(); setElapsed(used / 1000);
      analyserRef.current?.getFloatTimeDomainData(data);
      peak.current = Math.max(peak.current, Math.sqrt(data.reduce((sum, sample) => sum + sample * sample, 0) / data.length));
      if (limit.current && used >= limit.current * 1000) stop();
      if (performance.now() - lastSaved >= 3000 && chunks.current.length) {
        lastSaved = performance.now(); const part = new Blob(chunks.current, { type: media.current?.mimeType || 'audio/webm' }), oldPrefix = prefix.current, usedMs = Math.round(used), signalPeak = peak.current;
        persistence.current = persistence.current.then(async () => {
          const saved = oldPrefix ? wav([await decodeAudio(oldPrefix), await decodeAudio(part)]) : part;
          if (await saveDraft(draftKey, saved)) localStorage.setItem(`recording-checkpoint:${draftKey}`, JSON.stringify({ usedMs, peak: signalPeak }));
          else setError(t('history.localSaveFailed'));
        }).catch(() => setError(t('history.localSaveFailed')));
      }
    }, 100);
    return () => clearInterval(timer);
  }, [status, draftKey, stop, persistLocal]);

  const setTurn = useCallback(async (role: TurnRole) => {
    const value = runRef.current;
    if (!value?.budgetMs || !media.current || media.current.state === 'inactive') return false;
    if (media.current.state === 'recording') { pauseClock(); media.current.pause(); }
    setStatus('paused'); setSyncing(true); setError(null);
    try {
      const latest = await flushRunEvents(value.id);
      const result = await sendRunEvent(value.id, { id: crypto.randomUUID(), kind: 'ROLE', role, version: latest.version, durationMs: Math.round(usedMs.current) }); updateRun(result);
      usedMs.current = result.studentMs; setElapsed(result.studentMs / 1000);
      if (role === 'STUDENT' && result.studentMs < result.budgetMs!) { activeSince.current = performance.now(); media.current.resume(); setStatus('recording'); }
      if (result.studentMs >= result.budgetMs!) stop();
      return true;
    } catch { setError(t('recording.turnFailed')); return false; }
    finally { setSyncing(false); }
  }, [stop, t, updateRun]);

  const captureSegment = useCallback(async (fromMs: number) => {
    const recorder = media.current;
    if (!recorder || recorder.state !== 'paused') throw new Error(t('recording.notReady'));
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => { recorder.removeEventListener('dataavailable', done); reject(new Error(t('recording.syncPending'))); }, 3000);
      const done = () => { clearTimeout(timer); resolve(); };
      recorder.addEventListener('dataavailable', done, { once: true }); recorder.requestData();
    });
    const part = new Blob(chunks.current, { type: recorder.mimeType });
    const whole = prefix.current ? wav([await decodeAudio(prefix.current), await decodeAudio(part)]) : part;
    if (!await saveDraft(draftKey, whole)) throw new Error(t('history.localSaveFailed'));
    const decoded = await decodeAudio(whole);
    return { blob: wav([decoded], fromMs), audioEndMs: Math.round(decoded.duration*1000) };
  }, [draftKey, t]);
  const submit = useCallback(async () => {
    if (!blob) throw new Error(t('recording.noAudio'));
    const id = runRef.current?.id ?? readRunId(draftKey);
    if (!id) throw new Error(t('recording.legacyDraft'));
    await pendingStop.current; setSyncing(true); setError(null);
    try {
      const current = await flushRunEvents(id); updateRun(current);
      if (current.status === 'RECEIVED' && current.recording) {
        const received = await getRecording(current.recording.id); setUploaded(received); return received;
      }
      if (!['STOPPED', 'UPLOADING', 'RECEIVED'].includes(current.status)) throw new Error(t('recording.notReady'));
      const uploaded = await uploadRecording(current.attemptId, blob, current.durationMs, current.id);
      updateRun(await getRun(id)); setUploaded(uploaded); await clearDraft(draftKey); setRestored(false); return uploaded;
    } finally { setSyncing(false); }
  }, [blob, draftKey, t, updateRun]);
  const reset = useCallback(() => {
    if (status === 'blocked') return;
    if (media.current && media.current.state !== 'inactive') return;
    generation.current++; release(); setStatus('idle'); setBlob(null); setAudioBuffer(null); setElapsed(0); setError(null); setRestored(false);
    setUploaded(null);
    runRef.current = null;
    setRun(null);
    if (urlRef.current) URL.revokeObjectURL(urlRef.current); urlRef.current = null; setUrl(null);
    void clearDraft(draftKey); forgetRun(draftKey);
  }, [draftKey, release, status]);
  const discardDraft = useCallback(() => { void clearDraft(draftKey); setRestored(false); }, [draftKey]);
  return { status, error, elapsed, analyser, blob, url, audioBuffer, restored, run, quota, syncing, uploaded, start, stop, reset, discardDraft, setTurn, submit, captureSegment };
}
