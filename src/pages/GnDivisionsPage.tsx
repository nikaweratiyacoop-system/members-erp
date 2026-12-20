import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { apiFetch } from '../lib/api';
import { useAuth } from '../lib/auth';
import { ConfirmDeleteModal, CrudButtons, EditFormFooter, LoadingState, Modal, StatusBadge } from '../components/ui';
import { clearGnDivisionCache } from '../components/GnDivisionSelect';

interface GnDivisionRow {
  id: string;
  code: string;
  name: string;
  nameSi: string | null;
  nameTa: string | null;
  dsDivision: string;
  district: string;
  electoralDivisionId: string | null;
  electoralDivision: { id: string; code: string; name: string } | null;
  pollingDivision?: { id: string; code: string; name: string } | null;
  gnOfficerId: string | null;
  gnOfficer: { id: string; officerCode: string; fullNameEn: string; mobile: string; designation: string } | null;
  contactPhone: string | null;
  contactEmail: string | null;
  officeAddress: string | null;
  isActive: boolean;
  _count: { members: number; pollingStations: number };
}

export function GnDivisionsPage() {
  const { hasPermission, notify } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = (searchParams.get('tab') as 'list' | 'reports' | 'import') || 'list';
  const [gnImportPreview, setGnImportPreview] = useState<{
    fileName: string;
    totalRows: number;
    validRows: Array<{ code: string; name: string; status: 'NEW' | 'UPDATE' }>;
    duplicateRows: Array<{ rowNum: number; code: string; reason: string }>;
    invalidRows: Array<{ rowNum: number; reason: string }>;
  } | null>(null);
  const [gnImportSummary, setGnImportSummary] = useState<{ createdCount: number; updatedCount: number } | null>(null);

  const [items, setItems] = useState<GnDivisionRow[]>([]);
  const [electoralDivisions, setElectoralDivisions] = useState<Array<{ id: string; code: string; name: string }>>([]);
  const [officers, setOfficers] = useState<Array<{ id: string; officerCode: string; fullNameEn: string; designation: string }>>([]);
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [viewItem, setViewItem] = useState<GnDivisionRow | null>(null);
  const [assignedMembers, setAssignedMembers] = useState<Array<{ id: string; membershipNo: string; fullNameEn: string; status: string }>>([]);
  const [editModal, setEditModal] = useState<{ mode: 'add' | 'edit'; data: Partial<GnDivisionRow> } | null>(null);
  const [deleteItem, setDeleteItem] = useState<GnDivisionRow | null>(null);

  const [assignModal, setAssignModal] = useState<GnDivisionRow | null>(null);
  const [allMembers, setAllMembers] = useState<Array<{ id: string; membershipNo: string; fullNameEn: string; gnDivision: string }>>([]);
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const p = new URLSearchParams({ q, status: statusFilter });
      const [gnRes, edRes, offRes] = await Promise.all([
        apiFetch<{ items: GnDivisionRow[] }>(`/api/admin-areas/gn-divisions?${p.toString()}`),
        apiFetch<{ items: Array<{ id: string; code: string; name: string }> }>('/api/admin-areas/electoral-divisions'),
        apiFetch<{ items: Array<{ id: string; officerCode: string; fullNameEn: string; designation: string }> }>('/api/officers'),
      ]);
      setItems(gnRes.items);
      setElectoralDivisions(edRes.items);
      setOfficers(offRes.items);
    } catch (e: unknown) {
      notify('error', e instanceof Error ? e.message : 'Failed to load GN Divisions');
    } finally {
      setLoading(false);
    }
  }, [q, statusFilter, notify]);

  useEffect(() => {
    load();
  }, [load]);

  const openView = async (gn: GnDivisionRow) => {
    setViewItem(gn);
    try {
      const res = await apiFetch<{ items: Array<{ id: string; membershipNo: string; fullNameEn: string; status: string }> }>(
        `/api/admin-areas/gn-divisions/${gn.id}/members`
      );
      setAssignedMembers(res.items);
    } catch {
      setAssignedMembers([]);
    }
  };

  const openAssign = async (gn: GnDivisionRow) => {
    setAssignModal(gn);
    setSelectedMemberIds([]);
    try {
      const res = await apiFetch<{ items: Array<{ id: string; membershipNo: string; fullNameEn: string; gnDivision: string }> }>('/api/members?limit=50');
      setAllMembers(res.items);
    } catch {
      setAllMembers([]);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-body-sm text-light-on-surface-variant">
            <Link to="/dashboard" className="hover:text-light-primary">Dashboard</Link>
            <span>/</span>
            <span>Administrative Areas</span>
            <span>/</span>
            <span className="text-light-on-surface font-label">GN Divisions</span>
          </nav>
          <h1 className="font-headline text-headline-lg text-light-on-surface">GN Division Management</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a href="/api/admin-areas/gn-divisions/export/csv" className="btn-green px-3.5 py-2 rounded font-label text-label-md">
            Export CSV
          </a>
          <a href="/api/admin-areas/gn-divisions/export/xlsx" className="btn-green px-3.5 py-2 rounded font-label text-label-md">
            Export Excel
          </a>
          {hasPermission('system:manage') && (
            <button
              type="button"
              onClick={() =>
                setEditModal({
                  mode: 'add',
                  data: { code: '', name: '', nameSi: '', nameTa: '', dsDivision: 'Nikaweratiya', district: 'Kurunegala', isActive: true },
                })
              }
              className="btn-green px-4 py-2 rounded font-label text-label-md"
            >
              + Add GN Division
            </button>
          )}
        </div>
      </div>

      <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-2 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSearchParams({})}
          className={`px-3.5 py-1.5 rounded font-label text-label-sm ${activeTab === 'list' ? 'bg-light-primary text-light-on-primary' : 'bg-light-surface-container-low text-light-on-surface'}`}
        >
          All GN Divisions ({items.length})
        </button>
        <button
          type="button"
          onClick={() => setSearchParams({ tab: 'reports' })}
          className={`px-3.5 py-1.5 rounded font-label text-label-sm ${activeTab === 'reports' ? 'bg-light-primary text-light-on-primary' : 'bg-light-surface-container-low text-light-on-surface'}`}
        >
          GN Division Reports
        </button>
        {hasPermission('system:manage') && (
          <button
            type="button"
            onClick={() => setSearchParams({ tab: 'import' })}
            className={`px-3.5 py-1.5 rounded font-label text-label-sm ${activeTab === 'import' ? 'bg-light-primary text-light-on-primary' : 'bg-light-surface-container-low text-light-on-surface'}`}
          >
            Import CSV / XLSX
          </button>
        )}
      </div>

      {activeTab === 'list' ? (
        <>
          <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-8 relative flex items-center">
              <span className="material-symbols-outlined absolute left-3 text-light-on-surface-variant text-title-md">search</span>
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search GN code, English/Sinhala/Tamil name, or DS Division..."
                className="w-full rounded border border-light-outline-variant bg-light-surface-container-low pl-10 pr-3 py-2 text-body-md"
              />
            </div>
            <div className="md:col-span-4">
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md">
                <option value="ALL">Status: All GN Divisions</option>
                <option value="ACTIVE">Active Only</option>
                <option value="INACTIVE">Inactive Only</option>
              </select>
            </div>
          </section>

          {loading ? (
            <LoadingState label="Loading GN Divisions..." />
          ) : (
            <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                    <tr>
                      <th className="px-4 py-3 font-label text-label-md">GN Number</th>
                      <th className="px-4 py-3 font-label text-label-md">GN Division Name</th>
                      <th className="px-4 py-3 font-label text-label-md">Member Count</th>
                      <th className="px-4 py-3 font-label text-label-md">Status</th>
                      <th className="px-4 py-3 font-label text-label-md text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant">
                    {items.map((gn) => (
                      <tr key={gn.id} className="hover:bg-light-surface-container-low">
                        <td className="px-4 py-3 font-mono text-mono-md text-light-primary">GN {gn.code}</td>
                        <td className="px-4 py-3">
                          <div className="font-label text-label-md">GN {gn.code} - {gn.name}</div>
                          <div className="text-xs text-light-on-surface-variant mt-0.5">
                            Polling Division: <strong className="text-light-primary">{gn.pollingDivision?.name || 'Unassigned'}</strong>
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums">{gn._count.members}</td>
                        <td className="px-4 py-3"><StatusBadge status={gn.isActive ? 'ACTIVE' : 'INACTIVE'} /></td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {hasPermission('members:edit') && (
                              <button type="button" onClick={() => openAssign(gn)} className="px-2 py-1 rounded border border-light-outline-variant bg-white font-label text-label-sm">
                                Assign
                              </button>
                            )}
                            {hasPermission('system:manage') && (
                              <button
                                type="button"
                                onClick={async () => {
                                  await apiFetch(`/api/admin-areas/gn-divisions/${gn.id}`, {
                                    method: 'PATCH',
                                    body: JSON.stringify({ isActive: !gn.isActive }),
                                  });
                                  notify('success', `${gn.name} ${!gn.isActive ? 'activated' : 'deactivated'}.`);
                                  await load();
                                }}
                                className="px-2 py-1 rounded border border-light-outline-variant bg-white font-label text-label-sm"
                              >
                                {gn.isActive ? 'Deactivate' : 'Activate'}
                              </button>
                            )}
                            <CrudButtons
                              compact
                              canEdit={hasPermission('system:manage')}
                              canDelete={hasPermission('system:manage')}
                              onView={() => openView(gn)}
                              onEdit={() => setEditModal({ mode: 'edit', data: { ...gn } })}
                              onDelete={() => setDeleteItem(gn)}
                            />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      ) : (
        <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h2 className="font-headline text-title-md">GN Division Member &amp; Officer Summary Report</h2>
            <button type="button" onClick={() => window.print()} className="px-3.5 py-1.5 rounded border border-light-outline-variant font-label text-label-sm">
              Print Report
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {items.map((gn) => (
              <div key={gn.id} className="p-3.5 rounded border border-light-outline-variant bg-light-surface-container-low">
                <div className="font-label text-label-md text-light-primary">{gn.code} — {gn.name}</div>
                <div className="font-mono text-body-sm mt-1">{gn._count.members} Members • {gn._count.pollingStations} Stations</div>
              </div>
            ))}
          </div>
        </section>
      )}

      {activeTab === 'import' && (
        <section className="bg-white border border-light-outline-variant rounded-lg p-5 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-headline text-title-md">Import GN Divisions (CSV / XLSX)</h2>
              <p className="text-body-sm text-light-on-surface-variant">
                Columns: <span className="font-mono">GN Number, GN Division Name</span>. Duplicate &amp; invalid rows are shown before committing.
              </p>
            </div>
            <label className="cursor-pointer btn-green px-4 py-2 rounded font-label text-label-md">
              Select CSV / XLSX File
              <input
                type="file"
                accept=".csv,.xlsx,.xls"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  setGnImportSummary(null);
                  const fd = new FormData();
                  fd.append('file', f);
                  try {
                    const prev = await apiFetch<NonNullable<typeof gnImportPreview>>('/api/admin-areas/gn-divisions/import/preview', {
                      method: 'POST',
                      body: fd,
                    });
                    setGnImportPreview(prev);
                  } catch (err: unknown) {
                    notify('error', err instanceof Error ? err.message : 'Preview failed');
                  }
                }}
              />
            </label>
          </div>

          {gnImportPreview && (
            <div className="flex flex-col gap-3 border-t border-light-outline-variant pt-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded border bg-slate-50"><div className="text-xs text-slate-500">Total Rows</div><div className="text-xl font-bold">{gnImportPreview.totalRows}</div></div>
                <div className="p-3 rounded border border-emerald-200 bg-emerald-50"><div className="text-xs text-emerald-700">Valid (New/Update)</div><div className="text-xl font-bold text-emerald-900">{gnImportPreview.validRows.length}</div></div>
                <div className="p-3 rounded border border-amber-200 bg-amber-50"><div className="text-xs text-amber-700">Duplicates</div><div className="text-xl font-bold text-amber-900">{gnImportPreview.duplicateRows.length}</div></div>
                <div className="p-3 rounded border border-rose-200 bg-rose-50"><div className="text-xs text-rose-700">Invalid</div><div className="text-xl font-bold text-rose-900">{gnImportPreview.invalidRows.length}</div></div>
              </div>

              {(gnImportPreview.duplicateRows.length > 0 || gnImportPreview.invalidRows.length > 0) && (
                <div className="p-3 rounded bg-amber-50 border border-amber-200 text-xs text-amber-900 max-h-32 overflow-y-auto">
                  {gnImportPreview.duplicateRows.map((d) => <div key={`d-${d.rowNum}`}>Row {d.rowNum} ({d.code}): {d.reason}</div>)}
                  {gnImportPreview.invalidRows.map((i) => <div key={`i-${i.rowNum}`}>Row {i.rowNum}: {i.reason}</div>)}
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={busy || gnImportPreview.validRows.length === 0}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      const res = await apiFetch<{ createdCount: number; updatedCount: number }>('/api/admin-areas/gn-divisions/import/commit', {
                        method: 'POST',
                        body: JSON.stringify({ rows: gnImportPreview.validRows.map((r) => ({ code: r.code, name: r.name })) }),
                      });
                      setGnImportSummary(res);
                      clearGnDivisionCache();
                      notify('success', `GN Import complete: ${res.createdCount} created, ${res.updatedCount} updated.`);
                      await load();
                    } catch (err: unknown) {
                      notify('error', err instanceof Error ? err.message : 'Import failed');
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="btn-green px-5 py-2 rounded font-label text-label-md"
                >
                  Confirm Import ({gnImportPreview.validRows.length})
                </button>
              </div>
            </div>
          )}

          {gnImportSummary && (
            <div className="p-3 rounded bg-emerald-50 border border-emerald-200 text-sm text-emerald-900">
              Import Summary: <strong>{gnImportSummary.createdCount}</strong> created, <strong>{gnImportSummary.updatedCount}</strong> updated.
            </div>
          )}
        </section>
      )}

      {/* View GN Members */}
      <Modal open={Boolean(viewItem)} onClose={() => setViewItem(null)} title={`GN Division — ${viewItem?.name}`} maxWidth="max-w-2xl">
        {viewItem && (
          <div className="flex flex-col gap-3">
            <h3 className="font-label text-label-md">Assigned Members ({assignedMembers.length})</h3>
            <div className="divide-y divide-light-outline-variant border border-light-outline-variant rounded max-h-64 overflow-y-auto">
              {assignedMembers.length === 0 ? (
                <p className="p-3 text-body-sm text-light-on-surface-variant">No members assigned yet.</p>
              ) : (
                assignedMembers.map((m) => (
                  <Link key={m.id} to={`/members/${m.id}`} className="p-2.5 flex items-center justify-between hover:bg-light-surface-container-low">
                    <span><span className="font-mono text-light-primary">{m.membershipNo}</span> — {m.fullNameEn}</span>
                    <StatusBadge status={m.status} />
                  </Link>
                ))
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Add / Edit GN Division */}
      <Modal open={Boolean(editModal)} onClose={() => setEditModal(null)} title={editModal?.mode === 'edit' ? 'Edit GN Division' : 'Add New GN Division'} maxWidth="max-w-2xl">
        {editModal && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                if (editModal.mode === 'add') {
                  await apiFetch('/api/admin-areas/gn-divisions', { method: 'POST', body: JSON.stringify(editModal.data) });
                  notify('success', 'GN Division created.');
                } else {
                  await apiFetch(`/api/admin-areas/gn-divisions/${editModal.data.id}`, { method: 'PATCH', body: JSON.stringify(editModal.data) });
                  notify('success', 'GN Division updated.');
                }
                setEditModal(null);
                await load();
              } catch (err: unknown) {
                notify('error', err instanceof Error ? err.message : 'Save failed');
              } finally {
                setBusy(false);
              }
            }}
            className="grid grid-cols-1 md:grid-cols-2 gap-3"
          >
            <label className="flex flex-col gap-1"><span className="font-label text-label-sm">GN Code *</span><input type="text" required value={editModal.data.code || ''} onChange={(e) => setEditModal({ ...editModal, data: { ...editModal.data, code: e.target.value } })} className="rounded border border-light-outline-variant px-3 py-2 font-mono" /></label>
            <label className="flex flex-col gap-1"><span className="font-label text-label-sm">GN Name (English) *</span><input type="text" required value={editModal.data.name || ''} onChange={(e) => setEditModal({ ...editModal, data: { ...editModal.data, name: e.target.value } })} className="rounded border border-light-outline-variant px-3 py-2" /></label>
            <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Name in Sinhala (සිංහල)</span><input type="text" value={editModal.data.nameSi || ''} onChange={(e) => setEditModal({ ...editModal, data: { ...editModal.data, nameSi: e.target.value } })} className="rounded border border-light-outline-variant px-3 py-2" /></label>
            <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Name in Tamil (தமிழ்)</span><input type="text" value={editModal.data.nameTa || ''} onChange={(e) => setEditModal({ ...editModal, data: { ...editModal.data, nameTa: e.target.value } })} className="rounded border border-light-outline-variant px-3 py-2" /></label>
            <div className="md:col-span-2"><EditFormFooter onCancel={() => setEditModal(null)} saving={busy} updateLabel={editModal.mode === 'edit' ? 'UPDATE' : 'SAVE'} /></div>
          </form>
        )}
      </Modal>

      {/* Assign / Reassign Members Modal */}
      <Modal open={Boolean(assignModal)} onClose={() => setAssignModal(null)} title={`Assign / Reassign Members to ${assignModal?.name}`} maxWidth="max-w-xl">
        {assignModal && (
          <div className="flex flex-col gap-3">
            <div className="max-h-72 overflow-y-auto divide-y divide-light-outline-variant border border-light-outline-variant rounded">
              {allMembers.map((m) => (
                <label key={m.id} className="p-2.5 flex items-center justify-between gap-2 cursor-pointer hover:bg-light-surface-container-low">
                  <div className="flex items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={selectedMemberIds.includes(m.id)}
                      onChange={(e) => setSelectedMemberIds((p) => (e.target.checked ? [...p, m.id] : p.filter((id) => id !== m.id)))}
                    />
                    <span className="font-mono text-label-sm text-light-primary">{m.membershipNo}</span>
                    <span className="text-body-sm">{m.fullNameEn}</span>
                  </div>
                  <span className="text-label-sm text-light-on-surface-variant">{m.gnDivision}</span>
                </label>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAssignModal(null)} className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md">CANCEL</button>
              <button
                type="button"
                disabled={selectedMemberIds.length === 0 || busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await apiFetch(`/api/admin-areas/gn-divisions/${assignModal.id}/assign-members`, {
                      method: 'POST',
                      body: JSON.stringify({ memberIds: selectedMemberIds }),
                    });
                    notify('success', `Assigned ${selectedMemberIds.length} member(s) to ${assignModal.name}.`);
                    setAssignModal(null);
                    await load();
                  } finally {
                    setBusy(false);
                  }
                }}
                className="btn-green px-4 py-2 rounded font-label text-label-md"
              >
                Assign / Reassign ({selectedMemberIds.length})
              </button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDeleteModal
        open={Boolean(deleteItem)}
        onClose={() => setDeleteItem(null)}
        title="Confirm Delete GN Division"
        deleting={busy}
        details={deleteItem ? [{ label: 'Code', value: deleteItem.code }, { label: 'Name', value: deleteItem.name }, { label: 'Members', value: String(deleteItem._count.members) }] : []}
        onConfirm={async () => {
          if (!deleteItem) return;
          setBusy(true);
          try {
            await apiFetch(`/api/admin-areas/gn-divisions/${deleteItem.id}`, { method: 'DELETE' });
            notify('success', `Deleted ${deleteItem.name}.`);
            setDeleteItem(null);
            await load();
          } catch (err: unknown) {
            notify('error', err instanceof Error ? err.message : 'Delete blocked');
          } finally {
            setBusy(false);
          }
        }}
      />
    </div>
  );
}
