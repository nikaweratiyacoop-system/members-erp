import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../lib/api';
import { useAuth } from '../lib/auth';
import { ConfirmDeleteModal, CrudButtons, EditFormFooter, EmptyState, LoadingState, Modal } from '../components/ui';

interface DocumentRow {
  id: string;
  memberId: string;
  docType: string;
  fileName: string;
  filePath: string;
  mimeType: string;
  createdAt: string;
  member: {
    id: string;
    membershipNo: string;
    fullNameEn: string;
    gnDivision: string;
  };
}

export function DocumentsPage() {
  const { hasPermission, notify } = useAuth();
  const [items, setItems] = useState<DocumentRow[]>([]);
  const [q, setQ] = useState('');
  const [docType, setDocType] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [previewDoc, setPreviewDoc] = useState<DocumentRow | null>(null);
  const [rotation, setRotation] = useState(0);
  const [editDoc, setEditDoc] = useState<{ id: string; memberId: string; docType: string; fileName: string } | null>(null);
  const [deleteDoc, setDeleteDoc] = useState<DocumentRow | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q) params.set('q', q);
      if (docType !== 'ALL') params.set('docType', docType);
      const res = await apiFetch<{ items: DocumentRow[] }>(`/api/members/documents/all?${params.toString()}`);
      setItems(res.items);
    } catch (e: unknown) {
      notify('error', e instanceof Error ? e.message : 'Failed to load member documents');
    } finally {
      setLoading(false);
    }
  }, [q, docType, notify]);

  useEffect(() => {
    load();
  }, [load]);

  const handleDelete = async (d: DocumentRow) => {
    if (!window.confirm(`Delete "${d.fileName}" for member ${d.member.membershipNo}?`)) return;
    try {
      await apiFetch(`/api/members/${d.memberId}/documents/${d.id}`, { method: 'DELETE' });
      notify('success', 'Document deleted.');
      if (previewDoc?.id === d.id) setPreviewDoc(null);
      await load();
    } catch (e: unknown) {
      notify('error', e instanceof Error ? e.message : 'Delete failed');
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-body-sm text-light-on-surface-variant">
            <Link to="/dashboard" className="hover:text-light-primary">Dashboard</Link>
            <span>/</span>
            <span className="text-light-on-surface font-label">Member Documents</span>
          </nav>
          <h1 className="font-headline text-headline-lg text-light-on-surface">Member Document Vault &amp; Archives</h1>
        </div>
        <Link to="/members/new" className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md">
          + Register &amp; Upload Documents
        </Link>
      </div>

      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 grid grid-cols-1 md:grid-cols-12 gap-3">
        <div className="md:col-span-8 relative flex items-center">
          <span className="material-symbols-outlined absolute left-3 text-light-on-surface-variant text-title-md">search</span>
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by file name, document type, member name, or member number..."
            className="w-full rounded border border-light-outline-variant bg-light-surface-container-low pl-10 pr-3 py-2 text-body-md"
          />
        </div>
        <div className="md:col-span-4">
          <select
            aria-label="Filter by Document Type"
            value={docType}
            onChange={(e) => setDocType(e.target.value)}
            className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 text-body-md"
          >
            <option value="ALL">All Document Types</option>
            <option value="NIC Front & Back Copy">NIC Front &amp; Back Copy</option>
            <option value="Signed Application Form">Signed Application Form</option>
            <option value="Bank Document">Bank Document</option>
            <option value="Thumbprint Scan">Thumbprint Scan</option>
            <option value="Supporting Document">Supporting Document</option>
          </select>
        </div>
      </section>

      {previewDoc && (
        <section className="bg-soft-gold-tint border border-soft-gold rounded-lg p-5 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-headline text-title-md text-on-soft-gold-tint">{previewDoc.docType} — {previewDoc.member.membershipNo}</h2>
              <p className="font-body text-body-sm text-on-soft-gold-tint">{previewDoc.fileName}</p>
            </div>
            <div className="flex items-center gap-2">
              {previewDoc.mimeType.startsWith('image/') && (
                <button
                  type="button"
                  onClick={() => setRotation((r) => (r + 90) % 360)}
                  className="px-3 py-1.5 rounded bg-white border border-light-outline-variant font-label text-label-sm"
                >
                  Rotate 90°
                </button>
              )}
              <a
                href={previewDoc.filePath}
                download={previewDoc.fileName}
                className="px-3 py-1.5 rounded bg-white border border-light-outline-variant font-label text-label-sm"
              >
                Download
              </a>
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                className="px-3 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-sm"
              >
                Close Viewer
              </button>
            </div>
          </div>
          <div className="bg-white rounded border border-light-outline-variant p-4 flex justify-center overflow-hidden">
            {previewDoc.mimeType.startsWith('image/') ? (
              <img
                src={previewDoc.filePath}
                alt={previewDoc.fileName}
                style={{ transform: `rotate(${rotation}deg)` }}
                className="max-h-96 object-contain transition-transform"
              />
            ) : (
              <iframe src={previewDoc.filePath} title={previewDoc.fileName} className="w-full h-96 border-0" />
            )}
          </div>
        </section>
      )}

      {loading ? (
        <LoadingState label="Loading cooperative document repository..." />
      ) : items.length === 0 ? (
        <EmptyState
          icon="folder_shared"
          title="No documents found"
          description="Upload NIC copies, membership applications, or supporting documents from any member profile."
        />
      ) : (
        <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                <tr>
                  <th className="px-4 py-3 font-label text-label-md">Member</th>
                  <th className="px-4 py-3 font-label text-label-md">Document Type</th>
                  <th className="px-4 py-3 font-label text-label-md">File Name</th>
                  <th className="px-4 py-3 font-label text-label-md hidden md:table-cell">Uploaded</th>
                  <th className="px-4 py-3 font-label text-label-md text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {items.map((d) => (
                  <tr key={d.id} className="hover:bg-light-surface-container-low">
                    <td className="px-4 py-3">
                      <Link to={`/members/${d.memberId}`} className="font-mono text-mono-md text-light-primary hover:underline">
                        {d.member.membershipNo}
                      </Link>
                      <div className="font-body text-body-sm text-light-on-surface">{d.member.fullNameEn}</div>
                    </td>
                    <td className="px-4 py-3 font-label text-label-md">{d.docType}</td>
                    <td className="px-4 py-3 font-mono text-body-sm text-light-on-surface-variant">{d.fileName}</td>
                    <td className="px-4 py-3 font-mono text-body-sm hidden md:table-cell">
                      {new Date(d.createdAt).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <CrudButtons
                        compact
                        canEdit={hasPermission('documents_qr:edit')}
                        canDelete={hasPermission('documents_qr:delete')}
                        onView={() => {
                          setPreviewDoc(d);
                          setRotation(0);
                        }}
                        onEdit={() => setEditDoc({ id: d.id, memberId: d.memberId, docType: d.docType, fileName: d.fileName })}
                        onDelete={() => setDeleteDoc(d)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <Modal open={Boolean(editDoc)} onClose={() => setEditDoc(null)} title="Edit Document Metadata">
        {editDoc && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                await apiFetch(`/api/members/${editDoc.memberId}/documents/${editDoc.id}`, {
                  method: 'PATCH',
                  body: JSON.stringify({ docType: editDoc.docType, fileName: editDoc.fileName }),
                });
                setEditDoc(null);
                notify('success', 'Document metadata updated.');
                await load();
              } catch (err: unknown) {
                notify('error', err instanceof Error ? err.message : 'Update failed');
              } finally {
                setBusy(false);
              }
            }}
            className="flex flex-col gap-3"
          >
            <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Document Type *</span><input type="text" required value={editDoc.docType} onChange={(e) => setEditDoc({ ...editDoc, docType: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" /></label>
            <label className="flex flex-col gap-1"><span className="font-label text-label-sm">File Name *</span><input type="text" required value={editDoc.fileName} onChange={(e) => setEditDoc({ ...editDoc, fileName: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" /></label>
            <EditFormFooter onCancel={() => setEditDoc(null)} saving={busy} />
          </form>
        )}
      </Modal>

      <ConfirmDeleteModal
        open={Boolean(deleteDoc)}
        onClose={() => setDeleteDoc(null)}
        title="Confirm Delete Document"
        deleting={busy}
        details={
          deleteDoc
            ? [
                { label: 'Member', value: `${deleteDoc.member.membershipNo} — ${deleteDoc.member.fullNameEn}` },
                { label: 'Document Type', value: deleteDoc.docType },
                { label: 'File Name', value: deleteDoc.fileName },
              ]
            : []
        }
        onConfirm={async () => {
          if (!deleteDoc) return;
          setBusy(true);
          try {
            await apiFetch(`/api/members/${deleteDoc.memberId}/documents/${deleteDoc.id}`, { method: 'DELETE' });
            notify('success', 'Document deleted.');
            if (previewDoc?.id === deleteDoc.id) setPreviewDoc(null);
            setDeleteDoc(null);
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
