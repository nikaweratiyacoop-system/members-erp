import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../lib/api';
import { useAuth } from '../lib/auth';
import { ConfirmDeleteModal, CrudButtons, EditFormFooter, LoadingState, Modal } from '../components/ui';

interface FinanceData {
  summary: {
    totalShareCapitalLkr: number;
    totalShareUnits: number;
    totalReceipts: number;
    activeContributingMembers: number;
    societyAccounts: Array<{
      bankName: string;
      accountTitle: string;
      accountNo: string;
      branchCode: string;
    }>;
  };
  recentContributions: Array<{
    id: string;
    receiptNo: string;
    contributionDate: string;
    amountLkr: number;
    shareUnits: number;
    paymentMethod: string;
    member: { id: string; membershipNo: string; fullNameEn: string; gnDivision: string };
  }>;
}

export function CooperativeBankPage() {
  const { hasPermission, notify } = useAuth();
  const [data, setData] = useState<FinanceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [viewShare, setViewShare] = useState<FinanceData['recentContributions'][number] | null>(null);
  const [editShare, setEditShare] = useState<FinanceData['recentContributions'][number] | null>(null);
  const [deleteShare, setDeleteShare] = useState<FinanceData['recentContributions'][number] | null>(null);
  const [busy, setBusy] = useState(false);

  const load = () => {
    setLoading(true);
    apiFetch<FinanceData>('/api/dashboard/finance')
      .then(setData)
      .catch((e) => notify('error', e.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  if (loading || !data) return <LoadingState label="Loading cooperative bank & share capital ledger..." />;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-body-sm text-light-on-surface-variant">
            <Link to="/dashboard" className="hover:text-light-primary">Dashboard</Link>
            <span>/</span>
            <span className="text-light-on-surface font-label">Cooperative Bank Info &amp; Shares</span>
          </nav>
          <h1 className="font-headline text-headline-lg text-light-on-surface">
            Cooperative Bank Info &amp; Share Capital Ledger
          </h1>
        </div>
        <Link
          to="/members"
          className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md"
        >
          Manage Member Shares
        </Link>
      </div>

      {/* KPI Row */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4">
          <span className="font-label text-label-md text-light-on-surface-variant">Total Share Capital</span>
          <div className="font-headline text-headline-lg text-light-primary tabular-nums mt-1">
            LKR {data.summary.totalShareCapitalLkr.toLocaleString()}
          </div>
        </article>
        <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4">
          <span className="font-label text-label-md text-light-on-surface-variant">Issued Share Units</span>
          <div className="font-headline text-headline-lg tabular-nums mt-1">
            {data.summary.totalShareUnits.toLocaleString()}
          </div>
        </article>
        <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4">
          <span className="font-label text-label-md text-light-on-surface-variant">Share Receipts</span>
          <div className="font-headline text-headline-lg tabular-nums mt-1">{data.summary.totalReceipts}</div>
        </article>
        <article className="bg-soft-gold-tint border border-soft-gold rounded-lg p-4">
          <span className="font-label text-label-md text-on-soft-gold-tint">Active Members</span>
          <div className="font-headline text-headline-lg text-on-soft-gold-tint tabular-nums mt-1">
            {data.summary.activeContributingMembers}
          </div>
        </article>
      </section>

      {/* Institutional Bank Accounts */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {data.summary.societyAccounts.map((acc) => (
          <article
            key={acc.accountNo}
            className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-5 flex flex-col gap-2"
          >
            <div className="flex items-center justify-between">
              <span className="font-headline text-title-md text-light-primary">{acc.bankName}</span>
              <span className="px-2 py-0.5 rounded bg-light-primary-container text-light-on-primary-container font-mono text-label-sm">
                Branch {acc.branchCode}
              </span>
            </div>
            <p className="font-body text-body-sm text-light-on-surface-variant">{acc.accountTitle}</p>
            <div className="font-mono text-mono-md text-light-on-surface">Account No: {acc.accountNo}</div>
          </article>
        ))}
      </section>

      {/* Share Contribution Receipts Table */}
      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-light-outline-variant">
          <h2 className="font-headline text-title-lg text-light-on-surface">Recent Share Capital Receipts</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
              <tr>
                <th className="px-4 py-3 font-label text-label-md">Receipt No</th>
                <th className="px-4 py-3 font-label text-label-md">Member</th>
                <th className="px-4 py-3 font-label text-label-md">Date</th>
                <th className="px-4 py-3 font-label text-label-md">Method</th>
                <th className="px-4 py-3 font-label text-label-md">Units</th>
                <th className="px-4 py-3 font-label text-label-md text-right">Amount (LKR)</th>
                <th className="px-4 py-3 font-label text-label-md text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {data.recentContributions.map((c) => (
                <tr key={c.id} className="hover:bg-light-surface-container-low">
                  <td className="px-4 py-3 font-mono text-mono-md">{c.receiptNo}</td>
                  <td className="px-4 py-3">
                    <Link to={`/members/${c.member.id}`} className="text-light-primary font-label hover:underline">
                      {c.member.fullNameEn}
                    </Link>
                    <div className="font-mono text-body-sm text-light-on-surface-variant">{c.member.membershipNo}</div>
                  </td>
                  <td className="px-4 py-3 font-mono text-body-sm">{c.contributionDate}</td>
                  <td className="px-4 py-3">{c.paymentMethod}</td>
                  <td className="px-4 py-3 font-mono tabular-nums">{c.shareUnits}</td>
                  <td className="px-4 py-3 font-mono font-semibold text-right tabular-nums">
                    LKR {c.amountLkr.toLocaleString()}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <CrudButtons
                      compact
                      canEdit={hasPermission('finance:edit')}
                      canDelete={hasPermission('finance:edit')}
                      onView={() => setViewShare(c)}
                      onEdit={() => setEditShare({ ...c })}
                      onDelete={() => setDeleteShare(c)}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <Modal open={Boolean(viewShare)} onClose={() => setViewShare(null)} title={`Share Receipt ${viewShare?.receiptNo}`}>
        {viewShare && (
          <dl className="grid grid-cols-2 gap-3 text-body-sm">
            <div><dt className="font-label text-label-sm text-light-on-surface-variant">Member</dt><dd>{viewShare.member.membershipNo} — {viewShare.member.fullNameEn}</dd></div>
            <div><dt className="font-label text-label-sm text-light-on-surface-variant">Date</dt><dd className="font-mono">{viewShare.contributionDate}</dd></div>
            <div><dt className="font-label text-label-sm text-light-on-surface-variant">Amount</dt><dd className="font-mono font-semibold">LKR {viewShare.amountLkr.toLocaleString()}</dd></div>
            <div><dt className="font-label text-label-sm text-light-on-surface-variant">Method</dt><dd>{viewShare.paymentMethod}</dd></div>
          </dl>
        )}
      </Modal>

      <Modal open={Boolean(editShare)} onClose={() => setEditShare(null)} title={`Edit Share Receipt ${editShare?.receiptNo}`}>
        {editShare && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                await apiFetch(`/api/members/${editShare.member.id}/shares/${editShare.id}`, {
                  method: 'PATCH',
                  body: JSON.stringify({ amountLkr: Number(editShare.amountLkr), paymentMethod: editShare.paymentMethod }),
                });
                setEditShare(null);
                notify('success', 'Share receipt updated.');
                load();
              } catch (err: unknown) {
                notify('error', err instanceof Error ? err.message : 'Update failed');
              } finally {
                setBusy(false);
              }
            }}
            className="flex flex-col gap-3"
          >
            <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Amount (LKR) *</span><input type="number" min={100} required value={editShare.amountLkr} onChange={(e) => setEditShare({ ...editShare, amountLkr: Number(e.target.value) })} className="rounded border border-light-outline-variant px-3 py-2 font-mono" /></label>
            <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Payment Method</span><select value={editShare.paymentMethod} onChange={(e) => setEditShare({ ...editShare, paymentMethod: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2"><option>Cash</option><option>Bank Deposit</option><option>Deduction</option></select></label>
            <EditFormFooter onCancel={() => setEditShare(null)} saving={busy} />
          </form>
        )}
      </Modal>

      <ConfirmDeleteModal
        open={Boolean(deleteShare)}
        onClose={() => setDeleteShare(null)}
        title="Confirm Delete Share Receipt"
        deleting={busy}
        details={
          deleteShare
            ? [
                { label: 'Receipt No', value: deleteShare.receiptNo },
                { label: 'Member', value: `${deleteShare.member.membershipNo} — ${deleteShare.member.fullNameEn}` },
                { label: 'Amount', value: `LKR ${deleteShare.amountLkr.toLocaleString()}` },
              ]
            : []
        }
        onConfirm={async () => {
          if (!deleteShare) return;
          setBusy(true);
          try {
            await apiFetch(`/api/members/${deleteShare.member.id}/shares/${deleteShare.id}`, { method: 'DELETE' });
            notify('success', `Deleted share receipt ${deleteShare.receiptNo}.`);
            setDeleteShare(null);
            load();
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
