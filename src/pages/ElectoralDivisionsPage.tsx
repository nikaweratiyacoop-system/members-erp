import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { apiFetch } from '../lib/api';
import { useAuth } from '../lib/auth';
import { ConfirmDeleteModal, CrudButtons, EditFormFooter, LoadingState, Modal, StatusBadge } from '../components/ui';

interface ElectoralDivisionRow {
  id: string;
  code: string;
  name: string;
  nameSi: string | null;
  nameTa: string | null;
  description: string | null;
  isActive: boolean;
  _count: { members: number; pollingStations: number; gnDivisions: number };
}

interface MemberLite {
  id: string;
  membershipNo: string;
  fullNameEn: string;
  nicMasked: string;
  mobile: string;
  gnDivision: string;
  status: string;
}

export function ElectoralDivisionsPage() {
  const { hasPermission, notify } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = (searchParams.get('tab') as 'list' | 'reports' | 'import') || 'list';

  const [items, setItems] = useState<ElectoralDivisionRow[]>([]);
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [viewItem, setViewItem] = useState<ElectoralDivisionRow | null>(null);
  const [assignedMembers, setAssignedMembers] = useState<MemberLite[]>([]);
  const [editModal, setEditModal] = useState<{ mode: 'add' | 'edit'; data: Partial<ElectoralDivisionRow> } | null>(null);
  const [deleteItem, setDeleteItem] = useState<ElectoralDivisionRow | null>(null);

  const [assignModal, setAssignModal] = useState<ElectoralDivisionRow | null>(null);
  const [allMembers, setAllMembers] = useState<MemberLite[]>([]);
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);

  const [importCsvText, setImportCsvText] = useState('code,name,nameSi,nameTa\nED-22,Dalukgalla,දලුක්ගල්ල,தலுக்கல்ல');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const p = new URLSearchParams({ q, status: statusFilter });
      const res = await apiFetch<{ items: ElectoralDivisionRow[] }>(`/api/admin-areas/electoral-divisions?${p.toString()}`);
      setItems(res.items);
    } catch (e: unknown) {
      notify('error', e instanceof Error ? e.message : 'Failed to load electoral divisions');
    } finally {
      setLoading(false);
    }
  }, [q, statusFilter, notify]);

  useEffect(() => {
    load();
  }, [load]);

  const openViewMembers = async (ed: ElectoralDivisionRow) => {
    setViewItem(ed);
    try {
      const res = await apiFetch<{ items: MemberLite[] }>(`/api/admin-areas/electoral-divisions/${ed.id}/members`);
      setAssignedMembers(res.items);
    } catch {
      setAssignedMembers([]);
    }
  };

  const openAssignMembers = async (ed: ElectoralDivisionRow) => {
    setAssignModal(ed);
    setSelectedMemberIds([]);
    try {
      const res = await apiFetch<{ items: MemberLite[] }>('/api/members?limit=50');
      setAllMembers(res.items);
    } catch {
      setAllMembers([]);
    }
  };

  const handleToggleActive = async (ed: ElectoralDivisionRow) => {
    try {
      await apiFetch(`/api/admin-areas/electoral-divisions/${ed.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !ed.isActive }),
      });
      notify('success', `${ed.code} marked ${!ed.isActive ? 'Active' : 'Inactive'}.`);
      await load();
    } catch (e: unknown) {
      notify('error', e instanceof Error ? e.message : 'Status update failed');
    }
  };

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const lines = importCsvText.trim().split(/\r?\n/).slice(1).filter(Boolean);
      const rows = lines.map((line) => {
        const [code, name, nameSi, nameTa] = line.split(',').map((s) => s.trim());
        return { code, name, nameSi, nameTa };
      });
      const res = await apiFetch<{ count: number }>('/api/admin-areas/electoral-divisions/import', {
        method: 'POST',
        body: JSON.stringify({ rows }),
      });
      notify('success', `Imported/updated ${res.count} Electoral Division(s).`);
      setSearchParams({ tab: 'list' });
      await load();
    } catch (err: unknown) {
      notify('error', err instanceof Error ? err.message : 'Import failed');
    } finally {
      setBusy(false);
    }
  };

  const totalAssignedMembers = items.reduce((s, x) => s + x._count.members, 0);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-body-sm text-light-on-surface-variant">
            <Link to="/dashboard" className="hover:text-light-primary">Dashboard</Link>
            <span>/</span>
            <span>Administrative Areas</span>
            <span>/</span>
            <span className="text-light-on-surface font-label">Electoral Divisions</span>
          </nav>
          <h1 className="font-headline text-headline-lg text-light-on-surface">Electoral Division Management</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/api/admin-areas/electoral-divisions/export/csv"
            className="px-3.5 py-2 rounded border border-soft-gold bg-soft-gold-tint text-on-soft-gold-tint font-label text-label-md"
          >
            Export CSV
          </a>
          {hasPermission('system:manage') && (
            <button
              type="button"
              onClick={() => setEditModal({ mode: 'add', data: { code: '', name: '', nameSi: '', nameTa: '', isActive: true } })}
              className="btn-green px-4 py-2 rounded font-label text-label-md"
            >
              + Add Electoral Division
            </button>
          )}
        </div>
      </div>

      {/* Submenu Tabs */}
      <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'list', label: `All Electoral Divisions (${items.length})` },
            { id: 'import', label: 'Import Division Data' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSearchParams(t.id === 'list' ? {} : { tab: t.id })}
              className={`px-3.5 py-1.5 rounded font-label text-label-sm ${activeTab === t.id ? 'bg-light-primary text-light-on-primary' : 'bg-light-surface-container-low text-light-on-surface'}`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/admin-areas/polling-stations"
            className="px-3.5 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-low font-label text-label-sm text-light-primary hover:bg-light-primary-container"
          >
            Manage Polling Stations →
          </Link>
          <Link
            to="/admin-areas/gn-divisions"
            className="px-3.5 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-low font-label text-label-sm text-light-on-surface hover:bg-light-surface-container"
          >
            GN Divisions →
          </Link>
        </div>
      </div>

      {activeTab === 'list' && (
        <>
          <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-8 relative flex items-center">
              <span className="material-symbols-outlined absolute left-3 text-light-on-surface-variant text-title-md">search</span>
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search by division code, English, Sinhala, or Tamil name..."
                className="w-full rounded border border-light-outline-variant bg-light-surface-container-low pl-10 pr-3 py-2 text-body-md"
              />
            </div>
            <div className="md:col-span-4">
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md">
                <option value="ALL">Status: All Divisions</option>
                <option value="ACTIVE">Active Only</option>
                <option value="INACTIVE">Inactive Only</option>
              </select>
            </div>
          </section>

          {loading ? (
            <LoadingState label="Loading 21+ Electoral Divisions..." />
          ) : (
            <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                    <tr>
                      <th className="px-4 py-3 font-label text-label-md">Code</th>
                      <th className="px-4 py-3 font-label text-label-md">Division Name (EN / සිංහල / தமிழ்)</th>
                      <th className="px-4 py-3 font-label text-label-md">Members</th>
                      <th className="px-4 py-3 font-label text-label-md">Stations</th>
                      <th className="px-4 py-3 font-label text-label-md">Status</th>
                      <th className="px-4 py-3 font-label text-label-md text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant">
                    {items.map((ed) => (
                      <tr key={ed.id} className="hover:bg-light-surface-container-low">
                        <td className="px-4 py-3 font-mono text-mono-md font-semibold text-light-primary">{ed.code}</td>
                        <td className="px-4 py-3">
                          <div className="font-label text-label-md">{ed.name}</div>
                          {(ed.nameSi || ed.nameTa) && (
                            <div className="text-body-sm text-light-on-surface-variant">{[ed.nameSi, ed.nameTa].filter(Boolean).join(' • ')}</div>
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums">{ed._count.members}</td>
                        <td className="px-4 py-3 font-mono tabular-nums">{ed._count.pollingStations}</td>
                        <td className="px-4 py-3"><StatusBadge status={ed.isActive ? 'ACTIVE' : 'INACTIVE'} /></td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {hasPermission('members:edit') && (
                              <button
                                type="button"
                                onClick={() => openAssignMembers(ed)}
                                title="Assign Members"
                                className="px-2 py-1 rounded border border-light-outline-variant bg-white hover:bg-light-surface-container font-label text-label-sm"
                              >
                                Assign
                              </button>
                            )}
                            {hasPermission('system:manage') && (
                              <button
                                type="button"
                                onClick={() => handleToggleActive(ed)}
                                className="px-2 py-1 rounded border border-light-outline-variant bg-white font-label text-label-sm"
                              >
                                {ed.isActive ? 'Deactivate' : 'Activate'}
                              </button>
                            )}
                            <CrudButtons
                              compact
                              canEdit={hasPermission('system:manage')}
                              canDelete={hasPermission('system:manage')}
                              onView={() => openViewMembers(ed)}
                              onEdit={() => setEditModal({ mode: 'edit', data: { ...ed } })}
                              onDelete={() => setDeleteItem(ed)}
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
      )}

      {activeTab === 'reports' && (
        <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-5 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-headline text-title-md">Electoral Division Distribution Report</h2>
              <p className="text-body-sm text-light-on-surface-variant">Total Divisions: {items.length} • Total Assigned Members: {totalAssignedMembers}</p>
            </div>
            <button type="button" onClick={() => window.print()} className="px-3.5 py-1.5 rounded border border-light-outline-variant font-label text-label-sm">
              Print Report
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {items.map((ed) => (
              <div key={ed.id} className="p-3.5 rounded border border-light-outline-variant bg-light-surface-container-low flex items-center justify-between">
                <div>
                  <div className="font-mono text-label-sm text-light-primary">{ed.code}</div>
                  <div className="font-label text-label-md">{ed.name}</div>
                </div>
                <div className="text-right font-mono text-body-sm">
                  <div>{ed._count.members} Members</div>
                  <div className="text-light-on-surface-variant">{ed._count.pollingStations} Stations</div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {activeTab === 'import' && (
        <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-5 flex flex-col gap-4 max-w-2xl">
          <h2 className="font-headline text-title-md">Import Electoral Division CSV</h2>
          <p className="text-body-sm text-light-on-surface-variant">Format: <code>code,name,nameSi,nameTa</code></p>
          <form onSubmit={handleImport} className="flex flex-col gap-3">
            <textarea rows={6} value={importCsvText} onChange={(e) => setImportCsvText(e.target.value)} className="rounded border border-light-outline-variant p-3 font-mono text-body-sm" />
            <button type="submit" disabled={busy} className="btn-green self-start px-5 py-2 rounded font-label text-label-md">
              {busy ? 'Importing...' : 'Import / Upsert Divisions'}
            </button>
          </form>
        </section>
      )}

      {/* View Assigned Members Modal */}
      <Modal open={Boolean(viewItem)} onClose={() => setViewItem(null)} title={`${viewItem?.code} — ${viewItem?.name} (Assigned Members)`} maxWidth="max-w-2xl">
        {viewItem && (
          <div className="flex flex-col gap-3">
            <p className="text-body-sm text-light-on-surface-variant">
              Sinhala: {viewItem.nameSi || '—'} • Tamil: {viewItem.nameTa || '—'} • Status: {viewItem.isActive ? 'Active' : 'Inactive'}
            </p>
            {assignedMembers.length === 0 ? (
              <p className="text-body-sm text-light-on-surface-variant">No members currently assigned to this Electoral Division.</p>
            ) : (
              <div className="divide-y divide-light-outline-variant border border-light-outline-variant rounded max-h-72 overflow-y-auto">
                {assignedMembers.map((m) => (
                  <Link key={m.id} to={`/members/${m.id}`} className="p-2.5 flex items-center justify-between hover:bg-light-surface-container-low">
                    <div>
                      <span className="font-mono text-label-sm text-light-primary">{m.membershipNo}</span> — <span className="font-label text-body-sm">{m.fullNameEn}</span>
                    </div>
                    <StatusBadge status={m.status} />
                  </Link>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Add / Edit Electoral Division Modal */}
      <Modal open={Boolean(editModal)} onClose={() => setEditModal(null)} title={editModal?.mode === 'edit' ? 'Edit Electoral Division' : 'Add Electoral Division'}>
        {editModal && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                if (editModal.mode === 'add') {
                  await apiFetch('/api/admin-areas/electoral-divisions', {
                    method: 'POST',
                    body: JSON.stringify(editModal.data),
                  });
                  notify('success', 'Electoral Division added.');
                } else {
                  await apiFetch(`/api/admin-areas/electoral-divisions/${editModal.data.id}`, {
                    method: 'PATCH',
                    body: JSON.stringify(editModal.data),
                  });
                  notify('success', 'Electoral Division updated.');
                }
                setEditModal(null);
                await load();
              } catch (err: unknown) {
                notify('error', err instanceof Error ? err.message : 'Save failed');
              } finally {
                setBusy(false);
              }
            }}
            className="flex flex-col gap-3"
          >
            <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Division Code *</span><input type="text" required value={editModal.data.code || ''} onChange={(e) => setEditModal({ ...editModal, data: { ...editModal.data, code: e.target.value } })} className="rounded border border-light-outline-variant px-3 py-2 font-mono" /></label>
            <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Division Name (English) *</span><input type="text" required value={editModal.data.name || ''} onChange={(e) => setEditModal({ ...editModal, data: { ...editModal.data, name: e.target.value } })} className="rounded border border-light-outline-variant px-3 py-2" /></label>
            <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Name in Sinhala (සිංහල)</span><input type="text" value={editModal.data.nameSi || ''} onChange={(e) => setEditModal({ ...editModal, data: { ...editModal.data, nameSi: e.target.value } })} className="rounded border border-light-outline-variant px-3 py-2" /></label>
            <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Name in Tamil (தமிழ்)</span><input type="text" value={editModal.data.nameTa || ''} onChange={(e) => setEditModal({ ...editModal, data: { ...editModal.data, nameTa: e.target.value } })} className="rounded border border-light-outline-variant px-3 py-2" /></label>
            <EditFormFooter onCancel={() => setEditModal(null)} saving={busy} updateLabel={editModal.mode === 'edit' ? 'UPDATE' : 'SAVE'} />
          </form>
        )}
      </Modal>

      {/* Assign Members Modal */}
      <Modal open={Boolean(assignModal)} onClose={() => setAssignModal(null)} title={`Assign Members to ${assignModal?.code} — ${assignModal?.name}`} maxWidth="max-w-xl">
        {assignModal && (
          <div className="flex flex-col gap-3">
            <div className="max-h-72 overflow-y-auto divide-y divide-light-outline-variant border border-light-outline-variant rounded">
              {allMembers.map((m) => (
                <label key={m.id} className="p-2.5 flex items-center gap-3 cursor-pointer hover:bg-light-surface-container-low">
                  <input
                    type="checkbox"
                    checked={selectedMemberIds.includes(m.id)}
                    onChange={(e) =>
                      setSelectedMemberIds((prev) => (e.target.checked ? [...prev, m.id] : prev.filter((id) => id !== m.id)))
                    }
                  />
                  <span className="font-mono text-label-sm text-light-primary">{m.membershipNo}</span>
                  <span className="text-body-sm">{m.fullNameEn}</span>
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
                    await apiFetch(`/api/admin-areas/electoral-divisions/${assignModal.id}/assign-members`, {
                      method: 'POST',
                      body: JSON.stringify({ memberIds: selectedMemberIds }),
                    });
                    notify('success', `Assigned ${selectedMemberIds.length} member(s).`);
                    setAssignModal(null);
                    await load();
                  } finally {
                    setBusy(false);
                  }
                }}
                className="btn-green px-4 py-2 rounded font-label text-label-md"
              >
                Assign Selected ({selectedMemberIds.length})
              </button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDeleteModal
        open={Boolean(deleteItem)}
        onClose={() => setDeleteItem(null)}
        title="Confirm Delete Electoral Division"
        deleting={busy}
        details={
          deleteItem
            ? [
                { label: 'Code', value: deleteItem.code },
                { label: 'Name', value: deleteItem.name },
                { label: 'Assigned Members', value: String(deleteItem._count.members) },
              ]
            : []
        }
        onConfirm={async () => {
          if (!deleteItem) return;
          setBusy(true);
          try {
            await apiFetch(`/api/admin-areas/electoral-divisions/${deleteItem.id}`, { method: 'DELETE' });
            notify('success', `Deleted ${deleteItem.code}.`);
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
