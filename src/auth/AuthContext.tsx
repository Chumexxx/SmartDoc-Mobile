import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { clearSession, onSessionChange, refreshSession, saveSession, type SessionPayload } from '../api/http';
import type { Me } from '../types/api';
import { meService } from '../services/me.service';
import { authService } from '../services/auth.service';
import { cache } from '../offline/db';
import { registerForPush, unregisterPush } from '../push';
import i18n from '../i18n';
import { setMonitoringUser } from '../monitoring/sentry';

interface AuthState {
  user: Me | null;
  ready: boolean;
  mfaSetupRequired: boolean;
  applySession: (s: SessionPayload) => Promise<void>;
  reloadUser: () => Promise<void>;
  signOut: () => Promise<void>;
}
const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Me | null>(null);
  const [mfaSetupRequired, setMfa] = useState(false);
  const [ready, setReady] = useState(false);
  const qc = useQueryClient();

  const applySession = useCallback(async (s: SessionPayload) => {
    await saveSession(s);
    setUser(s.user);
    setMonitoringUser({ id: s.user.id, role: s.user.role });
    setMfa(s.mfaSetupRequired);
    // Translations are for patients; everyone else uses English (the AI conversation keeps the patient's language).
    void i18n.changeLanguage(s.user.role === 'PATIENT' ? s.user.preferredLanguage : 'en');
    if (!s.mfaSetupRequired) void registerForPush();
  }, []);

  useEffect(() => {
    void refreshSession().then(async (s) => {
      if (s) await applySession(s);
      else {
        // Offline at launch: show cached profile so the patient can still read their history.
        const cached = await cache.get<Me>('me');
        if (cached) setUser(cached);
      }
      setReady(true);
    });
    return onSessionChange((s) => {
      if (s) {
        setUser(s.user);
        setMfa(s.mfaSetupRequired);
      } else {
        setUser(null);
        setMonitoringUser(null);
        qc.clear();
      }
    });
  }, [applySession, qc]);

  useEffect(() => {
    if (user) void cache.set('me', user);
  }, [user]);

  useEffect(() => {
    if (!user) return;
    const id = setInterval(() => void refreshSession(), 13 * 60_000);
    return () => clearInterval(id);
  }, [user]);

  const reloadUser = useCallback(async () => setUser(await meService.me()), []);
  const signOut = useCallback(async () => {
    await unregisterPush();
    await authService.logout().catch(() => undefined);
    await clearSession();
    await cache.clear(); // remove cached health data from the device
    setUser(null);
    setMonitoringUser(null);
    qc.clear();
  }, [qc]);

  const value = useMemo(() => ({ user, ready, mfaSetupRequired, applySession, reloadUser, signOut }), [user, ready, mfaSetupRequired, applySession, reloadUser, signOut]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth outside AuthProvider');
  return c;
}
export function useMe() {
  const { user } = useAuth();
  if (!user) throw new Error('Not signed in');
  return user;
}
