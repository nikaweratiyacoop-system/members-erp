import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { RotateCcw, Search, SlidersHorizontal, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../lib/auth';
import { GnDivisionSelect } from '../components/GnDivisionSelect';
import { Avatar, ConfirmDeleteModal, CrudButtons, EditFormFooter, EmptyState, LoadingState, Modal, StatusBadge } from '../components/ui';

interface MemberRow {
  id: string;
  membershipNo: string;
  fullNameEn: string;
  nameWithInitialsEn?: string | null;
  fullNameSi: string | null;
  fullNameTa: string | null;
  nicMasked: string;
  mobile: string;
  whatsapp?: string | null;
  gnDivision: string;
  pollingStation?: { id: string; code: string; name: string; nameSi?: string | null } | null;
  serviceCenter?: string;
  shareCount?: number;
  isUpdatedProfile?: boolean;
  category: string;
  status: string;
  photoPath: string | null;
  totalSharesAmount: number;
  activeQrToken: string | null;
}

const SERVICE_CENTERS = [
  'ALL',
  'Nikaweriya Head Office',
  'Kotawehera Branch',
  'Rasnayakapura Center',
  'Kobeigane Branch',
];

const GN_DIVISIONS = [
  'ALL',
  '142 - Nikaweriya West',
  '143 - Nikaweriya East',
  '148 - Kotawehera',
  '151 - Rasnayakapura',
  '156 - Kobeigane North',
];

const STATUSES = [
  'ALL',
  'ACTIVE',
  'PENDING_RECOMMENDATION',
  'PENDING_APPROVAL',
  'OFFICER_REVIEW',
  'DRAFT',
  'INACTIVE',
  'SUSPENDED',
];

export function MembersPage() {
  const { hasPermission, notify } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [q, setQ] = useState(searchParams.get('q') || '');
  const [status, setStatus] = useState(searchParams.get('status') || 'ALL');
  const [gnDivision, setGnDivision] = useState('ALL');
  const [pollingStationId, setPollingStationId] = useState('ALL');
  const [pollingOptions, setPollingOptions] = useState<Array<{ id: string; code: string; name: string; nameSi?: string | null }>>([]);
  const [serviceCenter, setServiceCenter] = useState('ALL');
  const [gender, setGender] = useState('ALL');
  const [profileStatus, setProfileStatus] = useState<'ALL' | 'UPDATED' | 'NOT_UPDATED'>(
    searchParams.get('updatedOnly') === 'true' ? 'UPDATED' : 'ALL'
  );
  const [nicStatus, setNicStatus] = useState<'ALL' | 'VALID' | 'MISSING'>('ALL');
  const [gnStatus, setGnStatus] = useState<'ALL' | 'ASSIGNED' | 'UNASSIGNED'>('ALL');
  const [regFrom, setRegFrom] = useState('');
  const [regTo, setRegTo] = useState('');
  const [minShares, setMinShares] = useState('');
  const [maxShares, setMaxShares] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [updatedOnly, setUpdatedOnly] = useState(searchParams.get('updatedOnly') === 'true');
  const [lostOnly, setLostOnly] = useState(searchParams.get('lostOnly') === 'true');
  const [archivedOnly, setArchivedOnly] = useState(false);
  const [sort, setSort] = useState(searchParams.get('sort') || 'newest');
  const [page, setPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [editRow, setEditRow] = useState<MemberRow | null>(null);
  const [editForm, setEditForm] = useState({ fullNameEn: '', mobile: '', gnDivision: '', serviceCenter: '', category: '' });
  const [deleteRow, setDeleteRow] = useState<MemberRow | null>(null);
  const [busy, setBusy] = useState(false);

  const [data, setData] = useState<{
    items: MemberRow[];
    total: number;
    totalPages: number;
    statusCounts: Record<string, number>;
  } | null>(null);
  const [loading, setLoading] = useState(true);

  const loadMembers = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        q,
        status,
        gnDivision,
        pollingStationId,
        serviceCenter,
        gender,
        profileStatus,
        nicStatus,
        gnStatus,
        regFrom,
        regTo,
        minShares,
        maxShares,
        updatedOnly: updatedOnly ? 'true' : 'false',
        lostOnly: lostOnly ? 'true' : 'false',
        archivedOnly: archivedOnly ? 'true' : 'false',
        sort,
        page: String(page),
        limit: '15',
      });
      const res = await apiFetch<{
        items: MemberRow[];
        total: number;
        totalPages: number;
        statusCounts: Record<string, number>;
      }>(`/api/members?${params.toString()}`);
      setData(res);
    } catch (e: unknown) {
      notify('error', e instanceof Error ? e.message : 'Failed to load members');
    } finally {
      setLoading(false);
    }
  }, [q, status, gnDivision, pollingStationId, serviceCenter, gender, profileStatus, nicStatus, gnStatus, regFrom, regTo, minShares, maxShares, updatedOnly, lostOnly, archivedOnly, sort, page, notify]);

  useEffect(() => {
    apiFetch<{ items: Array<{ id: string; code: string; name: string; nameSi?: string | null }> }>(
      '/api/admin-areas/polling-stations'
    )
      .then((res) => setPollingOptions(res.items || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadMembers();
  }, [loadMembers]);

  useEffect(() => {
    const paramStatus = searchParams.get('status');
    if (paramStatus && paramStatus !== status) {
      setStatus(paramStatus);
    }
    setUpdatedOnly(searchParams.get('updatedOnly') === 'true');
    setLostOnly(searchParams.get('lostOnly') === 'true');
  }, [searchParams, status]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleExportCsv = () => {
    const params = new URLSearchParams({ status, gnDivision });
    window.open(`/api/members/export/csv?${params.toString()}`, '_blank');
  };

  const activeFilterCount = [
    q.trim() !== '',
    status !== 'ALL',
    gnDivision !== 'ALL',
    pollingStationId !== 'ALL',
    gender !== 'ALL',
    profileStatus !== 'ALL',
    nicStatus !== 'ALL',
    gnStatus !== 'ALL',
    regFrom !== '',
    regTo !== '',
    minShares !== '',
    maxShares !== '',
    updatedOnly,
    lostOnly,
    archivedOnly,
  ].filter(Boolean).length;

  const resetAllFilters = () => {
    setQ('');
    setStatus('ALL');
    setGnDivision('ALL');
    setPollingStationId('ALL');
    setServiceCenter('ALL');
    setGender('ALL');
    setProfileStatus('ALL');
    setNicStatus('ALL');
    setGnStatus('ALL');
    setRegFrom('');
    setRegTo('');
    setMinShares('');
    setMaxShares('');
    setUpdatedOnly(false);
    setLostOnly(false);
    setArchivedOnly(false);
    setSort('newest');
    setSearchParams({});
    setPage(1);
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-body-sm text-light-on-surface-variant">
            <Link to="/dashboard" className="hover:text-light-primary">Dashboard</Link>
            <span>/</span>
            <span className="text-light-on-surface font-label">Member Management</span>
          </nav>
          <h1 className="font-headline text-headline-lg text-light-on-surface">Member Directory &amp; Records</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {hasPermission('members:export') && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface-container font-label text-label-md"
            >
              <span className="material-symbols-outlined text-title-md text-light-primary">download</span>
              Export CSV
            </button>
          )}
          {hasPermission('members:create') && (
            <Link
              to="/members/new"
              className="btn-green inline-flex items-center gap-1.5 px-4 py-2 rounded font-label text-label-md"
            >
              <span className="material-symbols-outlined text-title-md">person_add</span>
              Add New Member
            </Link>
          )}
        </div>
      </div>

      {/* Filters Bar */}
      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-4 flex flex-col gap-3 shadow-sm">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-4 relative flex items-center">
            <Search className="w-4 h-4 absolute left-3 text-light-on-surface-variant pointer-events-none" />
            <input
              type="search"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              placeholder="Search Name, Member No, NIC, Mobile, Address..."
              className="w-full rounded-lg border border-light-outline-variant bg-light-surface-container-low pl-9 pr-8 py-2 text-body-sm focus:border-light-primary focus:ring-1 focus:ring-light-primary"
            />
            {q && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setQ('');
                  setPage(1);
                }}
                className="absolute right-2.5 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <div className="md:col-span-2">
            <select
              aria-label="Filter by Polling Division"
              value={pollingStationId}
              onChange={(e) => {
                setPollingStationId(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-light-outline-variant bg-light-surface-container-lowest px-2.5 py-2 text-body-sm"
            >
              <option value="ALL">Polling: All Divisions</option>
              <option value="UNASSIGNED">Polling: Unassigned</option>
              {pollingOptions.map((ps) => (
                <option key={ps.id} value={ps.id}>
                  {ps.nameSi || ps.name}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <GnDivisionSelect
              includeAll
              allLabel="GN: All Divisions"
              ariaLabel="Filter by GN Division"
              value={gnDivision}
              onChange={(val) => {
                setGnDivision(val);
                setPage(1);
              }}
            />
          </div>
          <div className="md:col-span-2">
            <select
              aria-label="Filter by Status"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setSearchParams(e.target.value === 'ALL' ? {} : { status: e.target.value });
                setPage(1);
              }}
              className="w-full rounded-lg border border-light-outline-variant bg-light-surface-container-lowest px-2.5 py-2 text-body-sm"
            >
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  Status: {s === 'ALL' ? 'All Members' : s.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2 flex items-center gap-2">
            <select
              aria-label="Sort Members"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-light-outline-variant bg-light-surface-container-lowest px-2 py-2 text-body-sm"
            >
              <option value="newest">Newest</option>
              <option value="oldest">Oldest</option>
              <option value="memberNo">Member No</option>
              <option value="name">Name (A–Z)</option>
              <option value="nameDesc">Name (Z–A)</option>
              <option value="regDateDesc">Reg Date (New)</option>
              <option value="regDateAsc">Reg Date (Old)</option>
              <option value="shares">Most Shares</option>
              <option value="updated">Recently Updated</option>
            </select>
          </div>
        </div>

        {/* Toggle & Quick Actions Row */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                showAdvanced || activeFilterCount > 0
                  ? 'border-[var(--theme-primary)] bg-[var(--theme-light,#f0fdf4)] text-[var(--theme-primary)]'
                  : 'border-light-outline-variant bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>More Filters</span>
              {activeFilterCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-[var(--theme-primary)] text-white text-[10px] font-bold">
                  {activeFilterCount}
                </span>
              )}
            </button>

            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-light-on-surface cursor-pointer">
              <input
                type="checkbox"
                checked={updatedOnly}
                onChange={(e) => {
                  setUpdatedOnly(e.target.checked);
                  if (e.target.checked) setProfileStatus('UPDATED');
                  else if (profileStatus === 'UPDATED') setProfileStatus('ALL');
                  setPage(1);
                }}
                className="rounded border-light-outline text-light-primary"
              />
              Updated Profiles Only
            </label>
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-light-error cursor-pointer">
              <input
                type="checkbox"
                checked={archivedOnly}
                onChange={(e) => {
                  setArchivedOnly(e.target.checked);
                  setPage(1);
                }}
                className="rounded border-light-outline text-light-error"
              />
              Archived / Deleted
            </label>

            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                <RotateCcw className="w-3 h-3" />
                Reset Filters
              </button>
            )}
          </div>
          <div className="flex items-center gap-3">
            {data && (
              <span className="text-xs font-semibold text-slate-500 tabular-nums">
                {data.total.toLocaleString()} matching member(s)
              </span>
            )}
            <Link to="/reports" className="font-label text-label-sm text-light-primary hover:underline">
              Open Full Register Report &rarr;
            </Link>
          </div>
        </div>

        {/* Expandable Advanced Filters Panel */}
        {showAdvanced && (
          <div className="pt-3 mt-1 border-t border-light-outline-variant grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-slate-50/70 p-3.5 rounded-lg">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                Profile Update Status
              </label>
              <select
                value={profileStatus}
                onChange={(e) => {
                  const val = e.target.value as 'ALL' | 'UPDATED' | 'NOT_UPDATED';
                  setProfileStatus(val);
                  setUpdatedOnly(val === 'UPDATED');
                  setPage(1);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
              >
                <option value="ALL">All Profiles</option>
                <option value="UPDATED">Updated / Verified</option>
                <option value="NOT_UPDATED">Not Updated (Pending)</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                GN Assignment Status
              </label>
              <select
                value={gnStatus}
                onChange={(e) => {
                  setGnStatus(e.target.value as 'ALL' | 'ASSIGNED' | 'UNASSIGNED');
                  setPage(1);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
              >
                <option value="ALL">All GN States</option>
                <option value="ASSIGNED">Assigned to GN</option>
                <option value="UNASSIGNED">Unassigned GN</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                NIC Verification Status
              </label>
              <select
                value={nicStatus}
                onChange={(e) => {
                  setNicStatus(e.target.value as 'ALL' | 'VALID' | 'MISSING');
                  setPage(1);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
              >
                <option value="ALL">All NICs</option>
                <option value="VALID">Valid NIC Only</option>
                <option value="MISSING">Missing / Placeholder (NO-NIC)</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                Gender
              </label>
              <select
                value={gender}
                onChange={(e) => {
                  setGender(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
              >
                <option value="ALL">All Genders</option>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                Reg. Date From
              </label>
              <input
                type="date"
                value={regFrom}
                onChange={(e) => {
                  setRegFrom(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                Reg. Date To
              </label>
              <input
                type="date"
                value={regTo}
                onChange={(e) => {
                  setRegTo(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                Min Shares
              </label>
              <input
                type="number"
                min={0}
                placeholder="e.g. 1"
                value={minShares}
                onChange={(e) => {
                  setMinShares(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                Max Shares
              </label>
              <input
                type="number"
                min={0}
                placeholder="e.g. 100"
                value={maxShares}
                onChange={(e) => {
                  setMaxShares(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
              />
            </div>
          </div>
        )}

        {/* Selected Bulk Actions */}
        {selectedIds.length > 0 && (
          <div className="pt-2 border-t border-light-outline-variant flex flex-wrap items-center justify-between gap-2">
            <span className="font-label text-label-md text-light-primary tabular-nums">
              {selectedIds.length} member(s) selected
            </span>
            <div className="flex items-center gap-2">
              <Link
                to={`/sms?memberIds=${selectedIds.join(',')}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-soft-gold-tint border border-soft-gold text-on-soft-gold-tint font-label text-label-md"
              >
                <span className="material-symbols-outlined text-title-md">sms</span>
                Bulk SMS Selected
              </Link>
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-md"
              >
                Clear Selection
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Table / Responsive List */}
      {loading ? (
        <LoadingState label="Loading cooperative members..." />
      ) : !data || data.items.length === 0 ? (
        <EmptyState
          icon="groups"
          title="No matching members found"
          description="Try clearing your search or filter criteria, or register a new cooperative member."
          action={
            hasPermission('members:create') ? (
              <Link
                to="/members/new"
                className="btn-green px-4 py-2 rounded font-label text-label-md"
              >
                Add New Member
              </Link>
            ) : null
          }
        />
      ) : (
        <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                <tr>
                  <th className="px-4 py-3 w-10">
                    <input
                      type="checkbox"
                      aria-label="Select all visible members"
                      checked={data.items.length > 0 && selectedIds.length === data.items.length}
                      onChange={(e) =>
                        setSelectedIds(e.target.checked ? data.items.map((m) => m.id) : [])
                      }
                      className="rounded border-light-outline text-light-primary"
                    />
                  </th>
                  <th className="px-4 py-3 font-label text-label-md text-light-on-surface-variant">Member No</th>
                  <th className="px-4 py-3 font-label text-label-md text-light-on-surface-variant">Member Name</th>
                  <th className="px-4 py-3 font-label text-label-md text-light-on-surface-variant">NIC (Masked)</th>
                  <th className="px-4 py-3 font-label text-label-md text-light-on-surface-variant hidden md:table-cell">Telephone</th>
                  <th className="px-4 py-3 font-label text-label-md text-light-on-surface-variant hidden lg:table-cell">GN Division</th>
                  <th className="px-4 py-3 font-label text-label-md text-light-on-surface-variant">Status</th>
                  <th className="px-4 py-3 font-label text-label-md text-light-on-surface-variant text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {data.items.map((m) => (
                  <tr key={m.id} className="hover:bg-light-surface-container-low">
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        aria-label={`Select ${m.fullNameEn}`}
                        checked={selectedIds.includes(m.id)}
                        onChange={() => toggleSelect(m.id)}
                        className="rounded border-light-outline text-light-primary"
                      />
                    </td>
                    <td className="px-4 py-3 font-mono text-mono-md tabular-nums">
                      <Link to={`/members/${m.id}`} className="text-light-primary font-semibold hover:underline">
                        {m.membershipNo}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <Link to={`/members/${m.id}`} className="flex items-center gap-2.5">
                        <Avatar name={m.fullNameEn} src={m.photoPath} size="sm" />
                        <div className="flex flex-col">
                          <span className="font-label text-label-md text-light-on-surface">{m.fullNameEn}</span>
                          {m.fullNameSi && m.fullNameSi.trim() !== m.fullNameEn.trim() && (
                            <span className="font-body text-body-sm text-light-on-surface-variant">{m.fullNameSi}</span>
                          )}
                        </div>
                      </Link>
                    </td>
                    <td className="px-4 py-3 font-mono text-mono-md text-light-on-surface-variant tabular-nums">
                      {m.nicMasked}
                    </td>
                    <td className="px-4 py-3 font-mono text-body-sm text-light-on-surface hidden md:table-cell tabular-nums">
                      {m.mobile}
                    </td>
                    <td className="px-4 py-3 font-body text-body-sm text-light-on-surface-variant hidden lg:table-cell">
                      <div>{m.gnDivision}</div>
                      {m.pollingStation && (
                        <div className="text-xs font-semibold text-[var(--theme-primary)]">
                          Polling: {m.pollingStation.nameSi || m.pollingStation.name}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusBadge status={m.status} />
                        {m.isUpdatedProfile && (
                          <span className="px-2 py-0.5 rounded-full bg-soft-gold-tint text-on-soft-gold-tint border border-soft-gold font-label text-label-sm">
                            Updated
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {archivedOnly ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => navigate(`/members/${m.id}`)}
                            className="px-2 py-1 rounded border border-light-outline-variant font-label text-label-sm"
                          >
                            VIEW
                          </button>
                          {hasPermission('members:delete') && (
                            <button
                              type="button"
                              onClick={async () => {
                                await apiFetch(`/api/members/${m.id}/restore`, { method: 'POST' });
                                notify('success', `Restored ${m.membershipNo}.`);
                                await loadMembers();
                              }}
                              className="px-2.5 py-1 rounded bg-success text-on-success font-label text-label-sm"
                            >
                              RESTORE
                            </button>
                          )}
                        </div>
                      ) : (
                        <CrudButtons
                          compact
                          canEdit={hasPermission('members:edit')}
                          canDelete={hasPermission('members:delete')}
                          onView={() => navigate(`/members/${m.id}`)}
                          onEdit={() => {
                            setEditRow(m);
                            setEditForm({
                              fullNameEn: m.fullNameEn,
                              mobile: m.mobile,
                              gnDivision: m.gnDivision,
                              serviceCenter: m.serviceCenter || 'Nikaweriya Head Office',
                              category: m.category,
                            });
                          }}
                          onDelete={() => setDeleteRow(m)}
                        />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="px-4 py-3 border-t border-light-outline-variant bg-light-surface-container-low flex flex-wrap items-center justify-between gap-2 text-body-sm">
            <span className="text-light-on-surface-variant tabular-nums">
              Showing page {page} of {data.totalPages} ({data.total} total records)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1 rounded border border-light-outline-variant bg-light-surface-container-lowest disabled:opacity-50 font-label text-label-md"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= data.totalPages}
                onClick={() => setPage((p) => Math.min(data.totalPages, p + 1))}
                className="px-3 py-1 rounded border border-light-outline-variant bg-light-surface-container-lowest disabled:opacity-50 font-label text-label-md"
              >
                Next
              </button>
            </div>
          </div>
        </section>
      )}

      <Modal open={Boolean(editRow)} onClose={() => setEditRow(null)} title={`Edit Member — ${editRow?.membershipNo}`}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!editRow) return;
            setBusy(true);
            try {
              await apiFetch(`/api/members/${editRow.id}`, {
                method: 'PATCH',
                body: JSON.stringify(editForm),
              });
              setEditRow(null);
              notify('success', `Member ${editRow.membershipNo} updated.`);
              await loadMembers();
            } catch (err: unknown) {
              notify('error', err instanceof Error ? err.message : 'Update failed');
            } finally {
              setBusy(false);
            }
          }}
          className="flex flex-col gap-3"
        >
          <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Full Name (English) *</span><input type="text" required value={editForm.fullNameEn} onChange={(e) => setEditForm({ ...editForm, fullNameEn: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" /></label>
          <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Mobile Number *</span><input type="text" required value={editForm.mobile} onChange={(e) => setEditForm({ ...editForm, mobile: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2 font-mono" /></label>
          <label className="flex flex-col gap-1"><span className="font-label text-label-sm">GN Division</span><select value={editForm.gnDivision} onChange={(e) => setEditForm({ ...editForm, gnDivision: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2">{GN_DIVISIONS.filter((g) => g !== 'ALL').map((g) => <option key={g}>{g}</option>)}</select></label>
          <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Service Center</span><select value={editForm.serviceCenter} onChange={(e) => setEditForm({ ...editForm, serviceCenter: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2">{SERVICE_CENTERS.filter((s) => s !== 'ALL').map((s) => <option key={s}>{s}</option>)}</select></label>
          <EditFormFooter onCancel={() => setEditRow(null)} saving={busy} />
        </form>
      </Modal>

      <ConfirmDeleteModal
        open={Boolean(deleteRow)}
        onClose={() => setDeleteRow(null)}
        title="Confirm Archive / Soft-Delete Member"
        requireReason
        deleting={busy}
        details={
          deleteRow
            ? [
                { label: 'Membership No', value: deleteRow.membershipNo },
                { label: 'Full Name', value: deleteRow.fullNameEn },
                { label: 'NIC (Masked)', value: deleteRow.nicMasked },
                { label: 'GN Division', value: deleteRow.gnDivision },
              ]
            : []
        }
        onConfirm={async (reason) => {
          if (!deleteRow) return;
          setBusy(true);
          try {
            await apiFetch(`/api/members/${deleteRow.id}`, {
              method: 'DELETE',
              body: JSON.stringify({ reason }),
            });
            notify('success', `Member ${deleteRow.membershipNo} archived safely (recoverable).`);
            setDeleteRow(null);
            await loadMembers();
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
