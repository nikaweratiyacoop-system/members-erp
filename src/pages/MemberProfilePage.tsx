import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CheckCircle2, Loader2, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Avatar, ConfirmDeleteModal, CrudButtons, EditFormFooter, LoadingState, Modal, StatusBadge } from '../components/ui';
import { GnDivisionSelect } from '../components/GnDivisionSelect';

interface MemberDetail {
  id: string;
  membershipNo: string;
  fullNameEn: string;
  nameWithInitialsEn?: string | null;
  nameWithInitialsSi?: string | null;
  fullNameSi: string | null;
  fullNameTa: string | null;
  nic: string;
  nicMasked: string;
  dob: string;
  gender: string;
  civilStatus?: string | null;
  address: string;
  province?: string | null;
  district: string;
  divisionalSecretariat?: string | null;
  gnDivision: string;
  pollingStation?: { id: string; code: string; name: string; nameSi?: string | null } | null;
  serviceCenter?: string | null;
  village: string | null;
  mobile: string;
  whatsapp: string | null;
  email: string | null;
  emergencyContact: string | null;
  category: string;
  status: string;
  registrationDate: string;
  shareCount?: number;
  remarks?: string | null;
  bankName?: string | null;
  bankBranch?: string | null;
  bankAccountHolder?: string | null;
  bankAccountMasked?: string | null;
  bankDocumentPath?: string | null;
  thumbprintPath?: string | null;
  lossDate?: string | null;
  lossReason?: string | null;
  lossRemarks?: string | null;
  isUpdatedProfile?: boolean;
  lastProfileUpdatedAt?: string | null;
  updatedByUserId?: string | null;
  deletedAt?: string | null;
  photoPath: string | null;
  signatureDataUrl: string | null;
  totalSharesAmount: number;
  assignedOfficer: { id: string; officerCode: string; fullNameEn: string; designation: string } | null;
  successors: Array<{ id: string; fullName: string; relationship: string; nic: string | null; mobile: string | null; address?: string | null; sharePercentage: number }>;
  documents: Array<{ id: string; docType: string; fileName: string; filePath: string; mimeType: string; verified?: boolean; createdAt: string }>;
  shareContributions: Array<{ id: string; receiptNo: string; contributionDate: string; amountLkr: number; shareUnits?: number; paymentMethod: string; remarks: string | null }>;
  qrIdentifiers: Array<{ id: string; qrToken: string; status: string; issuedAt: string }>;
  statusHistory: Array<{ id: string; fromStatus: string | null; toStatus: string; reason: string | null; changedBy: string; createdAt: string }>;
  modificationLogs?: Array<{ id: string; fieldName: string; previousValue?: string | null; newValue: string | null; changedByName: string; createdAt: string }>;
  applications: Array<{
    id: string;
    workflow: {
      id: string;
      currentStage: string;
      status: string;
      recommendations: Array<{
        id: string;
        stage: string;
        recommenderType?: string | null;
        officerName?: string | null;
        officerDesignation?: string | null;
        institutionName?: string | null;
        recommendationDate?: string | null;
        documentPath?: string | null;
        decision: string;
        remarks: string | null;
        decidedByName: string | null;
        decidedAt: string | null;
      }>;
    } | null;
  }>;
}

const TABS = [
  'Overview',
  'Personal Details',
  'GN & Polling Division Details',
  'Membership Details',
  'Documents & Signature',
  'Share & Bank Details',
  'History & Updates',
] as const;

type SectionKey =
  | 'personal'
  | 'membership'
  | 'contact'
  | 'address'
  | 'gnDivision'
  | 'serviceCenter'
  | 'bank'
  | 'share'
  | 'loss'
  | 'additional';

