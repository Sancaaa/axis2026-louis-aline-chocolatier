import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch, getAdminToken, setAdminToken } from '../lib/api';

export interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: string;
}

interface AuthContextValue {
  user: AdminUser | null;
  checking: boolean;
  login: (email: string, password: string) => Promise<void>;
  ensureSession: (role?: 'owner' | 'kitchen') => Promise<AdminUser | null>;
  switchRole: (role: 'owner' | 'kitchen') => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AdminUser | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    const token = getAdminToken();
    if (!token) {
      setChecking(false);
      return;
    }
    apiFetch<{ user: AdminUser }>('/api/admin/auth/me', { admin: true })
      .then((res) => setUser(res.user))
      .catch(() => {
        setAdminToken(null);
        setUser(null);
      })
      .finally(() => setChecking(false));
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const res = await apiFetch<{ token: string; user: AdminUser }>('/api/admin/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setAdminToken(res.token);
    setUser(res.user);
  }, []);

  const ensureSession = useCallback(async (role: 'owner' | 'kitchen' = 'owner') => {
    const res = await apiFetch<{ token: string; user: AdminUser }>('/api/admin/auth/session', {
      method: 'POST',
      body: JSON.stringify({ role }),
    });
    setAdminToken(res.token);
    setUser(res.user);
    return res.user;
  }, []);

  const switchRole = useCallback(async (role: 'owner' | 'kitchen') => {
    const res = await apiFetch<{ token: string; user: AdminUser }>('/api/admin/auth/session', {
      method: 'POST',
      body: JSON.stringify({ role }),
    });
    setAdminToken(res.token);
    setUser(res.user);
  }, []);

  const logout = useCallback(() => {
    setAdminToken(null);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, checking, login, ensureSession, switchRole, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
