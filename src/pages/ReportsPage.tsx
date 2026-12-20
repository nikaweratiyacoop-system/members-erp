import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { apiFetch } from '../lib/api';
import { useAuth } from '../lib/auth';
import { LoadingState } from '../components/ui';

interface ColumnDef {
  key: string;
  defaultLabel: string;
  width: number;
  sortable: boolean;
  sensitive?: boolean;
  type?: 'string' | 'number' | 'date';
}

interface SelectedColumn {
  key: string;
  label: string;
  width: number;
}

interface ReportFilters {
  search: string;
  membershipNo: string;
  memberName: string;
  nic: string;
  gnDivisions: string[];
  pollingDivisionIds: string[];
  statuses: string[];
  startDate: string;
  endDate: string;
  minShares: string;
  maxShares: string;
  updatedOnly: boolean;
}

interface ReportLayout {
  title: string;
  subtitle: string;
  orientation: 'portrait' | 'landscape';
  paperSize: 'A4' | 'A3' | 'LETTER';
  fontSize: number;
  tableSpacing: 'compact' | 'normal' | 'relaxed';
  showHeader: boolean;
  showFooter: boolean;
  showPageNumbers: boolean;
  showGeneratedDate: boolean;
  showTotalCount: boolean;
  showLogo?: boolean;
  logoSize?: number;
  rowsPerPage?: number;
}

interface ReportTemplate {
  id: string;
  name: string;
  description?: string;
  columns: SelectedColumn[];
  filters: Partial<ReportFilters>;
  sortBy: string;
  sortDir: 'asc' | 'desc';
  layout: Partial<ReportLayout>;
}

const DEFAULT_FILTERS: ReportFilters = {
  search: '',
  membershipNo: '',
  memberName: '',
  nic: '',
  gnDivisions: [],
  pollingDivisionIds: [],
  statuses: [],
  startDate: '',
  endDate: '',
  minShares: '',
  maxShares: '',
  updatedOnly: false,
};

const DEFAULT_LAYOUT: ReportLayout = {
  title: 'Cooperative Society',
  subtitle: 'Members List',
  orientation: 'landscape',
  paperSize: 'A4',
  fontSize: 8,
  tableSpacing: 'normal',
  showHeader: true,
  showFooter: true,
  showPageNumbers: true,
  showGeneratedDate: true,
  showTotalCount: true,
  showLogo: true,
  logoSize: 56,
  rowsPerPage: 20,
};

const DEFAULT_COLUMNS: SelectedColumn[] = [
  { key: 'membershipNo', label: 'Member No', width: 95 },
  { key: 'fullNameSi', label: 'Name', width: 180 },
  { key: 'address', label: 'ලිපිනය', width: 200 },
  { key: 'nic', label: 'NIC', width: 105 },
  { key: 'registrationDate', label: 'Joined Date', width: 95 },
  { key: 'pollingDivision', label: 'Division', width: 115 },
  { key: 'totalSharesAmount', label: 'Share Amount', width: 95 },
];

