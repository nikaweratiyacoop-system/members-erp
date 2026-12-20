import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { apiFetch } from '../lib/api';
import { useAuth } from '../lib/auth';
import { GnDivisionSelect } from '../components/GnDivisionSelect';
import { LoadingState, StatusBadge } from '../components/ui';

interface ExtractedField {
  key: string;
  label: string;
  value: string;
  confidence: number;
  status: 'HIGH' | 'UNCERTAIN' | 'MISSING';
  verified: boolean;
}

interface ExtractionItem {
  id: string;
  documentName: string;
  filePath: string;
  mimeType: string;
  status: string;
  ocrEngine: string;
  languageHints: string;
  overallConfidence: number;
  rawText: string | null;
  extractedFields: ExtractedField[];
}

export function AiExtractionReviewPage() {
  const { notify } = useAuth();
  const navigate = useNavigate();

  const [items, setItems] = useState<ExtractionItem[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [fields, setFields] = useState<ExtractedField[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [compareOpen, setCompareOpen] = useState(false);
  const [existingMembers, setExistingMembers] = useState<Array<Record<string, string>>>([]);
  const [targetMemberId, setTargetMemberId] = useState('');
  const [applySelection, setApplySelection] = useState<Record<string, boolean>>({});
  const [applying, setApplying] = useState(false);

  const openCompareModal = async () => {
    setCompareOpen(true);
    try {
      const res = await apiFetch<{ items: Array<Record<string, string>> }>('/api/members?limit=50');
      setExistingMembers(res.items);
      if (res.items[0]) setTargetMemberId(res.items[0].id);
      const initialSel: Record<string, boolean> = {};
      for (const f of fields) {
        if (f.value.trim()) initialSel[f.key] = true;
      }
      setApplySelection(initialSel);
    } catch {
      // ignore
    }
  };

  const targetMember = existingMembers.find((m) => m.id === targetMemberId);

  const handleApplyToExistingMember = async () => {
    if (!current || !targetMemberId) return;
    const selectedUpdates: Record<string, string> = {};
    for (const f of fields) {
      if (applySelection[f.key] && f.value.trim()) {
        selectedUpdates[f.key] = f.value.trim();
      }
    }
    if (Object.keys(selectedUpdates).length === 0) {
      notify('error', 'Select at least one extracted field to update.');
      return;
    }
    setApplying(true);
    try {
      await apiFetch(`/api/ai-ocr/${current.id}/apply-to-member`, {
        method: 'POST',
        body: JSON.stringify({ memberId: targetMemberId, selectedUpdates }),
      });
      notify('success', 'Selected OCR fields selectively applied to member profile (changes logged).');
      setCompareOpen(false);
      navigate(`/members/${targetMemberId}`);
    } catch (err: unknown) {
      notify('error', err instanceof Error ? err.message : 'Failed to apply extracted fields');
    } finally {
      setApplying(false);
    }
  };

  const load = async (selectId?: string) => {
    setLoading(true);
    try {
      const res = await apiFetch<{ items: ExtractionItem[] }>('/api/ai-ocr');
      setItems(res.items);
      const target = res.items.find((i) => i.id === (selectId || selectedId)) || res.items[0];
      if (target) {
        setSelectedId(target.id);
        setFields(target.extractedFields);
      }
    } catch (e: unknown) {
      notify('error', e instanceof Error ? e.message : 'Failed to load AI OCR queue');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const current = items.find((i) => i.id === selectedId) || null;

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('document', file);
      fd.append('languageHints', 'eng+sin+tam');
      const res = await apiFetch<{ extraction: ExtractionItem }>('/api/ai-ocr/upload', {
        method: 'POST',
        body: fd,
      });
      notify('success', `OCR completed (${res.extraction.overallConfidence}% avg confidence). Please review fields before confirming.`);
      await load(res.extraction.id);
    } catch (err: unknown) {
      notify('error', err instanceof Error ? err.message : 'Upload/OCR failed');
    } finally {
      setUploading(false);
    }
  };

  const handleReprocess = async () => {
    if (!current) return;
    try {
      const res = await apiFetch<{ extraction: ExtractionItem }>(`/api/ai-ocr/${current.id}/reprocess`, {
        method: 'POST',
        body: JSON.stringify({ languageHints: 'eng+sin+tam' }),
      });
      setFields(res.extraction.extractedFields);
      notify('info', 'Document reprocessed.');
      await load(current.id);
    } catch (err: unknown) {
      notify('error', err instanceof Error ? err.message : 'Reprocess failed');
    }
  };

  const handleAction = async (action: 'SAVE_DRAFT' | 'CONFIRM' | 'REJECT') => {
    if (!current) return;
    try {
      await apiFetch(`/api/ai-ocr/${current.id}/review`, {
        method: 'PATCH',
        body: JSON.stringify({ fields, action }),
      });
      if (action === 'CONFIRM') {
        const prefill: Record<string, string> = {};
        for (const f of fields) {
          if (f.value.trim()) prefill[f.key] = f.value.trim();
        }
        notify('success', 'Human verification saved. Continuing to Member Registration Wizard (manual approval required).');
        navigate('/members/new', { state: { aiExtractionId: current.id, fields: prefill } });
      } else {
        notify('info', action === 'REJECT' ? 'Document rejected.' : 'Draft corrections saved.');
        await load(current.id);
      }
    } catch (err: unknown) {
      notify('error', err instanceof Error ? err.message : 'Action failed');
    }
  };

  if (loading) return <LoadingState label="Loading AI OCR extraction queue..." />;

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-body-sm text-light-on-surface-variant">
            <Link to="/dashboard" className="hover:text-light-primary">Dashboard</Link>
            <span>/</span>
            <span className="text-light-on-surface font-label">AI Document Extraction Review</span>
          </nav>
          <h1 className="font-headline text-headline-lg text-light-on-surface">AI Document OCR &amp; Extraction Review</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="cursor-pointer inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface-container font-label text-label-md">
            <span className="material-symbols-outlined text-title-md text-light-primary">upload_file</span>
            {uploading ? 'Processing OCR...' : 'Upload New Scan'}
            <input type="file" accept="image/*,application/pdf,.txt" className="hidden" onChange={handleUpload} disabled={uploading} />
          </label>
          <button
            type="button"
            disabled={!current}
            onClick={handleReprocess}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface-container font-label text-label-md disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-title-md">refresh</span>
            Reprocess Document
          </button>
        </div>
      </div>

      {/* Human-in-the-loop Governance Notice */}
      <div className="rounded-lg bg-soft-gold-tint border border-soft-gold px-4 py-3 flex items-center gap-3">
        <span className="material-symbols-outlined text-on-soft-gold-tint text-title-lg">verified_user</span>
        <p className="font-body text-body-md text-on-soft-gold-tint">
          <strong>Human Review Required:</strong> AI extraction assists with Sinhala, Tamil, and English OCR, but never auto-approves or overwrites member records. Verify uncertain fields before confirming.
        </p>
      </div>

      {/* Queue Selector */}
      {items.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSelectedId(item.id);
                setFields(item.extractedFields);
              }}
              className={`px-3 py-1.5 rounded border text-label-md font-label whitespace-nowrap flex items-center gap-2 ${
                item.id === selectedId
                  ? 'border-light-primary bg-light-primary-container text-light-on-primary-container'
                  : 'border-light-outline-variant bg-light-surface-container-lowest'
              }`}
            >
              <span>{item.documentName}</span>
              <StatusBadge status={item.status} />
            </button>
          ))}
        </div>
      )}

      {current && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* LEFT: Document Preview */}
          <section className="lg:col-span-5 bg-light-surface-container-lowest border border-light-outline-variant rounded-lg flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-light-outline-variant bg-light-surface-container-low flex items-center justify-between gap-2">
              <span className="font-label text-label-md text-light-on-surface truncate">{current.documentName}</span>
              <div className="flex items-center gap-1 shrink-0">
                <button type="button" onClick={() => setZoom((z) => Math.max(0.6, z - 0.2))} aria-label="Zoom out" className="p-1.5 rounded hover:bg-light-surface-container">
                  <span className="material-symbols-outlined text-title-md">zoom_out</span>
                </button>
                <button type="button" onClick={() => setZoom((z) => Math.min(2, z + 0.2))} aria-label="Zoom in" className="p-1.5 rounded hover:bg-light-surface-container">
                  <span className="material-symbols-outlined text-title-md">zoom_in</span>
                </button>
                <button type="button" onClick={() => setRotation((r) => (r + 90) % 360)} aria-label="Rotate" className="p-1.5 rounded hover:bg-light-surface-container">
                  <span className="material-symbols-outlined text-title-md">rotate_right</span>
                </button>
              </div>
            </div>
            <div className="p-4 bg-light-surface-container flex-1 flex flex-col items-center justify-center overflow-auto min-h-[340px]">
              {current.mimeType.startsWith('image/') && !current.filePath.endsWith('.txt') ? (
                <img
                  src={current.filePath}
                  alt={current.documentName}
                  style={{ transform: `scale(${zoom}) rotate(${rotation}deg)` }}
                  className="max-w-full max-h-[420px] rounded border border-light-outline-variant object-contain transition-transform"
                />
              ) : (
                <div className="w-full bg-white rounded border border-light-outline-variant p-4 font-mono text-body-sm whitespace-pre-wrap text-light-on-surface">
                  {current.rawText || 'Scanned application document loaded for verification.'}
                </div>
              )}
            </div>
          </section>

          {/* RIGHT: Extracted Fields */}
          <section className="lg:col-span-7 bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-5 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-light-outline-variant pb-3">
              <div>
                <h2 className="font-headline text-title-lg text-light-on-surface">Extracted Application Fields</h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Engine: {current.ocrEngine} • Avg Confidence: {current.overallConfidence}%
                </p>
              </div>
              <StatusBadge status={current.status} />
            </div>

            {/* Categorized Full-Schema Extraction Review */}
            {(() => {
              const GROUPS: Array<{ title: string; keys: string[] }> = [
                {
                  title: '1. Personal Information',
                  keys: ['fullNameEn', 'fullNameSi', 'fullNameTa', 'nameWithInitialsEn', 'nic', 'dob', 'gender', 'civilStatus'],
                },
                {
                  title: '2. Contact & Address Information',
                  keys: ['mobile', 'telephone', 'address', 'currentAddress'],
                },
                {
                  title: '3. Membership & Administrative Divisions',
                  keys: ['membershipNo', 'electoralDivision', 'gnDivision', 'pollingStation', 'serviceCenter', 'registrationDate', 'shareCount'],
                },
                {
                  title: '4. Family & Successors',
                  keys: ['successorName', 'successorRelationship', 'successorContact'],
                },
                {
                  title: '5. Recommendations',
                  keys: ['gnRecommendation', 'chairmanRecommendation', 'secretaryRecommendation', 'workplaceRecommendation'],
                },
                {
                  title: '6. Document, Signatures & Photograph Regions (Human Review Required)',
                  keys: ['applicationNo', 'applicationDate', 'applicantSignatureRegion', 'officerSignatureRegion', 'thumbprintRegion', 'photographRegion'],
                },
              ];

              const categorizedKeys = new Set(GROUPS.flatMap((g) => g.keys));
              const extraFields = fields.filter((f) => !categorizedKeys.has(f.key));

              const renderField = (f: ExtractedField) => {
                const idx = fields.findIndex((item) => item.key === f.key);
                const isUncertain = f.status === 'UNCERTAIN';
                const isMissing = f.status === 'MISSING';
                const isBiometric = f.key.endsWith('Region');
                return (
                  <div
                    key={f.key}
                    className={`p-3 rounded-lg border flex flex-col gap-1.5 ${
                      isBiometric
                        ? 'border-amber-300 bg-amber-50/70'
                        : isMissing
                        ? 'border-light-error bg-light-error-container/40'
                        : isUncertain
                        ? 'border-warning bg-warning-container/60'
                        : 'border-light-outline-variant bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-2 font-label text-label-md">
                        <input
                          type="checkbox"
                          checked={f.verified}
                          onChange={(e) => {
                            const next = [...fields];
                            next[idx].verified = e.target.checked;
                            setFields(next);
                          }}
                          className="rounded border-light-outline text-light-primary"
                        />
                        <span>{f.label}</span>
                      </label>
                      <span
                        className={`px-2 py-0.5 rounded-full font-label text-label-sm tabular-nums ${
                          isBiometric
                            ? 'bg-amber-100 text-amber-900'
                            : isMissing
                            ? 'bg-light-error text-light-on-error'
                            : isUncertain
                            ? 'bg-warning text-on-warning'
                            : 'bg-success-container text-on-success-container'
                        }`}
                      >
                        {isBiometric
                          ? f.verified
                            ? 'Human Inspected'
                            : 'Inspect Manually'
                          : isMissing
                          ? 'Missing'
                          : isUncertain
                          ? `${f.confidence}% Uncertain`
                          : `${f.confidence}% Confidence`}
                      </span>
                    </div>

                    {f.key === 'gnDivision' ? (
                      <GnDivisionSelect
                        searchable
                        ariaLabel="GN Division"
                        value={f.value}
                        onChange={(val) => {
                          const next = [...fields];
                          next[idx].value = val;
                          next[idx].verified = Boolean(val);
                          next[idx].status = val ? 'HIGH' : 'MISSING';
                          setFields(next);
                        }}
                      />
                    ) : (
                      <input
                        type="text"
                        value={f.value}
                        onChange={(e) => {
                          const next = [...fields];
                          next[idx].value = e.target.value;
                          if (!isBiometric) next[idx].verified = Boolean(e.target.value);
                          setFields(next);
                        }}
                        className="w-full rounded border border-light-outline-variant bg-white px-3 py-1.5 text-body-md text-light-on-surface"
                      />
                    )}
                  </div>
                );
              };

              return (
                <div className="flex flex-col gap-4 max-h-[600px] overflow-y-auto pr-1">
                  {GROUPS.map((grp) => {
                    const groupFields = grp.keys
                      .map((k) => fields.find((f) => f.key === k))
                      .filter((f): f is ExtractedField => Boolean(f));
                    if (groupFields.length === 0) return null;
                    return (
                      <div key={grp.title} className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 flex flex-col gap-2.5">
                        <h3 className="font-headline text-sm font-bold text-[#CC0000]">{grp.title}</h3>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                          {groupFields.map(renderField)}
                        </div>
                      </div>
                    );
                  })}
                  {extraFields.length > 0 && (
                    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 flex flex-col gap-2.5">
                      <h3 className="font-headline text-sm font-bold text-[#CC0000]">Additional Extracted Fields</h3>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                        {extraFields.map(renderField)}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            <div className="pt-4 border-t border-light-outline-variant flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => handleAction('REJECT')}
                className="px-4 py-2 rounded bg-light-error text-light-on-error font-label text-label-md"
              >
                Reject Document
              </button>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleAction('SAVE_DRAFT')}
                  className="px-4 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-md"
                >
                  Save as Draft
                </button>
                <button
                  type="button"
                  onClick={openCompareModal}
                  className="px-4 py-2 rounded border border-soft-gold bg-soft-gold-tint text-on-soft-gold-tint font-label text-label-md"
                >
                  Compare &amp; Update Member
                </button>
                <button
                  type="button"
                  onClick={() => handleAction('CONFIRM')}
                  className="btn-green px-5 py-2 rounded font-label text-label-md"
                >
                  Confirm &amp; Register New
                </button>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* Selective Compare & Apply to Existing Member Modal */}
      {compareOpen && current && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-xl max-w-3xl w-full p-6 flex flex-col gap-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-light-outline-variant pb-3">
              <h2 className="font-headline text-title-lg text-light-on-surface">Compare Extracted Values vs Existing Member</h2>
              <button type="button" onClick={() => setCompareOpen(false)} className="text-light-on-surface-variant hover:text-light-on-surface font-label">Close</button>
            </div>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md">Select Existing Member to Compare</span>
              <select value={targetMemberId} onChange={(e) => setTargetMemberId(e.target.value)} className="rounded border border-light-outline-variant px-3 py-2 text-body-md">
                {existingMembers.map((m) => (
                  <option key={m.id} value={m.id}>{m.membershipNo} — {m.fullNameEn}</option>
                ))}
              </select>
            </label>
            <div className="overflow-x-auto border border-light-outline-variant rounded">
              <table className="w-full text-left border-collapse text-body-sm">
                <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <tr>
                    <th className="px-3 py-2">Apply</th>
                    <th className="px-3 py-2">Field</th>
                    <th className="px-3 py-2">Existing Value</th>
                    <th className="px-3 py-2">Extracted OCR Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {fields.map((f) => (
                    <tr key={f.key}>
                      <td className="px-3 py-2">
                        <input
                          type="checkbox"
                          checked={Boolean(applySelection[f.key])}
                          disabled={!f.value.trim()}
                          onChange={(e) => setApplySelection((p) => ({ ...p, [f.key]: e.target.checked }))}
                        />
                      </td>
                      <td className="px-3 py-2 font-label">{f.label}</td>
                      <td className="px-3 py-2 text-light-on-surface-variant">{targetMember ? targetMember[f.key] || '—' : '—'}</td>
                      <td className="px-3 py-2 font-semibold text-light-primary">{f.value || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setCompareOpen(false)} className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md">Cancel</button>
              <button
                type="button"
                disabled={applying}
                onClick={handleApplyToExistingMember}
                className="btn-green px-5 py-2 rounded font-label text-label-md"
              >
                {applying ? 'Applying...' : 'Confirm & Update Selected Fields'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
