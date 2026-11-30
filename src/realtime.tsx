import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { io, type Socket } from 'socket.io-client';
import { useQueryClient } from '@tanstack/react-query';
import NetInfo from '@react-native-community/netinfo';
import { API_URL } from './config';
import { getAccessToken } from './api/client';
import { useAuth } from './auth/AuthContext';
import { outbox } from './offline/db';

const Ctx = createContext<{ socket: Socket | null; online: boolean }>({ socket: null, online: true });

export function RealtimeProvider({ children }: { children: ReactNode }) {
  const { user, mfaSetupRequired } = useAuth();
  const [socket, setSocket] = useState<Socket | null>(null);
  const [online, setOnline] = useState(true);
  const qc = useQueryClient();

  // Flush the offline outbox whenever connectivity returns.
  useEffect(() => NetInfo.addEventListener((s) => {
    const on = !!s.isConnected && s.isInternetReachable !== false;
    setOnline(on);
    if (on && user) void outbox.flush().then((n) => { if (n) void qc.invalidateQueries({ queryKey: ['messages'] }); });
  }), [user, qc]);

  useEffect(() => {
    if (!user || mfaSetupRequired) return;
    const s = io(API_URL, { path: '/realtime', transports: ['websocket'], auth: (cb) => cb({ token: getAccessToken() }) });
    s.on('queue:updated', () => void qc.invalidateQueries({ queryKey: ['queue'] }));
    s.on('encounter:updated', (e: { id: string }) => { void qc.invalidateQueries({ queryKey: ['encounter', e.id] }); void qc.invalidateQueries({ queryKey: ['encounters'] }); });
    s.on('notification:new', () => void qc.invalidateQueries({ queryKey: ['notifications'] }));
    setSocket(s);
    return () => { s.disconnect(); setSocket(null); };
  }, [user, mfaSetupRequired, qc]);

  return <Ctx.Provider value={{ socket, online }}>{children}</Ctx.Provider>;
}

export const useRealtime = () => useContext(Ctx);
