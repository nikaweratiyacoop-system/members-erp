import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { apiFetch } from '../lib/api';
import { useAuth } from '../lib/auth';
import { clearGnDivisionCache } from '../components/GnDivisionSelect';
import { EditFormFooter, LoadingState, Modal, StatusBadge } from '../components/ui';

interface AssignedGnLite {
  id: string;
  code: string;
  name: string;
}

interface PollingDivisionRow {
  id: string;
  code: string;
  name: string;
  nameSi: string | null;
  isActive: boolean;
  assignedGnDivisions: AssignedGnLite[];
  _count: { members: number; assignedGnDivisions: number };
}

interface FullGnRow {
  id: string;
  code: string;
  name: string;
  pollingDivisionId: string | null;
  pollingDivision: { id: string; code: string; name: string } | null;
}

export function PollingStationsPage() {
  const { hasPermission, notify } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = (searchParams.get('tab') as 'list' | 'import') || 'list';

  const [items, setItems] = useState<PollingDivisionRow[]>([]);
  const [allGns, setAllGns] = useState<FullGnRow[]>([]);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  // Detailed Edit & GN Assignment View
  const [editingPd, setEditingPd] = useState<PollingDivisionRow | null>(null);
  const [pdNameInput, setPdNameInput] = useState('');
  const [selectedGnIds, setSelectedGnIds] = useState<string[]>([]);
  const [gnSearch, setGnSearch] = useState('');
  const [reassignConfirm, setReassignConfirm] = useState<FullGnRow[] | null>(null);

  // View Details Modal
  const [viewPd, setViewPd] = useState<PollingDivisionRow | null>(null);
  const [pdDetails, setPdDetails] = useState<{
    totalMembers: number;
    unassignedGnCount: number;
    gnBreakdown: Array<{ gnDivisionId: string | null; gnDivision: string; count: number }>;
    filteredTotal: number;
    page: number;
    totalPages: number;
    members: Array<{
      id: string;
      membershipNo: string;
      fullNameEn: string;
      fullNameSi: string | null;
      mobile: string;
      gnDivision: string;
      gnDivisionId: string | null;
      status: string;
    }>;
  } | null>(null);
  const [pdMemberSearch, setPdMemberSearch] = useState('');
  const [pdGnFilter, setPdGnFilter] = useState('ALL');
  const [pdPage, setPdPage] = useState(1);
  const [pdDetailsLoading, setPdDetailsLoading] = useState(false);

  const loadPdDetails = useCallback(async (pdId: string, qStr: string, gnF: string, pg: number) => {
    setPdDetailsLoading(true);
    try {
      const p = new URLSearchParams({ q: qStr, gnFilter: gnF, page: String(pg), limit: '20' });
      const res = await apiFetch<NonNullable<typeof pdDetails>>(`/api/admin-areas/polling-stations/${pdId}/details?${p.toString()}`);
      setPdDetails(res);
    } catch {
      setPdDetails(null);
    } finally {
      setPdDetailsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (viewPd) {
      loadPdDetails(viewPd.id, pdMemberSearch, pdGnFilter, pdPage);
    }
  }, [viewPd, pdMemberSearch, pdGnFilter, pdPage, loadPdDetails]);

  // Add New Polling Division Modal
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newPdForm, setNewPdForm] = useState({ code: '', name: '' });

  // Bulk Import Preview
  const [importPreview, setImportPreview] = useState<{
    fileName: string;
    totalRows: number;
    validRows: Array<{ name: string }>;
    duplicateRows: Array<{ rowNum: number; name: string; reason: string }>;
    invalidRows: Array<{ rowNum: number; reason: string }>;
  } | null>(null);
  const [importSummary, setImportSummary] = useState<{ createdCount: number; skippedCount: number } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const p = new URLSearchParams({ q });
      const [pdRes, gnRes] = await Promise.all([
        apiFetch<{ items: PollingDivisionRow[] }>(`/api/admin-areas/polling-stations?${p.toString()}`),
        apiFetch<{ items: FullGnRow[] }>('/api/admin-areas/gn-divisions?status=ACTIVE'),
      ]);
      setItems(pdRes.items);
      const sortedGns = [...gnRes.items].sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
      setAllGns(sortedGns);
    } catch (e: unknown) {
      notify('error', e instanceof Error ? e.message : 'Failed to load Polling Divisions');
    } finally {
      setLoading(false);
    }
  }, [q, notify]);

  useEffect(() => {
    load();
  }, [load]);

  const openEditAssignment = (pd: PollingDivisionRow) => {
    setEditingPd(pd);
    setPdNameInput(pd.name);
    setSelectedGnIds(pd.assignedGnDivisions.map((g) => g.id));
    setGnSearch('');
    setReassignConfirm(null);
  };

  const filteredAvailableGns = useMemo(() => {
    const term = gnSearch.trim().toLowerCase();
    if (!term) return allGns;
    return allGns.filter((g) => g.code.toLowerCase().includes(term) || g.name.toLowerCase().includes(term));
  }, [allGns, gnSearch]);

  const selectedGnsList = useMemo(
    () => allGns.filter((g) => selectedGnIds.includes(g.id)),
    [allGns, selectedGnIds]
  );

  const executeSaveAssignment = async () => {
    if (!editingPd) return;
    setBusy(true);
    try {
      await apiFetch(`/api/admin-areas/polling-stations/${editingPd.id}/assign-gns`, {
        method: 'PUT',
        body: JSON.stringify({
          name: pdNameInput.trim() || editingPd.name,
          gnDivisionIds: selectedGnIds,
        }),
      });
      clearGnDivisionCache();
      setReassignConfirm(null);
      setEditingPd(null);
      notify('success', `Saved "${pdNameInput.trim()}" with ${selectedGnIds.length} GN Division(s).`);
      await load();
    } catch (err: unknown) {
      notify('error', err instanceof Error ? err.message : 'Failed to save assignment');
    } finally {
      setBusy(false);
    }
  };

  const handleRequestSave = () => {
    if (!editingPd) return;
    const conflicts = allGns.filter(
      (g) => selectedGnIds.includes(g.id) && g.pollingDivisionId && g.pollingDivisionId !== editingPd.id
    );
    if (conflicts.length > 0) {
      setReassignConfirm(conflicts);
    } else {
      executeSaveAssignment();
    }
  };

  if (editingPd) {
    return (
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-light-on-surface-variant">
              <button type="button" onClick={() => setEditingPd(null)} className="hover:underline">
                Polling Division Management
              </button>
              <span>/</span>
              <span className="font-semibold text-light-primary">{editingPd.name}</span>
            </nav>
            <h1 className="font-headline text-2xl font-bold text-light-on-surface">
              Polling Division: {editingPd.name}
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setEditingPd(null)}
              className="px-4 py-2 rounded-lg border border-light-outline-variant bg-white text-sm font-semibold"
            >
              ← Back to List
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleRequestSave}
              className="btn-green px-5 py-2 rounded-lg text-sm font-semibold"
            >
              {busy ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </div>

        {/* A. Polling Division Name */}
        <section className="bg-white border border-light-outline-variant rounded-xl p-5 flex flex-col gap-3 shadow-sm">
          <h2 className="font-headline text-title-md">A. Polling Division Name</h2>
          <div className="max-w-md">
            <input
              type="text"
              aria-label="Polling Division Name"
              value={pdNameInput}
              onChange={(e) => setPdNameInput(e.target.value)}
              className="w-full rounded-lg border border-light-outline-variant px-3.5 py-2 text-body-md font-semibold"
            />
          </div>
        </section>

        {/* B. Assign GN Divisions (All 101 from DB) */}
        <section className="bg-white border border-light-outline-variant rounded-xl p-5 flex flex-col gap-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-headline text-title-md">B. Assign GN Divisions ({allGns.length} Available)</h2>
              <p className="text-xs text-light-on-surface-variant">
                Each GN Division can belong to only one Polling Division at a time.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedGnIds(filteredAvailableGns.map((g) => g.id))}
                className="px-3 py-1.5 rounded-lg border border-light-outline-variant bg-white text-xs font-semibold hover:bg-light-surface-container-low"
              >
                Select All ({filteredAvailableGns.length})
              </button>
              <button
                type="button"
                onClick={() => setSelectedGnIds([])}
                className="px-3 py-1.5 rounded-lg border border-light-outline-variant bg-white text-xs font-semibold hover:bg-light-surface-container-low"
              >
                Clear Selection
              </button>
            </div>
          </div>

          <input
            type="search"
            value={gnSearch}
            onChange={(e) => setGnSearch(e.target.value)}
            placeholder="Search GN by number or name (e.g. 265 or Monnekulama)..."
            className="w-full rounded-lg border border-light-outline-variant bg-light-surface-container-low px-3.5 py-2 text-sm"
          />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* AVAILABLE GN DIVISIONS */}
            <div className="border border-light-outline-variant rounded-xl overflow-hidden flex flex-col">
              <div className="bg-light-surface-container-low border-b border-light-outline-variant px-4 py-2.5 flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-light-on-surface">
                  AVAILABLE GN DIVISIONS ({filteredAvailableGns.length})
                </span>
              </div>
              <div className="max-h-96 overflow-y-auto divide-y divide-light-outline-variant">
                {filteredAvailableGns.map((gn) => {
                  const checked = selectedGnIds.includes(gn.id);
                  const otherPd = gn.pollingDivision && gn.pollingDivision.id !== editingPd.id ? gn.pollingDivision.name : null;
                  return (
                    <label
                      key={gn.id}
                      className={`px-3.5 py-2.5 flex items-center justify-between gap-2 cursor-pointer hover:bg-light-surface-container-low ${
                        checked ? 'bg-success-container/40' : ''
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) setSelectedGnIds((prev) => [...prev, gn.id]);
                            else setSelectedGnIds((prev) => prev.filter((id) => id !== gn.id));
                          }}
                        />
                        <span className="text-sm font-medium text-light-on-surface truncate">
                          GN {gn.code} - {gn.name}
                        </span>
                      </div>
                      {otherPd ? (
                        <span className="px-2 py-0.5 rounded-full bg-warning-container text-[#242424] text-[11px] font-semibold shrink-0">
                          {otherPd}
                        </span>
                      ) : checked ? (
                        <span className="px-2 py-0.5 rounded-full bg-success-container text-on-success-container text-[11px] font-semibold shrink-0">
                          Selected
                        </span>
                      ) : null}
                    </label>
                  );
                })}
              </div>
            </div>

            {/* SELECTED GN DIVISIONS */}
            <div className="border border-light-outline-variant rounded-xl overflow-hidden flex flex-col">
              <div className="bg-light-primary text-white px-4 py-2.5 flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider">
                  SELECTED GN DIVISIONS ({selectedGnsList.length})
                </span>
              </div>
              <div className="max-h-96 overflow-y-auto divide-y divide-light-outline-variant">
                {selectedGnsList.length === 0 ? (
                  <p className="p-6 text-sm text-light-on-surface-variant text-center">
                    No GN Divisions selected yet. Select from Available GN Divisions on the left.
                  </p>
                ) : (
                  selectedGnsList.map((gn) => (
                    <div key={gn.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-light-on-surface">
                        GN {gn.code} - {gn.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedGnIds((prev) => prev.filter((id) => id !== gn.id))}
                        className="text-xs font-semibold text-light-error hover:underline"
                      >
                        Remove
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Reassignment Confirmation Dialog */}
        <Modal open={Boolean(reassignConfirm)} onClose={() => setReassignConfirm(null)} title="Confirm GN Division Reassignment" maxWidth="max-w-lg">
          <div className="flex flex-col gap-4">
            <div className="p-3.5 rounded-lg bg-warning-container border border-soft-gold text-[#242424] text-sm font-semibold">
              මෙම GN වසම දැනට වෙනත් Polling Division එකකට අයත් වේ. නව Polling Division එකට මාරු කිරීමට අවශ්‍යද?
            </div>
            <div className="max-h-48 overflow-y-auto divide-y divide-light-outline-variant border rounded-lg">
              {reassignConfirm?.map((g) => (
                <div key={g.id} className="px-3 py-2 flex items-center justify-between text-xs">
                  <span className="font-semibold">GN {g.code} - {g.name}</span>
                  <span className="text-light-on-surface-variant">
                    {g.pollingDivision?.name} → <strong>{pdNameInput}</strong>
                  </span>
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReassignConfirm(null)}
                className="px-4 py-2 rounded-lg border border-light-outline-variant text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={executeSaveAssignment}
                className="btn-green px-4 py-2 rounded-lg text-xs font-semibold"
              >
                {busy ? 'Reassigning...' : 'Confirm & Reassign'}
              </button>
            </div>
          </div>
        </Modal>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-light-on-surface-variant">
            <Link to="/dashboard" className="hover:text-light-primary">Dashboard</Link>
            <span>/</span>
            <span className="text-light-on-surface font-semibold">Polling Division Management</span>
          </nav>
          <h1 className="font-headline text-headline-lg text-light-on-surface">Polling Division Management</h1>
          <p className="text-sm text-light-on-surface-variant">
            Manage Polling Divisions ({items.length}) and assign existing GN Divisions ({allGns.length}).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a href="/api/admin-areas/polling-stations/template/csv" className="btn-green px-3 py-2 rounded-lg text-xs font-semibold">
            CSV Template
          </a>
          <a href="/api/admin-areas/polling-stations/template/xlsx" className="btn-green px-3 py-2 rounded-lg text-xs font-semibold">
            Excel Template
          </a>
          {hasPermission('system:manage') && (
            <button
              type="button"
              onClick={() => {
                setNewPdForm({ code: `PD-${String(items.length + 1).padStart(2, '0')}`, name: '' });
                setAddModalOpen(true);
              }}
              className="btn-green px-4 py-2 rounded-lg font-label text-label-md"
            >
              + Add Polling Division
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="bg-white border border-light-outline-variant rounded-xl p-2 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSearchParams({})}
          className={`px-3.5 py-1.5 rounded-lg font-label text-label-sm ${activeTab === 'list' ? 'bg-light-primary text-white' : 'bg-light-surface-container-low text-light-on-surface'}`}
        >
          All Polling Divisions ({items.length})
        </button>
        {hasPermission('system:manage') && (
          <button
            type="button"
            onClick={() => setSearchParams({ tab: 'import' })}
            className={`px-3.5 py-1.5 rounded-lg font-label text-label-sm ${activeTab === 'import' ? 'bg-light-primary text-white' : 'bg-light-surface-container-low text-light-on-surface'}`}
          >
            Bulk Import Polling Divisions
          </button>
        )}
      </div>

      {activeTab === 'list' && (
        <>
          <section className="bg-white border border-light-outline-variant rounded-xl p-4">
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search Polling Division name or code..."
              className="w-full rounded-lg border border-light-outline-variant bg-light-surface-container-low px-3.5 py-2 text-body-md"
            />
          </section>

          {loading ? (
            <LoadingState label="Loading Polling Divisions..." />
          ) : (
            <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {items.map((pd) => {
                const gnCount = pd.assignedGnDivisions.length;
                const statusLabel = gnCount > 0 ? 'Assigned' : 'Not Assigned';
                return (
                  <article
                    key={pd.id}
                    data-polling-card={pd.name}
                    className="bg-white border border-light-outline-variant rounded-xl p-4 flex flex-col gap-3 shadow-sm"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="font-mono text-xs text-light-on-surface-variant">{pd.code}</span>
                        <h2 className="font-headline text-lg font-bold text-light-on-surface">{pd.name}</h2>
                      </div>
                      <StatusBadge status={statusLabel === 'Assigned' ? 'ACTIVE' : 'DRAFT'} />
                    </div>

                    <div className="flex items-center gap-2 text-xs">
                      <span className="px-2.5 py-1 rounded-full bg-light-primary-container text-light-primary font-bold">
                        {gnCount} GN Division(s)
                      </span>
                      <span className="text-light-on-surface-variant font-semibold">{statusLabel}</span>
                    </div>

                    <div className="text-xs text-light-on-surface-variant min-h-[36px]">
                      {gnCount === 0 ? (
                        <span>No GN Divisions assigned yet.</span>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {pd.assignedGnDivisions.slice(0, 4).map((g) => (
                            <span key={g.id} className="px-2 py-0.5 rounded bg-light-surface-container-low border border-light-outline-variant">
                              GN {g.code} - {g.name}
                            </span>
                          ))}
                          {gnCount > 4 && <span className="px-2 py-0.5 text-light-primary font-semibold">+{gnCount - 4} more</span>}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-light-outline-variant mt-auto">
                      <button
                        type="button"
                        onClick={() => {
                          setPdMemberSearch('');
                          setPdGnFilter('ALL');
                          setPdPage(1);
                          setViewPd(pd);
                        }}
                        className="px-3 py-1.5 rounded-lg border border-light-outline-variant bg-white text-xs font-semibold hover:bg-light-surface-container-low"
                      >
                        View Details
                      </button>
                      {hasPermission('system:manage') && (
                        <button
                          type="button"
                          onClick={() => openEditAssignment(pd)}
                          className="btn-green px-3.5 py-1.5 rounded-lg text-xs font-semibold"
                        >
                          Edit &amp; Assign GNs
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </section>
          )}
        </>
      )}

      {activeTab === 'import' && (
        <section className="bg-white border border-light-outline-variant rounded-xl p-5 flex flex-col gap-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-headline text-title-md">Bulk Import Polling Divisions (CSV / XLSX)</h2>
              <p className="text-xs text-light-on-surface-variant">
                Required column: <span className="font-mono">Polling Division Name</span>. Existing GN Divisions are never modified.
              </p>
            </div>
            <label className="cursor-pointer btn-green px-4 py-2 rounded-lg text-xs font-semibold">
              Select CSV / XLSX File
              <input
                type="file"
                accept=".csv,.xlsx,.xls"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  setImportSummary(null);
                  const fd = new FormData();
                  fd.append('file', f);
                  try {
                    const res = await apiFetch<NonNullable<typeof importPreview>>('/api/admin-areas/polling-stations/import/preview', {
                      method: 'POST',
                      body: fd,
                    });
                    setImportPreview(res);
                  } catch (err: unknown) {
                    notify('error', err instanceof Error ? err.message : 'Preview failed');
                  }
                }}
              />
            </label>
          </div>

          {importPreview && (
            <div className="flex flex-col gap-3 border-t border-light-outline-variant pt-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded border bg-slate-50"><div className="text-xs text-slate-500">Total</div><div className="text-xl font-bold">{importPreview.totalRows}</div></div>
                <div className="p-3 rounded border border-emerald-200 bg-emerald-50"><div className="text-xs text-emerald-700">New Valid</div><div className="text-xl font-bold text-emerald-900">{importPreview.validRows.length}</div></div>
                <div className="p-3 rounded border border-amber-200 bg-amber-50"><div className="text-xs text-amber-700">Duplicates</div><div className="text-xl font-bold text-amber-900">{importPreview.duplicateRows.length}</div></div>
                <div className="p-3 rounded border border-rose-200 bg-rose-50"><div className="text-xs text-rose-700">Invalid</div><div className="text-xl font-bold text-rose-900">{importPreview.invalidRows.length}</div></div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={busy || importPreview.validRows.length === 0}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      const res = await apiFetch<{ createdCount: number; skippedCount: number }>('/api/admin-areas/polling-stations/import/commit', {
                        method: 'POST',
                        body: JSON.stringify({ rows: importPreview.validRows }),
                      });
                      setImportSummary(res);
                      notify('success', `Imported ${res.createdCount} Polling Division(s).`);
                      await load();
                    } catch (err: unknown) {
                      notify('error', err instanceof Error ? err.message : 'Import failed');
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="btn-green px-5 py-2 rounded-lg text-xs font-semibold"
                >
                  Confirm Import ({importPreview.validRows.length})
                </button>
              </div>
            </div>
          )}

          {importSummary && (
            <div className="p-3 rounded bg-emerald-50 border border-emerald-200 text-sm text-emerald-900">
              Imported: <strong>{importSummary.createdCount}</strong>, Duplicates skipped: <strong>{importSummary.skippedCount}</strong>.
            </div>
          )}
        </section>
      )}

      {/* View Details Modal */}
      <Modal open={Boolean(viewPd)} onClose={() => setViewPd(null)} title={`Polling Division — ${viewPd?.name}`} maxWidth="max-w-5xl">
        {viewPd && (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="text-xs text-slate-500">Total Members</div>
                <div className="text-xl font-bold text-[var(--theme-primary)] tabular-nums">
                  {pdDetails ? pdDetails.totalMembers.toLocaleString() : viewPd._count.members.toLocaleString()}
                </div>
              </div>
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3">
                <div className="text-xs text-emerald-700">Assigned GN Divisions</div>
                <div className="text-xl font-bold text-emerald-900 tabular-nums">
                  {viewPd.assignedGnDivisions.length}
                </div>
              </div>
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                <div className="text-xs text-amber-700">Members Without GN</div>
                <div className="text-xl font-bold text-amber-900 tabular-nums">
                  {pdDetails ? pdDetails.unassignedGnCount.toLocaleString() : '—'}
                </div>
              </div>
              <div className="rounded-lg border border-sky-200 bg-sky-50 p-3">
                <div className="text-xs text-sky-700">Members With GN</div>
                <div className="text-xl font-bold text-sky-900 tabular-nums">
                  {pdDetails ? (pdDetails.totalMembers - pdDetails.unassignedGnCount).toLocaleString() : '—'}
                </div>
              </div>
            </div>

            {pdDetails && pdDetails.gnBreakdown.length > 0 && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="text-xs font-bold text-slate-700 mb-2">GN Division Breakdown</div>
                <div className="flex flex-wrap gap-1.5">
                  {pdDetails.gnBreakdown.map((b) => (
                    <button
                      key={b.gnDivisionId || 'UNASSIGNED'}
                      type="button"
                      onClick={() => {
                        setPdGnFilter(b.gnDivisionId || 'UNASSIGNED');
                        setPdPage(1);
                      }}
                      className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition-colors ${
                        (pdGnFilter === (b.gnDivisionId || 'UNASSIGNED'))
                          ? 'bg-[var(--theme-primary)] text-white border-[var(--theme-primary)]'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      {b.gnDivision}: {b.count}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                value={pdMemberSearch}
                onChange={(e) => {
                  setPdMemberSearch(e.target.value);
                  setPdPage(1);
                }}
                placeholder="Search member name, member no, NIC..."
                className="flex-1 min-w-[220px] rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
              <select
                value={pdGnFilter}
                onChange={(e) => {
                  setPdGnFilter(e.target.value);
                  setPdPage(1);
                }}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm bg-white"
              >
                <option value="ALL">All Members</option>
                <option value="UNASSIGNED">Unassigned GN Only</option>
                {pdDetails?.gnBreakdown
                  .filter((b) => b.gnDivisionId)
                  .map((b) => (
                    <option key={b.gnDivisionId!} value={b.gnDivisionId!}>
                      {b.gnDivision} ({b.count})
                    </option>
                  ))}
              </select>
            </div>

            <div className="max-h-80 overflow-y-auto border border-slate-200 rounded-lg">
              {pdDetailsLoading ? (
                <p className="p-4 text-sm text-slate-500">Loading members...</p>
              ) : !pdDetails || pdDetails.members.length === 0 ? (
                <p className="p-4 text-sm text-slate-500">No members found for this filter.</p>
              ) : (
                <table className="w-full text-left border-collapse text-sm">
                  <thead className="bg-slate-100 text-slate-700 sticky top-0">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Member No</th>
                      <th className="px-3 py-2 font-semibold">Member Name</th>
                      <th className="px-3 py-2 font-semibold">GN Division</th>
                      <th className="px-3 py-2 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {pdDetails.members.map((m) => (
                      <tr key={m.id} className="hover:bg-slate-50">
                        <td className="px-3 py-2 font-mono text-xs">{m.membershipNo}</td>
                        <td className="px-3 py-2">{m.fullNameSi || m.fullNameEn}</td>
                        <td className="px-3 py-2 text-xs">
                          <span className={m.gnDivisionId ? 'text-emerald-700 font-semibold' : 'text-amber-700 font-semibold'}>
                            {m.gnDivision}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right">
                          <Link
                            to={`/members/${m.id}`}
                            className="text-xs font-semibold text-[var(--theme-primary)] hover:underline"
                          >
                            Edit Profile
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {pdDetails && pdDetails.totalPages > 1 && (
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span>
                  Page {pdDetails.page} of {pdDetails.totalPages} ({pdDetails.filteredTotal} matching members)
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={pdPage <= 1}
                    onClick={() => setPdPage((p) => Math.max(1, p - 1))}
                    className="px-2.5 py-1 rounded border border-slate-300 disabled:opacity-50"
                  >
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={pdPage >= pdDetails.totalPages}
                    onClick={() => setPdPage((p) => p + 1)}
                    className="px-2.5 py-1 rounded border border-slate-300 disabled:opacity-50"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Add Polling Division Modal */}
      <Modal open={addModalOpen} onClose={() => setAddModalOpen(false)} title="Add New Polling Division">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              await apiFetch('/api/admin-areas/polling-stations', {
                method: 'POST',
                body: JSON.stringify({ code: newPdForm.code, name: newPdForm.name, nameSi: newPdForm.name }),
              });
              setAddModalOpen(false);
              notify('success', `Polling Division "${newPdForm.name}" created.`);
              await load();
            } catch (err: unknown) {
              notify('error', err instanceof Error ? err.message : 'Create failed');
            } finally {
              setBusy(false);
            }
          }}
          className="flex flex-col gap-3"
        >
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold">Code *</span>
            <input type="text" required value={newPdForm.code} onChange={(e) => setNewPdForm({ ...newPdForm, code: e.target.value })} className="rounded border px-3 py-2 font-mono" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold">Polling Division Name *</span>
            <input type="text" required value={newPdForm.name} onChange={(e) => setNewPdForm({ ...newPdForm, name: e.target.value })} className="rounded border px-3 py-2" />
          </label>
          <EditFormFooter onCancel={() => setAddModalOpen(false)} saving={busy} updateLabel="SAVE" />
        </form>
      </Modal>
    </div>
  );
}
