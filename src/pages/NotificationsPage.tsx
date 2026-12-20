import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../lib/api';
import { useAuth } from '../lib/auth';
import { EmptyState, LoadingState } from '../components/ui';

interface NotifItem {
  id: string;
  category: string;
  priority: string;
  title: string;
  message: string;
  linkUrl: string | null;
  isRead: boolean;
  createdAt: string;
}

export function NotificationsPage() {
  const { notify } = useAuth();
  const [items, setItems] = useState<NotifItem[]>([]);
  const [category, setCategory] = useState('ALL');
  const [prefs, setPrefs] = useState({ approvalAlerts: true, smsAlerts: true, systemAlerts: true });
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{
        items: NotifItem[];
        preferences: { approvalAlerts: boolean; smsAlerts: boolean; systemAlerts: boolean };
      }>(`/api/notifications?category=${category}`);
      setItems(res.items);
      setPrefs(res.preferences);
    } catch (e: unknown) {
      notify('error', e instanceof Error ? e.message : 'Failed to load notifications');
    } finally {
      setLoading(false);
    }
  }, [category, notify]);

  useEffect(() => {
    load();
  }, [load]);

  const markRead = async (id: string) => {
    await apiFetch(`/api/notifications/${id}/read`, { method: 'PATCH' });
    await load();
  };

  const markAllRead = async () => {
    await apiFetch('/api/notifications/mark-all-read', { method: 'POST' });
    notify('success', 'All notifications marked as read.');
    await load();
  };

  const savePrefs = async (next: typeof prefs) => {
    setPrefs(next);
    await apiFetch('/api/notifications/preferences', { method: 'PUT', body: JSON.stringify(next) });
    notify('success', 'Notification preferences saved.');
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-body-sm text-light-on-surface-variant">
            <Link to="/dashboard" className="hover:text-light-primary">Dashboard</Link>
            <span>/</span>
            <span className="text-light-on-surface font-label">Notification Centre</span>
          </nav>
          <h1 className="font-headline text-headline-lg text-light-on-surface">Unified Notification Centre</h1>
        </div>
        <button
          type="button"
          onClick={markAllRead}
          className="px-4 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface-container font-label text-label-md"
        >
          Mark All as Read
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {['ALL', 'APPROVAL', 'SMS', 'SYSTEM'].map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCategory(c)}
            className={`px-3.5 py-1.5 rounded font-label text-label-md border ${
              category === c
                ? 'bg-light-primary text-light-on-primary border-light-primary'
                : 'bg-light-surface-container-lowest border-light-outline-variant text-light-on-surface-variant'
            }`}
          >
            {c === 'ALL' ? 'All Notifications' : c}
          </button>
        ))}
      </div>

      {loading ? (
        <LoadingState label="Loading notifications..." />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 flex flex-col gap-3">
            {items.length === 0 ? (
              <EmptyState icon="notifications" title="No notifications" description="You are all caught up on cooperative alerts." />
            ) : (
              items.map((n) => (
                <article
                  key={n.id}
                  className={`rounded-lg border p-4 flex flex-wrap items-start justify-between gap-3 ${
                    n.isRead
                      ? 'bg-light-surface-container-lowest border-light-outline-variant'
                      : 'bg-soft-gold-tint/40 border-soft-gold'
                  }`}
                >
                  <div className="flex flex-col gap-1 flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-full font-label text-label-sm ${
                          n.priority === 'HIGH'
                            ? 'bg-light-primary text-light-on-primary'
                            : 'bg-light-surface-container text-light-on-surface-variant'
                        }`}
                      >
                        {n.category}
                      </span>
                      {!n.isRead && <span className="w-2 h-2 rounded-full bg-light-primary" title="Unread" />}
                      <span className="font-mono text-body-sm text-light-on-surface-variant">
                        {new Date(n.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <h2 className="font-headline text-title-md text-light-on-surface">{n.title}</h2>
                    <p className="font-body text-body-sm text-light-on-surface-variant">{n.message}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {n.linkUrl && (
                      <Link
                        to={n.linkUrl}
                        className="px-3 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-sm"
                      >
                        Open
                      </Link>
                    )}
                    {!n.isRead && (
                      <button
                        type="button"
                        onClick={() => markRead(n.id)}
                        className="px-3 py-1.5 rounded border border-light-outline-variant bg-white font-label text-label-sm"
                      >
                        Mark Read
                      </button>
                    )}
                  </div>
                </article>
              ))
            )}
          </div>

          <aside className="lg:col-span-4 bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-5 h-fit flex flex-col gap-3">
            <h2 className="font-headline text-title-md text-light-on-surface">In-App Notification Preferences</h2>
            <label className="flex items-center justify-between gap-2 py-1.5">
              <span className="font-body text-body-md">Approval &amp; Recommendation Alerts</span>
              <input
                type="checkbox"
                checked={prefs.approvalAlerts}
                onChange={(e) => savePrefs({ ...prefs, approvalAlerts: e.target.checked })}
                className="rounded text-light-primary"
              />
            </label>
            <label className="flex items-center justify-between gap-2 py-1.5">
              <span className="font-body text-body-md">SMS Gateway &amp; Campaign Alerts</span>
              <input
                type="checkbox"
                checked={prefs.smsAlerts}
                onChange={(e) => savePrefs({ ...prefs, smsAlerts: e.target.checked })}
                className="rounded text-light-primary"
              />
            </label>
            <label className="flex items-center justify-between gap-2 py-1.5">
              <span className="font-body text-body-md">System &amp; Backup Notices</span>
              <input
                type="checkbox"
                checked={prefs.systemAlerts}
                onChange={(e) => savePrefs({ ...prefs, systemAlerts: e.target.checked })}
                className="rounded text-light-primary"
              />
            </label>
          </aside>
        </div>
      )}
    </div>
  );
}
