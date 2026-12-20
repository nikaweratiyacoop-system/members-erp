import React, { useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  Bell,
  CheckCircle2,
  Clock,
  Database,
  Download,
  FileText,
  HardDrive,
  History,
  Play,
  Plus,
  RefreshCw,
  Settings,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../lib/auth';

type TabKey =
  | 'dashboard'
  | 'checks'
  | 'errors'
  | 'reminders'
  | 'backups'
  | 'diagnostics'
  | 'history'
  | 'settings';

const STATUS_BADGE: Record<string, string> = {
  HEALTHY: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  PASS: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  WARNING: 'bg-amber-100 text-amber-800 border-amber-200',
  CRITICAL: 'bg-red-100 text-red-800 border-red-200',
  FAIL: 'bg-red-100 text-red-800 border-red-200',
  NOT_CHECKED: 'bg-slate-100 text-slate-600 border-slate-200',
  NOT_TESTED: 'bg-slate-100 text-slate-600 border-slate-200',
};

export const SystemHealthPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = (searchParams.get('tab') as TabKey) || 'dashboard';
  const { hasPermission } = useAuth();
  const canManage = hasPermission('system:manage');

  const [loading, setLoading] = useState(true);
  const [runningCheck, setRunningCheck] = useState(false);
  const [dashboard, setDashboard] = useState<any>(null);
  const [checks, setChecks] = useState<any[]>([]);
  const [errors, setErrors] = useState<any[]>([]);
  const [reminders, setReminders] = useState<any[]>([]);
  const [history, setHistory] = useState<any[]>([]);
  const [reports, setReports] = useState<any[]>([]);
  const [settings, setSettings] = useState<any>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Forms
  const [newReminder, setNewReminder] = useState({
    title: '',
    description: '',
    dueDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
    recurrence: 'MONTHLY',
    priority: 'MEDIUM',
    assignedTo: '',
  });
  const [newHistory, setNewHistory] = useState({ title: '', category: 'MAINTENANCE', description: '' });

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4000);
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [dashRes, chkRes, errRes, remRes, histRes, repRes, setRes] = await Promise.all([
        fetch('/api/health-monitor/dashboard', { credentials: 'include' }),
        fetch('/api/health-monitor/checks', { credentials: 'include' }),
        fetch('/api/health-monitor/errors', { credentials: 'include' }),
        fetch('/api/health-monitor/reminders', { credentials: 'include' }),
        fetch('/api/health-monitor/history', { credentials: 'include' }),
        fetch('/api/health-monitor/reports', { credentials: 'include' }),
        fetch('/api/health-monitor/settings', { credentials: 'include' }),
      ]);
      if (dashRes.ok) setDashboard(await dashRes.json());
      if (chkRes.ok) setChecks((await chkRes.json()).checks || []);
      if (errRes.ok) setErrors((await errRes.json()).errors || []);
      if (remRes.ok) setReminders((await remRes.json()).reminders || []);
      if (histRes.ok) setHistory((await histRes.json()).history || []);
      if (repRes.ok) setReports((await repRes.json()).reports || []);
      if (setRes.ok) setSettings((await setRes.json()).settings || null);
    } catch {
      showToast('error', 'Failed to load system health data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleRunFullCheck = async () => {
    setRunningCheck(true);
    try {
      const res = await fetch('/api/health-monitor/run', {
        method: 'POST',
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok) {
        showToast('error', data.error || 'Diagnostic check failed');
      } else {
        showToast('success', `Full System Check completed: ${data.check?.overallStatus}`);
        await loadAll();
      }
    } catch {
      showToast('error', 'Network error running diagnostic check');
    } finally {
      setRunningCheck(false);
    }
  };

  const handleUpdateErrorStatus = async (id: string, status: string) => {
    try {
      const res = await fetch(`/api/health-monitor/errors/${id}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      if (res.ok) {
        showToast('success', `Error marked as ${status}`);
        loadAll();
      }
    } catch {
      showToast('error', 'Failed to update error status');
    }
  };

  const handleCreateReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/health-monitor/reminders', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newReminder),
      });
      if (res.ok) {
        showToast('success', 'Maintenance reminder created');
        setNewReminder({ ...newReminder, title: '', description: '', assignedTo: '' });
        loadAll();
      }
    } catch {
      showToast('error', 'Failed to create reminder');
    }
  };

  const handleCompleteReminder = async (id: string) => {
    try {
      const res = await fetch(`/api/health-monitor/reminders/${id}/complete`, {
        method: 'PATCH',
        credentials: 'include',
      });
      if (res.ok) {
        showToast('success', 'Reminder completed');
        loadAll();
      }
    } catch {
      showToast('error', 'Failed to complete reminder');
    }
  };

  const handleDeleteReminder = async (id: string) => {
    if (!window.confirm('Delete this maintenance reminder?')) return;
    try {
      const res = await fetch(`/api/health-monitor/reminders/${id}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      if (res.ok) {
        showToast('success', 'Reminder deleted');
        loadAll();
      }
    } catch {
      showToast('error', 'Failed to delete reminder');
    }
  };

  const handleAddHistory = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/health-monitor/history', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newHistory),
      });
      if (res.ok) {
        showToast('success', 'Maintenance activity recorded');
        setNewHistory({ title: '', category: 'MAINTENANCE', description: '' });
        loadAll();
      }
    } catch {
      showToast('error', 'Failed to record activity');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    try {
      const res = await fetch('/api/health-monitor/settings', {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings),
      });
      if (res.ok) {
        showToast('success', 'Monitoring settings saved');
        loadAll();
      }
    } catch {
      showToast('error', 'Failed to save settings');
    }
  };

  const handleDownloadSanitizedPackage = () => {
    const pkg = {
      generatedAt: new Date().toISOString(),
      overallStatus: dashboard?.overallStatus || 'NOT_CHECKED',
      latestResults: dashboard?.results || [],
      backupStatus: dashboard?.backup || null,
      openErrors: errors.filter((e) => e.status !== 'RESOLVED' && e.status !== 'IGNORED'),
      recentChecks: checks.slice(0, 10),
    };
    const blob = new Blob([JSON.stringify(pkg, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nkw-diagnostic-package-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const tabs: Array<{ id: TabKey; label: string; icon: React.ElementType }> = [
    { id: 'dashboard', label: 'System Health Dashboard', icon: Activity },
    { id: 'checks', label: 'Automatic Health Checks', icon: ShieldCheck },
    { id: 'errors', label: `Bug & Error Reports (${dashboard?.counts?.openErrors ?? 0})`, icon: AlertTriangle },
    { id: 'reminders', label: `Maintenance Reminders (${dashboard?.counts?.overdueReminders ?? 0})`, icon: Bell },
    { id: 'backups', label: 'Backup Monitoring', icon: HardDrive },
    { id: 'diagnostics', label: 'System Diagnostics', icon: FileText },
    { id: 'history', label: 'Maintenance History', icon: History },
    { id: 'settings', label: 'Monitoring Settings', icon: Settings },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">System Health &amp; Maintenance</h1>
          <p className="text-sm text-slate-500">
            Automated diagnostics, bug detection, backup monitoring &amp; maintenance reminders
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadAll}
            disabled={loading}
            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleRunFullCheck}
            disabled={runningCheck}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800 disabled:opacity-50"
          >
            <Play className="w-4 h-4" />
            {runningCheck ? 'Running Check...' : 'RUN FULL SYSTEM CHECK'}
          </button>
        </div>
      </div>

      {toast && (
        <div
          className={`p-3 rounded-lg text-sm font-medium border ${
            toast.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-red-50 text-red-800 border-red-200'
          }`}
        >
          {toast.text}
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSearchParams(t.id === 'dashboard' ? {} : { tab: t.id })}
              className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
                active ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {activeTab === 'dashboard' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white p-4 rounded-xl border border-slate-200">
              <div className="text-xs text-slate-500 font-medium">Overall System Health</div>
              <div className="mt-2">
                <span
                  className={`inline-block px-2.5 py-1 rounded-full text-xs font-bold border ${
                    STATUS_BADGE[dashboard?.overallStatus || 'NOT_CHECKED']
                  }`}
                >
                  {dashboard?.overallStatus || 'NOT CHECKED'}
                </span>
              </div>
              <div className="mt-2 text-xs text-slate-400">
                Last check: {dashboard?.lastCheckAt ? new Date(dashboard.lastCheckAt).toLocaleString() : 'Never'}
              </div>
            </div>

            <div className="bg-white p-4 rounded-xl border border-slate-200">
              <div className="text-xs text-slate-500 font-medium">Open / Critical Bugs</div>
              <div className="mt-1 text-2xl font-bold text-slate-900">
                {dashboard?.counts?.openErrors ?? 0}{' '}
                <span className="text-sm font-semibold text-red-600">
                  ({dashboard?.counts?.criticalErrors ?? 0} Critical)
                </span>
              </div>
            </div>

            <div className="bg-white p-4 rounded-xl border border-slate-200">
              <div className="text-xs text-slate-500 font-medium">Maintenance Reminders</div>
              <div className="mt-1 text-2xl font-bold text-slate-900">
                {dashboard?.counts?.upcomingReminders ?? 0}{' '}
                <span className="text-sm font-semibold text-amber-600">
                  ({dashboard?.counts?.overdueReminders ?? 0} Overdue)
                </span>
              </div>
            </div>

            <div className="bg-white p-4 rounded-xl border border-slate-200">
              <div className="text-xs text-slate-500 font-medium">Backup Status</div>
              <div className="mt-1 text-sm font-bold text-slate-900">
                {dashboard?.backup?.latestBackup
                  ? `${dashboard.backup.latestBackup.ageHours}h ago`
                  : 'No Backups Found'}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {dashboard?.backup?.isOverdue ? 'Backup overdue / missing' : 'Within retention window'}
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-semibold text-slate-900">Latest Diagnostic Check Results</h2>
              <span className="text-xs text-slate-500">
                Next scheduled:{' '}
                {dashboard?.nextScheduledCheckAt
                  ? new Date(dashboard.nextScheduledCheckAt).toLocaleString()
                  : 'Not scheduled'}
              </span>
            </div>
            <div className="divide-y divide-slate-100">
              {(dashboard?.results || []).length === 0 ? (
                <div className="p-6 text-center text-sm text-slate-500">
                  No diagnostic checks have been run yet. Click <strong>RUN FULL SYSTEM CHECK</strong> above.
                </div>
              ) : (
                dashboard.results.map((r: any) => (
                  <div key={r.id} className="px-5 py-3 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-sm font-semibold text-slate-800">{r.name}</div>
                      <div className="text-xs text-slate-500">{r.message}</div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-xs text-slate-400">{r.durationMs}ms</span>
                      <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${STATUS_BADGE[r.status]}`}>
                        {r.status}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'checks' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-left text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">Date &amp; Time</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Pass / Warn / Fail</th>
                <th className="px-4 py-3">Duration</th>
                <th className="px-4 py-3">Triggered By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {checks.map((c) => (
                <tr key={c.id}>
                  <td className="px-4 py-3">{new Date(c.createdAt).toLocaleString()}</td>
                  <td className="px-4 py-3 font-medium">{c.checkType}</td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-bold border ${STATUS_BADGE[c.overallStatus]}`}>
                      {c.overallStatus}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="text-emerald-700 font-semibold">{c.passedCount}</span> /{' '}
                    <span className="text-amber-600 font-semibold">{c.warningCount}</span> /{' '}
                    <span className="text-red-600 font-semibold">{c.failedCount}</span>
                  </td>
                  <td className="px-4 py-3 text-slate-500">{c.durationMs}ms</td>
                  <td className="px-4 py-3 text-slate-600">{c.triggeredBy}</td>
                </tr>
              ))}
              {checks.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    No health checks recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === 'errors' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-left text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">Error Title &amp; Module</th>
                <th className="px-4 py-3">Severity</th>
                <th className="px-4 py-3">Frequency</th>
                <th className="px-4 py-3">Last Detected</th>
                <th className="px-4 py-3">Status</th>
                {canManage && <th className="px-4 py-3">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {errors.map((err) => (
                <tr key={err.id}>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-800">{err.title}</div>
                    <div className="text-xs text-slate-500">
                      {err.module} • {err.category}
                    </div>
                  </td>
                  <td className="px-4 py-3 font-semibold text-xs">{err.severity}</td>
                  <td className="px-4 py-3">{err.frequency}x</td>
                  <td className="px-4 py-3 text-xs text-slate-500">
                    {new Date(err.lastDetectedAt).toLocaleString()}
                  </td>
                  <td className="px-4 py-3 text-xs font-semibold">{err.status}</td>
                  {canManage && (
                    <td className="px-4 py-3">
                      <select
                        value={err.status}
                        onChange={(e) => handleUpdateErrorStatus(err.id, e.target.value)}
                        className="text-xs border border-slate-300 rounded px-2 py-1"
                      >
                        <option value="NEW">NEW</option>
                        <option value="OPEN">OPEN</option>
                        <option value="IN_PROGRESS">IN_PROGRESS</option>
                        <option value="RESOLVED">RESOLVED</option>
                        <option value="IGNORED">IGNORED</option>
                      </select>
                    </td>
                  )}
                </tr>
              ))}
              {errors.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    No errors detected.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === 'reminders' && (
        <div className="space-y-6">
          {canManage && (
            <form onSubmit={handleCreateReminder} className="bg-white p-5 rounded-xl border border-slate-200 space-y-4">
              <h3 className="font-semibold text-slate-900 flex items-center gap-2">
                <Plus className="w-4 h-4" /> Schedule Maintenance Reminder
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Reminder Title (e.g., Verify Database Backup)"
                  value={newReminder.title}
                  onChange={(e) => setNewReminder({ ...newReminder, title: e.target.value })}
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <input
                  type="date"
                  required
                  value={newReminder.dueDate}
                  onChange={(e) => setNewReminder({ ...newReminder, dueDate: e.target.value })}
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <select
                  value={newReminder.recurrence}
                  onChange={(e) => setNewReminder({ ...newReminder, recurrence: e.target.value })}
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                >
                  <option value="ONCE">Once</option>
                  <option value="DAILY">Daily</option>
                  <option value="WEEKLY">Weekly</option>
                  <option value="MONTHLY">Monthly</option>
                  <option value="QUARTERLY">Every 3 Months</option>
                </select>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <input
                  type="text"
                  placeholder="Assigned Administrator"
                  value={newReminder.assignedTo}
                  onChange={(e) => setNewReminder({ ...newReminder, assignedTo: e.target.value })}
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <select
                  value={newReminder.priority}
                  onChange={(e) => setNewReminder({ ...newReminder, priority: e.target.value })}
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                >
                  <option value="HIGH">High Priority</option>
                  <option value="MEDIUM">Medium Priority</option>
                  <option value="LOW">Low Priority</option>
                </select>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800"
                >
                  Add Reminder
                </button>
              </div>
            </form>
          )}

          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-left text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Title</th>
                  <th className="px-4 py-3">Due Date</th>
                  <th className="px-4 py-3">Recurrence</th>
                  <th className="px-4 py-3">Priority</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reminders.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-3 font-medium">{r.title}</td>
                    <td className="px-4 py-3 text-xs">{new Date(r.dueDate).toLocaleDateString()}</td>
                    <td className="px-4 py-3 text-xs">{r.recurrence}</td>
                    <td className="px-4 py-3 text-xs font-semibold">{r.priority}</td>
                    <td className="px-4 py-3 text-xs font-bold">{r.status}</td>
                    <td className="px-4 py-3 flex items-center gap-2">
                      {r.status !== 'COMPLETED' && (
                        <button
                          type="button"
                          onClick={() => handleCompleteReminder(r.id)}
                          className="text-xs px-2.5 py-1 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100"
                        >
                          Complete
                        </button>
                      )}
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => handleDeleteReminder(r.id)}
                          className="text-red-600 hover:text-red-800 p-1"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {reminders.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                      No maintenance reminders scheduled.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'backups' && (
        <div className="bg-white p-6 rounded-xl border border-slate-200 space-y-4">
          <h2 className="font-semibold text-slate-900 flex items-center gap-2">
            <Database className="w-5 h-5 text-emerald-700" /> Database &amp; File Backup Monitoring
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
              <div className="text-xs text-slate-500">Total Backup Files</div>
              <div className="text-xl font-bold mt-1">{dashboard?.backup?.backupCount ?? 0}</div>
            </div>
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
              <div className="text-xs text-slate-500">Latest Backup</div>
              <div className="text-sm font-semibold mt-1">
                {dashboard?.backup?.latestBackup?.name || 'None'}
              </div>
            </div>
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
              <div className="text-xs text-slate-500">Retention Status</div>
              <div className="text-sm font-bold mt-1">
                {dashboard?.backup?.isOverdue ? (
                  <span className="text-red-600 flex items-center gap-1">
                    <XCircle className="w-4 h-4" /> Overdue / Missing
                  </span>
                ) : (
                  <span className="text-emerald-700 flex items-center gap-1">
                    <CheckCircle2 className="w-4 h-4" /> Healthy
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'diagnostics' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleDownloadSanitizedPackage}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800"
            >
              <Download className="w-4 h-4" />
              Download Sanitized Diagnostic Package (JSON)
            </button>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-left text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Report Title</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Generated At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reports.map((rep) => (
                  <tr key={rep.id}>
                    <td className="px-4 py-3 font-medium">{rep.title}</td>
                    <td className="px-4 py-3 text-xs">{rep.reportType}</td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded-full text-xs font-bold border ${STATUS_BADGE[rep.overallStatus]}`}>
                        {rep.overallStatus}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {new Date(rep.createdAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
                {reports.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                      No diagnostic reports generated yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'history' && (
        <div className="space-y-6">
          {canManage && (
            <form onSubmit={handleAddHistory} className="bg-white p-5 rounded-xl border border-slate-200 flex flex-wrap gap-3">
              <input
                type="text"
                required
                placeholder="Maintenance / Update Title"
                value={newHistory.title}
                onChange={(e) => setNewHistory({ ...newHistory, title: e.target.value })}
                className="flex-1 min-w-[200px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <select
                value={newHistory.category}
                onChange={(e) => setNewHistory({ ...newHistory, category: e.target.value })}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
              >
                <option value="MAINTENANCE">Maintenance</option>
                <option value="UPDATE">Software Update</option>
                <option value="RECOVERY">Recovery</option>
              </select>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800"
              >
                Log Activity
              </button>
            </form>
          )}
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-left text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Activity</th>
                  <th className="px-4 py-3">Performed By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {history.map((h) => (
                  <tr key={h.id}>
                    <td className="px-4 py-3 text-xs text-slate-500">{new Date(h.createdAt).toLocaleString()}</td>
                    <td className="px-4 py-3 text-xs font-semibold">{h.category}</td>
                    <td className="px-4 py-3 font-medium">{h.title}</td>
                    <td className="px-4 py-3 text-xs">{h.performedBy}</td>
                  </tr>
                ))}
                {history.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                      No maintenance history recorded.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'settings' && settings && (
        <form onSubmit={handleSaveSettings} className="bg-white p-6 rounded-xl border border-slate-200 space-y-5 max-w-2xl">
          <h2 className="font-semibold text-slate-900 flex items-center gap-2">
            <Clock className="w-5 h-5 text-emerald-700" /> Automatic Check Schedules &amp; Support Contact
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Basic Check (Hours)</label>
              <input
                type="number"
                min={1}
                value={settings.basicCheckHours}
                onChange={(e) => setSettings({ ...settings, basicCheckHours: Number(e.target.value) })}
                disabled={!canManage}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Comprehensive (Days)</label>
              <input
                type="number"
                min={1}
                value={settings.comprehensiveCheckDays}
                onChange={(e) => setSettings({ ...settings, comprehensiveCheckDays: Number(e.target.value) })}
                disabled={!canManage}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Backup Max Age (Hours)</label>
              <input
                type="number"
                min={1}
                value={settings.backupMaxAgeHours}
                onChange={(e) => setSettings({ ...settings, backupMaxAgeHours: Number(e.target.value) })}
                disabled={!canManage}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Support Contact Name</label>
              <input
                type="text"
                value={settings.supportContactName || ''}
                onChange={(e) => setSettings({ ...settings, supportContactName: e.target.value })}
                disabled={!canManage}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Support Email</label>
              <input
                type="email"
                value={settings.supportContactEmail || ''}
                onChange={(e) => setSettings({ ...settings, supportContactEmail: e.target.value })}
                disabled={!canManage}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Support Phone</label>
              <input
                type="text"
                value={settings.supportContactPhone || ''}
                onChange={(e) => setSettings({ ...settings, supportContactPhone: e.target.value })}
                disabled={!canManage}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          {canManage && (
            <button
              type="submit"
              className="px-5 py-2 rounded-lg bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800"
            >
              Save Monitoring Settings
            </button>
          )}
        </form>
      )}
    </div>
  );
};
