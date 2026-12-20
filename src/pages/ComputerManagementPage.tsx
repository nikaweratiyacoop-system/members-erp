import React, { useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { apiFetch } from '../lib/api';

interface Summary {
  totalRegistered: number;
  active: number;
  offline: number;
  blocked: number;
  inactive: number;
  pendingRequests: number;
  maxClientComputers: number;
  usedClientSlots: number;
  availableSlots: number;
}

interface Computer {
  id: string;
  computerId: string;
  computerName: string;
  assignedOfficerId: string | null;
  assignedOfficerName: string | null;
  department: string | null;
  lanIpAddress: string | null;
  macAddress: string | null;
  description: string | null;
  computerType: string;
  status: string;
  isMainServer: boolean;
  isOnline: boolean;
  notes: string | null;
  lastConnectedAt: string | null;
  lastLoginAt: string | null;
  lastHeartbeatAt: string | null;
  registeredAt: string;
}

interface DeviceRequest {
  id: string;
  requestId: string;
  requestedName: string;
  detectedIp: string | null;
  userAgent: string | null;
  notes: string | null;
  status: string;
  assignedComputerId: string | null;
  createdAt: string;
}

interface DeviceSession {
  id: string;
  userId: string;
  username: string;
  displayName: string;
  ipAddress: string | null;
  status: string;
  loginAt: string;
  lastActivityAt: string;
  computer: { computerId: string; computerName: string; status: string };
}

interface ActivityLog {
  id: string;
  eventId: string;
  computerCode: string | null;
  username: string | null;
  eventType: string;
  description: string;
  sourceIp: string | null;
  createdAt: string;
}

interface DeviceSettings {
  maxClientComputers: number;
  enableDeviceRegistration: boolean;
  requireAdminApproval: boolean;
  heartbeatIntervalSeconds: number;
  offlineTimeoutSeconds: number;
  sessionTimeoutMinutes: number;
  allowDeviceReauthorization: boolean;
  autoRevokeSessionOnBlock: boolean;
  requestExpirationHours: number;
  enforceDeviceAuthOnLan: boolean;
}

type TabKey = 'all' | 'add' | 'active' | 'inactive' | 'blocked' | 'requests' | 'sessions' | 'logs' | 'settings';

export function ComputerManagementPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = (searchParams.get('tab') as TabKey) || 'all';
  const setTab = (tab: TabKey) => setSearchParams({ tab });

  const [summary, setSummary] = useState<Summary | null>(null);
  const [computers, setComputers] = useState<Computer[]>([]);
  const [requests, setRequests] = useState<DeviceRequest[]>([]);
  const [sessions, setSessions] = useState<DeviceSession[]>([]);
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [settings, setSettings] = useState<DeviceSettings | null>(null);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [form, setForm] = useState({
    computerName: '',
    computerId: '',
    assignedOfficerName: '',
    department: '',
    lanIpAddress: '',
    macAddress: '',
    description: '',
    computerType: 'CLIENT',
    status: 'ACTIVE',
    notes: '',
  });

  const notify = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 4000);
  };

  const loadAll = useCallback(async () => {
    try {
      setLoading(true);
      const [sumRes, compRes, reqRes, sessRes, logRes, setRes] = await Promise.all([
        apiFetch<Summary>('/api/devices/summary'),
        apiFetch<{ computers: Computer[] }>(`/api/devices/computers?search=${encodeURIComponent(search)}`),
        apiFetch<{ requests: DeviceRequest[] }>('/api/devices/requests'),
        apiFetch<{ sessions: DeviceSession[] }>('/api/devices/sessions'),
        apiFetch<{ logs: ActivityLog[] }>('/api/devices/logs'),
        apiFetch<{ settings: DeviceSettings }>('/api/devices/settings'),
      ]);
      setSummary(sumRes);
      setComputers(compRes.computers || []);
      setRequests(reqRes.requests || []);
      setSessions(sessRes.sessions || []);
      setLogs(logRes.logs || []);
      setSettings(setRes.settings);
    } catch (e: unknown) {
      notify('error', e instanceof Error ? e.message : 'Failed to load computer management data');
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    loadAll();
    const timer = setInterval(loadAll, 30000);
    return () => clearInterval(timer);
  }, [loadAll]);

  const handleAddComputer = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/devices/computers', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      notify('success', 'Computer registered successfully');
      setForm({
        computerName: '',
        computerId: '',
        assignedOfficerName: '',
        department: '',
        lanIpAddress: '',
        macAddress: '',
        description: '',
        computerType: 'CLIENT',
        status: 'ACTIVE',
        notes: '',
      });
      setTab('all');
      loadAll();
    } catch (err: unknown) {
      notify('error', err instanceof Error ? err.message : 'Failed to register computer');
    }
  };

  const handleStatusChange = async (id: string, status: string) => {
    try {
      await apiFetch(`/api/devices/computers/${id}/status`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      });
      notify('success', `Computer status updated to ${status}`);
      loadAll();
    } catch (err: unknown) {
      notify('error', err instanceof Error ? err.message : 'Failed to update status');
    }
  };

  const handleRemoveComputer = async (id: string, code: string) => {
    if (!window.confirm(`Remove registration for ${code}?`)) return;
    try {
      await apiFetch(`/api/devices/computers/${id}`, { method: 'DELETE' });
      notify('success', `Removed ${code}`);
      loadAll();
    } catch (err: unknown) {
      notify('error', err instanceof Error ? err.message : 'Failed to remove computer');
    }
  };

  const handleApproveRequest = async (reqItem: DeviceRequest) => {
    const computerName = window.prompt('Assign Computer Name:', reqItem.requestedName) || reqItem.requestedName;
    const department = window.prompt('Assign Department / Location:', 'Head Office') || 'Head Office';
    try {
      await apiFetch(`/api/devices/requests/${reqItem.id}/approve`, {
        method: 'POST',
        body: JSON.stringify({ computerName, department }),
      });
      notify('success', `Approved ${reqItem.requestId}`);
      loadAll();
    } catch (err: unknown) {
      notify('error', err instanceof Error ? err.message : 'Failed to approve request');
    }
  };

  const handleRejectRequest = async (id: string) => {
    try {
      await apiFetch(`/api/devices/requests/${id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Rejected by Super Admin' }),
      });
      notify('success', 'Request rejected');
      loadAll();
    } catch (err: unknown) {
      notify('error', err instanceof Error ? err.message : 'Failed to reject request');
    }
  };

  const handleTerminateSession = async (id: string) => {
    try {
      await apiFetch(`/api/devices/sessions/${id}/terminate`, { method: 'POST' });
      notify('success', 'Session terminated');
      loadAll();
    } catch (err: unknown) {
      notify('error', err instanceof Error ? err.message : 'Failed to terminate session');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    try {
      await apiFetch('/api/devices/settings', {
        method: 'PUT',
        body: JSON.stringify(settings),
      });
      notify('success', 'Device settings saved');
      loadAll();
    } catch (err: unknown) {
      notify('error', err instanceof Error ? err.message : 'Failed to save settings');
    }
  };

  const filteredComputers = computers.filter((c) => {
    if (activeTab === 'active') return c.status === 'ACTIVE';
    if (activeTab === 'inactive') return c.status === 'INACTIVE' || c.status === 'REVOKED';
    if (activeTab === 'blocked') return c.status === 'BLOCKED';
    return true;
  });

  const tabs: { key: TabKey; label: string }[] = [
    { key: 'all', label: 'All Computers' },
    { key: 'add', label: 'Add New Computer' },
    { key: 'active', label: 'Active Computers' },
    { key: 'inactive', label: 'Inactive Computers' },
    { key: 'blocked', label: 'Blocked Computers' },
    { key: 'requests', label: `Device Requests (${summary?.pendingRequests ?? 0})` },
    { key: 'sessions', label: 'Active Sessions' },
    { key: 'logs', label: 'Computer Activity Logs' },
    { key: 'settings', label: 'Device Settings' },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Computer Management &amp; Device Authorization</h1>
          <p className="text-xs text-slate-500">
            Centralized LAN server &amp; authorized client computer management (Main Server + {summary?.maxClientComputers ?? 4} Client Slots)
          </p>
        </div>
        <button
          onClick={() => setTab('add')}
          className="px-3.5 py-2 rounded-lg bg-[#16A34A] text-white text-xs font-semibold hover:bg-[#15803D]"
        >
          + Add New Computer
        </button>
      </div>

      {notice && (
        <div
          className={`px-4 py-2.5 rounded-lg text-xs font-medium border ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Total Registered', value: summary?.totalRegistered ?? 0, color: 'text-slate-900' },
          { label: 'Active Computers', value: summary?.active ?? 0, color: 'text-emerald-700' },
          { label: 'Offline Computers', value: summary?.offline ?? 0, color: 'text-amber-700' },
          { label: 'Blocked Computers', value: summary?.blocked ?? 0, color: 'text-red-700' },
          { label: 'Pending Requests', value: summary?.pendingRequests ?? 0, color: 'text-blue-700' },
          {
            label: 'Available Slots',
            value: `${summary?.availableSlots ?? 4} / ${summary?.maxClientComputers ?? 4}`,
            color: 'text-purple-700',
          },
        ].map((card) => (
          <div key={card.label} className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-sm">
            <div className="text-[11px] font-medium text-slate-500">{card.label}</div>
            <div className={`text-xl font-bold mt-1 ${card.color}`}>{card.value}</div>
          </div>
        ))}
      </div>

      {/* Submenu Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              activeTab === t.key
                ? 'bg-[#CC0000] text-white'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Add New Computer Form */}
      {activeTab === 'add' && (
        <form onSubmit={handleAddComputer} className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-800">Register New Client Computer</h2>
            <span className="text-xs font-semibold px-2.5 py-1 rounded bg-slate-100 text-slate-700">
              Available Slots: {summary?.availableSlots ?? 0} of {summary?.maxClientComputers ?? 4}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-700">Computer Name *</span>
              <input
                required
                value={form.computerName}
                onChange={(e) => setForm({ ...form, computerName: e.target.value })}
                placeholder="e.g. Front Desk PC 01"
                className="px-3 py-2 rounded border border-slate-300"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-700">Computer ID (Auto if blank)</span>
              <input
                value={form.computerId}
                onChange={(e) => setForm({ ...form, computerId: e.target.value })}
                placeholder="e.g. OFFICE-PC-001"
                className="px-3 py-2 rounded border border-slate-300"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-700">Assigned Officer</span>
              <input
                value={form.assignedOfficerName}
                onChange={(e) => setForm({ ...form, assignedOfficerName: e.target.value })}
                placeholder="Officer Name"
                className="px-3 py-2 rounded border border-slate-300"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-700">Department / Office Location</span>
              <input
                value={form.department}
                onChange={(e) => setForm({ ...form, department: e.target.value })}
                placeholder="e.g. Member Services"
                className="px-3 py-2 rounded border border-slate-300"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-700">LAN IP Address</span>
              <input
                value={form.lanIpAddress}
                onChange={(e) => setForm({ ...form, lanIpAddress: e.target.value })}
                placeholder="e.g. 192.168.1.101"
                className="px-3 py-2 rounded border border-slate-300"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-700">MAC Address (Optional)</span>
              <input
                value={form.macAddress}
                onChange={(e) => setForm({ ...form, macAddress: e.target.value })}
                placeholder="e.g. AA:BB:CC:DD:EE:FF"
                className="px-3 py-2 rounded border border-slate-300"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-700">Computer Type</span>
              <select
                value={form.computerType}
                onChange={(e) => setForm({ ...form, computerType: e.target.value })}
                className="px-3 py-2 rounded border border-slate-300"
              >
                <option value="CLIENT">Client Workstation</option>
                <option value="LAPTOP">Laptop</option>
                <option value="SERVER">Server</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-700">Registration Status</span>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
                className="px-3 py-2 rounded border border-slate-300"
              >
                <option value="ACTIVE">ACTIVE</option>
                <option value="INACTIVE">INACTIVE</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-700">Device Description</span>
              <input
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Hardware / desk description"
                className="px-3 py-2 rounded border border-slate-300"
              />
            </label>
            <label className="flex flex-col gap-1 sm:col-span-2 lg:col-span-3">
              <span className="font-semibold text-slate-700">Notes</span>
              <input
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="Additional notes"
                className="px-3 py-2 rounded border border-slate-300"
              />
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setTab('all')} className="px-4 py-2 rounded border border-slate-300 text-xs">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 rounded bg-[#16A34A] text-white text-xs font-semibold hover:bg-[#15803D]">
              Save &amp; Register Computer
            </button>
          </div>
        </form>
      )}

      {/* Computers Table */}
      {(activeTab === 'all' || activeTab === 'active' || activeTab === 'inactive' || activeTab === 'blocked') && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="p-3 border-b border-slate-200 flex items-center justify-between gap-3">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by Computer ID, Name, Officer, Department, IP..."
              className="w-full max-w-md px-3 py-1.5 rounded border border-slate-300 text-xs"
            />
            <button onClick={loadAll} className="px-3 py-1.5 rounded border border-slate-300 text-xs font-medium hover:bg-slate-50">
              Refresh
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="p-3">Computer ID</th>
                  <th className="p-3">Computer Name</th>
                  <th className="p-3">Assigned Officer</th>
                  <th className="p-3">Department</th>
                  <th className="p-3">LAN IP</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Connection</th>
                  <th className="p-3">Last Connected</th>
                  <th className="p-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading && filteredComputers.length === 0 ? (
                  <tr><td colSpan={9} className="p-6 text-center text-slate-400">Loading computers...</td></tr>
                ) : filteredComputers.length === 0 ? (
                  <tr><td colSpan={9} className="p-6 text-center text-slate-400">No computers found.</td></tr>
                ) : (
                  filteredComputers.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50">
                      <td className="p-3 font-semibold text-slate-800">{c.computerId}</td>
                      <td className="p-3">{c.computerName}</td>
                      <td className="p-3">{c.assignedOfficerName || '—'}</td>
                      <td className="p-3">{c.department || '—'}</td>
                      <td className="p-3 font-mono">{c.lanIpAddress || '—'}</td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                          c.status === 'ACTIVE' ? 'bg-emerald-100 text-emerald-800' :
                          c.status === 'BLOCKED' ? 'bg-red-100 text-red-800' : 'bg-slate-100 text-slate-700'
                        }`}>
                          {c.status}
                        </span>
                      </td>
                      <td className="p-3">
                        <span className={`inline-flex items-center gap-1 text-[11px] font-semibold ${c.isOnline ? 'text-emerald-700' : 'text-slate-400'}`}>
                          <span className={`w-2 h-2 rounded-full ${c.isOnline ? 'bg-emerald-500' : 'bg-slate-300'}`} />
                          {c.isOnline ? 'Online' : 'Offline'}
                        </span>
                      </td>
                      <td className="p-3 text-slate-500">{c.lastConnectedAt ? new Date(c.lastConnectedAt).toLocaleString() : 'Never'}</td>
                      <td className="p-3 flex flex-wrap gap-1">
                        {c.status !== 'ACTIVE' && (
                          <button onClick={() => handleStatusChange(c.id, 'ACTIVE')} className="px-2 py-1 rounded bg-emerald-600 text-white text-[11px]">Activate</button>
                        )}
                        {c.status === 'ACTIVE' && (
                          <button onClick={() => handleStatusChange(c.id, 'INACTIVE')} className="px-2 py-1 rounded bg-amber-600 text-white text-[11px]">Deactivate</button>
                        )}
                        {c.status !== 'BLOCKED' && (
                          <button onClick={() => handleStatusChange(c.id, 'BLOCKED')} className="px-2 py-1 rounded bg-red-600 text-white text-[11px]">Block</button>
                        )}
                        <button onClick={() => handleStatusChange(c.id, 'REVOKED')} className="px-2 py-1 rounded bg-slate-700 text-white text-[11px]">Revoke</button>
                        <button onClick={() => handleRemoveComputer(c.id, c.computerId)} className="px-2 py-1 rounded border border-red-300 text-red-700 text-[11px]">Remove</button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Device Requests */}
      {activeTab === 'requests' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="p-3">Request ID</th>
                <th className="p-3">Computer Name</th>
                <th className="p-3">Detected IP</th>
                <th className="p-3">Status</th>
                <th className="p-3">Requested At</th>
                <th className="p-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {requests.length === 0 ? (
                <tr><td colSpan={6} className="p-6 text-center text-slate-400">No device registration requests.</td></tr>
              ) : (
                requests.map((r) => (
                  <tr key={r.id}>
                    <td className="p-3 font-semibold">{r.requestId}</td>
                    <td className="p-3">{r.requestedName}</td>
                    <td className="p-3 font-mono">{r.detectedIp || '—'}</td>
                    <td className="p-3">{r.status}</td>
                    <td className="p-3">{new Date(r.createdAt).toLocaleString()}</td>
                    <td className="p-3 flex gap-1.5">
                      {r.status === 'PENDING' && (
                        <>
                          <button onClick={() => handleApproveRequest(r)} className="px-2.5 py-1 rounded bg-[#16A34A] text-white text-[11px] font-semibold">Approve</button>
                          <button onClick={() => handleRejectRequest(r.id)} className="px-2.5 py-1 rounded bg-red-600 text-white text-[11px] font-semibold">Reject</button>
                        </>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Active Sessions */}
      {activeTab === 'sessions' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="p-3">User</th>
                <th className="p-3">Computer</th>
                <th className="p-3">IP Address</th>
                <th className="p-3">Status</th>
                <th className="p-3">Login Time</th>
                <th className="p-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sessions.length === 0 ? (
                <tr><td colSpan={6} className="p-6 text-center text-slate-400">No active device sessions.</td></tr>
              ) : (
                sessions.map((s) => (
                  <tr key={s.id}>
                    <td className="p-3 font-semibold">{s.displayName} ({s.username})</td>
                    <td className="p-3">{s.computer.computerId} - {s.computer.computerName}</td>
                    <td className="p-3 font-mono">{s.ipAddress || '—'}</td>
                    <td className="p-3">{s.status}</td>
                    <td className="p-3">{new Date(s.loginAt).toLocaleString()}</td>
                    <td className="p-3">
                      {s.status === 'ACTIVE' && (
                        <button onClick={() => handleTerminateSession(s.id)} className="px-2.5 py-1 rounded bg-red-600 text-white text-[11px] font-semibold">Force Logout</button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Activity Logs */}
      {activeTab === 'logs' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="p-3">Event ID</th>
                <th className="p-3">Computer</th>
                <th className="p-3">User</th>
                <th className="p-3">Event Type</th>
                <th className="p-3">Description</th>
                <th className="p-3">Source IP</th>
                <th className="p-3">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.length === 0 ? (
                <tr><td colSpan={7} className="p-6 text-center text-slate-400">No activity logs yet.</td></tr>
              ) : (
                logs.map((l) => (
                  <tr key={l.id}>
                    <td className="p-3 font-mono text-[11px]">{l.eventId}</td>
                    <td className="p-3">{l.computerCode || '—'}</td>
                    <td className="p-3">{l.username || '—'}</td>
                    <td className="p-3 font-semibold">{l.eventType}</td>
                    <td className="p-3">{l.description}</td>
                    <td className="p-3 font-mono">{l.sourceIp || '—'}</td>
                    <td className="p-3 text-slate-500">{new Date(l.createdAt).toLocaleString()}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Device Settings */}
      {activeTab === 'settings' && settings && (
        <form onSubmit={handleSaveSettings} className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <h2 className="text-sm font-bold text-slate-800">Computer Security &amp; LAN Settings</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-700">Maximum Registered Client Computers</span>
              <input
                type="number"
                min={1}
                max={100}
                value={settings.maxClientComputers}
                onChange={(e) => setSettings({ ...settings, maxClientComputers: Number(e.target.value) })}
                className="px-3 py-2 rounded border border-slate-300"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-700">Heartbeat Interval (Seconds)</span>
              <input
                type="number"
                min={10}
                max={300}
                value={settings.heartbeatIntervalSeconds}
                onChange={(e) => setSettings({ ...settings, heartbeatIntervalSeconds: Number(e.target.value) })}
                className="px-3 py-2 rounded border border-slate-300"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-700">Offline Timeout (Seconds)</span>
              <input
                type="number"
                min={30}
                max={3600}
                value={settings.offlineTimeoutSeconds}
                onChange={(e) => setSettings({ ...settings, offlineTimeoutSeconds: Number(e.target.value) })}
                className="px-3 py-2 rounded border border-slate-300"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-700">Session Timeout (Minutes)</span>
              <input
                type="number"
                min={15}
                max={10080}
                value={settings.sessionTimeoutMinutes}
                onChange={(e) => setSettings({ ...settings, sessionTimeoutMinutes: Number(e.target.value) })}
                className="px-3 py-2 rounded border border-slate-300"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-700">Request Expiration (Hours)</span>
              <input
                type="number"
                min={1}
                max={168}
                value={settings.requestExpirationHours}
                onChange={(e) => setSettings({ ...settings, requestExpirationHours: Number(e.target.value) })}
                className="px-3 py-2 rounded border border-slate-300"
              />
            </label>
          </div>
          <div className="flex flex-wrap gap-5 text-xs pt-2">
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={settings.enableDeviceRegistration} onChange={(e) => setSettings({ ...settings, enableDeviceRegistration: e.target.checked })} />
              Enable Device Registration
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={settings.requireAdminApproval} onChange={(e) => setSettings({ ...settings, requireAdminApproval: e.target.checked })} />
              Require Admin Approval
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={settings.autoRevokeSessionOnBlock} onChange={(e) => setSettings({ ...settings, autoRevokeSessionOnBlock: e.target.checked })} />
              Auto Revoke Session on Block
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={settings.enforceDeviceAuthOnLan} onChange={(e) => setSettings({ ...settings, enforceDeviceAuthOnLan: e.target.checked })} />
              Enforce Device Authorization on LAN
            </label>
          </div>
          <div className="flex justify-end">
            <button type="submit" className="px-4 py-2 rounded bg-[#16A34A] text-white text-xs font-semibold hover:bg-[#15803D]">
              Save Device Settings
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
