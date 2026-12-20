import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { UploadCloud, FileSpreadsheet, CheckCircle2, AlertTriangle, Download } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../lib/auth';

interface ImportJobRow {
  id: string;
  fileName: string;
  fileType: string;
  totalRows: number;
  importedCount: number;
  duplicateCount: number;
  errorCount: number;
  createdByName: string;
  createdAt: string;
}

const TARGET_FIELDS = [
  { key: 'fullNameEn', label: 'Full Name (English / Sinhala) *' },
  { key: 'fullNameSi', label: 'Full Name (Sinhala)' },
  { key: 'nameWithInitialsEn', label: 'Name with Initials (EN)' },
  { key: 'nic', label: 'NIC Number (Optional for legacy)' },
  { key: 'mobile', label: 'Mobile Number (Optional)' },
  { key: 'membershipNo', label: 'Membership No (සාමාජික අංකය)' },
  { key: 'address', label: 'Address (ලිපිනය)' },
  { key: 'registrationDate', label: 'Registration Date (සාමාජික වූ දිනය)' },
  { key: 'amountLkr', label: 'Share Amount LKR (මුදල)' },
  { key: 'remarks', label: 'Remarks / Notes (සටහන්)' },
  { key: 'gnDivision', label: 'GN Division' },
  { key: 'pollingStation', label: 'Polling Division Column' },
  { key: 'shareCount', label: 'Share Count' },
  { key: 'dob', label: 'Date of Birth (YYYY-MM-DD)' },
  { key: 'gender', label: 'Gender' },
];

