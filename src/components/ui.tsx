import React from 'react';
import { assetUrl } from '../lib/api';

export function StatusBadge({ status }: { status: string }) {
  const norm = status.toUpperCase();
  let cls = 'bg-light-surface-container text-light-on-surface-variant';
  if (['ACTIVE', 'APPROVED', 'DELIVERED', 'COMPLETED', 'RECOMMENDED', 'HUMAN_VERIFIED'].includes(norm)) {
    cls = 'bg-success-container text-on-success-container';
  } else if (
    ['PENDING_RECOMMENDATION', 'PENDING_APPROVAL', 'OFFICER_REVIEW', 'SUBMITTED', 'PENDING_REVIEW', 'SCHEDULED', 'PARTIAL', 'DRAFT_SAVED'].includes(norm)
  ) {
    cls = 'bg-warning-container text-on-warning-container';
  } else if (['INACTIVE', 'SUSPENDED', 'REJECTED', 'FAILED', 'REVOKED'].includes(norm)) {
    cls = 'bg-light-error-container text-light-on-error-container';
  } else if (norm === 'DRAFT') {
    cls = 'bg-soft-gold-tint text-on-soft-gold-tint border border-soft-gold';
  }

  return (
    <span className={`inline-flex items-center max-w-full truncate px-2.5 py-0.5 rounded-full font-label text-label-sm ${cls}`}>
      {status.replace(/_/g, ' ')}
    </span>
  );
}

