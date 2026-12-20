import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch } from './api';
import { isSupabaseConfigured, supabase } from './supabase';

const SUPER_ADMIN_PERMISSIONS = [
  'dashboard:view', 'dashboard:export',
  'members:view', 'members:create', 'members:edit', 'members:delete', 'members:approve', 'members:export',
  'registration:view', 'registration:create', 'registration:edit', 'registration:approve', 'registration:export', 'registration:manage',
  'documents_qr:view', 'documents_qr:create', 'documents_qr:edit', 'documents_qr:delete', 'documents_qr:approve', 'documents_qr:export',
  'officers:view', 'officers:create', 'officers:edit', 'officers:export',
  'finance:view', 'finance:create', 'finance:edit', 'finance:approve', 'finance:export', 'finance:manage',
  'sms:view', 'sms:create', 'sms:approve', 'sms:export',
  'system:view', 'system:edit', 'system:manage', 'system:export',
];

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
  email: string | null;
  roleId: string;
  roleName: string;
  roleSlug: string;
  officerId: string | null;
  officerCode: string | null;
  designation: string | null;
  photoPath: string | null;
  permissions: string[];
}

interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (username: string, password: string, rememberWorkstation?: boolean) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshMe: () => Promise<void>;
  hasPermission: (code: string) => boolean;
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const notify = useCallback((type: 'success' | 'error' | 'info', message: string) => {
    const id = Math.random().toString(36).slice(2);
    setToasts((prev) => [...prev.slice(-2), { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3500);
  }, []);

  const refreshMe = useCallback(async () => {
    try {
      if (isSupabaseConfigured && supabase) {
        const { data: sessData } = await supabase.auth.getSession();
        const sbUser = sessData?.session?.user;
        if (!sbUser) {
          setUser(null);
          return;
        }
        const { data: profile } = await supabase
          .from('user_profiles')
          .select('username, display_name, email, role_slug, is_active')
          .eq('id', sbUser.id)
          .maybeSingle();
        setUser({
          id: sbUser.id,
          username: profile?.username || sbUser.user_metadata?.username || sbUser.email || 'admin',
          displayName: profile?.display_name || sbUser.user_metadata?.display_name || 'Shamil Dev',
          email: profile?.email || sbUser.email || null,
          roleId: 'super-admin',
          roleName: 'Super Administrator',
          roleSlug: profile?.role_slug || 'super-admin',
          officerId: null,
          officerCode: profile?.username || 'OFF-NKW-001',
          designation: 'Super Administrator',
          photoPath: null,
          permissions: SUPER_ADMIN_PERMISSIONS,
        });
        return;
      }
      const data = await apiFetch<{ user: AuthUser | null }>('/api/auth/session');
      setUser(data.user);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshMe();
    const handleExpired = () => {
      setUser(null);
      notify('info', 'Session expired. Please sign in again.');
    };
    window.addEventListener('nkw:auth-expired', handleExpired);
    return () => window.removeEventListener('nkw:auth-expired', handleExpired);
  }, [refreshMe, notify]);

  const login = async (username: string, password: string, rememberWorkstation = true) => {
    if (isSupabaseConfigured && supabase) {
      const trimmed = username.trim();
      const email =
        trimmed.includes('@')
          ? trimmed
          : trimmed.toUpperCase() === 'OFF-NKW-001'
          ? 'admin@nikaweriyacoop.lk'
          : `${trimmed.toLowerCase()}@nikaweriyacoop.lk`;
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error || !data.user) {
        throw new Error(error?.message || 'Invalid credentials.');
      }
      await refreshMe();
      const authUser: AuthUser = {
        id: data.user.id,
        username: trimmed,
        displayName: data.user.user_metadata?.display_name || 'Shamil Dev',
        email: data.user.email || email,
        roleId: 'super-admin',
        roleName: 'Super Administrator',
        roleSlug: 'super-admin',
        officerId: null,
        officerCode: trimmed,
        designation: 'Super Administrator',
        photoPath: null,
        permissions: SUPER_ADMIN_PERMISSIONS,
      };
      setUser(authUser);
      return authUser;
    }
    const data = await apiFetch<{ user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password, rememberWorkstation }),
    });
    setUser(data.user);
    return data.user;
  };

  const logout = async () => {
    try {
      if (isSupabaseConfigured && supabase) {
        await supabase.auth.signOut();
      } else {
        await apiFetch('/api/auth/logout', { method: 'POST' });
      }
    } finally {
      setUser(null);
    }
  };

  const hasPermission = useCallback(
    (code: string) => {
      if (!user) return false;
      return user.permissions.includes(code);
    },
    [user]
  );

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, refreshMe, hasPermission, notify }}>
      {children}
      {/* Toast Notifications */}
      <div className="fixed bottom-20 lg:bottom-6 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className={`pointer-events-auto rounded-lg border px-4 py-3 shadow-lg flex items-start gap-2.5 text-body-sm ${
              t.type === 'success'
                ? 'bg-success-container border-success text-on-success-container'
                : t.type === 'error'
                ? 'bg-light-error-container border-light-error text-light-on-error-container'
                : 'bg-soft-gold-tint border-soft-gold text-on-soft-gold-tint'
            }`}
          >
            <span className="material-symbols-outlined text-title-md shrink-0">
              {t.type === 'success' ? 'check_circle' : t.type === 'error' ? 'error' : 'info'}
            </span>
            <span className="font-label text-label-md flex-1">{t.message}</span>
            <button
              type="button"
              onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
              className="opacity-70 hover:opacity-100"
              aria-label="Dismiss notification"
            >
              <span className="material-symbols-outlined text-body-md">close</span>
            </button>
          </div>
        ))}
      </div>
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
