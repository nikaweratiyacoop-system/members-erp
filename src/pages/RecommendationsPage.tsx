import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../lib/api';
import { useAuth } from '../lib/auth';
import { ConfirmDeleteModal, CrudButtons, EditFormFooter, EmptyState, LoadingState, Modal, StatusBadge } from '../components/ui';

interface RecItem {
  id: string;
  stage: string;
  recommenderType: string | null;
  officerName: string | null;
  officerDesignation: string | null;
  institutionName: string | null;
  recommendationDate: string | null;
  documentPath: string | null;
  decision: string;
  remarks: string | null;
  decidedByName: string | null;
  createdAt: string;
  member: {
    id: string;
    membershipNo: string;
    fullNameEn: string;
    gnDivision: string;
    serviceCenter: string;
    status: string;
  };
}

interface OfficerOption {
  id: string;
  officerCode: string;
  fullNameEn: string;
  designation: string;
  institutionName?: string | null;
  recommenderCategory?: string | null;
}

const CATEGORIES = [
  { value: 'CHAIRMAN', label: 'Cooperative Society Chairman' },
  { value: 'SECRETARY', label: 'Cooperative Society Secretary' },
  { value: 'GN_OFFICER', label: 'Grama Niladhari Officer' },
  { value: 'WORKPLACE_HEAD', label: 'Head of Workplace / Institution' },
];