export function Avatar({
  name,
  src,
  size = 'md',
}: {
  name: string;
  src?: string | null;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}) {
  const dims =
    size === 'sm'
      ? 'w-8 h-8 text-label-sm'
      : size === 'lg'
      ? 'w-14 h-14 text-title-md'
      : size === 'xl'
      ? 'w-20 h-20 text-headline-md'
      : 'w-9 h-9 text-label-md';

  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  if (src) {
    return (
      <img
        src={src}
        alt={name}
        className={`${dims} rounded-full object-cover border border-soft-gold shrink-0`}
      />
    );
  }
  return (
    <div
      aria-label={name}
      className={`${dims} rounded-full flex items-center justify-center shrink-0 overflow-hidden select-none p-1`}
    >
      <img
        src={assetUrl('default-profile.png')}
        alt={name}
        className="w-full h-full object-contain"
      />
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  maxWidth = 'max-w-lg',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4" role="dialog" aria-modal="true">
      <div className={`w-full ${maxWidth} bg-light-surface-container-lowest border border-light-outline-variant rounded-xl shadow-xl overflow-hidden max-h-[90vh] flex flex-col`}>
        <div className="px-5 py-3.5 theme-gradient text-white flex items-center justify-between gap-3">
          <h2 className="font-headline text-title-lg text-white">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-8 h-8 rounded hover:bg-white/15 flex items-center justify-center text-white"
          >
            <span className="material-symbols-outlined text-title-md">close</span>
          </button>
        </div>
        <div className="p-5 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

export function LoadingState({ label = 'Loading records...' }: { label?: string }) {
  return (
    <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-10 flex flex-col items-center justify-center gap-3 text-light-on-surface-variant">
      <div className="w-8 h-8 rounded-full border-2 border-light-outline-variant border-t-light-primary animate-spin" />
      <span className="font-label text-label-md">{label}</span>
    </div>
  );
}

export function EmptyState({
  icon = 'inbox',
  title,
  description,
  action,
}: {
  icon?: string;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-10 flex flex-col items-center justify-center text-center gap-3">
      <div className="w-12 h-12 rounded-full bg-light-surface-container flex items-center justify-center text-light-primary">
        <span className="material-symbols-outlined text-headline-md">{icon}</span>
      </div>
      <div className="flex flex-col gap-1 max-w-md">
        <h3 className="font-headline text-title-md text-light-on-surface">{title}</h3>
        <p className="font-body text-body-sm text-light-on-surface-variant">{description}</p>
      </div>
      {action}
    </div>
  );
}

export function CrudButtons({
  onView,
  onEdit,
  onDelete,
  canEdit = true,
  canDelete = true,
  compact = false,
}: {
  onView?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  canEdit?: boolean;
  canDelete?: boolean;
  compact?: boolean;
}) {
  const pad = compact ? 'w-7 h-7' : 'w-8 h-8';
  const iconCls = 'material-symbols-outlined text-[18px] leading-none';
  return (
    <div className="inline-flex flex-wrap items-center gap-1.5">
      {onView && (
        <button
          type="button"
          onClick={onView}
          title="View"
          aria-label="View"
          className={`${pad} inline-flex items-center justify-center rounded border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface-container text-light-on-surface transition-colors`}
        >
          <span className={iconCls} aria-hidden="true">visibility</span>
        </button>
      )}
      {onEdit && canEdit && (
        <button
          type="button"
          onClick={onEdit}
          title="Edit"
          aria-label="Edit"
          className={`${pad} inline-flex items-center justify-center rounded border border-soft-gold bg-soft-gold-tint hover:bg-light-secondary-container text-on-soft-gold-tint transition-colors`}
        >
          <span className={iconCls} aria-hidden="true">edit</span>
        </button>
      )}
      {onDelete && canDelete && (
        <button
          type="button"
          onClick={onDelete}
          title="Delete"
          aria-label="Delete"
          className={`${pad} inline-flex items-center justify-center rounded border border-light-error/40 bg-light-surface-container-lowest hover:bg-light-error-container text-light-error transition-colors`}
        >
          <span className={iconCls} aria-hidden="true">delete</span>
        </button>
      )}
    </div>
  );
}

export function EditFormFooter({
  onCancel,
  saving = false,
  updateLabel = 'UPDATE',
}: {
  onCancel: () => void;
  saving?: boolean;
  updateLabel?: string;
}) {
  return (
    <div className="flex justify-end gap-2 pt-3 border-t border-light-outline-variant">
      <button
        type="button"
        disabled={saving}
        onClick={onCancel}
        className="px-4 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-md"
      >
        CANCEL
      </button>
      <button
        type="submit"
        disabled={saving}
        className="btn-green px-5 py-2 rounded font-label text-label-md"
      >
        {saving ? 'UPDATING...' : updateLabel}
      </button>
    </div>
  );
}

export function ConfirmDeleteModal({
  open,
  onClose,
  title,
  details,
  requireReason = false,
  deleting = false,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  details: Array<{ label: string; value: string }>;
  requireReason?: boolean;
  deleting?: boolean;
  onConfirm: (reason: string) => void;
}) {
  const [reason, setReason] = React.useState('');
  React.useEffect(() => {
    if (!open) setReason('');
  }, [open]);

  return (
    <Modal open={open} onClose={onClose} title={title}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onConfirm(reason.trim() || 'Deleted by authorized officer');
        }}
        className="flex flex-col gap-4"
      >
        <div className="p-3 rounded bg-light-error-container border border-light-error text-light-on-error-container text-body-sm">
          Please review the record details below before confirming deletion. This action is recorded in the immutable audit trail.
        </div>
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-light-surface-container-low p-3 rounded border border-light-outline-variant text-body-sm">
          {details.map((d) => (
            <div key={d.label}>
              <dt className="font-label text-label-sm text-light-on-surface-variant">{d.label}</dt>
              <dd className="font-body text-light-on-surface">{d.value || '—'}</dd>
            </div>
          ))}
        </dl>
        {requireReason && (
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">Reason for Deletion / Archival *</span>
            <input
              type="text"
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Duplicate registration / Resigned / Requested removal"
              className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
            />
          </label>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={deleting}
            onClick={onClose}
            className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md"
          >
            CANCEL
          </button>
          <button
            type="submit"
            disabled={deleting}
            className="btn-danger px-4 py-2 rounded font-label text-label-md disabled:opacity-50"
          >
            {deleting ? 'DELETING...' : 'CONFIRM DELETE'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
