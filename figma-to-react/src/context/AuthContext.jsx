import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { getToken, setToken } from '../api/axios';
import * as authApi from '../api/authService';
import { endSession, setCurrentUser, startSession, USER_UPDATED_EVENT, getCurrentUser } from '../utils/ticketState';

const ACTIVITY_EVENTS = ['mousedown', 'keydown', 'touchstart', 'scroll'];

const AuthContext = createContext(null);

export const homeForRole = (role) => (role === 'admin' ? '/admin' : role === 'worker' ? '/worker' : '/citizen');

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(Boolean(getToken()));
  const [timedOut, setTimedOut] = useState(false);
  // True when the saved session couldn't be checked because the server was unreachable
  const [connectionError, setConnectionError] = useState(false);
  const [restoreAttempt, setRestoreAttempt] = useState(0);

  // Restore session on page refresh
  useEffect(() => {
    if (!getToken()) return;
    let cancelled = false;
    (async () => {
      try {
        const me = await authApi.getMe();
        if (cancelled) return;
        await startSession(me);
        setUser(me);
        setConnectionError(false);
      } catch (err) {
        if (cancelled) return;
        // Only a real "no longer valid" answer ends the session. A network outage keeps the
        // saved login so the user can retry instead of being signed out.
        if (err?.response) endSession();
        else setConnectionError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [restoreAttempt]);

  const retryConnection = useCallback(() => {
    setLoading(true);
    setConnectionError(false);
    setRestoreAttempt((n) => n + 1);
  }, []);

  // Keep React state in sync when the store updates the user (e.g. preferences)
  useEffect(() => {
    const sync = () => setUser(getCurrentUser());
    window.addEventListener(USER_UPDATED_EVENT, sync);
    return () => window.removeEventListener(USER_UPDATED_EVENT, sync);
  }, []);

  const login = useCallback(async (email, password, role, remember = true) => {
    const { token, user: loggedIn } = await authApi.login(email, password, role);
    setToken(token, remember);
    setTimedOut(false);
    await startSession(loggedIn);
    setUser(loggedIn);
    return loggedIn;
  }, []);

  const register = useCallback(async (payload) => {
    const data = await authApi.register(payload);
    if (data.token) {
      setToken(data.token, true);
      await startSession(data.user);
      setUser(data.user);
    }
    return data;
  }, []);

  const logout = useCallback(() => {
    endSession();
    setConnectionError(false);
    setUser(null);
  }, []);

  const updateUser = useCallback((next) => {
    setCurrentUser(next);
    setUser(next);
  }, []);

  // Auto sign-out after the inactivity period chosen in Settings → Security (15 / 30 / 60 minutes)
  const timeoutMinutes = Number(user?.preferences?.security?.sessionTimeout) || 0;
  useEffect(() => {
    if (!user || !timeoutMinutes) return undefined;
    let timer;
    const reset = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        endSession();
        setUser(null);
        setTimedOut(true);
      }, timeoutMinutes * 60 * 1000);
    };
    reset();
    ACTIVITY_EVENTS.forEach((ev) => window.addEventListener(ev, reset, { passive: true }));
    return () => {
      clearTimeout(timer);
      ACTIVITY_EVENTS.forEach((ev) => window.removeEventListener(ev, reset));
    };
  }, [user, timeoutMinutes]);

  return (
    <AuthContext.Provider value={{ user, role: user?.role || null, loading, timedOut, connectionError, retryConnection, login, register, logout, updateUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
};
