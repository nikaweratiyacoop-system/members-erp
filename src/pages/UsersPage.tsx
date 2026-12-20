import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../lib/api';
import { useAuth } from '../lib/auth';
import { ConfirmDeleteModal, CrudButtons, LoadingState, Modal, StatusBadge } from '../components/ui';

interface UserOfficerRow {
  id: string;
  officerCode: string;
  fullNameEn: string;
  designation: string;
  department: { name: string };
  status: string;
  user: {
    id: string;
    username: string;
    isActive: boolean;
    role: { id: string; name: string; slug: string };
  } | null;
}

export function UsersPage() {
  const { hasPermission, notify } = useAuth();
  const [officers, setOfficers] = useState<UserOfficerRow[]>([]);
  const [roles, setRoles] = useState<Array<{ id: string; name: string; slug: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [resetTarget, setResetTarget] = useState<UserOfficerRow | null>(null);
  const [viewUser, setViewUser] = useState<UserOfficerRow | null>(null);
  const [deleteUser, setDeleteUser] = useState<UserOfficerRow | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [offRes, roleRes] = await Promise.all([
        apiFetch<{ items: UserOfficerRow[] }>('/api/officers'),
        apiFetch<{ roles: Array<{ id: string; name: string; slug: string }> }>('/api/roles'),
      ]);
      setOfficers(offRes.items);
      setRoles(roleRes.roles);
    } catch (e: unknown) {
      notify('error', e instanceof Error ? e.message : 'Failed to load user accounts');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  const handleRoleChange = async (o: UserOfficerRow, roleId: string) => {
    try {
      await apiFetch(`/api/officers/${o.id}`, { method: 'PATCH', body: JSON.stringify({ roleId }) });
      notify('success', `Updated role for ${o.user?.username || o.fullNameEn}.`);
      await load();
    } catch (e: unknown) {
      notify('error', e instanceof Error ? e.message : 'Failed to update role');
    }
  };

  const handleToggleActive = async (o: UserOfficerRow) => {
    const nextStatus = o.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    try {
      await apiFetch(`/api/officers/${o.id}`, { method: 'PATCH', body: JSON.stringify({ status: nextStatus }) });
      notify('success', `Account ${o.user?.username} set to ${nextStatus}.`);
      await load();
    } catch (e: unknown) {
      notify('error', e instanceof Error ? e.message : 'Status update failed');
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    try {
      await apiFetch(`/api/officers/${resetTarget.id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ newPassword }),
      });
      notify('success', `Password updated for ${resetTarget.user?.username}. Active sessions revoked.`);
      setResetTarget(null);
      setNewPassword('');
    } catch (e: unknown) {
      notify('error', e instanceof Error ? e.message : 'Password reset failed');
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-body-sm text-light-on-surface-variant">
            <Link to="/dashboard" className="hover:text-light-primary">Dashboard</Link>
            <span>/</span>
            <span className="text-light-on-surface font-label">User Management</span>
          </nav>
          <h1 className="font-headline text-headline-lg text-light-on-surface">ERP User Accounts &amp; Role Assignment</h1>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/roles" className="px-3.5 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-md">
            Configure Role Matrix
          </Link>
          <Link to="/officers" className="btn-green px-4 py-2 rounded font-label text-label-md">
            + Add Officer &amp; Account
          </Link>
        </div>
      </div>

      {loading ? (
        <LoadingState label="Loading ERP user accounts..." />
      ) : (
        <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                <tr>
                  <th className="px-4 py-3 font-label text-label-md">Username</th>
                  <th className="px-4 py-3 font-label text-label-md">Officer / Staff Name</th>
                  <th className="px-4 py-3 font-label text-label-md">Assigned Role</th>
                  <th className="px-4 py-3 font-label text-label-md">Account Status</th>
                  <th className="px-4 py-3 font-label text-label-md text-right">Security Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {officers.map((o) => (
                  <tr key={o.id} className="hover:bg-light-surface-container-low">
                    <td className="px-4 py-3 font-mono text-mono-md text-light-primary">{o.user?.username || '—'}</td>
                    <td className="px-4 py-3">
                      <div className="font-label text-label-md">{o.fullNameEn}</div>
                      <div className="font-body text-body-sm text-light-on-surface-variant">{o.designation} • {o.department.name}</div>
                    </td>
                    <td className="px-4 py-3">
                      {hasPermission('system:manage') && o.user ? (
                        <select
                          aria-label={`Role for ${o.user.username}`}
                          value={o.user.role.id}
                          onChange={(e) => handleRoleChange(o, e.target.value)}
                          className="rounded border border-light-outline-variant px-2.5 py-1.5 text-body-sm bg-white"
                        >
                          {roles.map((r) => (
                            <option key={r.id} value={r.id}>{r.name}</option>
                          ))}
                        </select>
                      ) : (
                        <span className="font-label text-label-sm">{o.user?.role.name || 'No Login'}</span>
                      )}
                    </td>
                    <td className="px-4 py-3"><StatusBadge status={o.status} /></td>
                    <td className="px-4 py-3 text-right">
                      {hasPermission('system:manage') && (
                        <div className="inline-flex items-center gap-1.5">
                          <CrudButtons
                            compact
                            canEdit={true}
                            canDelete={hasPermission('officers:delete')}
                            onView={() => setViewUser(o)}
                            onEdit={() => setResetTarget(o)}
                            onDelete={() => setDeleteUser(o)}
                          />
                          <button
                            type="button"
                            onClick={() => handleToggleActive(o)}
                            className="px-2.5 py-1 rounded border border-light-outline-variant font-label text-label-sm"
                          >
                            {o.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <Modal open={Boolean(resetTarget)} onClose={() => setResetTarget(null)} title={`Reset Password (${resetTarget?.user?.username})`}>
        <form onSubmit={handleResetPassword} className="flex flex-col gap-3">
          <input type="password" required minLength={8} placeholder="New password (min 8 chars)" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="rounded border border-light-outline-variant px-3 py-2" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setResetTarget(null)} className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md">Cancel</button>
            <button type="submit" className="btn-green px-4 py-2 rounded font-label text-label-md">Update Password</button>
          </div>
        </form>
      </Modal>
      <Modal open={Boolean(viewUser)} onClose={() => setViewUser(null)} title={`User Account Details (${viewUser?.user?.username})`}>
        {viewUser && (
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-body-sm">
            <div><dt className="font-label text-label-sm text-light-on-surface-variant">Username</dt><dd className="font-mono">{viewUser.user?.username || '—'}</dd></div>
            <div><dt className="font-label text-label-sm text-light-on-surface-variant">Full Name</dt><dd>{viewUser.fullNameEn}</dd></div>
            <div><dt className="font-label text-label-sm text-light-on-surface-variant">Role</dt><dd>{viewUser.user?.role.name || '—'}</dd></div>
            <div><dt className="font-label text-label-sm text-light-on-surface-variant">Department</dt><dd>{viewUser.department.name}</dd></div>
          </dl>
        )}
      </Modal>

      <ConfirmDeleteModal
        open={Boolean(deleteUser)}
        onClose={() => setDeleteUser(null)}
        title="Confirm Deactivate & Delete User Account"
        deleting={busy}
        details={
          deleteUser
            ? [
                { label: 'Username', value: deleteUser.user?.username || deleteUser.officerCode },
                { label: 'Officer', value: deleteUser.fullNameEn },
                { label: 'Role', value: deleteUser.user?.role.name || '—' },
              ]
            : []
        }
        onConfirm={async () => {
          if (!deleteUser) return;
          setBusy(true);
          try {
            await apiFetch(`/api/officers/${deleteUser.id}`, { method: 'DELETE' });
            notify('success', `User ${deleteUser.user?.username || deleteUser.officerCode} archived & deactivated.`);
            setDeleteUser(null);
            await load();
          } catch (err: unknown) {
            notify('error', err instanceof Error ? err.message : 'Delete failed');
          } finally {
            setBusy(false);
          }
        }}
      />
    </div>
  );
}