export function ImportExportPage() {
  const { notify } = useAuth();
  const [history, setHistory] = useState<ImportJobRow[]>([]);
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [selectedSheet, setSelectedSheet] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const [pollingStations, setPollingStations] = useState<Array<{ id: string; code: string; name: string; nameSi?: string | null }>>([]);
  const [defaultPollingDivisionId, setDefaultPollingDivisionId] = useState('');
  const [preview, setPreview] = useState<{
    fileName: string;
    fileSize: number;
    sheetCount: number;
    sheetNames: string[];
    selectedSheet: string;
    totalRows: number;
    headers: string[];
    suggestedMapping: Record<string, string>;
    rows: Array<Record<string, unknown>>;
  } | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [validation, setValidation] = useState<{
    totalRows: number;
    validCount: number;
    duplicateCount: number;
    errorCount: number;
    pendingAssignmentCount: number;
    validRows: Array<Record<string, unknown>>;
    duplicateRows: Array<{ rowNum: number; nic: string; reason: string }>;
    errorRows: Array<{ rowNum: number; reason: string; raw: Record<string, unknown> }>;
  } | null>(null);
  const [commitResult, setCommitResult] = useState<{
    importedCount: number;
    duplicateCount: number;
    errorCount: number;
    pendingAssignmentCount: number;
  } | null>(null);
  const [progressPct, setProgressPct] = useState(0);
  const [busy, setBusy] = useState(false);

  const loadHistory = useCallback(async () => {
    try {
      const res = await apiFetch<{ items: ImportJobRow[] }>('/api/import/history');
      setHistory(res.items);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadHistory();
    apiFetch<{ items: Array<{ id: string; code: string; name: string; nameSi?: string | null }> }>('/api/admin-areas/polling-stations')
      .then((res) => setPollingStations(res.items || []))
      .catch(() => {});
  }, [loadHistory]);

  const parseFile = async (f: File, sheetOverride?: string) => {
    setBusy(true);
    setUploadedFile(f);
    setValidation(null);
    setCommitResult(null);
    setProgressPct(0);
    if (!sheetOverride) setDefaultPollingDivisionId('');
    try {
      const fd = new FormData();
      fd.append('file', f);
      if (sheetOverride) fd.append('sheetName', sheetOverride);
      const res = await apiFetch<NonNullable<typeof preview>>('/api/import/preview', {
        method: 'POST',
        body: fd,
      });
      setPreview(res);
      setSelectedSheet(res.selectedSheet);
      setMapping(res.suggestedMapping || {});
      notify('info', `Parsed ${res.totalRows} row(s) across ${res.sheetCount} worksheet(s) from ${res.fileName}.`);
    } catch (err: unknown) {
      notify('error', err instanceof Error ? err.message : 'Preview failed');
    } finally {
      setBusy(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) await parseFile(f);
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const f = e.dataTransfer.files?.[0];
    if (f) await parseFile(f);
  };

  const handleValidate = async () => {
    if (!preview) return;
    if (!defaultPollingDivisionId) {
      notify('error', 'Please select a Polling Division before validating and importing.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<NonNullable<typeof validation>>('/api/import/validate', {
        method: 'POST',
        body: JSON.stringify({
          mapping,
          rows: preview.rows,
          defaultPollingDivisionId,
        }),
      });
      setValidation(res);
      notify(
        'info',
        `Validation complete: ${res.validCount} valid, ${res.duplicateCount} duplicates, ${res.errorCount} errors (${res.pendingAssignmentCount} pending admin assignment).`
      );
    } catch (err: unknown) {
      notify('error', err instanceof Error ? err.message : 'Validation failed');
    } finally {
      setBusy(false);
    }
  };

  const handleCommit = async () => {
    if (!preview || !validation || validation.validCount === 0) return;
    setBusy(true);
    setProgressPct(25);
    try {
      const ext = preview.fileName.split('.').pop()?.toUpperCase() || 'XLSX';
      setProgressPct(65);
      const res = await apiFetch<{ job: { importedCount: number; duplicateCount: number; errorCount: number } }>(
        '/api/import/commit',
        {
          method: 'POST',
          body: JSON.stringify({
            fileName: preview.fileName,
            fileType: ext,
            totalRows: validation.totalRows,
            duplicateCount: validation.duplicateCount,
            errorCount: validation.errorCount,
            validRows: validation.validRows,
          }),
        }
      );
      setProgressPct(100);
      setCommitResult({
        ...res.job,
        pendingAssignmentCount: validation.pendingAssignmentCount,
      });
      setValidation(null);
      notify('success', `Successfully imported ${res.job.importedCount} member profile(s).`);
      await loadHistory();
    } catch (err: unknown) {
      setProgressPct(0);
      notify('error', err instanceof Error ? err.message : 'Import commit failed');
    } finally {
      setBusy(false);
    }
  };

  const downloadErrorReport = () => {
    if (!validation) return;
    const lines = ['Type,RowNumber,NIC,Reason'];
    for (const d of validation.duplicateRows) {
      lines.push(`Duplicate,${d.rowNum},"${d.nic}","${d.reason.replace(/"/g, '""')}"`);
    }
    for (const e of validation.errorRows) {
      lines.push(`Error,${e.rowNum},"","${e.reason.replace(/"/g, '""')}"`);
    }
    const blob = new Blob([`\uFEFF${lines.join('\n')}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `import-errors-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-slate-500">
            <Link to="/dashboard" className="hover:text-[#CC0000]">Dashboard</Link>
            <span>/</span>
            <span className="text-slate-900 font-semibold">Polling Division Management — Bulk Import &amp; Export</span>
          </nav>
          <h1 className="font-headline text-2xl font-bold text-slate-900">
            Bulk Member Import &amp; Administrative Auto-Mapping
          </h1>
          <p className="text-sm text-slate-600">
            Supports multi-sheet Excel (.xlsx / .xls) &amp; UTF-8 CSV with Sinhala Unicode &amp; 23 Polling Division assignment.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a href="/api/members/export/csv" className="btn-green px-3.5 py-2 rounded-lg text-sm font-semibold">
            Export Members CSV
          </a>
          <a href="/api/reports/export/xlsx?type=complete_register" className="btn-green px-3.5 py-2 rounded-lg text-sm font-semibold">
            Export Register Excel
          </a>
        </div>
      </div>

      {/* Step 1: Drag & Drop Upload */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-4 shadow-sm">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          className={`rounded-xl border-2 border-dashed p-6 flex flex-col sm:flex-row items-center justify-between gap-4 transition-colors ${
            dragActive ? 'border-[#0D9488] bg-teal-50/50' : 'border-slate-300 bg-slate-50'
          }`}
        >
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-xl bg-[#FDE8F2] text-[#820263] flex items-center justify-center shrink-0">
              <UploadCloud className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Step 1: Upload Excel (.xlsx / .xls) or CSV</h2>
              <p className="text-xs text-slate-600">
                Drag and drop your division workbook here, or select a file. Sinhala Unicode headers are auto-detected.
              </p>
            </div>
          </div>
          <label className="cursor-pointer btn-green px-4 py-2.5 rounded-lg text-sm font-semibold shrink-0">
            {busy ? 'Processing...' : 'Select Import File'}
            <input type="file" accept=".csv,.xlsx,.xls,.pdf" className="hidden" disabled={busy} onChange={handleFileUpload} />
          </label>
        </div>

        {preview && (
          <div className="flex flex-col gap-4 pt-2">
            {/* File Metadata Summary */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="text-xs text-slate-500">File Name</div>
                <div className="text-sm font-bold text-slate-900 truncate">{preview.fileName}</div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="text-xs text-slate-500">File Size</div>
                <div className="text-sm font-bold text-slate-900">{(preview.fileSize / 1024).toFixed(1)} KB</div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="text-xs text-slate-500">Worksheets</div>
                <div className="text-sm font-bold text-slate-900">{preview.sheetCount} sheet(s)</div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="text-xs text-slate-500">Detected Records</div>
                <div className="text-sm font-bold text-[#CC0000]">{preview.totalRows.toLocaleString()} rows</div>
              </div>
            </div>

            {preview.sheetCount > 1 && uploadedFile && (
              <div className="flex flex-wrap items-center gap-3 bg-teal-50 border border-teal-200 rounded-lg px-4 py-2.5">
                <FileSpreadsheet className="w-4 h-4 text-[#0D9488]" />
                <span className="text-xs font-semibold text-teal-900">Select Worksheet:</span>
                <select
                  value={selectedSheet}
                  onChange={(e) => parseFile(uploadedFile, e.target.value)}
                  className="rounded border border-teal-300 bg-white px-2.5 py-1 text-xs font-semibold"
                >
                  <option value="ALL_SHEETS">All Worksheets Combined ({preview.sheetCount})</option>
                  {preview.sheetNames.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
            )}

            {/* Step 2: Column Mapping */}
            <div className="border-t border-slate-200 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900">Step 2: Column Mapping (Sinhala &amp; English)</h3>
                  <p className="text-xs text-slate-500">Verify auto-mapped columns before administrative &amp; duplicate validation.</p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleValidate}
                  className="btn-green px-4 py-2 rounded-lg text-sm font-semibold"
                >
                  Validate &amp; Match Divisions
                </button>
              </div>

              <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-bold text-emerald-900">
                    Mandatory Polling Division Selection *
                  </div>
                  <div className="text-xs text-emerald-700">
                    {defaultPollingDivisionId
                      ? (() => {
                          const chosen = pollingStations.find((p) => p.id === defaultPollingDivisionId);
                          return chosen
                            ? `Selected Polling Division: ${chosen.nameSi || chosen.name} (${chosen.code}) — will be assigned to all members in this import.`
                            : 'Select one of the 23 Polling Divisions.';
                        })()
                      : 'Select one Polling Division from the 23 Polling Divisions. Every imported member will be assigned to it.'}
                  </div>
                </div>
                <select
                  required
                  aria-label="Mandatory Polling Division Selection"
                  value={defaultPollingDivisionId}
                  onChange={(e) => {
                    setDefaultPollingDivisionId(e.target.value);
                    setValidation(null);
                  }}
                  className={`rounded-lg border px-3 py-2 text-sm font-semibold bg-white min-w-[260px] ${
                    defaultPollingDivisionId ? 'border-emerald-400 text-slate-900' : 'border-rose-400 text-slate-700'
                  }`}
                >
                  <option value="">-- Select Polling Division (Required) --</option>
                  {pollingStations.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} — {p.nameSi || p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {TARGET_FIELDS.map((tf) => (
                  <div key={tf.key} className="bg-slate-50 rounded-lg border border-slate-200 p-2.5">
                    <label className="block text-xs font-semibold text-slate-600 mb-1">{tf.label}</label>
                    <select
                      value={mapping[tf.key] || ''}
                      onChange={(e) => setMapping({ ...mapping, [tf.key]: e.target.value })}
                      className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm"
                    >
                      <option value="">-- Not Mapped --</option>
                      {preview.headers.map((h) => (
                        <option key={h} value={h}>{h}</option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Step 3-6: Validation & Batch Import */}
        {validation && (
          <div className="border-t border-slate-200 pt-4 flex flex-col gap-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5">
                <div className="text-xs font-semibold text-emerald-700">Ready to Import</div>
                <div className="text-2xl font-bold text-emerald-900">{validation.validCount}</div>
              </div>
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5">
                <div className="text-xs font-semibold text-amber-700">Duplicates Blocked</div>
                <div className="text-2xl font-bold text-amber-900">{validation.duplicateCount}</div>
              </div>
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3.5">
                <div className="text-xs font-semibold text-rose-700">Invalid Rows</div>
                <div className="text-2xl font-bold text-rose-900">{validation.errorCount}</div>
              </div>
              <div className="rounded-xl bg-sky-50 border border-sky-200 p-3.5">
                <div className="text-xs font-semibold text-sky-700">Pending Division Assignment</div>
                <div className="text-2xl font-bold text-sky-900">{validation.pendingAssignmentCount}</div>
              </div>
            </div>

            {(validation.duplicateRows.length > 0 || validation.errorRows.length > 0) && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-bold text-amber-900">
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                    <span>Validation Exceptions ({validation.duplicateRows.length + validation.errorRows.length})</span>
                  </div>
                  <button
                    type="button"
                    onClick={downloadErrorReport}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download Error Report (CSV)
                  </button>
                </div>
                <div className="max-h-36 overflow-y-auto text-xs text-amber-900 space-y-1">
                  {validation.duplicateRows.slice(0, 15).map((d) => (
                    <div key={`dup-${d.rowNum}`}>Row {d.rowNum} ({d.nic}): {d.reason}</div>
                  ))}
                  {validation.errorRows.slice(0, 15).map((e) => (
                    <div key={`err-${e.rowNum}`}>Row {e.rowNum}: {e.reason}</div>
                  ))}
                </div>
              </div>
            )}

            {progressPct > 0 && (
              <div className="flex flex-col gap-1">
                <div className="flex justify-between text-xs font-semibold text-slate-600">
                  <span>Batch Processing Progress</span>
                  <span>{progressPct}%</span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-slate-200 overflow-hidden">
                  <div className="h-full bg-[#0D9488] transition-all" style={{ width: `${progressPct}%` }} />
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-600">
                Unmatched divisions are preserved as <strong>Pending Assignment</strong> and never fabricated.
              </p>
              <button
                type="button"
                disabled={busy || validation.validCount === 0}
                onClick={handleCommit}
                className="btn-green px-5 py-2.5 rounded-lg font-bold text-sm"
              >
                IMPORT ALL MEMBERS ({validation.validCount})
              </button>
            </div>
          </div>
        )}

        {commitResult && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-emerald-900">
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              <div className="text-sm">
                <strong>Import Completed:</strong> {commitResult.importedCount} profiles created,{' '}
                {commitResult.duplicateCount} duplicates skipped, {commitResult.errorCount} invalid rows,{' '}
                {commitResult.pendingAssignmentCount} pending admin assignment.
              </div>
            </div>
            <Link to="/members" className="text-xs font-bold text-[#CC0000] hover:underline shrink-0">
              View All Members →
            </Link>
          </div>
        )}
      </section>

      {/* Import History */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-3 shadow-sm">
        <h2 className="text-base font-bold text-slate-900">Import History &amp; Audit</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <th className="py-2 pr-3">File Name</th>
                <th className="py-2 px-3">Format</th>
                <th className="py-2 px-3">Total</th>
                <th className="py-2 px-3">Imported</th>
                <th className="py-2 px-3">Duplicates</th>
                <th className="py-2 px-3">Errors</th>
                <th className="py-2 pl-3">Imported By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {history.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-slate-500">No bulk import history recorded yet.</td>
                </tr>
              ) : (
                history.map((job) => (
                  <tr key={job.id}>
                    <td className="py-2.5 pr-3 font-semibold text-slate-900">{job.fileName}</td>
                    <td className="py-2.5 px-3 font-mono text-xs">{job.fileType}</td>
                    <td className="py-2.5 px-3 tabular-nums">{job.totalRows}</td>
                    <td className="py-2.5 px-3 tabular-nums font-bold text-emerald-700">{job.importedCount}</td>
                    <td className="py-2.5 px-3 tabular-nums text-amber-700">{job.duplicateCount}</td>
                    <td className="py-2.5 px-3 tabular-nums text-rose-700">{job.errorCount}</td>
                    <td className="py-2.5 pl-3 text-slate-600">{job.createdByName}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
