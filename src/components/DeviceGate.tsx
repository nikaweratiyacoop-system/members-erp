import React, { useEffect, useState, useCallback } from 'react';
import { Monitor, ShieldAlert, Clock, CheckCircle2, RefreshCw, Send } from 'lucide-react';

interface DeviceStatusResponse {
  authorized: boolean;
  isServer?: boolean;
  reason?: string;
  clientIp?: string;
  computer?: {
    id: string;
    computerCode: string;
    computerName: string;
    status: string;
  };
}

export const DeviceGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [checking, setChecking] = useState(true);
  const [status, setStatus] = useState<DeviceStatusResponse | null>(null);
  const [computerName, setComputerName] = useState('');
  const [requestedBy, setRequestedBy] = useState('');
  const [department, setDepartment] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [pendingRequestId, setPendingRequestId] = useState<string | null>(() => {
    try {
      return localStorage.getItem('nkw_pending_device_request_id');
    } catch {
      return null;
    }
  });

  const checkStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/devices/status', { credentials: 'include' });
      if (!res.ok || !(res.headers.get('content-type') || '').includes('application/json')) {
        setStatus({ authorized: true });
        return;
      }
      const data: DeviceStatusResponse = await res.json();
      setStatus(data);
      if (data.authorized) {
        try {
          localStorage.removeItem('nkw_pending_device_request_id');
        } catch {
          // ignore
        }
        setPendingRequestId(null);
      }
    } catch {
      // Static hosting (GitHub Pages) has no local /api/devices/status endpoint
      setStatus({ authorized: true });
    } finally {
      setChecking(false);
    }
  }, []);

  const claimRequest = useCallback(
    async (reqId: string) => {
      try {
        const res = await fetch(`/api/devices/request/${encodeURIComponent(reqId)}/claim`, {
          method: 'GET',
          credentials: 'include',
        });
        const data = await res.json();
        if (res.ok && data.authorized) {
          setMessage({ type: 'success', text: 'Device authorized! Loading system...' });
          await checkStatus();
        } else if (data.status === 'REJECTED') {
          try {
            localStorage.removeItem('nkw_pending_device_request_id');
          } catch {
            // ignore
          }
          setPendingRequestId(null);
          setMessage({ type: 'error', text: 'Your device registration request was rejected by the Super Admin.' });
        }
      } catch {
        // ignore transient errors
      }
    },
    [checkStatus]
  );

  useEffect(() => {
    checkStatus();
  }, [checkStatus]);

  // Periodic heartbeat when authorized
  useEffect(() => {
    if (!status?.authorized) return;
    const sendHeartbeat = () => {
      fetch('/api/devices/heartbeat', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPath: window.location.pathname }),
      }).catch(() => {});
    };
    sendHeartbeat();
    const timer = setInterval(sendHeartbeat, 60_000);
    return () => clearInterval(timer);
  }, [status?.authorized]);

  // Auto-poll claim if a request is pending
  useEffect(() => {
    if (status?.authorized || !pendingRequestId) return;
    const timer = setInterval(() => {
      claimRequest(pendingRequestId);
    }, 10_000);
    return () => clearInterval(timer);
  }, [status?.authorized, pendingRequestId, claimRequest]);

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!computerName.trim() || !requestedBy.trim()) {
      setMessage({ type: 'error', text: 'Please enter Computer Name and Your Name.' });
      return;
    }
    setSubmitting(true);
    setMessage(null);
    try {
      const res = await fetch('/api/devices/request', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          computerName: computerName.trim(),
          requestedBy: requestedBy.trim(),
          department: department.trim() || undefined,
          notes: notes.trim() || undefined,
          deviceInfo: navigator.userAgent.slice(0, 120),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: 'error', text: data.error || 'Failed to submit request' });
        return;
      }
      const reqId = data.request?.requestId || data.requestId || data.request?.id;
      if (reqId) {
        try {
          localStorage.setItem('nkw_pending_device_request_id', reqId);
        } catch {
          // ignore
        }
        setPendingRequestId(reqId);
      }
      setMessage({
        type: 'success',
        text: 'Registration request sent to Super Admin. This screen will unlock automatically once approved.',
      });
    } catch {
      setMessage({ type: 'error', text: 'Network error submitting request.' });
    } finally {
      setSubmitting(false);
    }
  };

  if (checking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-600">
        <div className="flex items-center gap-3">
          <RefreshCw className="w-5 h-5 animate-spin text-emerald-700" />
          <span className="text-sm font-medium">Verifying device authorization...</span>
        </div>
      </div>
    );
  }

  if (status?.authorized) {
    return <>{children}</>;
  }

  const isBlocked = status?.reason === 'BLOCKED' || status?.computer?.status === 'BLOCKED';

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-100 p-4">
      <div className="max-w-lg w-full bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden">
        <div className={`px-6 py-5 text-white flex items-center gap-3 ${isBlocked ? 'bg-red-700' : 'bg-emerald-800'}`}>
          {isBlocked ? <ShieldAlert className="w-7 h-7 shrink-0" /> : <Monitor className="w-7 h-7 shrink-0" />}
          <div>
            <h1 className="text-lg font-bold">
              {isBlocked ? 'Computer Access Blocked' : 'Computer Not Registered'}
            </h1>
            <p className="text-xs opacity-90">
              Nikaweratiya Cooperative Management System — LAN Device Authorization
            </p>
          </div>
        </div>

        <div className="p-6 space-y-4">
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-sm space-y-1">
            <div className="flex justify-between">
              <span className="text-slate-500">Detected LAN IP:</span>
              <span className="font-mono font-semibold text-slate-800">{status?.clientIp || 'Unknown'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Device Status:</span>
              <span className={`font-semibold ${isBlocked ? 'text-red-600' : 'text-amber-600'}`}>
                {status?.reason || 'UNREGISTERED'}
              </span>
            </div>
          </div>

          {message && (
            <div
              className={`p-3 rounded-lg text-sm flex items-start gap-2 ${
                message.type === 'success'
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-red-50 text-red-800 border border-red-200'
              }`}
            >
              {message.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
              ) : (
                <ShieldAlert className="w-4 h-4 mt-0.5 shrink-0" />
              )}
              <span>{message.text}</span>
            </div>
          )}

          {isBlocked ? (
            <p className="text-sm text-slate-600">
              This computer has been blocked or deactivated by the Super Admin. Please contact the system administrator
              at the Main Server PC.
            </p>
          ) : pendingRequestId ? (
            <div className="space-y-3 text-center py-2">
              <Clock className="w-10 h-10 text-amber-500 mx-auto" />
              <p className="text-sm text-slate-700 font-medium">
                Authorization Request Pending Approval
              </p>
              <p className="text-xs text-slate-500">
                Ask the Super Admin to approve your request under System Settings → Computer Management → Device Requests.
              </p>
              <div className="flex justify-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => claimRequest(pendingRequestId)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-700 text-white text-sm font-medium hover:bg-emerald-800"
                >
                  <RefreshCw className="w-4 h-4" />
                  Check Approval
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmitRequest} className="space-y-3">
              <p className="text-sm text-slate-600">
                This computer is not yet authorized to access the cooperative system. Submit a registration request to
                the Super Admin:
              </p>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Computer Name *</label>
                <input
                  type="text"
                  required
                  value={computerName}
                  onChange={(e) => setComputerName(e.target.value)}
                  placeholder="e.g., Counter-PC-01"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Officer / User Name *</label>
                <input
                  type="text"
                  required
                  value={requestedBy}
                  onChange={(e) => setRequestedBy(e.target.value)}
                  placeholder="e.g., K. M. Perera"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Department / Counter</label>
                <input
                  type="text"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  placeholder="e.g., Member Services"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Notes (Optional)</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional note for Super Admin"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800 disabled:opacity-50"
              >
                <Send className="w-4 h-4" />
                {submitting ? 'Submitting Request...' : 'Request Device Authorization'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
