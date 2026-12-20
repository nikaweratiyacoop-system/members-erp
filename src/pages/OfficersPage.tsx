import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Avatar, ConfirmDeleteModal, CrudButtons, EditFormFooter, LoadingState, Modal, StatusBadge } from '../components/ui';

interface OfficerRow {
  id: string;
  officerCode: string;
  fullNameEn: string;
  fullNameSi: string | null;
  fullNameTa: string | null;
  nicMasked: string;
  mobile: string;
  email: string | null;
  departmentId: string;
  department: { id: string; name: string };
  designation: string;
  institutionName?: string | null;
  recommenderCategory?: string | null;
  employmentType: string;
  appointmentDate: string;
  photoPath: string | null;
  responsibilitiesList: string[];
  status: string;
  user: {
    id: string;
    username: string;
    isActive: boolean;
    role: { id: string; name: string; slug: string };
  } | null;
}

export function OfficersPage() {
  const { hasPermission, notify } = useAuth();
  const [items, setItems] = useState<OfficerRow[]>([]);
  const [stats, setStats] = useState({ total: 0, active: 0, inactive: 0 });
  const [departments, setDepartments] = useState<Array<{ id: string; code: string; name: string }>>([]);
  const [roles, setRoles] = useState<Array<{ id: string; name: string; slug: string }>>([]);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);

  const [selectedOfficer, setSelectedOfficer] = useState<OfficerRow | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [deptOpen, setDeptOpen] = useState(false);
  const [newDept, setNewDept] = useState({ code: '', name: '' });

  const [form, setForm] = useState({
    fullNameEn: '',
    fullNameSi: '',
    fullNameTa: '',
    nic: '',
    mobile: '',
    email: '',
    departmentId: '',
    designation: '',
    institutionName: 'Nikaweriya Cooperative Society',
    recommenderCategory: 'STAFF',
    employmentType: 'Permanent',
    roleId: '',
    initialPassword: 'Officer@2026',
    responsibilitiesText: 'Member Onboarding, Field Verification',
  });

  const [resetPwOpen, setResetPwOpen] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [editOfficer, setEditOfficer] = useState<OfficerRow | null>(null);
  const [deleteOfficer, setDeleteOfficer] = useState<OfficerRow | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [offRes, deptRes, roleRes] = await Promise.all([
        apiFetch<{ items: OfficerRow[]; stats: { total: number; active: number; inactive: number } }>(
          `/api/officers?q=${encodeURIComponent(q)}`
        ),
        apiFetch<{ departments: Array<{ id: string; code: string; name: string }> }>('/api/officers/departments'),
        hasPermission('system:view')
          ? apiFetch<{ roles: Array<{ id: string; name: string; slug: string }> }>('/api/roles')
          : Promise.resolve({ roles: [] }),
      ]);
      setItems(offRes.items);
      setStats(offRes.stats);
      setDepartments(deptRes.departments);
      if (roleRes.roles.length > 0) {
        setRoles(roleRes.roles);
      }
      setForm((prev) => ({
        ...prev,
        departmentId: prev.departmentId || deptRes.departments[0]?.id || '',
        roleId: prev.roleId || roleRes.roles.find((r) => r.slug === 'membership-officer')?.id || roleRes.roles[0]?.id || '',
      }));
    } catch (e: unknown) {
      notify('error', e instanceof Error ? e.message : 'Failed to load officers');
    } finally {
      setLoading(false);
    }
  }, [q, hasPermission, notify]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreateOfficer = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/officers', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          responsibilities: form.responsibilitiesText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        }),
      });
      setCreateOpen(false);
      setForm({
        ...form,
        fullNameEn: '',
        fullNameSi: '',
        fullNameTa: '',
        nic: '',
        mobile: '',
        email: '',
        designation: '',
      });
      notify('success', 'Officer & user account created successfully.');
      await load();
    } catch (err: unknown) {
      notify('error', err instanceof Error ? err.message : 'Failed to create officer');
    }
  };

  const handleToggleStatus = async (o: OfficerRow) => {
    const nextStatus = o.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    try {
      await apiFetch(`/api/officers/${o.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      notify('success', `Officer ${o.officerCode} marked ${nextStatus}.`);
      await load();
      if (selectedOfficer?.id === o.id) setSelectedOfficer(null);
    } catch (err: unknown) {
      notify('error', err instanceof Error ? err.message : 'Status update failed');
    }
  };

  const handleRoleUpdate = async (o: OfficerRow, roleId: string) => {
    try {
      await apiFetch(`/api/officers/${o.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ roleId }),
      });
      notify('success', `Updated system role for ${o.fullNameEn}.`);
      await load();
    } catch (err: unknown) {
      notify('error', err instanceof Error ? err.message : 'Role update failed');
    }
  };

  const handlePhotoUpload = async (officerId: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const fd = new FormData();
      fd.append('photo', f);
      await apiFetch(`/api/officers/${officerId}/photo`, { method: 'POST', body: fd });
      notify('success', 'Officer photo updated.');
      await load();
    } catch (err: unknown) {
      notify('error', err instanceof Error ? err.message : 'Photo upload failed');
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOfficer) return;
    try {
      await apiFetch(`/api/officers/${selectedOfficer.id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ newPassword }),
      });
      setResetPwOpen(false);
      setNewPassword('');
      notify('success', `Password reset for ${selectedOfficer.officerCode}.`);
    } catch (err: unknown) {
      notify('error', err instanceof Error ? err.message : 'Reset failed');
    }
  };

  const handleAddDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/officers/departments', {
        method: 'POST',
        body: JSON.stringify(newDept),
      });
      setDeptOpen(false);
      setNewDept({ code: '', name: '' });
      notify('success', 'Department created.');
      await load();
    } catch (err: unknown) {
      notify('error', err instanceof Error ? err.message : 'Failed to create department');
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-body-sm text-light-on-surface-variant">
            <Link to="/dashboard" className="hover:text-light-primary">Dashboard</Link>
            <span>/</span>
            <span className="text-light-on-surface font-label">Officers &amp; Staff</span>
          </nav>
          <h1 className="font-headline text-headline-lg text-light-on-surface">Officers &amp; Staff Management</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {hasPermission('officers:create') && (
            <>
              <button
                type="button"
                onClick={() => setDeptOpen(true)}
                className="px-3.5 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface-container font-label text-label-md"
              >
                + Manage Departments
              </button>
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="btn-green inline-flex items-center gap-1.5 px-4 py-2 rounded font-label text-label-md"
              >
                <span className="material-symbols-outlined text-title-md">person_add</span>
                Add New Officer
              </button>
            </>
          )}
        </div>
      </div>

      {/* KPI Summary */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4">
          <span className="font-label text-label-md text-light-on-surface-variant">Total Officers</span>
          <div className="font-headline text-headline-lg tabular-nums mt-1">{stats.total}</div>
        </article>
        <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4">
          <span className="font-label text-label-md text-light-on-surface-variant">Active Officers</span>
          <div className="font-headline text-headline-lg text-success tabular-nums mt-1">{stats.active}</div>
        </article>
        <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4">
          <span className="font-label text-label-md text-light-on-surface-variant">Inactive / Deactivated</span>
          <div className="font-headline text-headline-lg text-light-error tabular-nums mt-1">{stats.inactive}</div>
        </article>
      </section>

      {/* Search */}
      <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4">
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search officers by ID, Name, Designation, or NIC..."
          className="w-full max-w-md rounded border border-light-outline-variant bg-light-surface-container-low px-3 py-2 text-body-md"
        />
      </div>

      {/* Directory & Profile Split */}
      {loading ? (
        <LoadingState label="Loading officers directory..." />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <section className="xl:col-span-8 bg-light-surface-container-lowest border border-light-outline-variant rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <tr>
                    <th className="px-4 py-3 font-label text-label-md">Officer ID</th>
                    <th className="px-4 py-3 font-label text-label-md">Officer Name</th>
                    <th className="px-4 py-3 font-label text-label-md hidden md:table-cell">Designation &amp; Dept</th>
                    <th className="px-4 py-3 font-label text-label-md">Assigned Role</th>
                    <th className="px-4 py-3 font-label text-label-md">Status</th>
                    <th className="px-4 py-3 font-label text-label-md text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {items.map((o) => (
                    <tr key={o.id} className="hover:bg-light-surface-container-low">
                      <td className="px-4 py-3 font-mono text-mono-md text-light-primary">{o.officerCode}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <Avatar name={o.fullNameEn} src={o.photoPath} size="sm" />
                          <div>
                            <div className="font-label text-label-md">{o.fullNameEn}</div>
                            <div className="font-mono text-body-sm text-light-on-surface-variant">{o.mobile}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 hidden md:table-cell">
                        <div className="font-body text-body-sm">{o.designation}</div>
                        <div className="font-body text-body-sm text-light-on-surface-variant">{o.department.name}</div>
                      </td>
                      <td className="px-4 py-3 font-label text-label-sm">{o.user?.role.name || '—'}</td>
                      <td className="px-4 py-3">
                        <StatusBadge status={o.status} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedOfficer(o)}
                          className="px-2.5 py-1 rounded border border-light-outline-variant font-label text-label-sm hover:bg-light-surface-container"
                        >
                          View Profile
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Officer Profile Panel */}
          <aside className="xl:col-span-4 bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-5 flex flex-col gap-4">
            {selectedOfficer ? (
              <>
                <div className="flex items-center gap-3 border-b border-light-outline-variant pb-4">
                  <Avatar name={selectedOfficer.fullNameEn} src={selectedOfficer.photoPath} size="lg" />
                  <div>
                    <h2 className="font-headline text-title-md text-light-on-surface">
                      {selectedOfficer.fullNameEn} ({selectedOfficer.officerCode})
                    </h2>
                    <p className="font-body text-body-sm text-light-on-surface-variant">{selectedOfficer.designation}</p>
                    <StatusBadge status={selectedOfficer.status} />
                  </div>
                </div>

                {hasPermission('officers:edit') && (
                  <label className="cursor-pointer self-start px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-low font-label text-label-sm">
                    Upload Officer Photo
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => handlePhotoUpload(selectedOfficer.id, e)} />
                  </label>
                )}

                <div className="flex flex-col gap-1 text-body-sm">
                  <div><strong>Department:</strong> {selectedOfficer.department.name}</div>
                  <div><strong>NIC (Masked):</strong> <span className="font-mono">{selectedOfficer.nicMasked}</span></div>
                  <div><strong>Mobile:</strong> <span className="font-mono">{selectedOfficer.mobile}</span></div>
                  <div><strong>Email:</strong> {selectedOfficer.email || '—'}</div>
                </div>

                {roles.length > 0 && hasPermission('officers:edit') && selectedOfficer.user && (
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm">Assigned System Role</span>
                    <select
                      value={selectedOfficer.user.role.id}
                      onChange={(e) => handleRoleUpdate(selectedOfficer, e.target.value)}
                      className="rounded border border-light-outline-variant px-3 py-1.5 text-body-sm"
                    >
                      {roles.map((r) => (
                        <option key={r.id} value={r.id}>{r.name}</option>
                      ))}
                    </select>
                  </label>
                )}

                <div>
                  <span className="font-label text-label-sm text-light-on-surface-variant uppercase">Assigned Responsibilities</span>
                  <ul className="mt-1.5 flex flex-wrap gap-1.5">
                    {selectedOfficer.responsibilitiesList.map((r) => (
                      <li key={r} className="px-2.5 py-1 rounded bg-soft-gold-tint text-on-soft-gold-tint font-label text-label-sm">
                        {r}
                      </li>
                    ))}
                  </ul>
                </div>

                {hasPermission('officers:edit') && (
                  <div className="pt-3 border-t border-light-outline-variant flex flex-wrap gap-2">
                    <CrudButtons
                      canEdit={hasPermission('officers:edit')}
                      canDelete={hasPermission('officers:delete')}
                      onEdit={() => setEditOfficer({ ...selectedOfficer })}
                      onDelete={() => setDeleteOfficer(selectedOfficer)}
                    />
                    <button
                      type="button"
                      onClick={() => handleToggleStatus(selectedOfficer)}
                      className={`px-3 py-1.5 rounded font-label text-label-sm ${
                        selectedOfficer.status === 'ACTIVE'
                          ? 'bg-light-error-container text-light-on-error-container'
                          : 'bg-success-container text-on-success-container'
                      }`}
                    >
                      {selectedOfficer.status === 'ACTIVE' ? 'Deactivate Account' : 'Activate Account'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setResetPwOpen(true)}
                      className="px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-sm"
                    >
                      Reset Access Password
                    </button>
                  </div>
                )}
              </>
            ) : (
              <p className="text-body-sm text-light-on-surface-variant">
                Select an officer from the directory to view profile, responsibilities, or manage account status.
              </p>
            )}
          </aside>
        </div>
      )}

      {/* Add Officer Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Register New Officer / Staff Member" maxWidth="max-w-2xl">
        <form onSubmit={handleCreateOfficer} className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">Full Name (English) *</span>
            <input type="text" required value={form.fullNameEn} onChange={(e) => setForm({ ...form, fullNameEn: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">Name in Sinhala</span>
            <input type="text" value={form.fullNameSi} onChange={(e) => setForm({ ...form, fullNameSi: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">NIC Number *</span>
            <input type="text" required value={form.nic} onChange={(e) => setForm({ ...form, nic: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2 font-mono" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">Mobile Number *</span>
            <input type="tel" required value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2 font-mono" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">Email Address</span>
            <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">Department *</span>
            <select value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2">
              {departments.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">Designation *</span>
            <input type="text" required value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} placeholder="e.g. Field Officer" className="rounded border border-light-outline-variant px-3 py-2" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">Recommender Category</span>
            <select value={form.recommenderCategory} onChange={(e) => setForm({ ...form, recommenderCategory: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2">
              <option value="STAFF">Internal Society Staff</option>
              <option value="CHAIRMAN">Cooperative Society Chairman</option>
              <option value="SECRETARY">Cooperative Society Secretary</option>
              <option value="GRAMA_NILADHARI">Grama Niladhari Officer</option>
              <option value="WORKPLACE_HEAD">Head of Workplace / Institution</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">Institution / Office Name</span>
            <input type="text" value={form.institutionName} onChange={(e) => setForm({ ...form, institutionName: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">Assigned System Role *</span>
            <select value={form.roleId} onChange={(e) => setForm({ ...form, roleId: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2">
              {roles.map((r) => (
                <option key={r.id} value={r.id}>{r.name}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">Initial Account Password *</span>
            <input type="text" required minLength={8} value={form.initialPassword} onChange={(e) => setForm({ ...form, initialPassword: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2 font-mono" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">Responsibilities (comma-separated)</span>
            <input type="text" value={form.responsibilitiesText} onChange={(e) => setForm({ ...form, responsibilitiesText: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" />
          </label>
          <div className="md:col-span-2 flex justify-end gap-2 pt-3">
            <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md">Cancel</button>
            <button type="submit" className="btn-green px-4 py-2 rounded font-label text-label-md">Save &amp; Create Officer</button>
          </div>
        </form>
      </Modal>

      {/* Reset Password Modal */}
      <Modal open={resetPwOpen} onClose={() => setResetPwOpen(false)} title="Reset Officer Password">
        <form onSubmit={handleResetPassword} className="flex flex-col gap-3">
          <p className="text-body-sm text-light-on-surface-variant">
            Setting a new password will revoke active sessions for {selectedOfficer?.officerCode}.
          </p>
          <input
            type="password"
            required
            minLength={8}
            placeholder="New password (min 8 chars)"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="rounded border border-light-outline-variant px-3 py-2"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setResetPwOpen(false)} className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md">Cancel</button>
            <button type="submit" className="btn-green px-4 py-2 rounded font-label text-label-md">Reset Password</button>
          </div>
        </form>
      </Modal>

      {/* Add Department Modal */}
      <Modal open={deptOpen} onClose={() => setDeptOpen(false)} title="Add Department">
        <form onSubmit={handleAddDepartment} className="flex flex-col gap-3">
          <input type="text" required placeholder="Department Code (e.g. DEPT-IT)" value={newDept.code} onChange={(e) => setNewDept({ ...newDept, code: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2 font-mono" />
          <input type="text" required placeholder="Department Name" value={newDept.name} onChange={(e) => setNewDept({ ...newDept, name: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setDeptOpen(false)} className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md">Cancel</button>
            <button type="submit" className="btn-green px-4 py-2 rounded font-label text-label-md">Create Department</button>
          </div>
        </form>
      </Modal>

      {/* Edit Officer Modal */}
      <Modal open={Boolean(editOfficer)} onClose={() => setEditOfficer(null)} title={`Edit Officer — ${editOfficer?.officerCode}`}>
        {editOfficer && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                await apiFetch(`/api/officers/${editOfficer.id}`, {
                  method: 'PATCH',
                  body: JSON.stringify({
                    fullNameEn: editOfficer.fullNameEn,
                    mobile: editOfficer.mobile,
                    email: editOfficer.email || '',
                    designation: editOfficer.designation,
                    departmentId: editOfficer.departmentId,
                  }),
                });
                setEditOfficer(null);
                notify('success', `Officer ${editOfficer.officerCode} updated.`);
                await load();
              } catch (err: unknown) {
                notify('error', err instanceof Error ? err.message : 'Update failed');
              } finally {
                setBusy(false);
              }
            }}
            className="flex flex-col gap-3"
          >
            <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Full Name *</span><input type="text" required value={editOfficer.fullNameEn} onChange={(e) => setEditOfficer({ ...editOfficer, fullNameEn: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" /></label>
            <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Designation *</span><input type="text" required value={editOfficer.designation} onChange={(e) => setEditOfficer({ ...editOfficer, designation: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" /></label>
            <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Mobile *</span><input type="text" required value={editOfficer.mobile} onChange={(e) => setEditOfficer({ ...editOfficer, mobile: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2 font-mono" /></label>
            <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Email</span><input type="email" value={editOfficer.email || ''} onChange={(e) => setEditOfficer({ ...editOfficer, email: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" /></label>
            <EditFormFooter onCancel={() => setEditOfficer(null)} saving={busy} />
          </form>
        )}
      </Modal>

      {/* Delete Officer Confirmation */}
      <ConfirmDeleteModal
        open={Boolean(deleteOfficer)}
        onClose={() => setDeleteOfficer(null)}
        title="Confirm Archive / Delete Officer"
        deleting={busy}
        details={
          deleteOfficer
            ? [
                { label: 'Officer Code', value: deleteOfficer.officerCode },
                { label: 'Full Name', value: deleteOfficer.fullNameEn },
                { label: 'Designation', value: deleteOfficer.designation },
              ]
            : []
        }
        onConfirm={async () => {
          if (!deleteOfficer) return;
          setBusy(true);
          try {
            await apiFetch(`/api/officers/${deleteOfficer.id}`, { method: 'DELETE' });
            notify('success', `Officer ${deleteOfficer.officerCode} archived & deactivated.`);
            setDeleteOfficer(null);
            setSelectedOfficer(null);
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
