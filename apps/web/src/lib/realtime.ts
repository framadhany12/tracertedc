import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { io, Socket } from 'socket.io-client';
import { getAccessToken } from './api';
import { useAuth } from './auth';

let socket: Socket | null = null;

export const getSocket = () => socket;

/**
 * Event server hanya memicu muat ulang data lewat API; isi data tidak pernah diambil dari event.
 * Bila socket putus, halaman tetap benar karena query punya interval refetch sendiri.
 */
export function useRealtime() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!user) return;
    const s = io({ path: '/api/v1/socket', auth: (cb) => cb({ token: getAccessToken() }), transports: ['websocket'] });
    socket = s;
    const inv = (...keys: unknown[][]) => keys.forEach((queryKey) => queryClient.invalidateQueries({ queryKey }));
    s.on('notification:new', () => inv(['notifications'], ['nav-counts']));
    s.on('application:status', () => inv(['applications'], ['job'], ['nav-counts']));
    s.on('application:new', () => inv(['employer-jobs'], ['applicants'], ['nav-counts']));
    s.on('message:new', (p: { conversationId: string }) => inv(['conversations'], ['messages', p.conversationId]));
    s.on('message:read', (p: { conversationId: string }) => inv(['messages', p.conversationId]));
    s.on('import:progress', (p: { batchId: string }) => inv(['import-batch', p.batchId], ['import-batches']));
    s.on('export:ready', () => inv(['exports']));
    s.on('tracer:progress', (p: { periodId: string }) => inv(['monitoring', p.periodId]));
    return () => {
      s.disconnect();
      socket = null;
    };
  }, [user?.id, queryClient]);
}

export function useWatchPeriod(periodId: string | undefined) {
  useEffect(() => {
    if (!periodId) return;
    const s = getSocket();
    const join = () => s?.emit('monitoring:watch', periodId);
    join();
    s?.on('connect', join);
    return () => {
      s?.off('connect', join);
    };
  }, [periodId]);
}
