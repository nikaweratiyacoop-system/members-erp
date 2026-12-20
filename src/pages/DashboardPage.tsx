import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Users,
  Banknote,
  MapPin,
  Vote,
  UserCheck,
  Clock,
  ShieldCheck,
  AlertTriangle,
  FileSpreadsheet,
  UserPlus,
  ScanLine,
  QrCode,
  BarChart3,
  Upload,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useI18n } from '../lib/i18n';
import { Avatar, LoadingState, StatusBadge } from '../components/ui';
import { GnDivisionSelect } from '../components/GnDivisionSelect';

interface DashboardData {
  metrics: {
    totalMembers: number;
    activeMembers: number;
    inactiveMembers: number;
    pendingApprovals: number;
    pendingRecommendations: number;
    pendingApplications: number;
    newMembers30d: number;
    updatedProfilesCount: number;
    notUpdatedMembers: number;
    verifiedMembers: number;
    lostMembers: number;
    totalElectoralDivisions: number;
    totalGnDivisions: number;
    totalPollingStations: number;
    pendingAiReviews: number;
    totalOfficers: number;
    activeOfficers: number;
    totalSharesLkr: number;
    totalShareUnits: number;
    smsBalanceLkr: number;
    remainingCredits: number;
  };
  topGnDivisions: Array<{ division: string; count: number }>;
  byServiceCenter: Array<{ serviceCenter: string; count: number }>;
  byStatus: Array<{ status: string; count: number }>;
  monthlyRegistrations: Array<{ month: string; count: number }>;
  electoralDivisionOverview: Array<{
    id: string;
    code: string;
    name: string;
    nameSi: string | null;
    isActive: boolean;
    memberCount: number;
    gnDivisionCount: number;
    pollingStationCount: number;
  }>;
  gnDivisionOverview: Array<{
    id: string;
    code: string;
    name: string;
    nameSi: string | null;
    isActive: boolean;
    memberCount: number;
  }>;
  recentRegistrations: Array<{
    id: string;
    membershipNo: string;
    fullNameEn: string;
    fullNameSi: string | null;
    nicMasked: string;
    gnDivision: string;
    serviceCenter: string;
    status: string;
    photoPath: string | null;
    registrationDate: string;
  }>;
  recentlyUpdatedMembers: Array<{
    id: string;
    membershipNo: string;
    fullNameEn: string;
    gnDivision: string;
    status: string;
    lastProfileUpdatedAt: string | null;
  }>;
  recentAiScans: Array<{
    id: string;
    documentName: string;
    status: string;
    overallConfidence: number;
    languageHints: string;
  }>;
  recentActivities: Array<{
    id: string;
    actorName: string;
    action: string;
    module: string;
    description: string;
    createdAt: string;
  }>;
  recentImports: Array<{
    id: string;
    fileName: string;
    fileType: string;
    totalRows: number;
    importedCount: number;
    duplicateCount: number;
    errorCount: number;
    createdByName: string;
    createdAt: string;
  }>;
}

const SERVICE_CENTERS = [
  'ALL',
  'Nikaweriya Head Office',
  'Kotawehera Branch',
  'Rasnayakapura Center',
  'Kobeigane Branch',
];

const GN_FILTER_LIST = [
  'ALL',
  '142 - Nikaweriya West',
  '143 - Nikaweriya East',
  '148 - Kotawehera',
  '151 - Rasnayakapura',
  '156 - Kobeigane North',
];