export function MemberProfilePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { hasPermission, notify } = useAuth();
  const [member, setMember] = useState<MemberDetail | null>(null);
  const [tab, setTab] = useState<(typeof TABS)[number]>('Overview');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [markingUpdated, setMarkingUpdated] = useState(false);
  const [profileUpdateNotice, setProfileUpdateNotice] = useState<string | null>(null);
  const markingLockRef = useRef(false);

  // Master data dropdowns
  const [gnOptions, setGnOptions] = useState<string[]>(['142 - Nikaweriya West', '143 - Nikaweriya East', '148 - Kotawehera', '151 - Rasnayakapura', '156 - Kobeigane North']);
  const [scOptions, setScOptions] = useState<string[]>(['Nikaweriya Head Office', 'Kotawehera Branch', 'Rasnayakapura Center', 'Kobeigane Branch']);
  const [catOptions, setCatOptions] = useState<string[]>(['Ordinary Member — Class A', 'Associate Member — Class B', 'Youth Cooperative Member']);

  // Section View / Edit / Delete modals
  const [viewSection, setViewSection] = useState<{ title: string; fields: Array<{ label: string; value: string }> } | null>(null);
  const [editSection, setEditSection] = useState<SectionKey | null>(null);
  const [sectionForm, setSectionForm] = useState<Record<string, string>>({});
  const [deleteTarget, setDeleteTarget] = useState<{
    title: string;
    details: Array<{ label: string; value: string }>;
    requireReason?: boolean;
    onConfirm: (reason: string) => Promise<void>;
  } | null>(null);

  // Workflow & Status
  const [workflowRemarks, setWorkflowRemarks] = useState('');
  const [statusModalOpen, setStatusModalOpen] = useState(false);
  const [targetStatus, setTargetStatus] = useState<'ACTIVE' | 'INACTIVE' | 'SUSPENDED'>('INACTIVE');
  const [statusReason, setStatusReason] = useState('');

  // Share Contribution Add/Edit
  const [shareModal, setShareModal] = useState<{ mode: 'add' | 'edit'; cid?: string; amountLkr: number; paymentMethod: string; remarks: string } | null>(null);

  // Successor Add/Edit
  const [succModal, setSuccModal] = useState<{ mode: 'add' | 'edit'; sid?: string; fullName: string; relationship: string; nic: string; mobile: string; address: string } | null>(null);

  // Document Edit / Image Viewer
  const [docEditModal, setDocEditModal] = useState<{ id: string; docType: string; fileName: string } | null>(null);
  const [docPreviewUrl, setDocPreviewUrl] = useState<string | null>(null);
  const [docRotation, setDocRotation] = useState(0);

  // Recommendation Edit
  const [recEditModal, setRecEditModal] = useState<{
    id: string;
    officerName: string;
    officerDesignation: string;
    institutionName: string;
    recommendationDate: string;
    decision: string;
    remarks: string;
  } | null>(null);

  // Status History Edit
  const [histEditModal, setHistEditModal] = useState<{ id: string; toStatus: string; reason: string } | null>(null);

  // Photo / Signature / Thumbprint modals
  const [photoViewOpen, setPhotoViewOpen] = useState(false);
  const [sigEditOpen, setSigEditOpen] = useState(false);
  const sigCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const res = await apiFetch<{ member: MemberDetail }>(`/api/members/${id}`);
      setMember(res.member);
    } catch (e: unknown) {
      notify('error', e instanceof Error ? e.message : 'Failed to load member profile');
    } finally {
      setLoading(false);
    }
  }, [id, notify]);

  useEffect(() => {
    setProfileUpdateNotice(null);
    setMarkingUpdated(false);
    markingLockRef.current = false;
    load();
    Promise.all([
      apiFetch<{ items: Array<{ name: string }> }>('/api/master-data/gn-divisions').catch(() => null),
      apiFetch<{ items: Array<{ name: string }> }>('/api/master-data/service-centers').catch(() => null),
      apiFetch<{ items: Array<{ name: string }> }>('/api/master-data/categories').catch(() => null),
    ]).then(([gns, scs, cats]) => {
      if (gns?.items?.length) setGnOptions(gns.items.map((x) => x.name));
      if (scs?.items?.length) setScOptions(scs.items.map((x) => x.name));
      if (cats?.items?.length) setCatOptions(cats.items.map((x) => x.name));
    });
  }, [load]);

  if (loading) return <LoadingState label="Loading member profile..." />;
  if (!member) return <div className="p-6 text-light-error">Member not found.</div>;

  const canEdit = hasPermission('members:edit');
  const canDelete = hasPermission('members:delete');
  const wf = member.applications[0]?.workflow;
  const activeQr = member.qrIdentifiers.find((q) => q.status === 'ACTIVE');

  const openSectionEdit = (sec: SectionKey) => {
    if (sec === 'personal') {
      setSectionForm({
        fullNameEn: member.fullNameEn,
        nameWithInitialsEn: member.nameWithInitialsEn || '',
        nameWithInitialsSi: member.nameWithInitialsSi || '',
        fullNameSi: member.fullNameSi || '',
        fullNameTa: member.fullNameTa || '',
        nic: member.nic,
        dob: member.dob,
        gender: member.gender,
        civilStatus: member.civilStatus || 'Married',
      });
    } else if (sec === 'membership') {
      setSectionForm({
        category: member.category,
        shareCount: String(member.shareCount ?? 1),
      });
    } else if (sec === 'contact') {
      setSectionForm({
        mobile: member.mobile,
        whatsapp: member.whatsapp || '',
        email: member.email || '',
        emergencyContact: member.emergencyContact || '',
      });
    } else if (sec === 'address') {
      setSectionForm({
        address: member.address,
        village: member.village || '',
        province: member.province || 'North Western',
        district: member.district,
        divisionalSecretariat: member.divisionalSecretariat || 'Nikaweratiya',
      });
    } else if (sec === 'gnDivision') {
      setSectionForm({ gnDivision: member.gnDivision });
    } else if (sec === 'serviceCenter') {
      setSectionForm({ serviceCenter: member.serviceCenter || 'Nikaweriya Head Office' });
    } else if (sec === 'bank') {
      setSectionForm({
        bankName: member.bankName === 'Restricted' ? '' : member.bankName || '',
        bankBranch: member.bankBranch === 'Restricted' ? '' : member.bankBranch || '',
        bankAccountHolder: member.bankAccountHolder === 'Restricted' ? '' : member.bankAccountHolder || '',
        bankAccountNumber: '',
      });
    } else if (sec === 'share') {
      setSectionForm({ shareCount: String(member.shareCount ?? 1) });
    } else if (sec === 'loss') {
      setSectionForm({
        lossDate: member.lossDate || '',
        lossReason: member.lossReason || '',
        lossRemarks: member.lossRemarks || '',
      });
    } else if (sec === 'additional') {
      setSectionForm({ remarks: member.remarks || '' });
    }
    setEditSection(sec);
  };

  const handleSaveSection = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload: Record<string, unknown> = { ...sectionForm };
      if (payload.shareCount !== undefined) {
        payload.shareCount = Math.max(1, Number(payload.shareCount) || 1);
      }
      if (editSection === 'bank' && !String(payload.bankAccountNumber || '').trim()) {
        delete payload.bankAccountNumber;
      }
      await apiFetch(`/api/members/${member.id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      setEditSection(null);
      notify('success', 'Section updated and recorded in audit trail.');
      await load();
    } catch (err: unknown) {
      notify('error', err instanceof Error ? err.message : 'Update failed');
    } finally {
      setSaving(false);
    }
  };

  const handleClearSection = (title: string, fieldsToClear: Record<string, unknown>, summary: Array<{ label: string; value: string }>) => {
    setDeleteTarget({
      title: `Clear / Delete ${title}`,
      details: summary,
      onConfirm: async () => {
        await apiFetch(`/api/members/${member.id}`, {
          method: 'PATCH',
          body: JSON.stringify(fieldsToClear),
        });
        notify('success', `${title} cleared.`);
        await load();
      },
    });
  };

  const handleAdvanceWorkflow = async (
    stage: 'SUBMIT' | 'OFFICER_REVIEW' | 'GN_RECOMMENDATION' | 'COMMITTEE_RECOMMENDATION' | 'FINAL_APPROVAL',
    decision: 'SUBMITTED' | 'RECOMMENDED' | 'APPROVED' | 'REJECTED'
  ) => {
    try {
      await apiFetch(`/api/members/${member.id}/workflow/advance`, {
        method: 'POST',
        body: JSON.stringify({ stage, decision, remarks: workflowRemarks }),
      });
      setWorkflowRemarks('');
      notify('success', `Workflow updated: ${stage.replace(/_/g, ' ')} → ${decision}`);
      await load();
    } catch (e: unknown) {
      notify('error', e instanceof Error ? e.message : 'Failed to update workflow');
    }
  };

  const handleMarkProfileUpdated = async () => {
    if (!member || member.isUpdatedProfile || markingLockRef.current) return;
    markingLockRef.current = true;
    setMarkingUpdated(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        alreadyUpdated?: boolean;
        message?: string;
        member?: {
          id: string;
          isUpdatedProfile: boolean;
          lastProfileUpdatedAt?: string | null;
          updatedByUserId?: string | null;
        } | null;
      }>(`/api/members/${member.id}/mark-profile-updated`, {
        method: 'POST',
      });
      if (res.member) {
        setMember((prev) =>
          prev
            ? {
                ...prev,
                isUpdatedProfile: res.member!.isUpdatedProfile,
                lastProfileUpdatedAt: res.member!.lastProfileUpdatedAt ?? prev.lastProfileUpdatedAt,
                updatedByUserId: res.member!.updatedByUserId ?? prev.updatedByUserId,
              }
            : prev
        );
      }
      await load();
      const msg = res.alreadyUpdated
        ? 'පුද්ගලික පැතිකඩ දැනටමත් යාවත්කාලීන කර ඇත (Already Updated).'
        : 'පුද්ගලික පැතිකඩ යාවත්කාලීන කර ඇති බව සාර්ථකව සුරකින ලදී.';
      setProfileUpdateNotice(msg);
      notify('success', msg);
    } catch (err: unknown) {
      markingLockRef.current = false;
      notify('error', err instanceof Error ? err.message : 'Failed to save profile update status');
    } finally {
      setMarkingUpdated(false);
    }
  };

  const handleUploadPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const fd = new FormData();
      fd.append('photo', file);
      await apiFetch(`/api/members/${member.id}/photo`, { method: 'POST', body: fd });
      notify('success', 'Member photograph updated.');
      await load();
    } catch (err: unknown) {
      notify('error', err instanceof Error ? err.message : 'Photo upload failed');
    }
  };

  const handleUploadThumbprint = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const fd = new FormData();
      fd.append('file', file);
      await apiFetch(`/api/members/${member.id}/thumbprint`, { method: 'POST', body: fd });
      notify('success', 'Thumbprint updated.');
      await load();
    } catch (err: unknown) {
      notify('error', err instanceof Error ? err.message : 'Thumbprint upload failed');
    }
  };

  const handleUploadDoc = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const fd = new FormData();
      fd.append('docType', 'Supporting Document');
      fd.append('file', file);
      await apiFetch(`/api/members/${member.id}/documents`, { method: 'POST', body: fd });
      notify('success', 'Document uploaded.');
      await load();
    } catch (err: unknown) {
      notify('error', err instanceof Error ? err.message : 'Upload failed');
    }
  };

  const handleSaveShareModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shareModal) return;
    setSaving(true);
    try {
      if (shareModal.mode === 'add') {
        await apiFetch(`/api/members/${member.id}/shares`, {
          method: 'POST',
          body: JSON.stringify({ amountLkr: Number(shareModal.amountLkr), paymentMethod: shareModal.paymentMethod, remarks: shareModal.remarks }),
        });
        notify('success', 'Share contribution recorded.');
      } else if (shareModal.cid) {
        await apiFetch(`/api/members/${member.id}/shares/${shareModal.cid}`, {
          method: 'PATCH',
          body: JSON.stringify({ amountLkr: Number(shareModal.amountLkr), paymentMethod: shareModal.paymentMethod, remarks: shareModal.remarks }),
        });
        notify('success', 'Share receipt updated.');
      }
      setShareModal(null);
      await load();
    } catch (err: unknown) {
      notify('error', err instanceof Error ? err.message : 'Share update failed');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSuccModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!succModal) return;
    setSaving(true);
    try {
      if (succModal.mode === 'add') {
        await apiFetch(`/api/members/${member.id}/successors`, {
          method: 'POST',
          body: JSON.stringify(succModal),
        });
        notify('success', 'Successor added.');
      } else if (succModal.sid) {
        await apiFetch(`/api/members/${member.id}/successors/${succModal.sid}`, {
          method: 'PATCH',
          body: JSON.stringify(succModal),
        });
        notify('success', 'Successor updated.');
      }
      setSuccModal(null);
      await load();
    } catch (err: unknown) {
      notify('error', err instanceof Error ? err.message : 'Successor save failed');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSignaturePad = async () => {
    if (!sigCanvasRef.current) return;
    setSaving(true);
    try {
      const signatureDataUrl = sigCanvasRef.current.toDataURL('image/png');
      await apiFetch(`/api/members/${member.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ signatureDataUrl }),
      });
      setSigEditOpen(false);
      notify('success', 'Digital signature updated.');
      await load();
    } catch (err: unknown) {
      notify('error', err instanceof Error ? err.message : 'Signature update failed');
    } finally {
      setSaving(false);
    }
  };

  const nextActionStage =
    member.status === 'DRAFT'
      ? { stage: 'SUBMIT' as const, label: 'Submit Draft for Officer Review', decision: 'SUBMITTED' as const }
      : wf?.currentStage === 'OFFICER_REVIEW'
      ? { stage: 'OFFICER_REVIEW' as const, label: 'Complete Officer Review & Recommend', decision: 'RECOMMENDED' as const }
      : wf?.currentStage === 'GN_RECOMMENDATION'
      ? { stage: 'GN_RECOMMENDATION' as const, label: 'Record GN Recommendation', decision: 'RECOMMENDED' as const }
      : wf?.currentStage === 'COMMITTEE_RECOMMENDATION'
      ? { stage: 'COMMITTEE_RECOMMENDATION' as const, label: 'Record Committee Recommendation', decision: 'RECOMMENDED' as const }
      : wf?.currentStage === 'FINAL_APPROVAL' && member.status !== 'ACTIVE'
      ? { stage: 'FINAL_APPROVAL' as const, label: 'Grant Final Board Approval (Activate)', decision: 'APPROVED' as const }
      : null;

  return (
    <div className="flex flex-col gap-5">
      {/* Breadcrumb & Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-body-sm text-light-on-surface-variant">
          <Link to="/dashboard" className="hover:text-light-primary">Dashboard</Link>
          <span>/</span>
          <Link to="/members" className="hover:text-light-primary">Members</Link>
          <span>/</span>
          <span className="text-light-on-surface font-label">{member.membershipNo}</span>
        </nav>
        <div className="flex flex-wrap items-center gap-2">
          {member.deletedAt ? (
            canDelete && (
              <button
                type="button"
                onClick={async () => {
                  await apiFetch(`/api/members/${member.id}/restore`, { method: 'POST' });
                  notify('success', `Restored member ${member.membershipNo}.`);
                  await load();
                }}
                className="px-4 py-2 rounded bg-success text-on-success font-label text-label-md"
              >
                Restore Archived Member
              </button>
            )
          ) : (
            canDelete && (
              <button
                type="button"
                onClick={() =>
                  setDeleteTarget({
                    title: 'Archive / Soft-Delete Member Record',
                    requireReason: true,
                    details: [
                      { label: 'Membership No', value: member.membershipNo },
                      { label: 'Full Name', value: member.fullNameEn },
                      { label: 'NIC', value: member.nicMasked },
                      { label: 'GN Division', value: member.gnDivision },
                    ],
                    onConfirm: async (reason) => {
                      await apiFetch(`/api/members/${member.id}`, {
                        method: 'DELETE',
                        body: JSON.stringify({ reason }),
                      });
                      notify('success', `Member ${member.membershipNo} archived safely.`);
                      navigate('/members');
                    },
                  })
                }
                className="px-3.5 py-2 rounded border border-light-error text-light-error hover:bg-light-error-container font-label text-label-md"
              >
                DELETE MEMBER
              </button>
            )
          )}
          <a
            href={`/api/reports/member/${member.id}/pdf`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-soft-gold bg-soft-gold-tint text-on-soft-gold-tint font-label text-label-md"
          >
            <span className="material-symbols-outlined text-title-md">picture_as_pdf</span>
            Gov PDF
          </a>
          <Link
            to={`/qr-cards/${member.id}`}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md"
          >
            <span className="material-symbols-outlined text-title-md">qr_code_2</span>
            QR ID Card
          </Link>
        </div>
      </div>

      {/* Member Banner Card with Photo CRUD */}
      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex flex-col items-center gap-2">
            <Avatar name={member.fullNameEn} src={member.photoPath} size="xl" />
          </div>
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-headline text-headline-lg text-light-on-surface">{member.fullNameEn}</h1>
              <StatusBadge status={member.deletedAt ? 'ARCHIVED' : member.status} />
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                  member.status === 'ACTIVE' && member.isUpdatedProfile
                    ? 'bg-emerald-100 text-emerald-800'
                    : member.isUpdatedProfile
                    ? 'bg-sky-100 text-sky-800'
                    : member.status === 'ACTIVE'
                    ? 'bg-[var(--theme-primary)] text-white'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                {member.status === 'ACTIVE' && member.isUpdatedProfile
                  ? 'Verified'
                  : member.isUpdatedProfile
                  ? 'Updated'
                  : member.status === 'ACTIVE'
                  ? 'Update Required'
                  : 'Not Updated'}
              </span>
            </div>
            {((member.fullNameSi && member.fullNameSi.trim() !== member.fullNameEn.trim()) || member.fullNameTa) && (
              <p className="font-body text-body-md text-light-on-surface-variant">
                {[
                  member.fullNameSi && member.fullNameSi.trim() !== member.fullNameEn.trim() ? member.fullNameSi : null,
                  member.fullNameTa,
                ]
                  .filter(Boolean)
                  .join(' • ')}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-3 text-body-sm font-mono text-light-on-surface-variant">
              <span className="text-light-primary font-semibold">{member.membershipNo}</span>
              <span>•</span>
              <span>NIC: {member.nicMasked}</span>
              <span>•</span>
              <span>{member.gnDivision}</span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2.5 no-print">
              {member.isUpdatedProfile ? (
                <button
                  type="button"
                  disabled
                  aria-pressed="true"
                  data-testid="mark-profile-updated-btn"
                  className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-800 text-xs sm:text-sm font-semibold cursor-default"
                >
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                  <span>පුද්ගලික පැතිකඩ යාවත්කාලීන කර ඇත</span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[11px] font-bold">
                    Updated
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={markingUpdated || !canEdit}
                  onClick={handleMarkProfileUpdated}
                  data-testid="mark-profile-updated-btn"
                  title={!canEdit ? 'Requires edit permission' : 'Save personal profile updated status'}
                  className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-[var(--theme-primary)] hover:opacity-90 disabled:opacity-60 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-semibold shadow-sm transition-all"
                >
                  {markingUpdated ? (
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>පුද්ගලික පැතිකඩ යාවත්කාලීන කර ඇත</span>
                </button>
              )}
              {member.isUpdatedProfile && member.lastProfileUpdatedAt && (
                <span className="text-xs text-light-on-surface-variant font-mono">
                  Updated: {new Date(member.lastProfileUpdatedAt).toLocaleString()}
                </span>
              )}
            </div>
            {profileUpdateNotice && (
              <div className="mt-1.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium no-print">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                <span>{profileUpdateNotice}</span>
              </div>
            )}
          </div>
        </div>
        <div className="flex flex-col items-end gap-1.5">
          <div className="flex items-center gap-1.5 no-print">
            <button
              type="button"
              title="View Photograph"
              aria-label="View Photograph"
              onClick={() => setPhotoViewOpen(true)}
              className="w-7 h-7 inline-flex items-center justify-center rounded border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface-container text-light-on-surface"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">visibility</span>
            </button>
            {canEdit && (
              <label
                title="Edit / Replace Photograph"
                aria-label="Edit Photograph"
                className="cursor-pointer w-7 h-7 inline-flex items-center justify-center rounded border border-soft-gold bg-soft-gold-tint hover:bg-light-secondary-container text-on-soft-gold-tint"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">edit</span>
                <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={handleUploadPhoto} />
              </label>
            )}
            {canDelete && member.photoPath && (
              <button
                type="button"
                title="Delete Photograph"
                aria-label="Delete Photograph"
                onClick={() =>
                  setDeleteTarget({
                    title: 'Delete Member Photograph',
                    details: [
                      { label: 'Member', value: `${member.membershipNo} — ${member.fullNameEn}` },
                      { label: 'Photo Path', value: member.photoPath || '' },
                    ],
                    onConfirm: async () => {
                      await apiFetch(`/api/members/${member.id}/photo`, { method: 'DELETE' });
                      notify('success', 'Photograph removed.');
                      await load();
                    },
                  })
                }
                className="w-7 h-7 inline-flex items-center justify-center rounded border border-light-error/40 bg-light-surface-container-lowest hover:bg-light-error-container text-light-error"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">delete</span>
              </button>
            )}
          </div>
          <span className="font-label text-label-sm text-light-on-surface-variant uppercase">Total Share Capital</span>
          <span className="font-headline text-headline-md text-light-primary tabular-nums">
            LKR {member.totalSharesAmount.toLocaleString()} ({member.shareCount ?? 1} units)
          </span>
          {activeQr && <span className="font-mono text-body-sm text-success">QR Active: {activeQr.qrToken}</span>}
        </div>
      </section>

      {/* Stitch Emerald Institutional Horizontal Section Tabs */}
      <div className="bg-white border-[1.5px] border-[#BEC9C3] rounded-xl overflow-hidden shadow-sm">
        <div role="tablist" aria-label="Member profile update sections" className="flex flex-wrap items-center bg-[#0E6B53] border-b-[1.5px] border-[var(--theme-primary)] p-1.5 gap-1 no-print">
          {TABS.map((tName) => {
            const active = tName === tab;
            return (
              <button
                key={tName}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(tName)}
                className={`px-3.5 py-2 rounded text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-white text-[var(--theme-primary)] shadow-sm'
                    : 'text-white hover:bg-[var(--theme-primary)]'
                }`}
              >
                {tName}
              </button>
            );
          })}
        </div>

        <div className="p-6">
          {tab === 'Overview' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 flex flex-col gap-5">
                {(member.nicMasked?.startsWith('NO-NIC') || !member.gnDivision || member.gnDivision === 'Unassigned') && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50/70 p-4 flex flex-col gap-3">
                    <div className="flex items-center justify-between">
                      <h3 className="font-headline text-title-md text-amber-950">Profile Update Checklist</h3>
                      <span className="font-mono text-xs font-semibold text-amber-800">
                        {[
                          member.nicMasked?.startsWith('NO-NIC'),
                          !member.gnDivision || member.gnDivision === 'Unassigned',
                        ].filter(Boolean).length}{' '}
                        pending
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {member.nicMasked?.startsWith('NO-NIC') && (
                        <button
                          type="button"
                          onClick={() => openSectionEdit('personal')}
                          className="text-left p-3 rounded-lg bg-white border border-amber-300 hover:border-[var(--theme-primary)] flex flex-col gap-0.5 transition-colors"
                        >
                          <span className="font-label text-xs font-bold text-slate-900">Verify NIC number</span>
                          <span className="text-xs text-slate-600">Replace placeholder {member.nicMasked}</span>
                        </button>
                      )}
                      {(!member.gnDivision || member.gnDivision === 'Unassigned') && (
                        <button
                          type="button"
                          onClick={() => openSectionEdit('gnDivision')}
                          className="text-left p-3 rounded-lg bg-white border border-amber-300 hover:border-[var(--theme-primary)] flex flex-col gap-0.5 transition-colors"
                        >
                          <span className="font-label text-xs font-bold text-slate-900">Assign GN Division</span>
                          <span className="text-xs text-slate-600">Currently marked Unassigned</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
                <h2 className="font-headline text-title-lg text-light-on-surface">Approval &amp; Recommendation Verification</h2>
                {wf ? (
                  <div className="flex flex-col gap-3">
                    {wf.recommendations.map((rec) => (
                      <div key={rec.id} className="p-3.5 rounded-lg border border-light-outline-variant bg-light-surface-container-low flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-label text-label-md text-light-on-surface">{rec.stage.replace(/_/g, ' ')}</div>
                          <div className="font-body text-body-sm text-light-on-surface-variant">
                            {rec.decidedByName ? `${rec.decidedByName} — ${rec.remarks || ''}` : 'Awaiting review'}
                          </div>
                        </div>
                        <StatusBadge status={rec.decision} />
                      </div>
                    ))}
                    {nextActionStage && hasPermission('registration:approve') && (
                      <div className="mt-2 p-4 rounded-lg border border-soft-gold bg-soft-gold-tint flex flex-col gap-3">
                        <span className="font-label text-label-md text-on-soft-gold-tint">
                          Pending Action: {nextActionStage.stage.replace(/_/g, ' ')}
                        </span>
                        <input
                          type="text"
                          value={workflowRemarks}
                          onChange={(e) => setWorkflowRemarks(e.target.value)}
                          placeholder="Officer remarks / verification note (optional)..."
                          className="w-full rounded border border-light-outline-variant bg-white px-3 py-2 text-body-md"
                        />
                        <div className="flex flex-wrap items-center gap-2">
                          <button type="button" onClick={() => handleAdvanceWorkflow(nextActionStage.stage, nextActionStage.decision)} className="btn-green px-4 py-2 rounded font-label text-label-md">
                            {nextActionStage.label}
                          </button>
                          {nextActionStage.stage !== 'SUBMIT' && (
                            <button type="button" onClick={() => handleAdvanceWorkflow(nextActionStage.stage, 'REJECTED')} className="px-4 py-2 rounded bg-light-error text-light-on-error font-label text-label-md">
                              Reject Application
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-body-sm text-light-on-surface-variant">No workflow records found.</p>
                )}
              </div>

              <div className="lg:col-span-5 flex flex-col gap-4">
                <div className="p-4 rounded-lg border border-light-outline-variant bg-light-surface-container-low flex flex-col gap-2">
                  <h3 className="font-headline text-title-md text-light-on-surface">Administrative Status Control</h3>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Current Status: <strong>{member.status}</strong>
                  </p>
                  {hasPermission('members:approve') && (
                    <button type="button" onClick={() => setStatusModalOpen(true)} className="mt-1 self-start px-3.5 py-2 rounded border border-light-outline-variant bg-white hover:bg-light-surface-container font-label text-label-md">
                      Change Membership Status
                    </button>
                  )}
                </div>

                <div className="p-4 rounded-lg border border-light-outline-variant flex flex-col gap-2">
                  <h3 className="font-headline text-title-md text-light-on-surface">Recent Status History</h3>
                  {member.statusHistory.slice(0, 5).map((h) => (
                    <div key={h.id} className="text-body-sm border-l-2 border-light-primary pl-3 py-1">
                      <div className="font-label text-label-sm">
                        {h.fromStatus ? `${h.fromStatus} → ` : ''}
                        {h.toStatus}
                      </div>
                      <div className="text-light-on-surface-variant">
                        {h.reason} • {h.changedBy}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Complete Member Information Summary across all 6 other tabs */}
              <div className="lg:col-span-12 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pt-4 border-t border-light-outline-variant">
                <div className="rounded-lg border border-light-outline-variant bg-light-surface-container-low p-4 flex flex-col gap-1.5">
                  <div className="font-headline text-title-sm text-[var(--theme-primary)]">Personal Information</div>
                  <div className="text-xs text-slate-600">Name: {member.fullNameSi || member.fullNameEn}</div>
                  <div className="text-xs text-slate-600 font-mono">NIC: {member.nicMasked} • DOB: {member.dob}</div>
                  <div className="text-xs text-slate-600">Gender: {member.gender} • Civil: {member.civilStatus || '—'}</div>
                </div>
                <div className="rounded-lg border border-light-outline-variant bg-light-surface-container-low p-4 flex flex-col gap-1.5">
                  <div className="font-headline text-title-sm text-[var(--theme-primary)]">Address &amp; Contact</div>
                  <div className="text-xs text-slate-600">{member.address}</div>
                  <div className="text-xs text-slate-600 font-mono">Tel: {member.mobile} • WA: {member.whatsapp || '—'}</div>
                  <div className="text-xs text-slate-600">Email: {member.email || '—'}</div>
                </div>
                <div className="rounded-lg border border-light-outline-variant bg-light-surface-container-low p-4 flex flex-col gap-1.5">
                  <div className="font-headline text-title-sm text-[var(--theme-primary)]">Family Successors</div>
                  <div className="text-xs text-slate-600">Recorded Successors: {member.successors.length}</div>
                  <div className="text-xs text-slate-600">
                    {member.successors[0] ? `${member.successors[0].fullName} (${member.successors[0].relationship})` : 'None recorded'}
                  </div>
                </div>
                <div className="rounded-lg border border-light-outline-variant bg-light-surface-container-low p-4 flex flex-col gap-1.5">
                  <div className="font-headline text-title-sm text-[var(--theme-primary)]">GN &amp; Polling Division Details</div>
                  <div className="text-xs text-slate-600">Polling Division: {member.pollingStation ? `${member.pollingStation.code} — ${member.pollingStation.nameSi || member.pollingStation.name}` : 'Not Assigned'}</div>
                  <div className="text-xs text-slate-600">GN Division: {member.gnDivision || 'Unassigned'}</div>
                </div>
                <div className="rounded-lg border border-light-outline-variant bg-light-surface-container-low p-4 flex flex-col gap-1.5">
                  <div className="font-headline text-title-sm text-[var(--theme-primary)]">Membership, Documents &amp; Recommendations</div>
                  <div className="text-xs text-slate-600">Reg Date: {member.registrationDate} • Category: {member.category}</div>
                  <div className="text-xs text-slate-600">Documents: {member.documents.length} • Signature: {member.signatureDataUrl ? 'Uploaded' : 'None'}</div>
                  <div className="text-xs text-slate-600">Recommendations: {wf ? wf.recommendations.length : 0}</div>
                </div>
                <div className="rounded-lg border border-light-outline-variant bg-light-surface-container-low p-4 flex flex-col gap-1.5">
                  <div className="font-headline text-title-sm text-[var(--theme-primary)]">Share &amp; Bank Details</div>
                  <div className="text-xs text-slate-600 font-mono">Shares: {member.shareCount ?? 1} unit(s) • LKR {member.totalSharesAmount.toLocaleString()}</div>
                  <div className="text-xs text-slate-600">Bank: {member.bankName || '—'} ({member.bankAccountMasked || 'Protected'})</div>
                  <div className="text-xs text-slate-600">History Events: {member.statusHistory.length}</div>
                </div>
              </div>
            </div>
          )}

          {tab === 'Personal Details' && (
            <div className="flex flex-col gap-6">
              {/* 1. Personal Information */}
              <section className="border border-light-outline-variant rounded-lg p-4 bg-light-surface-container-low flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-light-outline-variant pb-2">
                  <h2 className="font-headline text-title-md">Personal Information</h2>
                  <CrudButtons
                    canEdit={canEdit}
                    canDelete={canDelete}
                    onView={() =>
                      setViewSection({
                        title: 'Personal Information',
                        fields: [
                          { label: 'Full Name (EN)', value: member.fullNameEn },
                          { label: 'Name with Initials (EN)', value: member.nameWithInitialsEn || '—' },
                          { label: 'Name with Initials (SI)', value: member.nameWithInitialsSi || '—' },
                          { label: 'Full Name (SI)', value: member.fullNameSi || '—' },
                          { label: 'Full Name (TA)', value: member.fullNameTa || '—' },
                          { label: 'NIC', value: member.nic },
                          { label: 'Date of Birth', value: member.dob },
                          { label: 'Gender / Civil Status', value: `${member.gender} / ${member.civilStatus || 'Married'}` },
                        ],
                      })
                    }
                    onEdit={() => openSectionEdit('personal')}
                    onDelete={() =>
                      handleClearSection(
                        'Personal Optional Names',
                        { nameWithInitialsEn: null, nameWithInitialsSi: null, fullNameSi: null, fullNameTa: null },
                        [{ label: 'Member', value: member.membershipNo }, { label: 'Optional Fields', value: 'Sinhala/Tamil/Initials Names' }]
                      )
                    }
                  />
                </div>
                <dl className="grid grid-cols-1 md:grid-cols-3 gap-3 text-body-sm">
                  <div><dt className="font-label text-label-sm text-light-on-surface-variant">Full Name (EN)</dt><dd>{member.fullNameEn}</dd></div>
                  <div><dt className="font-label text-label-sm text-light-on-surface-variant">Initials (EN / SI)</dt><dd>{member.nameWithInitialsEn || '—'} / {member.nameWithInitialsSi || '—'}</dd></div>
                  <div><dt className="font-label text-label-sm text-light-on-surface-variant">Sinhala / Tamil Name</dt><dd>{member.fullNameSi || '—'} / {member.fullNameTa || '—'}</dd></div>
                  <div><dt className="font-label text-label-sm text-light-on-surface-variant">NIC Number</dt><dd className="font-mono">{member.nic}</dd></div>
                  <div><dt className="font-label text-label-sm text-light-on-surface-variant">Date of Birth</dt><dd className="font-mono">{member.dob}</dd></div>
                  <div><dt className="font-label text-label-sm text-light-on-surface-variant">Gender / Civil Status</dt><dd>{member.gender} / {member.civilStatus || 'Married'}</dd></div>
                </dl>
              </section>
              {/* B. Address & Contact */}
              <div className="flex flex-col gap-6">
              {/* 2. Contact Information */}
              <section className="border border-light-outline-variant rounded-lg p-4 bg-light-surface-container-low flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-light-outline-variant pb-2">
                  <h2 className="font-headline text-title-md">Contact Information</h2>
                  <CrudButtons
                    canEdit={canEdit}
                    canDelete={canDelete}
                    onView={() =>
                      setViewSection({
                        title: 'Contact Information',
                        fields: [
                          { label: 'Mobile', value: member.mobile },
                          { label: 'WhatsApp', value: member.whatsapp || '—' },
                          { label: 'Email', value: member.email || '—' },
                          { label: 'Emergency Contact', value: member.emergencyContact || '—' },
                        ],
                      })
                    }
                    onEdit={() => openSectionEdit('contact')}
                    onDelete={() =>
                      handleClearSection(
                        'Optional Contact Fields',
                        { whatsapp: null, email: null, emergencyContact: null },
                        [{ label: 'Member', value: member.membershipNo }, { label: 'Cleared', value: 'WhatsApp, Email & Emergency Contact' }]
                      )
                    }
                  />
                </div>
                <dl className="grid grid-cols-1 md:grid-cols-4 gap-3 text-body-sm">
                  <div><dt className="font-label text-label-sm text-light-on-surface-variant">Mobile</dt><dd className="font-mono">{member.mobile}</dd></div>
                  <div><dt className="font-label text-label-sm text-light-on-surface-variant">WhatsApp</dt><dd className="font-mono">{member.whatsapp || '—'}</dd></div>
                  <div><dt className="font-label text-label-sm text-light-on-surface-variant">Email</dt><dd>{member.email || '—'}</dd></div>
                  <div><dt className="font-label text-label-sm text-light-on-surface-variant">Emergency Contact</dt><dd>{member.emergencyContact || '—'}</dd></div>
                </dl>
              </section>

              {/* 3. Address Information */}
              <section className="border border-light-outline-variant rounded-lg p-4 bg-light-surface-container-low flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-light-outline-variant pb-2">
                  <h2 className="font-headline text-title-md">Address Information</h2>
                  <CrudButtons
                    canEdit={canEdit}
                    canDelete={canDelete}
                    onView={() =>
                      setViewSection({
                        title: 'Address Information',
                        fields: [
                          { label: 'Permanent Address', value: member.address },
                          { label: 'Village', value: member.village || '—' },
                          { label: 'Divisional Secretariat', value: member.divisionalSecretariat || 'Nikaweratiya' },
                          { label: 'District / Province', value: `${member.district}, ${member.province || 'North Western'}` },
                        ],
                      })
                    }
                    onEdit={() => openSectionEdit('address')}
                    onDelete={() =>
                      handleClearSection(
                        'Village Field',
                        { village: null },
                        [{ label: 'Member', value: member.membershipNo }, { label: 'Field', value: 'Village' }]
                      )
                    }
                  />
                </div>
                <dl className="grid grid-cols-1 md:grid-cols-4 gap-3 text-body-sm">
                  <div className="md:col-span-2"><dt className="font-label text-label-sm text-light-on-surface-variant">Permanent Address</dt><dd>{member.address}</dd></div>
                  <div><dt className="font-label text-label-sm text-light-on-surface-variant">Village / DS Division</dt><dd>{member.village || '—'} / {member.divisionalSecretariat || 'Nikaweratiya'}</dd></div>
                  <div><dt className="font-label text-label-sm text-light-on-surface-variant">District / Province</dt><dd>{member.district} / {member.province || 'North Western'}</dd></div>
                </dl>
              </section>

              {/* C. Family & Successors */}
              <section className="border border-light-outline-variant rounded-lg p-4 bg-light-surface-container-low flex flex-col gap-3">
                <div className="flex items-center justify-between border-b border-light-outline-variant pb-2">
                  <h2 className="font-headline text-title-md">Designated Legal Successors / Nominees</h2>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => {
                        setSuccForm({ fullName: '', relationship: 'Spouse', nic: '', contactNumber: '', sharePercentage: '100', address: '' });
                        setSuccEditModal({ mode: 'add' });
                      }}
                      className="px-3 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-sm"
                    >
                      + Add Successor
                    </button>
                  )}
                </div>
                {member.successors.length === 0 ? (
                  <p className="text-body-sm text-light-on-surface-variant">No successors recorded yet.</p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {member.successors.map((s) => (
                      <div key={s.id} className="border border-light-outline-variant rounded-lg p-3.5 bg-white flex flex-col gap-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-label text-label-md text-light-on-surface">{s.fullName}</div>
                            <div className="text-xs text-light-on-surface-variant">{s.relationship} • Share: {s.sharePercentage}%</div>
                          </div>
                          <CrudButtons
                            canEdit={canEdit}
                            canDelete={canDelete}
                            onView={() => setViewSection({ title: 'Successor Details', fields: [
                              { label: 'Full Name', value: s.fullName },
                              { label: 'Relationship', value: s.relationship },
                              { label: 'NIC', value: s.nic || '—' },
                              { label: 'Contact', value: s.contactNumber || '—' },
                              { label: 'Share %', value: `${s.sharePercentage}%` },
                              { label: 'Address', value: s.address || '—' },
                            ] })}
                            onEdit={() => {
                              setSuccForm({
                                fullName: s.fullName,
                                relationship: s.relationship,
                                nic: s.nic || '',
                                contactNumber: s.contactNumber || '',
                                sharePercentage: String(s.sharePercentage),
                                address: s.address || '',
                              });
                              setSuccEditModal({ mode: 'edit', id: s.id });
                            }}
                            onDelete={() => setConfirmDelete({ title: 'Delete Successor', message: `Remove ${s.fullName} from successors?`, onConfirm: () => deleteSuccessor(s.id) })}
                          />
                        </div>
                        <div className="text-xs font-mono text-light-on-surface-variant">
                          NIC: {s.nic || '—'} • Tel: {s.contactNumber || '—'}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
              </div>
            </div>
          )}

          {tab === 'Membership Details' && (
            <div className="flex flex-col gap-6">
              {/* Membership Information */}
              <section className="border border-light-outline-variant rounded-lg p-4 bg-light-surface-container-low flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-light-outline-variant pb-2">
                  <h2 className="font-headline text-title-md">Membership Information</h2>
                  <CrudButtons
                    canEdit={canEdit}
                    canDelete={false}
                    onView={() =>
                      setViewSection({
                        title: 'Membership Information',
                        fields: [
                          { label: 'Membership No', value: member.membershipNo },
                          { label: 'Category', value: member.category },
                          { label: 'Registration Date', value: member.registrationDate },
                          { label: 'Status', value: member.status },
                          { label: 'Share Count', value: String(member.shareCount ?? 1) },
                        ],
                      })
                    }
                    onEdit={() => openSectionEdit('membership')}
                  />
                </div>
                <dl className="grid grid-cols-1 md:grid-cols-4 gap-3 text-body-sm">
                  <div><dt className="font-label text-label-sm text-light-on-surface-variant">Membership No</dt><dd className="font-mono">{member.membershipNo}</dd></div>
                  <div><dt className="font-label text-label-sm text-light-on-surface-variant">Category</dt><dd>{member.category}</dd></div>
                  <div><dt className="font-label text-label-sm text-light-on-surface-variant">Registration Date</dt><dd className="font-mono">{member.registrationDate}</dd></div>
                  <div><dt className="font-label text-label-sm text-light-on-surface-variant">Share Count</dt><dd className="font-mono">{member.shareCount ?? 1} unit(s)</dd></div>
                </dl>
              </section>

              {/* Loss Information & Additional Information */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <section className="border border-light-outline-variant rounded-lg p-4 bg-light-surface-container-low flex flex-col gap-3">
                  <div className="flex items-center justify-between border-b border-light-outline-variant pb-2">
                    <h2 className="font-headline text-title-md">Loss Information</h2>
                    <CrudButtons
                      canEdit={canEdit}
                      canDelete={canDelete}
                      onView={() =>
                        setViewSection({
                          title: 'Loss Information',
                          fields: [
                            { label: 'Loss Date', value: member.lossDate || '—' },
                            { label: 'Reason', value: member.lossReason || '—' },
                            { label: 'Remarks', value: member.lossRemarks || '—' },
                          ],
                        })
                      }
                      onEdit={() => openSectionEdit('loss')}
                      onDelete={() =>
                        handleClearSection(
                          'Loss Information',
                          { lossDate: null, lossReason: null, lossRemarks: null },
                          [{ label: 'Member', value: member.membershipNo }, { label: 'Loss Reason', value: member.lossReason || '—' }]
                        )
                      }
                    />
                  </div>
                  <p className="font-body text-body-sm">
                    Date: {member.lossDate || '—'} • Reason: {member.lossReason || '—'} • {member.lossRemarks || 'No remarks'}
                  </p>
                </section>

                <section className="border border-light-outline-variant rounded-lg p-4 bg-light-surface-container-low flex flex-col gap-3">
                  <div className="flex items-center justify-between border-b border-light-outline-variant pb-2">
                    <h2 className="font-headline text-title-md">Additional Information</h2>
                    <CrudButtons
                      canEdit={canEdit}
                      canDelete={canDelete}
                      onView={() => setViewSection({ title: 'Additional Information', fields: [{ label: 'Member Remarks', value: member.remarks || '—' }] })}
                      onEdit={() => openSectionEdit('additional')}
                      onDelete={() =>
                        handleClearSection(
                          'Additional Information / Remarks',
                          { remarks: null },
                          [{ label: 'Member', value: member.membershipNo }, { label: 'Remarks', value: member.remarks || '—' }]
                        )
                      }
                    />
                  </div>
                  <p className="font-body text-body-sm">{member.remarks || 'No additional remarks recorded.'}</p>
                </section>
              </div>
            </div>
          )}

          {tab === 'GN & Polling Division Details' && (
            <div className="flex flex-col gap-6">
              {/* GN Division & Service Center */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <section className="border border-light-outline-variant rounded-lg p-4 bg-light-surface-container-low flex flex-col gap-3">
                  <div className="flex items-center justify-between border-b border-light-outline-variant pb-2">
                    <h2 className="font-headline text-title-md">GN Division</h2>
                    <CrudButtons
                      canEdit={canEdit}
                      canDelete={false}
                      onView={() => setViewSection({ title: 'GN Division', fields: [{ label: 'Assigned GN Division', value: member.gnDivision }] })}
                      onEdit={() => openSectionEdit('gnDivision')}
                    />
                  </div>
                  <p className="font-body text-body-md">{member.gnDivision}</p>
                </section>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Polling Division Assignment</h3>
                  <p className="text-sm font-semibold text-[var(--theme-primary)] mt-0.5">
                    {member.pollingStation
                      ? `${member.pollingStation.code} — ${member.pollingStation.nameSi || member.pollingStation.name}`
                      : 'Not Assigned'}
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">Assigned Polling Division for cooperative electoral records.</p>
                </div>
                <Link to="/admin-areas/polling-stations" className="btn-green px-3 py-1.5 rounded text-xs font-semibold">
                  Open Polling Division Management
                </Link>
              </div>
            </div>
          )}

          {tab === 'Share & Bank Details' && (
            <div className="flex flex-col gap-6">
              {/* Bank Details */}
              <section className="border border-light-outline-variant rounded-lg p-4 bg-light-surface-container-low flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-light-outline-variant pb-2">
                  <h2 className="font-headline text-title-md">Bank Details</h2>
                  <CrudButtons
                    canEdit={canEdit}
                    canDelete={canDelete}
                    onView={() =>
                      setViewSection({
                        title: 'Bank Details',
                        fields: [
                          { label: 'Bank Name', value: member.bankName || '—' },
                          { label: 'Branch', value: member.bankBranch || '—' },
                          { label: 'Account Holder', value: member.bankAccountHolder || '—' },
                          { label: 'Account No (Masked)', value: member.bankAccountMasked || '—' },
                        ],
                      })
                    }
                    onEdit={() => openSectionEdit('bank')}
                    onDelete={() =>
                      handleClearSection(
                        'Bank Details',
                        { bankName: null, bankBranch: null, bankAccountHolder: null },
                        [{ label: 'Member', value: member.membershipNo }, { label: 'Bank', value: member.bankName || '—' }]
                      )
                    }
                  />
                </div>
                <dl className="grid grid-cols-1 md:grid-cols-4 gap-3 text-body-sm">
                  <div><dt className="font-label text-label-sm text-light-on-surface-variant">Bank Name</dt><dd>{member.bankName || '—'}</dd></div>
                  <div><dt className="font-label text-label-sm text-light-on-surface-variant">Branch</dt><dd>{member.bankBranch || '—'}</dd></div>
                  <div><dt className="font-label text-label-sm text-light-on-surface-variant">Account Holder</dt><dd>{member.bankAccountHolder || '—'}</dd></div>
                  <div><dt className="font-label text-label-sm text-light-on-surface-variant">Account No</dt><dd className="font-mono">{member.bankAccountMasked || '—'}</dd></div>
                </dl>
              </section>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-headline text-title-md">Share Information &amp; Receipts</h2>
                  <p className="text-body-sm text-light-on-surface-variant">
                    Share Count: <strong>{member.shareCount ?? 1}</strong> • Total Capital: <strong>LKR {member.totalSharesAmount.toLocaleString()}</strong>
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {canEdit && (
                    <button type="button" onClick={() => openSectionEdit('share')} className="px-3 py-1.5 rounded border border-soft-gold bg-soft-gold-tint text-on-soft-gold-tint font-label text-label-sm">
                      EDIT SHARE COUNT
                    </button>
                  )}
                  {hasPermission('finance:create') && (
                    <button
                      type="button"
                      onClick={() => setShareModal({ mode: 'add', amountLkr: 500, paymentMethod: 'Cash', remarks: 'Share deposit' })}
                      className="btn-green px-3.5 py-2 rounded font-label text-label-md"
                    >
                      + Record Share Deposit
                    </button>
                  )}
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                    <tr>
                      <th className="px-4 py-2.5 font-label text-label-md">Receipt No</th>
                      <th className="px-4 py-2.5 font-label text-label-md">Date</th>
                      <th className="px-4 py-2.5 font-label text-label-md">Method</th>
                      <th className="px-4 py-2.5 font-label text-label-md">Amount (LKR)</th>
                      <th className="px-4 py-2.5 font-label text-label-md text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant">
                    {member.shareContributions.map((s) => (
                      <tr key={s.id}>
                        <td className="px-4 py-2.5 font-mono text-mono-md">{s.receiptNo}</td>
                        <td className="px-4 py-2.5 font-mono text-body-sm">{s.contributionDate}</td>
                        <td className="px-4 py-2.5">{s.paymentMethod}</td>
                        <td className="px-4 py-2.5 font-mono font-semibold tabular-nums">LKR {s.amountLkr.toLocaleString()}</td>
                        <td className="px-4 py-2.5 text-right">
                          <CrudButtons
                            compact
                            canEdit={hasPermission('finance:edit')}
                            canDelete={hasPermission('finance:edit')}
                            onView={() =>
                              setViewSection({
                                title: `Share Receipt ${s.receiptNo}`,
                                fields: [
                                  { label: 'Receipt No', value: s.receiptNo },
                                  { label: 'Date', value: s.contributionDate },
                                  { label: 'Amount', value: `LKR ${s.amountLkr.toLocaleString()}` },
                                  { label: 'Method', value: s.paymentMethod },
                                  { label: 'Remarks', value: s.remarks || '—' },
                                ],
                              })
                            }
                            onEdit={() =>
                              setShareModal({
                                mode: 'edit',
                                cid: s.id,
                                amountLkr: s.amountLkr,
                                paymentMethod: s.paymentMethod,
                                remarks: s.remarks || '',
                              })
                            }
                            onDelete={() =>
                              setDeleteTarget({
                                title: 'Delete Share Contribution Receipt',
                                details: [
                                  { label: 'Receipt No', value: s.receiptNo },
                                  { label: 'Amount', value: `LKR ${s.amountLkr.toLocaleString()}` },
                                  { label: 'Date', value: s.contributionDate },
                                ],
                                onConfirm: async () => {
                                  await apiFetch(`/api/members/${member.id}/shares/${s.id}`, { method: 'DELETE' });
                                  notify('success', `Deleted receipt ${s.receiptNo}.`);
                                  await load();
                                },
                              })
                            }
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'Family & Successors' && (
            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <h2 className="font-headline text-title-md">Designated Legal Successors / Nominees</h2>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => setSuccModal({ mode: 'add', fullName: '', relationship: 'Spouse', nic: '', mobile: '', address: '' })}
                    className="btn-green px-3.5 py-2 rounded font-label text-label-md"
                  >
                    + Add Successor
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {member.successors.map((s) => (
                  <div key={s.id} className="p-4 rounded-lg border border-light-outline-variant bg-light-surface-container-low flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="font-label text-title-md text-light-on-surface">{s.fullName}</div>
                      <div className="font-body text-body-sm text-light-on-surface-variant">{s.relationship} • Share: {s.sharePercentage}%</div>
                      <div className="font-mono text-body-sm text-light-on-surface-variant mt-1">NIC: {s.nic || '—'} • Tel: {s.mobile || '—'}</div>
                    </div>
                    <CrudButtons
                      compact
                      canEdit={canEdit}
                      canDelete={canEdit}
                      onView={() =>
                        setViewSection({
                          title: 'Legal Successor',
                          fields: [
                            { label: 'Full Name', value: s.fullName },
                            { label: 'Relationship', value: s.relationship },
                            { label: 'NIC', value: s.nic || '—' },
                            { label: 'Mobile', value: s.mobile || '—' },
                            { label: 'Address', value: s.address || '—' },
                          ],
                        })
                      }
                      onEdit={() =>
                        setSuccModal({
                          mode: 'edit',
                          sid: s.id,
                          fullName: s.fullName,
                          relationship: s.relationship,
                          nic: s.nic || '',
                          mobile: s.mobile || '',
                          address: s.address || '',
                        })
                      }
                      onDelete={() =>
                        setDeleteTarget({
                          title: 'Delete Legal Successor',
                          details: [
                            { label: 'Name', value: s.fullName },
                            { label: 'Relationship', value: s.relationship },
                            { label: 'NIC', value: s.nic || '—' },
                          ],
                          onConfirm: async () => {
                            await apiFetch(`/api/members/${member.id}/successors/${s.id}`, { method: 'DELETE' });
                            notify('success', `Deleted successor ${s.fullName}.`);
                            await load();
                          },
                        })
                      }
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'Documents & Signature' && (
            <div className="flex flex-col gap-6">
              <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <h2 className="font-headline text-title-md">Member Documents</h2>
                {hasPermission('documents_qr:create') && (
                  <label className="cursor-pointer btn-green px-3.5 py-2 rounded font-label text-label-md">
                    + Upload Document
                    <input type="file" accept="image/*,application/pdf" className="hidden" onChange={handleUploadDoc} />
                  </label>
                )}
              </div>
              {member.documents.length === 0 ? (
                <p className="text-body-sm text-light-on-surface-variant">No supporting documents uploaded yet.</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {member.documents.map((d) => (
                    <div key={d.id} className="p-3.5 rounded border border-light-outline-variant flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-label text-label-md">{d.docType}</div>
                        <div className="font-body text-body-sm text-light-on-surface-variant truncate">{d.fileName}</div>
                      </div>
                      <CrudButtons
                        compact
                        canEdit={hasPermission('documents_qr:edit')}
                        canDelete={hasPermission('documents_qr:delete')}
                        onView={() => {
                          if (d.mimeType.startsWith('image/')) {
                            setDocPreviewUrl(d.filePath);
                            setDocRotation(0);
                          } else {
                            window.open(d.filePath, '_blank');
                          }
                        }}
                        onEdit={() => setDocEditModal({ id: d.id, docType: d.docType, fileName: d.fileName })}
                        onDelete={() =>
                          setDeleteTarget({
                            title: 'Delete Member Document',
                            details: [
                              { label: 'Document Type', value: d.docType },
                              { label: 'File Name', value: d.fileName },
                            ],
                            onConfirm: async () => {
                              await apiFetch(`/api/members/${member.id}/documents/${d.id}`, { method: 'DELETE' });
                              notify('success', 'Document deleted.');
                              await load();
                            },
                          })
                        }
                      />
                    </div>
                  ))}
                </div>
              )}

              {docPreviewUrl && (
                <div className="border border-soft-gold rounded-lg p-4 bg-soft-gold-tint flex flex-col gap-3">
                  <div className="flex items-center justify-between">
                    <span className="font-label text-label-md text-on-soft-gold-tint">Document Image Viewer</span>
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => setDocRotation((r) => (r + 90) % 360)} className="px-3 py-1 rounded bg-white border border-light-outline-variant font-label text-label-sm">
                        Rotate 90°
                      </button>
                      <button type="button" onClick={() => setDocPreviewUrl(null)} className="px-3 py-1 rounded bg-light-primary text-light-on-primary font-label text-label-sm">
                        Close
                      </button>
                    </div>
                  </div>
                  <div className="bg-white rounded p-4 flex justify-center overflow-hidden border border-light-outline-variant">
                    <img src={docPreviewUrl} alt="Document Preview" style={{ transform: `rotate(${docRotation}deg)` }} className="max-h-72 object-contain transition-transform" />
                  </div>
                </div>
              )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-light-outline-variant">
              <div className="border border-light-outline-variant rounded-lg p-4 bg-light-surface-container-low flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-headline text-title-md">Digital Signature</h2>
                  <CrudButtons
                    compact
                    canEdit={canEdit}
                    canDelete={canDelete && Boolean(member.signatureDataUrl)}
                    onView={() => setViewSection({ title: 'Signature Status', fields: [{ label: 'Captured', value: member.signatureDataUrl ? 'Yes' : 'No' }] })}
                    onEdit={() => setSigEditOpen(true)}
                    onDelete={() =>
                      setDeleteTarget({
                        title: 'Delete Member Digital Signature',
                        details: [{ label: 'Member', value: `${member.membershipNo} — ${member.fullNameEn}` }],
                        onConfirm: async () => {
                          await apiFetch(`/api/members/${member.id}/signature`, { method: 'DELETE' });
                          notify('success', 'Signature removed.');
                          await load();
                        },
                      })
                    }
                  />
                </div>
                {member.signatureDataUrl ? (
                  <img src={member.signatureDataUrl} alt="Member signature" className="max-w-md border border-light-outline-variant rounded p-3 bg-white" />
                ) : (
                  <p className="text-body-sm text-light-on-surface-variant">No digital signature captured.</p>
                )}
              </div>

              <div className="border border-light-outline-variant rounded-lg p-4 bg-light-surface-container-low flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-headline text-title-md">Thumbprint Scan</h2>
                  <div className="inline-flex items-center gap-1.5">
                    {member.thumbprintPath && (
                      <a
                        href={member.thumbprintPath}
                        target="_blank"
                        rel="noreferrer"
                        title="View Thumbprint"
                        aria-label="View Thumbprint"
                        className="w-7 h-7 inline-flex items-center justify-center rounded border border-light-outline-variant bg-white hover:bg-light-surface-container text-light-on-surface"
                      >
                        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">visibility</span>
                      </a>
                    )}
                    {canEdit && (
                      <label
                        title="Edit / Upload Thumbprint"
                        aria-label="Edit Thumbprint"
                        className="cursor-pointer w-7 h-7 inline-flex items-center justify-center rounded border border-soft-gold bg-soft-gold-tint hover:bg-light-secondary-container text-on-soft-gold-tint"
                      >
                        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">edit</span>
                        <input type="file" accept="image/*,application/pdf" className="hidden" onChange={handleUploadThumbprint} />
                      </label>
                    )}
                    {canDelete && member.thumbprintPath && (
                      <button
                        type="button"
                        title="Delete Thumbprint"
                        aria-label="Delete Thumbprint"
                        onClick={() =>
                          setDeleteTarget({
                            title: 'Delete Thumbprint Scan',
                            details: [{ label: 'Member', value: `${member.membershipNo} — ${member.fullNameEn}` }],
                            onConfirm: async () => {
                              await apiFetch(`/api/members/${member.id}/thumbprint`, { method: 'DELETE' });
                              notify('success', 'Thumbprint removed.');
                              await load();
                            },
                          })
                        }
                        className="w-7 h-7 inline-flex items-center justify-center rounded border border-light-error/40 bg-white hover:bg-light-error-container text-light-error"
                      >
                        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">delete</span>
                      </button>
                    )}
                  </div>
                </div>
                {member.thumbprintPath ? (
                  <img src={member.thumbprintPath} alt="Member thumbprint" className="max-w-xs border border-light-outline-variant rounded p-3 bg-white" />
                ) : (
                  <p className="text-body-sm text-light-on-surface-variant">Thumbprint not provided.</p>
                )}
              </div>
              </div>
              {/* C. Recommendations & Recommender Details */}
              <div className="flex flex-col gap-6 pt-4 border-t border-light-outline-variant">
              {/* Recommendations & Recommender Details */}
              <section className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-headline text-title-md">Recommendations &amp; Recommender Details</h2>
                  <Link to="/recommendations" className="font-label text-label-sm text-light-primary hover:underline">
                    + Add Recommender
                  </Link>
                </div>
                {!wf || wf.recommendations.length === 0 ? (
                  <p className="text-body-sm text-light-on-surface-variant">No recommendations recorded yet.</p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {wf.recommendations.map((rec) => (
                      <div key={rec.id} className="p-3.5 rounded-lg border border-light-outline-variant bg-light-surface-container-low flex flex-col gap-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-label text-label-md">{rec.recommenderType || rec.stage.replace(/_/g, ' ')}</span>
                          <StatusBadge status={rec.decision} />
                        </div>
                        <div className="text-body-sm text-light-on-surface-variant">
                          {rec.officerName || rec.decidedByName || 'Pending'} {rec.officerDesignation ? `(${rec.officerDesignation})` : ''}
                          {rec.institutionName ? ` • ${rec.institutionName}` : ''}
                        </div>
                        <CrudButtons
                          compact
                          canEdit={canEdit}
                          canDelete={canDelete}
                          onView={() =>
                            setViewSection({
                              title: 'Recommender Details',
                              fields: [
                                { label: 'Stage / Category', value: rec.recommenderType || rec.stage },
                                { label: 'Officer', value: rec.officerName || rec.decidedByName || '—' },
                                { label: 'Designation', value: rec.officerDesignation || '—' },
                                { label: 'Institution', value: rec.institutionName || '—' },
                                { label: 'Decision', value: rec.decision },
                                { label: 'Remarks', value: rec.remarks || '—' },
                              ],
                            })
                          }
                          onEdit={() =>
                            setRecEditModal({
                              id: rec.id,
                              officerName: rec.officerName || rec.decidedByName || '',
                              officerDesignation: rec.officerDesignation || 'Cooperative Officer',
                              institutionName: rec.institutionName || '',
                              recommendationDate: rec.recommendationDate || new Date().toISOString().slice(0, 10),
                              decision: rec.decision,
                              remarks: rec.remarks || '',
                            })
                          }
                          onDelete={() =>
                            setDeleteTarget({
                              title: 'Delete Recommendation Record',
                              details: [
                                { label: 'Stage', value: rec.stage },
                                { label: 'Recommender', value: rec.officerName || rec.decidedByName || '—' },
                              ],
                              onConfirm: async () => {
                                await apiFetch(`/api/recommendations/${rec.id}`, { method: 'DELETE' });
                                notify('success', 'Recommendation deleted.');
                                await load();
                              },
                            })
                          }
                        />
                      </div>
                    ))}
                  </div>
                )}
              </section>
              </div>
            </div>
          )}

          {tab === 'History & Updates' && (
            <div className="flex flex-col gap-6">
              {/* Membership Status History */}
              <section className="flex flex-col gap-3">
                <h2 className="font-headline text-title-md">Membership History</h2>
                <div className="divide-y divide-light-outline-variant border border-light-outline-variant rounded-lg">
                  {member.statusHistory.map((h) => (
                    <div key={h.id} className="p-3.5 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-label text-label-md">
                          {h.fromStatus ? `${h.fromStatus} → ` : ''}
                          {h.toStatus}
                        </div>
                        <div className="text-body-sm text-light-on-surface-variant">
                          {h.reason || 'No reason'} • {h.changedBy} • {new Date(h.createdAt).toLocaleString()}
                        </div>
                      </div>
                      <CrudButtons
                        compact
                        canEdit={canEdit}
                        canDelete={canDelete}
                        onView={() =>
                          setViewSection({
                            title: 'Membership History Entry',
                            fields: [
                              { label: 'Transition', value: `${h.fromStatus || 'INITIAL'} → ${h.toStatus}` },
                              { label: 'Reason', value: h.reason || '—' },
                              { label: 'Changed By', value: h.changedBy },
                              { label: 'Date', value: new Date(h.createdAt).toLocaleString() },
                            ],
                          })
                        }
                        onEdit={() => setHistEditModal({ id: h.id, toStatus: h.toStatus, reason: h.reason || '' })}
                        onDelete={() =>
                          setDeleteTarget({
                            title: 'Delete History Entry',
                            details: [
                              { label: 'Status', value: h.toStatus },
                              { label: 'Reason', value: h.reason || '—' },
                            ],
                            onConfirm: async () => {
                              await apiFetch(`/api/members/${member.id}/status-history/${h.id}`, { method: 'DELETE' });
                              notify('success', 'History entry deleted.');
                              await load();
                            },
                          })
                        }
                      />
                    </div>
                  ))}
                </div>
              </section>

              <div className="flex flex-col gap-3 pt-4 border-t border-light-outline-variant">
              <h2 className="font-headline text-title-md">Field-Level Modification Audit Trail</h2>
              {!member.modificationLogs || member.modificationLogs.length === 0 ? (
                <p className="text-body-sm text-light-on-surface-variant">No field-level profile modifications logged yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                      <tr>
                        <th className="px-4 py-2.5 font-label text-label-md">Field</th>
                        <th className="px-4 py-2.5 font-label text-label-md">Previous Value</th>
                        <th className="px-4 py-2.5 font-label text-label-md">New Value</th>
                        <th className="px-4 py-2.5 font-label text-label-md">Changed By</th>
                        <th className="px-4 py-2.5 font-label text-label-md">Timestamp</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-light-outline-variant">
                      {member.modificationLogs.map((log) => (
                        <tr key={log.id}>
                          <td className="px-4 py-2.5 font-mono text-body-sm font-semibold">{log.fieldName}</td>
                          <td className="px-4 py-2.5 text-body-sm text-light-on-surface-variant">{log.previousValue || '—'}</td>
                          <td className="px-4 py-2.5 text-body-sm text-light-primary">{log.newValue || '—'}</td>
                          <td className="px-4 py-2.5 text-body-sm">{log.changedByName}</td>
                          <td className="px-4 py-2.5 font-mono text-body-sm text-light-on-surface-variant">{new Date(log.createdAt).toLocaleString()}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* VIEW SECTION MODAL */}
      <Modal open={Boolean(viewSection)} onClose={() => setViewSection(null)} title={viewSection?.title || 'View Details'}>
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-body-sm">
          {viewSection?.fields.map((f) => (
            <div key={f.label} className="p-2.5 rounded border border-light-outline-variant bg-light-surface-container-low">
              <dt className="font-label text-label-sm text-light-on-surface-variant">{f.label}</dt>
              <dd className="font-body text-light-on-surface mt-0.5">{f.value}</dd>
            </div>
          ))}
        </dl>
      </Modal>

      {/* EDIT SECTION MODAL */}
      <Modal open={Boolean(editSection)} onClose={() => setEditSection(null)} title={`Edit ${editSection || ''} Information`} maxWidth="max-w-xl">
        <form onSubmit={handleSaveSection} className="flex flex-col gap-3">
          {editSection === 'personal' && (
            <>
              <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Full Name (English) *</span><input type="text" required value={sectionForm.fullNameEn || ''} onChange={(e) => setSectionForm({ ...sectionForm, fullNameEn: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" /></label>
              <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Name with Initials (English)</span><input type="text" value={sectionForm.nameWithInitialsEn || ''} onChange={(e) => setSectionForm({ ...sectionForm, nameWithInitialsEn: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" /></label>
              <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Name in Sinhala</span><input type="text" value={sectionForm.fullNameSi || ''} onChange={(e) => setSectionForm({ ...sectionForm, fullNameSi: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" /></label>
              <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Name in Tamil</span><input type="text" value={sectionForm.fullNameTa || ''} onChange={(e) => setSectionForm({ ...sectionForm, fullNameTa: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" /></label>
              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1"><span className="font-label text-label-sm">NIC *</span><input type="text" required value={sectionForm.nic || ''} onChange={(e) => setSectionForm({ ...sectionForm, nic: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2 font-mono" /></label>
                <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Date of Birth *</span><input type="date" required value={sectionForm.dob || ''} onChange={(e) => setSectionForm({ ...sectionForm, dob: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2 font-mono" /></label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Gender</span><select value={sectionForm.gender || 'Male'} onChange={(e) => setSectionForm({ ...sectionForm, gender: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2"><option>Male</option><option>Female</option><option>Other</option></select></label>
                <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Civil Status</span><select value={sectionForm.civilStatus || 'Married'} onChange={(e) => setSectionForm({ ...sectionForm, civilStatus: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2"><option>Married</option><option>Single</option><option>Widowed</option><option>Other</option></select></label>
              </div>
            </>
          )}
          {editSection === 'contact' && (
            <>
              <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Mobile *</span><input type="text" required value={sectionForm.mobile || ''} onChange={(e) => setSectionForm({ ...sectionForm, mobile: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2 font-mono" /></label>
              <label className="flex flex-col gap-1"><span className="font-label text-label-sm">WhatsApp</span><input type="text" value={sectionForm.whatsapp || ''} onChange={(e) => setSectionForm({ ...sectionForm, whatsapp: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2 font-mono" /></label>
              <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Email</span><input type="email" value={sectionForm.email || ''} onChange={(e) => setSectionForm({ ...sectionForm, email: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" /></label>
              <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Emergency Contact</span><input type="text" value={sectionForm.emergencyContact || ''} onChange={(e) => setSectionForm({ ...sectionForm, emergencyContact: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" /></label>
            </>
          )}
          {editSection === 'address' && (
            <>
              <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Permanent Address *</span><textarea rows={2} required value={sectionForm.address || ''} onChange={(e) => setSectionForm({ ...sectionForm, address: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" /></label>
              <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Village</span><input type="text" value={sectionForm.village || ''} onChange={(e) => setSectionForm({ ...sectionForm, village: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" /></label>
              <div className="grid grid-cols-3 gap-2">
                <label className="flex flex-col gap-1"><span className="font-label text-label-sm">DS Division</span><input type="text" value={sectionForm.divisionalSecretariat || ''} onChange={(e) => setSectionForm({ ...sectionForm, divisionalSecretariat: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" /></label>
                <label className="flex flex-col gap-1"><span className="font-label text-label-sm">District</span><input type="text" value={sectionForm.district || ''} onChange={(e) => setSectionForm({ ...sectionForm, district: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" /></label>
                <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Province</span><input type="text" value={sectionForm.province || ''} onChange={(e) => setSectionForm({ ...sectionForm, province: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" /></label>
              </div>
            </>
          )}
          {editSection === 'membership' && (
            <>
              <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Member Category</span><select value={sectionForm.category || ''} onChange={(e) => setSectionForm({ ...sectionForm, category: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2">{catOptions.map((c) => <option key={c}>{c}</option>)}</select></label>
              <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Share Count</span><input type="number" min={1} value={sectionForm.shareCount || '1'} onChange={(e) => setSectionForm({ ...sectionForm, shareCount: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2 font-mono" /></label>
            </>
          )}
          {editSection === 'gnDivision' && (
            <div className="flex flex-col gap-1">
              <span className="font-label text-label-sm">GN Division *</span>
              <GnDivisionSelect
                searchable
                required
                ariaLabel="GN Division"
                value={sectionForm.gnDivision || ''}
                onChange={(val, id) => setSectionForm({ ...sectionForm, gnDivision: val, gnDivisionId: id || '' })}
              />
            </div>
          )}
          {editSection === 'serviceCenter' && (
            <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Service Center *</span><select value={sectionForm.serviceCenter || ''} onChange={(e) => setSectionForm({ ...sectionForm, serviceCenter: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2">{scOptions.map((s) => <option key={s}>{s}</option>)}</select></label>
          )}
          {editSection === 'bank' && (
            <>
              <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Bank Name</span><input type="text" value={sectionForm.bankName || ''} onChange={(e) => setSectionForm({ ...sectionForm, bankName: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" /></label>
              <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Branch Name</span><input type="text" value={sectionForm.bankBranch || ''} onChange={(e) => setSectionForm({ ...sectionForm, bankBranch: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" /></label>
              <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Account Holder</span><input type="text" value={sectionForm.bankAccountHolder || ''} onChange={(e) => setSectionForm({ ...sectionForm, bankAccountHolder: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" /></label>
              <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Account Number (Leave blank to keep existing)</span><input type="text" value={sectionForm.bankAccountNumber || ''} onChange={(e) => setSectionForm({ ...sectionForm, bankAccountNumber: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2 font-mono" /></label>
            </>
          )}
          {editSection === 'share' && (
            <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Share Count *</span><input type="number" min={1} required value={sectionForm.shareCount || '1'} onChange={(e) => setSectionForm({ ...sectionForm, shareCount: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2 font-mono" /></label>
          )}
          {editSection === 'loss' && (
            <>
              <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Loss Date</span><input type="date" value={sectionForm.lossDate || ''} onChange={(e) => setSectionForm({ ...sectionForm, lossDate: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2 font-mono" /></label>
              <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Reason for Loss</span><input type="text" value={sectionForm.lossReason || ''} onChange={(e) => setSectionForm({ ...sectionForm, lossReason: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" /></label>
              <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Related Remarks</span><textarea rows={2} value={sectionForm.lossRemarks || ''} onChange={(e) => setSectionForm({ ...sectionForm, lossRemarks: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" /></label>
            </>
          )}
          {editSection === 'additional' && (
            <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Additional Remarks</span><textarea rows={3} value={sectionForm.remarks || ''} onChange={(e) => setSectionForm({ ...sectionForm, remarks: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" /></label>
          )}
          <EditFormFooter onCancel={() => setEditSection(null)} saving={saving} />
        </form>
      </Modal>

      {/* SHARE ADD/EDIT MODAL */}
      <Modal open={Boolean(shareModal)} onClose={() => setShareModal(null)} title={shareModal?.mode === 'edit' ? 'Edit Share Receipt' : 'Record Share Contribution'}>
        {shareModal && (
          <form onSubmit={handleSaveShareModal} className="flex flex-col gap-3">
            <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Amount (LKR) *</span><input type="number" min={100} required value={shareModal.amountLkr} onChange={(e) => setShareModal({ ...shareModal, amountLkr: Number(e.target.value) })} className="rounded border border-light-outline-variant px-3 py-2 font-mono" /></label>
            <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Payment Method</span><select value={shareModal.paymentMethod} onChange={(e) => setShareModal({ ...shareModal, paymentMethod: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2"><option>Cash</option><option>Bank Deposit</option><option>Deduction</option></select></label>
            <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Remarks</span><input type="text" value={shareModal.remarks} onChange={(e) => setShareModal({ ...shareModal, remarks: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" /></label>
            <EditFormFooter onCancel={() => setShareModal(null)} saving={saving} updateLabel={shareModal.mode === 'edit' ? 'UPDATE' : 'SAVE'} />
          </form>
        )}
      </Modal>

      {/* SUCCESSOR ADD/EDIT MODAL */}
      <Modal open={Boolean(succModal)} onClose={() => setSuccModal(null)} title={succModal?.mode === 'edit' ? 'Edit Legal Successor' : 'Add Legal Successor'}>
        {succModal && (
          <form onSubmit={handleSaveSuccModal} className="flex flex-col gap-3">
            <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Full Name *</span><input type="text" required value={succModal.fullName} onChange={(e) => setSuccModal({ ...succModal, fullName: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" /></label>
            <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Relationship *</span><select value={succModal.relationship} onChange={(e) => setSuccModal({ ...succModal, relationship: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2"><option>Spouse</option><option>Child</option><option>Parent</option><option>Sibling</option></select></label>
            <label className="flex flex-col gap-1"><span className="font-label text-label-sm">NIC</span><input type="text" value={succModal.nic} onChange={(e) => setSuccModal({ ...succModal, nic: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2 font-mono" /></label>
            <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Mobile</span><input type="text" value={succModal.mobile} onChange={(e) => setSuccModal({ ...succModal, mobile: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2 font-mono" /></label>
            <EditFormFooter onCancel={() => setSuccModal(null)} saving={saving} updateLabel={succModal.mode === 'edit' ? 'UPDATE' : 'SAVE'} />
          </form>
        )}
      </Modal>

      {/* DOCUMENT METADATA EDIT MODAL */}
      <Modal open={Boolean(docEditModal)} onClose={() => setDocEditModal(null)} title="Edit Document Metadata">
        {docEditModal && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setSaving(true);
              try {
                await apiFetch(`/api/members/${member.id}/documents/${docEditModal.id}`, {
                  method: 'PATCH',
                  body: JSON.stringify({ docType: docEditModal.docType, fileName: docEditModal.fileName }),
                });
                setDocEditModal(null);
                notify('success', 'Document updated.');
                await load();
              } finally {
                setSaving(false);
              }
            }}
            className="flex flex-col gap-3"
          >
            <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Document Type</span><input type="text" required value={docEditModal.docType} onChange={(e) => setDocEditModal({ ...docEditModal, docType: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" /></label>
            <label className="flex flex-col gap-1"><span className="font-label text-label-sm">File Name</span><input type="text" required value={docEditModal.fileName} onChange={(e) => setDocEditModal({ ...docEditModal, fileName: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" /></label>
            <EditFormFooter onCancel={() => setDocEditModal(null)} saving={saving} />
          </form>
        )}
      </Modal>

      {/* RECOMMENDATION EDIT MODAL */}
      <Modal open={Boolean(recEditModal)} onClose={() => setRecEditModal(null)} title="Edit Recommendation & Recommender Details">
        {recEditModal && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setSaving(true);
              try {
                await apiFetch(`/api/recommendations/${recEditModal.id}`, {
                  method: 'PATCH',
                  body: JSON.stringify(recEditModal),
                });
                setRecEditModal(null);
                notify('success', 'Recommendation updated.');
                await load();
              } finally {
                setSaving(false);
              }
            }}
            className="flex flex-col gap-3"
          >
            <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Officer Name *</span><input type="text" required value={recEditModal.officerName} onChange={(e) => setRecEditModal({ ...recEditModal, officerName: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" /></label>
            <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Designation *</span><input type="text" required value={recEditModal.officerDesignation} onChange={(e) => setRecEditModal({ ...recEditModal, officerDesignation: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" /></label>
            <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Institution</span><input type="text" value={recEditModal.institutionName} onChange={(e) => setRecEditModal({ ...recEditModal, institutionName: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" /></label>
            <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Decision</span><select value={recEditModal.decision} onChange={(e) => setRecEditModal({ ...recEditModal, decision: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2"><option>RECOMMENDED</option><option>APPROVED</option><option>PENDING</option><option>REJECTED</option></select></label>
            <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Remarks</span><textarea rows={2} value={recEditModal.remarks} onChange={(e) => setRecEditModal({ ...recEditModal, remarks: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" /></label>
            <EditFormFooter onCancel={() => setRecEditModal(null)} saving={saving} />
          </form>
        )}
      </Modal>

      {/* STATUS HISTORY EDIT MODAL */}
      <Modal open={Boolean(histEditModal)} onClose={() => setHistEditModal(null)} title="Edit Membership History Entry">
        {histEditModal && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setSaving(true);
              try {
                await apiFetch(`/api/members/${member.id}/status-history/${histEditModal.id}`, {
                  method: 'PATCH',
                  body: JSON.stringify({ reason: histEditModal.reason }),
                });
                setHistEditModal(null);
                notify('success', 'Membership history updated.');
                await load();
              } finally {
                setSaving(false);
              }
            }}
            className="flex flex-col gap-3"
          >
            <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Status Note / Reason *</span><textarea rows={2} required value={histEditModal.reason} onChange={(e) => setHistEditModal({ ...histEditModal, reason: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" /></label>
            <EditFormFooter onCancel={() => setHistEditModal(null)} saving={saving} />
          </form>
        )}
      </Modal>

      {/* PHOTO VIEW MODAL */}
      <Modal open={photoViewOpen} onClose={() => setPhotoViewOpen(false)} title={`Member Photograph — ${member.membershipNo}`}>
        {member.photoPath ? (
          <div className="flex justify-center"><img src={member.photoPath} alt={member.fullNameEn} className="max-h-96 rounded border border-soft-gold" /></div>
        ) : (
          <p className="text-body-sm text-light-on-surface-variant">No photograph uploaded for this member yet.</p>
        )}
      </Modal>

      {/* SIGNATURE PAD EDIT MODAL */}
      <Modal open={sigEditOpen} onClose={() => setSigEditOpen(false)} title="Update Digital Signature">
        <div className="flex flex-col gap-3">
          <canvas
            ref={sigCanvasRef}
            width={440}
            height={140}
            onPointerDown={(e) => {
              const c = sigCanvasRef.current;
              const ctx = c?.getContext('2d');
              if (!c || !ctx) return;
              const r = c.getBoundingClientRect();
              ctx.strokeStyle = '#252525';
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.moveTo(e.clientX - r.left, e.clientY - r.top);
              setIsDrawing(true);
            }}
            onPointerMove={(e) => {
              if (!isDrawing) return;
              const c = sigCanvasRef.current;
              const ctx = c?.getContext('2d');
              if (!c || !ctx) return;
              const r = c.getBoundingClientRect();
              ctx.lineTo(e.clientX - r.left, e.clientY - r.top);
              ctx.stroke();
            }}
            onPointerUp={() => setIsDrawing(false)}
            onPointerLeave={() => setIsDrawing(false)}
            className="w-full h-36 rounded border border-dashed border-light-outline bg-white touch-none cursor-crosshair"
          />
          <div className="flex justify-between items-center pt-2">
            <button type="button" onClick={() => sigCanvasRef.current?.getContext('2d')?.clearRect(0, 0, 440, 140)} className="text-label-sm font-label text-light-primary hover:underline">
              Clear Pad
            </button>
            <div className="flex gap-2">
              <button type="button" onClick={() => setSigEditOpen(false)} className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md">CANCEL</button>
              <button type="button" disabled={saving} onClick={handleSaveSignaturePad} className="btn-green px-5 py-2 rounded font-label text-label-md">UPDATE</button>
            </div>
          </div>
        </div>
      </Modal>

      {/* ADMINISTRATIVE STATUS MODAL */}
      <Modal open={statusModalOpen} onClose={() => setStatusModalOpen(false)} title="Administrative Status Control">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await apiFetch(`/api/members/${member.id}/status`, {
                method: 'PATCH',
                body: JSON.stringify({ status: targetStatus, reason: statusReason }),
              });
              setStatusModalOpen(false);
              setStatusReason('');
              notify('success', `Membership status updated to ${targetStatus}.`);
              await load();
            } catch (err: unknown) {
              notify('error', err instanceof Error ? err.message : 'Status update failed');
            }
          }}
          className="flex flex-col gap-3"
        >
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">New Status</span>
            <select value={targetStatus} onChange={(e) => setTargetStatus(e.target.value as 'ACTIVE' | 'INACTIVE' | 'SUSPENDED')} className="rounded border border-light-outline-variant px-3 py-2">
              <option value="ACTIVE">ACTIVE</option>
              <option value="INACTIVE">INACTIVE</option>
              <option value="SUSPENDED">SUSPENDED</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">Reason (Logged to Audit Trail) *</span>
            <textarea rows={2} required value={statusReason} onChange={(e) => setStatusReason(e.target.value)} className="rounded border border-light-outline-variant px-3 py-2" />
          </label>
          <EditFormFooter onCancel={() => setStatusModalOpen(false)} />
        </form>
      </Modal>

      {/* UNIVERSAL CONFIRM DELETE MODAL */}
      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={deleteTarget?.title || 'Confirm Delete'}
        details={deleteTarget?.details || []}
        requireReason={deleteTarget?.requireReason}
        deleting={saving}
        onConfirm={async (reason) => {
          if (!deleteTarget) return;
          setSaving(true);
          try {
            await deleteTarget.onConfirm(reason);
            setDeleteTarget(null);
          } catch (err: unknown) {
            notify('error', err instanceof Error ? err.message : 'Delete failed');
          } finally {
            setSaving(false);
          }
        }}
      />
    </div>
  );
}