export function RecommendationsPage() {
  const { hasPermission, notify } = useAuth();
  const [items, setItems] = useState<RecItem[]>([]);
  const [members, setMembers] = useState<Array<{ id: string; membershipNo: string; fullNameEn: string }>>([]);
  const [officers, setOfficers] = useState<OfficerOption[]>([]);
  const [filterCat, setFilterCat] = useState('ALL');
  const [loading, setLoading] = useState(true);

  const [addOpen, setAddOpen] = useState(false);
  const [viewRec, setViewRec] = useState<RecItem | null>(null);
  const [editRec, setEditRec] = useState<RecItem | null>(null);
  const [deleteRec, setDeleteRec] = useState<RecItem | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    memberId: '',
    recommenderType: 'GN_OFFICER',
    officerId: '',
    officerName: '',
    officerDesignation: '',
    institutionName: '',
    recommendationDate: new Date().toISOString().slice(0, 10),
    remarks: '',
    decision: 'RECOMMENDED',
  });
  const [docFile, setDocFile] = useState<File | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = filterCat !== 'ALL' ? `?recommenderType=${filterCat}` : '';
      const [recRes, memRes, offRes] = await Promise.all([
        apiFetch<{ items: RecItem[] }>(`/api/recommendations${qs}`),
        apiFetch<{ items: Array<{ id: string; membershipNo: string; fullNameEn: string }> }>('/api/members?limit=50'),
        apiFetch<{ items: OfficerOption[] }>('/api/officers'),
      ]);
      setItems(recRes.items);
      setMembers(memRes.items);
      setOfficers(offRes.items);
      setForm((prev) => ({
        ...prev,
        memberId: prev.memberId || memRes.items[0]?.id || '',
      }));
    } catch (e: unknown) {
      notify('error', e instanceof Error ? e.message : 'Failed to load recommendations');
    } finally {
      setLoading(false);
    }
  }, [filterCat, notify]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSelectOfficer = (offId: string) => {
    const off = officers.find((o) => o.id === offId);
    if (off) {
      setForm((prev) => ({
        ...prev,
        officerId: off.id,
        officerName: off.fullNameEn,
        officerDesignation: off.designation,
        institutionName: off.institutionName || 'Nikaweriya Cooperative Society',
      }));
    } else {
      setForm((prev) => ({ ...prev, officerId: '' }));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await apiFetch<{ recommendation: { id: string } }>('/api/recommendations', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          officerId: form.officerId || null,
        }),
      });
      if (docFile) {
        const fd = new FormData();
        fd.append('file', docFile);
        await apiFetch(`/api/recommendations/${created.recommendation.id}/document`, {
          method: 'POST',
          body: fd,
        });
      }
      setAddOpen(false);
      setDocFile(null);
      notify('success', 'Member recommendation recorded.');
      await load();
    } catch (err: unknown) {
      notify('error', err instanceof Error ? err.message : 'Failed to save recommendation');
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-body-sm text-light-on-surface-variant">
            <Link to="/dashboard" className="hover:text-light-primary">Dashboard</Link>
            <span>/</span>
            <span className="text-light-on-surface font-label">Member Recommendations</span>
          </nav>
          <h1 className="font-headline text-headline-lg text-light-on-surface">Recommendation &amp; Institutional Endorsements</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/officers"
            className="px-3.5 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface-container font-label text-label-md"
          >
            + Manage Recommending Officers
          </Link>
          {hasPermission('registration:approve') && (
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              className="px-4 py-2 rounded bg-light-primary text-light-on-primary hover:bg-light-on-primary-container font-label text-label-md"
            >
              + Record Recommendation
            </button>
          )}
        </div>
      </div>

      {/* Category Filter Strip */}
      <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setFilterCat('ALL')}
          className={`px-3 py-1.5 rounded font-label text-label-sm ${filterCat === 'ALL' ? 'bg-light-primary text-light-on-primary' : 'bg-light-surface-container-low text-light-on-surface'}`}
        >
          All Categories
        </button>
        {CATEGORIES.map((c) => (
          <button
            key={c.value}
            type="button"
            onClick={() => setFilterCat(c.value)}
            className={`px-3 py-1.5 rounded font-label text-label-sm ${filterCat === c.value ? 'bg-light-primary text-light-on-primary' : 'bg-light-surface-container-low text-light-on-surface'}`}
          >
            {c.label}
          </button>
        ))}
      </div>

      {loading ? (
        <LoadingState label="Loading recommendation endorsements..." />
      ) : items.length === 0 ? (
        <EmptyState
          icon="verified"
          title="No recommendations found"
          description="Record Chairman, Secretary, Grama Niladhari, or Workplace Head recommendations for cooperative applicants."
        />
      ) : (
        <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                <tr>
                  <th className="px-4 py-3 font-label text-label-md">Member</th>
                  <th className="px-4 py-3 font-label text-label-md">Recommender Category</th>
                  <th className="px-4 py-3 font-label text-label-md">Recommending Officer</th>
                  <th className="px-4 py-3 font-label text-label-md hidden md:table-cell">Institution</th>
                  <th className="px-4 py-3 font-label text-label-md">Decision</th>
                  <th className="px-4 py-3 font-label text-label-md text-right">Document</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {items.map((r) => (
                  <tr key={r.id} className="hover:bg-light-surface-container-low">
                    <td className="px-4 py-3">
                      <Link to={`/members/${r.member.id}`} className="font-mono text-mono-md text-light-primary hover:underline">
                        {r.member.membershipNo}
                      </Link>
                      <div className="font-body text-body-sm text-light-on-surface">{r.member.fullNameEn}</div>
                    </td>
                    <td className="px-4 py-3 font-label text-label-sm">
                      {CATEGORIES.find((c) => c.value === r.recommenderType)?.label || r.stage.replace(/_/g, ' ')}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-label text-label-md">{r.officerName || r.decidedByName || 'Pending Review'}</div>
                      <div className="font-body text-body-sm text-light-on-surface-variant">{r.officerDesignation || '—'}</div>
                    </td>
                    <td className="px-4 py-3 font-body text-body-sm hidden md:table-cell">{r.institutionName || '—'}</td>
                    <td className="px-4 py-3"><StatusBadge status={r.decision} /></td>
                    <td className="px-4 py-3 text-right">
                      <CrudButtons
                        compact
                        canEdit={hasPermission('members:edit')}
                        canDelete={hasPermission('members:delete')}
                        onView={() => setViewRec(r)}
                        onEdit={() => setEditRec({ ...r })}
                        onDelete={() => setDeleteRec(r)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <Modal open={Boolean(viewRec)} onClose={() => setViewRec(null)} title="Recommendation Details">
        {viewRec && (
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-body-sm">
            <div><dt className="font-label text-label-sm text-light-on-surface-variant">Member</dt><dd>{viewRec.member.membershipNo} — {viewRec.member.fullNameEn}</dd></div>
            <div><dt className="font-label text-label-sm text-light-on-surface-variant">Category</dt><dd>{viewRec.recommenderType || viewRec.stage}</dd></div>
            <div><dt className="font-label text-label-sm text-light-on-surface-variant">Officer</dt><dd>{viewRec.officerName || viewRec.decidedByName || '—'}</dd></div>
            <div><dt className="font-label text-label-sm text-light-on-surface-variant">Designation</dt><dd>{viewRec.officerDesignation || '—'}</dd></div>
            <div><dt className="font-label text-label-sm text-light-on-surface-variant">Institution</dt><dd>{viewRec.institutionName || '—'}</dd></div>
            <div><dt className="font-label text-label-sm text-light-on-surface-variant">Decision</dt><dd>{viewRec.decision}</dd></div>
            <div className="sm:col-span-2"><dt className="font-label text-label-sm text-light-on-surface-variant">Remarks</dt><dd>{viewRec.remarks || '—'}</dd></div>
          </dl>
        )}
      </Modal>

      <Modal open={Boolean(editRec)} onClose={() => setEditRec(null)} title="Edit Recommendation">
        {editRec && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                await apiFetch(`/api/recommendations/${editRec.id}`, {
                  method: 'PATCH',
                  body: JSON.stringify({
                    officerName: editRec.officerName || editRec.decidedByName || 'Officer',
                    officerDesignation: editRec.officerDesignation || 'Officer',
                    institutionName: editRec.institutionName || '',
                    decision: editRec.decision,
                    remarks: editRec.remarks || '',
                  }),
                });
                setEditRec(null);
                notify('success', 'Recommendation updated.');
                await load();
              } catch (err: unknown) {
                notify('error', err instanceof Error ? err.message : 'Update failed');
              } finally {
                setBusy(false);
              }
            }}
            className="flex flex-col gap-3"
          >
            <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Officer Name *</span><input type="text" required value={editRec.officerName || editRec.decidedByName || ''} onChange={(e) => setEditRec({ ...editRec, officerName: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" /></label>
            <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Designation *</span><input type="text" required value={editRec.officerDesignation || ''} onChange={(e) => setEditRec({ ...editRec, officerDesignation: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" /></label>
            <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Institution</span><input type="text" value={editRec.institutionName || ''} onChange={(e) => setEditRec({ ...editRec, institutionName: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" /></label>
            <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Decision</span><select value={editRec.decision} onChange={(e) => setEditRec({ ...editRec, decision: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2"><option>RECOMMENDED</option><option>APPROVED</option><option>PENDING</option><option>REJECTED</option></select></label>
            <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Remarks</span><textarea rows={2} value={editRec.remarks || ''} onChange={(e) => setEditRec({ ...editRec, remarks: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" /></label>
            <EditFormFooter onCancel={() => setEditRec(null)} saving={busy} />
          </form>
        )}
      </Modal>

      <ConfirmDeleteModal
        open={Boolean(deleteRec)}
        onClose={() => setDeleteRec(null)}
        title="Confirm Delete Recommendation"
        deleting={busy}
        details={
          deleteRec
            ? [
                { label: 'Member', value: `${deleteRec.member.membershipNo} — ${deleteRec.member.fullNameEn}` },
                { label: 'Officer', value: deleteRec.officerName || deleteRec.decidedByName || '—' },
                { label: 'Decision', value: deleteRec.decision },
              ]
            : []
        }
        onConfirm={async () => {
          if (!deleteRec) return;
          setBusy(true);
          try {
            await apiFetch(`/api/recommendations/${deleteRec.id}`, { method: 'DELETE' });
            notify('success', 'Recommendation deleted.');
            setDeleteRec(null);
            await load();
          } catch (err: unknown) {
            notify('error', err instanceof Error ? err.message : 'Delete failed');
          } finally {
            setBusy(false);
          }
        }}
      />

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Record Institutional Recommendation" maxWidth="max-w-2xl">
        <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">Member *</span>
            <select required value={form.memberId} onChange={(e) => setForm({ ...form, memberId: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2">
              {members.map((m) => (
                <option key={m.id} value={m.id}>{m.membershipNo} — {m.fullNameEn}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">Recommender Category *</span>
            <select value={form.recommenderType} onChange={(e) => setForm({ ...form, recommenderType: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2">
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </select>
          </label>
          <label className="md:col-span-2 flex flex-col gap-1">
            <span className="font-label text-label-md">Select Registered Officer (or fill manually below)</span>
            <select value={form.officerId} onChange={(e) => handleSelectOfficer(e.target.value)} className="rounded border border-light-outline-variant px-3 py-2">
              <option value="">-- Custom / External Recommending Officer --</option>
              {officers.map((o) => (
                <option key={o.id} value={o.id}>{o.officerCode} — {o.fullNameEn} ({o.designation})</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">Officer Name *</span>
            <input type="text" required value={form.officerName} onChange={(e) => setForm({ ...form, officerName: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">Officer Designation *</span>
            <input type="text" required value={form.officerDesignation} onChange={(e) => setForm({ ...form, officerDesignation: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">Institution / Office Name</span>
            <input type="text" value={form.institutionName} onChange={(e) => setForm({ ...form, institutionName: e.target.value })} placeholder="e.g. Divisional Secretariat Nikaweriya" className="rounded border border-light-outline-variant px-3 py-2" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">Recommendation Date *</span>
            <input type="date" required value={form.recommendationDate} onChange={(e) => setForm({ ...form, recommendationDate: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2 font-mono" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">Decision</span>
            <select value={form.decision} onChange={(e) => setForm({ ...form, decision: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2">
              <option value="RECOMMENDED">RECOMMENDED</option>
              <option value="APPROVED">APPROVED</option>
              <option value="PENDING">PENDING</option>
              <option value="REJECTED">REJECTED</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">Supporting Document (Optional)</span>
            <input type="file" accept="image/*,application/pdf" onChange={(e) => setDocFile(e.target.files?.[0] || null)} className="text-body-sm py-1.5" />
          </label>
          <label className="md:col-span-2 flex flex-col gap-1">
            <span className="font-label text-label-md">Recommendation Remarks</span>
            <textarea rows={2} value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" />
          </label>
          <div className="md:col-span-2 flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAddOpen(false)} className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md">Cancel</button>
            <button type="submit" className="px-5 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md">Save Recommendation</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