export function ReportsPage() {
  const [searchParams] = useSearchParams();
  const reportType = searchParams.get('type') || 'complete_register';
  const { notify, hasPermission } = useAuth();
  const canExport = hasPermission('reports:export');

  const [allColumns, setAllColumns] = useState<ColumnDef[]>([]);
  const [selectedColumns, setSelectedColumns] = useState<SelectedColumn[]>(DEFAULT_COLUMNS);
  const [filters, setFilters] = useState<ReportFilters>(DEFAULT_FILTERS);
  const [layout, setLayout] = useState<ReportLayout>(DEFAULT_LAYOUT);
  const [sortBy, setSortBy] = useState('membershipNo');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const [templates, setTemplates] = useState<ReportTemplate[]>([]);
  const [activeTemplateId, setActiveTemplateId] = useState<string>('tpl-complete-register');
  const [templateNameInput, setTemplateNameInput] = useState('');
  const [showSaveModal, setShowSaveModal] = useState(false);

  const [gnOptions, setGnOptions] = useState<Array<{ gnNumber: string; nameEn: string; nameSi?: string }>>([]);
  const [pollingOptions, setPollingOptions] = useState<Array<{ id: string; code: string; name: string; nameSi?: string }>>([]);

  const [showFiltersPanel, setShowFiltersPanel] = useState(false);
  const [showColumnsPanel, setShowColumnsPanel] = useState(true);
  const [showLayoutPanel, setShowLayoutPanel] = useState(false);
  const [dragIdx, setDragIdx] = useState<number | null>(null);

  const [previewData, setPreviewData] = useState<{
    rows: Array<Record<string, string | number>>;
    totalCount: number;
    totalShareCapital: number;
    page: number;
    pageSize: number;
    totalPages: number;
  }>({ rows: [], totalCount: 0, totalShareCapital: 0, page: 1, pageSize: 16, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState<string | null>(null);

  useEffect(() => {
    const subtitleMap: Record<string, string> = {
      complete_register: 'Members List',
      service_center_summary: 'Polling Division Summary Report',
      gn_division_summary: 'GN Division Summary Report',
      updated_members: 'Membership Update Report',
      active_members: 'Active Members Export Report',
    };
    setLayout((prev) => ({
      ...prev,
      subtitle: subtitleMap[reportType] || 'Members List',
    }));
    if (reportType === 'updated_members') {
      setFilters({ ...DEFAULT_FILTERS, updatedOnly: true });
    } else if (reportType === 'active_members') {
      setFilters({ ...DEFAULT_FILTERS, statuses: ['ACTIVE'] });
    } else {
      setFilters({ ...DEFAULT_FILTERS });
    }
    setPage(1);
  }, [reportType]);

  // Load metadata: columns, templates, GN divisions, Polling divisions
  useEffect(() => {
    Promise.all([
      apiFetch<{ columns: ColumnDef[] }>('/api/reports/custom/columns'),
      apiFetch<{ templates: ReportTemplate[] }>('/api/reports/templates'),
      apiFetch<{ divisions: Array<{ gnNumber: string; nameEn: string; nameSi?: string }> }>('/api/gn-divisions'),
      apiFetch<{ stations: Array<{ id: string; code: string; name: string; nameSi?: string }> }>('/api/polling-stations'),
    ])
      .then(([colRes, tplRes, gnRes, psRes]) => {
        setAllColumns(colRes.columns || []);
        setTemplates(tplRes.templates || []);
        setGnOptions(gnRes.divisions || []);
        setPollingOptions(psRes.stations || []);
      })
      .catch((e) => {
        notify('error', e instanceof Error ? e.message : 'Failed to load report builder metadata');
      });
  }, [notify]);

  const loadPreview = useCallback(async () => {
    if (selectedColumns.length === 0) {
      setPreviewData({ rows: [], totalCount: 0, totalShareCapital: 0, page: 1, pageSize, totalPages: 1 });
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<typeof previewData>('/api/reports/custom/preview', {
        method: 'POST',
        body: JSON.stringify({
          columns: selectedColumns,
          filters,
          sortBy,
          sortDir,
          page,
          pageSize,
        }),
      });
      setPreviewData(res);
    } catch (e: unknown) {
      notify('error', e instanceof Error ? e.message : 'Failed to load report preview');
    } finally {
      setLoading(false);
    }
  }, [selectedColumns, filters, sortBy, sortDir, page, pageSize, notify]);

  useEffect(() => {
    const t = setTimeout(() => {
      loadPreview();
    }, 180);
    return () => clearTimeout(t);
  }, [loadPreview]);

  const applyTemplate = (tpl: ReportTemplate) => {
    setActiveTemplateId(tpl.id);
    setSelectedColumns(tpl.columns?.length ? tpl.columns : DEFAULT_COLUMNS);
    setFilters({ ...DEFAULT_FILTERS, ...(tpl.filters || {}) });
    setSortBy(tpl.sortBy || 'membershipNo');
    setSortDir(tpl.sortDir || 'asc');
    setLayout({ ...DEFAULT_LAYOUT, ...(tpl.layout || {}) });
    setPage(1);
    notify('success', `Loaded template: ${tpl.name}`);
  };

  const handleSaveTemplate = async (asNew: boolean) => {
    const name = templateNameInput.trim();
    if (!name) {
      notify('error', 'Please enter a template name');
      return;
    }
    try {
      const payload = {
        name,
        columns: selectedColumns,
        filters,
        sortBy,
        sortDir,
        layout,
      };
      if (!asNew && activeTemplateId) {
        const res = await apiFetch<{ templates: ReportTemplate[] }>(`/api/reports/templates/${activeTemplateId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        setTemplates(res.templates);
        notify('success', 'Template updated');
      } else {
        const res = await apiFetch<{ template: ReportTemplate; templates: ReportTemplate[] }>('/api/reports/templates', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setTemplates(res.templates);
        setActiveTemplateId(res.template.id);
        notify('success', 'Template saved');
      }
      setShowSaveModal(false);
      setTemplateNameInput('');
    } catch (e: unknown) {
      notify('error', e instanceof Error ? e.message : 'Failed to save template');
    }
  };

  const handleDuplicateTemplate = async (tpl: ReportTemplate) => {
    try {
      const res = await apiFetch<{ template: ReportTemplate; templates: ReportTemplate[] }>('/api/reports/templates', {
        method: 'POST',
        body: JSON.stringify({ ...tpl, name: `${tpl.name} (Copy)` }),
      });
      setTemplates(res.templates);
      setActiveTemplateId(res.template.id);
      notify('success', 'Template duplicated');
    } catch (e: unknown) {
      notify('error', e instanceof Error ? e.message : 'Failed to duplicate template');
    }
  };

  const handlePrintAll = async () => {
    try {
      setExporting('print');
      const res = await apiFetch<{
        rows: Record<string, unknown>[];
        totalCount: number;
        totalShareCapital: number;
      }>('/api/reports/custom/preview', {
        method: 'POST',
        body: JSON.stringify({
          columns: selectedColumns,
          filters,
          sortBy,
          sortDir,
          page: 1,
          pageSize: 50000,
        }),
      });
      const rows = res.rows || [];
      if (rows.length === 0) {
        notify('error', 'No records to print');
        return;
      }
      const perPage = layout.rowsPerPage ?? 20;
      const totalPages = Math.ceil(rows.length / perPage);
      const printWin = window.open('', '_blank', 'width=1100,height=800');
      if (!printWin) {
        notify('error', 'Please allow pop-ups to print all pages');
        return;
      }
      const escapeHtml = (v: unknown) =>
        String(v ?? '—')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;');

      const pagesHtml = Array.from({ length: totalPages }, (_, pIdx) => {
        const chunk = rows.slice(pIdx * perPage, (pIdx + 1) * perPage);
        const thead = `<tr><th style="width:32px">#</th>${selectedColumns
          .map((c) => `<th>${escapeHtml(c.label)}</th>`)
          .join('')}</tr>`;
        const tbody = chunk
          .map((r, rIdx) => {
            const globalIdx = pIdx * perPage + rIdx + 1;
            const tds = selectedColumns
              .map((c) => {
                const isShare = c.key === 'totalSharesAmount' || c.key === 'shares';
                return `<td${isShare ? ' class="share-cell"' : ''}>${escapeHtml(r[c.key])}</td>`;
              })
              .join('');
            return `<tr><td>${globalIdx}</td>${tds}</tr>`;
          })
          .join('');
        return `
          <div class="a4-page">
            ${
              layout.showHeader
                ? `<div class="hdr">
                    ${layout.showLogo !== false ? `<img src="${window.location.origin}${import.meta.env.BASE_URL}assets/official-emblem.png" alt="Cooperative Emblem" class="hdr-logo" style="height:${layout.logoSize ?? 56}px;" />` : ''}
                    <h2>${escapeHtml(layout.title)}</h2>
                    <p>${escapeHtml(layout.subtitle)}</p>
                    ${layout.showGeneratedDate ? `<div class="gen-date">Generated: ${new Date().toLocaleString()}</div>` : ''}
                  </div>
                  <div class="meta">
                    ${layout.showTotalCount ? `<span class="pill">Total Members: <strong>${res.totalCount.toLocaleString()}</strong></span>` : ''}
                    <span class="pill">Total Share Capital: <strong>Rs. ${res.totalShareCapital.toLocaleString()}</strong></span>
                  </div>`
                : ''
            }
            <table><thead>${thead}</thead><tbody>${tbody}</tbody></table>
          </div>
        `;
      }).join('');

      printWin.document.write(`<!DOCTYPE html><html lang="si"><head><meta charset="UTF-8"><title>${escapeHtml(layout.title)}</title>
        <style>
          @page { size: ${layout.paperSize} ${layout.orientation}; margin: 8mm; }
          * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
          body { font-family: "Noto Sans Sinhala", sans-serif; margin: 0; color: #111; }
          .a4-page { page-break-after: always; break-after: page; }
          .a4-page:last-child { page-break-after: auto; break-after: auto; }
          .hdr { text-align: center; border-bottom: 2px solid #CC0000; padding-bottom: 5px; margin-bottom: 6px; }
          .hdr-logo { height: 38px; width: auto; object-fit: contain; display: block; margin: 0 auto 3px; }
          .hdr h2 { margin: 0; font-size: 16px; color: #CC0000; }
          .hdr p { margin: 2px 0; font-size: 12px; font-weight: 600; }
          .gen-date { font-size: 9.5px; color: #64748b; margin-top: 2px; }
          .meta { display: flex; justify-content: center; align-items: center; gap: 12px; font-size: 10px; color: #444; margin-bottom: 6px; }
          .pill { border: 1px solid #fecaca; background: #fef2f2 !important; color: #b91c1c; padding: 2px 10px; border-radius: 4px; }
          .share-cell { color: #15803d; font-weight: 600; }
          table { width: 100%; border-collapse: collapse; table-layout: auto; }
          th { background: #CC0000 !important; color: #fff !important; text-align: left; padding: 6px 7px; font-size: 10.5px; font-weight: 700; border: 1px solid #b91c1c; }
          td { padding: 6.5px 7px; font-size: 10.5px; line-height: 1.35; border: 1px solid #e2e8f0; }
          tr:nth-child(even) td { background: #f8fafc !important; }
        </style>
      </head><body>${pagesHtml}</body></html>`);
      printWin.document.close();
      printWin.focus();
      setTimeout(() => printWin.print(), 400);
    } catch (e: unknown) {
      notify('error', e instanceof Error ? e.message : 'Failed to prepare print');
    } finally {
      setExporting(null);
    }
  };

  const handleDeleteTemplate = async (id: string) => {
    if (!window.confirm('Delete this saved report template?')) return;
    try {
      const res = await apiFetch<{ templates: ReportTemplate[] }>(`/api/reports/templates/${id}`, {
        method: 'DELETE',
      });
      setTemplates(res.templates);
      if (activeTemplateId === id) setActiveTemplateId('');
      notify('success', 'Template deleted');
    } catch (e: unknown) {
      notify('error', e instanceof Error ? e.message : 'Failed to delete template');
    }
  };

  const toggleColumn = (def: ColumnDef) => {
    setSelectedColumns((prev) => {
      const exists = prev.some((c) => c.key === def.key);
      if (exists) {
        return prev.filter((c) => c.key !== def.key);
      }
      return [...prev, { key: def.key, label: def.defaultLabel, width: def.width }];
    });
    setPage(1);
  };

  const moveColumn = (from: number, to: number) => {
    if (to < 0 || to >= selectedColumns.length || from === to) return;
    setSelectedColumns((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(from, 1);
      copy.splice(to, 0, item);
      return copy;
    });
  };

  const updateColumnProp = (key: string, patch: Partial<SelectedColumn>) => {
    setSelectedColumns((prev) => prev.map((c) => (c.key === key ? { ...c, ...patch } : c)));
  };

  const handleSort = (key: string) => {
    const def = allColumns.find((c) => c.key === key);
    if (!def?.sortable) return;
    if (sortBy === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(key);
      setSortDir('asc');
    }
    setPage(1);
  };

  const handleExport = async (format: 'pdf' | 'xlsx' | 'csv') => {
    if (selectedColumns.length === 0) {
      notify('error', 'Select at least one column to export');
      return;
    }
    setExporting(format);
    try {
      const res = await fetch(`/api/reports/custom/export/${format}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          columns: selectedColumns,
          filters,
          sortBy,
          sortDir,
          layout,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Export failed' }));
        throw new Error(err.error || 'Export failed');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `custom-report-${new Date().toISOString().slice(0, 10)}.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      notify('success', `Exported ${format.toUpperCase()} report`);
    } catch (e: unknown) {
      notify('error', e instanceof Error ? e.message : `Failed to export ${format.toUpperCase()}`);
    } finally {
      setExporting(null);
    }
  };

  const activeFilterCount = useMemo(() => {
    let n = 0;
    if (filters.membershipNo) n++;
    if (filters.memberName) n++;
    if (filters.nic) n++;
    if (filters.gnDivisions.length) n++;
    if (filters.pollingDivisionIds.length) n++;
    if (filters.statuses.length) n++;
    if (filters.startDate || filters.endDate) n++;
    if (filters.minShares || filters.maxShares) n++;
    if (filters.updatedOnly) n++;
    return n;
  }, [filters]);

  return (
    <div className="flex flex-col gap-5">
      <style>{`
        @media print {
          @page {
            size: ${layout.paperSize} ${layout.orientation};
            margin: 8mm;
          }
          #panel-section-c table th,
          #panel-section-c table td {
            padding: 3px 6px !important;
            font-size: 9.5px !important;
            line-height: 1.25 !important;
          }
          #panel-section-c table tr {
            page-break-inside: avoid;
            break-inside: avoid;
          }
        }
      `}</style>
      {/* Page Header & Live Database Status */}
      <div className="flex flex-wrap items-end justify-between gap-4 no-print">
        <div className="flex flex-col gap-1">
          <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-body-sm text-light-on-surface-variant">
            <Link to="/dashboard" className="hover:text-[var(--theme-primary)]">මුල් පිටුව</Link>
            <span>/</span>
            <span>වාර්තා උත්පාදනය</span>
            <span>/</span>
            <span className="text-light-on-surface font-label">අභිරුචි වාර්තා සාදන්නා</span>
          </nav>
          <h1 className="font-headline text-headline-lg text-light-on-surface">
            අභිරුචි වාර්තා සාදන්නා · Custom Report Builder
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white border border-slate-200 text-slate-700 shadow-sm text-xs font-semibold">
            <span className="material-symbols-outlined text-[16px] text-[var(--theme-primary)]" aria-hidden="true">database</span>
            <span className="tabular-nums">{previewData.totalCount.toLocaleString()} Production Records</span>
          </div>
          <div className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--theme-light)] border border-[var(--theme-primary)]/20 text-[var(--theme-primary)] text-xs font-semibold">
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">shield_person</span>
            <span>RBAC · Masking Ready</span>
          </div>
        </div>
      </div>

      {/* 3-Section Workflow Indicator Bar */}
      <section aria-label="Report Builder Workflow" className="grid grid-cols-1 md:grid-cols-3 gap-4 no-print">
        <a href="#panel-section-a" className="text-left p-4 rounded-xl bg-white border border-[var(--theme-primary)] shadow-sm flex items-center gap-3 hover:bg-slate-50 transition-colors">
          <span className="w-8 h-8 rounded-full bg-[var(--theme-primary)] text-white text-xs font-bold flex items-center justify-center shrink-0">A</span>
          <div className="flex flex-col min-w-0">
            <span className="text-sm font-bold text-slate-900">SECTION A · Select Data</span>
            <span className="text-xs text-slate-500">Report type &amp; saved templates</span>
          </div>
        </a>

        <a href="#panel-section-b" className="text-left p-4 rounded-xl bg-white border border-slate-200 hover:border-[var(--theme-primary)]/50 shadow-sm flex items-center gap-3 transition-colors">
          <span className="w-8 h-8 rounded-full bg-[var(--theme-light)] text-[var(--theme-primary)] text-xs font-bold flex items-center justify-center shrink-0">B</span>
          <div className="flex flex-col min-w-0">
            <span className="text-sm font-bold text-slate-900">SECTION B · Customize Report</span>
            <span className="text-xs text-slate-500">Columns, order, filters &amp; layout</span>
          </div>
        </a>

        <a href="#panel-section-c" className="text-left p-4 rounded-xl bg-white border border-slate-200 hover:border-[var(--theme-primary)]/50 shadow-sm flex items-center gap-3 transition-colors">
          <span className="w-8 h-8 rounded-full bg-[var(--theme-light)] text-[var(--theme-primary)] text-xs font-bold flex items-center justify-center shrink-0">C</span>
          <div className="flex flex-col min-w-0">
            <span className="text-sm font-bold text-slate-900">SECTION C · Preview &amp; Generate</span>
            <span className="text-xs text-slate-500">Live table, PDF, Excel &amp; print</span>
          </div>
        </a>
      </section>

      {/* Main 12-Column Builder Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Panel: Sections A & B Controls (5 cols) */}
        <div className="xl:col-span-5 flex flex-col gap-5 no-print">
      {/* SECTION A – Saved Report Templates */}
      <section id="panel-section-a" className="rounded-xl bg-white border border-slate-200 p-4 shadow-sm no-print">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded bg-[var(--theme-light)] text-[var(--theme-primary)] text-xs font-bold">SECTION A</span>
            <h2 className="text-sm font-bold text-slate-800">Select Data &amp; Saved Report Templates</h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const cur = templates.find((t) => t.id === activeTemplateId);
                setTemplateNameInput(cur ? cur.name : '');
                setShowSaveModal(true);
              }}
              className="px-3 py-1.5 rounded bg-[var(--theme-primary)] text-white text-xs font-semibold hover:opacity-90"
            >
              Save Template
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {templates.map((tpl) => {
            const active = tpl.id === activeTemplateId;
            return (
              <div
                key={tpl.id}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                  active
                    ? 'bg-[var(--theme-light)] border-[var(--theme-primary)] text-[var(--theme-primary)] font-semibold'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <button type="button" onClick={() => applyTemplate(tpl)} className="text-left">
                  {tpl.name}
                </button>
                <button
                  type="button"
                  title="Duplicate template"
                  onClick={() => handleDuplicateTemplate(tpl)}
                  className="text-slate-400 hover:text-slate-700 ml-1"
                >
                  <span className="material-symbols-outlined text-[14px]">content_copy</span>
                </button>
                <button
                  type="button"
                  title="Delete template"
                  onClick={() => handleDeleteTemplate(tpl.id)}
                  className="text-slate-400 hover:text-red-600"
                >
                  <span className="material-symbols-outlined text-[14px]">close</span>
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* SECTION B – Customize Report (Search, Filters, Columns, Layout) */}
      <section id="panel-section-b" className="rounded-xl bg-white border border-slate-200 p-4 shadow-sm no-print flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded bg-[var(--theme-light)] text-[var(--theme-primary)] text-xs font-bold">SECTION B</span>
            <h2 className="text-sm font-bold text-slate-800">Customize Columns, Filters &amp; Layout</h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowColumnsPanel((v) => !v)}
              className={`px-3 py-1.5 rounded-lg border text-xs font-semibold ${
                showColumnsPanel ? 'bg-[var(--theme-light)] border-[var(--theme-primary)] text-[var(--theme-primary)]' : 'bg-white border-slate-200 text-slate-700'
              }`}
            >
              Columns ({selectedColumns.length})
            </button>
            <button
              type="button"
              onClick={() => setShowFiltersPanel((v) => !v)}
              className={`px-3 py-1.5 rounded-lg border text-xs font-semibold ${
                showFiltersPanel || activeFilterCount > 0 ? 'bg-[var(--theme-light)] border-[var(--theme-primary)] text-[var(--theme-primary)]' : 'bg-white border-slate-200 text-slate-700'
              }`}
            >
              Advanced Filters {activeFilterCount > 0 ? `(${activeFilterCount})` : ''}
            </button>
            <button
              type="button"
              onClick={() => setShowLayoutPanel((v) => !v)}
              className={`px-3 py-1.5 rounded-lg border text-xs font-semibold ${
                showLayoutPanel ? 'bg-[var(--theme-light)] border-[var(--theme-primary)] text-[var(--theme-primary)]' : 'bg-white border-slate-200 text-slate-700'
              }`}
            >
              Report Layout
            </button>
          </div>
        </div>

        {/* Unified Search Bar */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[240px]">
            <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-[18px]">search</span>
            <input
              type="text"
              value={filters.search}
              onChange={(e) => {
                setFilters((f) => ({ ...f, search: e.target.value }));
                setPage(1);
              }}
              placeholder="Search by Member No, Name (Sinhala/English), NIC, Mobile, or Address..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-[var(--theme-primary)]"
            />
          </div>
          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setFilters(DEFAULT_FILTERS);
                setPage(1);
              }}
              className="px-3 py-2 rounded-lg border border-red-200 text-red-600 text-xs font-semibold hover:bg-red-50"
            >
              Clear All Filters
            </button>
          )}
        </div>

        {/* Advanced Filters Panel */}
        {showFiltersPanel && (
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-slate-600">Member Number</span>
              <input
                type="text"
                value={filters.membershipNo}
                onChange={(e) => { setFilters((f) => ({ ...f, membershipNo: e.target.value })); setPage(1); }}
                placeholder="e.g. 01/100"
                className="px-2.5 py-1.5 rounded border border-slate-300 bg-white text-xs"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-slate-600">Member Name</span>
              <input
                type="text"
                value={filters.memberName}
                onChange={(e) => { setFilters((f) => ({ ...f, memberName: e.target.value })); setPage(1); }}
                placeholder="Partial name..."
                className="px-2.5 py-1.5 rounded border border-slate-300 bg-white text-xs"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-slate-600">NIC Number</span>
              <input
                type="text"
                value={filters.nic}
                onChange={(e) => { setFilters((f) => ({ ...f, nic: e.target.value })); setPage(1); }}
                placeholder="NIC..."
                className="px-2.5 py-1.5 rounded border border-slate-300 bg-white text-xs"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-slate-600">Membership Status (Multi)</span>
              <select
                multiple
                value={filters.statuses}
                onChange={(e) => {
                  const vals = Array.from(e.target.selectedOptions).map((o) => o.value);
                  setFilters((f) => ({ ...f, statuses: vals }));
                  setPage(1);
                }}
                className="px-2 py-1 rounded border border-slate-300 bg-white text-xs h-20"
              >
                <option value="ACTIVE">ACTIVE</option>
                <option value="INACTIVE">INACTIVE</option>
                <option value="PENDING">PENDING</option>
                <option value="SUSPENDED">SUSPENDED</option>
                <option value="REJECTED">REJECTED</option>
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-slate-600">Polling Divisions (Multi)</span>
              <select
                multiple
                value={filters.pollingDivisionIds}
                onChange={(e) => {
                  const vals = Array.from(e.target.selectedOptions).map((o) => o.value);
                  setFilters((f) => ({ ...f, pollingDivisionIds: vals }));
                  setPage(1);
                }}
                className="px-2 py-1 rounded border border-slate-300 bg-white text-xs h-24"
              >
                {pollingOptions.map((ps) => (
                  <option key={ps.id} value={ps.id}>
                    {ps.nameSi || ps.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-slate-600">GN Divisions (Multi)</span>
              <select
                multiple
                value={filters.gnDivisions}
                onChange={(e) => {
                  const vals = Array.from(e.target.selectedOptions).map((o) => o.value);
                  setFilters((f) => ({ ...f, gnDivisions: vals }));
                  setPage(1);
                }}
                className="px-2 py-1 rounded border border-slate-300 bg-white text-xs h-24"
              >
                {gnOptions.map((gn) => (
                  <option key={gn.gnNumber} value={`${gn.gnNumber} - ${gn.nameEn}`}>
                    GN {gn.gnNumber} - {gn.nameSi || gn.nameEn}
                  </option>
                ))}
              </select>
            </label>

            <div className="flex flex-col gap-2">
              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-slate-600">Registration From</span>
                <input
                  type="date"
                  value={filters.startDate}
                  onChange={(e) => { setFilters((f) => ({ ...f, startDate: e.target.value })); setPage(1); }}
                  className="px-2.5 py-1.5 rounded border border-slate-300 bg-white text-xs"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-slate-600">Registration To</span>
                <input
                  type="date"
                  value={filters.endDate}
                  onChange={(e) => { setFilters((f) => ({ ...f, endDate: e.target.value })); setPage(1); }}
                  className="px-2.5 py-1.5 rounded border border-slate-300 bg-white text-xs"
                />
              </label>
            </div>

            <div className="flex flex-col gap-2">
              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-semibold text-slate-600">Min Shares</span>
                  <input
                    type="number"
                    value={filters.minShares}
                    onChange={(e) => { setFilters((f) => ({ ...f, minShares: e.target.value })); setPage(1); }}
                    className="px-2 py-1.5 rounded border border-slate-300 bg-white text-xs"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-semibold text-slate-600">Max Shares</span>
                  <input
                    type="number"
                    value={filters.maxShares}
                    onChange={(e) => { setFilters((f) => ({ ...f, maxShares: e.target.value })); setPage(1); }}
                    className="px-2 py-1.5 rounded border border-slate-300 bg-white text-xs"
                  />
                </label>
              </div>
              <label className="inline-flex items-center gap-2 mt-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={filters.updatedOnly}
                  onChange={(e) => { setFilters((f) => ({ ...f, updatedOnly: e.target.checked })); setPage(1); }}
                />
                Updated Profiles Only
              </label>
            </div>
          </div>
        )}

        {/* Dynamic Column Manager */}
        {showColumnsPanel && (
          <div className="grid grid-cols-1 gap-4 p-4 rounded-lg bg-slate-50 border border-slate-200">
            <div>
              <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">Available Columns (Show / Hide)</h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {allColumns.map((col) => {
                  const checked = selectedColumns.some((c) => c.key === col.key);
                  return (
                    <label
                      key={col.key}
                      className={`flex items-center gap-2 px-2.5 py-1.5 rounded border text-xs cursor-pointer ${
                        checked ? 'bg-white border-[var(--theme-primary)] text-slate-900 font-medium' : 'bg-slate-100/60 border-slate-200 text-slate-600'
                      }`}
                    >
                      <input type="checkbox" checked={checked} onChange={() => toggleColumn(col)} />
                      <span className="truncate">{col.defaultLabel}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                  Selected Column Order, Width &amp; Heading (Drag to Reorder)
                </h3>
                {allColumns.some((c) => !selectedColumns.some((s) => s.key === c.key)) && (
                  <select
                    value=""
                    onChange={(e) => {
                      const def = allColumns.find((c) => c.key === e.target.value);
                      if (def) {
                        setSelectedColumns((prev) => [...prev, { key: def.key, label: def.defaultLabel, width: def.width }]);
                        setPage(1);
                      }
                    }}
                    className="px-2 py-1 rounded border border-[var(--theme-primary)] bg-white text-[var(--theme-primary)] text-xs font-semibold"
                  >
                    <option value="">+ Add Column...</option>
                    {allColumns
                      .filter((c) => !selectedColumns.some((s) => s.key === c.key))
                      .map((c) => (
                        <option key={c.key} value={c.key}>
                          + {c.defaultLabel}
                        </option>
                      ))}
                  </select>
                )}
              </div>
              <div className="flex flex-col gap-1.5 max-h-64 overflow-y-auto pr-1">
                {selectedColumns.map((col, idx) => (
                  <div
                    key={col.key}
                    draggable
                    onDragStart={() => setDragIdx(idx)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragIdx !== null) moveColumn(dragIdx, idx);
                      setDragIdx(null);
                    }}
                    className="flex items-center gap-2 p-2 rounded bg-white border border-slate-200 text-xs"
                  >
                    <span className="material-symbols-outlined text-slate-400 cursor-grab text-[16px]">drag_indicator</span>
                    <input
                      id={`col-label-${col.key}`}
                      type="text"
                      value={col.label}
                      onChange={(e) => updateColumnProp(col.key, { label: e.target.value })}
                      className="flex-1 px-2 py-1 rounded border border-slate-200 text-xs font-medium"
                      title="Rename display heading"
                    />
                    <input
                      type="number"
                      min={45}
                      max={400}
                      value={col.width}
                      onChange={(e) => updateColumnProp(col.key, { width: Number(e.target.value) || 100 })}
                      className="w-16 px-2 py-1 rounded border border-slate-200 text-xs tabular-nums"
                      title="Column width (px)"
                    />
                    <button type="button" onClick={() => moveColumn(idx, idx - 1)} disabled={idx === 0} className="text-slate-400 hover:text-slate-700 disabled:opacity-30" title="Move up">
                      ▲
                    </button>
                    <button type="button" onClick={() => moveColumn(idx, idx + 1)} disabled={idx === selectedColumns.length - 1} className="text-slate-400 hover:text-slate-700 disabled:opacity-30" title="Move down">
                      ▼
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const input = document.getElementById(`col-label-${col.key}`) as HTMLInputElement | null;
                        input?.focus();
                        input?.select();
                      }}
                      className="p-1 rounded text-slate-500 hover:text-[var(--theme-primary)] hover:bg-slate-100"
                      title="Edit column heading"
                    >
                      <span className="material-symbols-outlined text-[15px]">edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedColumns((prev) => prev.filter((c) => c.key !== col.key));
                        setPage(1);
                      }}
                      className="p-1 rounded text-red-500 hover:text-red-700 hover:bg-red-50"
                      title="Delete column from report"
                    >
                      <span className="material-symbols-outlined text-[15px]">delete</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Report Layout Customization */}
        {showLayoutPanel && (
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-600">Report Title</span>
              <input
                type="text"
                value={layout.title}
                onChange={(e) => setLayout((l) => ({ ...l, title: e.target.value }))}
                className="px-2.5 py-1.5 rounded border border-slate-300 bg-white"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-600">Subtitle</span>
              <input
                type="text"
                value={layout.subtitle}
                onChange={(e) => setLayout((l) => ({ ...l, subtitle: e.target.value }))}
                className="px-2.5 py-1.5 rounded border border-slate-300 bg-white"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-600">Orientation</span>
              <select
                value={layout.orientation}
                onChange={(e) => setLayout((l) => ({ ...l, orientation: e.target.value as 'portrait' | 'landscape' }))}
                className="px-2.5 py-1.5 rounded border border-slate-300 bg-white"
              >
                <option value="landscape">Landscape</option>
                <option value="portrait">Portrait</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-600">Paper Size</span>
              <select
                value={layout.paperSize}
                onChange={(e) => setLayout((l) => ({ ...l, paperSize: e.target.value as 'A4' | 'A3' | 'LETTER' }))}
                className="px-2.5 py-1.5 rounded border border-slate-300 bg-white"
              >
                <option value="A4">A4</option>
                <option value="A3">A3</option>
                <option value="LETTER">Letter</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-600">PDF Font Size ({layout.fontSize}pt)</span>
              <input
                type="range"
                min={6.5}
                max={11}
                step={0.5}
                value={layout.fontSize}
                onChange={(e) => setLayout((l) => ({ ...l, fontSize: Number(e.target.value) }))}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-600">Table Spacing</span>
              <select
                value={layout.tableSpacing}
                onChange={(e) => setLayout((l) => ({ ...l, tableSpacing: e.target.value as 'compact' | 'normal' | 'relaxed' }))}
                className="px-2.5 py-1.5 rounded border border-slate-300 bg-white"
              >
                <option value="compact">Compact</option>
                <option value="normal">Normal</option>
                <option value="relaxed">Relaxed</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-600">Logo Size ({layout.logoSize ?? 56}px)</span>
              <input
                type="range"
                min={32}
                max={96}
                step={2}
                value={layout.logoSize ?? 56}
                onChange={(e) => setLayout((l) => ({ ...l, logoSize: Number(e.target.value) }))}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-600">Rows per A4 Page</span>
              <input
                type="number"
                min={10}
                max={35}
                value={layout.rowsPerPage ?? 20}
                onChange={(e) => setLayout((l) => ({ ...l, rowsPerPage: Math.max(10, Math.min(35, Number(e.target.value) || 20)) }))}
                className="px-2.5 py-1.5 rounded border border-slate-300 bg-white"
              />
            </label>
            <div className="sm:col-span-2 flex flex-wrap items-center gap-4 pt-3">
              <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={layout.showLogo !== false} onChange={(e) => setLayout((l) => ({ ...l, showLogo: e.target.checked }))} /> Logo</label>
              <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={layout.showHeader} onChange={(e) => setLayout((l) => ({ ...l, showHeader: e.target.checked }))} /> Header</label>
              <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={layout.showFooter} onChange={(e) => setLayout((l) => ({ ...l, showFooter: e.target.checked }))} /> Footer</label>
              <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={layout.showPageNumbers} onChange={(e) => setLayout((l) => ({ ...l, showPageNumbers: e.target.checked }))} /> Page Numbers</label>
              <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={layout.showGeneratedDate} onChange={(e) => setLayout((l) => ({ ...l, showGeneratedDate: e.target.checked }))} /> Generated Date</label>
              <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={layout.showTotalCount} onChange={(e) => setLayout((l) => ({ ...l, showTotalCount: e.target.checked }))} /> Total Count</label>
            </div>
          </div>
        )}
      </section>
        </div>

        {/* Right Panel: SECTION C — Live Report Preview & Export (7 cols) */}
        <div id="panel-section-c" className="xl:col-span-7 flex flex-col gap-4">
          {/* Export & Print Action Toolbar */}
          <div className="rounded-xl bg-white border border-slate-200 shadow-sm p-3.5 flex flex-wrap items-center justify-between gap-3 no-print">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[20px] text-[var(--theme-primary)]" aria-hidden="true">preview</span>
              <span className="font-title text-title-md text-slate-900">Live Report Preview</span>
              <span className="px-2.5 py-0.5 rounded-full bg-[var(--theme-light)] text-[var(--theme-primary)] text-xs font-semibold">
                {layout.paperSize} · {layout.orientation === 'landscape' ? 'Landscape' : 'Portrait'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canExport && (
                <>
                  <button
                    type="button"
                    disabled={!!exporting}
                    onClick={() => handleExport('pdf')}
                    className="btn-green inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg font-label text-xs font-semibold disabled:opacity-50"
                  >
                    <span className="material-symbols-outlined text-[18px]">picture_as_pdf</span>
                    {exporting === 'pdf' ? 'Generating PDF...' : 'Export PDF'}
                  </button>
                  <button
                    type="button"
                    disabled={!!exporting}
                    onClick={() => handleExport('xlsx')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 font-label text-xs font-semibold disabled:opacity-50"
                  >
                    <span className="material-symbols-outlined text-[18px] text-[var(--theme-primary)]">table_view</span>
                    {exporting === 'xlsx' ? 'Exporting...' : 'Excel'}
                  </button>
                  <button
                    type="button"
                    disabled={!!exporting}
                    onClick={() => handleExport('csv')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 font-label text-xs font-semibold disabled:opacity-50"
                  >
                    <span className="material-symbols-outlined text-[18px] text-slate-500">csv</span>
                    CSV
                  </button>
                </>
              )}
              <button
                type="button"
                disabled={!!exporting}
                onClick={handlePrintAll}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 font-label text-xs font-semibold disabled:opacity-50"
              >
                <span className="material-symbols-outlined text-[18px] text-slate-500">print</span>
                {exporting === 'print' ? 'Preparing...' : 'Print'}
              </button>
            </div>
          </div>

      {/* SECTION C – Live Report Preview */}
      <section className="rounded-xl bg-white border border-slate-200 overflow-hidden shadow-sm">
        {layout.showHeader && (
          <div className="px-6 py-4 border-b-2 border-[#CC0000] text-center bg-white">
            <h2 className="text-lg font-bold text-[#CC0000]">{layout.title}</h2>
            <p className="text-sm font-semibold text-slate-700">{layout.subtitle}</p>
            <div className="flex flex-wrap items-center justify-center gap-3 mt-2 text-xs">
              {layout.showGeneratedDate && (
                <span className="text-slate-500">Generated: {new Date().toLocaleString()}</span>
              )}
              {layout.showTotalCount && (
                <>
                  <span className="px-2.5 py-0.5 rounded bg-red-50 border border-red-200 text-[#CC0000] font-semibold tabular-nums">
                    Total Members: {previewData.totalCount.toLocaleString()}
                  </span>
                  <span className="px-2.5 py-0.5 rounded bg-red-50 border border-red-200 text-[#CC0000] font-semibold tabular-nums">
                    Total Share Capital: Rs. {previewData.totalShareCapital.toLocaleString()}
                  </span>
                </>
              )}
            </div>
          </div>
        )}

        {loading ? (
          <LoadingState label="Loading live report preview..." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#CC0000] text-white text-xs">
                  <th className="py-2.5 px-3 font-semibold w-12">#</th>
                  {selectedColumns.map((col) => {
                    const def = allColumns.find((d) => d.key === col.key);
                    return (
                      <th
                        key={col.key}
                        onClick={() => handleSort(col.key)}
                        style={{ minWidth: `${col.width}px` }}
                        className={`py-2.5 px-3 font-semibold ${def?.sortable ? 'cursor-pointer hover:bg-[#A80000]' : ''}`}
                      >
                        <span className="inline-flex items-center gap-1">
                          {col.label}
                          {sortBy === col.key && (
                            <span>{sortDir === 'asc' ? '▲' : '▼'}</span>
                          )}
                        </span>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {previewData.rows.length === 0 ? (
                  <tr>
                    <td colSpan={selectedColumns.length + 1} className="py-10 text-center text-slate-500">
                      No matching records found. Adjust your filters or select at least one column.
                    </td>
                  </tr>
                ) : (
                  previewData.rows.map((row, idx) => (
                    <tr key={String(row.id || idx)} className="hover:bg-slate-50">
                      <td className="py-2 px-3 text-slate-500 tabular-nums">
                        {(previewData.page - 1) * previewData.pageSize + idx + 1}
                      </td>
                      {selectedColumns.map((col) => (
                        <td key={col.key} className="py-2 px-3 text-slate-800">
                          {String(row[col.key] ?? '—')}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 text-xs no-print">
          <div className="flex items-center gap-2 text-slate-600">
            <span>Rows per page:</span>
            <select
              value={pageSize}
              onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}
              className="px-2 py-1 rounded border border-slate-300 bg-white"
            >
              <option value={16}>16 (1 A4 Page)</option>
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
            <span className="ml-2">
              Page {previewData.page} of {previewData.totalPages} ({previewData.totalCount.toLocaleString()} records)
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1 rounded border border-slate-300 bg-white disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= previewData.totalPages}
              onClick={() => setPage((p) => Math.min(previewData.totalPages, p + 1))}
              className="px-3 py-1 rounded border border-slate-300 bg-white disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </section>

        </div>
      </div>

      {/* Save Template Modal */}
      {showSaveModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-5 shadow-xl flex flex-col gap-4">
            <h3 className="text-base font-bold text-slate-900">Save Report Template</h3>
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-semibold text-slate-600">Template Name</span>
              <input
                type="text"
                value={templateNameInput}
                onChange={(e) => setTemplateNameInput(e.target.value)}
                placeholder="e.g. Katugampola Active Members"
                className="px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </label>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowSaveModal(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              {activeTemplateId && (
                <button
                  type="button"
                  onClick={() => handleSaveTemplate(false)}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 text-white text-xs font-semibold"
                >
                  Update Existing
                </button>
              )}
              <button
                type="button"
                onClick={() => handleSaveTemplate(true)}
                className="px-3 py-1.5 rounded-lg bg-[var(--theme-primary)] text-white text-xs font-semibold"
              >
                Save as New
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
