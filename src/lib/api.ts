import { isSupabaseConfigured } from './supabase';
import { supabaseApiFetch } from './supabaseApi';

export function assetUrl(path: string): string {
  const clean = path.replace(/^\/+/, '');
  const base =
    typeof window !== 'undefined' && window.location.pathname.startsWith('/members-erp')
      ? '/members-erp/'
      : import.meta.env.BASE_URL || '/';
  return `${base}${clean}`;
}

export class ApiError extends Error {
  status: number;
  data?: Record<string, unknown>;
  constructor(message: string, status: number, data?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

export async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  if (isSupabaseConfigured && url.startsWith('/api/')) {
    return supabaseApiFetch<T>(url, options);
  }
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const headers: Record<string, string> = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...((options.headers as Record<string, string>) || {}),
  };

  const res = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });

  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = {};
  }

  if (!res.ok) {
    if (res.status === 401 && !url.includes('/api/auth/login') && !url.includes('/api/auth/session')) {
      window.dispatchEvent(new CustomEvent('nkw:auth-expired'));
    }
    throw new ApiError(
      String(json.error || `Request failed with status ${res.status}`),
      res.status,
      json
    );
  }
  return json as T;
}
