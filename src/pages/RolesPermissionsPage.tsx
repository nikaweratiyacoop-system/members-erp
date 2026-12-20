import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../lib/api';
import { useAuth } from '../lib/auth';
import { LoadingState, Modal } from '../components/ui';

interface RoleItem {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  isSystem: boolean;
  userCount: number;
  permissionCodes: string[];
}

const MODULES = [
  { key: 'dashboard', label: 'Dashboard' },
  { key: 'members', label: 'Member Management' },
  { key: 'registration', label: 'Member Registration & Approval' },
  { key: 'documents_qr', label: 'Member Documents & QR Cards' },
  { key: 'officers', label: 'Officers & Staff' },
  { key: 'finance', label: 'Financial & Share Contributions' },
  { key: 'sms', label: 'SMS Management' },
  { key: 'system', label: 'System Settings & Audit Logs' },
];
const ACTIONS = ['view', 'create', 'edit', 'delete', 'approve', 'export', 'manage'];

export function RolesPermissionsPage() {
  const { hasPermission, notify } = useAuth();
  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [draftCodes, setDraftCodes] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleDesc, setNewRoleDesc] = useState('');

  const load = useCallback(async (preferId?: string) => {
    setLoading(true);
    try {
      const res = await apiFetch<{ roles: RoleItem[] }>('/api/roles');
      setRoles(res.roles);
      const target = res.roles.find((r) => r.id === (preferId || selectedId)) || res.roles[0];
      if (target) {
        setSelectedId(target.id);
        setDraftCodes(target.permissionCodes);
      }
    } catch (e: unknown) {
      notify('error', e instanceof Error ? e.message : 'Failed to load RBAC matrix');
    } finally {
      setLoading(false);
    }
  }, [selectedId, notify]);

  useEffect(() => {
    load();
  }, []);

  const currentRole = roles.find((r) => r.id === selectedId) || null;
  const canManage = hasPermission('system:manage');

  const togglePerm = (code: string) => {
    if (!canManage) return;
    setDraftCodes((prev) => (prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]));
  };

  const handleSavePermissions = async () => {
    if (!currentRole) return;
    try {
      await apiFetch(`/api/roles/${currentRole.id}/permissions`, {
        method: 'PUT',
        body: JSON.stringify({ permissionCodes: draftCodes }),
      });
      notify('success', `Saved permissions for "${currentRole.name}".`);
      await load(currentRole.id);
    } catch (e: unknown) {
      notify('error', e instanceof Error ? e.message : 'Failed to save permissions');
    }
  };

  const handleDuplicate = async () => {
    if (!currentRole) return;
    try {
      const res = await apiFetch<{ role: { id: string } }>(`/api/roles/${currentRole.id}/duplicate`, {
        method: 'POST',
      });
      notify('success', 'Role duplicated.');
      await load(res.role.id);
    } catch (e: unknown) {
      notify('error', e instanceof Error ? e.message : 'Duplicate failed');
    }
  };

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ role: { id: string } }>('/api/roles', {
        method: 'POST',
        body: JSON.stringify({
          name: newRoleName,
          description: newRoleDesc,
          permissionCodes: ['dashboard:view', 'members:view'],
        }),
      });
      setCreateOpen(false);
      setNewRoleName('');
      setNewRoleDesc('');
      notify('success', 'Custom role created.');
      await load(res.role.id);
    } catch (e: unknown) {
      notify('error', e instanceof Error ? e.message : 'Create failed');
    }
  };

  if (loading) return <LoadingState label="Loading RBAC permission matrix..." />;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-body-sm text-light-on-surface-variant">
            <Link to="/dashboard" className="hover:text-light-primary">Dashboard</Link>
            <span>/</span>
            <span className="text-light-on-surface font-label">Roles &amp; Permissions (RBAC)</span>
          </nav>
          <h1 className="font-headline text-headline-lg text-light-on-surface">Role-Based Access Control Matrix</h1>
        </div>
        {canManage && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDuplicate}
              className="px-3.5 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-md"
            >
              Duplicate Role
            </button>
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="btn-green px-4 py-2 rounded font-label text-label-md"
            >
              + Create Custom Role
            </button>
          </div>
        )}
      </div>

      {/* Security Enforcement Banner */}
      <div className="rounded-lg bg-soft-gold-tint border border-soft-gold px-4 py-3 flex items-center gap-3">
        <span className="material-symbols-outlined text-on-soft-gold-tint text-title-lg">security</span>
        <p className="font-body text-body-md text-on-soft-gold-tint">
          <strong>Backend-Enforced Least Privilege:</strong> Permissions are validated server-side. Users cannot escalate their own privileges, and all role edits are recorded in the Audit Log.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Roles List */}
        <aside className="lg:col-span-3 bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-3 flex flex-col gap-1">
          <span className="px-2 py-1 font-label text-label-sm text-light-on-surface-variant uppercase">
            Configurable Roles ({roles.length})
          </span>
          {roles.map((r) => {
            const active = r.id === selectedId;
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => {
                  setSelectedId(r.id);
                  setDraftCodes(r.permissionCodes);
                }}
                className={`px-3 py-2 rounded text-left flex justify-between items-center transition-colors ${
                  active
                    ? 'bg-light-primary text-light-on-primary font-label text-label-md'
                    : 'font-body text-body-md hover:bg-light-surface-container'
                }`}
              >
                <span className="truncate">{r.name}</span>
                <span className="font-mono text-label-sm tabular-nums">{r.userCount}</span>
              </button>
            );
          })}
        </aside>

        {/* Matrix */}
        {currentRole && (
          <section className="lg:col-span-9 bg-light-surface-container-lowest border border-light-outline-variant rounded-lg overflow-hidden flex flex-col">
            <div className="px-5 py-4 border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-headline text-headline-md text-light-on-surface">
                  {currentRole.name} — Permission Matrix
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Assigned to {currentRole.userCount} account(s) • {currentRole.description || 'Custom institutional role'}
                </p>
              </div>
              {canManage && (
                <button
                  type="button"
                  onClick={handleSavePermissions}
                  className="btn-green px-4 py-2 rounded font-label text-label-md"
                >
                  Save Role Permissions
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <tr>
                    <th className="px-4 py-3 font-label text-label-md">Module</th>
                    {ACTIONS.map((a) => (
                      <th key={a} className="px-3 py-3 font-label text-label-sm text-center capitalize">{a}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {MODULES.map((mod) => (
                    <tr key={mod.key}>
                      <td className="px-4 py-2.5 font-label text-label-md">{mod.label}</td>
                      {ACTIONS.map((act) => {
                        const code = `${mod.key}:${act}`;
                        const checked = draftCodes.includes(code);
                        return (
                          <td key={code} className="text-center">
                            <input
                              type="checkbox"
                              aria-label={`${mod.label} ${act}`}
                              checked={checked}
                              disabled={!canManage}
                              onChange={() => togglePerm(code)}
                              className="rounded text-light-primary focus:ring-light-primary disabled:opacity-60"
                            />
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Custom Role">
        <form onSubmit={handleCreateRole} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">Role Name *</span>
            <input type="text" required value={newRoleName} onChange={(e) => setNewRoleName(e.target.value)} className="rounded border border-light-outline-variant px-3 py-2" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">Description</span>
            <textarea rows={2} value={newRoleDesc} onChange={(e) => setNewRoleDesc(e.target.value)} className="rounded border border-light-outline-variant px-3 py-2" />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md">Cancel</button>
            <button type="submit" className="btn-green px-4 py-2 rounded font-label text-label-md">Create Role</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
