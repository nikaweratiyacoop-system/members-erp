import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../lib/api';
import { useAuth } from '../lib/auth';
import { LoadingState, Modal } from '../components/ui';

interface BackupRecordRow {
  id: string;
  backupType: string;
  fileName: string;
  sizeBytes: number;
  checksumSha256: string;
  includesDocuments: boolean;
  verified: boolean;
  createdByName: string;
  notes: string | null;
  createdAt: string;
}

export function BackupsPage() {
  const { hasPermission, notify } = useAuth();
  const [records, setRecords] = useState<BackupRecordRow[]>([]);
  const [integrityStatus, setIntegrityStatus] = useState('ok');
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);

  const [restoreTarget, setRestoreTarget] = useState<BackupRecordRow | null>(null);
  const [adminPassword, setAdminPassword] = useState('');
  const [confirmText, setConfirmText] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ records: BackupRecordRow[]; integrityStatus: string }>('/api/backups');
      setRecords(res.records);
      setIntegrityStatus(res.integrityStatus);
    } catch (e: unknown) {
      notify('error', e instanceof Error ? e.message : 'Failed to load backup history');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreateBackup = async () => {
    setCreating(true);
    try {
      const res = await apiFetch<{ record: BackupRecordRow }>('/api/backups/create', {
        method: 'POST',
        body: JSON.stringify({ includeDocuments: true }),
      });
      notify('success', `Full backup created: ${res.record.fileName}`);
      await load();
    } catch (e: unknown) {
      notify('error', e instanceof Error ? e.message : 'Backup creation failed');
    } finally {
      setCreating(false);
    }
  };

  const handleVerify = async (id: string) => {
    try {
      const res = await apiFetch<{ verified: boolean }>(`/api/backups/${id}/verify`, { method: 'POST' });
      notify(res.verified ? 'success' : 'error', res.verified ? 'SHA-256 Checksum Verified: Integrity intact.' : 'Backup integrity check FAILED!');
      await load();
    } catch (e: unknown) {
      notify('error', e instanceof Error ? e.message : 'Verification failed');
    }
  };

  const handleRestore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restoreTarget) return;
    try {
      const res = await apiFetch<{ message: string }>(`/api/backups/${restoreTarget.id}/restore`, {
        method: 'POST',
        body: JSON.stringify({ adminPassword, confirmText }),
      });
      notify('success', res.message);
      setRestoreTarget(null);
      setAdminPassword('');
      setConfirmText('');
      await load();
    } catch (e: unknown) {
      notify('error', e instanceof Error ? e.message : 'Restore failed');
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-body-sm text-light-on-surface-variant">
            <Link to="/dashboard" className="hover:text-light-primary">Dashboard</Link>
            <span>/</span>
            <span className="text-light-on-surface font-label">Backup &amp; Restore</span>
          </nav>
          <h1 className="font-headline text-headline-lg text-light-on-surface">Database &amp; Document Archive Backup</h1>
        </div>
        {hasPermission('system:manage') && (
          <button
            type="button"
            disabled={creating}
            onClick={handleCreateBackup}
            className="btn-green px-4 py-2 rounded font-label text-label-md"
          >
            {creating ? 'Creating Snapshot...' : '+ Create Full Backup (.zip)'}
          </button>
        )}
      </div>

      {/* Integrity & Offline Summary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4">
          <div className="font-label text-label-sm text-light-on-surface-variant">SQLite WAL Database Integrity</div>
          <div className={`font-headline text-title-lg mt-1 ${integrityStatus === 'ok' ? 'text-success' : 'text-light-error'}`}>
            {integrityStatus.toUpperCase()}
          </div>
        </div>
        <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4">
          <div className="font-label text-label-sm text-light-on-surface-variant">Daily Automated Backup Schedule</div>
          <div className="font-headline text-title-md text-light-on-surface mt-1">Enabled (24h Server Check)</div>
        </div>
        <div className="bg-soft-gold-tint border border-soft-gold rounded-lg p-4">
          <div className="font-label text-label-sm text-on-soft-gold-tint">Snapshots Retained</div>
          <div className="font-headline text-title-lg text-on-soft-gold-tint tabular-nums mt-1">{records.length}</div>
        </div>
      </div>

      {loading ? (
        <LoadingState label="Loading backup archives & verifying SQLite health..." />
      ) : (
        <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                <tr>
                  <th className="px-4 py-3 font-label text-label-md">Archive File</th>
                  <th className="px-4 py-3 font-label text-label-md">Type</th>
                  <th className="px-4 py-3 font-label text-label-md">Size</th>
                  <th className="px-4 py-3 font-label text-label-md">SHA-256 Checksum</th>
                  <th className="px-4 py-3 font-label text-label-md">Created By</th>
                  <th className="px-4 py-3 font-label text-label-md text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {records.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-body-sm text-light-on-surface-variant">
                      No backup snapshots created yet. Click &ldquo;Create Full Backup&rdquo; to snapshot the database and uploads.
                    </td>
                  </tr>
                ) : (
                  records.map((r) => (
                    <tr key={r.id} className="hover:bg-light-surface-container-low">
                      <td className="px-4 py-3 font-mono text-body-sm">{r.fileName}</td>
                      <td className="px-4 py-3 font-label text-label-sm">{r.backupType}</td>
                      <td className="px-4 py-3 font-mono text-body-sm tabular-nums">{Math.max(1, Math.round(r.sizeBytes / 1024))} KB</td>
                      <td className="px-4 py-3 font-mono text-body-sm text-light-on-surface-variant">
                        {r.checksumSha256.slice(0, 14)}... {r.verified ? '✓' : '✗'}
                      </td>
                      <td className="px-4 py-3 text-body-sm">{r.createdByName}</td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleVerify(r.id)}
                            className="px-2.5 py-1 rounded border border-light-outline-variant font-label text-label-sm"
                          >
                            Verify
                          </button>
                          <a
                            href={`/api/backups/${r.id}/download`}
                            className="px-2.5 py-1 rounded border border-light-outline-variant font-label text-label-sm"
                          >
                            Export Zip
                          </a>
                          {hasPermission('system:manage') && (
                            <button
                              type="button"
                              onClick={() => setRestoreTarget(r)}
                              className="px-2.5 py-1 rounded border border-light-error text-light-error font-label text-label-sm hover:bg-light-error-container"
                            >
                              Restore
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <Modal open={Boolean(restoreTarget)} onClose={() => setRestoreTarget(null)} title="Administrator Confirmation Required for Restore">
        <form onSubmit={handleRestore} className="flex flex-col gap-3">
          <div className="p-3 rounded bg-light-error-container text-light-on-error-container text-body-sm">
            Restoring <strong>{restoreTarget?.fileName}</strong> will overwrite the active database with the snapshot state. A pre-restore safety snapshot will be created automatically first.
          </div>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">Type RESTORE to confirm *</span>
            <input type="text" required value={confirmText} onChange={(e) => setConfirmText(e.target.value)} placeholder="RESTORE" className="rounded border border-light-outline-variant px-3 py-2 font-mono" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">Administrator Password *</span>
            <input type="password" required value={adminPassword} onChange={(e) => setAdminPassword(e.target.value)} className="rounded border border-light-outline-variant px-3 py-2" />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setRestoreTarget(null)} className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded bg-light-error text-light-on-error font-label text-label-md">Confirm Restore</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