export function DashboardPage() {
  const { hasPermission } = useAuth();
  const { t } = useI18n();
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [serviceCenter, setServiceCenter] = useState('ALL');
  const [gnDivision, setGnDivision] = useState('ALL');

  useEffect(() => {
    const params = new URLSearchParams();
    if (startDate) params.set('startDate', startDate);
    if (endDate) params.set('endDate', endDate);
    if (serviceCenter !== 'ALL') params.set('serviceCenter', serviceCenter);
    if (gnDivision !== 'ALL') params.set('gnDivision', gnDivision);
    const qs = params.toString();
    apiFetch<DashboardData>(`/api/dashboard${qs ? `?${qs}` : ''}`)
      .then(setData)
      .catch((e) => setError(e.message));
  }, [startDate, endDate, serviceCenter, gnDivision]);

  if (error) {
    return (
      <div className="rounded-lg bg-light-error-container border border-light-error p-6 text-light-on-error-container">
        {error}
      </div>
    );
  }
  if (!data) return <LoadingState label="Loading Executive Dashboard metrics..." />;

  const { metrics } = data;
  const activeRate =
    metrics.totalMembers > 0 ? ((metrics.activeMembers / metrics.totalMembers) * 100).toFixed(1) : '0.0';
  const updatedPct =
    metrics.totalMembers > 0 ? Math.round((metrics.updatedProfilesCount / metrics.totalMembers) * 100) : 0;
  const maxMonth = Math.max(1, ...data.monthlyRegistrations.map((m) => m.count));
  const maxGn = Math.max(1, ...data.topGnDivisions.map((g) => g.count));

  const kpiCards = [
    {
      label: t('totalMembers'),
      value: metrics.totalMembers.toLocaleString(),
      sub: `${metrics.newMembers30d} registered last 30d`,
      icon: Users,
      borderColor: 'border-t-[#CC0000]',
      iconBg: 'bg-[#FFF1F1] text-[#CC0000]',
    },
    {
      label: t('totalMembershipAmount'),
      value: `LKR ${metrics.totalSharesLkr.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      sub: `${metrics.totalShareUnits.toLocaleString()} total share units`,
      icon: Banknote,
      borderColor: 'border-t-[#990000]',
      iconBg: 'bg-[#FFF1F1] text-[#990000]',
    },
    {
      label: t('totalGnDivisions'),
      value: metrics.totalGnDivisions.toLocaleString(),
      sub: 'Grama Niladhari divisions',
      icon: MapPin,
      borderColor: 'border-t-[#B80000]',
      iconBg: 'bg-[#FFF1F1] text-[#B80000]',
    },
    {
      label: t('totalPollingStations'),
      value: metrics.totalPollingStations.toLocaleString(),
      sub: 'Configured polling booths',
      icon: Vote,
      borderColor: 'border-t-[#FFD400]',
      iconBg: 'bg-[#FFF8D6] text-[#242424]',
    },
    {
      label: t('updatedMembers'),
      value: metrics.updatedProfilesCount.toLocaleString(),
      sub: `${updatedPct}% profile completion`,
      icon: UserCheck,
      borderColor: 'border-t-[#16A34A]',
      iconBg: 'bg-[#DCFCE7] text-[#16A34A]',
    },
    {
      label: t('notUpdatedMembers'),
      value: metrics.notUpdatedMembers.toLocaleString(),
      sub: 'Pending profile verification',
      icon: Clock,
      borderColor: 'border-t-[#FFD400]',
      iconBg: 'bg-[#FFF8D6] text-[#242424]',
    },
    {
      label: t('verifiedMembers'),
      value: metrics.verifiedMembers.toLocaleString(),
      sub: `${activeRate}% active cooperative rate`,
      icon: ShieldCheck,
      borderColor: 'border-t-[#15803D]',
      iconBg: 'bg-[#DCFCE7] text-[#15803D]',
    },
    {
      label: t('lostMembersLabel'),
      value: metrics.lostMembers.toLocaleString(),
      sub: `${metrics.inactiveMembers} inactive / suspended`,
      icon: AlertTriangle,
      borderColor: 'border-t-[#800000]',
      iconBg: 'bg-[#FFF1F1] text-[#800000]',
    },
  ];

  const gnBarColors = ['bg-[#CC0000]', 'bg-[#B80000]', 'bg-[#990000]', 'bg-[#E60000]', 'bg-[#16A34A]', 'bg-[#FFD400]'];

  return (
    <div className="flex flex-col gap-6">
      {/* Executive Header & Prominent Bulk Import CTA */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div className="flex flex-col gap-1">
          <h1 className="font-headline text-2xl sm:text-[28px] font-bold text-slate-900 leading-tight">
            {t('dashboardTitle')}
          </h1>
          <p className="text-sm text-slate-600">
            {t('societyName')} • Real-time Membership, Polling Divisions &amp; Cooperative Operations
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {hasPermission('members:create') && (
            <Link
              to="/import-export"
              className="btn-green inline-flex items-center gap-2 px-4 py-2.5 rounded-lg font-semibold text-sm"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>{t('bulkImportMembers')}</span>
            </Link>
          )}
          {hasPermission('registration:view') && (
            <Link
              to="/ai-review"
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg bg-white text-[#242424] border border-[#F2CCCC] font-semibold text-sm hover:bg-[#FFF1F1] transition-colors"
            >
              <ScanLine className="w-4 h-4 text-[#CC0000]" />
              <span>AI Scan Application</span>
            </Link>
          )}
          {hasPermission('members:create') && (
            <Link
              to="/members/new"
              className="btn-green inline-flex items-center gap-2 px-4 py-2.5 rounded-lg font-semibold text-sm"
            >
              <UserPlus className="w-4 h-4" />
              <span>Add Member</span>
            </Link>
          )}
        </div>
      </div>

      {/* Filters */}
      <section aria-label="Dashboard Filters" className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3 items-end">
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">From Date</label>
          <input
            type="date"
            aria-label="Filter From Date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">To Date</label>
          <input
            type="date"
            aria-label="Filter To Date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">GN Division</label>
          <GnDivisionSelect
            includeAll
            allLabel="All GN Divisions"
            ariaLabel="Filter GN Division"
            value={gnDivision}
            onChange={(val) => setGnDivision(val)}
          />
        </div>
        <div>
          <button
            type="button"
            onClick={() => {
              setStartDate('');
              setEndDate('');
              setServiceCenter('ALL');
              setGnDivision('ALL');
            }}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-slate-50 text-sm font-semibold text-slate-700 hover:bg-slate-100"
          >
            Reset Filters
          </button>
        </div>
      </section>

      {/* 8 Real Database KPI Statistic Cards */}
      <section aria-label="Key Cooperative Metrics" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <article
              key={card.label}
              className={`bg-white rounded-xl border border-slate-200 border-t-4 ${card.borderColor} p-4 flex flex-col gap-2 shadow-sm`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">{card.label}</span>
                <span className={`w-9 h-9 rounded-lg flex items-center justify-center ${card.iconBg}`}>
                  <Icon className="w-4 h-4" />
                </span>
              </div>
              <div className="text-3xl font-bold text-slate-900 tabular-nums">{card.value}</div>
              <div className="text-xs text-slate-500">{card.sub}</div>
            </article>
          );
        })}
      </section>

      {/* Section 1 & Section 4: Membership Statistics & Member Update Progress */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <section className="xl:col-span-2 bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-4 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-slate-900">1. Membership Statistics &amp; Monthly Registrations</h2>
              <p className="text-xs text-slate-500">
                Active: {metrics.activeMembers} • Pending: {metrics.pendingApplications} • Shares: LKR {metrics.totalSharesLkr.toLocaleString()} ({metrics.totalShareUnits} units)
              </p>
            </div>
            <Link to="/reports" className="text-xs font-semibold text-[#820263] hover:underline">View Reports →</Link>
          </div>
          <div className="h-44 flex items-end gap-2 pt-2 border-b border-slate-200 pb-2">
            {data.monthlyRegistrations.map((item) => {
              const pct = Math.max(6, Math.round((item.count / maxMonth) * 100));
              return (
                <div key={item.month} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                  <span className="text-[11px] font-semibold text-slate-600 tabular-nums">{item.count}</span>
                  <div
                    className="w-full max-w-[28px] rounded-t-md bg-gradient-to-t from-[#990000] to-[#E60000] transition-all"
                    style={{ height: `${pct}%` }}
                    title={`${item.month}: ${item.count}`}
                  />
                  <span className="text-[11px] text-slate-500">{item.month}</span>
                </div>
              );
            })}
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-4 shadow-sm">
          <div>
            <h2 className="text-lg font-bold text-slate-900">4. Member Update Progress</h2>
            <p className="text-xs text-slate-500">Profile verification &amp; update completion</p>
          </div>
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-sm font-semibold">
              <span className="text-slate-700">Overall Profile Updates</span>
              <span className="text-[#15803D] tabular-nums">{updatedPct}%</span>
            </div>
            <div className="w-full h-3.5 rounded-full bg-slate-100 overflow-hidden">
              <div className="h-full rounded-full bg-[#15803D] transition-all" style={{ width: `${updatedPct}%` }} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 pt-1">
            <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3">
              <div className="text-xs font-semibold text-emerald-700">Updated</div>
              <div className="text-xl font-bold text-emerald-900 tabular-nums">{metrics.updatedProfilesCount}</div>
            </div>
            <div className="rounded-lg bg-amber-50 border border-amber-200 p-3">
              <div className="text-xs font-semibold text-amber-700">Not Updated</div>
              <div className="text-xl font-bold text-amber-900 tabular-nums">{metrics.notUpdatedMembers}</div>
            </div>
            <div className="rounded-lg bg-sky-50 border border-sky-200 p-3">
              <div className="text-xs font-semibold text-sky-700">Active / Verified</div>
              <div className="text-xl font-bold text-sky-900 tabular-nums">{metrics.verifiedMembers}</div>
            </div>
            <div className="rounded-lg bg-rose-50 border border-rose-200 p-3">
              <div className="text-xs font-semibold text-rose-700">AI Reviews Pending</div>
              <div className="text-xl font-bold text-rose-900 tabular-nums">{metrics.pendingAiReviews}</div>
            </div>
          </div>
        </section>
      </div>

      {/* Section 2 & Section 3: Polling Division Overview & GN Division Overview */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-4 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-slate-900">2. Polling Division Overview</h2>
              <p className="text-xs text-slate-500">Live division overview across {metrics.totalPollingStations} Polling Divisions</p>
            </div>
            <Link to="/admin-areas/polling-stations" className="text-xs font-semibold text-[#CC0000] hover:underline">
              Polling Divisions →
            </Link>
          </div>
          <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
            {data.electoralDivisionOverview.slice(0, 12).map((div) => (
              <div key={div.id} className="py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-800 truncate">
                    <span className="font-mono text-xs text-[#820263] mr-1.5">{div.code}</span>
                    {div.name}
                  </div>
                  {div.nameSi && <div className="text-xs text-slate-500 truncate">{div.nameSi}</div>}
                </div>
                <div className="flex items-center gap-2 shrink-0 text-xs">
                  <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold tabular-nums">
                    {div.memberCount} Members
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-teal-50 text-teal-700 font-semibold tabular-nums">
                    {div.gnDivisionCount} GN
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-4 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-slate-900">3. GN Division Overview</h2>
              <p className="text-xs text-slate-500">Top Grama Niladhari divisions by member count</p>
            </div>
            <Link to="/admin-areas/gn-divisions" className="text-xs font-semibold text-[#0D9488] hover:underline">
              GN Management →
            </Link>
          </div>
          <div className="flex flex-col gap-3">
            {data.topGnDivisions.map((gn, idx) => {
              const pct = Math.max(5, Math.round((gn.count / maxGn) * 100));
              return (
                <div key={gn.division} className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="text-slate-700 truncate">{gn.division}</span>
                    <span className="text-slate-900 tabular-nums">{gn.count}</span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
                    <div className={`h-full rounded-full ${gnBarColors[idx % gnBarColors.length]}`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Section 5, 6, 7: Recent Registrations, Recent Updates, Recent Imports */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-3 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">5. Recent Registrations</h2>
            <Link to="/members" className="text-xs font-semibold text-[#820263] hover:underline">All Members</Link>
          </div>
          <div className="divide-y divide-slate-100">
            {data.recentRegistrations.slice(0, 5).map((m) => (
              <Link key={m.id} to={`/members/${m.id}`} className="py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50 rounded px-1">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Avatar name={m.fullNameEn} src={m.photoPath} size="sm" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-800 truncate">{m.fullNameEn}</div>
                    <div className="text-xs text-slate-500 font-mono">{m.membershipNo}</div>
                  </div>
                </div>
                <StatusBadge status={m.status} />
              </Link>
            ))}
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-3 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">6. Recent Member Updates</h2>
            <Link to="/members?updated=true" className="text-xs font-semibold text-[#15803D] hover:underline">Updated List</Link>
          </div>
          <div className="divide-y divide-slate-100">
            {data.recentlyUpdatedMembers.length === 0 ? (
              <p className="text-sm text-slate-500 py-4">No recent profile updates recorded.</p>
            ) : (
              data.recentlyUpdatedMembers.map((m) => (
                <Link key={m.id} to={`/members/${m.id}`} className="py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50 rounded px-1">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-800 truncate">{m.fullNameEn}</div>
                    <div className="text-xs text-slate-500 truncate">{m.membershipNo} • {m.gnDivision}</div>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#15803D] shrink-0">
                    <RefreshCw className="w-3 h-3" />
                    Updated
                  </span>
                </Link>
              ))
            )}
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-3 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">7. Recent Imports</h2>
            <Link to="/import-export" className="text-xs font-semibold text-[#0D9488] hover:underline">Bulk Import</Link>
          </div>
          <div className="divide-y divide-slate-100">
            {data.recentImports.length === 0 ? (
              <div className="py-4 flex flex-col items-start gap-2">
                <p className="text-sm text-slate-500">No Excel/CSV imports executed yet.</p>
                <Link to="/import-export" className="text-xs font-semibold text-[#0D9488] hover:underline">
                  Start Bulk Import →
                </Link>
              </div>
            ) : (
              data.recentImports.map((imp) => (
                <div key={imp.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-800 truncate">{imp.fileName}</div>
                    <div className="text-xs text-slate-500">
                      {imp.importedCount}/{imp.totalRows} imported • {imp.createdByName}
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-teal-50 text-teal-700 text-xs font-semibold shrink-0">
                    <CheckCircle2 className="w-3 h-3" />
                    {imp.fileType}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Section 8: Quick Actions */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-4 shadow-sm">
        <h2 className="text-lg font-bold text-slate-900">8. Quick Actions</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <Link
            to="/import-export"
            className="btn-green rounded-xl p-4 flex items-center gap-3"
          >
            <Upload className="w-6 h-6 shrink-0" />
            <div>
              <div className="text-sm font-bold">{t('bulkImportMembers')}</div>
              <div className="text-xs text-green-100">Excel / CSV 100k+ engine</div>
            </div>
          </Link>
          <Link
            to="/members/new"
            className="rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 p-4 flex items-center gap-3 transition-colors"
          >
            <UserPlus className="w-6 h-6 text-[#820263] shrink-0" />
            <div>
              <div className="text-sm font-bold text-slate-900">Add New Member</div>
              <div className="text-xs text-slate-500">Register individual profile</div>
            </div>
          </Link>
          <Link
            to="/ai-review"
            className="rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 p-4 flex items-center gap-3 transition-colors"
          >
            <ScanLine className="w-6 h-6 text-[#CC0000] shrink-0" />
            <div>
              <div className="text-sm font-bold text-slate-900">AI Document Scanner</div>
              <div className="text-xs text-slate-500">Sinhala &amp; English OCR</div>
            </div>
          </Link>
          <Link
            to="/qr-cards"
            className="rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 p-4 flex items-center gap-3 transition-colors"
          >
            <QrCode className="w-6 h-6 text-[#FFD400] shrink-0" />
            <div>
              <div className="text-sm font-bold text-slate-900">QR Membership Cards</div>
              <div className="text-xs text-slate-500">Print &amp; verify IDs</div>
            </div>
          </Link>
          <Link
            to="/reports"
            className="rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 p-4 flex items-center gap-3 transition-colors"
          >
            <BarChart3 className="w-6 h-6 text-[#15803D] shrink-0" />
            <div>
              <div className="text-sm font-bold text-slate-900">Cooperative Reports</div>
              <div className="text-xs text-slate-500">Division &amp; member PDFs</div>
            </div>
          </Link>
        </div>
      </section>
    </div>
  );
}
