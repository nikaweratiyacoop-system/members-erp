import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { apiFetch } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useTheme } from '../lib/theme';
import { GnDivisionSelect } from '../components/GnDivisionSelect';
import { Avatar, LoadingState, StatusBadge } from '../components/ui';

interface QrData {
  member: {
    id: string;
    membershipNo: string;
    fullNameEn: string;
    fullNameSi: string | null;
    fullNameTa: string | null;
    nicMasked: string;
    gnDivision: string;
    category: string;
    status: string;
    registrationDate: string;
    photoPath: string | null;
  };
  activeQr: { id: string; qrToken: string; status: string; issuedAt: string } | null;
  verifyUrl: string | null;
  qrDataUrl: string | null;
}

export function QrCardPage() {
  const { memberId } = useParams();
  const navigate = useNavigate();
  const { hasPermission, notify } = useAuth();
  const { branding } = useTheme();

  const [membersList, setMembersList] = useState<Array<{ id: string; membershipNo: string; fullNameEn: string; status: string }>>([]);
  const [selectedId, setSelectedId] = useState(memberId || '');
  const [data, setData] = useState<QrData | null>(null);
  const [loading, setLoading] = useState(true);
  const [mobilePreview, setMobilePreview] = useState(false);
  const [bulkGn, setBulkGn] = useState('ALL');
  const [bulkSc, setBulkSc] = useState('ALL');
  const [bulkDownloading, setBulkDownloading] = useState(false);

  const handleBulkPdf = async () => {
    setBulkDownloading(true);
    try {
      const resp = await fetch('/api/qr/bulk/pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          gnDivision: bulkGn !== 'ALL' ? bulkGn : undefined,
          serviceCenter: bulkSc !== 'ALL' ? bulkSc : undefined,
        }),
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err.error || 'Bulk PDF generation failed');
      }
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'nikaweriya-bulk-qr-cards.pdf';
      a.click();
      URL.revokeObjectURL(url);
      notify('success', 'Bulk QR Membership Cards PDF downloaded.');
    } catch (e: unknown) {
      notify('error', e instanceof Error ? e.message : 'Bulk QR generation failed');
    } finally {
      setBulkDownloading(false);
    }
  };

  useEffect(() => {
    apiFetch<{ items: Array<{ id: string; membershipNo: string; fullNameEn: string; status: string }> }>('/api/members?status=ACTIVE&limit=50')
      .then((res) => {
        setMembersList(res.items);
        if (!memberId && res.items[0]) {
          setSelectedId(res.items[0].id);
        }
      })
      .catch(() => {});
  }, [memberId]);

  useEffect(() => {
    if (!selectedId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    apiFetch<QrData>(`/api/qr/member/${selectedId}`)
      .then(setData)
      .catch((e) => notify('error', e.message))
      .finally(() => setLoading(false));
  }, [selectedId, notify]);

  const handleRegenerate = async () => {
    if (!selectedId) return;
    try {
      const res = await apiFetch<{ activeQr: QrData['activeQr']; verifyUrl: string; qrDataUrl: string }>(
        `/api/qr/member/${selectedId}/regenerate`,
        { method: 'POST' }
      );
      setData((prev) => (prev ? { ...prev, ...res } : prev));
      notify('success', `New QR verification token issued: ${res.activeQr?.qrToken}`);
    } catch (e: unknown) {
      notify('error', e instanceof Error ? e.message : 'Regeneration failed');
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <div className="flex flex-col gap-1">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-body-sm text-light-on-surface-variant">
            <Link to="/dashboard" className="hover:text-light-primary">Dashboard</Link>
            <span>/</span>
            <span className="text-light-on-surface font-label">QR Membership Card</span>
          </nav>
          <h1 className="font-headline text-headline-lg text-light-on-surface">QR Cooperative Membership ID Card</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Select Active Member"
            value={selectedId}
            onChange={(e) => {
              setSelectedId(e.target.value);
              navigate(`/qr-cards/${e.target.value}`);
            }}
            className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 text-body-md"
          >
            {membersList.map((m) => (
              <option key={m.id} value={m.id}>
                {m.membershipNo} — {m.fullNameEn}
              </option>
            ))}
          </select>

          {data?.activeQr && hasPermission('documents_qr:export') && (
            <>
              <a
                href={`/api/qr/member/${data.member.id}/export/png`}
                className="btn-green px-3.5 py-2 rounded-lg font-label text-label-md"
              >
                Download PNG
              </a>
              <a
                href={`/api/qr/member/${data.member.id}/export/pdf`}
                className="btn-green px-3.5 py-2 rounded-lg font-label text-label-md"
              >
                Download PDF
              </a>
            </>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="btn-green px-4 py-2 rounded-lg font-label text-label-md"
          >
            Print Card
          </button>
        </div>
      </div>

      {/* Bulk QR Card Generation Bar */}
      {hasPermission('documents_qr:export') && (
        <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 flex flex-wrap items-center justify-between gap-3 no-print">
          <div>
            <h2 className="font-label text-label-md text-light-on-surface">Bulk QR Membership ID Card Printing</h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">Generate a printable multi-card PDF filtered by GN Division or Service Center.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="min-w-[200px]">
              <GnDivisionSelect
                includeAll
                allLabel="All GN Divisions"
                ariaLabel="Bulk GN Filter"
                value={bulkGn}
                onChange={(val) => setBulkGn(val)}
              />
            </div>
            <select aria-label="Bulk Service Center Filter" value={bulkSc} onChange={(e) => setBulkSc(e.target.value)} className="rounded border border-light-outline-variant px-2.5 py-1.5 text-body-sm">
              <option value="ALL">All Service Centers</option>
              <option>Nikaweriya Head Office</option>
              <option>Kotawehera Branch</option>
              <option>Rasnayakapura Center</option>
              <option>Kobeigane Branch</option>
            </select>
            <button
              type="button"
              disabled={bulkDownloading}
              onClick={handleBulkPdf}
              className="btn-green px-4 py-1.5 rounded-lg font-label text-label-md"
            >
              {bulkDownloading ? 'Generating...' : 'Download Bulk Cards PDF'}
            </button>
          </div>
        </section>
      )}

      {loading ? (
        <LoadingState label="Generating secure QR membership card..." />
      ) : !data ? (
        <div className="p-6 bg-white rounded-lg border border-light-outline-variant">Select an active member to preview their QR card.</div>
      ) : (
        <>
          <section className={`grid gap-6 ${mobilePreview ? 'max-w-sm mx-auto grid-cols-1' : 'grid-cols-1 xl:grid-cols-2'}`}>
            {/* FRONT CARD — White, Burgundy & Gold Institutional Identity */}
            <article className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col gap-4 items-center shadow-sm">
              <div className="w-full flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Front Card Preview</span>
                <StatusBadge status={data.member.status} />
              </div>

              <div className="relative w-full max-w-[400px] min-h-[252px] rounded-[10px] bg-white border-[1.5px] border-[#BEC9C3] shadow-md overflow-hidden flex flex-col justify-between">
                <img
                  src={branding.logoUrl}
                  alt=""
                  aria-hidden="true"
                  className="pointer-events-none select-none absolute right-[-24px] bottom-[-18px] w-44 h-44 object-contain opacity-[0.07]"
                />
                {/* Official Crimson Crest Header */}
                <header className="relative z-10 bg-[#CC0000] text-white px-4 py-2.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={branding.logoUrl}
                      alt="Nikaweriya Coop official logo"
                      className="w-9 h-9 rounded-full object-contain bg-white p-0.5 shrink-0"
                    />
                    <div className="flex flex-col min-w-0">
                      <span className="text-sm font-bold leading-tight truncate">Nikaweratiya Coop</span>
                      <span className="text-[11px] leading-tight opacity-90 truncate">නිකවැරටිය සමුපකාර සමිතිය</span>
                    </div>
                  </div>
                  <span className="bg-[#990000] px-2 py-0.5 rounded text-white font-mono text-[11px] tracking-wider shrink-0">
                    MEMBER ID
                  </span>
                </header>

                {/* Portrait & Bilingual Identity */}
                <div className="relative z-10 px-4 py-3 flex items-center gap-3.5 flex-1">
                  <div className="shrink-0 flex flex-col items-center gap-1.5">
                    <div className="w-20 h-24 rounded border-[1.5px] border-[#CC0000] p-1.5 flex items-center justify-center overflow-hidden bg-slate-50">
                      <Avatar name={data.member.fullNameEn} src={data.member.photoPath} size="lg" />
                    </div>
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#C9EADB] text-[#4D6A5F] text-[10px] font-bold">
                      {data.member.status}
                    </span>
                  </div>

                  <div className="flex flex-col justify-between gap-2 min-w-0 flex-1">
                    <div className="flex flex-col gap-0.5">
                      <h2 className="text-sm font-bold text-[#181D1C] leading-snug line-clamp-2">
                        {data.member.fullNameSi || data.member.fullNameEn}
                      </h2>
                      {data.member.fullNameSi && data.member.fullNameSi.trim() !== data.member.fullNameEn.trim() && (
                        <p className="text-xs text-[#3F4944] truncate">{data.member.fullNameEn}</p>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 pt-1.5 border-t border-[#BEC9C3]">
                      <div className="flex flex-col">
                        <span className="text-[10px] font-semibold text-[#3F4944]">Member No</span>
                        <span className="font-mono text-xs font-bold text-[#CC0000] tabular-nums">{data.member.membershipNo}</span>
                      </div>
                      <div className="flex flex-col">
                        <span className="text-[10px] font-semibold text-[#3F4944]">Member Since</span>
                        <span className="font-mono text-xs text-[#181D1C] tabular-nums">{data.member.registrationDate}</span>
                      </div>
                      <div className="col-span-2 flex flex-col">
                        <span className="text-[10px] font-semibold text-[#3F4944]">GN Division</span>
                        <span className="text-xs text-[#181D1C] truncate">{data.member.gnDivision}</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Crimson Security Stripe */}
                <div className="relative z-10 h-1.5 w-full bg-[#CC0000]" aria-hidden="true" />
              </div>
            </article>

            {/* BACK CARD — Verification, Contact & Authorized Signature */}
            <article className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col gap-4 items-center shadow-sm">
              <div className="w-full flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Back Card Preview</span>
                <span className="font-mono text-xs text-slate-500">
                  Token: {data.activeQr?.qrToken || 'NOT ISSUED'}
                </span>
              </div>

              <div className="relative w-full max-w-[400px] min-h-[252px] rounded-[10px] bg-white border-[1.5px] border-[#BEC9C3] shadow-md overflow-hidden flex flex-col justify-between">
                <img
                  src={branding.logoUrl}
                  alt=""
                  aria-hidden="true"
                  className="pointer-events-none select-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-40 h-40 object-contain opacity-[0.06]"
                />
                <div className="relative z-10 p-4 flex items-center gap-4 flex-1">
                  {/* Scannable Verification QR Matrix */}
                  <div className="shrink-0 flex flex-col items-center gap-1.5">
                    <div className="p-2 rounded bg-[#F0F4F2] border border-[#BEC9C3]">
                      {data.qrDataUrl ? (
                        <img src={data.qrDataUrl} alt="Unique Member Verification QR Code" className="w-24 h-24" />
                      ) : (
                        <div className="w-24 h-24 flex items-center justify-center text-[10px] text-slate-400">Inactive</div>
                      )}
                    </div>
                    <span className="font-mono text-xs font-bold text-[#CC0000] tabular-nums">
                      {data.activeQr?.qrToken || data.member.membershipNo}
                    </span>
                  </div>

                  {/* Verification & Signatory Details */}
                  <div className="flex flex-col justify-between h-full py-0.5 gap-1.5 min-w-0 flex-1">
                    <div className="flex flex-col gap-1 text-xs">
                      <div className="flex items-center justify-between border-b border-[#BEC9C3] pb-0.5 gap-2">
                        <span className="text-[#3F4944]">Member No</span>
                        <span className="font-mono font-semibold text-[#181D1C] tabular-nums">{data.member.membershipNo}</span>
                      </div>
                      <div className="flex items-center justify-between border-b border-[#BEC9C3] pb-0.5 gap-2">
                        <span className="text-[#3F4944]">Category</span>
                        <span className="font-semibold text-[#CC0000] truncate">{data.member.category}</span>
                      </div>
                      <div className="flex items-center justify-between border-b border-[#BEC9C3] pb-0.5 gap-2">
                        <span className="text-[#3F4944]">GN Division</span>
                        <span className="text-[#181D1C] truncate">{data.member.gnDivision}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#3F4944]">Issued</span>
                        <span className="font-mono text-[#181D1C] tabular-nums">{data.member.registrationDate}</span>
                      </div>
                    </div>

                    <div className="pt-1.5 border-t border-[#BEC9C3] flex flex-col gap-0.5">
                      <span className="font-mono text-xs font-semibold text-[#181D1C]">Authorized Signatory</span>
                      <span className="text-[11px] text-[#3F4944]">General Manager • Nikaweriya Coop</span>
                    </div>
                  </div>
                </div>

                {/* Return Footer */}
                <footer className="relative z-10 bg-[#F0F4F2] border-t border-[#BEC9C3] px-4 py-2 flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-[#3F4944] truncate">Return if found: Kurunegala Rd, Nikaweriya</span>
                  {data.activeQr && (
                    <Link
                      to={`/verify/${data.activeQr.qrToken}`}
                      className="font-mono font-semibold text-[#CC0000] hover:underline shrink-0"
                    >
                      /verify
                    </Link>
                  )}
                </footer>
              </div>
            </article>
          </section>

          {/* Security & QR Controls */}
          <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-5 flex flex-wrap items-center justify-between gap-4 no-print">
            <div className="flex flex-col gap-1">
              <h2 className="font-headline text-title-md text-light-on-surface">QR Security &amp; Replacement Controls</h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                QR payload contains only a random verification token. NIC and banking data are never encoded in QR codes.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setMobilePreview((m) => !m)}
                className="px-3.5 py-2 rounded border border-light-outline-variant bg-light-surface-container-low font-label text-label-md text-light-on-surface"
              >
                {mobilePreview ? 'Desktop Split View' : 'Preview on Mobile'}
              </button>
              {hasPermission('documents_qr:create') && (
                <button
                  type="button"
                  onClick={handleRegenerate}
                  className="px-3.5 py-2 rounded border border-warning bg-warning-container text-on-warning-container font-label text-label-md"
                >
                  Regenerate QR Token
                </button>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
