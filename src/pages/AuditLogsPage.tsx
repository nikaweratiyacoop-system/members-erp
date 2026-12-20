import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../lib/api';
import { useAuth } from '../lib/auth';
import { LoadingState } from '../components/ui';

interface AuditRow {
  id: string;
  actorName: string;
  actorRole: string;
  action: string;
  module: string;
  ipAddress: string;
  description: string;
  recordHash: string;
  createdAt: string;
}

export function AuditLogsPage() {
  const { hasPermission, notify } = useAuth();
  const [items, setItems] = useState<AuditRow[]>([]);
  const [q, setQ] = useState('');
  const [moduleFilter, setModuleFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [chainStatus, setChainStatus] = useState<{ verified: boolean; totalRecords: number } | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ q, module: moduleFilter, page: String(page), limit: '20' });
      const res = await apiFetch<{ items: AuditRow[]; totalPages: number }>(`/api/audit?${params.toString()}`);
      setItems(res.items);
      setTotalPages(res.totalPages);
    } catch (e: unknown) {
      notify('error', e instanceof Error ? e.message : 'Failed to load audit logs');
    } finally {
      setLoading(false);
    }
  }, [q, moduleFilter, page, notify]);

  useEffect(() => {
    load();
  }, [load]);

  const verifyChain = async () => {
    try {
      const res = await apiFetch<{ verified: boolean; totalRecords: number }>('/api/audit/verify-chain');
      setChainStatus(res);
      notify(res.verified ? 'success' : 'error', res.verified ? `Cryptographic chain verified across ${res.totalRecords} records.` : 'Audit chain mismatch detected!');
    } catch (e: unknown) {
      notify('error', e instanceof Error ? e.message : 'Verification failed');
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-body-sm text-light-on-surface-variant">
            <Link to="/dashboard" className="hover:text-light-primary">Dashboard</Link>
            <span>/</span>
            <span className="text-light-on-surface font-label">Audit Logs</span>
          </nav>
          <h1 className="font-headline text-headline-lg text-light-on-surface">Audit Logs &amp; Security History</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={verifyChain}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-soft-gold bg-soft-gold-tint text-on-soft-gold-tint font-label text-label-md"
          >
            <span className="material-symbols-outlined text-title-md">verified_user</span>
            Verify Hash Integrity
          </button>
          {hasPermission('system:export') && (
            <a
              href="/api/audit/export/csv"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md"
            >
              <span className="material-symbols-outlined text-title-md">download</span>
              Export Audit CSV
            </a>
          )}
        </div>
      </div>

      {chainStatus && (
        <div className={`rounded-lg border px-4 py-3 text-body-sm font-label ${chainStatus.verified ? 'bg-success-container border-success text-on-success-container' : 'bg-light-error-container border-light-error text-light-on-error-container'}`}>
          {chainStatus.verified
            ? `Hash Chain Verified: All ${chainStatus.totalRecords} append-only audit records are intact and unaltered.`
            : 'Integrity Alert: Hash chain mismatch detected.'}
        </div>
      )}

      <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 grid grid-cols-1 md:grid-cols-2 gap-3">
        <input
          type="search"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
          placeholder="Search actor, action, IP address, or description..."
          className="rounded border border-light-outline-variant bg-light-surface-container-low px-3 py-2 text-body-md"
        />
        <select
          value={moduleFilter}
          onChange={(e) => {
            setModuleFilter(e.target.value);
            setPage(1);
          }}
          className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
        >
          <option value="ALL">All Modules</option>
          <option value="Authentication">Authentication</option>
          <option value="Member Management">Member Management</option>
          <option value="Member Registration">Member Registration</option>
          <option value="AI Document Extraction">AI Document Extraction</option>
          <option value="QR Membership Cards">QR Membership Cards</option>
          <option value="Officers & Staff">Officers &amp; Staff</option>
          <option value="Roles & Permissions">Roles &amp; Permissions</option>
          <option value="SMS Management">SMS Management</option>
          <option value="System Settings">System Settings</option>
        </select>
      </div>

      {loading ? (
        <LoadingState label="Loading immutable audit history..." />
      ) : (
        <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                <tr>
                  <th className="px-4 py-3 font-label text-label-md">Timestamp</th>
                  <th className="px-4 py-3 font-label text-label-md">User</th>
                  <th className="px-4 py-3 font-label text-label-md">Action</th>
                  <th className="px-4 py-3 font-label text-label-md">Module</th>
                  <th className="px-4 py-3 font-label text-label-md hidden md:table-cell">IP Address</th>
                  <th className="px-4 py-3 font-label text-label-md">Activity Description</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {items.map((l) => (
                  <tr key={l.id} className="hover:bg-light-surface-container-low">
                    <td className="px-4 py-3 font-mono text-body-sm tabular-nums whitespace-nowrap">
                      {new Date(l.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-label text-label-md">{l.actorName}</div>
                      <div className="font-body text-body-sm text-light-on-surface-variant">{l.actorRole}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded bg-light-primary-container text-light-on-primary-container font-mono text-label-sm">
                        {l.action}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-body text-body-sm">{l.module}</td>
                    <td className="px-4 py-3 font-mono text-body-sm hidden md:table-cell">{l.ipAddress}</td>
                    <td className="px-4 py-3 font-body text-body-sm">{l.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-4 py-3 border-t border-light-outline-variant bg-light-surface-container-low flex justify-between items-center text-body-sm">
            <span>Page {page} of {totalPages}</span>
            <div className="flex gap-2">
              <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="px-3 py-1 rounded border border-light-outline-variant bg-white disabled:opacity-50">Prev</button>
              <button type="button" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="px-3 py-1 rounded border border-light-outline-variant bg-white disabled:opacity-50">Next</button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
