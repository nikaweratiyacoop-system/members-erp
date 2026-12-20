import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { apiFetch } from '../lib/api';
import { useAuth } from '../lib/auth';
import { GnDivisionSelect } from '../components/GnDivisionSelect';

const STEPS = [
  { num: 1, title: 'පෞද්ගලික තොරතුරු' },
  { num: 2, title: 'පදිංචි හා සාමාජිකත්ව තොරතුරු' },
  { num: 3, title: 'කොටස් හා පසු උරුමකරුවන්' },
  { num: 4, title: 'අත්සන හා හැඳුනුම්පත' },
  { num: 5, title: 'සාමාජිකත්වය අහිමිවීමේ තොරතුරු' },
  { num: 6, title: 'නිර්දේශ හා ලේඛන' },
  { num: 7, title: 'අවසන් පරීක්ෂාව' },
];

type SignatureMethod = 'draw' | 'upload_sig' | 'upload_thumb' | 'typed';

interface DocUploadState {
  file: File | null;
  preview: string | null;
  name: string;
}

const EMPTY_DOC: DocUploadState = { file: null, preview: null, name: '' };

function SinhalaDocUpload({
  label,
  accept = 'image/jpeg,image/png,application/pdf',
  value,
  onChange,
}: {
  label: string;
  accept?: string;
  value: DocUploadState;
  onChange: (next: DocUploadState) => void;
}) {
  const [err, setErr] = useState('');
  const handleFile = (f: File | undefined) => {
    setErr('');
    if (!f) return;
    if (f.size > 10 * 1024 * 1024) {
      setErr('ගොනු ප්‍රමාණය 10MB ට වඩා අඩු විය යුතුය.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      onChange({ file: f, preview: String(reader.result || ''), name: f.name });
    };
    reader.readAsDataURL(f);
  };

  return (
    <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3.5 flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-slate-800">{label}</span>
        {value.name && (
          <span className="text-[11px] font-semibold text-emerald-700">✓ උඩුගත කරන ලදී</span>
        )}
      </div>
      {value.preview && value.file?.type.startsWith('image/') && (
        <img src={value.preview} alt={label} className="max-h-36 rounded border border-slate-200 object-contain bg-white p-1" />
      )}
      {value.name && !value.file?.type.startsWith('image/') && (
        <div className="text-xs font-mono text-slate-700 bg-white px-2.5 py-1.5 rounded border border-slate-200 truncate">
          {value.name}
        </div>
      )}
      {err && <div className="text-xs text-rose-600 font-semibold">{err}</div>}
      <div className="flex flex-wrap items-center gap-2">
        <label className="cursor-pointer px-3 py-1.5 rounded bg-white border border-slate-300 hover:border-[var(--theme-primary)] text-xs font-semibold text-slate-800">
          {value.file ? 'ගොනුව මාරු කරන්න' : 'ගොනුව තෝරන්න'}
          <input type="file" accept={accept} className="hidden" onChange={(e) => handleFile(e.target.files?.[0])} />
        </label>
        {value.file && (
          <button
            type="button"
            onClick={() => onChange(EMPTY_DOC)}
            className="px-2.5 py-1.5 rounded bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700 hover:bg-rose-100"
          >
            ඉවත් කරන්න
          </button>
        )}
      </div>
    </div>
  );
}

export function AddMemberWizardPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { notify } = useAuth();

  const prefill = (location.state as {
    aiExtractionId?: string;
    fields?: Record<string, string>;
  } | null) || null;

  const [step, setStep] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);
  const [stepError, setStepError] = useState('');

  // Step 1: Personal Info
  const [fullNameSi, setFullNameSi] = useState(prefill?.fields?.fullNameSi || prefill?.fields?.fullNameEn || '');
  const [nameWithInitialsSi, setNameWithInitialsSi] = useState('');
  const [nameWithInitialsEn, setNameWithInitialsEn] = useState('');
  const [dob, setDob] = useState(prefill?.fields?.dob || '');
  const [nic, setNic] = useState(prefill?.fields?.nic || '');
  const [nicStatus, setNicStatus] = useState<{ checked: boolean; valid: boolean; duplicate: boolean; message: string }>({
    checked: false,
    valid: true,
    duplicate: false,
    message: '',
  });
  const [mobile, setMobile] = useState(prefill?.fields?.mobile || '');
  const [email, setEmail] = useState('');

  // Step 2: Address & Membership Info
  const [address, setAddress] = useState(prefill?.fields?.address || '');
  const [gnDivision, setGnDivision] = useState(prefill?.fields?.gnDivision || '');
  const [gnDivisionId, setGnDivisionId] = useState<string | null>(null);
  const [membershipNo, setMembershipNo] = useState('');

  // Step 3: Shares & Nominees
  const [shareCount, setShareCount] = useState(1);
  const [nominee1, setNominee1] = useState('');
  const [nominee2, setNominee2] = useState('');

  // Step 4: Declaration, Signature & NIC
  const [sigMethod, setSigMethod] = useState<SignatureMethod>('draw');
  const [typedSignature, setTypedSignature] = useState('');
  const [sigUpload, setSigUpload] = useState<DocUploadState>(EMPTY_DOC);
  const [thumbUpload, setThumbUpload] = useState<DocUploadState>(EMPTY_DOC);
  const [nicFront, setNicFront] = useState<DocUploadState>(EMPTY_DOC);
  const [nicBack, setNicBack] = useState<DocUploadState>(EMPTY_DOC);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [drawnSigDataUrl, setDrawnSigDataUrl] = useState<string>('');

  // Step 5: Loss Info
  const [lossDate, setLossDate] = useState('');
  const [lossReason, setLossReason] = useState('');

  // Step 6: 4 Independent Recommendations
  const [rec1Available, setRec1Available] = useState<'yes' | 'no'>('no');
  const [rec1Name, setRec1Name] = useState('');
  const [rec1Address, setRec1Address] = useState('');
  const [rec1Residence, setRec1Residence] = useState('');
  const [rec1Title, setRec1Title] = useState('මහතා');
  const [rec1Number, setRec1Number] = useState('');
  const [rec1Details, setRec1Details] = useState('');
  const [rec1ChairmanSig, setRec1ChairmanSig] = useState('');
  const [rec1SecretarySig, setRec1SecretarySig] = useState('');
  const [rec1Doc, setRec1Doc] = useState<DocUploadState>(EMPTY_DOC);

  const [rec2Available, setRec2Available] = useState<'yes' | 'no'>('no');
  const [rec2Note, setRec2Note] = useState('');
  const [rec2Doc, setRec2Doc] = useState<DocUploadState>(EMPTY_DOC);

  const [rec3Available, setRec3Available] = useState<'yes' | 'no'>('no');
  const [rec3Note, setRec3Note] = useState('');
  const [rec3Doc, setRec3Doc] = useState<DocUploadState>(EMPTY_DOC);

  const [rec4Available, setRec4Available] = useState<'yes' | 'no'>('no');
  const [rec4Note, setRec4Note] = useState('');
  const [rec4Doc, setRec4Doc] = useState<DocUploadState>(EMPTY_DOC);

  useEffect(() => {
    apiFetch<{ membershipNo: string }>('/api/members/next-number')
      .then((res) => setMembershipNo(res.membershipNo))
      .catch(() => {});
  }, []);

  const checkNic = async (val: string) => {
    const trimmed = val.trim();
    if (!trimmed) {
      setNicStatus({ checked: false, valid: true, duplicate: false, message: '' });
      return;
    }
    try {
      const res = await apiFetch<{ valid: boolean; duplicate: boolean; message?: string }>(
        `/api/members/validate-nic?nic=${encodeURIComponent(trimmed)}`
      );
      setNicStatus({
        checked: true,
        valid: res.valid,
        duplicate: res.duplicate,
        message: res.duplicate
          ? 'මෙම ජාතික හැඳුනුම්පත් අංකය දැනටමත් පද්ධතියේ ඇත.'
          : res.valid
          ? 'වලංගු ජාතික හැඳුනුම්පත් අංකයකි.'
          : res.message || 'වැරදි ජාතික හැඳුනුම්පත් අංක ආකෘතියකි.',
      });
    } catch {
      // ignore network error
    }
  };

  const validateStep = (s: number): boolean => {
    setStepError('');
    if (s === 1) {
      if (!fullNameSi.trim() || !nameWithInitialsSi.trim() || !nameWithInitialsEn.trim() || !dob || !nic.trim() || !mobile.trim()) {
        setStepError('කරුණාකර අත්‍යවශ්‍ය පෞද්ගලික තොරතුරු සියල්ල සම්පූර්ණ කරන්න.');
        return false;
      }
      if (!/^(\d{9}[VXvx]|\d{12})$/.test(nic.trim())) {
        setStepError('ජාතික හැඳුනුම්පත් අංකය නිවැරදි නොවේ (ඉලක්කම් 9 + V/X හෝ ඉලක්කම් 12).');
        return false;
      }
      if (nicStatus.duplicate) {
        setStepError('මෙම ජාතික හැඳුනුම්පත් අංකය දැනටමත් ලියාපදිංචි වී ඇත.');
        return false;
      }
      if (!/^[\d+\-\s()]{9,18}$/.test(mobile.trim())) {
        setStepError('නිවැරදි දුරකථන අංකයක් ඇතුළත් කරන්න.');
        return false;
      }
      if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        setStepError('විද්‍යුත් තැපැල් ලිපිනය නිවැරදි නොවේ.');
        return false;
      }
    }
    if (s === 2) {
      if (!address.trim() || !gnDivision.trim()) {
        setStepError('කරුණාකර ස්ථිර පදිංචි ලිපිනය සහ ග්‍රාම නිලධාරී වසම තෝරන්න.');
        return false;
      }
    }
    return true;
  };

  const goNext = () => {
    if (validateStep(step)) {
      setStep((prev) => Math.min(7, prev + 1));
    }
  };

  const goBack = () => {
    setStepError('');
    setStep((prev) => Math.max(1, prev - 1));
  };

  // Canvas drawing handlers
  const startDraw = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
    ctx.beginPath();
    ctx.moveTo(clientX - rect.left, clientY - rect.top);
    setDrawing(true);
  };

  const moveDraw = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (!drawing) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#181D1C';
    ctx.lineTo(clientX - rect.left, clientY - rect.top);
    ctx.stroke();
  };

  const endDraw = () => {
    if (!drawing) return;
    setDrawing(false);
    if (canvasRef.current) {
      setDrawnSigDataUrl(canvasRef.current.toDataURL('image/png'));
    }
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    setDrawnSigDataUrl('');
  };

  const handleSubmit = async () => {
    if (submitting || submittedRef) return;
    if (!validateStep(1) || !validateStep(2)) return;
    setSubmitting(true);
    try {
      const successors = [nominee1.trim(), nominee2.trim()]
        .filter(Boolean)
        .map((n, i, arr) => ({
          fullName: n,
          relationship: 'Nominee',
          nic: '',
          contactNumber: '',
          address: '',
          sharePercentage: Math.floor(100 / arr.length),
        }));

      const signatureDataUrl =
        sigMethod === 'draw'
          ? drawnSigDataUrl
          : sigMethod === 'upload_sig'
          ? sigUpload.preview || ''
          : sigMethod === 'upload_thumb'
          ? thumbUpload.preview || ''
          : '';

      const res = await apiFetch<{ member: { id: string; membershipNo: string } }>('/api/members', {
        method: 'POST',
        body: JSON.stringify({
          membershipNo: membershipNo || undefined,
          fullNameEn: nameWithInitialsEn.trim() || fullNameSi.trim(),
          nameWithInitialsEn: nameWithInitialsEn.trim(),
          fullNameSi: fullNameSi.trim(),
          nameWithInitialsSi: nameWithInitialsSi.trim(),
          nic: nic.trim(),
          dob,
          gender: 'Male',
          address: address.trim(),
          gnDivision: gnDivision.trim(),
          gnDivisionId: gnDivisionId || null,
          serviceCenter: 'Nikaweriya Head Office',
          mobile: mobile.trim(),
          whatsapp: mobile.trim(),
          email: email.trim() || null,
          shareCount: Math.max(1, shareCount),
          signatureDataUrl: signatureDataUrl || null,
          lossDate: lossDate || null,
          lossReason: lossReason.trim() || null,
          remarks: sigMethod === 'typed' && typedSignature ? `Typed Signature: ${typedSignature}` : null,
          successors,
        }),
      });

      const memberId = res.member.id;
      const uploadDoc = async (doc: DocUploadState, category: string) => {
        if (!doc.file) return;
        const fd = new FormData();
        fd.append('file', doc.file);
        fd.append('category', category);
        await apiFetch(`/api/members/${memberId}/documents`, { method: 'POST', body: fd });
      };

      await Promise.all([
        uploadDoc(nicFront, 'NIC_FRONT'),
        uploadDoc(nicBack, 'NIC_BACK'),
        rec1Available === 'yes' ? uploadDoc(rec1Doc, 'RECOMMENDATION_CHAIRMAN_SECRETARY') : Promise.resolve(),
        rec2Available === 'yes' ? uploadDoc(rec2Doc, 'RECOMMENDATION_GN') : Promise.resolve(),
        rec3Available === 'yes' ? uploadDoc(rec3Doc, 'RECOMMENDATION_HEAD_OF_INSTITUTION') : Promise.resolve(),
        rec4Available === 'yes' ? uploadDoc(rec4Doc, 'RECOMMENDATION_HR_MANAGER') : Promise.resolve(),
      ]);

      setSubmittedRef(res.member.membershipNo);
      notify('success', `ඉල්ලුම් පත්‍රය සාර්ථකව ඉදිරිපත් කරන ලදී (${res.member.membershipNo}).`);
    } catch (err: unknown) {
      notify('error', err instanceof Error ? err.message : 'ඉල්ලුම් පත්‍රය ඉදිරිපත් කිරීමේදී දෝෂයක් ඇති විය.');
    } finally {
      setSubmitting(false);
    }
  };

  if (submittedRef) {
    return (
      <div className="max-w-3xl mx-auto bg-white border border-emerald-200 rounded-xl p-8 flex flex-col items-center text-center gap-4 shadow-sm">
        <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center text-2xl font-bold">
          ✓
        </div>
        <h1 className="text-2xl font-bold text-slate-900">සමූපකාර සාමාජිකත්ව ඉල්ලුම් පත්‍රය සාර්ථකව ඉදිරිපත් කරන ලදී</h1>
        <p className="text-sm text-slate-600">
          ඔබගේ අයදුම්පත් යොමු අංකය: <span className="font-mono font-bold text-[var(--theme-primary)]">{submittedRef}</span>
        </p>
        <div className="flex flex-wrap gap-3 pt-2">
          <button
            type="button"
            onClick={() => navigate('/members')}
            className="btn-green px-5 py-2.5 rounded-lg text-sm font-semibold"
          >
            සාමාජික නාමාවලිය වෙත යන්න
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-5 py-2.5 rounded-lg border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            නව ඉල්ලුම් පත්‍රයක් පුරවන්න
          </button>
        </div>
      </div>
    );
  }

  const initialsAvatar = (nameWithInitialsEn || 'NM')
    .replace(/[^A-Z\s]/gi, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || 'NM';

  return (
    <div className="max-w-[1220px] mx-auto flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-slate-500">
            <Link to="/dashboard" className="hover:text-[var(--theme-primary)]">මුල් පිටුව</Link>
            <span>/</span>
            <Link to="/members" className="hover:text-[var(--theme-primary)]">සාමාජික කළමනාකරණය</Link>
            <span>/</span>
            <span className="text-slate-900 font-semibold">සාමාජිකත්ව ඉල්ලුම් පත්‍රය</span>
          </nav>
          <h1 className="text-2xl sm:text-[28px] font-bold text-[#0B1C30] mt-1">සමූපකාර සාමාජිකත්ව ඉල්ලුම් පත්‍රය</h1>
        </div>
        <span className="text-xs font-semibold px-3.5 py-1.5 rounded-full bg-[var(--theme-light)] text-[var(--theme-dark)] border border-[var(--theme-primary)]/20 tabular-nums">
          පියවර {step} / 7
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Rail: Live Application Preview + Vertical 7-Step Stepper */}
        <aside className="lg:col-span-4 flex flex-col gap-6">
          <section className="rounded-2xl bg-white border border-slate-200 shadow-sm p-5 flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-slate-500 tracking-wider">LIVE APPLICATION PREVIEW</span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--theme-light)] text-[var(--theme-dark)] text-xs font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--theme-primary)]" />
                Draft
              </span>
            </div>
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-full bg-[var(--theme-primary)] text-white flex items-center justify-center font-bold shrink-0 shadow-sm">
                {initialsAvatar}
              </div>
              <div className="flex flex-col min-w-0">
                <span className="font-bold text-[#0B1C30] truncate">{nameWithInitialsEn || 'New Cooperative Member'}</span>
                <span className="text-xs text-slate-500 truncate">{fullNameSi || 'නව සාමාජික අයදුම්කරු'}</span>
              </div>
            </div>
            <div className="pt-3 border-t border-slate-200 grid grid-cols-3 gap-2 text-xs">
              <div className="flex flex-col">
                <span className="text-[11px] text-slate-500">සාමාජික අංකය</span>
                <span className="font-mono text-[var(--theme-primary)] font-semibold truncate">{membershipNo || '—'}</span>
              </div>
              <div className="flex flex-col">
                <span className="text-[11px] text-slate-500">NIC</span>
                <span className="font-mono text-slate-800 truncate">{nic || '—'}</span>
              </div>
              <div className="flex flex-col">
                <span className="text-[11px] text-slate-500">Mobile</span>
                <span className="font-mono text-slate-800 truncate">{mobile || '—'}</span>
              </div>
            </div>
          </section>

          <div className="rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden">
            <div className="h-1.5 w-full bg-slate-100">
              <div className="h-full bg-[var(--theme-primary)] transition-all duration-200" style={{ width: `${(step / 7) * 100}%` }} />
            </div>
            <div role="tablist" aria-label="Application steps" className="p-3 flex flex-col gap-1.5">
              {STEPS.map((s) => {
                const active = s.num === step;
                return (
                  <button
                    key={s.num}
                    type="button"
                    onClick={() => {
                      if (s.num < step || validateStep(step)) setStep(s.num);
                    }}
                    className={`w-full text-left flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-[var(--theme-light)] border border-[var(--theme-primary)]/25 text-[var(--theme-dark)]'
                        : s.num < step
                        ? 'bg-slate-50 text-emerald-800 hover:bg-slate-100'
                        : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 text-[11px] font-bold ${
                        active ? 'bg-[var(--theme-primary)] text-white' : s.num < step ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {s.num}
                    </span>
                    <span className="truncate">{s.title}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </aside>

        {/* Right Column: Focused Form Canvas */}
        <section className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl p-6 flex flex-col gap-5 shadow-md">
          {stepError && (
            <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-sm font-semibold text-rose-800">
              {stepError}
            </div>
          )}
          {/* STEP 1 */}
        {step === 1 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="md:col-span-2 flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700">සාමාජික අංකය *</span>
                <span className="text-[11px] font-semibold text-[var(--theme-primary)]">Auto-generated / Editable</span>
              </div>
              <input
                type="text"
                value={membershipNo}
                onChange={(e) => setMembershipNo(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono font-bold text-[var(--theme-primary)]"
              />
            </label>
            <label className="md:col-span-2 flex flex-col gap-1">
              <span className="text-xs font-bold text-slate-700">1. සාමාජිකයාගේ සම්පූර්ණ නම *</span>
              <input type="text" value={fullNameSi} onChange={(e) => setFullNameSi(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-bold text-slate-700">2. සාමාජිකයාගේ මුලකුරු සමඟ නම *</span>
              <input type="text" value={nameWithInitialsSi} onChange={(e) => setNameWithInitialsSi(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-bold text-slate-700">3. සාමාජිකයාගේ මුලකුරු සහිත නම ඉංග්‍රීසි කැපිටල් අකුරින් *</span>
              <input
                type="text"
                value={nameWithInitialsEn}
                onChange={(e) => setNameWithInitialsEn(e.target.value.toUpperCase())}
                placeholder="E.G. A. B. C. PERERA"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase font-mono"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-bold text-slate-700">4. උපන් දිනය *</span>
              <input type="date" value={dob} onChange={(e) => setDob(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-bold text-slate-700">5. ජාතික හැඳුනුම්පත් අංකය *</span>
              <input
                type="text"
                value={nic}
                onChange={(e) => setNic(e.target.value.toUpperCase())}
                onBlur={(e) => checkNic(e.target.value)}
                placeholder="199012345678 / 901234567V"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
              {nicStatus.checked && (
                <span className={`text-xs font-semibold ${nicStatus.valid && !nicStatus.duplicate ? 'text-emerald-700' : 'text-rose-700'}`}>
                  {nicStatus.message}
                </span>
              )}
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-bold text-slate-700">6. දුරකථන අංකය *</span>
              <input type="tel" value={mobile} onChange={(e) => setMobile(e.target.value)} placeholder="0771234567" className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-bold text-slate-700">7. විද්‍යුත් තැපැල් ලිපිනය</span>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </label>
          </div>
        )}

        {/* STEP 2 */}
        {step === 2 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="md:col-span-2 flex flex-col gap-1">
              <span className="text-xs font-bold text-slate-700">1. සාමාජිකයාගේ ස්ථිර පදිංචි ලිපිනය *</span>
              <textarea rows={3} value={address} onChange={(e) => setAddress(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <div className="flex flex-col gap-1">
              <span className="text-xs font-bold text-slate-700">2. ග්‍රාම නිලධාරී වසම් අංකය හා නම *</span>
              <GnDivisionSelect
                searchable
                required
                ariaLabel="ග්‍රාම නිලධාරී වසම් අංකය හා නම"
                value={gnDivision}
                onChange={(val, id) => {
                  setGnDivision(val);
                  setGnDivisionId(id || null);
                }}
              />
            </div>
            <label className="flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700">3. සාමාජික අංකය</span>
                <span className="text-[11px] font-semibold text-[var(--theme-primary)]">Auto-generated / Editable</span>
              </div>
              <input
                type="text"
                value={membershipNo}
                onChange={(e) => setMembershipNo(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono font-bold text-[var(--theme-primary)]"
              />
            </label>
          </div>
        )}

        {/* STEP 3 */}
        {step === 3 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="md:col-span-2 flex flex-col gap-1">
              <span className="text-xs font-bold text-slate-700">1. සාමාජිකයාට අයත් කොටස් ගණන</span>
              <input
                type="number"
                min={1}
                value={shareCount}
                onChange={(e) => setShareCount(Math.max(1, parseInt(e.target.value || '1', 10) || 1))}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono max-w-xs"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-bold text-slate-700">2. සාමාජිකයා විසින් නම් කරනු ලබන පසු උරුමකරුගේ නම – 01</span>
              <input type="text" value={nominee1} onChange={(e) => setNominee1(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-bold text-slate-700">3. සාමාජිකයා විසින් නම් කරනු ලබන පසු උරුමකරුගේ නම – 02</span>
              <input type="text" value={nominee2} onChange={(e) => setNominee2(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </label>
          </div>
        )}

        {/* STEP 4 */}
        {step === 4 && (
          <div className="flex flex-col gap-5">
            <div className="p-4 rounded-lg bg-[#E8F8F0] border border-[#C9EADB] text-sm font-bold text-[var(--theme-primary)]">
              &ldquo;ඉහතින් දැක්වූ සියලුම තොරතුරු නිවැරදි බවට සහතික කරමි.&rdquo;
            </div>

            <div className="flex flex-col gap-3">
              <h2 className="text-sm font-bold text-slate-900">සාමාජිකයාගේ අත්සන හෝ මහපට ඇඟිලි සලකුණ</h2>
              <div className="flex flex-wrap gap-2">
                {[
                  ['draw', 'අත්සන අඳින්න'],
                  ['upload_sig', 'අත්සන රූපය උඩුගත කරන්න'],
                  ['upload_thumb', 'මහපට ඇඟිලි සලකුණ උඩුගත කරන්න'],
                  ['typed', 'නම ටයිප් කරන්න'],
                ].map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setSigMethod(k as SignatureMethod)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                      sigMethod === k ? 'bg-[var(--theme-primary)] text-white border-[var(--theme-primary)]' : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              {sigMethod === 'draw' && (
                <div className="flex flex-col gap-2">
                  <canvas
                    ref={canvasRef}
                    width={460}
                    height={140}
                    onMouseDown={startDraw}
                    onMouseMove={moveDraw}
                    onMouseUp={endDraw}
                    onMouseLeave={endDraw}
                    onTouchStart={startDraw}
                    onTouchMove={moveDraw}
                    onTouchEnd={endDraw}
                    className="border border-slate-300 rounded-lg bg-white touch-none max-w-full"
                  />
                  <div>
                    <button type="button" onClick={clearCanvas} className="px-3 py-1 rounded border border-slate-300 text-xs font-semibold">
                      මකන්න (Clear)
                    </button>
                  </div>
                </div>
              )}
              {sigMethod === 'upload_sig' && (
                <SinhalaDocUpload label="අත්සන රූපය (PNG/JPG/JPEG)" accept="image/png,image/jpeg" value={sigUpload} onChange={setSigUpload} />
              )}
              {sigMethod === 'upload_thumb' && (
                <SinhalaDocUpload label="මහපට ඇඟිලි සලකුණ" accept="image/png,image/jpeg" value={thumbUpload} onChange={setThumbUpload} />
              )}
              {sigMethod === 'typed' && (
                <input
                  type="text"
                  value={typedSignature}
                  onChange={(e) => setTypedSignature(e.target.value)}
                  placeholder="ඔබගේ නම මෙහි ටයිප් කරන්න"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm max-w-md"
                />
              )}
            </div>

            <div className="flex flex-col gap-3 pt-3 border-t border-slate-200">
              <h2 className="text-sm font-bold text-slate-900">ජාතික හැඳුනුම්පත</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <SinhalaDocUpload label="ජාතික හැඳුනුම්පත - ඉදිරිපස" value={nicFront} onChange={setNicFront} />
                <SinhalaDocUpload label="ජාතික හැඳුනුම්පත - පසුපස" value={nicBack} onChange={setNicBack} />
              </div>
            </div>
          </div>
        )}

        {/* STEP 5 */}
        {step === 5 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-bold text-slate-700">1. සාමාජිකත්වය නැතිවූ දිනය</span>
              <input type="date" value={lossDate} onChange={(e) => setLossDate(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-bold text-slate-700">2. සාමාජිකත්වය නැතිවූ හේතුව</span>
              <input type="text" value={lossReason} onChange={(e) => setLossReason(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </label>
          </div>
        )}

        {/* STEP 6 */}
        {step === 6 && (
          <div className="flex flex-col gap-5">
            {/* Rec 01 */}
            <div className="rounded-xl border border-slate-200 p-4 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900">01. ප්‍රාදේශීය කාරක සභාවේ සභාපතිගේ හෝ ලේකම්තුමාගේ නිර්දේශය</h3>
                <div className="flex gap-3 text-xs font-semibold">
                  <label className="inline-flex items-center gap-1"><input type="radio" checked={rec1Available === 'yes'} onChange={() => setRec1Available('yes')} /> තිබේ</label>
                  <label className="inline-flex items-center gap-1"><input type="radio" checked={rec1Available === 'no'} onChange={() => setRec1Available('no')} /> නැත</label>
                </div>
              </div>
              {rec1Available === 'yes' && (
                <div className="flex flex-col gap-3 pt-2 border-t border-slate-200">
                  <p className="text-xs italic text-slate-700 bg-slate-50 p-2.5 rounded">
                    &ldquo;ප්‍රාදේශික බල ප්‍රදේශයේ ස්ථිර පදිංචි අයකු බවත් ඔහුට / ඇයට අප ප්‍රාදේශිකයේ සාමාජිකත්වය ලබාදීම සුදුසු බවත් නිර්දේශ කරමි.&rdquo;
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <input type="text" placeholder="නිර්දේශකයාගේ නම" value={rec1Name} onChange={(e) => setRec1Name(e.target.value)} className="rounded border border-slate-300 px-3 py-1.5 text-sm" />
                    <input type="text" placeholder="ලිපිනය" value={rec1Address} onChange={(e) => setRec1Address(e.target.value)} className="rounded border border-slate-300 px-3 py-1.5 text-sm" />
                    <input type="text" placeholder="පදිංචි විස්තරය" value={rec1Residence} onChange={(e) => setRec1Residence(e.target.value)} className="rounded border border-slate-300 px-3 py-1.5 text-sm" />
                    <select value={rec1Title} onChange={(e) => setRec1Title(e.target.value)} className="rounded border border-slate-300 px-3 py-1.5 text-sm">
                      <option>මහතා</option>
                      <option>මහත්මිය</option>
                      <option>මෙනවිය</option>
                    </select>
                    <input type="text" placeholder="අංකය" value={rec1Number} onChange={(e) => setRec1Number(e.target.value)} className="rounded border border-slate-300 px-3 py-1.5 text-sm" />
                    <input type="text" placeholder="නිර්දේශ විස්තරය" value={rec1Details} onChange={(e) => setRec1Details(e.target.value)} className="rounded border border-slate-300 px-3 py-1.5 text-sm" />
                    <input type="text" placeholder="සභාපතිගේ අත්සන" value={rec1ChairmanSig} onChange={(e) => setRec1ChairmanSig(e.target.value)} className="rounded border border-slate-300 px-3 py-1.5 text-sm" />
                    <input type="text" placeholder="ලේකම්තුමාගේ අත්සන" value={rec1SecretarySig} onChange={(e) => setRec1SecretarySig(e.target.value)} className="rounded border border-slate-300 px-3 py-1.5 text-sm" />
                  </div>
                  <SinhalaDocUpload label="අත්සන් කළ නිර්දේශ ලිපිය උඩුගත කරන්න" value={rec1Doc} onChange={setRec1Doc} />
                </div>
              )}
            </div>

            {/* Rec 02, 03, 04 */}
            {[
              { title: '02. ග්‍රාම නිලධාරී මහතාගේ නිර්දේශය', avail: rec2Available, setAvail: setRec2Available, note: rec2Note, setNote: setRec2Note, doc: rec2Doc, setDoc: setRec2Doc },
              { title: '03. ආයතන ප්‍රධානියාගේ නිර්දේශය', avail: rec3Available, setAvail: setRec3Available, note: rec3Note, setNote: setRec3Note, doc: rec3Doc, setDoc: setRec3Doc },
              { title: '04. මානව සම්පත් කළමනාකරු / ලේකම් / ප්‍රාදේශීය කළමනාකරුගේ නිර්දේශය', avail: rec4Available, setAvail: setRec4Available, note: rec4Note, setNote: setRec4Note, doc: rec4Doc, setDoc: setRec4Doc },
            ].map((r) => (
              <div key={r.title} className="rounded-xl border border-slate-200 p-4 flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900">{r.title}</h3>
                  <div className="flex gap-3 text-xs font-semibold">
                    <label className="inline-flex items-center gap-1"><input type="radio" checked={r.avail === 'yes'} onChange={() => r.setAvail('yes')} /> තිබේ</label>
                    <label className="inline-flex items-center gap-1"><input type="radio" checked={r.avail === 'no'} onChange={() => r.setAvail('no')} /> නැත</label>
                  </div>
                </div>
                {r.avail === 'yes' && (
                  <div className="flex flex-col gap-3 pt-2 border-t border-slate-200">
                    <SinhalaDocUpload label="නිර්දේශ ලේඛනය උඩුගත කරන්න" value={r.doc} onChange={r.setDoc} />
                    <input type="text" placeholder="අමතර සටහන් (විකල්ප)" value={r.note} onChange={(e) => r.setNote(e.target.value)} className="rounded border border-slate-300 px-3 py-1.5 text-sm" />
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* STEP 7: Review */}
        {step === 7 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 flex flex-col gap-1">
              <div className="flex justify-between font-bold text-[var(--theme-primary)]"><span>පෞද්ගලික තොරතුරු</span><button type="button" onClick={() => setStep(1)} className="text-xs underline">වෙනස් කරන්න</button></div>
              <div>සම්පූර්ණ නම: {fullNameSi}</div>
              <div>මුලකුරු සමඟ නම: {nameWithInitialsSi} ({nameWithInitialsEn})</div>
              <div>උපන් දිනය: {dob} • NIC: {nic}</div>
              <div>දුරකථන: {mobile} • විද්‍යුත් තැපෑල: {email || '—'}</div>
            </div>
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 flex flex-col gap-1">
              <div className="flex justify-between font-bold text-[var(--theme-primary)]"><span>පදිංචි හා සාමාජිකත්ව තොරතුරු</span><button type="button" onClick={() => setStep(2)} className="text-xs underline">වෙනස් කරන්න</button></div>
              <div>ලිපිනය: {address}</div>
              <div>ග්‍රාම නිලධාරී වසම: {gnDivision}</div>
              <div>සාමාජික අංකය: {membershipNo}</div>
            </div>
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 flex flex-col gap-1">
              <div className="flex justify-between font-bold text-[var(--theme-primary)]"><span>කොටස් සහ පසු උරුමකරුවන්</span><button type="button" onClick={() => setStep(3)} className="text-xs underline">වෙනස් කරන්න</button></div>
              <div>කොටස් ගණන: {shareCount}</div>
              <div>පසු උරුමකරු 01: {nominee1 || '—'}</div>
              <div>පසු උරුමකරු 02: {nominee2 || '—'}</div>
            </div>
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 flex flex-col gap-1">
              <div className="flex justify-between font-bold text-[var(--theme-primary)]"><span>අත්සන, හැඳුනුම්පත හා නිර්දේශ</span><button type="button" onClick={() => setStep(4)} className="text-xs underline">වෙනස් කරන්න</button></div>
              <div>අත්සන් ක්‍රමය: {sigMethod}</div>
              <div>හැඳුනුම්පත: {nicFront.name || '—'} / {nicBack.name || '—'}</div>
              <div>නැතිවීමේ තොරතුරු: {lossDate || '—'} {lossReason ? `(${lossReason})` : ''}</div>
            </div>
          </div>
        )}

        {/* Navigation Footer */}
        <div className="pt-4 border-t border-slate-200 flex items-center justify-between">
          <button
            type="button"
            disabled={step === 1 || submitting}
            onClick={goBack}
            className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-semibold text-slate-700 disabled:opacity-40"
          >
            ← ආපසු (Back)
          </button>
          {step < 7 ? (
            <button type="button" onClick={goNext} className="btn-green px-5 py-2 rounded-lg text-sm font-semibold">
              ඊළඟ (Next) →
            </button>
          ) : (
            <button
              type="button"
              disabled={submitting}
              onClick={handleSubmit}
              className="btn-green px-6 py-2.5 rounded-lg text-sm font-bold"
            >
              {submitting ? 'ඉදිරිපත් කරමින්...' : 'ඉල්ලුම් පත්‍රය ඉදිරිපත් කරන්න'}
            </button>
          )}
        </div>
      </section>
      </div>
    </div>
  );
}
