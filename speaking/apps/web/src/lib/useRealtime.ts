import { useEffect } from 'react';

import { io, type Socket } from 'socket.io-client';

import { getAccessToken } from './api';
import { useSession } from './session';

export interface RealtimeEvents {
  'transcript:ready': (payload: {
    recordingId: string;
    text: string;
    segments: Array<{ start: number; end: number; text: string; confidence: number | null }>;
    provider: string;
  }) => void;
  'score:ready': (payload: {
    recordingId: string;
    attemptId: string;
    overall: number;
    dimensions: Record<string, number>;
    strengths: string[];
    improvements: string[];
    provider: string;
  }) => void;
  'score:failed': (payload: { recordingId: string; message: string }) => void;
}

type EventName = keyof RealtimeEvents;

/**
 * 整個 App 共用一條 Socket.IO 連線。
 * React StrictMode 會重跑一次 effect，若每次都新建並立刻關閉連線，
 * 會出現「WebSocket is closed before the connection is established」的警告。
 */
let sharedSocket: Socket | null = null;
let sharedToken: string | null = null;

function getSocket(token: string): Socket {
  if (sharedSocket && sharedToken === token) {
    return sharedSocket;
  }

  sharedSocket?.close();
  sharedToken = token;
  sharedSocket = io('/ws', {
    path: `${import.meta.env.BASE_URL}socket.io/`,
    auth: { token },
    transports: ['websocket', 'polling'],
  });

  return sharedSocket;
}

/**
 * 即時連線。
 * 評分完成時後端會推 transcript:ready 與 score:ready，
 * 頁面據此更新逐字稿與評分面板。
 */
export function useRealtime(handlers: Partial<RealtimeEvents>): void {
  // The token arrives after the first paint on a fresh load; connecting waits for it.
  useSession((state) => state.confirmed);
  useEffect(() => {
    const token = getAccessToken();
    if (!token) return;

    const socket = getSocket(token);
    const entries = Object.entries(handlers) as Array<[EventName, (payload: never) => void]>;

    for (const [event, handler] of entries) {
      socket.on(event, handler as never);
    }

    return () => {
      for (const [event, handler] of entries) {
        socket.off(event, handler as never);
      }
    };
  });
}
